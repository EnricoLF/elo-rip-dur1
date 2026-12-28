"""
Oggetti contro chi si ha davanti: dagli acquisti preparati da builds.py a js/matchups.js.

    python3 -I tools/stats/matchups.py CARTELLA item.json profili.json [PROCESSI]

Sopra a quello che un campione compra di solito, e alle categorie di js/builds.js
(danni, tank, cure...), impara per ogni ruolo:
  corsia   quanto un oggetto si compra in piu' o in meno contro quell'avversario
  squadra  lo stesso per ognuno degli altri quattro nemici
  coppia   quello che cambia proprio in quel campione contro campione
  resa     quanto si vince in piu' comprandolo, tolta la forza del nemico in se'
Ogni effetto e' un rapporto tra acquisti visti e previsti, tirato verso zero
quando le partite sono poche. La prova usa il 20% di partite piu' recenti.
"""
import sys, os, json, numpy as np, multiprocessing as mp
HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patch as era
ROLES = ["top", "jungle", "mid", "adc", "support"]
LANE, TEAM, PAIR = 20, 60, 60   # partite "di prudenza" per ogni effetto
RARE = 0.1                      # si consiglia solo cio' che sceglie almeno uno su dieci
CUT = 0.1                       # sotto questo, la differenza tra coppie non si salva

class Role:
    def __init__(self, folder, R):
        D = np.load(folder + "/acquisti.npz"); m = D["role"] == R; g = lambda k: D[k][m]; self.R = R
        self.slot, self.me, self.item, self.rest, self.Z, self.foe, cell, self.t, self.G = [g(k) for k in ("slot", "me", "item", "rest", "Z", "foe", "cell", "t", "G")]
        self.slot, self.me, self.item, self.foe = [x.astype(int) for x in (self.slot, self.me, self.item, self.foe)]
        u, self.ci = np.unique(cell, return_inverse=True); self.C = len(u); size = np.bincount(self.ci)
        self.Zw = self.Z - np.stack([np.bincount(self.ci, self.Z[:, k])  / size for k in range(5)], 1)[self.ci].astype(np.float32)
        self.champ = np.unique(np.r_[self.me, self.foe.ravel()]); cx = np.full(1200, -1); cx[self.champ] = np.arange(len(self.champ)); self.N = len(self.champ)
        self.its = np.unique(self.item); ix = np.full(10000, -1); ix[self.its] = np.arange(len(self.its)); self.I = len(self.its); self.I2 = 2 * self.I
        self.cell_champ = np.zeros(self.C, int); self.cell_champ[self.ci] = cx[self.me]; self.foe = cx[self.foe]; self.opp = self.foe[:, R]; self.it = ix[self.item]
        # Le quote cambiano a ogni patch: ogni acquisto si confronta con quelle della sua (vedi patch.py).
        self.patch = g("patch").astype(int); self.every = np.unique(D["patch"]).astype(int); self.now = len(self.every) - 1; self.cp = self.ci + self.C * np.searchsorted(self.every, self.patch)
        # Il primo oggetto risponde agli avversari in modo diverso da quelli dopo.
        self.late = ((self.slot > 0) & (self.slot < 4)).astype(int); self.il = self.it + self.I * self.late
        self.others = [s for s in range(5) if s != R]

    # ---------- scelta ----------
    def shares(self, r): return era.track(self.ci[r], self.it[r], self.patch[r], self.every, self.C, self.I)
    def options(self, r):
        n = np.bincount(self.ci[r], minlength=self.C); S = self.shares(r).reshape(-1, self.I); S[np.tile(n, len(self.every)) < 100] = 0; c, i = np.nonzero(S >= .03); sh = S[c, i]; o = np.lexsort((-sh, c)); c, i, sh = c[o], i[o], sh[o]
        pos = np.arange(len(c)) - np.searchsorted(c, c); f = pos < 12; opt, lsh = np.full((len(S), 12), -1), np.full((len(S), 12), -50.); opt[c[f], pos[f]] = i[f]; lsh[c[f], pos[f]] = np.log(sh[f])
        return opt, lsh
    def prefs(self, r):
        il, z = self.il[r], self.Zw[r]; n = np.maximum(np.bincount(il, minlength=self.I2), 1); out = np.zeros((self.I2, 5))
        for k in range(5):
            mu = np.bincount(il, z[:, k], self.I2) / n; va = np.bincount(il, z[:, k] ** 2, self.I2) / n - mu ** 2; ok = n >= 1500; out[ok, k] = mu[ok] / va[ok]
        return out
    def logits(self, M, q, full=True):
        c = self.ci[q]; op = M["opt"][self.cp[q]]; o2 = np.where(op < 0, 0, op) + self.I * self.late[q][:, None]; L = M["lsh"][self.cp[q]] + np.einsum("ij,ikj->ik", self.Zw[q], M["pref"][o2])
        if full:
            L = L + M["lane"][o2, self.opp[q][:, None]] + M["pair"][self.cell_champ[c][:, None], self.opp[q][:, None], o2]
            for s in self.others: L += M["team"][o2, self.foe[q, s][:, None]]
        L[op < 0] = -50; return op, o2, L
    def blocks(self, r, n=300000):
        for s in range(0, len(r), n): yield r[s:s + n]
    def choice(self, r, pref=None, rounds=2):
        I2, N = self.I2, self.N; opt, lsh = self.options(r)
        M = dict(opt=opt, lsh=lsh, pref=self.prefs(r) if pref is None else pref, lane=np.zeros((I2, N)), team=np.zeros((I2, N)), pair=np.zeros((N, N, I2), np.float32))
        for _ in range(rounds):
            for part, k0 in (("team", TEAM), ("lane", LANE), ("pair", PAIR)):
                O, E = np.zeros(M[part].size), np.zeros(M[part].size); old = M[part].ravel()
                for q in self.blocks(r):
                    op, o2, L = self.logits(M, q); hit = op == self.it[q][:, None]; ok = hit.any(1); q, op, o2, hit, p = q[ok], op[ok], o2[ok], hit[ok], np.where(op[ok] < 0, 0, soft(L[ok]))
                    for s in self.others if part == "team" else [self.R]:
                        key = o2 * N + self.foe[q, s][:, None] if part != "pair" else (self.cell_champ[self.ci[q]][:, None] * N + self.opp[q][:, None]) * I2 + o2
                        O += np.bincount(key[hit], minlength=len(O)); E += np.bincount(key.ravel(), (p * np.exp(-old[key])).ravel(), len(E))
                M[part] = np.clip(np.log((O + k0) / (E + k0)), -2.2, 2.2).reshape(M[part].shape).astype(M[part].dtype)
        return M

    # ---------- resa ----------
    def worth(self, r):
        C, I, I2, N, R = self.C, self.I, self.I2, self.N, self.R; ci, it, il, fo, z = self.ci[r], self.it[r], self.il[r], self.foe[r], self.Zw[r]
        y = self.rest[r].astype(float); y -= (np.bincount(ci, y, C) / np.maximum(np.bincount(ci, minlength=C), 1))[ci]; y -= z @ np.linalg.lstsq(z, y, rcond=None)[0]
        slope, err = np.zeros((I2, 5)), np.ones((I2, 5)); by = np.argsort(il, kind="stable")
        for q in np.split(by, np.flatnonzero(np.diff(il[by])) + 1):
            if len(q) < 1500: continue
            A = np.c_[np.ones(len(q)), z[q]]; H = np.linalg.inv(A.T @ A + 1e-6 * np.eye(6)); slope[il[q[0]]] = (H @ (A.T @ y[q]))[1:]; err[il[q[0]]] = np.sqrt(np.diag(H)[1:]) * y.std()
        ok = err[:, 0] < 1
        for k in range(5): t2 = max(0, (slope[ok, k] ** 2 - err[ok, k] ** 2).mean()); slope[ok, k] *= t2 / (t2 + err[ok, k] ** 2)
        key = ci * I + it; cnt = np.bincount(key, minlength=C * I).reshape(C, I); eff = np.bincount(key, y, C * I).reshape(C, I) / np.maximum(cnt, 1); tot = cnt.sum(1, keepdims=True); sh = self.shares(r)[self.now]
        big = (cnt >= 40) & (sh >= .03); lg = np.log(np.maximum(sh, 1e-9)); w = cnt * big; L = lg - ((w * lg).sum(1) / np.maximum(w.sum(1), 1))[:, None]; kappa = (w * L * eff).sum() / (w * L * L).sum()
        v = y.var() * np.maximum(1 / np.maximum(cnt, 1) - 1 / np.maximum(tot, 1), 1e-9); dev = eff - kappa * L; t2 = spread(dev[big], v[big], .001); base = kappa * L + dev * t2 / (t2 + v)
        # Prima si toglie quanto vale ogni nemico, chiunque compri cosa; poi il matchup in se'.
        y = y - base[ci, it] - np.einsum("ij,ij->i", z, slope[il]); phase = np.minimum(self.slot[r], 4)
        for _ in range(2):
            for s in range(5): k = phase * N + fo[:, s]; y = y - (np.bincount(k, y, 5 * N) / np.maximum(np.bincount(k, minlength=5 * N), 1))[k]
        def shrink(y, key, n):
            c = np.bincount(key, minlength=n); e = np.bincount(key, y, n) / np.maximum(c, 1); v = y.var() / np.maximum(c, 1); t2 = spread(e[c >= 30], v[c >= 30], 0); return e * t2 / (t2 + v)
        k = (self.cell_champ[ci] * 5 + phase) * N + fo[:, R]; y = y - shrink(y, k, 5 * N * N)[k]
        k = il * N + fo[:, R]; lane = shrink(y, k, I2 * N); y = y - lane[k]
        team = shrink(np.tile(y, 4), np.concatenate([il * N + fo[:, s] for s in self.others]), I2 * N)
        return dict(base=base, slope=slope, ylane=lane.reshape(I2, N), yteam=team.reshape(I2, N))

    # ---------- prova ----------
    def judge(self, M, r):
        """Chi ha preso il consigliato contro chi ha preso altro: stesso campione, stesso avversario, stesso momento."""
        r = r[self.slot[r] < 5]; group = np.unique(self.ci[r].astype(np.int64) * self.N + self.opp[r], return_inverse=True)[1]; out = {}
        rows = dict(usual=(False, .2), matchup=(True, RARE)); hits = {k: np.full(len(r), -1.) for k in rows}; ll = {k: [0., 0, 0] for k in rows}; at = 0
        for q in self.blocks(r):
            for k, (full, cut) in rows.items():
                op, o2, L = self.logits(M, q, full); p = soft(L); hit = op == self.it[q][:, None]; ok = hit.any(1); ll[k][0] -= np.log(p[hit]).sum(); ll[k][1] += hit[ok][np.arange(ok.sum()), p[ok].argmax(1)].sum(); ll[k][2] += ok.sum()
                s = M["base"][self.ci[q][:, None], np.where(op < 0, 0, op)] + np.einsum("ij,ikj->ik", self.Zw[q], M["slope"][o2])
                if full: s = s + M["ylane"][o2, self.opp[q][:, None]] + sum(M["yteam"][o2, self.foe[q, x][:, None]] for x in self.others)
                s = np.where(op < 0, -99, s - ((p < cut) & (p < p.max(1, keepdims=True)))); hits[k][at:at + len(q)] = np.where(ok, op[np.arange(len(q)), s.argmax(1)] == self.it[q], -1)
            at += len(q)
        for k, h in hits.items():
            ok = h >= 0; g = group[ok]; n = np.maximum(np.bincount(g), 1); dem = lambda v: v - (np.bincount(g, v) / n)[g]; y, x = dem(self.rest[r][ok].astype(float)), dem(h[ok]); out[k] = [(y * x).sum() / y.var(), (x * x).sum() / y.var(), *ll[k]]
        return out

def soft(L): p = np.exp(L - L.max(1, keepdims=True)); return p / p.sum(1, keepdims=True)
def spread(dev, v, low):
    """Ampiezza vera degli effetti: quella che rende piu' probabili gli scarti visti, dato il rumore."""
    grid = np.linspace(low, .04, 161) ** 2; return grid[np.argmin([(np.log(v + t) + dev ** 2 / (v + t)).sum() for t in grid])]
# Un numero per carattere: 80 e' zero, un passo e' un ventesimo.
def pack(v, step):
    n = np.clip(np.round(np.asarray(v) / step), -45, 45); return "".join(chr(int(x)) for x in 80 + n) if n.any() else ""

def work(job):
    folder, R, names = job; D = Role(folder, R); B = json.loads(open(HERE + "/js/builds.js").read().split("const S = ")[1].split(";\n  if")[0])
    cut = np.sort(np.unique(np.stack([D.t, D.G], 1), axis=0)[:, 0]); cut = cut[int(len(cut) * .8)]; old, new = np.flatnonzero(D.t < cut), np.flatnonzero(D.t >= cut)
    M = {**D.choice(old), **D.worth(old)}; test = D.judge(M, new); del M
    pref = np.zeros((D.I2, 5))
    for k, i in enumerate(D.its):
        for late, f in enumerate(B["fit"].get(str(i), [0, 0])):
            if f: pref[k + D.I * late] = f[:5]
    every = np.arange(len(D.t)); M = {**D.choice(every, pref), **D.worth(every)}
    used, shown, cc = set(), {}, D.cell_champ
    for champ, roles in B["builds"].items():
        for slot, (_, rows) in roles.get(ROLES[R], {}).items():
            for i, *_ in rows: k = int(np.searchsorted(D.its, i)) + D.I * (slot in "234"); used.add(k); shown.setdefault(champ, set()).add(k)
    label = lambda k: str(D.its[k % D.I]) + ("+" if k >= D.I else ""); order = [int(np.flatnonzero(D.champ == n)[0]) if n in D.champ else -1 for n in names]
    row = lambda T, k, step: pack([T[k, j] if j >= 0 else 0 for j in order], step)
    items = {label(k): v for k in sorted(used) if any(v := [row(M["lane"], k, .05), row(M["team"], k, .05), row(M["ylane"] * 100, k, .1), row(M["yteam"] * 100, k, .1)])}
    pairs = {}
    for k, n in enumerate(D.champ):
        if names.get(n) not in shown: continue
        for i in shown[names[n]]:
            for j in np.flatnonzero(np.abs(M["pair"][k, :, i]) >= CUT): pairs.setdefault(names[n], {}).setdefault(names[D.champ[j]], {})[label(i)] = round(float(M["pair"][k, j, i]) * 20)
    return ROLES[R], test, items, pairs

if __name__ == "__main__":
    folder, itemfile, proffile = sys.argv[1:4]; names = {int(k): v["id"] for k, v in json.load(open(proffile)).items()}; names = dict(sorted(names.items(), key=lambda x: x[1]))
    with mp.Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 2) as pool: done = pool.map(work, [(folder, R, names) for R in (3, 1, 2, 0, 4)], chunksize=1)
    test = {}
    for k in ("usual", "matchup"):
        a = np.array([d[1][k] for d in done]); s = a.sum(0); test[k] = dict(gain=round(100 * s[0] / s[1], 2), se=round(100 / np.sqrt(s[1]), 2), loss=round(s[2] / s[4], 4), top=round(s[3] / s[4], 3), n=int(s[4]))
        print(k, test[k], {d[0]: round(100 * d[1][k][0] / d[1][k][1], 2) for d in done})
    out = dict(meta=dict(rare=RARE, test=test), champs=list(names.values()), items={d[0]: d[2] for d in done}, pairs={d[0]: d[3] for d in done}); text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    with open(HERE + "/js/matchups.js", "w") as fh: fh.write(f"// Generato da tools/stats/matchups.py: non modificare a mano.\n(function (root) {{\n  const S = {text};\n  if (typeof module !== \"undefined\") module.exports = S;\n  else root.EloMatchups = S;\n}})(this);\n")
    print("matchups.js", len(text) // 1024, "KB, coppie", sum(len(v) for d in done for c in d[3].values() for v in c.values()))
