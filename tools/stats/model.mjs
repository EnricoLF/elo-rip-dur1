/*
 * Regressione logistica gerarchica, senza dipendenze.
 *
 * Ogni gruppo di effetti (campioni, corsie, coppie...) ha un prior normale
 * centrato su zero. La larghezza del prior non si sceglie a mano: si stima dai
 * dati (Bayes empirico, punto fisso di MacKay). Un gruppo che non aiuta a
 * prevedere si stringe da solo verso zero, e una coppia vista poche volte
 * resta vicina alla media invece di gridare "70% di vittorie".
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const O = require("../../js/odds.js");
const { CHAMPIONS } = require("../../js/champions.js");

export const IDS = CHAMPIONS.map((c) => c.id);
const K = IDS.length;
const DMG = CHAMPIONS.map((c) => c.dmg);
const F = O.FEATURES.length;
const { DUOS, ROLES } = O;
const D = DUOS.length;

/* ---------- disegno ---------- */

// Un blocco di parametri per gruppo, uno dopo l'altro.
const groups = [];
let size = 0;
const block = (name, n, from) => { groups.push({ name, from: from ?? size, to: size + n }); size += n; return size - n; };
const CHAMP = block("champ", K);
const ROLE = block("role", K * 5);
const LANE = block("lane", 5 * K * K);
const DUO = DUOS.map(([a, b]) => block(`duo:${a}+${b}`, K * K));
const CROSS = DUOS.map(([a, b]) => block(`cross:${a}-${b}`, K * K));
const COMP = block("comp", F);
const SIDE = block("side", 1);
export const layout = { K, CHAMP, ROLE, LANE, DUO, CROSS, COMP, SIDE, size, groups };

const NNZ = 10 + 10 + 5 + 2 * D + 2 * D;
export const PROFILES = ROLES.map((role) => IDS.map((id, i) => O.profile(id, role, DMG[i])));

/*
 * teams: Uint8Array, 10 indici per partita (blu top..support, rosso top..support)
 * L'indice di un parametro con segno meno si scrive come ~indice.
 */
export function design(teams) {
  const n = teams.length / 10;
  const idx = new Int32Array(n * NNZ);
  const feats = new Float32Array(n * F);
  for (let m = 0, p = 0; m < n; m++) {
    const at = (s, r) => teams[m * 10 + s * 5 + r];
    for (let r = 0; r < 5; r++) {
      const [a, b] = [at(0, r), at(1, r)];
      idx[p++] = CHAMP + a; idx[p++] = ~(CHAMP + b);
      idx[p++] = ROLE + r * K + a; idx[p++] = ~(ROLE + r * K + b);
      const i = LANE + r * K * K + Math.min(a, b) * K + Math.max(a, b);
      idx[p++] = a <= b ? i : ~i;
    }
    for (let d = 0; d < D; d++) {
      const [r, q] = [ROLES.indexOf(DUOS[d][0]), ROLES.indexOf(DUOS[d][1])];
      idx[p++] = DUO[d] + at(0, r) * K + at(0, q);
      idx[p++] = ~(DUO[d] + at(1, r) * K + at(1, q));
      idx[p++] = CROSS[d] + at(0, r) * K + at(1, q);
      idx[p++] = ~(CROSS[d] + at(1, r) * K + at(0, q));
    }
    const side = (s) => PROFILES.map((list, r) => list[at(s, r)]);
    feats.set(O.compose(side(0), side(1)), m * F);
  }
  return { n, idx, feats };
}

/* ---------- prodotti con la matrice ---------- */

function forward(X, v, out) {
  const { n, idx, feats } = X;
  for (let m = 0, p = 0; m < n; m++) {
    let s = v[SIDE];
    for (const end = p + NNZ; p < end; p++) { const i = idx[p]; s += i >= 0 ? v[i] : -v[~i]; }
    for (let f = 0, q = m * F; f < F; f++) s += feats[q + f] * v[COMP + f];
    out[m] = s;
  }
  return out;
}
function backward(X, u, out) {
  const { n, idx, feats } = X;
  out.fill(0);
  for (let m = 0, p = 0; m < n; m++) {
    const s = u[m];
    out[SIDE] += s;
    for (const end = p + NNZ; p < end; p++) { const i = idx[p]; if (i >= 0) out[i] += s; else out[~i] -= s; }
    for (let f = 0, q = m * F; f < F; f++) out[COMP + f] += feats[q + f] * s;
  }
  return out;
}
function curvature(X, w) {
  const h = new Float64Array(size);
  const { n, idx, feats } = X;
  for (let m = 0, p = 0; m < n; m++) {
    h[SIDE] += w[m];
    for (const end = p + NNZ; p < end; p++) { const i = idx[p]; h[i >= 0 ? i : ~i] += w[m]; }
    for (let f = 0, q = m * F; f < F; f++) h[COMP + f] += feats[q + f] ** 2 * w[m];
  }
  return h;
}

/* ---------- stima ---------- */

// Massimo a posteriori con Newton; il passo si trova col gradiente coniugato.
function solve(X, y, weight, prec, beta, { steps = 3, inner = 25 } = {}) {
  const { n } = X;
  const z = new Float64Array(n);
  const u = new Float64Array(n);
  const w = new Float64Array(n);
  const grad = new Float64Array(size);
  const t = new Float64Array(n);
  const Ap = new Float64Array(size);
  let h;
  for (let k = 0; k < steps; k++) {
    forward(X, beta, z);
    for (let m = 0; m < n; m++) { const p = O.sigmoid(z[m]); u[m] = weight[m] * (y[m] - p); w[m] = weight[m] * p * (1 - p); }
    backward(X, u, grad);
    h = curvature(X, w);
    const M = new Float64Array(size);
    const r = new Float64Array(size);
    for (let i = 0; i < size; i++) { r[i] = grad[i] - prec[i] * beta[i]; M[i] = 1 / (h[i] + prec[i]); }
    const d = new Float64Array(size);
    const q = r.map((v, i) => v * M[i]);
    let rho = 0;
    for (let i = 0; i < size; i++) rho += r[i] * q[i];
    const first = rho;
    for (let c = 0; c < inner && rho > first * 1e-6 && rho > 1e-10; c++) {
      forward(X, q, t);
      for (let m = 0; m < n; m++) t[m] *= w[m];
      backward(X, t, Ap);
      let pAp = 0;
      for (let i = 0; i < size; i++) { Ap[i] += prec[i] * q[i]; pAp += q[i] * Ap[i]; }
      const a = rho / pAp;
      let next = 0;
      for (let i = 0; i < size; i++) { d[i] += a * q[i]; r[i] -= a * Ap[i]; next += r[i] * r[i] * M[i]; }
      for (let i = 0; i < size; i++) q[i] = r[i] * M[i] + (next / rho) * q[i];
      rho = next;
    }
    let move = 0;
    for (let i = 0; i < size; i++) { beta[i] += d[i]; move = Math.max(move, Math.abs(d[i])); }
    if (move < 1e-4) break;
  }
  return h;
}

const START = { champ: 0.1, role: 0.08, lane: 0.05, comp: 0.1, side: 1 };

/*
 * use(nome) sceglie i gruppi da stimare: gli altri restano a zero.
 * sd: se c'e', le larghezze dei prior sono date e non si ristimano.
 */
export function fit(X, y, weight, { use = () => true, sd: given = null, rounds = 10, log = () => {} } = {}) {
  const beta = new Float64Array(size);
  const prec = new Float64Array(size);
  const sd = {};
  for (const g of groups) sd[g.name] = given ? given[g.name] : use(g.name) ? START[g.name.split(":")[0]] ?? 0.04 : 0;
  let h;
  for (let k = 0; k < (given ? 1 : rounds); k++) {
    for (const g of groups) prec.fill(sd[g.name] > 0 ? 1 / sd[g.name] ** 2 : 1e12, g.from, g.to);
    h = solve(X, y, weight, prec, beta, given ? { steps: 4, inner: 60 } : k ? { steps: 1, inner: 20 } : {});
    if (given) break;
    let change = 0;
    for (const g of groups) {
      if (!sd[g.name] || g.name === "side") continue;
      let [sq, dof] = [0, 0];
      for (let i = g.from; i < g.to; i++) if (h[i] > 0) { sq += beta[i] ** 2; dof += h[i] / (h[i] + prec[i]); }
      // Il punto fisso puro converge piano: si allunga il passo, senza strappi.
      const ratio = Math.sqrt(sq / Math.max(dof, 1e-9)) / sd[g.name];
      const next = Math.max(0.002, Math.min(0.6, sd[g.name] * Math.max(0.4, Math.min(2.5, ratio ** 3))));
      if (next > 0.004 || sd[g.name] > 0.004) change = Math.max(change, Math.abs(Math.log(next / sd[g.name])));
      sd[g.name] = next;
    }
    log(`  giro ${k + 1}: ${groups.filter((g) => sd[g.name]).map((g) => `${g.name} ${sd[g.name].toFixed(3)}`).join("  ")}`);
    if (change < 0.05) break;
  }
  return { beta, h, prec, sd };
}

export const predict = (X, beta) => forward(X, beta, new Float64Array(X.n));

/* ---------- misure ---------- */

export function score(z, y, slope = 1, shift = 0) {
  const n = z.length;
  let [ll, brier, hit] = [0, 0, 0];
  const p = new Float64Array(n);
  for (let m = 0; m < n; m++) {
    p[m] = O.sigmoid(z[m] * slope + shift);
    ll -= Math.log(y[m] ? p[m] : 1 - p[m]);
    brier += (p[m] - y[m]) ** 2;
    hit += (p[m] > 0.5) === !!y[m];
  }
  // Area sotto la curva: quanto spesso chi ha vinto aveva la stima piu' alta.
  const order = Uint32Array.from(p.keys()).sort((a, b) => p[a] - p[b]);
  let [rank, ones] = [0, 0];
  for (let i = 0; i < n;) {
    let j = i;
    let k = 0;
    while (j < n && p[order[j]] === p[order[i]]) k += y[order[j++]];
    rank += k * ((i + 1 + j) / 2);
    ones += k;
    i = j;
  }
  const auc = (rank - (ones * (ones + 1)) / 2) / (ones * (n - ones));
  // Calibrazione: dieci gruppi uguali per stima, previsto contro successo.
  const bins = Array.from({ length: 10 }, (_, b) => {
    const [from, to] = [Math.floor((b * n) / 10), Math.floor(((b + 1) * n) / 10)];
    let [said, won] = [0, 0];
    for (let i = from; i < to; i++) { said += p[order[i]]; won += y[order[i]]; }
    return { said: said / (to - from), won: won / (to - from), n: to - from };
  });
  const ece = bins.reduce((s, b) => s + (Math.abs(b.said - b.won) * b.n) / n, 0);
  return { n, logloss: ll / n, brier: brier / n, auc, accuracy: hit / n, ece, bins };
}

// Pendenza e intercetta che calibrano le stime su partite tenute da parte.
export function calibrate(z, y) {
  let [a, b] = [1, 0];
  for (let k = 0; k < 25; k++) {
    let [ga, gb, haa, hab, hbb] = [0, 0, 0, 0, 0];
    for (let m = 0; m < z.length; m++) {
      const p = O.sigmoid(a * z[m] + b);
      const [e, w] = [y[m] - p, p * (1 - p)];
      ga += e * z[m]; gb += e; haa += w * z[m] ** 2; hab += w * z[m]; hbb += w;
    }
    const det = haa * hbb - hab ** 2;
    const [da, db] = [(hbb * ga - hab * gb) / det, (haa * gb - hab * ga) / det];
    a += da; b += db;
    if (Math.abs(da) + Math.abs(db) < 1e-8) break;
  }
  return { slope: a, shift: b };
}

/* ---------- corsie: oro al 15' ---------- */

/*
 * Chi vince una partita dice poco di chi vince la corsia: ci sono altre otto
 * persone. L'oro di differenza al 15' lo dice molto meglio, con meno partite.
 * cells: [{ a, b, n, sum, sq }], differenza a - b per ogni coppia vista in un ruolo.
 * Modello: media(a,b) = forza(a) - forza(b) + scontro(a,b), tutti con prior normale.
 */
export function lanes(cells) {
  const total = cells.reduce((s, c) => s + c.n, 0);
  const noise = cells.reduce((s, c) => s + c.sq - c.sum ** 2 / c.n, 0) / Math.max(1, total - cells.length);
  let [strong, clash] = [200 ** 2, 150 ** 2];
  let theta = new Float64Array(K);
  let inv;
  for (let k = 0; k < 40; k++) {
    const A = Array.from({ length: K }, (_, i) => { const r = new Float64Array(2 * K); r[i] = 1 / strong; r[K + i] = 1; return r; });
    const rhs = new Float64Array(K);
    for (const { a, b, n, sum } of cells) {
      const w = 1 / (noise / n + clash);
      A[a][a] += w; A[b][b] += w; A[a][b] -= w; A[b][a] -= w;
      rhs[a] += w * (sum / n); rhs[b] -= w * (sum / n);
    }
    // Inversa con Gauss-Jordan: la matrice e' definita positiva, il perno e' sulla diagonale.
    for (let i = 0; i < K; i++) {
      const p = 1 / A[i][i];
      for (let j = i; j < 2 * K; j++) A[i][j] *= p;
      for (let r = 0; r < K; r++) if (r !== i && A[r][i]) { const f = A[r][i]; for (let j = i; j < 2 * K; j++) A[r][j] -= f * A[i][j]; }
    }
    inv = A.map((r) => r.subarray(K));
    theta = inv.map((r) => r.reduce((s, v, j) => s + v * rhs[j], 0));
    // Nuove larghezze dei prior dai valori attesi (EM).
    const used = [...new Set(cells.flatMap((c) => [c.a, c.b]))];
    const s2 = used.reduce((s, i) => s + theta[i] ** 2 + inv[i][i], 0) / used.length;
    let c2 = 0;
    for (const { a, b, n, sum } of cells) {
      const keep = clash / (clash + noise / n);
      const e = keep * (sum / n - theta[a] + theta[b]);
      c2 += e ** 2 + clash * (1 - keep) + keep ** 2 * (inv[a][a] + inv[b][b] - 2 * inv[a][b]);
    }
    c2 /= cells.length;
    const done = Math.abs(s2 / strong - 1) + Math.abs(c2 / clash - 1) < 0.01;
    [strong, clash] = [s2, c2];
    if (done) break;
  }
  const pair = new Map(cells.map(({ a, b, n, sum }) => [a * K + b, (clash / (clash + noise / n)) * (sum / n - theta[a] + theta[b])]));
  return {
    theta, sd: { strong: Math.sqrt(strong), clash: Math.sqrt(clash), noise: Math.sqrt(noise) },
    // Oro previsto di a contro b, diviso in forza e scontro.
    read: (a, b) => [theta[a] - theta[b], a < b ? pair.get(a * K + b) || 0 : -(pair.get(b * K + a) || 0)],
  };
}

export function laneCells(rows) {
  const maps = [0, 1, 2, 3, 4].map(() => new Map());
  for (const { t, gold } of rows) {
    if (!gold) continue;
    for (let r = 0; r < 5; r++) {
      const [x, y] = [t[r], t[5 + r]];
      const [a, b, g] = x < y ? [x, y, gold[r]] : [y, x, -gold[r]];
      const c = maps[r].get(a * K + b) || { a, b, n: 0, sum: 0, sq: 0 };
      c.n++; c.sum += g; c.sq += g * g;
      maps[r].set(a * K + b, c);
    }
  }
  return maps.map((m) => [...m.values()]);
}

// Regressione logistica piccola, per mettere insieme piu' previsioni.
export function blend(cols, y, ridge = 1e-3) {
  const k = cols.length;
  const b = new Float64Array(k);
  let cov;
  for (let it = 0; it < 30; it++) {
    const A = Array.from({ length: k }, (_, i) => { const r = new Float64Array(2 * k); r[i] = ridge; r[k + i] = 1; return r; });
    const g = Float64Array.from(b, (v) => -ridge * v);
    for (let m = 0; m < y.length; m++) {
      let z = 0;
      for (let i = 0; i < k; i++) z += b[i] * cols[i][m];
      const p = O.sigmoid(z);
      const w = p * (1 - p);
      for (let i = 0; i < k; i++) { g[i] += (y[m] - p) * cols[i][m]; for (let j = 0; j < k; j++) A[i][j] += w * cols[i][m] * cols[j][m]; }
    }
    for (let i = 0; i < k; i++) { const p = 1 / A[i][i]; for (let j = i; j < 2 * k; j++) A[i][j] *= p; for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i]; for (let j = i; j < 2 * k; j++) A[r][j] -= f * A[i][j]; } }
    cov = A.map((r) => r.subarray(k));
    let move = 0;
    cov.forEach((r, i) => { const d = r.reduce((s, v, j) => s + v * g[j], 0); b[i] += d; move = Math.max(move, Math.abs(d)); });
    if (move < 1e-9) break;
  }
  return { b: [...b], se: cov.map((r, i) => Math.sqrt(r[i])) };
}
