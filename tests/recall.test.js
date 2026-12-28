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
function lane({ role = "mid", at = 7 * 60, gold = 1400, hp = 80, me = {}, foe = {}, down = {}, seen = null, events = [], dragon = 900, surf = null } = {}) {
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
  return { g, trip, jungle, plan: R.plan({ g, trip, jungle, surf }) };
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
  // L'avversario e' a terra: spinta forte.
  const dead = lane({ down: { mid: 25 } }).plan;
  assert.equal(dead.kind, "push");
  assert.match(dead.options[0], /Ahri torna tra 25 secondi/);
  // Avanti: ondata doppia. Indietro: freeze.
  assert.equal(kind({ me: { level: 8, cs: 70 } }), "slow");
  const back = lane({ me: { level: 6, cs: 30 } }).plan;
  assert.equal(back.kind, "freeze");
  // Il loro jungler dalla nostra parte: prima freeze, anche se si e' avanti.
  const gank = lane({ seen: 1, me: { level: 8, cs: 70 } }).plan;
  assert.equal(gank.kind, "freeze");
  assert.match(gank.options[0], /Lee Sin/);
  // Visto dall'altra parte, o a terra: si puo' spingere anche da indietro.
  assert.equal(kind({ role: "top", seen: 2, me: { level: 6 } }), "push");
  assert.equal(kind({ role: "top", me: { level: 6 }, down: { jungle: 30 } }), "push");
  // In bot contano tutti e due: uno solo a terra non basta.
  assert.match(lane({ role: "adc", down: { adc: 25, support: 20 } }).plan.options[0], /tornano tra 20 secondi/);
  assert.doesNotMatch(lane({ role: "adc", down: { adc: 25 } }).plan.options[0], /tornano/);
  assert.match(lane({ role: "support" }).plan.options[0], /Torna insieme a Miss Fortune/);
});

test("il rischio per la torre e' quello misurato: vantaggio, minuto, avversario a terra", () => {
  // Quello che dicono le partite in archivio, con uno scarto di tre punti.
  for (const [role, lead, down, min, real] of [["mid", 0, false, 7, 0.25], ["top", 0, false, 5, 0.15], ["adc", 0, false, 11, 0.29], ["top", -3, false, 10, 0.39]])
    assert.ok(Math.abs(R.wall(role, lead, down, min) - real) < 0.03, `${role} ${lead} ${min}: ${R.wall(role, lead, down, min)}`);
  for (const role of ["top", "mid", "adc", "support"]) {
    for (let l = -4; l < 4; l++) assert.ok(R.wall(role, l, false, 8) > R.wall(role, l + 1, false, 8), "chi e' indietro rischia di piu'");
    for (let m = 3; m < 11; m++) assert.ok(R.wall(role, 0, false, m) < R.wall(role, 0, false, m + 1), "piu' avanti si va, piu' si rischia");
    assert.ok(R.wall(role, -90, false, 60) < 0.7 && R.wall(role, 90, true, 0) > 0.02);
  }
  assert.ok(R.wall("top", 0, true, 8) < R.wall("top", 0, false, 8));
  assert.equal(lane({ at: 200 }).plan.risk, "basso");
  assert.equal(lane({}).plan.risk, "medio");
  const back = lane({ at: 11 * 60, me: { level: 5, cs: 40 } }).plan;
  assert.equal(back.risk, "alto");
  assert.ok(back.options.some((o) => /^Rischio per la torre alto: .* circa [45] volte su 10, anche restando\.$/.test(o)));
});

test("con meno di 500 di oro non si torna, nemmeno con l'avversario a terra", () => {
  assert.equal(lane({ gold: 420, down: { mid: 25 } }).plan, null);
  assert.equal(lane({ gold: 420, dragon: 7 * 60 + 80 }).plan, null);
  assert.match(lane({ gold: 900, down: { mid: 25 } }).plan.title, /è a terra$/);
});

test("prima del drago si torna in tempo per comprare e arrivarci", () => {
  const at = 7 * 60;
  const early = lane({ at, gold: 700, dragon: at + 95 }).plan;
  assert.match(early.title, /^Recall prima del drago: nasce tra 95 secondi/);
  assert.match(lane({ at, gold: 700, dragon: at + 50 }).plan.title, /^Recall prima del drago/);
  assert.ok(lane({ at, dragon: at + 35 }).plan.options.some((o) => /arrivi a cosa iniziata/.test(o)));
  assert.doesNotMatch(lane({ at, dragon: at + 130 }).plan.title, /drago/);
  // Chi gioca top di solito non ci va.
  assert.doesNotMatch(lane({ at, role: "top", dragon: at + 95 }).plan.title, /drago/);
});

test("il recall di chi gioca in giungla: oro, drago, loro jungler, vita", () => {
  const at = 7 * 60;
  const jg = (o) => lane({ role: "jungle", at, ...o }).plan;
  // Per lasciare i campi serve piu' oro che in corsia.
  assert.equal(jg({ gold: 1000, me: { items: [1055, 3006] } }), null);
  assert.match(jg({ gold: 1500, me: { items: [1055, 3006] } }).title, /^Recall: /);
  // Prima del drago basta meno, e c'e' tempo fino a 20 secondi prima.
  for (const wait of [95, 50, 25]) assert.match(jg({ gold: 800, dragon: at + wait }).title, new RegExp(`^Recall prima del drago: nasce tra ${wait} secondi`));
  assert.equal(jg({ gold: 300, dragon: at + 60 }), null);
  // Il loro jungler e' a terra: buon momento, a meno che il drago sia gia' vivo.
  const free = jg({ gold: 800, down: { jungle: 30 } });
  assert.equal(free.title, "Buon momento per il recall: Lee Sin è a terra");
  assert.match(free.options[0], /torna tra 30 secondi/);
  assert.equal(jg({ gold: 800, down: { jungle: 30 }, dragon: at - 40 }), null);
  assert.equal(jg({ gold: 800, down: { jungle: 5 } }), null);
  // Poca vita: si torna e basta.
  assert.match(jg({ gold: 100, hp: 20 }).brief, /20% di vita: niente gank/);
  assert.equal(jg({ gold: 100, hp: 30 }), null);
  // Niente ondate, niente torre, niente guide: non le riguardano.
  for (const gold of [100, 800, 1500, 3500]) for (const hp of [15, 90]) for (const wait of [-30, 60, 300]) for (const down of [{}, { jungle: 30 }]) {
    const p = jg({ gold, hp, down, dragon: at + wait });
    if (!p) continue;
    assert.doesNotMatch(JSON.stringify(p), /ondata|freez|pusha|undefined|NaN|Infinity/);
    assert.ok(p.brief.length <= 66 && p.options.length >= 2 && p.options.length <= 4, p.brief);
    assert.deepEqual(p.from, []);
  }
});

test("fuori dai primi minuti il recall tace, e ogni regola ha la sua fonte", () => {
  for (const o of [{ role: "jungle", at: 15 * 60 }, { at: 60 }, { at: 15 * 60 }, { me: { dead: true, back: 10 } }]) assert.equal(lane(o).plan, null, JSON.stringify(o));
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

test("se l'ondata si vede sulla minimappa, il consiglio non ha bisogno del se", () => {
  const wave = (at, going = 0) => ({ surf: { top: null, mid: { at, going, eta: null, coming: false }, bot: null } });
  const plain = lane().plan;
  assert.match(plain.options[1], /^Se invece/);
  // Sotto la loro torre: si parte subito, e pesa di piu'.
  const crash = lane(wave("theirs")).plan;
  assert.equal(crash.kind, "go");
  assert.match(crash.title, /^Recall adesso: /);
  assert.ok(crash.weight > plain.weight && crash.options.every((o) => !/^Se invece/.test(o)));
  // Viene verso di te: prima si pulisce.
  assert.match(lane(wave("half", -1)).plan.options[0], /viene verso di te.*Puliscila/);
  assert.match(lane(wave("near")).plan.options[0], /è vicino alla tua torre/);
  // A meta' e ferma, o ancora in arrivo: vale il consiglio di sempre.
  assert.equal(lane(wave("half")).plan.options[0], plain.options[0]);
  assert.equal(lane({ surf: { mid: { at: "half", going: null, eta: null, coming: true } } }).plan.options[1], plain.options[1]);
  // Manca un'ondata all'oggetto: si resta, anche se questa e' gia' spinta.
  const { trip } = lane();
  assert.match(lane({ gold: trip.goal.left - 90, ...wave("theirs") }).plan.title, /^Ancora un'ondata/);
});

test("in giungla si dice dove l'ondata e' dalla vostra parte", () => {
  const { g } = lane({ role: "jungle" });
  const w = (at, going) => ({ at, going, eta: null, coming: false });
  assert.equal(R.ripe(g, { top: w("near", 0), mid: w("half", 0), bot: w("ours", -1) }), "top");
  // Se sta ripartendo verso di loro, o in corsia non c'e' nessuno, no.
  assert.equal(R.ripe(g, { top: w("near", 1), mid: null, bot: null }), "");
  g.them.players.find((p) => p.role === "top").dead = true;
  assert.equal(R.ripe(g, { top: w("near", 0), mid: null, bot: null }), "");
  assert.equal(R.ripe(g, null), "");
});

test("il consiglio di gank esce solo per chi gioca in giungla, e nei minuti giusti", () => {
  const w = (at, going) => ({ at, going, eta: null, coming: false });
  const surf = { top: w("near", 0), mid: null, bot: null };
  const [ours, theirs] = [US, THEM].map((l) => C.analyze(l, champs));
  const ids = (g) => K.advise(g, ours, theirs, 0.5, { surf }).tips.map((t) => t.id);
  const { g } = lane({ role: "jungle" });
  assert.ok(ids(g).includes("gank-top"));
  assert.ok(!ids({ ...g, time: 15 * 60 }).includes("gank-top"));
  assert.ok(!K.advise(g, ours, theirs, 0.5, {}).tips.some((t) => /^gank/.test(t.id)));
  assert.ok(!ids(lane().g).some((id) => /^gank/.test(id)));
});
