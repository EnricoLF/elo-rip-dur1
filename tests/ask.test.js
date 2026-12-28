const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const A = require("../js/ask.js");
const { CHAMPIONS } = require("../js/champions.js");
const C = require("../js/comp.js");
const Demo = require("../js/demo.js");
const K = require("../js/coach.js");
const SETUP = require("../js/setup.js");
const SHOP = require("../js/shop.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id, name: id }));
const US = team("Malphite", "Diana", "Yasuo", "MissFortune", "Leona");
const THEM = team("Darius", "LeeSin", "Ahri", "Caitlyn", "Soraka");
const frames = Demo.script({ us: US, them: THEM, champs, keyOf: (id) => id, bans: [] }).filter((f) => f.state.game).map((f) => f.state.game);
function ctx(i = 2, more = {}) {
  const g = K.read(structuredClone(frames.at(i)), champs);
  return { g, tips: [{ id: "dragon", title: "Drago tra 60 secondi", options: ["Spingete mid."] }], trip: SHOP.trip({ ...g.me, minute: g.time / 60, foes: [] }), lead: { text: "Siete avanti" }, chance: 0.6, gold: 1200,
    jungler: { name: "Lee Sin", text: "top, 12 secondi fa", seen: true }, setup: SETUP.plan({ id: g.me.id, role: g.me.role }), champs, brief: null, ...more };
}

test("un tocco dice la prima mossa, e a terra prima l'acquisto", () => {
  const c = ctx();
  assert.equal(A.call(c), "Drago tra 60 secondi. Spingete mid.");
  c.g.me.dead = true;
  c.tips.push({ id: "buy-1", title: "Puoi finire Gambali", options: [] });
  assert.match(A.call(c), /^Puoi finire Gambali\. Poi: /);
  assert.match(A.call({ g: c.g, tips: [] }), /aspetto/);
});

test("le domande comuni trovano una risposta senza internet", () => {
  const c = ctx();
  const says = (q, re) => assert.match(A.answer(c, q), re, q);
  says("Dov'è il jungler?", /^Lee Sin: top, 12 secondi fa\.$/);
  says("quando nasce il drago", /[Dd]rago/);
  says("Cosa compro?", /oro|Punta|finire|costa/);
  says("che abilità massimizzo", /^Massimizza [QWE], poi [QWE], poi [QWE]\./);
  says("come gioco contro Darius?", /^Darius è a livello \d+/);
  says("chi devo colpire", /bersaglio|forte/);
  says("stiamo vincendo?", /60 per cento/);
  says("cosa faccio adesso", /^Drago tra 60 secondi\./);
  // Quello che non sa non lo inventa.
  assert.equal(A.answer(c, "che tempo fa a Milano"), "");
  assert.equal(A.answer(c, ""), "");
  // Nessuna risposta con buchi o parole da programma.
  for (const q of ["jungler", "drago", "barone", "compro", "contro Ahri", "minion", "torno in base", "chi è pericoloso", "abilità", "mossa"]) assert.doesNotMatch(A.answer(c, q), /undefined|null|NaN|con ha|, ,|\.\./, q);
});

test("dell'ondata si dice quello che si vede, o come accenderla", () => {
  const surf = { top: null, mid: { at: "half", going: -1, eta: null, coming: false }, bot: { at: "theirs", going: 0, eta: null, coming: false } };
  const c = ctx(2, { surf });
  c.g.me.role = "mid";
  assert.equal(A.answer(c, "dov'è l'ondata?").trim(), "L'ondata viene verso di te.");
  // Se il consiglio sul recall parla gia' dell'ondata, si dice anche cosa farne.
  c.tips.push({ id: "back-clear-1", title: "Recall", options: ["L'ondata viene verso di te: puliscila."] });
  assert.match(A.answer(c, "freezo la wave?"), /puliscila\.$/);
  c.g.me.role = "jungle";
  assert.match(A.answer(c, "ondate"), /^Ondate: mid verso di voi, bot sotto la loro torre\./);
  assert.equal(A.state(c).ondate, "mid verso di voi, bot sotto la loro torre");
  assert.match(A.answer(ctx(), "come sta la wave"), /accendi Guarda la minimappa/);
  assert.equal(A.state(ctx()).ondate, undefined);
  // "quanti minion ho" resta la domanda di prima.
  assert.doesNotMatch(A.answer(c, "quanti minion ho"), /[Oo]ndat/);
});

test("a chi non ha fatto niente non si contano zero uccisioni", () => {
  const c = ctx();
  const foe = c.g.them.players.find((p) => p.name === "Darius");
  Object.assign(foe, { k: 0, d: 0, level: 6 });
  c.g.me.level = 6;
  assert.match(A.answer(c, "contro Darius"), /^Darius è a livello 6\. /);
  Object.assign(foe, { k: 2, d: 1 });
  assert.match(A.answer(c, "contro Darius"), /^Darius è a livello 6, con 2 uccisioni e una morte\. /);
});

test("un tempo o una posizione si dicono subito, il resto lo decide Claude", () => {
  for (const q of ["quando nasce il drago", "dov'è il jungler", "quanti minion ho"]) assert.ok(A.sharp(q), q);
  for (const q of ["conviene fare il drago?", "come gioco contro Zed", "cosa compro"]) assert.ok(!A.sharp(q), q);
});

test("a Claude vanno campioni e numeri, mai i nomi dei giocatori", () => {
  const c = ctx();
  const text = JSON.stringify(A.state(c));
  assert.ok(text.length < 4000);
  assert.match(text, /"campione":"Yasuo"/);
  for (const p of frames.at(2).allPlayers) assert.ok(!text.includes(p.riotIdGameName), p.riotIdGameName);
});

test("la pagina carica ogni modulo che gli altri usano", () => {
  const root = path.join(__dirname, "..");
  const list = [...fs.readFileSync(path.join(root, "index.html"), "utf8").matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(list).size, list.length);
  const text = list.map((f) => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
  const used = new Set([...text.matchAll(/(?:root|window)\.(Elo\w+)/g)].map((m) => m[1]));
  const made = new Set([...text.matchAll(/(?:root|window|self)\.(Elo\w+) = |^(?:window\.)?(Elo\w+) = /gm)].map((m) => m[1] || m[2]));
  assert.deepEqual([...used].filter((n) => !made.has(n)), []);
});
