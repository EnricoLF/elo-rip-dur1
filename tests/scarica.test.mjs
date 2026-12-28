import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { crawl, door, had, slim } from "../tools/stats/scarica.mjs";
import { places } from "../tools/stats/train.mjs";

const reply = (status, body, headers = {}) => ({ ok: status === 200, status, headers: { get: (k) => headers[k] ?? null }, json: async () => body });

test("si resta dentro i limiti di Riot, anche se cambiano", async () => {
  let clock = 0;
  const at = [];
  const ask = door({ base: "", now: () => clock, sleep: async (ms) => { clock += ms; }, get: async () => { at.push(clock); return reply(200, {}, { "x-app-rate-limit": "5:1,12:10" }); } });
  for (let i = 0; i < 40; i++) await ask("/x");
  const most = (s) => Math.max(...at.map((t) => at.filter((u) => u >= t && u < t + s * 1000).length));
  assert.ok(most(1) <= 5 && most(10) <= 12, `${most(1)} ${most(10)}`);
});

test("se Riot dice di aspettare si aspetta, se la chiave non va ci si ferma", async () => {
  let clock = 0;
  const said = [reply(429, {}, { "retry-after": "7" }), reply(503, {}), reply(200, { fine: 1 })];
  const make = (get) => door({ base: "", now: () => clock, sleep: async (ms) => { clock += ms; }, get, log() {} });
  assert.deepEqual(await make(async () => said.shift())("/x"), { fine: 1 });
  assert.ok(clock >= 7000);
  await assert.rejects(make(async () => reply(403, {}))("/x"), /non accetta la chiave/);
  assert.equal(await make(async () => reply(404, {}))("/x"), null);
});

// Un finto Riot: ogni giocatore ha le sue partite, dalla piu' recente.
function riot(games) {
  const asked = [];
  const info = (id) => ({ metadata: { matchId: id }, info: { gameVersion: games[id].v, gameDuration: games[id].long ?? 1800, participants: Array.from({ length: 10 }, (_, i) => ({ puuid: `segreto${i}`, riotIdGameName: "Nome", championId: 1 })) } });
  return { asked, async local(path) { return /challenger/.test(path) ? { entries: [{ puuid: "a" }, { puuid: "b" }] } : /page=/.test(path) ? [] : { entries: [] }; },
    async wide(path) {
      asked.push(path);
      if (/by-puuid/.test(path)) return Object.keys(games).filter((id) => games[id].who.includes(/by-puuid\/(\w+)/.exec(path)[1]));
      const id = /matches\/(\w+)/.exec(path)[1];
      return /timeline/.test(path) ? { info: { frames: [{ timestamp: 0, events: [], participantFrames: {} }] } } : info(id);
    } };
}
test("si tengono solo le partite della patch chiesta, una volta sola", async () => {
  const games = { EUW1_90: { v: "16.24.1.1", who: "ab" }, EUW1_80: { v: "16.24.1.1", who: "a", long: 200 }, EUW1_70: { v: "16.24.1.1", who: "b" }, EUW1_60: { v: "16.23.9.9", who: "ab" }, EUW1_50: { v: "16.23.9.9", who: "ab" } };
  const { asked, ...doors } = riot(games);
  const rows = [];
  const n = await crawl({ ...doors, patch: "16.24", most: 10, save: (r) => rows.push(...r), log() {} });
  assert.deepEqual(rows.map((r) => r.match.metadata.matchId).sort(), ["EUW1_70", "EUW1_90"]);
  assert.equal(n, 2);
  assert.ok(rows.every((r) => r.timeline.info.frames.length && r.stratum === "high"));
  // Sotto la prima partita vecchia non si chiede piu' niente.
  assert.ok(!asked.some((p) => /EUW1_50/.test(p)));
});

test("ci si puo' fermare e riprendere, anche con un pezzo rotto in fondo", async () => {
  const dir = mkdtempSync(join(tmpdir(), "partite-"));
  const file = join(dir, "nuove.jsonl.gz");
  const row = (id) => gzipSync(JSON.stringify({ match: { metadata: { matchId: id } } }) + "\n");
  assert.equal((await had(file)).size, 0);
  appendFileSync(file, row("EUW1_1"));
  appendFileSync(file, row("EUW1_2"));
  assert.deepEqual([...(await had(file))], ["EUW1_1", "EUW1_2"]);
  appendFileSync(file, row("EUW1_3").subarray(0, 12));
  assert.deepEqual([...(await had(file))], ["EUW1_1", "EUW1_2"]);
  // Dopo la riparazione si puo' aggiungere ancora, e tutto si legge.
  appendFileSync(file, row("EUW1_4"));
  assert.deepEqual(gunzipSync(readFileSync(file)).toString().match(/EUW1_\d/g), ["EUW1_1", "EUW1_2", "EUW1_4"]);
  rmSync(dir, { recursive: true });
});

test("di una partita resta solo quello che serve, senza nomi", () => {
  const row = slim({ stratum: "high", match: { metadata: { matchId: "EUW1_1", participants: ["segreto"] }, info: { gameVersion: "16.24.1", gameId: 5, participants: [{ puuid: "segreto", riotIdGameName: "Nome", summonerName: "Nome", championId: 7, challenges: {} }] } },
    timeline: { metadata: { participants: ["segreto"] }, info: { participants: [{ puuid: "segreto" }], frames: [{ timestamp: 1, events: [{ type: "WARD_PLACED" }, { type: "CHAMPION_KILL", killerId: 1, victimDamageReceived: [{ name: "Nome" }] }], participantFrames: { 1: { totalGold: 500, championStats: { health: 9, armor: 3 } } } }] } } });
  assert.doesNotMatch(JSON.stringify(row), /segreto|Nome|challenges|WARD/);
  assert.equal(row.match.info.participants[0].championId, 7);
  assert.deepEqual(row.timeline.info.frames[0].events, [{ type: "CHAMPION_KILL", killerId: 1 }]);
  assert.deepEqual(row.timeline.info.frames[0].participantFrames[1], { totalGold: 500, championStats: { health: 9 } });
});

test("da piu' server insieme il conto e' uno solo", async () => {
  const make = (a, n) => riot(Object.fromEntries(Array.from({ length: n }, (_, i) => [`${a}_${100 - i}`, { v: "16.24.1.1", who: "ab" }])));
  const rows = [];
  const seen = new Set();
  const tally = { got: 0, start: 0, t0: 0 };
  await Promise.all([make("EUW1", 30), make("KR", 30)].map((doors) => crawl({ ...doors, patch: "16.24", most: 20, seen, tally, group: 3, save: (r) => rows.push(...r), log() {} })));
  assert.ok(rows.length >= 20 && rows.length <= 21, String(rows.length));
  assert.equal(new Set(rows.map((r) => r.match.metadata.matchId)).size, rows.length);
  assert.ok(["EUW1", "KR"].every((a) => rows.some((r) => r.match.metadata.matchId.startsWith(a))));
});

test("l'app dice da quali server vengono le partite", () => {
  const of = (...n) => places(n.flatMap(([s, k]) => Array.from({ length: k }, (_, i) => ({ id: `${s}_${i}` }))));
  assert.equal(of(["NA1", 200], ["KR", 20], ["EUW1", 30]), "in Nord America, Europa occidentale e Corea, livello alto");
  assert.equal(of(["NA1", 200], ["KR", 1]), "in Nord America, livello alto");
  assert.equal(of(["BOH", 5]), "");
});
