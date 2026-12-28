"""
Dall'archivio di partite a quello che si prepara prima di giocare (rune,
incantesimi, ordine delle abilita') e a dove si trova un jungler dopo un minuto.

    zcat matches.jsonl.gz | python3 -I tools/stats/setup.py CARTELLA PROCESSI

Scrive CARTELLA/setup.pkl, che tools/stats/pages.py trasforma in js/runes.js e
js/prowl.js. Nessun giocatore viene salvato.
"""
import sys, os, pickle, multiprocessing as mp, numpy as np, msgspec
from collections import Counter, defaultdict
S = msgspec.Struct
class Sel(S): perk: int
class Style(S): style: int; selections: list[Sel]
class Stat(S): defense: int = 0; flex: int = 0; offense: int = 0
class Perks(S): statPerks: Stat; styles: list[Style]
class P(S):
    teamId: int; championId: int; win: bool; participantId: int; perks: Perks
    summoner1Id: int = 0; summoner2Id: int = 0; teamPosition: str = ""; gameEndedInEarlySurrender: bool = False
class I(S): gameVersion: str; gameDuration: int; participants: list[P]
class Me(S): matchId: str
class M(S): metadata: Me; info: I
class XY(S, frozen=True): x: int = 0; y: int = 0
class E(S): type: str; timestamp: int = 0; participantId: int = 0; skillSlot: int = 0; levelUpType: str = ""; victimId: int = 0
class PF(S): position: XY = XY()
class F(S): timestamp: int; events: list[E]; participantFrames: dict[str, PF]
class TI(S): frames: list[F]
class T(S): info: TI
class L(S): match: M; timeline: T
dec = msgspec.json.Decoder(L)
POS = {"TOP": 0, "JUNGLE": 1, "MIDDLE": 2, "BOTTOM": 3, "UTILITY": 4}
FINE, COARSE, SIZE = 20, 8, 15000
cell = lambda v, n: min(n - 1, max(0, int(v * n / SIZE)))

class Bag:
    def __init__(s):
        s.games = 0
        s.runes = defaultdict(Counter); s.spells = defaultdict(Counter); s.skills = defaultdict(Counter); s.opening = defaultdict(Counter)
        # Dove si trova un jungler un minuto dopo: [prova, lato, tardi, da, a].
        s.move = np.zeros((2, 2, 2, COARSE * COARSE, FINE * FINE), np.int32)
        s.stay = np.zeros((2, 2, 2, FINE * FINE), np.int32)
        # Per la prova: { quanti minuti dopo: [lato, tardi, da, a] } solo sulle partite tenute da parte.
        s.pairs = []
    def add(s, o):
        s.games += o.games
        for n in ("runes", "spells", "skills", "opening"):
            for k, c in getattr(o, n).items(): getattr(s, n)[k].update(c)
        s.move += o.move; s.stay += o.stay; s.pairs += o.pairs

def one(line, bag):
    d = dec.decode(line); i = d.match.info; ps = i.participants
    if len(ps) != 10 or i.gameDuration < 600 or any(p.gameEndedInEarlySurrender for p in ps): return
    if len({(p.teamId, p.teamPosition) for p in ps}) != 10 or any(p.teamPosition not in POS for p in ps): return
    bag.games += 1
    test = int(int(d.match.metadata.matchId.split("_")[1]) % 10 == 0)
    v = i.gameVersion.split("."); patch = int(v[0]) * 100 + int(v[1])
    points = defaultdict(lambda: [0] * 5); order = defaultdict(list); first = defaultdict(list); died = defaultdict(list)
    for f in d.timeline.info.frames:
        for e in f.events:
            if e.type == "SKILL_LEVEL_UP" and e.levelUpType == "NORMAL" and 1 <= e.skillSlot <= 4:
                n = points[e.participantId]; n[e.skillSlot] += 1
                if len(first[e.participantId]) < 3: first[e.participantId].append(e.skillSlot)
                if n[e.skillSlot] == 5 and e.skillSlot < 4: order[e.participantId].append(e.skillSlot)
            elif e.type == "CHAMPION_KILL": died[e.victimId].append(e.timestamp)
    for p in ps:
        k = (p.championId, POS[p.teamPosition]); w = int(p.win)
        st = p.perks.styles
        if len(st) == 2 and len(st[0].selections) == 4 and len(st[1].selections) == 2:
            t = p.perks.statPerks
            page = (st[0].style, *(x.perk for x in st[0].selections), st[1].style, *sorted(x.perk for x in st[1].selections), t.offense, t.flex, t.defense)
            bag.runes[k][(patch, page, w)] += 1
        bag.spells[k][(patch, tuple(sorted((p.summoner1Id, p.summoner2Id))), w)] += 1
        o = order[p.participantId]
        if len(o) >= 2: bag.skills[k][(patch, (o[0], o[1]), w)] += 1
        if len(first[p.participantId]) == 3: bag.opening[k][(patch, tuple(first[p.participantId]), w)] += 1
        if p.teamPosition != "JUNGLE": continue
        side = 0 if p.teamId == 100 else 1; was = None; q = str(p.participantId); dead = died[p.participantId]
        for f in d.timeline.info.frames[2:]:
            now = f.participantFrames[q].position; t = f.timestamp; late = int(t >= 840000)
            # Chi e' a terra non si muove: l'app lo sa gia' dal tabellone.
            if any(0 <= t - x < 30000 for x in dead): was = None; continue
            to = cell(now.y, FINE) * FINE + cell(now.x, FINE)
            bag.stay[test, side, late, to] += 1
            if was and 50000 < t - was[0] < 70000:
                bag.move[test, side, late, was[1], to] += 1
                if test and len(bag.pairs) < 60000: bag.pairs.append((side, late, was[2], was[3], now.x, now.y))
            was = (t, cell(now.y, COARSE) * COARSE + cell(now.x, COARSE), now.x, now.y)

def work(q, out):
    bag = Bag(); bad = 0
    while (lines := q.get()) is not None:
        for l in lines:
            try: one(l, bag)
            except (msgspec.DecodeError, KeyError, ValueError): bad += 1
    with open(out, "wb") as f: pickle.dump((bag, bad), f)

if __name__ == "__main__":
    OUT, N = sys.argv[1], int(sys.argv[2]); os.makedirs(OUT, exist_ok=True)
    q = mp.Queue(8); parts = [os.path.join(OUT, f"setup-{n}.part") for n in range(N)]
    jobs = [mp.Process(target=work, args=(q, p)) for p in parts]
    for j in jobs: j.start()
    pack, n = [], 0
    for line in sys.stdin.buffer:
        pack.append(line); n += 1
        if len(pack) == 40: q.put(pack); pack = []
        if n % 10000 == 0: print(n, file=sys.stderr, flush=True)
    q.put(pack)
    for _ in jobs: q.put(None)
    for j in jobs: j.join()
    total = Bag(); bad = 0
    for p in parts:
        with open(p, "rb") as f: b, x = pickle.load(f)
        total.add(b); bad += x; os.remove(p)
    with open(os.path.join(OUT, "setup.pkl"), "wb") as f: pickle.dump(total.__dict__, f)
    print(f"{total.games} partite, {bad} righe illeggibili", file=sys.stderr)
