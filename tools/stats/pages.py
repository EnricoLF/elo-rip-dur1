"""
Rune, incantesimi e abilita' da js/runes.js, e la mappa del jungler js/prowl.js, da
quello che ha estratto setup.py.

    python3 -I tools/stats/pages.py CARTELLA/setup.pkl runesReforged.json summoner.json champion.json

I tre file json sono quelli di Data Dragon in italiano. Una pagina di rune intera
si ripete di rado: si sceglie prima la runa chiave con i due rami, poi le altre una
alla volta, ognuna tra chi aveva gia' preso quelle prima. Cosi' la pagina che esce
e' sempre una che si gioca davvero.
"""
import sys, os, json, pickle, numpy as np
from collections import Counter, defaultdict
HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patch as era
ROLES = ["top", "jungle", "mid", "adc", "support"]
bag, trees, spells, champs = pickle.load(open(sys.argv[1], "rb")), *(json.load(open(f)) for f in sys.argv[2:5])
name = {int(v["key"]): k for k, v in champs["data"].items()}
SHARDS = {5008: "Forza adattiva", 5005: "Velocità d'attacco", 5007: "Velocità abilità", 5001: "Salute per livello", 5011: "Salute", 5010: "Velocità di movimento", 5013: "Tenacia e resistenza ai rallentamenti"}
runes = {r["id"]: r["name"] for t in trees for s in t["slots"] for r in s["runes"]}
row = {r["id"]: i for t in trees for i, s in enumerate(t["slots"]) for r in s["runes"]}
styles = {t["id"]: t["name"] for t in trees}
ENOUGH, FEW, RARE = 400, 50, 0.08   # partite minime per ruolo, in tutto e contando meno le vecchie; sotto questa quota un'alternativa non si mostra

every = sorted({p for c in bag["runes"].values() for p, *_ in c})
def recent(counter):
    """{ (scelta, vinta): quante }, con le partite delle patch vecchie che contano meno (vedi patch.py)."""
    total = np.zeros((len(every), 1)); out = Counter()
    for (p, *_), n in counter.items(): total[every.index(p)] += n
    w = dict(zip(every, era.weights(total, every)[:, 0]))
    for (p, a, won), n in counter.items(): out[(a, won)] += n * w[p]
    return out

def pick(rows, key, need=None):
    """La scelta piu' comune tra le righe rimaste, e quelle che la contengono."""
    c = Counter()
    for r in rows: c[key(r[0])] += r[1]
    best = c.most_common(1)[0][0]
    return best, [r for r in rows if key(r[0]) == best]

def page(rows, mean):
    """rows: [(pagina, partite, vittorie)] con la stessa chiave e gli stessi rami."""
    n, w = sum(r[1] for r in rows), sum(r[2] for r in rows)
    left = rows; out = []
    for i in (2, 3, 4): v, left = pick(left, lambda p: p[i]); out.append(v)
    sub, left = pick(left, lambda p: p[6:8]); out += sorted(sub, key=lambda r: row.get(r, 9))
    left = rows
    for i in (8, 9, 10): v, left = pick(left, lambda p: p[i]); out.append(v)
    # Con poche partite la percentuale si avvicina a quella del campione.
    return n, (w + 400 * mean) / (n + 400), out

def sheet(k):
    if sum(bag["runes"][k].values()) < ENOUGH: return None
    c = recent(bag["runes"][k]); full = defaultdict(lambda: [0, 0])
    for (p, w), n in c.items(): full[p][0] += n; full[p][1] += n * w
    rows = [(p, n, w) for p, (n, w) in full.items() if all(r in runes for r in p[1:5] + p[6:8]) and all(s in SHARDS for s in p[8:11])]
    n = sum(r[1] for r in rows)
    if n < FEW: return None
    mean = sum(r[2] for r in rows) / n
    kinds = defaultdict(list)
    for r in rows: kinds[(r[0][0], r[0][1], r[0][5])].append(r)
    made = sorted(((*page(v, mean), key) for key, v in kinds.items()), key=lambda x: -x[0])
    first = made[0]
    # L'alternativa cambia qualcosa di importante: la runa chiave, se se ne gioca un'altra.
    rest = [m for m in made[1:] if m[0] / n >= RARE]
    other = next((m for m in rest if m[3][1] != first[3][1]), rest[0] if rest else None)
    pages = [[key[0], key[1], *run[:3], key[2], *run[3:], round(100 * g / n), round(100 * wr, 1)] for g, wr, run, key in [first] + ([other] if other else [])]
    # Senza guardare com'e' finita: qui conta solo quanto si usa.
    def common(counter, most, least):
        t = Counter()
        for (a, _), m in recent(counter).items(): t[a] += m
        s = sum(t.values()) or 1
        return [[list(a), round(100 * m / s)] for a, m in t.most_common(most) if m / s >= least]
    sp = common(bag["spells"][k], 2, RARE)
    order = common(bag["skills"][k], 1, 0); start = common(bag["opening"][k], 1, 0)
    return dict(n=sum(bag["runes"][k].values()), wr=round(100 * mean, 1), p=pages, s=[[*a, q] for a, q in sp], k=[*order[0][0], order[0][1]] if order else 0, o=start[0][0] if start else 0)

data = defaultdict(dict)
for k in sorted(bag["runes"]):
    if k[0] not in name: continue
    s = sheet(k)
    if s: data[name[k[0]]][ROLES[k[1]]] = s
used = {i for c in data.values() for r in c.values() for p in r["p"] for i in p[1:5] + p[6:8]}
mine = {int(v["key"]): v["name"] for v in spells["data"].values() if int(v["key"]) in {s for c in data.values() for r in c.values() for x in r["s"] for s in x[:2]}}
out = dict(meta=dict(matches=bag["games"], version=champs["version"]), styles=styles, runes={i: runes[i] for i in runes}, shards=SHARDS, spells=mine, pages=data)
def write(file, var, body, text):
    with open(f"{HERE}/js/{file}", "w") as f: f.write(f"// Generato da tools/stats/pages.py: non modificare a mano.\n(function (root) {{\n  const S = {body};\n  if (typeof module !== \"undefined\") module.exports = S;\n  else root.{var} = S;\n}})(typeof window !== \"undefined\" ? window : this);\n")
    print(file, len(body) // 1024, "KB", text)
write("runes.js", "EloRunes", json.dumps(out, ensure_ascii=False, separators=(",", ":")), f"{len(data)} campioni, {sum(map(len, data.values()))} ruoli, {len(used)} rune usate")

# ---------- dove va un jungler ----------
F, C = 20, 8
centers = (np.arange(F) + 0.5) * C / F
group = lambda n: np.minimum(C - 1, (np.arange(F) + 0.5) * C // F).astype(int)
up = group(C); coarse = (up[:, None] * C + up[None, :]).ravel()
def fit(move, stay):
    base = (stay + 0.5) / (stay + 0.5).sum(-1, keepdims=True)
    # Le caselle da cui non si passa quasi mai prendono la media del momento.
    k = 30
    return (move + k * base[:, :, None, :]) / (move.sum(-1, keepdims=True) + k), base
P, base = fit(bag["move"][0].astype(float), bag["stay"][0].astype(float))
# La prova: partite mai viste, dove si era un minuto dopo.
pairs = np.array(bag["pairs"]); s, l, x0, y0, x1, y1 = pairs.T
cell = lambda v, n: np.clip((v * n / 15000).astype(int), 0, n - 1)
src, dst = cell(y0, C) * C + cell(x0, C), cell(y1, F) * F + cell(x1, F)
model, flat = P[s, l, src], base[s, l]
rank = lambda q: (q > q[np.arange(len(q)), dst][:, None]).mean(1)
hot = lambda q: float((rank(q) < 0.1).mean())
near = np.hypot(*np.stack([(np.arange(F * F) % F + 0.5) * 750 - x0[:, None], (np.arange(F * F) // F + 0.5) * 750 - y0[:, None]]))
test = dict(n=len(pairs), after=60, model=round(hot(model), 3), place=round(hot(flat), 3), still=round(hot(-near), 3))
print("jungler un minuto dopo, trovato nel 10% di mappa piu' probabile:", test)
CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"
def pack(q):
    v = np.sqrt(q / q.max(-1, keepdims=True)); return "".join(CHARS[int(i)] for i in np.round(v * 63))
body = dict(meta=dict(matches=bag["games"], fine=F, coarse=C, size=15000, late=840, test=test),
            move=[[[pack(P[a, b, c]) for c in range(C * C)] for b in (0, 1)] for a in (0, 1)], stay=[[pack(base[a, b]) for b in (0, 1)] for a in (0, 1)])
write("prowl.js", "EloProwl", json.dumps(body, separators=(",", ":")), "")
