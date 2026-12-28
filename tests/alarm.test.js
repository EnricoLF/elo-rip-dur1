const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../js/alarm.js");
const H = require("../js/heat.js");

// Da unita' di gioco a posizione nella minimappa, come la legge js/eye.js.
const spot = (id, role, gx, gy, at) => ({ id, role, x: (gx + 120) / 14990, y: 1 - (gy + 120) / 15100, at });
const game = (more = {}) => ({ time: 400, blue: true, me: { role: "mid", dead: false }, them: { outer: new Set(), players: [] }, ...more });
const ALL = { danger: true, roam: true, jungle: true };

test("il jungler vicino alla tua corsia e' un pericolo, nel suo bosco no", () => {
  const s = A.fresh();
  const far = A.step(s, { g: game(), spots: [spot("Vi", "jungle", 11000, 7000, 1000)], now: 1000, on: ALL });
  assert.deepEqual([far.frame, far.alarm, far.pulses[0].kind], [false, 0, A.KIND.jungle]);
  const near = A.step(s, { g: game(), spots: [spot("Vi", "jungle", 7800, 6900, 2000)], now: 2000, on: ALL });
  assert.deepEqual([near.frame, near.alarm, near.pulses[0].kind], [true, 1, A.KIND.danger]);
  assert.equal(near.news[0].kind, "danger");
  // Finche' resta li' e' lo stesso pericolo: si avvisa una volta sola.
  assert.deepEqual(A.step(s, { g: game(), spots: [spot("Vi", "jungle", 7600, 6800, 4000)], now: 4000, on: ALL }).news, []);
  // Entra ed esce dalla zona: per mezzo minuto non si riavvisa, poi si'.
  const walk = (gx, t) => A.step(s, { g: game(), spots: [spot("Vi", "jungle", gx, 6900, t)], now: t, on: ALL }).news.length;
  assert.deepEqual([walk(11000, 9000), walk(7800, 14000), walk(11000, 20000), walk(7800, 43000), walk(11000, 50000), walk(7800, 74000)], [0, 0, 0, 0, 0, 1]);
  // Dopo un po' che non si vede, il segnale sparisce.
  assert.deepEqual(A.step(s, { g: game(), spots: [spot("Vi", "jungle", 7600, 6800, 80000)], now: 80000 + A.STAY + 1, on: ALL }).pulses, []);
});

test("il tuo avversario di corsia non e' un pericolo, chi lascia la sua si'", () => {
  const s = A.fresh();
  const mid = A.step(s, { g: game(), spots: [spot("Zed", "mid", 8200, 8200, 0)], now: 0, on: ALL });
  assert.deepEqual(mid.pulses, []);
  const roam = A.step(s, { g: game({ me: { role: "top", dead: false } }), spots: [spot("Zed", "mid", 11500, 3500, 10)], now: 10, on: ALL });
  assert.deepEqual(roam.news.map((n) => n.kind), ["roam"]);
  assert.equal(roam.frame, false);
});

test("niente avvisi da morti, a corsia finita, spenti o per chi e' a terra", () => {
  const at = [spot("Vi", "jungle", 7800, 6900, 0)];
  const quiet = (g, on = { danger: true }) => A.step(A.fresh(), { g: game(g), spots: at, now: 0, on }).pulses.length;
  assert.equal(quiet({}), 1);
  assert.equal(quiet({ me: { role: "mid", dead: true } }), 0);
  assert.equal(quiet({ time: 1000 }), 0);
  assert.equal(quiet({ them: { outer: new Set(["mid"]), players: [] } }), 0);
  assert.equal(quiet({ them: { outer: new Set(), players: [{ id: "Vi", dead: true }] } }), 0);
  assert.equal(quiet({}, {}), 0);
});

test("la mappa di calore parte dall'ultimo posto, si allarga e poi tace", () => {
  const at = { x: 0.55, y: 0.5 };
  const wide = (p) => p.reduce((s, v) => s - (v ? v * Math.log(v) : 0), 0);
  const least = [0, 0, 0];
  for (const [i, ago] of [5, 40, 120].entries()) {
    const p = H.spread({ at, ago, blue: true, time: 500 });
    assert.equal(p.length, H.N * H.N);
    assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-6);
    least[i] = wide(p);
    assert.ok(Math.abs(H.thirds(p).reduce((a, b) => a + b, 0) - 1) < 1e-6);
  }
  // Nel primo minuto si allarga; poi resta larga, ma torna a pesare dove i jungler vanno davvero.
  assert.ok(least[0] < least[1] && least[2] > least[0] + 0.5, String(least));
  assert.equal(H.spread({ at, ago: H.LONG + 1, blue: true, time: 500 }), null);
  assert.equal(H.spread({ at: null, ago: 5, blue: true, time: 500 }), null);
});

test("il disegno del calore ha l'alto in alto e dopo pochi secondi non attraversa la mappa", () => {
  const g = H.grid(H.spread({ at: { x: 0.2, y: 0.15 }, ago: 3, blue: false, time: 500 }));
  assert.match(g, /^[\w-]+$/);
  const hot = [...g].map((c, i) => [H.ABC.indexOf(c), i % H.N, Math.floor(i / H.N)]).filter(([v]) => v > 0);
  assert.ok(hot.length && hot.every(([, x, y]) => x < H.N / 2 && y < H.N / 2));
});
