const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../js/trace.js");

const foe = (id, more = {}) => ({ id, name: id, role: "mid", dead: false, items: [1055], ...more });
const game = (players, blue = true) => ({ blue, them: { players } });
const run = (s, players, spots, now, blue) => T.step(s, { g: game(players, blue), spots, now });

test("chi sparisce resta dove si e' visto l'ultima volta, con i secondi che passano", () => {
  const s = T.fresh();
  const zed = foe("Zed");
  // Mai visto: niente da segnare. Finche' si vede c'e' gia' la sua icona vera.
  assert.deepEqual(run(s, [zed], [], 1000), []);
  assert.deepEqual(run(s, [zed], [{ id: "Zed", x: 0.5, y: 0.5, at: 5000 }], 5000), []);
  assert.deepEqual(run(s, [zed], [], 6500), []);
  const [m] = run(s, [zed], [], 13000);
  assert.deepEqual([m.id, m.x, m.y, m.ago, m.home], ["Zed", 0.5, 0.5, 8, ""]);
  assert.match(T.line(m), /^8 s fa, /);
  assert.match(T.line(run(s, [zed], [], 85000)[0]), /^1:20 fa, /);
  // Si rivede altrove: il segno se ne va e riparte da li'.
  assert.deepEqual(run(s, [zed], [{ id: "Zed", x: 0.2, y: 0.3, at: 90000 }], 90000), []);
  assert.deepEqual(run(s, [zed], [], 95000).map((x) => [x.x, x.ago]), [[0.2, 5]]);
});

test("in base solo quando si sa: rinato, o un oggetto nuovo mentre non si vedeva", () => {
  const s = T.fresh();
  run(s, [foe("Zed")], [{ id: "Zed", x: 0.5, y: 0.5, at: 0 }], 0);
  // Morto: nessun segno. Rinato: nella loro base, in alto a destra se voi siete blu.
  assert.deepEqual(run(s, [foe("Zed", { dead: true })], [], 5000), []);
  const [back] = run(s, [foe("Zed")], [], 30000);
  assert.deepEqual([back.home, back.x > 0.8, back.y < 0.2], ["rinato", true, true]);
  // Un acquisto mentre non si vede, da rossi: la loro base e' in basso a sinistra.
  const r = T.fresh();
  run(r, [foe("Zed")], [{ id: "Zed", x: 0.5, y: 0.5, at: 0 }], 0, false);
  assert.equal(run(r, [foe("Zed", { items: [1055, 3134] })], [], 20000, false)[0].home, "");
  const [shop] = run(r, [foe("Zed", { items: [1055, 3134] })], [], 24000, false);
  assert.deepEqual([shop.home, shop.ago, shop.x < 0.2, shop.y > 0.8], ["compra", 4, true, true]);
  assert.match(T.line(shop), /oggetto nuovo/);
});

test("un oggetto nuovo non prova niente se nel frattempo si vede, se costa poco, o se e' Ornn", () => {
  const go = (id, items, spots) => {
    const s = T.fresh();
    run(s, [foe(id)], [{ id, x: 0.5, y: 0.5, at: 0 }], 0);
    run(s, [foe(id, { items })], spots(20000), 20000);
    return run(s, [foe(id, { items })], spots(24000), 24000)[0]?.home;
  };
  const never = () => [];
  assert.equal(go("Zed", [1055, 3134], never), "compra");
  assert.equal(go("Zed", [1055, 3134], (at) => [{ id: "Zed", x: 0.4, y: 0.4, at }]), undefined);
  assert.equal(go("Zed", [1055, 2003, 2003], never), "");
  assert.equal(go("Ornn", [1055, 3134], never), "");
});

test("due segni nello stesso punto non si coprono e restano nella mappa", () => {
  const at = (id, x, y, ago) => ({ id, x, y, ago });
  const put = T.spread([at("a", 0.93, 0.07, 1), at("b", 0.93, 0.07, 2), at("c", 0.93, 0.07, 3), at("d", 0.93, 0.07, 4), at("e", 0.93, 0.07, 5)]);
  assert.deepEqual([put[0].x, put[0].y], [0.93, 0.07]);
  for (const [i, a] of put.entries()) {
    assert.ok(a.x >= 0.04 && a.x <= 0.96 && a.y >= 0.04 && a.y <= 0.96, a.id);
    for (const b of put.slice(0, i)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.05, `${a.id} su ${b.id}`);
  }
});
