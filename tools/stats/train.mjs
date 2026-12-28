/*
 * Dalle partite raccolte a js/stats.js.
 *
 *   node tools/stats/train.mjs dati/*.csv
 *
 * Ogni riga: id,patch,inizio(ms),durata(s),vinceBlu(0/1),b1..b5,r1..r5
 * con i campioni come numeri di Riot, nell'ordine top jungle mid adc support.
 * Se si conosce, in fondo l'oro di differenza al 15' ruolo per ruolo (blu - rosso).
 *
 * Le partite si ordinano nel tempo: il 70% piu' vecchio insegna, il 15% dopo
 * serve a scegliere, l'ultimo 15% a misurare. Cosi' il voto e' quello che il
 * modello prenderebbe davvero, su partite giocate dopo.
 */
import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { availableParallelism } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { layout as L, IDS, PROFILES, design, fit, predict, score, calibrate, lanes, laneCells, blend } from "./model.mjs";

const require = createRequire(import.meta.url);
const { DUOS, ROLES, FEATURES, totals } = require("../../js/odds.js");
const DAY = 864e5;
const HERE = fileURLToPath(new URL("../../", import.meta.url));

/* ---------- lettura ---------- */

export async function load(files, keys) {
  const num = new Map(Object.entries(keys).map(([k, id]) => [+k, IDS.indexOf(id)]));
  const seen = new Set();
  const rows = [];
  const skipped = { doppie: 0, corte: 0, campioni: 0 };
  for (const f of files) {
    for await (const line of createInterface({ input: createReadStream(f) })) {
      const c = line.split(",");
      if (c.length < 15 || !/\d/.test(c[2])) continue;
      if (seen.has(c[0])) { skipped.doppie++; continue; }
      seen.add(c[0]);
      if (+c[3] < 600) { skipped.corte++; continue; }
      const t = c.slice(5, 15).map((k) => num.get(+k) ?? -1);
      if (t.includes(-1) || new Set(t).size < 10) { skipped.campioni++; continue; }
      rows.push({ id: c[0], patch: c[1], ts: +c[2], y: +c[4], t, gold: c.length >= 20 ? c.slice(15, 20).map(Number) : null });
    }
  }
  rows.sort((a, b) => a.ts - b.ts);
  return { rows, skipped };
}

// Da dove vengono le partite, detto a parole: il numero comincia con il server (EUW1_...).
const PLACE = { NA1: "Nord America", EUW1: "Europa occidentale", EUN1: "Europa orientale", KR: "Corea", BR1: "Brasile", JP1: "Giappone", TR1: "Turchia" };
export function places(rows) {
  const n = {};
  for (const { id } of rows) { const s = id.split("_")[0]; n[s] = (n[s] || 0) + 1; }
  // Un server con meno di una partita su cento non cambia niente: non si nomina.
  const all = Object.entries(n).filter(([s, k]) => PLACE[s] && k >= rows.length / 100).sort((a, b) => b[1] - a[1]).map(([s]) => PLACE[s]);
  return all.length ? `in ${all.length > 1 ? `${all.slice(0, -1).join(", ")} e ${all.at(-1)}` : all[0]}, livello alto` : "";
}

const pack = (rows) => ({
  X: design(Uint8Array.from(rows.flatMap((r) => r.t))),
  y: Uint8Array.from(rows, (r) => r.y),
  ts: rows.map((r) => r.ts),
});
// Le partite vecchie contano meno: dopo `half` giorni, la meta'.
const fade = (ts, half) => { const end = ts.at(-1); return Float64Array.from(ts, (t) => 0.5 ** ((end - t) / DAY / half)); };

/* ---------- piu' stime insieme ---------- */

// Ogni stima sta in un processo a parte: i dati sono in memoria condivisa, non copiati.
const share = (a) => { const s = new a.constructor(new SharedArrayBuffer(a.byteLength)); s.set(a); return s; };
if (!isMainThread) {
  const { X, y, w, names, sd } = workerData;
  parentPort.postMessage(fit(X, y, w, { sd, use: (g) => names.includes(g) }));
}
async function fits({ X, y }, jobs) {
  const data = { X: { n: X.n, idx: share(X.idx), feats: share(X.feats) }, y: share(y) };
  const out = [];
  const queue = jobs.map((job, i) => ({ ...job, i }));
  const run = async () => {
    for (let job; (job = queue.shift());) {
      const { i, w, use = () => true, sd = null } = job;
      const names = L.groups.map((g) => g.name).filter(use);
      out[i] = await new Promise((ok, no) => new Worker(fileURLToPath(import.meta.url), { workerData: { ...data, w, names, sd } }).once("message", ok).once("error", no));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, run));
  return out;
}

/* ---------- scelta e verifica ---------- */

const STEPS = [
  ["campioni", (g) => /^(champ|role|side)$/.test(g)],
  ["+ corsie", (g) => /^(champ|role|side|lane)$/.test(g)],
  ["+ sinergie", (g) => /^(champ|role|side|lane|duo:.*)$/.test(g)],
  ["+ incroci", (g) => g !== "comp"],
  ["+ composizione", () => true],
];

export async function study(rows, { log = console.log } = {}) {
  const [i, j] = [Math.floor(rows.length * 0.7), Math.floor(rows.length * 0.85)];
  const [train, val, test] = [pack(rows.slice(0, i)), pack(rows.slice(i, j)), pack(rows.slice(j))];
  const line = (name, s) => log(`${name.padEnd(18)} logloss ${s.logloss.toFixed(5)}  brier ${s.brier.toFixed(5)}  auc ${s.auc.toFixed(4)}  esatte ${(s.accuracy * 100).toFixed(2)}%  calibrazione ${(s.ece * 100).toFixed(2)}`);

  let best = null;
  const halves = [60, 365];
  (await fits(train, halves.map((half) => ({ w: fade(train.ts, half), use: STEPS[1][1] })))).forEach((m, k) => {
    const s = score(predict(val.X, m.beta), val.y);
    line(`meta' in ${halves[k]} g`, s);
    if (!best || s.logloss < best.loss) best = { half: halves[k], loss: s.logloss };
  });
  const w = fade(train.ts, best.half);
  const steps = await fits(train, STEPS.map(([, use]) => ({ w, use })));
  const table = STEPS.map(([name, use], k) => {
    const m = steps[k];
    const cal = calibrate(predict(val.X, m.beta), val.y);
    const v = score(predict(val.X, m.beta), val.y);
    const t = score(predict(test.X, m.beta), test.y, cal.slope, cal.shift);
    line(name, t);
    return { name, model: m, sd: m.sd, cal, val: v, test: t };
  });
  let pick = table.reduce((a, b) => (b.val.logloss < a.val.logloss ? b : a));
  // La larghezza stimata dai dati tende a essere prudente: si prova ad allargarla.
  const start = pick.sd;
  const wider = [2, 3, 4.5];
  const jobs = wider.map((k) => ({ w, sd: Object.fromEntries(Object.entries(start).map(([g, v]) => [g, g === "side" ? v : v * k])) }));
  (await fits(train, jobs)).forEach((m, k) => {
    const z = predict(val.X, m.beta);
    const v = score(z, val.y);
    const cal = calibrate(z, val.y);
    const t = score(predict(test.X, m.beta), test.y, cal.slope, cal.shift);
    line(`prior larghi x${wider[k]}`, t);
    if (v.logloss < pick.val.logloss) pick = { ...pick, model: m, sd: jobs[k].sd, cal, val: v, test: t };
  });
  log(`scelto: ${pick.name}, meta' in ${best.half} giorni, pendenza ${pick.cal.slope.toFixed(3)}`);
  // Seconda misura: quanto lo scontro di corsia sposta l'oro al 15'. Pesa per
  // quanto aiuta a prevedere le partite di verifica, non di piu'.
  const { model } = pick;
  const gold = laneCells(rows.slice(0, i)).map(lanes);
  const clash = (list) => Float64Array.from(list, ({ t }) => gold.reduce((s, g, r) => s + g.read(t[r], t[5 + r])[1], 0) / 1000);
  const one = (n) => new Float64Array(n).fill(1);
  const [zv, zt] = [predict(val.X, model.beta), predict(test.X, model.beta)];
  const [cv, ct] = [clash(rows.slice(i, j)), clash(rows.slice(j))];
  const mix = blend([zv, cv, one(zv.length)], val.y);
  const last = zt.map((z, m) => z * mix.b[0] + ct[m] * mix.b[1] + mix.b[2]);
  const final = score(last, test.y);
  line("+ oro al 15'", final);
  log(`  pesi: vittorie ${mix.b[0].toFixed(2)} +- ${mix.se[0].toFixed(2)}, oro ${mix.b[1].toFixed(2)} +- ${mix.se[1].toFixed(2)}`);
  const blue = train.y.reduce((s, v) => s + v, 0) / train.y.length;
  const coin = score(new Float64Array(test.y.length).fill(Math.log(blue / (1 - blue))), test.y);
  line("solo il lato", coin);
  return { half: best.half, table, pick, mix, final, coin, z: last, rows: rows.slice(j), sizes: [i, j - i, rows.length - j] };
}

/* ---------- da coefficienti a js/stats.js ---------- */

const r3 = (x) => Math.round(x * 1000) / 1000;
const milli = (x) => Math.round(x * 1000);

export function build(rows, { half, pick, mix, final, coin }, { minLane = 30, minEffect = 4, where = "" } = {}) {
  const { X, y, ts } = pack(rows);
  const m = fit(X, y, fade(ts, half), { sd: pick.sd });
  const gold = laneCells(rows).map(lanes);
  const { K } = L;

  // Conteggi grezzi: sono quelli che si mostrano.
  const won = new Map();
  const count = (k, v) => { const c = won.get(k) || [0, 0]; c[0] += v; c[1]++; won.set(k, c); };
  for (const { t, y: b } of rows) for (let r = 0; r < 5; r++) {
    const [x, z] = [t[r], t[5 + r]];
    count(`c${r}|${x}`, b);
    count(`c${r}|${z}`, 1 - b);
    if (x < z) count(`l${r}|${x}|${z}`, b); else count(`l${r}|${z}|${x}`, 1 - b);
  }
  const seen = (k) => won.get(k)?.[1] || 0;
  const wr = (k) => { const [w, n] = won.get(k); return [milli(w / n), n]; };

  // Zero = campione medio, pesato per quanto si vede in partita.
  let [sum, tot] = [0, 0];
  const strength = (r, c) => m.beta[L.CHAMP + c] + m.beta[L.ROLE + r * K + c];
  for (let r = 0; r < 5; r++) for (let c = 0; c < K; c++) { const n = seen(`c${r}|${c}`); sum += n * strength(r, c); tot += n; }
  const mean = sum / tot;
  const champs = {};
  let [offSum, offN] = [0, 0];
  for (let c = 0; c < K; c++) {
    const all = ROLES.reduce((s, _, r) => s + seen(`c${r}|${c}`), 0);
    if (!all) continue;
    const entry = { e: milli(m.beta[L.CHAMP + c] - mean) };
    ROLES.forEach((role, r) => {
      const n = seen(`c${r}|${c}`);
      if (n >= 30) entry[role] = [milli(strength(r, c) - mean), ...wr(`c${r}|${c}`), Math.round(gold[r].theta[c])];
      if (n && n / all < 0.03) { offSum += n * m.beta[L.ROLE + r * K + c]; offN += n; }
    });
    champs[IDS[c]] = entry;
  }

  const nest = (list) => { const out = {}; for (const [a, b, v] of list) (out[IDS[a]] ||= {})[IDS[b]] = v; return out; };
  const table = Object.fromEntries(ROLES.map((role, r) => [role, nest([...won.keys()].filter((k) => k.startsWith(`l${r}|`) && seen(k) >= minLane).map((k) => {
    const [, a, b] = k.split("|").map(Number);
    return [a, b, [milli(m.beta[L.LANE + r * K * K + a * K + b]), ...wr(k), Math.round(gold[r].read(a, b)[1])]];
  }))]));
  // Di coppie e incroci restano solo quelli che spostano qualcosa.
  const effects = (from) => { const list = []; for (let i = 0; i < K * K; i++) { const v = milli(m.beta[from + i]); if (Math.abs(v) >= minEffect) list.push([Math.floor(i / K), i % K, v]); } return nest(list); };
  const group = (kind, from) => Object.fromEntries(DUOS.map(([a, b], d) => [`${a}${kind === "duo" ? "+" : "-"}${b}`, d]).filter(([k]) => pick.sd[`${kind}:${k}`] > 0.004).map(([k, d]) => [k, effects(from[d])]));

  // Quanto vale in media ogni tratto che dipende da una squadra sola: serve a
  // valutare i vostri cinque quando gli avversari non si conoscono ancora.
  const average = Object.fromEntries(FEATURES.filter(([, , f]) => f.length === 1).map(([k]) => [k, 0]));
  const sample = rows.filter((_, k) => k % Math.ceil(rows.length / 40000) === 0);
  for (const { t } of sample) for (const s of [0, 5]) {
    const a = totals(ROLES.map((_, r) => PROFILES[r][t[s + r]]));
    for (const [k, , f] of FEATURES) if (k in average) average[k] += f(a) / sample.length / 2;
  }
  for (const k in average) average[k] = r3(average[k]);

  // Quanto restano incerti, in media, coppie e incroci di una partita.
  const [first, width] = [25, 4 * DUOS.length];
  const some = Math.min(X.n, 5000);
  let rest = 0;
  for (let g = 0; g < some; g++) for (let p = 0; p < width; p++) {
    const i = X.idx[g * (first + width) + first + p];
    const q = i >= 0 ? i : ~i;
    rest += 1 / (m.h[q] + m.prec[q]);
  }
  return {
    meta: { where, from: rows[0].ts, to: rows.at(-1).ts, patches: [...new Set(rows.map((r) => r.patch))].sort((a, b) => a.localeCompare(b, "en", { numeric: true })), matches: rows.length, half },
    test: { n: final.n, auc: r3(final.auc), accuracy: r3(final.accuracy), logloss: +final.logloss.toFixed(4), coin: +coin.logloss.toFixed(4), ece: +final.ece.toFixed(4), bins: final.bins.map((b) => [r3(b.said), r3(b.won)]) },
    mix: { win: r3(mix.b[0]), gold: r3(mix.b[1]) }, side: milli(m.beta[L.SIDE]), off: milli(offN ? Math.min(0, offSum / offN) : 0),
    sd: { champ: r3(Math.hypot(pick.sd.champ, pick.sd.role)), lane: r3(pick.sd.lane), rest: r3(mix.b[0] * Math.sqrt(rest / some)) },
    comp: pick.sd.comp ? Object.fromEntries(FEATURES.map(([k], f) => [k, r3(m.beta[L.COMP + f])])) : {}, average,
    champs, lanes: table, duos: group("duo", L.DUO), cross: group("cross", L.CROSS),
    model: m, gold,
  };
}

export const write = (stats, file) => {
  const { model, gold, ...S } = stats;
  const text = `// Generato da tools/stats/train.mjs: non modificare a mano.\n(function (root) {\n  const S = ${JSON.stringify(S)};\n  if (typeof module !== "undefined") module.exports = S;\n  else root.EloStats = S;\n})(this);\n`;
  writeFileSync(file, text);
  return text.length;
};

/* ---------- da riga di comando ---------- */

if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name, def) => { const i = args.indexOf("--" + name); return i < 0 ? def : args.splice(i, 2)[1]; };
  const out = opt("out", HERE + "js/stats.js");
  const where = opt("dove", null);
  const zed = opt("z", "");
  globalThis.window = {};
  require("../../js/ddragon.js");
  const { rows, skipped } = await load(args, window.EloDdragon.keys);
  console.log(`${rows.length} partite, scartate`, skipped);
  if (rows.length < 5000) { console.error("Troppo poche per dire qualcosa: ne servono almeno 5000."); process.exit(1); }
  const found = await study(rows);
  // Stime sulle partite di prova: servono a pesare la draft a partita in corso.
  if (zed) writeFileSync(zed, found.rows.map((r, m) => `${r.id},${found.z[m].toFixed(5)}`).join("\n"));
  const size = write(build(rows, found, { where: where ?? places(rows) }), out);
  console.log(`${out}: ${Math.round(size / 1024)} KB`);
}
