const test = require("node:test");
const assert = require("node:assert/strict");
const fakeClient = require("./fake-client.js");
const S = require("../js/scout.js");

const row = (more = {}) => ({ champ: 103, win: true, k: 5, d: 4, a: 6, cs: 180, min: 28, role: "mid", vision: 20, objectives: 8000, damage: 20000, at: 1, queue: 420, ...more });
const many = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => row(f(i)));
const solo = (tier, division, lp) => ({ solo: { tier, division, lp, wins: 30, losses: 20 }, flex: null });

test("di un giocatore si dice quello che serve, al massimo tre cose", () => {
  const main = S.read({ rank: solo("GOLD", "II", 40), games: many(18, (i) => ({ win: i > 3, champ: i < 12 ? 103 : 1 })) }, 103, "mid");
  assert.equal(main.rank, "Oro II, 40 LP");
  assert.equal(main.record.wr, 60);
  assert.deepEqual(main.notes, ["Lo gioca spesso: 12 delle ultime 18", "4 perse di fila"]);
  const lost = S.read({ rank: { solo: null, flex: null }, games: many(18, (i) => ({ d: 9, win: i % 2 === 0 })) }, 238, "jungle");
  assert.equal(lost.rank, "Senza grado");
  assert.deepEqual(lost.notes, ["Non gioca questo campione da almeno 18 partite", "Fuori dal suo ruolo abituale", "Muore molto: 9 a partita"]);
  // Senza storico non si inventa: chi ha due partite non e' ne' bravo ne' scarso.
  assert.deepEqual(S.read({ rank: null, games: null }, 103, "mid").notes, []);
  assert.deepEqual(S.read({ rank: null, games: many(2) }, 1, "mid").notes, []);
});

test("in gioco si vedono tre righe, una per nemico, dalla piu' utile", () => {
  const card = (kinds) => ({ kinds, notes: kinds });
  assert.deepEqual(S.headline([
    { name: "Vi", card: card(["muore", "giu"]) }, { name: "Zed", card: card(["mano", "su"]) }, { name: "Leona", card: card([]) },
    { name: "Darius", card: card(["ruolo"]) }, { name: "Jinx", card: card(["solido"]) },
  ]).map((x) => `${x.name} ${x.text}`), ["Zed mano", "Darius ruolo", "Vi giu"]);
});

test("lo stile e' relativo al ruolo, e con poche partite non si disegna", () => {
  assert.equal(S.radar(many(4)), null);
  const calm = S.radar(many(10, () => ({ d: 1 })));
  const wild = S.radar(many(10, () => ({ d: 12 })));
  assert.deepEqual(calm.map((x) => x.name), S.AXIS);
  assert.ok(calm.at(-1).value > 50 && wild.at(-1).value < 50, "chi muore poco sta sopra la media");
  assert.ok(wild.every((x) => x.value >= 4 && x.value <= 96));
});

test("i punti lega fanno una linea sola da Ferro a Challenger", () => {
  const p = (t, d, lp) => S.points({ tier: t, division: d, lp });
  assert.equal(p("GOLD", "I", 100), p("PLATINUM", "IV", 0));
  assert.ok(p("MASTER", "I", 0) >= p("DIAMOND", "I", 99));
  assert.equal(S.points(null), null);
});

/* ---------- il client ---------- */

const raw = (champ, more = {}) => ({ mapId: 11, queueId: 420, gameDuration: 1800, gameCreation: 5, participantIdentities: [{ participantId: 1, player: { puuid: "x" } }],
  participants: [{ participantId: 1, championId: champ, spell1Id: 4, spell2Id: 14, timeline: { lane: "MIDDLE", role: "SOLO" }, stats: { win: true, kills: 3, deaths: 1, assists: 2, totalMinionsKilled: 150, neutralMinionsKilled: 10 } }], ...more });

test("dal client arrivano i dieci in campo, senza nomi ne' identificativi", async () => {
  const { desk } = await import("../companion/client.mjs");
  const { signIn } = await import("../companion/server.mjs");
  const fake = await fakeClient();
  try {
    const ask = desk(() => signIn([fake.lockfile]));
    fake.now.phase = "InProgress";
    fake.now.flow = { gameData: { gameId: 1, teamOne: [{ puuid: "nemico", championId: 238 }], teamTwo: [{ puuid: "io", championId: 103 }, { puuid: "00000000-0000", championId: 1 }] } };
    fake.now.ranks.nemico = { queueMap: { RANKED_SOLO_5x5: { tier: "GOLD", division: "I", leaguePoints: 3, wins: 1, losses: 1 } } };
    fake.now.matches.nemico = [raw(238), raw(238, { mapId: 12 }), raw(238, { gameDuration: 100 })];
    // Uno per volta, per non riempire di domande i server di Riot.
    assert.equal((await ask({ do: "roster" })).players.length, 1);
    const all = await ask({ do: "roster" });
    assert.ok(all.done);
    assert.deepEqual(all.players.map((p) => [p.side, p.champ]), [["us", 103], ["them", 238]]);
    assert.equal(all.players[1].games.length, 1, "ARAM e partite annullate non contano");
    assert.doesNotMatch(JSON.stringify(all), /nemico|puuid|"io"/);
    const before = fake.asked.filter((a) => a.includes("ranked-stats")).length;
    await ask({ do: "roster" });
    assert.equal(fake.asked.filter((a) => a.includes("ranked-stats")).length, before, "una volta sola per partita");
  } finally { fake.close(); }
});

test("nella selezione si guardano solo i vostri, e chi si e' nascosto resta nascosto", async () => {
  const { desk } = await import("../companion/client.mjs");
  const { signIn } = await import("../companion/server.mjs");
  const fake = await fakeClient();
  try {
    const ask = desk(() => signIn([fake.lockfile]));
    fake.now.phase = "ChampSelect";
    fake.now.session = { myTeam: [{ puuid: "io", cellId: 0, championId: 103, nameVisibilityType: "VISIBLE" }, { puuid: "segreto", cellId: 1, championId: 1, nameVisibilityType: "HIDDEN" }], theirTeam: [{ puuid: "altro", championId: 238 }] };
    const r = await ask({ do: "roster" });
    assert.deepEqual([r.all, r.done], [1, true]);
    assert.ok(!fake.asked.some((a) => /segreto|altro/.test(a)));
  } finally { fake.close(); }
});

test("l'import cambia solo le pagine e i set fatti dall'app", async () => {
  const { desk } = await import("../companion/client.mjs");
  const { signIn } = await import("../companion/server.mjs");
  const fake = await fakeClient();
  try {
    const ask = desk(() => signIn([fake.lockfile]));
    const page = { do: "runes", title: "Ahri mid", primary: 8100, sub: 8200, perks: [8112, 8139, 8140, 8106, 8226, 8210, 5005, 5008, 5001] };
    fake.now.pages = [{ id: 1, name: "La mia", isDeletable: true }, { id: 2, name: "Elo Rip: vecchia", isDeletable: true }];
    assert.deepEqual(await ask(page), { ok: true });
    assert.deepEqual(fake.now.pages.map((p) => p.name), ["La mia", "Elo Rip: Ahri mid"]);
    fake.now.full = true;
    assert.deepEqual(await ask(page), { ok: false, why: "piene" });

    const set = { do: "items", title: "Ahri mid", champ: 103, blocks: [{ type: "Avvio", items: [1056, 2003] }] };
    fake.now.sets = { accountId: 9, itemSets: [{ title: "Il mio", associatedChampions: [103] }, { title: "Elo Rip: Ahri", associatedChampions: [103] }] };
    assert.deepEqual(await ask(set), { ok: true });
    assert.deepEqual(fake.now.sets.itemSets.map((s) => s.title), ["Il mio", "Elo Rip: Ahri mid"]);
    // Se la lista di adesso non si legge non si scrive niente: si perderebbero gli altri.
    fake.now.sets = { accountId: 9 };
    assert.deepEqual(await ask(set), { ok: false, why: "rifiutata" });
    assert.deepEqual(fake.now.sets, { accountId: 9 });

    // Quello che arriva dalla pagina si controlla sempre.
    await assert.rejects(ask({ ...page, perks: [1, 2, 3] }));
    await assert.rejects(ask({ ...set, champ: "103" }));
    await assert.rejects(ask({ do: "constructor" }));
  } finally { fake.close(); }
});

test("un giocatore si cerca con il nome completo, e con il client chiuso lo si dice", async () => {
  const { desk } = await import("../companion/client.mjs");
  const { signIn } = await import("../companion/server.mjs");
  const fake = await fakeClient();
  try {
    const ask = desk(() => signIn([fake.lockfile]));
    fake.now.names["Tizio#EUW"] = "tizio";
    fake.now.matches.tizio = [raw(103)];
    assert.deepEqual(await ask({ do: "find", name: "Tizio" }), { ok: false, why: "nome" });
    assert.deepEqual(await ask({ do: "find", name: "Caio#EUW" }), { ok: false, why: "nessuno" });
    const r = await ask({ do: "find", name: " Tizio # EUW " });
    assert.deepEqual([r.ok, r.name, r.games.length, r.rank], [true, "Tizio#EUW", 1, null]);
    assert.deepEqual(await desk(async () => null)({ do: "me" }), { ok: false, why: "chiuso" });
  } finally { fake.close(); }
});
