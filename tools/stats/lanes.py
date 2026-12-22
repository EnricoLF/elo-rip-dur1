"""
Dall'archivio di partite alla fase di corsia, per misurare i recall: per ogni
minuto fino al 17' oro in tasca, oro totale, minion, esperienza, vita e posto di
ognuno; poi acquisti, morti, piastre, torri e mostri.

    zcat matches.jsonl.gz | python3 -I tools/stats/lanes.py CARTELLA PROCESSI

Nessun giocatore viene salvato. I conti li fa tools/stats/recall.py.
"""
import sys, os, multiprocessing as mp, numpy as np, msgspec
S = msgspec.Struct
class P(S): teamId: int; championId: int; win: bool; participantId: int; teamPosition: str = ""; gameEndedInEarlySurrender: bool = False
class I(S): gameVersion: str; gameDuration: int; participants: list[P]
class Me(S): matchId: str
class M(S): metadata: Me; info: I
class XY(S, frozen=True): x: int = 0; y: int = 0
class E(S):
    type: str; timestamp: int = 0; itemId: int = 0; participantId: int = 0; beforeId: int = 0
    killerId: int = 0; victimId: int = 0; teamId: int = 0; killerTeamId: int = 0; laneType: str = ""; buildingType: str = ""; monsterType: str = ""
class CS(S): health: int = 0; healthMax: int = 0
class PF(S): minionsKilled: int; jungleMinionsKilled: int; totalGold: int; currentGold: int; xp: int; championStats: CS; position: XY = XY()
class F(S): timestamp: int; events: list[E]; participantFrames: dict[str, PF]
class TI(S): frames: list[F]
class T(S): info: TI
class L(S): match: M; timeline: T
dec = msgspec.json.Decoder(L)
POS = {"TOP": 0, "JUNGLE": 1, "MIDDLE": 2, "BOTTOM": 3, "UTILITY": 4}
LANE = {"TOP_LANE": 0, "MID_LANE": 1, "BOT_LANE": 2}
MONSTER = {"DRAGON": 0, "HORDE": 1, "RIFTHERALD": 2, "BARON_NASHOR": 3}
MINUTES = 18

# Eventi: (tipo, chi, secondi, valore). Chi: posto 0-9, oppure squadra 0-1.
BUY, DEATH, PLATE, TOWER, BEAST = range(5)

def one(line):
    d = dec.decode(line); i = d.match.info; ps = i.participants
    if len(ps) != 10 or i.gameDuration < 960 or any(p.gameEndedInEarlySurrender for p in ps): return None
    seat = {}
    for p in ps:
        r = POS.get(p.teamPosition, -1)
        if r < 0: return None
        seat[(0 if p.teamId == 100 else 5) + r] = p
    if len(seat) != 10 or len(d.timeline.info.frames) < MINUTES: return None
    at = {seat[k].participantId: k for k in range(10)}
    v = i.gameVersion.split(".")
    head = [int(v[0]) * 100 + int(v[1]), int(seat[0].win), i.gameDuration]
    table, events = [], []
    for f in d.timeline.info.frames[:MINUTES]:
        for e in f.events:
            t = e.timestamp // 1000
            if e.type == "ITEM_PURCHASED" and e.participantId in at: events.append((BUY, at[e.participantId], t, e.itemId))
            elif e.type == "ITEM_UNDO" and e.beforeId and e.participantId in at:
                k = at[e.participantId]
                for n in range(len(events) - 1, -1, -1):
                    if events[n][0] == BUY and events[n][1] == k and events[n][3] == e.beforeId: del events[n]; break
            elif e.type == "CHAMPION_KILL" and e.victimId in at: events.append((DEATH, at[e.victimId], t, at.get(e.killerId, -1)))
            # teamId e' la squadra che perde la piastra o la torre.
            elif e.type == "TURRET_PLATE_DESTROYED": events.append((PLATE, 0 if e.teamId == 100 else 1, t, LANE.get(e.laneType, -1)))
            elif e.type == "BUILDING_KILL" and e.buildingType == "TOWER_BUILDING": events.append((TOWER, 0 if e.teamId == 100 else 1, t, LANE.get(e.laneType, -1)))
            elif e.type == "ELITE_MONSTER_KILL": events.append((BEAST, 0 if e.killerTeamId == 100 else 1, t, MONSTER.get(e.monsterType, 9)))
        row = []
        for k in range(10):
            x = f.participantFrames[str(seat[k].participantId)]
            row += [x.currentGold, x.totalGold, x.minionsKilled, x.jungleMinionsKilled, x.xp, round(100 * x.championStats.health / max(1, x.championStats.healthMax)), x.position.x, x.position.y]
        table.append(row)
    return head, [seat[k].championId for k in range(10)], table, events

def work(q, n, out):
    fresh = lambda: ([], [], [], [], [0])
    heads, champs, tables, events, ep = fresh()
    part = bad = 0
    def flush():
        nonlocal heads, champs, tables, events, ep, part
        if heads: np.savez(f"{out}/l{n}_{part}.npz", head=np.array(heads, np.int32), champs=np.array(champs, np.int16), table=np.clip(np.array(tables), -32000, 32000).astype(np.int16).reshape(-1, MINUTES, 10, 8), events=np.array(events, np.int32), ep=np.array(ep))
        part += 1; heads, champs, tables, events, ep = fresh()
    while (block := q.get()) is not None:
        for line in block.splitlines():
            try: r = one(line)
            except Exception as e:
                bad += 1
                if bad < 3: print("scarto", repr(e)[:160], flush=True)
                continue
            if r is None: bad += 1; continue
            heads.append(r[0]); champs.append(r[1]); tables.append(r[2]); events += r[3]; ep.append(len(events))
        if len(heads) >= 5000: flush()
    flush(); print("fine", n, "scartate", bad, flush=True)

if __name__ == "__main__":
    out, procs = sys.argv[1], int(sys.argv[2])
    os.makedirs(out, exist_ok=True)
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
    print("lette", total)
