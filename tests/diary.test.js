const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const C = require("../js/comp.js");
const Demo = require("../js/demo.js");
const K = require("../js/coach.js");
const D = require("../js/diary.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id, name: id }));
const US = team("Malphite", "Diana", "Yasuo", "MissFortune", "Leona");
const THEM = team("Darius", "LeeSin", "Ahri", "Caitlyn", "Soraka");
const frame = Demo.script({ us: US, them: THEM, champs, keyOf: (id) => id, bans: [] }).filter((f) => f.state.game)[0].state.game;
const drake = (EventTime, KillerName = "them-jungle") => ({ EventName: "DragonKill", DragonType: "Fire", KillerName, EventTime });

/*
 * Una partita letta ogni due secondi. at(t) dice come sta chi gioca in quel
 * momento: { gold, items, cs, dead, back }. skip: letture saltate.
 */
function play({ to, from = 0, at, events = [], tips = () => [], skip = () => false, d = null, end = "Win" }) {
  for (let t = from; t <= to; t += 2) {
    if (skip(t)) continue;
    const raw = structuredClone(frame);
    const over = t + 2 > to && end;
    raw.gameData.gameTime = t;
    raw.events.Events = [...events.filter((e) => e.EventTime <= t), ...(over ? [{ EventName: "GameEnd", Result: end, EventTime: t }] : [])];
    const me = { gold: 100, items: [1055], cs: Math.floor(t / 9), dead: false, back: 0, ...at(t) };
    const row = raw.allPlayers.find((p) => p.riotIdGameName === "us-mid");
    Object.assign(row, { items: me.items.map((itemID) => ({ itemID })), isDead: me.dead, respawnTimer: me.back });
    row.scores.creepScore = me.cs;
    raw.activePlayer.currentGold = me.gold;
    d = D.feed(d, K.read(raw, champs), tips(t));
  }
  return d;
}
const line = (d, name) => D.report(d, "Yasuo").lines.find(([n]) => n === name)?.[1];

test("i ritorni in base: quando, con quanto oro, e non quelli dopo una morte", () => {
  const d = play({ to: 900, at: (t) => t < 300 ? { gold: 100 + t * 3 }
    // Al 5' spende in due colpi, a pochi secondi: e' una visita sola.
    : t < 306 ? { gold: 400, items: [1055, 1001, 1042] } : t < 500 ? { gold: 60, items: [1055, 1001, 1042, 1036] }
    // Muore all'8:20, compra da terra.
    : t < 510 ? { gold: 900, items: [1055, 1001, 1042, 1036], dead: true, back: 510 - t } : { gold: 100, items: [1055, 3006, 1036], dead: t < 516, back: 6 } });
  assert.deepEqual(d.visits.map((v) => [v.at, v.gold, v.dead]), [[300, 994, false], [510, 900, true]]);
  assert.equal(d.visits[0].spent, 934);
  assert.equal(line(d, "Ritorni in base"), "1, senza contare le morti. In media con 994 di oro: 5:00 con 994.");
  assert.equal(d.deaths.length, 1);
  // Gli acquisti dell'inizio non sono un ritorno, e una pozione bevuta nemmeno.
  assert.deepEqual(play({ to: 400, at: (t) => t < 20 ? { gold: 500, items: [] } : t < 200 ? { gold: 0, items: [1055, 2003] } : { gold: 0, items: [1055] } }).visits, []);
});

test("oro fermo, minion al 10' e morti costate un obiettivo", () => {
  const dead = (t, a, b) => (t >= a && t < b ? { dead: true, back: b - t } : {});
  const d = play({ to: 1500, events: [drake(700), drake(1010), drake(1300, "us-jungle")],
    at: (t) => ({ gold: t >= 400 && t < 520 ? 1700 : t > 1300 ? 2500 : 300, cs: Math.floor(t / 14), ...dead(t, 690, 712), ...dead(t, 1000, 1030), ...dead(t, 1290, 1320) }) });
  // Dal 6:40 all'8:40; quello dopo il 20' non conta.
  assert.equal(line(d, "Oro fermo"), "2:00 con più di 1.500 in tasca, nei primi 20 minuti.");
  assert.equal(d.cs10, 42);
  assert.match(line(d, "Minion al 10'"), /^42: \d+ meno del solito per Yasuo\.$/);
  // Il terzo drago l'abbiamo preso noi: quella morte non e' costata niente.
  assert.equal(line(d, "Morti"), "3. Dopo 2 loro hanno preso qualcosa: drago (morte a 11:30), drago (morte a 16:40).");
  assert.match(D.report(d, "Yasuo").focus, /^Parti dalle morti/);
  assert.equal(line(d, "Non visto"), undefined);
});

test("se l'app perde un pezzo di partita lo dice, e una partita nuova riparte da zero", () => {
  const d = play({ to: 1200, from: 300, skip: (t) => t > 500 && t < 700, at: () => ({ gold: 1600 }) });
  assert.equal(d.cs10, null);
  assert.match(line(d, "Non visto"), /^L'app ha perso 8:2\d di questa partita/);
  // Nel buco non si inventa oro fermo.
  assert.ok(Math.abs(d.rich - 700) < 8, String(d.rich));
  const next = play({ d, to: 100, at: () => ({}), end: "" });
  assert.notEqual(next, d);
  assert.deepEqual([next.visits, next.deaths, next.tips, next.rich, next.result], [[], [], [], 0, ""]);
});

test("i consigli da votare sono quelli rimasti sullo schermo, una volta sola", () => {
  const tip = (id, brief) => ({ id, title: "lungo", brief });
  const d = play({ to: 900, at: () => ({}), tips: (t) => [
    ...(t >= 100 && t < 160 ? [tip("dragon", "Drago tra 60 s")] : t >= 400 && t < 460 ? [tip("dragon", "Drago tra 60 s")] : t >= 200 && t < 204 ? [tip("jg-1", "un lampo")] : []),
    tip("plan-early-0", "Corsia"), tip("gap-Yasuo", "secondo o terzo"), tip("farm-Yasuo", "sempre oltre il secondo")] });
  const { tips } = D.report(d, "Yasuo");
  assert.deepEqual(tips.map((t) => [t.t, t.text]), [[0, "secondo o terzo"], [100, "Drago tra 60 s"], [400, "Drago tra 60 s"]]);
  assert.ok(!tips.some((t) => /lampo|Corsia|sempre/.test(t.text)));
  const kept = D.keep(d, { 1: "si", 2: "no" }, "2026-12-22");
  assert.deepEqual(kept.tips.map((t) => [t.kind, t.vote]), [["gap", ""], ["dragon", "si"], ["dragon", "no"]]);
  assert.equal(kept.result, "W");
  // Nessun nome di giocatore in quello che resta salvato, nemmeno a meta' partita.
  assert.doesNotMatch(JSON.stringify([kept, d]), /us-|them-|EUW/);
});
