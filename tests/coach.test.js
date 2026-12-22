const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const C = require("../js/comp.js");
const K = require("../js/coach.js");
const Demo = require("../js/demo.js");
const O = require("../js/odds.js");
const L = require("../js/board.js");
const SHOP = require("../js/shop.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id, name: id }));
const US = team("Malphite", "Diana", "Yasuo", "MissFortune", "Leona");
const THEM = team("Darius", "LeeSin", "Ahri", "Caitlyn", "Soraka");
const frames = () => Demo.script({ us: US, them: THEM, champs, keyOf: (id) => id, bans: [] }).filter((f) => f.state.game).map((f) => f.state.game);
const A = C.analyze(US, champs);
const B = C.analyze(THEM, champs);
const advise = (raw) => { const g = K.read(raw, champs); return { g, ...K.advise(g, A, B, O.now(L, g).p) }; };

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
  assert.deepEqual(all.map((x) => Math.sign(x.state.step)), [0, -1, -1, 1, 1, 1, 1]);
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

test("dopo piu' uccisioni vale il tempo di chi torna per primo", () => {
  // Nemici a terra per questi secondi, inibitore giu' e Barone vivo: cosa si propone?
  const down = (...back) => {
    const raw = frames()[5];
    raw.allPlayers.forEach((p) => { p.isDead = false; p.respawnTimer = 0; });
    raw.allPlayers.filter((p) => p.team === "CHAOS").forEach((p, i) => { p.isDead = !!back[i]; p.respawnTimer = back[i] || 0; });
    raw.events.Events = raw.events.Events.filter((e) => e.EventName !== "BaronKill");
    const { tips } = advise(raw);
    const t = tips.find((x) => /^down-/.test(x.id));
    return t && { title: t.title, nexus: t.options.some((o) => /^Nexus/.test(o)), baron: t.options.some((o) => /^Barone/.test(o)) };
  };
  // Il caso del rapporto: tre rientrano dopo dieci secondi, niente Nexus e niente Barone.
  assert.deepEqual(down(50, 45, 10, 9, 9), { title: "Sono tutti a terra, per circa 9 secondi", nexus: false, baron: false });
  assert.deepEqual(down(50, 45, 12), { title: "Sono in tre a terra, per circa 12 secondi", nexus: false, baron: false });
  assert.deepEqual(down(31, 50, 45, 40, 44), { title: "Sono tutti a terra, per circa 31 secondi", nexus: true, baron: true });
  assert.deepEqual(down(40, 25), { title: "Sono in due a terra, per circa 25 secondi", nexus: true, baron: true });
  assert.deepEqual(down(40, 19), { title: "Sono in due a terra, per circa 19 secondi", nexus: false, baron: false });
  // Chi sta gia' rientrando non si conta: restano gli altri due, con il loro tempo.
  assert.deepEqual(down(50, 45, 3), { title: "Sono in due a terra, per circa 45 secondi", nexus: true, baron: true });
  assert.equal(down(50), undefined);
});

test("le cure nemiche si segnalano solo finche' nessuno compra Ferita grave", () => {
  const raw = frames()[2];
  const seen = (r) => K.advise(K.read(r, champs), A, B, 0.5).tips.concat().some((t) => t.id === "wounds");
  raw.allPlayers.filter((p) => p.team === "CHAOS").forEach((p) => { p.scores.kills = 0; });
  raw.activePlayer.currentGold = 0;
  raw.events.Events = [];
  raw.gameData.gameTime = 800;
  assert.ok(seen(raw));
  raw.allPlayers.find((p) => p.team === "ORDER").items = [{ itemID: 3916 }];
  assert.ok(!seen(raw));
});

test("il jungler nemico si vede solo dove lo vedono tutti", () => {
  const g = K.read(frames()[1], champs);
  assert.equal(g.hunter.id, "LeeSin");
  assert.deepEqual([g.spot.zone, g.spot.t], [0, 596]);
  const h = K.hunt(g);
  assert.equal(h.place, "top");
  assert.ok(h.odds[0] > 0.6 && Math.abs(h.odds.reduce((a, b) => a + b) - 1) < 0.02);
  const tip = K.advise(g, A, B, 0.4, { stake: L.stake, jungle: h }).tips.find((t) => t.id === "jg-596");
  assert.match(tip.title, /Lee Sin visto in top/);
  // Chi preme "visto in bot" dopo ha ragione; un segno piu' vecchio no.
  assert.equal(K.hunt(g, { zone: 2, t: 606 }).place, "bot");
  assert.equal(K.hunt(g, { zone: 2, t: 500 }).place, "top");
  // Passati due minuti non si azzarda piu' niente.
  assert.equal(K.hunt({ ...g, time: 800 }).odds, null);
});

test("un'uccisione senza il jungler, o in piena rissa, non dice dov'e'", () => {
  const spot = (e) => {
    const raw = frames()[1];
    raw.events.Events = [{ EventName: "ChampionKill", Assisters: [], ...e }];
    return K.read(raw, champs).spot;
  };
  assert.equal(spot({ KillerName: "them-adc", VictimName: "us-adc", EventTime: 300 }), null);
  assert.equal(spot({ KillerName: "them-adc", VictimName: "us-adc", Assisters: ["them-jungle"], EventTime: 300 }).zone, 2);
  assert.equal(spot({ KillerName: "them-jungle", VictimName: "us-mid", EventTime: 300 }).zone, 1);
  assert.equal(spot({ KillerName: "them-jungle", VictimName: "us-jungle", EventTime: 300 }), null);
  assert.equal(spot({ KillerName: "us-mid", VictimName: "them-jungle", EventTime: 300 }), null);
  assert.equal(spot({ KillerName: "them-jungle", VictimName: "us-top", EventTime: 1500 }), null);
  assert.equal(spot({ EventName: "BaronKill", KillerName: "them-jungle", EventTime: 1500 }).zone, 0);
});

test("nessun consiglio promette punti per un obiettivo", () => {
  // Quel numero comprende lo scontro appena vinto: detto accanto al Barone spinge a rischiare.
  let seen = 0;
  for (const raw of frames()) for (const p of [0.08, 0.3, 0.5, 0.7]) for (const [dragons, them] of [[0, 0], [3, 0], [0, 3], [4, 0]]) for (const wait of [-10, 30]) {
    const g = K.read(raw, champs);
    if (g.result) continue;
    g.us.dragons = dragons;
    g.them.dragons = them;
    g.soul = dragons >= 4;
    Object.assign(g.next, { dragon: g.time + wait, baron: g.time + wait });
    const { tips } = K.advise(g, A, B, p, { stake: L.stake, jungle: K.hunt(g) });
    seen += tips.filter((t) => /Drago|Barone|Anima|Torre/.test(JSON.stringify(t))).length;
    assert.doesNotMatch(JSON.stringify(tips), /punti|\+\d/);
  }
  assert.ok(seen > 100);
});

test("il risultato si segna da solo solo quando e' sicuro", () => {
  const end = (time, had, marked) => K.settle({ time, had, marked });
  // had: la squadra aveva gia' un risultato quando la partita e' cominciata, null se non l'abbiamo vista.
  assert.deepEqual(end(1800, false, false), { ask: "", how: "set" });
  assert.deepEqual(end(1800, null, false), { ask: "", how: "set" });
  // La seconda partita con la stessa squadra e' una riga nuova.
  assert.deepEqual(end(1800, true, true), { ask: "", how: "add" });
  // Se qualcuno l'ha segnata a mano mentre si giocava, vale quella.
  assert.deepEqual(end(1800, false, true), { ask: "", how: "keep" });
  assert.deepEqual(end(200, false, true), { ask: "", how: "keep" });
  // Chiusa al 3:20: puo' essere una partita annullata, si chiede.
  assert.deepEqual(end(200, false, false), { ask: "short", how: "set" });
  assert.deepEqual(end(200, true, true), { ask: "short", how: "add" });
  assert.deepEqual([end(299, false, false).ask, end(300, false, false).ask], ["short", ""]);
  // Pagina aperta a partita finita, con un risultato gia' scritto: non si sa se e' lo stesso.
  assert.deepEqual(end(1800, null, true), { ask: "again", how: "add" });
});

test("fuori dalla mappa classica niente tempi di drago e Barone", () => {
  const raw = frames()[3];
  raw.gameData.gameMode = "SWIFTPLAY";
  const { g, tips } = advise(raw);
  assert.equal(g.next, null);
  assert.ok(!tips.some((t) => /^(dragon|soul|elder|baron-soon)/.test(t.id)));
});

test("la minimappa vale su tutta la Landa, non solo nella modalita' classica", () => {
  const raw = frames()[1];
  for (const [mode, map, rift, classic] of [["CLASSIC", 11, true, true], ["SWIFTPLAY", 11, true, false], ["PRACTICETOOL", 11, true, false], ["ARAM", 12, false, false]]) {
    Object.assign(raw.gameData, { gameMode: mode, mapNumber: map });
    const g = K.read(raw, champs);
    assert.deepEqual([g.rift, g.classic], [rift, classic], mode);
  }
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

test("ogni consiglio sta anche in una frase breve, per il riquadro in gioco", () => {
  const seen = new Set();
  const check = (g, p, extra) => {
    for (const t of K.advise(g, A, B, p, extra).tips) {
      seen.add(t.id.split("-")[0]);
      assert.ok(t.brief && t.brief.length <= 66, `${t.id}: ${t.brief}`);
      assert.doesNotMatch(t.brief, /undefined|null|NaN|Infinity|  /, t.id);
    }
  };
  const ev = (EventName, KillerName, EventTime, more) => ({ EventName, KillerName, EventTime, ...more });
  for (const f of frames().slice(0, 4)) for (const time of [130, 240, 400, 700, 1000, 1300, 1600, 2100]) for (const down of [[], [0, 1], [5, 6], [6]]) for (const p of [0.2, 0.5, 0.8]) for (const list of [[], [ev("BaronKill", "us-jungle", time - 60)], [ev("BaronKill", "them-jungle", time - 60)], [ev("ChampionKill", "them-jungle", time - 20, { VictimName: "us-top", Assisters: [] })]]) {
    const raw = structuredClone(f);
    raw.gameData.gameTime = time;
    raw.events.Events = list;
    raw.allPlayers.forEach((x, i) => Object.assign(x, { isDead: down.includes(i), respawnTimer: down.includes(i) ? 24.4 : 0 }));
    const g = K.read(raw, champs);
    if (time === 1000) g.them.inhibs = 1;
    if (time === 1300) g.us.inhibs = 1;
    const trip = g.me ? SHOP.trip({ ...g.me, minute: time / 60, foes: [] }) : null;
    check(g, p, { trip, jungle: K.hunt(g) });
  }
  assert.ok(seen.size >= 14, [...seen].join());
});
