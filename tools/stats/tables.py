"""
Dalle tabelle di archive.py a quello che serve al resto:
  partite.csv     una riga per partita, per train.mjs
  js/damage.js    danni fisici e magici veri di ogni campione, ruolo per ruolo
  js/board.js     probabilita' di vincere a partita in corso (con --z, dopo train.mjs)

  python3 tools/stats/tables.py CARTELLA            # prima
  python3 tools/stats/tables.py CARTELLA --z z.csv  # dopo train.mjs --z z.csv
"""
import glob, json, re, sys
from pathlib import Path
import numpy as np

DIR = Path(sys.argv[1])
JS = Path(__file__).resolve().parents[2] / "js"
ROLES = ["top", "jungle", "mid", "adc", "support"]
D = [np.load(f) for f in sorted(glob.glob(str(DIR / "x*.npz")))]
cat = lambda k: np.concatenate([d[k] for d in D])
head, champs = cat("head"), cat("champs")
ids = np.char.add(np.char.add(cat("platform").astype("U8"), "_"), head[:, 0].astype("U20"))
first = np.zeros(len(ids), bool)
first[np.unique(ids, return_index=True)[1]] = True
# Classificate vere: niente doppioni, niente partite annullate, solo la stagione in corso.
good = first & (head[:, 6] == 0) & (head[:, 3] >= 600) & np.isin(head[:, 4], [420, 440]) & (head[:, 1] >= 1601)
print("partite", good.sum(), "su", len(head))

def module(name, var, data, by):
    body = json.dumps(data, separators=(",", ":"))
    (JS / name).write_text(f"// Generato da {by}: non modificare a mano.\n(function (root) {{\n  const D = {body};\n  if (typeof module !== \"undefined\") module.exports = D;\n  else root.{var} = D;\n}})(this);\n")
    print(name, len(body) // 1024, "KB")

def matches():
    lane = cat("lane")[:, 20:30]   # oro di ognuno al 15'
    diff, has = lane[:, :5] - lane[:, 5:], (lane > 0).all(1)
    with open(DIR / "partite.csv", "w") as f:
        for i in np.flatnonzero(good):
            row = [ids[i], f"{head[i, 1] // 100}.{head[i, 1] % 100}", head[i, 2], head[i, 3], head[i, 5], *champs[i], *(diff[i] if has[i] else [])]
            f.write(",".join(map(str, row)) + "\n")

def damage():
    keys = json.loads(re.search(r'"keys": (\{.*?\})', (JS / "ddragon.js").read_text(), re.S)[1])
    m = good & (head[:, 3] >= 900)
    c, g = champs[m], cat("dmg")[m].reshape(-1, 10, 3).astype(float)
    team = np.repeat(g.sum(2).reshape(-1, 2, 5).sum(2), 5, axis=1)
    share = g.sum(2) / np.maximum(team, 1)
    out = {}
    for r, role in enumerate(ROLES):
        who = np.concatenate([c[:, r], c[:, 5 + r]])
        dmg = np.concatenate([g[:, r], g[:, 5 + r]])
        part = np.concatenate([share[:, r], share[:, 5 + r]])
        for k in np.unique(who):
            x = who == k
            if x.sum() < 50 or str(k) not in keys: continue
            phys, magic, _ = dmg[x].sum(0)
            out.setdefault(keys[str(k)], {})[role] = [round(phys / (phys + magic), 3), round(part[x].mean(), 3), int(x.sum())]
    # Per primo il ruolo piu' giocato: e' quello che si usa quando ne manca uno.
    out = {k: {r: v[:2] for r, v in sorted(x.items(), key=lambda e: -e[1][2])} for k, x in sorted(out.items())}
    module("damage.js", "EloDamage", out, "tools/stats/tables.py")

def practice():
    """
    Quanto conta conoscere il campione, a parita' di giocatore e di campione.
    Si guardano solo le partite precedenti: chi perde cambia campione, e contando
    anche quelle dopo l'effetto risulterebbe il doppio del vero.
    """
    h, c, w = head[good], champs[good], cat("who")[good]
    n = len(h)
    win = np.where(np.arange(10) < 5, h[:, 5:6], 1 - h[:, 5:6]).ravel().astype(float)
    who = np.unique(w.ravel(), return_inverse=True)[1]
    champ, when, role = c.ravel().astype(np.int64), np.repeat(h[:, 2], 10), np.tile(np.arange(5), 2 * n)
    o = np.lexsort((when, who))
    who, champ, win, role = who[o], champ[o], win[o], role[o]
    at = np.arange(len(who))
    since = lambda new: at - np.maximum.accumulate(np.where(new, at, 0))
    before = since(np.r_[True, who[1:] != who[:-1]])
    key = who * 2000 + champ
    q = np.argsort(key, kind="stable")
    same = np.empty(len(who), int)
    same[q] = since(np.r_[True, key[q][1:] != key[q][:-1]])
    total = np.cumsum(win) - win
    won = total - total[at - before]
    k = champ * 5 + role
    strong = ((np.bincount(k, win) + 25) / (np.bincount(k) + 50))[k]
    m = before >= 8
    share = same[m] / before[m]
    level = np.where(share == 0, 0, np.where(share < 0.25, 1, 2))
    L = lambda p: np.log(p / (1 - p))
    # Logistica con forza del giocatore (vittorie precedenti, smorzate) e del campione.
    A = np.stack([level == 0, level == 1, level == 2, L((won[m] + 5) / (before[m] + 10)), L(strong[m])], 1).astype(float)
    b = np.zeros(5)
    for _ in range(12):
        p = 1 / (1 + np.exp(-A @ b))
        H = (A * (p * (1 - p))[:, None]).T @ A
        b += np.linalg.solve(H, A.T @ (win[m] - p))
    V = np.linalg.inv(H)
    part = np.bincount(level) / len(level)
    e = b[:3] - part @ b[:3]
    se = float(np.sqrt(V[0, 0] + V[2, 2] - 2 * V[0, 2]))
    print("pratica: mai, ogni tanto, spesso (punti)", (25 * e).round(2), "+-", round(25 * se, 2), "| quote", part.round(2), "| posti", m.sum())
    return dict(e=[round(float(x), 4) for x in e], se=round(se, 4), n=int(m.sum()))

def stakes(b):
    """
    Quanto vale ogni obiettivo: in partite aperte (30-70%), di quanti punti va
    meglio del previsto chi lo prende, rispetto al minuto prima.
    """
    got = {}
    def add(key, y, p, sign):
        a = got.setdefault(key, [0, 0.0, 0.0]); r = (y - p) * sign
        a[0] += len(r); a[1] += r.sum(); a[2] += (r * r).sum()
    off = 0
    for d in D:
        h, r = d["head"], d["rows"].astype(np.float64); g = np.repeat(np.arange(len(h)), np.diff(d["ptr"]))
        pair = (g[1:] == g[:-1]) & good[off:off + len(h)][g[1:]] & (r[:-1, 0] >= 120); off += len(h)
        now, nxt, y = r[:-1][pair], r[1:][pair], h[g[1:], 5][pair].astype(float)
        p = 1 / (1 + np.exp(-shape(now) @ b)); ok = (p > 0.3) & (p < 0.7); now, nxt, y, p = now[ok], nxt[ok], y[ok], p[ok]; m = now[:, 0] / 60
        for s, sign in ((0, 1), (1, -1)):
            up = lambda c: nxt[:, c + s] > now[:, c + s]
            for k in range(4): q = up(5) & (now[:, 5 + s] == k) & (now[:, 7] + now[:, 8] == 0); add("soul" if k == 3 else f"dragon{k + 1}", y[q], p[q], sign)
            for key, c in (("elder", 9), ("baron", 13), ("inhib", 15), ("herald", 17), ("grubs", 19)): q = up(c); add(key, y[q], p[q], sign)
            for key, a, z in (("tower-early", 0, 14), ("tower-mid", 14, 25), ("tower-late", 25, 99)): q = up(3) & (m >= a) & (m < z); add(key, y[q], p[q], sign)
    out = {k: [round(100 * s / n, 1), n] for k, (n, s, _) in got.items() if n > 300}
    print("in gioco (punti):", {k: f"{v[0]} +- {50 / v[1] ** .5:.1f}" for k, v in out.items()})
    return {k: v[0] for k, v in out.items()}

def shape(r):
    """Le voci del tabellone con i loro pesi nel tempo, da una riga per minuto."""
    df = lambda i: r[:, i] - r[:, i + 1]
    # uccisioni torri draghi livello minion | anima drago maggiore barone inibitori
    X = [df(1), df(3), df(5), df(21) / 5, df(23), df(7), df(9), df(11), df(15)]
    s = np.clip(r[:, 0] / 60, 3, 40) / 20 - 1; late = np.maximum(0, s)
    # Le voci comuni cambiano peso col tempo; quelle che arrivano tardi hanno una retta dal 20'.
    return np.stack([v for k, x in enumerate(X) for v in ((x, x * s, x * s * s) if k < 5 else (x, x * late))], 1)

def board(zfile):
    rng = np.random.default_rng(7)
    X, Y, T, G = [], [], [], []
    off = 0
    for d in D:
        h, r = d["head"], d["rows"].astype(np.float64)
        g = np.repeat(np.arange(len(h)), np.diff(d["ptr"]))
        m = good[off:off + len(h)][g] & (r[:, 0] >= 120) & (r[:, 0] < h[g, 3] - 20) & (rng.random(len(r)) < 0.35)
        r, g = r[m], g[m]
        X.append(shape(r))
        T.append(r[:, 0]); Y.append(h[g, 5]); G.append(g + off)
        off += len(h)
    A, T, Y, G = map(np.concatenate, (X, T, Y, G))
    s = np.clip(T / 60, 3, 40) / 20 - 1
    z = dict(line.rstrip().split(",") for line in open(zfile))
    draft = np.array([float(z.get(i, "nan")) for i in ids])[G]
    test = ~np.isnan(draft)

    def fit(A, y, base=0.0, ridge=1.0):
        k = A.std(0) + 1e-9
        A = A / k
        b = np.zeros(A.shape[1])
        for _ in range(20):
            p = 1 / (1 + np.exp(-(A @ b + base)))
            step = np.linalg.solve((A * (p * (1 - p))[:, None]).T @ A + ridge * np.eye(len(b)), A.T @ (y - p) - ridge * b)
            b += step
            if abs(step).max() < 1e-7: break
        return b / k

    def score(z, y):
        p = 1 / (1 + np.exp(-z))
        q = np.array_split(np.argsort(p), 10)
        return dict(logloss=round(float(-np.log(np.where(y == 1, p, 1 - p)).mean()), 4), accuracy=round(float(((p > .5) == y).mean()), 3),
                    ece=round(float(np.mean([abs(p[i].mean() - y[i].mean()) for i in q])), 4), bins=[[round(float(p[i].mean()), 3), round(float(y[i].mean()), 3)] for i in q])

    b = fit(A[~test], Y[~test])
    base = A[test] @ b
    # Peso della draft: imparato su meta' delle partite di prova, misurato sull'altra.
    half = G[test] % 2 == 0
    Z = (draft[test][:, None]) * np.stack([np.ones(test.sum()), s[test], s[test] ** 2], 1)
    w = fit(Z[half], Y[test][half], base[half])
    before, after = score(base[~half], Y[test][~half]), score((base + Z @ w)[~half], Y[test][~half])
    print("solo tabellone", {k: before[k] for k in ("logloss", "accuracy", "ece")}, "\ncon la draft ", {k: after[k] for k in ("logloss", "accuracy", "ece")})
    ok = ((base + Z @ w > 0) == Y[test])[~half]
    t = T[test][~half] / 60
    minute = {f"{a}-{a + 5}": round(float(ok[(t >= a) & (t < a + 5)].mean()), 3) for a in range(5, 40, 5)}
    print(minute, "draft al 5', 20', 35':", [round(float(w @ [1, x, x * x]), 2) for x in (-.75, 0, .75)])
    b = fit(A, Y)
    names = ["kills", "towers", "dragons", "level", "cs", "soul", "elder", "baron", "inhibs"]
    W, i = {}, 0
    for k, n in enumerate(names):
        size = 3 if k < 5 else 2
        W[n] = [round(float(v), 5) for v in b[i:i + size]]
        i += size
        print(f"  {n:8}", " ".join(f"{m}': {25 * float(np.dot(W[n], [1, x, x * x] if size == 3 else [1, max(0, x)])):+.2f}" for m, x in ((10, -.5), (20, 0), (30, .5))))
    W["draft"] = [round(float(v), 4) for v in w]
    module("board.js", "EloBoard", dict(know=practice(), stake=stakes(b), w=W, test=dict(n=int(len(np.unique(G[test][~half]))), minute=minute, **after)), "tools/stats/tables.py")

if "--z" in sys.argv: board(sys.argv[sys.argv.index("--z") + 1])
else: matches(); damage()
