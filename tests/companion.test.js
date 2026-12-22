const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fakeClient = require("./fake-client.js");
const load = () => import("../companion/server.mjs");

const SESSION = {
  localPlayerCellId: 1, timer: { phase: "BAN_PICK" },
  myTeam: [
    { cellId: 0, championId: 54, championPickIntent: 0, assignedPosition: "top", gameName: "uno", puuid: "privato", summonerId: 9 },
    { cellId: 1, championId: 0, championPickIntent: 131, assignedPosition: "jungle", gameName: "due" },
  ],
  theirTeam: [{ cellId: 5, championId: 122, championPickIntent: 0, assignedPosition: "", gameName: "nemico" }],
  actions: [[{ type: "ban", completed: true, isAllyAction: true, actorCellId: 0, championId: 99 }, { type: "ban", completed: true, isAllyAction: false, actorCellId: 5, championId: 81 }],
    [{ type: "pick", completed: true, isAllyAction: true, actorCellId: 0, championId: 54 }]],
  bans: { myTeamBans: [], theirTeamBans: [] },
};
const until = async (check, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return; await new Promise((r) => setTimeout(r, 40)); } assert.fail("tempo scaduto"); };
const get = (url, headers = {}) => new Promise((ok, no) => http.get(url, { headers }, (res) => { let b = ""; res.on("data", (d) => { b += d; }).on("end", () => ok({ status: res.statusCode, body: b, headers: res.headers })); }).on("error", no));

test("il lockfile si legge, e uno rovinato si ignora", async () => {
  const { parseLockfile, lockfilePaths } = await load();
  assert.deepEqual(parseLockfile("LeagueClient:18352:54321:AbC-_1:https"), { port: 54321, password: "AbC-_1", protocol: "https" });
  assert.equal(parseLockfile(""), null);
  assert.equal(parseLockfile("LeagueClient:1"), null);
  const list = await lockfilePaths({ lol: "/giochi/lol", platform: "win32" });
  assert.match(list[0], /giochi.lol.lockfile$/);
  assert.ok(list.some((p) => /^C:.Riot Games.League of Legends.lockfile$/.test(p)));
});

test("della selezione passa solo il necessario", async () => {
  const { trimSession } = await load();
  const s = trimSession(SESSION);
  assert.deepEqual(s.us, [{ cell: 0, role: "top", champ: 54, locked: true, name: "uno" }, { cell: 1, role: "jungle", champ: 131, locked: false, name: "due" }]);
  assert.deepEqual(s.them, [{ cell: 5, role: "", champ: 122, locked: false, name: "" }]);
  assert.deepEqual(s.bans, { us: [99], them: [81] });
  assert.deepEqual(trimSession({ ...SESSION, bans: { myTeamBans: [1, 0], theirTeamBans: [{ championId: 2 }] } }).bans, { us: [1], them: [2] });
  assert.deepEqual(s.turn, []);
  const now = { type: "ban", completed: false, isInProgress: true, actorCellId: 1, championId: 0 };
  assert.deepEqual(trimSession({ ...SESSION, actions: [...SESSION.actions, [now, { ...now, type: "ten_bans_reveal" }]] }).turn, [{ cell: 1, type: "ban", champ: 0 }]);
  assert.doesNotMatch(JSON.stringify(s), /privato|nemico/);
  assert.deepEqual(trimSession({}).us, []);
});

test("segue il client dalla selezione alla fine, leggendo e basta", async () => {
  const { watch } = await load();
  const lol = await fakeClient();
  const seen = [];
  const stop = watch({ lockfiles: ["/non/esiste", lol.lockfile], gamePort: lol.gamePort, onChange: (t) => seen.push(JSON.parse(t)) });
  try {
    await until(() => seen.at(-1)?.client);
    Object.assign(lol.now, { phase: "ChampSelect", session: SESSION });
    await until(() => seen.at(-1)?.select?.us.length === 2);
    Object.assign(lol.now, { phase: "InProgress", session: null, game: { activePlayer: { currentGold: 5, championStats: { currentHealth: 333.3, maxHealth: 900, armor: 40 } }, allPlayers: [{ championName: "Garen", runes: {}, items: [{ itemID: 1, price: 3 }] }], events: { Events: [] }, gameData: { gameTime: 3 } } });
    await until(() => seen.at(-1)?.game);
    const { game } = seen.at(-1);
    assert.deepEqual(game.allPlayers[0].items, [{ itemID: 1 }]);
    // Della scheda di chi gioca passa solo la vita, in percentuale.
    assert.equal(game.activePlayer.championStats, undefined);
    assert.equal(game.activePlayer.hp, 37);
    assert.equal(game.allPlayers[0].runes, undefined);
    assert.deepEqual([...new Set(lol.asked)].sort(), ["GET /liveclientdata/allgamedata", "GET /lol-champ-select/v1/session", "GET /lol-gameflow/v1/gameflow-phase"]);
  } finally { stop(); lol.close(); }
});

test("un lockfile rimasto indietro non riempie la finestra di messaggi", async () => {
  const { watch } = await load();
  const lol = await fakeClient();
  const log = [];
  const stop = watch({ lockfiles: [lol.lockfile], gamePort: 1, onChange() {}, log: (t) => log.push(t) });
  try {
    await until(() => log.length === 1);
    lol.stop();
    await until(() => log.length === 2);
    await new Promise((r) => setTimeout(r, 4500));
    assert.deepEqual(log, ["Client di League of Legends collegato.", "Client chiuso: aspetto che riparta."]);
  } finally { stop(); lol.close(); }
});

test("la pagina risponde solo a questo PC e solo con i file dell'app", async () => {
  const { serve } = await load();
  const page = await serve({ port: 4390 });
  try {
    const { port } = new URL(page.url);
    assert.match((await get(page.url)).body, /Elo Rip Dur1/);
    assert.equal((await get(page.url + "js/app.js")).status, 200);
    assert.equal((await get(page.url + "live/hello")).body, '{"app":"elo-rip-dur1"}');
    for (const p of ["package.json", "companion/server.mjs", "js/../package.json", "js/%2e%2e/package.json", "js/..%2f..%2fetc/passwd", ".git/config", "%"]) {
      assert.ok([400, 404].includes((await get(page.url + p)).status), p);
    }
    assert.equal((await get(page.url, { host: `sito-cattivo.it:${port}` })).status, 403);
    assert.equal((await get(page.url + "live/hello", { origin: "https://sito-cattivo.it" })).headers["access-control-allow-origin"], undefined);
    // Porta gia' occupata: si passa alla successiva.
    const second = await serve({ port: +port });
    assert.notEqual(second.url, page.url);
    second.close();
  } finally { page.close(); }
});
