"""
Dall'archivio di partite a come si comincia: cosa compra ognuno prima che escano
i minion, e come va la corsia e la partita.

    zcat matches.jsonl.gz | python3 -I tools/stats/openings.py CARTELLA PROCESSI

Scrive CARTELLA/avvii.npz. I conti li fa tools/stats/starts.py. Nessun giocatore
viene salvato.
"""
import sys, os, glob, multiprocessing as mp, numpy as np, msgspec
S = msgspec.Struct
class P(S): teamId: int; championId: int; win: bool; participantId: int; teamPosition: str = ""; gameEndedInEarlySurrender: bool = False
class I(S): gameVersion: str; gameCreation: int; gameDuration: int; participants: list[P]
class Me(S): matchId: str
class M(S): metadata: Me; info: I
class E(S): type: str; timestamp: int = 0; itemId: int = 0; participantId: int = 0; beforeId: int = 0; victimId: int = 0
class PF(S): totalGold: int; xp: int; minionsKilled: int; jungleMinionsKilled: int
class F(S): timestamp: int; events: list[E]; participantFrames: dict[str, PF]
class TI(S): frames: list[F]
class T(S): info: TI
class L(S): match: M; timeline: T
dec = msgspec.json.Decoder(L)
POS = {"TOP": 0, "JUNGLE": 1, "MIDDLE": 2, "BOTTOM": 3, "UTILITY": 4}
BEFORE = 80000      # millisecondi: dopo, un acquisto e' gia' un ritorno in base
BAG = 5             # oggetti diversi che si tengono, pozioni comprese

# Una riga a testa: partita, posto, campione, vinta, oro ed esperienza al 10' e al 15',
# minion al 10', morti prima del 10', patch, poi quello che ha comprato.
def one(line):
    d = dec.decode(line); i = d.match.info; ps = i.participants; frames = d.timeline.info.frames
    if len(ps) != 10 or i.gameDuration < 960 or len(frames) < 16 or any(p.gameEndedInEarlySurrender for p in ps): return None
    seat = {}
    for p in ps:
        r = POS.get(p.teamPosition, -1)
        if r < 0: return None
        seat[(0 if p.teamId == 100 else 5) + r] = p
    if len(seat) != 10: return None
    bag = {p.participantId: [] for p in ps}; fell = {p.participantId: 0 for p in ps}
    for f in frames[:11]:
        for e in f.events:
            if e.type == "CHAMPION_KILL" and e.victimId in fell and e.timestamp < 600000: fell[e.victimId] += 1
            if e.timestamp > BEFORE or e.participantId not in bag: continue
            if e.type == "ITEM_PURCHASED": bag[e.participantId].append(e.itemId)
            elif e.type == "ITEM_UNDO" and e.beforeId in bag[e.participantId]: bag[e.participantId].remove(e.beforeId)
    game = i.gameCreation; v = i.gameVersion.split("."); patch = int(v[0]) * 100 + int(v[1]); a, b = frames[10].participantFrames, frames[15].participantFrames; out = []
    for k in range(10):
        p = seat[k]; q = str(p.participantId); items = sorted(bag[p.participantId], reverse=True)[:BAG]
        out.append([game, k, p.championId, int(p.win), a[q].totalGold, a[q].xp, b[q].totalGold, b[q].xp, a[q].minionsKilled + a[q].jungleMinionsKilled, fell[p.participantId], patch, *items, *[0] * (BAG - len(items))])
    return out

def work(q, n, out):
    rows, part, bad = [], 0, 0
    def flush():
        nonlocal rows, part
        if rows: np.save(f"{out}/avvii{n}_{part}.npy", np.array(rows, np.int64)); rows = []; part += 1
    while (block := q.get()) is not None:
        for line in block.splitlines():
            try: r = one(line)
            except (msgspec.DecodeError, KeyError, ValueError): r = None
            if r is None: bad += 1
            else: rows += r
        if len(rows) > 200000: flush()
    flush(); print("fine", n, "scartate", bad, flush=True)

if __name__ == "__main__":
    out, procs = sys.argv[1], int(sys.argv[2]); os.makedirs(out, exist_ok=True)
    q = mp.Queue(maxsize=8); ws = [mp.Process(target=work, args=(q, n, out)) for n in range(procs)]
    for w in ws: w.start()
    rest, total, mark = b"", 0, 0
    while chunk := sys.stdin.buffer.read(1 << 23):
        cut = chunk.rfind(b"\n")
        if cut < 0: rest += chunk; continue
        q.put(rest + chunk[:cut]); total += chunk.count(b"\n"); rest = chunk[cut + 1:]
        if total - mark >= 20000: mark = total; print(total, flush=True)
    if rest: q.put(rest)
    for _ in ws: q.put(None)
    for w in ws: w.join()
    parts = sorted(glob.glob(out + "/avvii*_*.npy")); rows = np.concatenate([np.load(f) for f in parts])
    np.savez(out + "/avvii.npz", rows=rows)
    for f in parts: os.remove(f)
    print("lette", total, "righe", len(rows))
