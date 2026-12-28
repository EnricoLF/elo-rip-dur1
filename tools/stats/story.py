"""
Dall'archivio di partite a quello che serve durante il gioco: acquisti, oro e
minion minuto per minuto, dove stanno i jungler.

    zcat matches.jsonl.gz | python3 -I tools/stats/story.py CARTELLA PROCESSI item.json

item.json e' l'elenco oggetti di Data Dragon. Nessun giocatore viene salvato.
"""
import sys, os, json, multiprocessing as mp, numpy as np, msgspec
S = msgspec.Struct
class P(S): teamId: int; championId: int; win: bool; participantId: int; teamPosition: str = ""; gameEndedInEarlySurrender: bool = False
class I(S): gameVersion: str; gameCreation: int; gameDuration: int; participants: list[P]
class Me(S): matchId: str
class M(S): metadata: Me; info: I
class XY(S, frozen=True): x: int = 0; y: int = 0
class E(S):
    type: str; timestamp: int = 0; itemId: int = 0; participantId: int = 0; beforeId: int = 0
    killerId: int = 0; victimId: int = 0; assistingParticipantIds: list[int] = []; position: XY = XY(); monsterType: str = ""; buildingType: str = ""
class PF(S): minionsKilled: int; jungleMinionsKilled: int; totalGold: int; position: XY = XY()
class F(S): timestamp: int; events: list[E]; participantFrames: dict[str, PF]
class TI(S): frames: list[F]
class T(S): info: TI
class L(S): match: M; timeline: T
dec = msgspec.json.Decoder(L)
POS = {"TOP": 0, "JUNGLE": 1, "MIDDLE": 2, "BOTTOM": 3, "UTILITY": 4}
KIND = {"CHAMPION_KILL": 0, "ELITE_MONSTER_KILL": 2, "BUILDING_KILL": 3}

def one(line, wanted):
    d = dec.decode(line); i = d.match.info; ps = i.participants
    if len(ps) != 10 or i.gameDuration < 600 or any(p.gameEndedInEarlySurrender for p in ps): return None
    seat = {}
    for p in ps:
        r = POS.get(p.teamPosition, -1)
        if r < 0: return None
        seat[(0 if p.teamId == 100 else 5) + r] = p
    if len(seat) != 10: return None
    at = {seat[k].participantId: k for k in range(10)}
    v = i.gameVersion.split(".")
    # La data, non il numero della partita: ogni server ha la sua numerazione.
    head = [i.gameCreation, int(v[0]) * 100 + int(v[1]), int(seat[0].win), i.gameDuration]
    frames, buys, seen = [], [], []
    for f in d.timeline.info.frames:
        for e in f.events:
            if e.type == "ITEM_PURCHASED":
                if e.itemId in wanted and e.participantId in at: buys.append((at[e.participantId], e.itemId, e.timestamp // 1000))
            elif e.type == "ITEM_UNDO":
                if e.beforeId in wanted and e.participantId in at:
                    k = at[e.participantId]
                    for n in range(len(buys) - 1, -1, -1):
                        if buys[n][0] == k and buys[n][1] == e.beforeId: del buys[n]; break
            elif (kind := KIND.get(e.type)) is not None:
                # Dove si e' visto un jungler: 0 ha partecipato a un'uccisione, 1 e' morto, 2 mostro, 3 torre.
                there = {at.get(e.killerId, -1), *(at.get(a, -1) for a in e.assistingParticipantIds)}
                lost = at.get(e.victimId, -1)
                for j in (1, 6):
                    if j in there: seen.append((j, kind, e.timestamp // 1000, e.position.x, e.position.y, lost))
                    elif lost == j: seen.append((j, 1, e.timestamp // 1000, e.position.x, e.position.y, at.get(e.killerId, -1)))
        pf = [f.participantFrames[str(seat[k].participantId)] for k in range(10)]
        frames.append([f.timestamp // 1000, *(x.totalGold for x in pf), *(x.minionsKilled + x.jungleMinionsKilled for x in pf), pf[1].position.x, pf[1].position.y, pf[6].position.x, pf[6].position.y])
    return head, [seat[k].championId for k in range(10)], frames, buys, seen

def work(q, n, out, wanted):
    parts = lambda: ([], [], [], [0], [], [0], [], [0])
    heads, champs, frames, fp, buys, bp, seen, sp = parts()
    part = bad = 0
    def flush():
        nonlocal heads, champs, frames, fp, buys, bp, seen, sp, part
        if heads: np.savez(f"{out}/s{n}_{part}.npz", head=np.array(heads, np.int64), champs=np.array(champs, np.int16), frames=np.array(frames, np.int32), fp=np.array(fp), buys=np.array(buys, np.int32).reshape(-1, 3), bp=np.array(bp), seen=np.array(seen, np.int32).reshape(-1, 6), sp=np.array(sp))
        part += 1; heads, champs, frames, fp, buys, bp, seen, sp = parts()
    while (block := q.get()) is not None:
        for line in block.splitlines():
            try: r = one(line, wanted)
            except Exception as e:
                bad += 1
                if bad < 3: print("scarto", repr(e)[:160], flush=True)
                continue
            if r is None: bad += 1; continue
            heads.append(r[0]); champs.append(r[1]); frames += r[2]; fp.append(len(frames)); buys += r[3]; bp.append(len(buys)); seen += r[4]; sp.append(len(seen))
        if len(heads) >= 6000: flush()
    flush(); print("fine", n, "scartate", bad, flush=True)

if __name__ == "__main__":
    out, procs, items = sys.argv[1], int(sys.argv[2]), json.load(open(sys.argv[3]))["data"]
    # Oggetti finiti, stivali migliorati e acquisti iniziali della Landa.
    good = lambda v: v["maps"].get("11") and v["gold"]["purchasable"] and (v["gold"]["total"] >= 1600 and not v.get("into") or "Boots" in v["tags"] or v["gold"]["total"] <= 500)
    wanted = {int(k) for k, v in items.items() if int(k) < 10000 and good(v)}
    os.makedirs(out, exist_ok=True)
    q = mp.Queue(maxsize=8); ws = [mp.Process(target=work, args=(q, n, out, wanted)) for n in range(procs)]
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
