const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const E = require("../js/eye.js");
const I = require("../js/mapicons.js");
const { CHAMPIONS } = require("../js/champions.js");

// Un "ritratto" inventato ma ricco di dettagli, uguale a ogni prova.
function face(seed) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const n = 48;
  const px = new Uint8ClampedArray(n * n * 4).fill(255);
  const blobs = Array.from({ length: 16 }, () => [rnd() * n, rnd() * n, 3 + rnd() * 7, rnd() * 255, rnd() * 255, rnd() * 255]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [u, v, r, ...c] of blobs) if (Math.hypot(x - u, y - v) < r) c.forEach((k, i) => { px[(y * n + x) * 4 + i] = k; });
  return px;
}
function scene(put) {
  const px = new Uint8ClampedArray(256 * 256 * 4);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) px.set((Math.floor(x / 22) + Math.floor(y / 17)) % 2 ? [90, 95, 60, 255] : [20, 24, 20, 255], (y * 256 + x) * 4);
  for (const [f, cx, cy, ringColor] of put) {
    const d = 24;
    const small = E.shrink(f, 48, d);
    for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) {
      const r = Math.hypot(x, y);
      const o = ((cy + y) * 256 + cx + x) * 4;
      if (r <= 11) for (let c = 0; c < 3; c++) px[o + c] = small[((y + 12) * d + x + 12) * 3 + c];
      else if (r <= 13.2) px.set(ringColor, o);
    }
  }
  return px;
}
const RED = [200, 50, 46];
const BLUE = [60, 180, 220];
const seen = (px) => E.detail(px, 256, 256, 4);

test("trova l'icona giusta al posto giusto, e non quella che manca", () => {
  const [a, b, c] = [face(11), face(222), face(3333)];
  const px = scene([[a, 80, 60, RED], [b, 170, 200, BLUE]]);
  const img = seen(px);
  const ground = seen(scene([]));
  const m = (f) => E.model([f], 48, [23, 24, 25]);
  const hit = E.find(img, m(a));
  assert.ok(Math.hypot(hit.px - 80, hit.py - 60) <= 1.5);
  assert.ok(E.trust(px, img, ground, hit, 24) > E.SURE + 0.1);
  // Lo stesso posto non e' dell'altro campione.
  assert.ok(E.at(img, m(b), hit) < hit.score - 0.2);
  // Un campione assente resta sotto la soglia.
  const none = E.find(img, m(c));
  assert.ok(!none || E.trust(px, img, ground, none, 24) < E.SURE);
});

test("l'anello distingue i nemici, e dove si vede la mappa non c'e' nessuno", () => {
  const f = face(77);
  const px = scene([[f, 60, 60, RED], [f, 190, 190, BLUE]]);
  assert.ok(E.ring(px, { px: 60, py: 60 }, 24) > 0.2);
  assert.ok(E.ring(px, { px: 190, py: 190 }, 24) < -0.2);
  const ground = seen(scene([]));
  assert.ok(E.bare(seen(px), ground, { px: 128, py: 100 }, 24) > 0.9);
  assert.ok(E.bare(seen(px), ground, { px: 60, py: 60 }, 24) < 0.32);
});

test("lo stesso campione nelle due squadre: vale solo quello con l'anello rosso", () => {
  const f = face(77);
  const m = E.model([f], 48, [23, 24, 25]);
  const look = (put) => { const px = scene(put); return E.find(seen(px), m, { only: E.hostile(px, 24) }); };
  // C'e' solo il vostro: non e' un avvistamento, anche se il viso e' identico.
  const alone = scene([[f, 190, 190, BLUE]]);
  assert.ok(E.find(seen(alone), m).score > 0.9);
  assert.equal(look([[f, 190, 190, BLUE]]), null);
  // Anello grigio, a meta' strada: nel dubbio niente.
  assert.equal(look([[f, 190, 190, [120, 110, 105]]]), null);
  // Ci sono tutti e due: si trova il loro.
  const hit = look([[f, 190, 190, BLUE], [f, 60, 60, RED]]);
  assert.ok(Math.hypot(hit.px - 60, hit.py - 60) <= 2, JSON.stringify(hit));
});

test("la minimappa si cerca solo in basso a destra, anche piccola", () => {
  // Una mappa finta, con lo stesso disegno in piu' posti dello schermo.
  const side = 256;
  const map = new Uint8ClampedArray(side * side * 4).fill(255);
  let s = 5;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const blobs = Array.from({ length: 40 }, () => [rnd() * side, rnd() * side, 12 + rnd() * 34, rnd() * 220]);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) for (const [u, v, r, c] of blobs) if (Math.hypot(x - u, y - v) < r) for (let i = 0; i < 3; i++) map[(y * side + x) * 4 + i] = c;
  const [W, H] = [1920, 1080];
  const screen = (...maps) => (x, y, w, h, W2, H2) => {
    const out = new Uint8ClampedArray(W2 * H2 * 4).fill(255);
    for (let j = 0; j < H2; j++) for (let i = 0; i < W2; i++) {
      const [u, v] = [x + (i + 0.5) * w / W2, y + (j + 0.5) * h / H2];
      let c = 40 + 30 * Math.sin(u / 90) * Math.cos(v / 70);
      for (const b of maps) if (u >= b.x && v >= b.y && u < b.x + b.s && v < b.y + b.s) c = map[(Math.floor((v - b.y) / b.s * side) * side + Math.floor((u - b.x) / b.s * side)) * 4];
      for (let k = 0; k < 3; k++) out[(j * W2 + i) * 4 + k] = c;
    }
    return out;
  };
  const near = (a, b) => a && a.score >= 0.45 && Math.hypot(a.x - b.x, a.y - b.y) < b.s * 0.04 && Math.abs(a.s / b.s - 1) < 0.04;
  const corner = (size, gap = 6) => ({ x: W - size - gap, y: H - size - gap, s: size });
  const big = { x: 300, y: 560, s: 480 };
  for (const b of [corner(130), corner(230), corner(400), corner(230, 24)]) {
    const found = E.locate(screen(big, b), W, H, map, side);
    assert.ok(near(found, b), `${b.s}: ${JSON.stringify(found)}`);
  }
});

test("i posti hanno il nome che usano i giocatori, dai due lati", () => {
  const at = (a, b, blue = true) => E.place((a + 120) / 14990, 1 - (b + 120) / 15100, blue).say;
  // Coordinate di gioco note: torri, fosse e campi.
  assert.equal(at(981, 10441), "top");
  assert.equal(at(13866, 4505), "bot");
  assert.equal(at(5846, 6396), "mid");
  assert.equal(at(9866, 4414), "fossa del drago");
  assert.equal(at(5007, 10471), "fossa del Barone");
  assert.equal(at(3800, 7900), "vostra giungla, lato top");
  assert.equal(at(3800, 7900, false), "sua giungla, lato top");
  assert.equal(at(7700, 4000), "vostra giungla, lato bot");
  assert.equal(at(11000, 7000), "sua giungla, lato bot");
  assert.equal(at(400, 400), "nella vostra base");
  assert.equal(E.place(0.97, 0.03, true).home, true);
});

test("si annuncia la prima volta, poi solo dopo mezzo minuto senza vederlo", () => {
  const w = E.watcher(true);
  const fresh = E.herald();
  const top = { x: 0.08, y: 0.3, score: 0.95 };
  const drake = { x: 0.67, y: 0.7, score: 0.95 };
  const run = (from, to, hit) => { let n = 0; for (let t = from; t < to; t += 250) { const { seen } = w.step(t, hit); if (seen) n += fresh("Vi", seen, t); } return n; };
  assert.equal(run(0, 4000, top), 1);
  // Sparisce un attimo, per un ping o un'altra icona sopra: niente doppioni.
  assert.equal(run(4000, 5500, null), 0);
  assert.equal(w.step(5500, null).seen, null);
  assert.equal(run(5750, 6500, top), 0);
  // Finche' si vede puo' cambiare zona quanto vuole: silenzio.
  for (let t = 6500; t < 60000; t += 4000) assert.equal(run(t, t + 4000, (t / 500) % 2 ? drake : top), 0);
  // Via per meno di mezzo minuto, anche se ricompare altrove: ancora silenzio.
  assert.equal(run(62500, 85000, null), 0);
  assert.equal(run(85000, 86000, top), 0);
  // Mezzo minuto senza vederlo: si ridice, una volta sola.
  assert.equal(run(86000, 118000, null), 0);
  assert.equal(run(118000, 122000, drake), 1);
  // Nella sua base non interessa a nessuno, e non conta come averlo visto.
  assert.equal(run(160000, 162000, { x: 0.97, y: 0.03, score: 0.95 }), 0);
  assert.equal(run(162000, 163000, top), 1);
  // Ogni nemico per conto suo.
  assert.equal(fresh("Zed", { home: false }, 163000), true);
});

test("un riconoscimento incerto deve ripetersi nello stesso punto", () => {
  const w = E.watcher(true);
  const weak = (x) => ({ x, y: 0.5, score: E.SURE + 0.02 });
  assert.equal(w.step(0, weak(0.2)).seen, null);
  assert.equal(w.step(250, weak(0.7)).seen, null);
  assert.ok(w.step(500, weak(0.71)).seen);
  assert.equal(E.watcher(true).step(0, { x: 0.2, y: 0.5, score: E.SURE - 0.01 }).seen, null);
});

test("ogni campione ha la sua icona per la minimappa", () => {
  for (const c of CHAMPIONS) assert.ok(I.of[c.id]?.length, c.id);
  assert.ok(Math.max(...Object.values(I.of).flat()) < I.cols * I.rows);
  for (const f of ["minimap.webp", "map11.webp"]) assert.ok(fs.statSync(path.join(__dirname, "../assets", f)).size > 5000);
});
