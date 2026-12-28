"""
Come gioca di solito ogni ruolo: serve a disegnare lo stile di un giocatore
rispetto agli altri, invece che con numeri a caso.

    zcat matches.jsonl.gz | python3 -I tools/stats/style.py js/style.js 12000

Il secondo numero e' quante partite bastano: medie cosi' semplici non migliorano oltre.

Per ruolo, media e scarto di quello che il client dice di ogni partita: prese a
uccisioni al minuto, minion al minuto, visione al minuto, danni agli obiettivi e
ai campioni al minuto, morti al minuto. Nessun giocatore viene salvato.
"""
import sys, json, math, itertools, msgspec
S = msgspec.Struct
class P(S):
    teamPosition: str = ""; gameEndedInEarlySurrender: bool = False
    kills: int = 0; deaths: int = 0; assists: int = 0
    totalMinionsKilled: int = 0; neutralMinionsKilled: int = 0; visionScore: int = 0
    damageDealtToObjectives: int = 0; totalDamageDealtToChampions: int = 0
class I(S): gameDuration: int; participants: list[P]
class M(S): info: I
class L(S): match: M
dec = msgspec.json.Decoder(L)
ROLE = {"TOP": "top", "JUNGLE": "jungle", "MIDDLE": "mid", "BOTTOM": "adc", "UTILITY": "support"}
AXES = ["fights", "farm", "vision", "objectives", "damage", "deaths"]
sums = {r: [[0, 0.0, 0.0] for _ in AXES] for r in ROLE.values()}
games = 0
for line in itertools.islice(sys.stdin.buffer, int(sys.argv[2]) if len(sys.argv) > 2 else None):
    try: i = dec.decode(line).match.info
    except msgspec.DecodeError: continue
    ps = i.participants
    if len(ps) != 10 or i.gameDuration < 600 or any(p.gameEndedInEarlySurrender or p.teamPosition not in ROLE for p in ps): continue
    games += 1; m = i.gameDuration / 60
    for p in ps:
        for s, v in zip(sums[ROLE[p.teamPosition]], (p.kills + p.assists, p.totalMinionsKilled + p.neutralMinionsKilled, p.visionScore, p.damageDealtToObjectives, p.totalDamageDealtToChampions, p.deaths)):
            v /= m; s[0] += 1; s[1] += v; s[2] += v * v
out = {r: [[float(f"{x / n:.4g}"), float(f"{math.sqrt(max(0, xx / n - (x / n) ** 2)):.4g}")] for n, x, xx in v] for r, v in sums.items()}
with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write("// Generato da tools/stats/style.py: non modificare a mano.\n(function (root) {\n  const S = " + json.dumps({"meta": {"matches": games, "axes": AXES}, "roles": out}, separators=(",", ":"))
            + ";\n  if (typeof module !== \"undefined\") module.exports = S;\n  else root.EloStyle = S;\n})(typeof window !== \"undefined\" ? window : this);\n")
print(games, "partite")
