const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../js/gold.js");
const H = require("../js/habits.js");
const M = require("../js/moments.js");

const frag = (t, side, mine = false) => ({ t, side, mine });

test("l'oro si segna ogni dieci secondi, e una partita nuova riparte da zero", () => {
  const s = [];
  for (let t = 60; t <= 120; t += 2) G.feed(s, t, t);
  assert.ok(s.length <= 8 && s.length >= 6);
  assert.equal(s.at(-1)[1] >= 118, true);
  G.feed(s, 5, 0);
  assert.deepEqual(s, [[5, 0]]);
});

test("la linea per il gioco ha pochi punti a distanza regolare", () => {
  const s = Array.from({ length: 200 }, (_, i) => [i * 10, i]);
  const l = G.line(s, 60);
  assert.equal(l.length, 60);
  assert.deepEqual([l[0], l.at(-1)], [0, 199]);
  assert.ok(l.every((v, i) => !i || v >= l[i - 1]));
  assert.deepEqual(G.line([[0, 1]]), []);
  assert.ok(G.thin(s).length <= 46);
  assert.deepEqual(G.thin(s).at(-1), s.at(-1));
});

test("uno scontro e quello che si prende dopo stanno nella stessa riga", () => {
  const g = { frags: [frag(300, "us"), frag(600, "us"), frag(608, "us"), frag(615, "them"), frag(620, "us"), frag(900, "them"), frag(905, "them"), frag(910, "them")],
    log: [{ t: 640, side: "us", what: "drago" }, { t: 655, side: "us", what: "torre" }, { t: 940, side: "them", what: "Barone" }, { t: 1300, side: "us", what: "torre" }, { t: 1320, side: "us", what: "torre" }] };
  assert.deepEqual(G.story(g).map((x) => `${x.t} ${x.text}`), [
    "600 Scontro vinto 3 a 1, poi un drago e una torre", "900 Scontro perso 3 a 0, poi il Barone", "1300 Avete preso 2 torri"]);
  assert.equal(G.story({ frags: [], log: [] }).length, 0);
});

test("il tratto che ha deciso la partita si dice solo se c'e' stato", () => {
  const flat = Array.from({ length: 60 }, (_, i) => [i * 20, i * 5]);
  assert.equal(G.swing(flat), null);
  const jump = flat.map(([t, d]) => [t, t >= 700 ? d - 4000 : d]);
  const s = G.swing(jump);
  assert.ok(s.move < -3000 && s.from < 700 && s.to >= 700);
});

test("una clip comincia cinque secondi prima e finisce due dopo", () => {
  const solo = M.find({ frags: [frag(100, "us", true)], feats: [{ t: 100, kind: "solo" }] });
  assert.deepEqual(solo, [{ key: "m100", kind: "solo", title: "Uccisione in solitaria", from: 95, to: 102 }]);
  // Una quadra che diventa penta e' una clip sola, piu' lunga, con la stessa chiave.
  const kills = [600, 604, 609, 615, 622].map((t) => frag(t, "us", true));
  const quadra = M.find({ frags: kills.slice(0, 4), feats: [{ t: 615, kind: "quadra", n: 4 }] });
  const penta = M.find({ frags: kills, feats: [{ t: 615, kind: "quadra", n: 4 }, { t: 622, kind: "penta", n: 5 }] });
  assert.deepEqual([quadra[0].title, quadra[0].from, quadra[0].to], ["Quadrupla", 595, 617]);
  assert.deepEqual(penta.map((m) => [m.key, m.title, m.from, m.to]), [[quadra[0].key, "Pentakill", 595, 624]]);
  assert.ok(M.find({ frags: kills, feats: [{ t: 622, kind: "penta", n: 5 }, { t: 900, kind: "furto" }] }).length === 2);
});

const past = (n, more = {}) => Array.from({ length: n }, () => ({ champ: "Ahri", role: "mid", blind: 0, from: 0, rich: 0, costly: [], cs10: null, deaths: 3, tips: [], ...more }));

test("le abitudini servono almeno tre partite viste per intero", () => {
  assert.deepEqual(H.read(past(2, { rich: 400 })), []);
  assert.deepEqual(H.read(past(5, { rich: 400, blind: 600 })), []);
  const [first, second] = H.read(past(4, { rich: 300, deaths: 9 }));
  assert.equal(first.id, "oro");
  assert.match(first.line, /per 5 minuti a partita/);
  assert.equal(second.id, "troppe");
  assert.deepEqual(H.read(past(4)), []);
});

test("i consigli seguono le abitudini e i voti, ma quelli urgenti restano in cima", () => {
  const tips = [{ id: "nashor-1", weight: 90 }, { id: "vision-1", weight: 60 }, { id: "farm-1", weight: 58 }, { id: "back-1", weight: 55 }];
  const list = H.read(past(4, { rich: 300 }));
  assert.deepEqual(H.order(tips, list).map((t) => t.id), ["nashor-1", "back-1", "vision-1", "farm-1"]);
  // Segnati piu' volte come sbagliati, scendono.
  const no = past(4, { tips: [{ kind: "vision", vote: "no" }] });
  assert.deepEqual(H.order(tips, [], no).map((t) => t.id), ["nashor-1", "farm-1", "back-1", "vision-1"]);
  assert.deepEqual(H.order(tips, [], []).map((t) => t.id), tips.map((t) => t.id));
});
