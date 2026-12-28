"""
Con che cosa si parte, matchup per matchup: da quello che ha estratto openings.py a
js/starts.js.

    python3 -I tools/stats/starts.py CARTELLA item.json profili.json [prova]

Per ogni ruolo si confronta chi, con lo stesso campione contro lo stesso avversario di
corsia, e' partito con oggetti diversi. Due misure:
  corsia   chi e' avanti al 15', tra oro ed esperienza, pesati per quanto fanno vincere
  partita  chi vince la partita
L'effetto di un oggetto e' la somma di tre: quanto va bene a quel campione, quanto va
bene contro quell'avversario, e quello che cambia proprio in quel matchup. Ognuno e'
tirato verso zero quando le partite sono poche. La prova usa il 20% piu' recente.
"""
import sys, os, json, glob, numpy as np
HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patch as era
ROLES = ["top", "jungle", "mid", "adc"]      # da support si parte sempre con lo stesso
CORE = 0.15                                  # si consiglia solo cio' con cui parte almeno uno su sette
WIN = 0.25                                   # quanto pesa la partita rispetto alla corsia
HABIT = 0.001                                # a parita' o quasi, vince quello con cui si parte di solito

folder, itemfile, proffile = sys.argv[1:4]; TRY = len(sys.argv) > 4
items = {int(k): v for k, v in json.load(open(itemfile))["data"].items() if int(k) < 10000}
name = {int(k): v["id"] for k, v in json.load(open(proffile)).items()}
START = np.array(sorted(i for i, v in items.items() if v["maps"].get("11") and v["gold"]["purchasable"] and 350 <= v["gold"]["total"] <= 500 and not v.get("from") and i not in (2138, 2139, 2140)))

def logistic(X, y, steps=8):
    b = np.zeros(X.shape[1])
    for _ in range(steps):
        p = 1 / (1 + np.exp(-X @ b)); b += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + 1e-6 * np.eye(len(b)), X.T @ (y - p))
    return b

class Role:
    def __init__(s, G, R):
        side = lambda k: np.r_[G[:, R, k] - G[:, R + 5, k], G[:, R + 5, k] - G[:, R, k]].astype(float)
        both = lambda k: np.r_[G[:, R, k], G[:, R + 5, k]]
        s.t = both(0); s.patch = both(10); s.every = np.unique(G[:, 0, 10]); s.me = both(2); s.foe = np.r_[G[:, R + 5, 2], G[:, R, 2]]; s.won = both(3).astype(float); s.blue = np.r_[np.ones(len(G)), np.zeros(len(G))]
        bag = np.r_[G[:, R, 11:], G[:, R + 5, 11:]]; it = np.where(np.isin(bag, START), bag, 0)
        # Chi ne compra due parte con il primo per prezzo: capita di rado.
        s.item = it.max(1)
        s.gold = side(6) / 1000; xp = side(7) / 1000; X = np.c_[s.blue * 2 - 1, s.gold, xp]; b = logistic(X, s.won)
        s.lead = X[:, 1:] @ b[1:]; s.ahead = (s.lead > 0).astype(float); s.value = 1 / (1 + np.exp(-s.lead)); s.w = b[1:]
        ok = s.item > 0
        for k in ("t", "patch", "me", "foe", "won", "blue", "item", "gold", "lead", "ahead", "value"): setattr(s, k, getattr(s, k)[ok])
        s.champ = np.unique(np.r_[s.me, s.foe]); s.N = len(s.champ); s.its = np.unique(s.item); s.I = len(s.its)
        s.m, s.f, s.i = np.searchsorted(s.champ, s.me), np.searchsorted(s.champ, s.foe), np.searchsorted(s.its, s.item)
        s.pair = s.m * s.N + s.f
    def shares(s, r):
        """Con cosa si parte adesso (le patch vecchie contano meno, vedi patch.py), e quante partite ci sono in tutto."""
        n = np.zeros((s.N, s.I)); np.add.at(n, (s.m[r], s.i[r]), 1); return era.track(s.m[r], s.i[r], s.patch[r], s.every, s.N, s.I)[-1].astype(float), n
    def effects(s, r, y, rounds=60):
        """
        Quanto rende ogni oggetto: [campione, oggetto], [avversario, oggetto], [campione,
        avversario, oggetto]. Prima si toglie quanto vale l'oggetto per tutti, se no i tre
        effetti se lo contendono; poi torna in quello del campione.
        """
        N, I = s.N, s.I; m, f, i, p = s.m[r], s.f[r], s.i[r], s.pair[r]; y = y[r] - y[r].mean(); y = y - np.where(s.blue[r] > 0, y[s.blue[r] > 0].mean(), y[s.blue[r] < 1].mean()); noise = y.var()
        keys = [m * I + i, f * I + i, p * I + i]; size = [N * I, N * I, N * N * I]; cnt = [np.bincount(k, minlength=z) for k, z in zip(keys, size)]; ni = np.maximum(np.bincount(i, minlength=I), 1)
        # Nel matchup la media contiene anche l'oggetto stesso: di informazione vera resta questa.
        pn = np.maximum(np.bincount(p, minlength=N * N), 1); out = 1 - cnt[2][keys[2]] / pn[p]; eff = [np.bincount(k, out, z) for k, z in zip(keys, size)]
        E = [np.zeros(z) for z in size]; common = np.zeros(I); t2 = [noise * 4e-4] * 3; res = y - (np.bincount(p, y, N * N) / pn)[p]
        def step(new, old, key):
            nonlocal res
            d = (new - old)[key]; res = res - d + (np.bincount(p, d, N * N) / pn)[p]
        for _ in range(rounds):
            new = common + np.bincount(i, res, I) / ni; step(new, common, i); common = new
            for k in range(3):
                lam = noise / max(t2[k], 1e-12); new = (cnt[k] * E[k] + np.bincount(keys[k], res, size[k])) / (cnt[k] + lam); step(new, E[k], keys[k]); E[k] = new
                w = eff[k] > 1; t2[k] = float((new[w] ** 2 + noise / (eff[k][w] + lam)).mean())
        return [E[0].reshape(N, I) + common - common.mean(), E[1].reshape(N, I), E[2].reshape(N, N, I)], [t ** .5 for t in t2]
    def pull(s, r, cautious=60):
        """Quanto un oggetto si sceglie in piu' contro quell'avversario, rispetto al solito di quel campione."""
        N, I = s.N, s.I; m, f, i = s.m[r], s.f[r], s.i[r]; sh, _ = s.shares(r); O = np.zeros((N, I)); np.add.at(O, (f, i), 1); n = np.zeros((N, N)); np.add.at(n, (f, m), 1)
        foe = np.log((O + cautious) / (n @ sh + cautious)); p = sh[:, None] * np.exp(foe)[None]; p /= np.maximum(p.sum(-1, keepdims=True), 1e-9)
        o = np.bincount(s.pair[r] * I + i, minlength=N * N * I).reshape(N, N, I); return foe[None] + np.log((o + cautious * p + 1e-3) / (n.T[..., None] * p + cautious * p + 1e-3))
    def judge(s, r, pick):
        """Chi e' partito con il consigliato contro chi e' partito con altro: stesso campione, stesso avversario."""
        best = pick[s.m[r], s.f[r]]; ok = best >= 0; r, h = r[ok], (best[ok] == s.i[r[ok]]).astype(float); g = np.unique(s.pair[r], return_inverse=True)[1]; n = np.bincount(g)
        dem = lambda v: v - (np.bincount(g, v) / n)[g]; x = dem(h)
        return {k: (float((dem(getattr(s, k)[r]) * x).sum()), float((x * x).sum()), float(getattr(s, k)[r].var())) for k in ("ahead", "won", "gold")}, float(h.mean())

def best(score, share): return np.where(share >= .08, score, -9).argmax(-1)

RULE = "quello dell'app"
def pack(v, step, zero=80): return "".join(chr(int(x)) for x in zero + np.clip(np.round(np.asarray(v) / step), 35 - zero, 125 - zero)).replace("\\", "[")
def tables(D):
    """Le schede per l'app, da tutte le partite."""
    r = np.arange(len(D.t)); sh, n = D.shares(r); L, _ = D.effects(r, D.value); W, _ = D.effects(r, D.won); out = {}
    to = np.cov(D.ahead, D.value)[0, 1] / D.value.var()          # dalla misura fine a "avanti al 15'"
    def usual(y, k=120):
        """Quanto va di solito quel campione contro quell'avversario, tirato verso la somma dei due."""
        N = D.N; cm = np.bincount(D.m, minlength=N); a = (np.bincount(D.m, y - .5, N)) / (cm + k); b = np.bincount(D.f, y - .5 - a[D.m], N) / (np.bincount(D.f, minlength=N) + k)
        g = np.bincount(D.pair, minlength=N * N); e = np.bincount(D.pair, y - .5 - a[D.m] - b[D.f], N * N) / (g + k); return .5 + a[:, None] + b[None] + e.reshape(N, N), g.reshape(N, N)
    lane, games = usual(D.ahead); won, _ = usual(D.won); order = [int(np.searchsorted(D.champ, k)) if k in D.champ else -1 for k in NAMES]; at = np.array(order); known = at >= 0
    row = lambda v, step, zero=80: pack(np.where(known, v[at], 0), step, zero)
    for m, k in enumerate(D.champ):
        if n[m].sum() < 150 or k not in name: continue
        pick = [j for j in np.argsort(-sh[m]) if sh[m, j] >= CORE]
        if len(pick) < 2: continue
        # Gli effetti si contano rispetto alla media di chi gioca quel campione.
        eff = lambda E: (lambda t: t - (t * sh[m]).sum(-1, keepdims=True))(E[0][m][None] + E[1] + E[2][m]); l, w = eff(L) * to, eff(W)
        out[name[k]] = dict(n=pack(np.where(known, np.sqrt(games[m][at]), 0), 1, 35), lane=row(lane[m] - .5, .005), won=row(won[m] - .5, .005),
                            items=[[int(D.its[j]), round(100 * sh[m, j]), row(l[:, j], .0015), row(w[:, j], .001)] for j in pick])
    return out, round(float(to), 3)

if __name__ == "__main__":
    f = folder + "/avvii.npz"; rows = np.load(f)["rows"] if os.path.exists(f) else np.concatenate([np.load(x) for x in sorted(glob.glob(folder + "/avvii*_*.npy"))])
    G = rows.reshape(-1, 10, rows.shape[1]); cut = np.sort(G[:, 0, 0])[int(len(G) * .8)]; print("partite", len(G))
    total = {}; result = {}; scale = {}; NAMES = sorted(name, key=name.get)
    for R, ro in enumerate(ROLES):
        D = Role(G, R); old, new = np.flatnonzero(D.t < cut), np.flatnonzero(D.t >= cut); sh, n = D.shares(old); two = (sh >= .08).sum(1) >= 2
        L, tl = D.effects(old, D.value); W, tw = D.effects(old, D.won); print(ro, "pesi oro/esperienza", D.w.round(2), "ampiezza corsia", np.round(np.array(tl) * 100, 2), "partita", np.round(np.array(tw) * 100, 2))
        full = lambda E, parts: np.broadcast_to(sum([E[0][:, None, :] if 0 in parts else 0, E[1][None] if 1 in parts else 0, E[2] if 2 in parts else 0]), S3.shape)
        S3 = np.broadcast_to(sh[:, None], (D.N, D.N, D.I)); lg = np.log(np.maximum(S3, 1e-6)); top = lg - lg.max(-1, keepdims=True); core = np.where(top > np.log(.4), 0, -9)
        pull = D.pull(old); like = lg + pull; plans = {"piu' scelto": S3, "piu' scelto nel matchup": like, "corsia, campione": full(L, [0]), "corsia, matchup": full(L, [0, 1, 2]), "partita, matchup": full(W, [0, 1, 2])}
        both = full(L, [0, 1, 2]); win = full(W, [0, 1, 2]); plans[RULE] = both + WIN * win + HABIT * lg + np.where(S3 >= CORE, 0, -9)
        plans["di base (0.4 del primo)"] = core + both + WIN * win
        for k, sc in plans.items():
            pk = np.where(two[:, None], best(sc, S3), -1); j, follow = D.judge(new, pk); t = total.setdefault(k, {})
            for q, (a, b, v) in j.items(): c = t.setdefault(q, [0, 0, 0, 0]); c[0] += a; c[1] += b; c[2] += b * b / b * v; c[3] += 1
            print("  ", k.ljust(24), "segue", round(follow, 2), {q: f"{(100 if q != 'gold' else 1000) * a / b:+.2f} ±{(100 if q != 'gold' else 1000) * (v / b) ** .5:.2f}" for q, (a, b, v) in j.items()})
    print("insieme"); [print("  ", k.ljust(24), {q: f"{(100 if q != 'gold' else 1000) * a / b:+.2f} ±{(100 if q != 'gold' else 1000) * (c / b / b) ** .5:.2f}" for q, (a, b, c, _) in t.items()}) for k, t in total.items()]
    if not TRY:
        for R, ro in enumerate(ROLES): result[ro], scale[ro] = tables(Role(G, R)); print(ro, "campioni con una scelta vera", len(result[ro]))
        say = lambda k: {q: [round((100 if q != "gold" else 1000) * a / b, 2), round((100 if q != "gold" else 1000) * (c / b / b) ** .5, 2)] for q, (a, b, c, _) in total[k].items()}
        text = json.dumps(dict(meta=dict(matches=len(G), core=CORE, win=WIN, habit=HABIT, scale=scale, test=dict(app=say(RULE), usual=say("piu' scelto"))), champs=[name[k] for k in NAMES], roles=result), ensure_ascii=False, separators=(",", ":"))
        with open(HERE + "/js/starts.js", "w") as fh: fh.write(f"// Generato da tools/stats/starts.py: non modificare a mano.\n(function (root) {{\n  const S = {text};\n  if (typeof module !== \"undefined\") module.exports = S;\n  else root.EloStarts = S;\n}})(this);\n")
        print("starts.js", len(text) // 1024, "KB")
