const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../js/wave.js");

// Una minimappa finta con i colori di quella vera: strade chiare, torri a linee sottili.
const OURS = [95, 149, 196];
const THEIRS = [193, 68, 60];
const px = ([a, b]) => [((a + 120) / 14990) * 256 - 0.5, (1 - (b + 120) / 15100) * 256 - 0.5];
function scene(dots, towers = true) {
  const im = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < 65536; i++) im.set(i % 7 ? [145, 154, 112, 255] : [60, 140, 165, 255], i * 4);
  const put = (x, y, c) => im.set(c, (Math.round(y) * 256 + Math.round(x)) * 4);
  if (towers) for (const l of Object.values(W.LANES)) for (const [x, y] of [[8955, 8510], [9767, 10113], [4318, 13875], [13866, 4505]].map(px)) for (let k = -5; k <= 5; k++) for (const o of [-4, 0, 4]) { put(x + k, y + o, [150, 56, 58]); put(x + k, y + o + 1, [150, 56, 58]); put(x + o, y + k, [150, 56, 58]); }
  for (const [p, c] of dots) { const [x, y] = px(p); for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (Math.hypot(u, v) < 2.3) put(x + u, y + v, c); }
  return im;
}
const mid = (from, n, c, step) => Array.from({ length: n }, (_, k) => [[from + k * step, from + k * step], c]);

test("i minion si riconoscono dal colore, le torri no", () => {
  assert.equal(W.minions(scene([])).length, 0);
  const list = W.minions(scene([...mid(7000, 3, OURS, -260), ...mid(7700, 3, THEIRS, 260)]));
  assert.deepEqual([list.filter((m) => m.mine).length, list.filter((m) => !m.mine).length], [3, 3]);
  // Sotto l'icona di un campione non si guarda.
  const [x, y] = px([7000, 7000]);
  assert.ok(W.minions(scene(mid(7000, 1, OURS, 0)), [{ x, y, r: 13 }]).length === 0);
});

test("i segni che disegniamo noi non diventano minion", () => {
  // Un anello di pericolo in mezzo alla corsia centrale, dello stesso rosso.
  const at = { x: 0.5, y: 0.5 };
  const im = scene(mid(7000, 2, OURS, -200));
  for (let a = 0; a < 2000; a++) for (const r of [21, 22, 23, 27, 28]) {
    const [x, y] = [Math.round(127.5 + r * Math.cos(a)), Math.round(127.5 + r * Math.sin(a))];
    im.set([235, 72, 62, 255], (y * 256 + x) * 4);
  }
  assert.ok(W.minions(im).filter((m) => !m.mine).length > 5);
  const left = W.minions(im, [W.own(at, true)]);
  assert.deepEqual([left.filter((m) => m.mine).length, left.filter((m) => !m.mine).length], [2, 0]);
});

test("ogni minion finisce nella sua corsia, dal vostro lato", () => {
  const im = scene([[[1200, 9000], OURS], [[7000, 7000], OURS], [[7700, 7700], THEIRS], [[9000, 1180], OURS]]);
  const blue = W.fronts(W.minions(im), [], true);
  assert.ok(Math.abs(blue.mid.us - (7000 - 1750) * Math.SQRT2) < 200 && blue.mid.them > blue.mid.us);
  assert.ok(blue.top.us > 6500 && blue.top.them === null && blue.bot.us > 6500);
  // Dall'altra base la strada si conta al contrario.
  const red = W.fronts(W.minions(im), [], false);
  assert.ok(red.mid.us > red.mid.them);
});

// Una corsia che si muove: s(secondi) dov'e' lo scontro, in strada dalla vostra base.
function run(s, { secs = 16, key = "mid", make = (x) => ({ us: x - 200, them: x + 200, ally: null, foe: null }) } = {}) {
  const st = W.fresh();
  const none = { us: null, them: null, ally: null, foe: null };
  for (let t = 0; t <= secs * 1000; t += 240) W.feed(st, { top: none, mid: none, bot: none, [key]: make(s(t / 1000)) }, t);
  return W.read(st, key, { now: secs * 1000, blue: true });
}
test("dov'e' l'ondata e da che parte va", () => {
  const [a, b] = [W.LANES.mid.blue[0], W.LANES.mid.red[0]];
  const half = (a + b) / 2;
  assert.deepEqual([run(() => half).at, run(() => half).going], ["half", 0]);
  assert.deepEqual([run(() => b).at, run(() => a).at], ["theirs", "ours"]);
  const go = run((t) => half - 2200 + 200 * t);
  assert.equal(go.going, 1);
  assert.match(W.say(go), /verso la loro torre/);
  assert.match(W.say(run((t) => half + 2200 - 200 * t)), /viene verso di te/);
  // Se corre, dice anche tra quanto arriva.
  const fast = run((t) => a + 900 + 170 * t, { secs: 7 });
  assert.ok(fast.eta >= 3 && fast.eta <= 12, JSON.stringify(fast));
  // Pochi secondi di storia: il posto si', il verso ancora no.
  assert.equal(run(() => half, { secs: 3 }).going, null);
  // Niente minion da un po': non si dice niente.
  const st = W.fresh();
  W.feed(st, W.fronts([], [], true), 0);
  assert.equal(W.read(st, "mid", { now: 10, blue: true }), null);
  // Persa la torre esterna, conta quella dopo.
  const out = W.fresh();
  for (let t = 0; t < 9000; t += 240) W.feed(out, { ...Object.fromEntries(W.KEYS.map((k) => [k, { us: null, them: null, ally: null, foe: null }])), mid: { us: a - 200, them: a + 200, ally: null, foe: null } }, t);
  assert.equal(W.read(out, "mid", { now: 9000, blue: true }).at, "ours");
  assert.notEqual(W.read(out, "mid", { now: 9000, blue: true, lost: { us: true } }).at, "ours");
});

test("quando i minion non si vedono contano i campioni e l'orologio", () => {
  const half = 8000;
  const none = { us: null, them: null, ally: null, foe: null };
  // Due campioni di fronte: l'ondata e' in mezzo a loro, anche se i minion sono coperti.
  assert.deepEqual(W.meet({ ...none, us: 3000, ally: 6800, foe: 7800 }, half), { s: 7300, coming: false });
  // Una sola ondata, ancora per strada: si incontrano a meta'.
  assert.deepEqual(W.meet({ ...none, us: 3000 }, half), { s: 8000, coming: true });
  // La vostra ha passato la meta': ha vinto e avanza.
  assert.deepEqual(W.meet({ ...none, us: 9500 }, half), { s: 9500, coming: false });
  assert.deepEqual(W.meet({ ...none, them: 6500 }, half), { s: 6500, coming: false });
  // Un campione da solo sopra l'ondata non la fa sparire.
  assert.deepEqual(W.meet({ ...none, us: 3000, ally: 7000 }, half, 7300), { s: 7300, coming: false });
  assert.equal(W.meet(none, half), null);
});

test("a chi gioca in corsia si dice la sua, in giungla tutte e tre", () => {
  const w = { at: "half", going: -1, eta: null, coming: false };
  const waves = { top: null, mid: w, bot: { ...w, at: "theirs" } };
  assert.equal(W.line(waves, "mid"), "L'ondata viene verso di te");
  assert.equal(W.line(waves, "top"), "");
  assert.equal(W.line(waves, "support"), "L'ondata è sotto la loro torre");
  assert.equal(W.line(waves, "jungle"), "Ondate: mid verso di voi, bot sotto la loro torre");
  assert.equal(W.line(null, "mid"), "");
});

test("sul confine tra due scritte non si va avanti e indietro", () => {
  const half = (W.LANES.mid.blue[0] + W.LANES.mid.red[0]) / 2;
  const none = { us: null, them: null, ally: null, foe: null };
  const st = W.fresh();
  const seen = new Set();
  // L'ondata oscilla di 120 unita' attorno al confine tra "a meta'" e "vicino".
  const edge = W.LANES.mid.blue[0] + Math.min(2100, (W.LANES.mid.red[0] - W.LANES.mid.blue[0]) * 0.35);
  assert.ok(edge < half);
  for (let t = 0; t < 60000; t += 240) {
    const s = edge + 120 * Math.sin(t / 900);
    W.feed(st, { top: none, bot: none, mid: { us: s - 100, them: s + 100, ally: null, foe: null } }, t);
    if (t > 9000) seen.add(W.read(st, "mid", { now: t, blue: true }).at);
  }
  assert.equal(seen.size, 1);
});
