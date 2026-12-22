const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const C = require("../js/comp.js");
const Demo = require("../js/demo.js");
const K = require("../js/coach.js");
const R = require("../js/recall.js");
const S = require("../js/shop.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id, name: id }));
const US = team("Malphite", "Diana", "Yasuo", "MissFortune", "Leona");
const THEM = team("Darius", "LeeSin", "Ahri", "Caitlyn", "Soraka");
const frame = Demo.script({ us: US, them: THEM, champs, keyOf: (id) => id, bans: [] }).filter((f) => f.state.game)[1].state.game;

/*
 * Una corsia alla pari al minuto `at`, e poi si cambia una cosa alla volta.
 * down: { ruolo: secondi } nemici a terra; me, foe: ritocchi a chi gioca e all'avversario.
 */
function lane({ role = "mid", at = 7 * 60, gold = 1400, hp = 80, me = {}, foe = {}, down = {}, seen = null, events = [], dragon = 900 } = {}) {
  const raw = structuredClone(frame);
  raw.gameData.gameTime = at;
  raw.events.Events = events;
  const g = K.read(raw, champs);
  for (const p of [...g.us.players, ...g.them.players]) Object.assign(p, { level: 7, cs: 50, items: [1055], dead: false, back: 0 });
  const mine = g.us.players.find((p) => p.role === role);
  g.me = Object.assign(mine, { gold, hp }, me);
  Object.assign(g.them.players.find((p) => p.role === role), foe);
  for (const [r, back] of Object.entries(down)) Object.assign(g.them.players.find((p) => p.role === r), { dead: true, back });
  g.next.dragon = dragon;
  g.spot = seen === null ? null : { zone: seen, t: at - 10, how: "in un'uccisione" };
  const trip = S.trip({ ...g.me, minute: at / 60, foes: [], soon: dragon - at });
  const jungle = K.hunt(g);
  return { g, trip, jungle, plan: R.plan({ g, trip, jungle }) };
}
const kind = (o) => lane(o).plan?.kind;

test("si torna quando l'oro serve a qualcosa, non a caso", () => {
  assert.match(lane({ gold: 1400 }).plan.title, /^Recall: puoi finire Gambali/);
  assert.match(lane({ gold: 1400, me: { items: [1055, 3006] } }).plan.title, /^Recall: hai l'oro per /);
  assert.equal(lane({ gold: 300 }).plan, null);
  assert.match(lane({ gold: 4000 }).plan.title, /^Recall: puoi finire /);
  // Poca vita: si torna comunque, ma senza provare a spingere.
  const low = lane({ gold: 100, hp: 22 }).plan;
  assert.match(low.title, /22% di vita/);
  assert.equal(low.kind, "hold");
  // Vita non detta dal client: nessuna invenzione.
  assert.equal(lane({ gold: 300, hp: null }).plan, null);
  // Se manca meno di un'ondata al pezzo dopo, si aspetta.
  const { trip } = lane();
  const near = lane({ gold: trip.goal.left - 90 }).plan;
  assert.match(near.title, /^Ancora un'ondata e poi recall: ti mancano 90 di oro/);
});

test("freezare o pushare dipende da corsia, vantaggio e jungler", () => {
  // Alla pari: spinta forte e via quando i minion toccano la torre.
  assert.equal(kind({}), "push");
  // L'avversario e' a terra: spinta forte, rischio basso.
  const dead = lane({ down: { mid: 25 } }).plan;
  assert.deepEqual([dead.kind, dead.risk], ["push", "basso"]);
  assert.match(dead.options[0], /Ahri torna tra 25 secondi/);
  // Avanti: ondata doppia. Indietro: freeze, e la torre rischia.
  assert.equal(kind({ me: { level: 8, cs: 70 } }), "slow");
  const back = lane({ me: { level: 6, cs: 30 } }).plan;
  assert.deepEqual([back.kind, back.risk], ["freeze", "alto"]);
  assert.ok(back.options.some((o) => /Lee Sin non si sa dov'è/.test(o)));
  assert.ok(lane({ seen: 0, me: { level: 6, cs: 30 } }).plan.options.some((o) => /Lee Sin può arrivare da top/.test(o)));
  // Il loro jungler dalla nostra parte: prima freeze, anche se si e' avanti.
  const gank = lane({ seen: 1, me: { level: 8, cs: 70 } }).plan;
  assert.deepEqual([gank.kind, gank.risk], ["freeze", "alto"]);
  assert.match(gank.options[0], /Lee Sin/);
  // Visto dall'altra parte, o a terra: si puo' spingere anche da indietro.
  const free = lane({ role: "top", seen: 2, me: { level: 6 } }).plan;
  assert.deepEqual([free.kind, free.risk], ["push", "basso"]);
  assert.equal(kind({ role: "top", me: { level: 6 }, down: { jungle: 30 } }), "push");
  // In bot contano tutti e due: uno solo a terra non basta.
  assert.match(lane({ role: "adc", down: { adc: 25, support: 20 } }).plan.options[0], /tornano tra 20 secondi/);
  assert.doesNotMatch(lane({ role: "adc", down: { adc: 25 } }).plan.options[0], /tornano/);
  assert.match(lane({ role: "support" }).plan.options[0], /Torna insieme a Miss Fortune/);
  // Con l'Araldo in mano a loro la torre rischia.
  const herald = lane({ events: [{ EventName: "HeraldKill", KillerName: "them-jungle", EventTime: 330 }], role: "adc" });
  assert.equal(herald.g.them.herald, 330);
  assert.equal(herald.plan.risk, "alto");
});

test("prima del drago si torna un minuto prima, o non si torna", () => {
  const at = 7 * 60;
  const early = lane({ at, gold: 700, dragon: at + 95 }).plan;
  assert.match(early.title, /^Recall prima del drago: nasce tra 95 secondi/);
  assert.ok(lane({ at, dragon: at + 40 }).plan.options.some((o) => /per tornare prima è tardi/.test(o)));
  // Chi gioca top di solito non ci va.
  assert.doesNotMatch(lane({ at, role: "top", dragon: at + 95 }).plan.title, /drago/);
});

test("fuori dalla corsia il recall tace, e ogni regola ha la sua fonte", () => {
  for (const o of [{ role: "jungle" }, { at: 60 }, { at: 15 * 60 }, { me: { dead: true, back: 10 } }]) assert.equal(lane(o).plan, null, JSON.stringify(o));
  const hostile = lane();
  assert.equal(R.plan({ g: { ...hostile.g, me: null }, trip: hostile.trip }), null);
  assert.equal(R.plan({ g: hostile.g, trip: null }), null);
  let seen = 0;
  for (const role of ["top", "mid", "adc", "support"]) for (const gold of [100, 700, 1300, 2600, 4200]) for (const hp of [20, 90]) for (const level of [5, 7, 9])
    for (const zone of [null, 0, 1, 2]) for (const at of [160, 270, 455, 800]) for (const down of [{}, { mid: 20, top: 20, adc: 20, support: 20 }]) {
      const { plan } = lane({ role, gold, hp, me: { level }, seen: zone, at, down, dragon: at + 80 });
      if (!plan) continue;
      seen++;
      assert.ok(plan.options.length >= 3 && plan.options.length <= 6);
      assert.ok(plan.from.length && plan.from.every(([name, href]) => name && href.startsWith("https://")));
      assert.ok(plan.options.some((o) => /^Se invece/.test(o)), "sempre un'altra strada");
      assert.doesNotMatch(JSON.stringify(plan), /undefined|null|NaN|Infinity/);
    }
  assert.ok(seen > 400);
});

test("nei consigli il recall prende il posto di \"puoi comprare\"", () => {
  const { g, trip, jungle } = lane();
  const A = C.analyze(US, champs);
  const B = C.analyze(THEM, champs);
  const ids = (x) => K.advise(x, A, B, 0.5, { jungle, trip }).tips.map((t) => t.id.split("-")[0]);
  assert.ok(ids(g).includes("back") && !ids(g).includes("part") && !ids(g).includes("buy"));
  g.time = 20 * 60;
  assert.ok(!ids(g).includes("back"));
});
