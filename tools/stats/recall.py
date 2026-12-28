#!/usr/bin/env python3
"""
Quando conviene tornare in base nei primi 14 minuti, sulle partite estratte da lanes.py.

    python3 -I tools/stats/recall.py CARTELLA [vita] [scelta] [torre] [drago]

Serve numpy. Tutto insieme circa 40 secondi, oppure una parte per volta. La parte
"torre" aggiorna i pesi in js/recall.js; le altre danno numeri da leggere.

Per ogni giocatore e ogni minuto si confronta chi compra in base nei 5-25 secondi
dopo con chi non compra nei 45 secondi dopo. Si conta tutto dal trentesimo secondo,
uguale per i due gruppi, e solo per chi a quel punto e' vivo: contando dal minuto
esatto, chi muore subito finirebbe sempre tra "chi e' restato" e il recall
sembrerebbe miracoloso. Il confronto e' tra giocatori con lo stesso ruolo, minuto,
oro in tasca, vita, vantaggio e vita dell'avversario. Resta un confronto tra scelte
fatte da persone, non un esperimento: dove era l'ondata non lo sa nessuno.
"""
import glob
import re
import sys
from pathlib import Path

import numpy as np

BUY, DEATH, PLATE, TOWER, BEAST = range(5)
XP = np.array([280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440, 13020, 14700, 16480, 18360])
LANE = {0: 0, 2: 1, 3: 2, 4: 2}
ROLE = {0: "top", 2: "mid", 3: "adc"}   # le tre corsie, come le chiama js/recall.js
NAMES = ["top", "jungle", "mid", "adc", "support"]
K = 100000
FAR = 10 ** 6


def load(folder):
    H, T, E, G, n = [], [], [], [], 0
    for f in sorted(glob.glob(folder + "/*.npz")):
        z = np.load(f)
        ep = z["ep"]
        H.append(z["head"])
        T.append(z["table"])
        E.append(z["events"])
        G.append(n + np.repeat(np.arange(len(ep) - 1), np.diff(ep)))
        n += len(ep) - 1
    return np.concatenate(H), np.concatenate(T), np.concatenate(E), np.concatenate(G)


class Times:
    """I secondi di certi eventi, divisi per gruppo (un giocatore, una corsia...)."""

    def __init__(self, group, t):
        self.k = np.sort(group.astype(np.int64) * K + t)

    def after(self, group, t):
        q = group.astype(np.int64) * K + t
        i = np.searchsorted(self.k, q)
        j = np.minimum(i, len(self.k) - 1)
        return np.where((i < len(self.k)) & (self.k[j] // K == group), self.k[j] - q, FAR)

    def before(self, group, t):
        q = group.astype(np.int64) * K + t
        i = np.searchsorted(self.k, q, "right") - 1
        j = np.maximum(i, 0)
        return np.where((i >= 0) & (self.k[j] // K == group), q - self.k[j], FAR)


H, T, E, G = load(sys.argv[1])
N = len(H)
won = H[:, 1]
kind = E[:, 0]
b = kind == BUY
seat, t = G[b] * 10 + E[b, 1], E[b, 2]
o = np.lexsort((t, seat))
seat, t = seat[o], t[o]
buys = Times(seat, t)
d = kind == DEATH
deaths = Times(G[d] * 10 + E[d, 1], E[d, 2])
# Una visita in base: il primo acquisto dopo 45 secondi senza. Quelle da morti a parte.
first = np.r_[True, (np.diff(seat) != 0) | (np.diff(t) > 45)]
vs, vt = seat[first], t[first]
ok = (vt > 100) & (deaths.before(vs, vt) > 45)
vs, vt = vs[ok], vt[ok]
visits = Times(vs, vt)
p = ((kind == PLATE) | (kind == TOWER)) & (E[:, 3] >= 0)
walls = Times((G[p] * 2 + E[p, 1]) * 3 + E[p, 3], E[p, 2])
s = kind == BEAST
beasts = Times(G[s] * 2 + E[s, 1], E[s, 2])
s = s & (E[:, 3] == 0)
drakes = Times(G[s], E[s, 2])
drake_by = Times(G[s] * 2 + E[s, 1], E[s, 2])
print(f"{N} partite")

every = np.arange(N)


def lead_of(x, y, role):
    """La stessa stima di edge() in js/recall.js: livelli, oro negli oggetti, minion."""
    lv = np.searchsorted(XP, x[:, 4], "right") - np.searchsorted(XP, y[:, 4], "right")
    cs = 0 if role == 4 else (x[:, 2] - y[:, 2]) / 25 if role != 1 else (x[:, 3] - y[:, 3]) / 25
    return lv + ((x[:, 1] - x[:, 0]) - (y[:, 1] - y[:, 0])) / 600 + cs


def life():
    print("\nMORTI ENTRO 60 SECONDI, qualunque cosa si faccia (%), per vita al minuto esatto (3'-13')")
    cuts = [15, 25, 35, 45, 55, 65, 75, 85, 95]
    label = ["<15", "15-25", "25-35", "35-45", "45-55", "55-65", "65-75", "75-85", "85-95", ">95"]
    print(" " * 9 + " ".join(f"{x:>6s}" for x in label))
    for r in range(5):
        die = np.zeros(10)
        tot = np.zeros(10)
        for k in (r, r + 5):
            for m in range(3, 13):
                g = every * 10 + k
                x = T[:, m, k]
                live = (x[:, 5] > 0) & (buys.before(g, np.full(N, m * 60)) > 60)
                q = np.digitize(x[live, 5], cuts)
                die += np.bincount(q, deaths.after(g, np.full(N, m * 60))[live] <= 60, 10)
                tot += np.bincount(q, minlength=10)
        print(f"{NAMES[r]:8s} " + " ".join(f"{v:6.1f}" for v in 100 * die / tot))


def choice():
    rows = []
    for k in range(10):
        r, side, foe = k % 5, k // 5, (k + 5) % 10
        g, f = every * 10 + k, every * 10 + foe
        for m in range(3, 13):
            now = np.full(N, m * 60)
            mark = now + 30
            x, y, x5, y5 = T[:, m, k], T[:, m, foe], T[:, m + 5, k], T[:, m + 5, foe]
            go = visits.after(g, now + 5) <= 20
            soon = buys.after(g, mark) <= 15
            keep = (deaths.before(g, mark) > 75) & (x[:, 5] > 0) & (buys.before(g, now + 4) > 90) & (go | ~soon)
            gd, xd = (x[:, 1].astype(int) - y[:, 1]), (x[:, 4].astype(int) - y[:, 4])
            gd5, xd5 = (x5[:, 1].astype(int) - y5[:, 1]), (x5[:, 4].astype(int) - y5[:, 4])
            lost = beasts.after(every * 2 + 1 - side, mark) if r == 1 else walls.after((every * 2 + side) * 3 + LANE[r], mark)
            rows.append(np.stack([np.full(N, r), np.full(N, m), x[:, 0], x[:, 5], lead_of(x, y, r), go, gd, xd, gd5 - gd, xd5 - xd,
                                  won if side == 0 else 1 - won, deaths.after(g, mark) <= 120, lost <= 75,
                                  deaths.before(f, now + 5) < 25, y[:, 5]], 1)[keep].astype(np.float32))
    R, M, GOLD, HP, LEAD, GO, GD, XD, DG, DX, WIN, DIE, LOST, FDEAD, FHP = np.concatenate(rows).T
    GO = GO > 0

    # Quanto pesano oro ed esperienza sulla vittoria, per sommarli in una misura sola.
    i = np.random.default_rng(1).choice(len(WIN), min(len(WIN), 400000), replace=False)
    X = np.stack([np.ones(len(i)), GD[i] / 1000, XD[i] / 1000], 1)
    w = np.zeros(3)
    for _ in range(8):
        q = 1 / (1 + np.exp(-X @ w))
        w += np.linalg.solve((X * (q * (1 - q))[:, None]).T @ X, X.T @ (WIN[i] - q))
    WORTH = DG + DX * w[2] / w[1]

    gb = np.digitize(GOLD, [300, 500, 700, 900, 1100, 1300, 1600, 2000])
    hb = np.digitize(HP, [20, 35, 50, 65, 80])
    lb = np.digitize(LEAD, [-2, -1, 0, 1, 2])
    key = (((((R * 11 + M) * 9 + gb) * 6 + hb) * 6 + lb) * 3 + np.digitize(FHP, [35, 65])).astype(np.int64) * 2 + (FDEAD > 0)
    _, key = np.unique(key, return_inverse=True)
    size = key.max() + 1


    def effect(v, mask):
        a, c = mask & GO, mask & ~GO
        na, nc = np.bincount(key[a], minlength=size), np.bincount(key[c], minlength=size)
        q = (na >= 2) & (nc >= 2)
        diff = np.bincount(key[a], v[a], size)[q] / na[q] - np.bincount(key[c], v[c], size)[q] / nc[q]
        z = na[q] / na[q].sum()
        return (diff * z).sum(), 2 * np.sqrt((z ** 2 * v[mask].var() * (1 / na[q] + 1 / nc[q])).sum()), na[q].sum()


    def show(title, names, bins, mask):
        print(f"\n{title}\n{'':14s}{'recall':>9s} {'oro+exp dopo 5 min':>20s} {'vittorie, punti':>18s} {'morti in 2 min, punti':>22s}")
        for i, nm in enumerate(names):
            k = mask & (bins == i)
            if (k & GO).sum() < 2000:
                continue
            a, b, c = effect(WORTH, k), effect(WIN, k), effect(DIE, k)
            print(f"  {nm:12s}{a[2]:9d} {a[0]:+12.0f} ± {a[1]:3.0f}   {100 * b[0]:+10.1f} ± {100 * b[1]:.1f}   {100 * c[0]:+12.1f} ± {100 * c[1]:.1f}")


    gold = ["<300", "300-500", "500-700", "700-900", "900-1100", "1100-1300", "1300-1600", "1600-2000", ">2000"]
    life = ["<20", "20-35", "35-50", "50-65", "65-80", ">80"]
    ahead = ["<-2", "-2..-1", "-1..0", "0..1", "1..2", ">2"]
    for who, mask in (("CORSIE", R != 1), ("JUNGLER", R == 1)):
        print(f"\n===== {who}: tornare adesso contro restare ancora un po' =====")
        show("Oro in tasca", gold, gb, mask)
        show("Vita %", life, hb, mask)
        show("Vantaggio sull'avversario, con almeno 700 di oro", ahead, lb, mask & (GOLD >= 700))
        show("L'avversario", ["in piedi", "a terra"], (FDEAD > 0).astype(int), mask & (GOLD >= 500))

    print("\nPIASTRA O TORRE persa nella propria corsia entro 75 secondi (%): tornando / restando / tornando con l'avversario a terra")
    for i, nm in enumerate(ahead):
        out = []
        for r in (0, 2, 3):
            k = (lb == i) & (R == r) & (M >= 4)
            out.append(f"{NAMES[r]} {100 * LOST[k & GO & (FDEAD == 0)].mean():4.1f} /{100 * LOST[k & ~GO & (FDEAD == 0)].mean():5.1f} /{100 * LOST[k & GO & (FDEAD > 0)].mean():5.1f}")
        print(f"  {nm:7s} " + "    ".join(out))


def tower():
    print("\nRISCHIO per la torre tornando: la stima di js/recall.js (WALL), che viene aggiornata")
    rows = ""
    print("colonne: base, vantaggio, vantaggio al quadrato, avversario a terra, minuto, minuto al quadrato")


    def zone(x):
        d = x[:, 7].astype(int) - x[:, 6]
        return np.where(d > 5000, 0, np.where(d < -5000, 2, 1))


    for r in (0, 2, 3):
        A = []
        for side in (0, 1):
            k, foe, jg = side * 5 + r, (1 - side) * 5 + r, (1 - side) * 5 + 1
            mates = [(1 - side) * 5 + q for q in ((3, 4) if r > 2 else (r,))]
            for m in range(3, 13):
                now = np.full(N, m * 60)
                mark = now + 30
                x, y = T[:, m, k], T[:, m, foe]
                keep = (visits.after(every * 10 + k, now + 5) <= 20) & (deaths.before(every * 10 + k, mark) > 75)
                down = np.all([deaths.before(every * 10 + q, now + 5) < 25 for q in mates], 0)
                lead = np.clip(lead_of(x, y, r), -4, 4)
                jd = deaths.before(every * 10 + jg, now + 5) < 25
                off = np.abs(zone(T[:, m, jg]) - LANE[r])
                where = np.where(jd | (off == 2), 2, np.where(off == 0, 0, 1))
                hit = walls.after((every * 2 + side) * 3 + LANE[r], mark) <= 75
                A.append(np.stack([np.ones(N), lead, lead ** 2, down, np.full(N, m), np.full(N, m * m), hit, H[:, 0], every % 2, where], 1)[keep])
        A = np.concatenate(A)
        fit = A[:, 8] == 0
        X, Y = A[:, :6], A[:, 6]
        w = np.zeros(6)
        for _ in range(12):
            q = 1 / (1 + np.exp(-X[fit] @ w))
            w += np.linalg.solve((X[fit] * (q * (1 - q))[:, None]).T @ X[fit], X[fit].T @ (Y[fit] - q))
        q = 1 / (1 + np.exp(-X @ w))
        new = ~fit
        pair = lambda k: f"{100 * q[k].mean():.0f}/{100 * Y[k].mean():.0f}"
        cut = np.digitize(q, [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5])
        print(f"  {NAMES[r]:4s} [{', '.join(f'{v:.3f}' for v in w)}]  n={len(A)}")
        rows += f"    {ROLE[r]}: [{', '.join(f'{v:.3f}' for v in w)}],\n"
        print("       sull'altra meta' delle partite, previsto/vero: " + "  ".join(pair(new & (cut == i)) for i in range(8) if (new & (cut == i)).sum() > 300))
        print("       per minuto: " + "  ".join(f"{m}' {pair(new & (A[:, 4] == m))}" for m in range(3, 13)))
        print("       per patch: " + "  ".join(f"{v:.0f} {pair(A[:, 7] == v)}" for v in np.unique(A[:, 7]) if (A[:, 7] == v).sum() > 1500))
        print("       loro jungler vicino, a meta', lontano o a terra: " + "  ".join(pair(new & (A[:, 9] == i)) for i in (0, 1, 2)))
    file = Path(__file__).resolve().parents[2] / "js" / "recall.js"
    text, n = re.subn(r"(const WALL = \{\n).*?(  \};)", lambda m: m[1] + rows + m[2], file.read_text(encoding="utf-8"), count=1, flags=re.S)
    assert n == 1, "WALL non trovato in js/recall.js"
    file.write_text(text, encoding="utf-8")


def dragon():
    print("\nDRAGO: quante volte lo prende la propria squadra (%), per quando si e' comprato prima che nascesse")
    print("  a parita' di oro della squadra e in tasca due minuti prima; solo chi non e' morto negli ultimi 150 secondi")
    spawn = [np.full(N, 300)]
    gone = drakes.after(every, np.zeros(N, int))
    spawn.append(np.where(gone < 540, gone + 300, FAR))
    for r in (1, 2, 3, 4):
        acc = []
        for sp in spawn:
            q = np.flatnonzero(sp < 840)
            at = sp[q]
            m = at // 60 - 2
            team = T[q, m, :, 1].astype(int)
            for side in (0, 1):
                k = side * 5 + r
                g = q * 10 + k
                alive = deaths.before(g, at) > 150
                last = buys.before(g, at)
                when = np.digitize(last, [30, 60, 90, 120])
                diff = (team[:, :5].sum(1) - team[:, 5:].sum(1)) * (1 if side == 0 else -1)
                ours, theirs = drake_by.after(q * 2 + side, at), drake_by.after(q * 2 + 1 - side, at)
                got = (ours < theirs) & (ours < 240)
                lost = (theirs < ours) & (theirs < 240)
                pocket = np.digitize(T[q, m, k, 0], [400, 700, 1000, 1400])
                strata = (np.digitize(diff, [-2500, -1500, -700, 0, 700, 1500, 2500]) * 5 + pocket) * 15 + m
                acc.append(np.stack([strata, when, got, lost], 1)[alive])
        S, W, GOT, OPP = np.concatenate(acc).T
        base = W == 4
        out = []
        for i, nm in ((3, "90-120 s"), (2, "60-90 s"), (1, "30-60 s"), (0, "0-30 s")):
            a = W == i
            n1, n0 = np.bincount(S[a], minlength=700), np.bincount(S[base], minlength=700)
            q = (n1 > 0) & (n0 > 0)
            z = n1[q] / n1[q].sum()
            f = lambda v: 100 * ((np.bincount(S[a], v[a], 700)[q] / n1[q] - np.bincount(S[base], v[base], 700)[q] / n0[q]) * z).sum()
            out.append(f"{nm} {f(GOT):+5.1f} (loro {f(OPP):+5.1f}, n={a.sum()}, ±{200 * np.sqrt(0.25 / a.sum()):.1f})")
        print(f"  {NAMES[r]:8s} senza recall {100 * GOT[base].mean():4.1f} | " + "  ".join(out))


PARTS = {"vita": life, "scelta": choice, "torre": tower, "drago": dragon}
for name in sys.argv[2:] or PARTS:
    PARTS[name]()
