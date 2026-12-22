"""Dall'archivio di partite a tabelle compatte. Nessun nome di giocatore passa: solo un'impronta locale."""
import sys, os, hashlib, multiprocessing as mp, numpy as np, msgspec
from typing import Optional
S = msgspec.Struct
class P(S):
    puuid: str; teamId: int; championId: int; win: bool; participantId: int
    physicalDamageDealtToChampions: int; magicDamageDealtToChampions: int; trueDamageDealtToChampions: int
    summonerLevel: int = 0; teamPosition: str = ""; positionAssignedByMatchmaking: Optional[str] = ""
    gameEndedInEarlySurrender: bool = False; gameEndedInSurrender: bool = False
class I(S): gameVersion: str; gameCreation: int; gameDuration: int; queueId: int; platformId: str; participants: list[P]
class Me(S): matchId: str
class M(S): metadata: Me; info: I
class E(S):
    type: str; timestamp: int = 0; victimId: int = 0; teamId: int = 0; killerTeamId: int = 0; buildingType: str = ""; monsterType: str = ""; monsterSubType: str = ""
class PF(S): level: int; minionsKilled: int; jungleMinionsKilled: int; totalGold: int; xp: int
class F(S): timestamp: int; events: list[E]; participantFrames: dict[str, PF]
class TI(S): frames: list[F] = []
class T(S): info: Optional[TI] = None
class L(S): match: M; timeline: Optional[T] = None; stratum: str = ""
dec = msgspec.json.Decoder(L)
POS = {"TOP": 0, "JUNGLE": 1, "MIDDLE": 2, "BOTTOM": 3, "UTILITY": 4}
SIDE = {100: 0, 200: 1}
H = lambda s: int.from_bytes(hashlib.blake2b(s.encode(), digest_size=8).digest(), "little", signed=True)
def one(line):
    d = dec.decode(line); i = d.match.info; ps = i.participants
    if len(ps) != 10: return None
    seat = {}
    for p in ps:
        r = POS.get(p.teamPosition, -1); s = SIDE[p.teamId]
        if r < 0 or (s, r) in seat: return None
        seat[(s, r)] = p
    order = [seat[(s, r)] for s in (0, 1) for r in range(5)]
    v = i.gameVersion.split(".")
    head = [int(d.match.metadata.matchId.split("_")[1]), int(v[0]) * 100 + int(v[1]), i.gameCreation, i.gameDuration, i.queueId, int(order[0].win), int(any(p.gameEndedInEarlySurrender for p in ps)), int(any(p.gameEndedInSurrender for p in ps))]
    champs = [p.championId for p in order]; who = [H(p.puuid) for p in order]
    dmg = [x for p in order for x in (p.physicalDamageDealtToChampions, p.magicDamageDealtToChampions, p.trueDamageDealtToChampions)]
    misc = [x for p in order for x in (p.summonerLevel, POS.get(p.positionAssignedByMatchmaking or "", -1))]
    rows = []; lane = [-1] * 40   # oro ed esperienza di ognuno al 10' e al 15'
    if d.timeline and d.timeline.info:
        side = {str(p.participantId): SIDE[p.teamId] for p in ps}; vs_ = {p.participantId: SIDE[p.teamId] for p in ps}
        k = [0, 0]; tw = [0, 0]; dr = [0, 0]; el = [-1, -1]; ba = [-1, -1]; nb = [0, 0]; inh = [[], []]; he = [0, 0]; gr = [0, 0]; soul = [0, 0]
        for n, f in enumerate(d.timeline.info.frames):
            for e in f.events:
                ty = e.type
                if ty == "CHAMPION_KILL":
                    q = vs_.get(e.victimId)
                    if q is not None: k[1 - q] += 1
                elif ty == "BUILDING_KILL":
                    o = 1 if e.teamId == 100 else 0   # teamId: chi ha perso l'edificio
                    if e.buildingType == "TOWER_BUILDING": tw[o] += 1
                    else: inh[o].append(e.timestamp)
                elif ty == "ELITE_MONSTER_KILL":
                    s = SIDE.get(e.killerTeamId)
                    if s is None: continue
                    mt = e.monsterType
                    if mt == "DRAGON":
                        if e.monsterSubType == "ELDER_DRAGON": el[s] = e.timestamp
                        else: dr[s] += 1
                    elif mt == "BARON_NASHOR": ba[s] = e.timestamp; nb[s] += 1
                    elif mt == "RIFTHERALD": he[s] += 1
                    elif mt == "HORDE": gr[s] += 1
                elif ty == "DRAGON_SOUL_GIVEN":
                    s = SIDE.get(e.teamId)
                    if s is not None: soul[s] = 1
            ts = f.timestamp; pf = f.participantFrames
            if n in (10, 15) and abs(ts - n * 60000) < 30000:
                for j, p in enumerate(order):
                    x = pf[str(p.participantId)]; b = 0 if n == 10 else 20; lane[b + j] = x.totalGold; lane[b + 10 + j] = x.xp
            lv = [0, 0]; cs = [0, 0]; go = [0, 0]
            for q, x in pf.items():
                s = side[q]; lv[s] += x.level; cs[s] += x.minionsKilled + x.jungleMinionsKilled; go[s] += x.totalGold
            up = lambda a, w: int(a >= 0 and ts - a < w)
            rows.append([ts // 1000, *k, *tw, *dr, *soul, up(el[0], 150000), up(el[1], 150000), up(ba[0], 180000), up(ba[1], 180000), *nb, sum(ts - a < 300000 for a in inh[0]), sum(ts - a < 300000 for a in inh[1]), *he, *gr, *lv, *cs, *go])
    return head, champs, who, dmg, misc, d.stratum, i.platformId, lane, rows
COLS = ["head", "champs", "who", "dmg", "misc", "stratum", "platform", "lane"]
TYPE = [np.int64, np.int16, np.int64, np.int32, np.int32, None, None, np.int32]
def work(q, n, OUT):
    buf = [[] for _ in COLS]; rows = []; ptr = [0]; bad = part = 0
    def flush():
        nonlocal buf, rows, ptr, part
        if not buf[0]: return
        np.savez(f"{OUT}/x{n}_{part}.npz", rows=np.array(rows, np.int32), ptr=np.array(ptr, np.int64), **{c: np.array(b, t) for c, b, t in zip(COLS, buf, TYPE)})
        part += 1; buf = [[] for _ in COLS]; rows = []; ptr = [0]
    while (b := q.get()) is not None:
        for line in b.splitlines():
            try: r = one(line)
            except Exception as e:
                bad += 1
                if bad < 4: print("scarto", repr(e)[:200], flush=True)
                continue
            if r is None: bad += 1; continue
            for c, x in zip(buf, r): c.append(x)
            rows += r[8]; ptr.append(len(rows))
        if len(buf[0]) >= 5000: flush()
    flush(); print("fine", n, "scartate", bad, flush=True)
if __name__ == "__main__":
    OUT, W = sys.argv[1], int(sys.argv[2])
    os.makedirs(OUT, exist_ok=True); q = mp.Queue(maxsize=8); ws = [mp.Process(target=work, args=(q, n, OUT)) for n in range(W)]; [w.start() for w in ws]
    rest = b""; tot = 0; mark = 0
    while chunk := sys.stdin.buffer.read(1 << 23):
        cut = chunk.rfind(b"\n")
        if cut < 0: rest += chunk; continue
        q.put(rest + chunk[:cut]); tot += chunk.count(b"\n"); rest = chunk[cut + 1:]
        if tot - mark >= 20000: mark = tot; print(tot, flush=True)
    if rest: q.put(rest)
    [q.put(None) for _ in ws]; [w.join() for w in ws]; print("lette", tot)
