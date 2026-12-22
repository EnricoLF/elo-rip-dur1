const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const D = require("../js/draft.js");
const O = require("../js/odds.js");
const S = require("../js/stats.js");
const L = require("../js/board.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: O.ROLES[i], id }));
const random = () => Object.entries(D.assignChampions(CHAMPIONS, D.ROLES).picks).map(([role, id]) => ({ role, id }));
const US = team("Malphite", "Diana", "Yasuo", "MissFortune", "Leona");
const THEM = team("Darius", "LeeSin", "Ahri", "Caitlyn", "Soraka");
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} e ${b}`);

test("la stima e' simmetrica e la somma delle voci torna", () => {
  for (let i = 0; i < 300; i++) {
    const [a, b] = [random(), random()];
    const [x, y] = [O.read(S, a, b, champs), O.read(S, b, a, champs)];
    near(x.p + y.p, 1);
    near(O.logit(x.p), Object.values(x.lines).reduce((s, v) => s + v, 0));
    assert.ok(x.low < x.p && x.p < x.high);
    assert.ok(x.p > 0.2 && x.p < 0.8, `${x.p}`);
  }
});

test("chi vince di piu' alza la stima", () => {
  const mid = Object.entries(S.champs).filter(([, c]) => c.mid?.[2] > 1000).sort((a, b) => a[1].mid[0] - b[1].mid[0]);
  const at = (id) => O.read(S, [{ role: "mid", id }], [], champs).p;
  assert.ok(at(mid.at(-1)[0]) > 0.5 && at(mid[0][0]) < 0.5);
  near(O.read(S, [], [], champs).p, 0.5);
});

test("un campione mai visto o fuori ruolo non rompe niente e resta incerto", () => {
  const x = O.read(S, [{ role: "support", id: "CampioneNuovo" }], [], champs);
  assert.ok(Number.isFinite(x.p) && x.lanes.find((l) => l.us).us.wr === null);
  const known = O.read(S, [{ role: "support", id: "Leona" }], [], champs);
  assert.ok(x.high - x.low > known.high - known.low);
});

test("la corsia letta al contrario cambia segno", () => {
  const [a, b] = [O.read(S, US, THEM, champs), O.read(S, THEM, US, champs)];
  a.lanes.forEach((l, i) => {
    const r = b.lanes[i];
    assert.equal(!!l.duel, !!r.duel);
    if (l.duel) { near(l.duel.wr + r.duel.wr, 1); near(l.duel.gold, -r.duel.gold); }
  });
});

test("il vostro storico sposta poco all'inizio e di piu' col tempo", () => {
  const wins = (n) => O.habit(Array.from({ length: n }, () => ({ z: 0, won: true }))).e;
  assert.equal(wins(0), 0);
  assert.ok(wins(3) > 0 && wins(3) < 0.15);
  assert.ok(wins(30) > wins(3));
  // Vincere partite gia' favorevoli vale meno.
  assert.ok(O.habit([{ z: 1, won: true }]).e < O.habit([{ z: -1, won: true }]).e);
});

test("a partita in corso: parita' al 50%, i vantaggi spostano nel verso giusto", () => {
  const side = (x = {}) => ({ kills: 10, towers: 2, dragons: 1, level: 11, cs: 500, elder: -1, baron: -1, inhibs: 0, ...x });
  const at = (us, them, time = 1200, draft = 0) => O.now(L, { time, us: side(us), them: side(them) }, draft).p;
  near(at({}, {}), 0.5);
  near(at({ kills: 15 }, {}) + at({}, { kills: 15 }), 1);
  for (const x of [{ kills: 14 }, { towers: 5 }, { dragons: 3 }, { level: 12 }, { cs: 540 }, { baron: 1150 }]) assert.ok(at(x, {}) > 0.5, JSON.stringify(x));
  assert.ok(at({}, { inhibs: 1 }, 1800) > 0.5);
  // La draft conta all'inizio e svanisce.
  assert.ok(at({}, {}, 240, 0.3) > at({}, {}, 1800, 0.3));
});

test("il file delle statistiche e' completo e recente", () => {
  assert.ok(S.meta.matches > 50000 && S.test.n > 5000);
  const missing = CHAMPIONS.filter((c) => !c.main.some((r) => S.champs[c.id]?.[r])).map((c) => c.id);
  assert.ok(missing.length <= 3, missing.join());
  assert.ok(S.test.logloss < S.test.coin);
});
