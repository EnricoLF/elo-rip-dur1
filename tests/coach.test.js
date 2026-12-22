const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const C = require("../js/comp.js");
const K = require("../js/coach.js");
const Demo = require("../js/demo.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id, name: id }));
const US = team("Malphite", "Diana", "Yasuo", "MissFortune", "Leona");
const THEM = team("Darius", "LeeSin", "Ahri", "Caitlyn", "Soraka");
const frames = () => Demo.script({ us: US, them: THEM, champs, keyOf: (id) => id, bans: [] }).filter((f) => f.state.game).map((f) => f.state.game);
const A = C.analyze(US, champs);
const B = C.analyze(THEM, champs);
const advise = (raw) => { const g = K.read(raw, champs); return { g, ...K.advise(g, A, B) }; };

test("legge tabellone, obiettivi e risultato", () => {
  const g = K.read(frames().at(-1), champs);
  assert.deepEqual([g.us.kills, g.them.kills], [45, 26]);
  assert.deepEqual([g.us.towers, g.them.towers], [6, 3]);
  assert.deepEqual([g.us.dragons, g.them.dragons], [4, 2]);
  assert.equal(g.them.inhibs, 1);
  assert.equal(g.us.inhibs, 0);
  assert.equal(g.result, "W");
  assert.equal(g.me.id, "Yasuo");
  assert.deepEqual(g.us.players.map((p) => p.id), US.map((s) => s.id));
});

test("funziona anche dal lato rosso, e con i vecchi nomi delle torri", () => {
  const raw = structuredClone(frames().at(-1));
  for (const p of raw.allPlayers) p.team = p.team === "ORDER" ? "CHAOS" : "ORDER";
  for (const e of raw.events.Events) if (e.TurretKilled) e.TurretKilled = e.TurretKilled.includes("Chaos") ? "Turret_T1_L_03_A" : "Turret_T2_L_03_A";
  const g = K.read(raw, champs);
  assert.deepEqual([g.us.towers, g.them.towers], [6, 3]);
  assert.equal(g.us.kills, 45);
});

test("riconosce i campioni in qualunque lingua", () => {
  const id = (rawChampionName, championName) => K.championId({ rawChampionName, championName }, champs);
  assert.equal(id("game_character_displayname_MonkeyKing", "Wukong"), "MonkeyKing");
  assert.equal(id("game_character_displayname_FiddleSticks", "Fiddlesticks"), "Fiddlesticks");
  assert.equal(id("", "Nunu e Willump"), "Nunu");
  assert.equal(id("", "Kai'Sa"), "Kaisa");
  assert.equal(id("", "Mai visto"), null);
});

test("i consigli seguono l'andamento, e lasciano sempre una scelta", () => {
  const all = frames().map(advise);
  assert.deepEqual(all.map((x) => Math.sign(x.state.step)), [0, -1, -1, 0, 1, 1, 1]);
  assert.match(all[3].tips[0].title, /in tre a terra/);
  assert.ok(all[3].tips[0].options.some((o) => /Barone/.test(o)));
  assert.match(all[4].tips[0].title, /Avete il Barone/);
  for (const x of all) {
    assert.ok(x.tips.length >= 2 && x.tips.length <= 4);
    for (const t of x.tips) {
      assert.ok(t.options.length >= 2, t.id);
      assert.doesNotMatch(JSON.stringify(t), /undefined|null|NaN/);
    }
  }
});

test("le cure nemiche si segnalano solo finche' nessuno compra Ferita grave", () => {
  const raw = frames()[2];
  const seen = (r) => K.advise(K.read(r, champs), A, B).tips.concat().some((t) => t.id === "wounds");
  raw.allPlayers.filter((p) => p.team === "CHAOS").forEach((p) => { p.scores.kills = 0; });
  raw.activePlayer.currentGold = 0;
  raw.events.Events = [];
  raw.gameData.gameTime = 800;
  assert.ok(seen(raw));
  raw.allPlayers.find((p) => p.team === "ORDER").items = [{ itemID: 3916 }];
  assert.ok(!seen(raw));
});

test("fuori dalla mappa classica niente tempi di drago e Barone", () => {
  const raw = frames()[3];
  raw.gameData.gameMode = "SWIFTPLAY";
  const { g, tips } = advise(raw);
  assert.equal(g.next, null);
  assert.ok(!tips.some((t) => /^(dragon|soul|elder|baron-soon)/.test(t.id)));
});

test("dati assenti o a meta' non rompono niente", () => {
  assert.equal(K.read(null, champs), null);
  assert.equal(K.read({}, champs), null);
  const raw = frames()[0];
  raw.activePlayer = {};
  raw.events = undefined;
  raw.allPlayers.forEach((p) => { delete p.position; delete p.items; });
  const { g, tips } = advise(raw);
  assert.equal(g.me, null);
  assert.ok(tips.length);
  assert.deepEqual(g.them.players.map((p) => p.role), C.ROLES);
});
