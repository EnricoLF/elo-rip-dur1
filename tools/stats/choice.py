"""
Quando conviene un oggetto situazionale: dagli acquisti di builds.py a js/choice.js.

    python3 -I tools/stats/choice.py CARTELLA item.json profili.json [PROCESSI]

La regola di js/shop.js: si consiglia l'oggetto di base migliore, e uno situazionale lo
scavalca solo se ha un motivo che nelle partite conta davvero (proof) e se rende
abbastanza di piu' (edge). Qui si cercano i numeri giusti, senza deciderli a occhio:

  stima     per ogni acquisto, quanto rende ogni oggetto e quanto e' probabile che venga
            scelto, imparato da altre partite (a turno, un terzo alla volta)
  motivi    quanti punti vale davvero ogni tipo di motivo di js/counter.js
  prova     chi in quel momento ha preso il situazionale contro chi ha preso quello di
            base, contando di piu' le scelte rare: quello che si guadagna con la regola
  curva     quota di situazionali e guadagno, in vittorie e in corsia, per ogni soglia
  scelta    la soglia che lascia piu' spesso l'oggetto di base, tra quelle che conservano
            almeno l'80% del guadagno della migliore; e senza perdere in corsia
  conferma  la stessa regola sul 20% di partite piu' recenti, che non ha deciso niente

Si rilancia cosi' com'e' con piu' partite o con una patch nuova, dopo builds.py e matchups.py.
Con troppo poche partite js/choice.js resta quello di prima.
"""
import sys, os, json, shutil, subprocess, tempfile, numpy as np, multiprocessing as mp
HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matchups as m
ROLES, TURNS = m.ROLES, 3
BASE = (0.4, 0.2)       # di base: quasi la meta' di quanto si compra il primo, o uno su cinque
HABIT = 0.2             # a resa quasi uguale, quello piu' comprato
CAP = 3.                # quanti punti possono dare al massimo i motivi
PROOF = [.1, .2, .3, .4, .6, .8, 1.]        # punti che i motivi devono dare: sotto un decimo e' come non averne
EDGE = [0., .1, .2, .3, .4, .5, .6, .7, .8, 1., 1.25, 1.5, 2., 3.]
SCARCE = 0.01           # una scelta piu' rara di cosi' non pesa di piu'
KEEP = 0.8              # quanto del guadagno massimo si conserva scegliendo una soglia piu' prudente
ENOUGH = 1500000        # acquisti sotto i quali le soglie sono soprattutto caso (circa 60.000 partite)

def logistic(X, y, steps=8):
    b = np.zeros(X.shape[1])
    for _ in range(steps): p = 1 / (1 + np.exp(-X @ b)); b += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + 1e-6 * np.eye(len(b)), X.T @ (y - p))
    return 1 / (1 + np.exp(-X @ b))

def worn(A, mine):
    """Gli ultimi sei oggetti finiti che ogni nemico aveva gia' quando si e' comprato: [acquisto, ruolo, 6]."""
    fin = A["slot"] < 5; who = A["G"][fin].astype(np.int64) * 10 + A["seat"][fin]; key = who * 100000 + (A["when"][fin] * 60).astype(np.int64); o = np.argsort(key, kind="stable"); key, item = key[o], A["item"][fin][o]
    G, now, side = A["G"][mine].astype(np.int64), (A["when"][mine] * 60).astype(np.int64), A["seat"][mine] // 5; out = np.zeros((len(G), 5, 6), np.int16)
    for r in range(5):
        foe = (G * 10 + (1 - side) * 5 + r) * 100000; a, b = np.searchsorted(key, foe), np.searchsorted(key, foe + now)
        for k in range(6): at = b - 1 - k; ok = at >= a; out[ok, r, k] = item[at[ok]]
    return out

def work(job):
    folder, R, proffile, tmp = job; D = m.Role(folder, R); A = np.load(folder + "/acquisti.npz"); A = {k: A[k] for k in ("G", "seat", "when", "item", "slot", "role", "gap", "gap5")}
    mine = np.flatnonzero(A["role"] == R); foes = worn(A, mine); when, gap, gap5 = A["when"][mine], A["gap"][mine] / 1000., A["gap5"][mine]; del A
    # In corsia: chi e' davanti al suo avversario cinque minuti dopo, tolto quanto era gia' probabile.
    lane = np.full(len(mine), np.nan); q = np.flatnonzero((when < 16) & ((D.slot == 0) | (D.slot == 4)) & ~np.isnan(gap5)); g, t = np.clip(gap[q], -6, 6), when[q] / 10
    lane[q] = 100 * ((gap5[q] > 0) - logistic(np.stack([np.ones(len(q)), g, g * t, np.sign(g) * np.sqrt(np.abs(g)), t], 1), (gap5[q] > 0).astype(float)))
    cut = np.sort(np.unique(np.stack([D.t, D.G], 1), axis=0)[:, 0]); cut = cut[int(len(cut) * .8)]; new = D.t >= cut; turn = (D.G.astype(np.int64) * 2654435761 >> 16) % TURNS
    jobs = [("cerca", np.flatnonzero(~new & (turn != k)), np.flatnonzero(~new & (turn == k) & (D.slot < 5))) for k in range(TURNS)] + [("prova", np.flatnonzero(~new), np.flatnonzero(new & (D.slot < 5)))]
    parts = {"cerca": [], "prova": []}
    for name, learn, judge in jobs:
        M = {**D.choice(learn), **D.worth(learn)}; n = np.maximum(np.bincount(D.ci[learn], minlength=D.C), 1); mean = 100 * np.bincount(D.ci[learn], D.rest[learn], D.C) / n
        on = learn[~np.isnan(lane[learn])]; mlane = np.bincount(D.ci[on], lane[on], D.C) / np.maximum(np.bincount(D.ci[on], minlength=D.C), 1)
        for q in D.blocks(judge):
            op, o2, L = D.logits(M, q); hit = op == D.it[q][:, None]; ok = hit.any(1); q, op, o2, L, hit = q[ok], op[ok], o2[ok], L[ok], hit[ok]; none = op < 0; c = D.ci[q]
            s = M["base"][c[:, None], np.where(none, 0, op)] + np.einsum("ij,ikj->ik", D.Zw[q], M["slope"][o2]) + M["ylane"][o2, D.opp[q][:, None]] + sum(M["yteam"][o2, D.foe[q, x][:, None]] for x in D.others)
            parts[name].append(dict(ids=np.where(none, 0, D.its[np.where(none, 0, op)]).astype(np.int16), p=np.where(none, 0, m.soft(L)).astype(np.float32), b=np.where(none, 0, np.exp(M["lsh"][D.cp[q]])).astype(np.float32), s=np.where(none, 0, 100 * s).astype(np.float32),
                                    a=hit.argmax(1).astype(np.int8), y=(100 * D.rest[q] - mean[c]).astype(np.float32), lane=(lane[q] - mlane[c]).astype(np.float32), game=D.G[q], row=q))
        del M
    out = {}
    for name, l in parts.items():
        d = {k: np.concatenate([x[k] for x in l]) for k in l[0]}; q = d.pop("row"); file = f"{tmp}/{name}{R}"
        np.concatenate([D.champ[D.foe[q]].astype(np.int16), np.round(when[q]).astype(np.int16)[:, None], foes[q].reshape(-1, 30), d["ids"]], 1).tofile(file + ".in")
        subprocess.run(["node", HERE + "/tools/stats/reasons.mjs", proffile, file], check=True); d["why"] = np.fromfile(file + ".out", np.int8).reshape(len(q), 12, -1); os.remove(file + ".in"); os.remove(file + ".out"); os.replace(file + ".json", tmp + "/kinds.json"); del d["ids"]
        np.savez(file + ".npz", **d)
    print(ROLES[R], {k: len(np.load(f"{tmp}/{k}{R}.npz")["a"]) for k in parts}, flush=True); return R

def load(tmp, name):
    l = [np.load(f"{tmp}/{name}{R}.npz") for R in range(5)]; return {k: np.concatenate([d[k] for d in l]) for k in l[0].files}

def weigh(d, block=400000):
    """
    Quanto valgono, in punti veri, un punto stimato e ogni tipo di motivo, con l'errore.
    Un tipo raro da solo non si misura bene: ognuno e' tirato verso la media di tutti.
    """
    n, k = len(d["a"]), d["why"].shape[2] + 1; x = np.empty((n, k), np.float32)
    for at in range(0, n, block):
        q = slice(at, at + block); i = np.arange(len(d["a"][q])); X = np.concatenate([d["s"][q][:, :, None], d["why"][q] / np.float32(50)], 2); x[q] = X[i, d["a"][q]] - np.einsum("ij,ijk->ik", d["p"][q], X)
    x = x.astype(float); H = np.linalg.pinv(x.T @ x); raw = H @ (x.T @ d["y"]); e = d["y"] - x @ raw
    e = np.stack([np.bincount(d["game"], e * x[:, c]) for c in range(k)], 1); err = np.sqrt(np.maximum(np.diag(H @ (e.T @ e) @ H), 1e-12)); seen = (np.abs(x) > .1).sum(0)
    ok = np.r_[False, seen[1:] >= 1000]; grid = np.linspace(0, 2, 201); v = err[ok] ** 2; fit = []
    for t in grid: m_ = (raw[ok] / (v + t * t)).sum() / (1 / (v + t * t)).sum(); fit.append((((np.log(v + t * t) + (raw[ok] - m_) ** 2 / (v + t * t)).sum()), t, m_))
    _, t, mean = min(fit); w = np.where(ok, mean + (raw - mean) * t * t / (t * t + err ** 2 + 1e-12), max(mean, 0)); w[0] = raw[0]
    return w, raw, err, seen, mean, t

def error(e, game):
    """L'errore della media di e. Gli acquisti della stessa partita hanno lo stesso esito: contano come uno solo."""
    return np.sqrt((np.bincount(game, e - e.mean()) ** 2).sum()) / len(e)

def rule(d, w):
    """Per ogni acquisto: quali sono di base, i punti di ognuno, quelli che danno i motivi, e l'oggetto di base migliore."""
    b = d["b"]; none = b <= 0; top = b.max(1, keepdims=True); core = ((b >= top * BASE[0]) | (b >= BASE[1])) & ~none
    proof = np.minimum(CAP, d["why"] @ (w[1:] / 50).astype(np.float32)); value = w[0] * d["s"] + proof; score = value + HABIT * np.log(np.maximum(b, 1e-9))
    return core, none, value, score, proof, np.where(core, score, -99).argmax(1)

def swap(d, value, x, c, ok):
    """Quanto rende davvero prendere x invece di c in quelle partite: [vittorie, errore, corsia, errore]."""
    i = np.flatnonzero(ok); x, c, a = x[i], c[i], d["a"][i]
    if len(i) < 200: return [0., 0., 0., 0.]
    px, pc = np.maximum(d["p"][i, x], SCARCE), np.maximum(d["p"][i, c], SCARCE); wx, wc = (a == x) / px, (a == c) / pc
    mean = (d["p"][i] * value[i]).sum(1); q = value[i] - mean[:, None]; k = np.arange(len(i)); r = d["y"][i] - q[k, a]; e = q[k, x] - q[k, c] + wx / wx.mean() * r - wc / wc.mean() * r
    out = [e.mean(), error(e, d["game"][i])]; on = ~np.isnan(d["lane"][i]); l = d["lane"][i][on]
    if on.sum() < 200: return [*out, 0., 0.]
    ux, uc = wx[on], wc[on]; e = ux / ux.mean() * (l - (ux * l).sum() / ux.sum()) - uc / uc.mean() * (l - (uc * l).sum() / uc.sum())
    return [*out, (ux * l).sum() / ux.sum() - (uc * l).sum() / uc.sum(), error(e, d["game"][i][on])]

def first(R, proof):
    """Il situazionale migliore tra quelli con un motivo, e di quanto supera l'oggetto di base."""
    core, none, value, score, why, c = R; i = np.arange(len(c)); s = np.where(~core & ~none & (why >= proof), score, -99); x = s.argmax(1); return x, s[i, x] - score[i, c]

def sweep(d, R, proofs=PROOF, edges=EDGE):
    rows = []
    for f in proofs:
        x, more = first(R, f)
        for e in edges:
            ok = more >= e; g = swap(d, R[2], x, R[5], ok); share = ok.mean()
            rows.append(dict(proof=f, edge=e, share=100 * share, each=g[0], se=g[1], lane=g[2], lse=g[3], win=share * g[0], wse=share * g[1]))
    return rows

def choose(rows):
    """La soglia piu' prudente che conserva quasi tutto il guadagno della migliore. Se nessuna guadagna, niente situazionali."""
    fit = [r for r in rows if r["lane"] >= -r["lse"]]; best = max(fit, key=lambda r: r["win"], default=None)
    if not best or best["win"] <= best["wse"]: return None, best
    return min((r for r in fit if r["win"] >= KEEP * best["win"]), key=lambda r: r["share"]), best

def versus(d, R, f=None, e=None):
    """Quanto rende la regola intera contro comprare sempre il piu' comune, su tutti gli acquisti: [vittorie, errore, corsia, errore]."""
    x, u = R[5], d["b"].argmax(1)
    if f is not None: y, more = first(R, f); x = np.where(more >= e, y, x)
    ok = x != u; g = swap(d, R[2], x, u, ok); return [ok.mean() * v for v in g]

def show(r): return f"motivo da {r['proof']:.1f} punti, margine {r['edge']:+.2f}: situazionali {r['share']:5.2f}%, ognuno {r['each']:+.2f} ±{r['se']:.2f}, in corsia {r['lane']:+.2f} ±{r['lse']:.2f}, su tutti gli acquisti {r['win']:+.3f} ±{r['wse']:.3f}"

if __name__ == "__main__":
    folder, itemfile, proffile = sys.argv[1:4]; procs = int(sys.argv[4]) if len(sys.argv) > 4 else 3
    # TIENI: una cartella dove lasciare i conti lunghi, per riprovare solo la scelta.
    keep = os.environ.get("TIENI"); tmp = keep or tempfile.mkdtemp(dir=folder); os.makedirs(tmp, exist_ok=True)
    if not all(os.path.exists(f"{tmp}/{k}{R}.npz") for k in ("cerca", "prova") for R in range(5)):
        with mp.Pool(procs) as pool: pool.map(work, [(folder, R, proffile, tmp) for R in (3, 1, 2, 0, 4)], chunksize=1)
    d = load(tmp, "cerca"); kinds = json.load(open(tmp + "/kinds.json")); w, raw, err, seen, mean, wide = weigh(d)
    print(f"un punto stimato ne vale {raw[0]:.2f} ±{err[0]:.2f}; un motivo di forza 1 in media {mean:.2f}, con differenze vere di {wide:.2f}")
    for k, name in enumerate(kinds, 1): print(f"  {name:9s} misurato {raw[k]:+.2f} ±{err[k]:.2f} su {seen[k]:7d} acquisti, usato {max(w[k], 0):.2f}")
    # Un motivo che nelle partite non rende serve a spiegare, non a scegliere.
    w = np.maximum(w, 0); R = rule(d, w); rows = sweep(d, R); pick, best = choose(rows)
    f, e = (pick["proof"], pick["edge"]) if pick else (PROOF[0], 99.)
    for r in rows:
        if r["proof"] == f: print("*" if r is pick else " ", show(r))
    if best: print("  la migliore in assoluto:", show(best))
    size = len(d["a"]); del d, R; d = load(tmp, "prova"); R = rule(d, w); test = sweep(d, R, [f], [e])[0]; base, whole = versus(d, R), versus(d, R, f, e)
    print("conferma sulle partite piu' recenti:", show(test)); word = lambda g: f"vittorie {g[0]:+.2f} ±{g[1]:.2f}, corsia {g[2]:+.2f} ±{g[3]:.2f}"
    print("contro comprare sempre il piu' comune, su tutti gli acquisti: solo di base", word(base), "| con i situazionali", word(whole))
    r2 = lambda l: [round(float(v), 3) for v in l]; line = lambda r: r2([r["edge"], r["share"], r["each"], r["se"], r["lane"], r["lse"], r["win"], r["wse"]])
    out = dict(base=BASE, proof=f, edge=e, scale=round(float(w[0]), 2), worth=dict(zip(kinds, r2(w[1:]))), habit=HABIT, cap=CAP, meta=dict(n=size, late=len(d["a"]), curve=[line(r) for r in rows if r["proof"] == f], test=line(test), core=r2(base), whole=r2(whole)))
    if size < ENOUGH: print(f"solo {size} acquisti su {ENOUGH} che servono: js/choice.js resta quello di prima")
    else:
      with open(HERE + "/js/choice.js", "w") as fh: fh.write(f"// Generato da tools/stats/choice.py: non modificare a mano.\n(function (root) {{\n  const S = {json.dumps(out, separators=(',', ':'))};\n  if (typeof module !== \"undefined\") module.exports = S;\n  else root.EloChoice = S;\n}})(this);\n")
    if not keep: shutil.rmtree(tmp)
