"""
Oggetti, tempi e jungler: da quello che ha estratto story.py a js/builds.js.

    node tools/stats/profile.mjs > profili.json
    python3 -I tools/stats/builds.py CARTELLA item.json profili.json

Un oggetto finito tardi, o comprato quando si e' avanti, "vince" di piu' senza
merito. Per questo ogni acquisto si confronta con la probabilita' di vittoria che
quella partita aveva in quel minuto (dall'oro): conta solo quanto si vince in piu',
rispetto a chi in quel punto, con lo stesso campione, ha comprato altro.
"""
import sys, os, json, glob, numpy as np
from collections import defaultdict
HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patch as era
ROLES = ["top", "jungle", "mid", "adc", "support"]
folder, itemfile, proffile = sys.argv[1:4]
limit = int(sys.argv[4]) if len(sys.argv) > 4 else None

parts = [np.load(f) for f in sorted(glob.glob(folder + "/s*.npz"))[:limit]]
cat = lambda k: np.concatenate([d[k] for d in parts])
def pointers(k):
    out, o = [np.array([0])], 0
    for d in parts: out.append(d[k][1:] + o); o += d[k][-1]
    return np.concatenate(out)
head, champs, frames, buys, seen = cat("head"), cat("champs").astype(int), cat("frames"), cat("buys"), cat("seen")
fp, bp, sp = pointers("fp"), pointers("bp"), pointers("sp")
n = len(head); win = head[:, 2]
items = {int(k): v for k, v in json.load(open(itemfile))["data"].items() if int(k) < 10000}
prof = json.load(open(proffile))
name = {int(k): v["id"] for k, v in prof.items()}
P = np.zeros((1200, 5, 6))
for k, v in prof.items(): P[int(k)] = v["r"]
print("partite", n, "acquisti", len(buys))

# ---------- quanto vale il vantaggio, minuto per minuto ----------
mins = frames[:, 0] / 60; gold = frames[:, 1:11].astype(float); fm = np.repeat(np.arange(n), np.diff(fp))
lead = (gold[:, :5].sum(1) - gold[:, 5:].sum(1)) / 1000
def basis(d, m):
    s = np.clip(m, 2, 40) / 20 - 1; q = np.sign(d) * np.sqrt(np.abs(d))
    return np.stack([d, d * s, d * s * s, q, q * s], 1)
def logistic(X, y, steps=8):
    b = np.zeros(X.shape[1])
    for _ in range(steps):
        p = 1 / (1 + np.exp(-X @ b)); b += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + 1e-6 * np.eye(len(b)), X.T @ (y - p))
    return b

# ---------- acquisti ----------
KIND = np.zeros(10000, int)   # 1 oggetto finito, 2 stivali, 3 acquisto iniziale
for k, v in items.items():
    g = v["gold"]["total"]
    if not v["maps"].get("11") or not v["gold"]["purchasable"]: continue
    if "Boots" in v["tags"]: KIND[k] = 2 if "1001" in v.get("from", []) else 0
    elif g >= 1600 and not v.get("into") and v.get("from"): KIND[k] = 1
    elif 350 <= g <= 500 and not v.get("from") and k not in (2138, 2139, 2140): KIND[k] = 3
bm = np.repeat(np.arange(n), np.diff(bp)); seat, item, when = buys.T
kind = KIND[item]; keep = (kind > 0) & ((kind != 3) | (when < 90)); o = np.flatnonzero(keep)
who = (bm[o] * 10 + seat[o]).astype(np.int64); order = np.lexsort((when[o], kind[o], who)); o, who = o[order], who[order]
_, first = np.unique(who * 10000 + item[o], return_index=True); m = np.zeros(len(o), bool); m[first] = True; o, who = o[m], who[m]
group = who * 4 + kind[o]; new = np.r_[True, group[1:] != group[:-1]]; idx = np.arange(len(o)); place = idx - np.maximum.accumulate(np.where(new, idx, 0))
kd = kind[o]; ok = (kd == 1) | (place == 0); o, who, place, kd = o[ok], who[ok], place[ok], kd[ok]
G, seat, item, when = bm[o], seat[o], item[o], when[o] / 60
side, role = seat // 5, seat % 5
f = fp[G] + np.minimum(when.astype(int), np.diff(fp)[G] - 1); sign = 1 - 2 * side
won = np.where(side == 0, win[G], 1 - win[G]).astype(float)
# Oltre al vantaggio di squadra conta di chi e': quanto sta avanti chi compra sul suo avversario.
own = np.clip((gold[f, seat] - gold[f, (seat + 5) % 10]) / 1000, -6, 6); s_ = np.clip(when, 2, 40) / 20 - 1
A = np.c_[sign, basis(lead[f] * sign, when), np.where(role[:, None] == np.arange(5), own[:, None], 0), own * s_, np.eye(5)[role]]
before = 1 / (1 + np.exp(-A @ logistic(A[::4], won[::4]))); del A
rest = won - before
# Posto nella sequenza: 0-3 oggetti finiti (dal quarto in poi insieme), 4 stivali, 5 inizio.
slot = np.where(kd == 1, np.minimum(place, 3), kd + 2)
me = champs[G, seat]; cell = me * 100 + role * 10 + slot
cells, ci = np.unique(cell, return_inverse=True); size = np.bincount(ci)
within = lambda v: v - (np.bincount(ci, v) / size)[ci]

# ---------- la squadra che si ha davanti ----------
T = P[champs.reshape(-1, 2, 5), np.arange(5)]
CTX = ["phys", "tanks", "heal", "dive", "cc"]
# Prima squadra per squadra, poi per acquisto: gli acquisti sono milioni.
X = np.stack([(T[..., 0] * T[..., 1]).sum(2) / T[..., 1].sum(2), T[..., 2].sum(2), T[..., 3].sum(2), T[..., 4].sum(2), T[..., 5].sum(2)], 2)[G, 1 - side]
mean, sd = X.mean(0), X.std(0); Z = (X - mean) / sd
Zw = np.stack([within(Z[:, c]) for c in range(len(CTX))], 1)

# L'oro in piu' o in meno del proprio avversario, adesso e cinque minuti dopo.
gap = (gold[f, seat] - gold[f, (seat + 5) % 10]).astype(np.float32); f5 = f + 5; gap5 = np.full(len(f), np.nan, np.float32); on = f5 < fp[G + 1]
gap5[on] = gold[f5[on], seat[on]] - gold[f5[on], (seat[on] + 5) % 10]

# Gli stessi acquisti servono a matchups.py e a choice.py.
np.savez(folder + "/acquisti.npz", G=G.astype(np.int32), t=head[G, 0], role=role.astype(np.int8), slot=slot.astype(np.int8), me=me.astype(np.int16), item=item.astype(np.int16),
         rest=rest.astype(np.float32), Z=Z.astype(np.float32), foe=champs.reshape(-1, 2, 5)[G, 1 - side].astype(np.int16), cell=ci.astype(np.int32),
         seat=seat.astype(np.int8), when=when.astype(np.float32), gap=gap, gap5=gap5, patch=head[G, 1].astype(np.int16))

every = np.unique(head[:, 1]); its, it = np.unique(item, return_inverse=True)
def learn(use):
    """Effetti da un sottoinsieme di acquisti. Restituisce anche come usarli."""
    r = rest[use]; c, i, z = ci[use], item[use], Zw[use]
    # Il primo oggetto risponde poco agli avversari, quelli dopo molto: due schede separate.
    ii = i + 10000 * ((slot[use] > 0) & (slot[use] < 4))
    base = np.bincount(c, r, len(cells)) / np.maximum(np.bincount(c, minlength=len(cells)), 1)
    y = r - base[c]
    y = y - z @ np.linalg.lstsq(z, y, rcond=None)[0]
    # Per oggetto: quanto lo si sceglie in piu' (pref) e quanto rende in piu' (slope) in ogni contesto.
    pref, slope, err = np.zeros((20000, len(CTX))), np.zeros((20000, len(CTX))), np.ones((20000, len(CTX)))
    by = np.argsort(ii, kind="stable"); cut = np.flatnonzero(np.diff(ii[by])) + 1
    for q in np.split(by, cut):
        if len(q) < 1500: continue
        A = np.c_[np.ones(len(q)), z[q]]; H = np.linalg.inv(A.T @ A + 1e-6 * np.eye(A.shape[1]))
        pref[ii[q[0]]] = z[q].mean(0) / z[q].var(0); s = H @ (A.T @ y[q]); slope[ii[q[0]]] = s[1:]; err[ii[q[0]]] = np.sqrt(np.diag(H)[1:]) * y.std()
    have_ = err[:, 0] < 1; later = np.arange(20000) >= 10000
    for c_, have in [(c_, h) for c_ in range(len(CTX)) for h in (have_ & later, have_ & ~later)]:   # quanto e' segnale e quanto rumore
        t2 = max(0, (slope[have, c_] ** 2 - err[have, c_] ** 2).mean()); slope[have, c_] *= t2 / (t2 + err[have, c_] ** 2 + 1e-12)
    # Per campione, ruolo e posto: resa di ogni oggetto, tirata verso cio' che dice la scelta.
    key = c.astype(np.int64) * 10000 + i; u, k, cnt = np.unique(key, return_inverse=True, return_counts=True)
    eff = np.bincount(k, y) / cnt; uc, ui = u // 10000, u % 10000
    # Quanto si compra adesso: le patch vecchie contano meno. Quanto rende, da tutte.
    share = era.track(c, it[use], head[G[use], 1], every, len(cells), len(its))[-1][uc, np.searchsorted(its, ui)].astype(float)
    big = cnt >= 40; lg = np.log(np.maximum(share, 1e-9)); wt = cnt * big * (share >= 0.03)
    lc = np.bincount(uc, wt * lg, len(cells)) / np.maximum(np.bincount(uc, wt, len(cells)), 1)
    L = lg - lc[uc]; kappa = (wt * L * eff).sum() / (wt * L * L).sum()
    # La media della cella contiene anche l'oggetto stesso: l'errore e' piu' piccolo.
    total = np.bincount(c, minlength=len(cells))[uc]; v = y.var() * np.maximum(1 / cnt - 1 / total, 1e-9); dev = eff - kappa * L
    # Ampiezza degli scarti veri: quella che rende piu' probabili gli scarti visti.
    grid = np.linspace(0.001, 0.04, 79) ** 2; g = big & (share >= 0.03)
    t2 = grid[np.argmin([(np.log(v[g] + t) + dev[g] ** 2 / (v[g] + t)).sum() for t in grid])]
    post = kappa * L + dev * t2 / (t2 + v)
    return dict(uc=uc, ui=ui, cnt=cnt, share=share, post=post, raw=eff, pref=pref, slope=slope, kappa=kappa, tau=t2 ** .5)

def suggest(M, use):
    """Su acquisti mai visti: chi ha preso il consigliato e chi altro, a parita' di partita."""
    table = defaultdict(list)
    for a, b, s, p in zip(M["uc"], M["ui"], M["share"], M["post"]):
        if s >= 0.03: table[a].append((b, s, p))
    c, i, z, r = ci[use], item[use], Zw[use], rest[use]
    hit = np.full(len(c), -1); worth = np.zeros(len(c)); by = np.argsort(c, kind="stable"); cut = np.flatnonzero(np.diff(c[by])) + 1
    for q in np.split(by, cut):
        opts = table.get(c[q[0]])
        if not opts or len(opts) < 2: continue
        ids = np.array([x[0] for x in opts]); two = ids + 10000 * (0 < cells[c[q[0]]] % 10 < 4); lg = np.log([x[1] for x in opts]) + z[q] @ M["pref"][two].T
        ps = np.exp(lg); ps /= ps.sum(1, keepdims=True); score = np.array([x[2] for x in opts]) + z[q] @ M["slope"][two].T
        score[(ps < 0.2) & (ps < ps.max(1, keepdims=True))] -= 1; best = ids[score.argmax(1)]; hit[q] = best == i[q]
        pos = {x: k for k, x in enumerate(ids)}; col = np.array([pos.get(x, -1) for x in i[q]]); worth[q] = np.where(col >= 0, score[np.arange(len(q)), col], np.nan)
    good = (hit >= 0) & ~np.isnan(worth) & (worth > -.5); c, r, hit, worth = c[good], r[good], hit[good], worth[good]
    nb = np.bincount(c, minlength=len(cells)); dem = lambda v: v - (np.bincount(c, v, len(cells)) / np.maximum(nb, 1))[c]
    y, h, w = dem(r), dem(hit.astype(float)), dem(worth)
    b, se = (y * h).sum() / (h * h).sum(), y.std() / np.sqrt((h * h).sum()); k, sk = (y * w).sum() / (w * w).sum(), y.std() / np.sqrt((w * w).sum())
    return dict(n=int(len(c)), follow=round(float(hit.mean()), 3), gain=round(float(100 * b), 2), se=round(float(100 * se), 2), slope=round(float(k), 2), slopese=round(float(sk), 2))

cutoff = np.sort(head[:, 0])[int(n * .8)]; early = head[G, 0] < cutoff
legend = slot < 5
test = suggest(learn(early), ~early & legend); print("prova su partite successive:", test)
M = learn(np.ones(len(G), bool)); print("legame tra scelta e resa", round(M["kappa"] * 100, 2), "| ampiezza vera", round(M["tau"] * 100, 2), "punti")

# ---------- tabelle ----------
SLOT = ["1", "2", "3", "4", "b", "s"]
time = {}
builds = defaultdict(lambda: defaultdict(dict))
med = lambda x: round(float(np.median(x)), 1)
byc = np.argsort(ci, kind="stable"); ends = np.r_[0, np.flatnonzero(np.diff(ci[byc])) + 1, len(byc)]
mt = {ci[byc[a]]: med(when[byc[a:b]]) for a, b in zip(ends[:-1], ends[1:])}
rows = sorted(zip(M["uc"], -M["share"], M["ui"], M["post"], M["cnt"]))
for c, s, i, p, k in rows:
    champ, r, sl = cells[c] // 100, cells[c] // 10 % 10, cells[c] % 10
    if size[c] < 150 or -s < 0.04 or k < 25 or champ not in name: continue
    box = builds[name[champ]][ROLES[r]].setdefault(SLOT[sl], [mt[c], []])
    if len(box[1]) < 9: box[1].append([int(i), round(-s * 100), round(float(p) * 1000)])
used = {x[0] for a in builds.values() for b in a.values() for s in b.values() for x in s[1]}
# Oggetti che nessuno tiene insieme: si escludono a vicenda.
fin = kd == 1; big = [i for i in used if KIND[i] == 1]; at = {x: k for k, x in enumerate(big)}
col = np.array([at.get(x, -1) for x in item[fin]]); g_ = col >= 0; wh = np.unique(who[fin][g_], return_inverse=True)[1]; col = col[g_]
import itertools
own = np.zeros((wh.max() + 1, len(big)), np.float32); own[wh, col] = 1; both = own.T @ own; alone = own.sum(0)
# Quante volte ci si aspetterebbe di vederli insieme, campione per campione.
cg = me[fin][g_]; exp = np.zeros_like(both)
champ_of = np.zeros(wh.max() + 1, int); champ_of[wh] = cg
for c in np.unique(champ_of):
    q = own[champ_of == c]; a = q.sum(0); exp += np.outer(a, a) / len(q)
clash = [[int(big[a]), int(big[b])] for a, b in itertools.combinations(range(len(big)), 2) if exp[a, b] > 60 and both[a, b] < 0.03 * exp[a, b]]
print("coppie incompatibili", len(clash), [(items[a]["name"], items[b]["name"]) for a, b in clash[:12]])

# ---------- ritmo: minion e oro ----------
cs = frames[:, 11:21]; mark = [5, 10, 15, 20, 25, 30]; pace = {}
fw = np.full((n, 41), -1); col = np.minimum(np.round(mins).astype(int), 40); fw[fm, col] = np.arange(len(fm))
for r, ro in enumerate(ROLES):
    pace[ro] = [[round(float(x), 1) for x in (np.concatenate([cs[q, r], cs[q, 5 + r]]).mean(), np.concatenate([cs[q, r], cs[q, 5 + r]]).std())] for t in mark for q in [fw[:, t][fw[:, t] >= 0]]]
farm = defaultdict(dict)
for t in (10, 20):
    q = fw[:, t]; g = np.flatnonzero(q >= 0)
    for r in range(5):
        c = np.concatenate([champs[g, r], champs[g, 5 + r]]); v = np.concatenate([cs[q[g], r], cs[q[g], 5 + r]]); a, b = np.bincount(c, v, 1200), np.bincount(c, minlength=1200)
        for k in np.flatnonzero(b >= 200):
            if k in name: farm[name[k]].setdefault(ROLES[r], []).append(round(float(a[k] / b[k])))
# Oro al minuto nei prossimi tre: dal ruolo, dal momento e da quanto si sta raccogliendo.
income = {}
for r, ro in enumerate(ROLES):
    A, y = [], []
    for t in range(6, 34, 3):
        g = np.flatnonzero((fw[:, t] >= 0) & (fw[:, t + 3] >= 0))
        for s in (0, 5): A.append(np.stack([np.ones(len(g)), np.full(len(g), t / 10), cs[fw[g, t], r + s] / t], 1)); y.append((gold[fw[g, t + 3], r + s] - gold[fw[g, t], r + s]) / 3)
    A, y = np.concatenate(A), np.concatenate(y); income[ro] = [round(float(x), 1) for x in np.linalg.lstsq(A, y, rcond=None)[0]]
print("oro al minuto", income)

# ---------- jungler ----------
sm = np.repeat(np.arange(n), np.diff(sp)); J, K, t, x, y, _ = seen.T
def zone(x, y, blue):
    d = y - x; z = np.where(d > 2500, 0, np.where(d < -2500, 2, 1)); s = x + y
    return np.where(np.where(blue, s < 5200, s > 24500), 3, z)   # 0 parte alta, 1 centro, 2 parte bassa, 3 base
alive = K != 1; blue = J == 1
later = {}
z0 = zone(x, y, blue); AFTER = [20, 40, 60, 90, 120]
nf = fp[sm] + t // 60 + 1; last = fp[sm + 1]
died = defaultdict(list)
out = {}
for phase, (a, b) in {"early": (90, 14 * 60), "late": (14 * 60, 99 * 60)}.items():
    acc = np.zeros((len(AFTER), 3, 4))
    for step in (0, 1):
        q = np.flatnonzero(alive & (t >= a) & (t < b) & (nf + step < last)); g = nf[q] + step
        dt = frames[g, 0] - t[q]; px = np.where(blue[q], frames[g, 21], frames[g, 23]); py = np.where(blue[q], frames[g, 22], frames[g, 24])
        z1 = zone(px, py, blue[q]); h = np.searchsorted(AFTER, dt); fine = (h < len(AFTER)) & (z0[q] < 3) & (dt > 0)
        np.add.at(acc, (h[fine], z0[q][fine], z1[fine]), 1)
    out[phase] = (acc / acc.sum(2, keepdims=True)).round(2).tolist(); print(phase, "visto in alto:", out[phase][0][0], out[phase][2][0], out[phase][4][0], "in basso", out[phase][2][2], int(acc.sum()))
# Quanto presto colpisce ogni jungler.
jc = np.where(blue, champs[sm, 1], champs[sm, 6]); kill = K == 0
hits = {}
total = np.bincount(np.concatenate([champs[:, 1], champs[:, 6]]), minlength=1200)
def games(limit_): u = np.unique((sm * 2 + (~blue))[kill & (t < limit_)]); return np.bincount(champs[u // 2, np.where(u % 2, 6, 1)], minlength=1200)
six = games(360); many = np.bincount(jc[kill & (t < 600)], minlength=1200)
for k in np.flatnonzero(total >= 300):
    if k in name: hits[name[k]] = [round(float(six[k] / total[k]), 2), round(float(many[k] / total[k]), 1)]
avg = [round(float(six.sum() / total.sum()), 2), round(float(many.sum() / total.sum()), 1)]; print("entro il 6'", avg, sorted(hits.items(), key=lambda v: -v[1][0])[:5])

# ---------- scheda degli oggetti ----------
need = set()
def walk(i):
    if i in need or i not in items: return
    need.add(i)
    for c in items[i].get("from", []): walk(int(c))
for i in used: walk(i)
stat = lambda v: v.get("stats", {})
def grants(v):
    s, t = stat(v), v["tags"]; return "".join(k for k, on in dict(a="Armor" in t, m="SpellBlock" in t or "MagicResist" in t, h="Health" in t, d="Damage" in t or "CriticalStrike" in t, p="SpellDamage" in t, s="AttackSpeed" in t, l="LifeSteal" in t or "SpellVamp" in t, x="ArmorPenetration" in t or "MagicPenetration" in t).items() if on)
wound = [k for k in need if "Ferite gravi" in items[k].get("description", "") or "Ferita grave" in items[k].get("description", "")]
card = {i: [items[i]["name"], items[i]["gold"]["total"], [int(c) for c in items[i].get("from", [])], grants(items[i]) + ("w" if i in wound else "")] for i in sorted(need)}
sheet = lambda i: [round(float(v), 2) for v in M["pref"][i]] + [round(float(v) * 1000) for v in M["slope"][i]] if abs(M["pref"][i]).max() > 0 else 0
ctx = {i: [sheet(i), sheet(i + 10000)] for i in sorted(used)}
data = dict(meta=dict(matches=int(n), version=json.load(open(itemfile))["version"], test=test), ctx=dict(names=CTX, mean=[round(float(v), 3) for v in mean], sd=[round(float(v), 3) for v in sd]),
            items=card, fit=ctx, clash=clash, builds=builds, pace=pace, farm=farm, income=income, jungle=dict(after=AFTER, **out, hits=hits, average=avg))
text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
with open(HERE + "/js/builds.js", "w") as fh: fh.write(f"// Generato da tools/stats/builds.py: non modificare a mano.\n(function (root) {{\n  const S = {text};\n  if (typeof module !== \"undefined\") module.exports = S;\n  else root.EloBuilds = S;\n}})(this);\n")
print("builds.js", len(text) // 1024, "KB, oggetti", len(card), "ferite gravi", [items[k]["name"] for k in wound])
