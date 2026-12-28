/*
 * Scarica partite classificate recenti con l'API di Riot, nel formato dell'archivio da cui
 * vengono i numeri dell'app: una per riga, con dentro solo quello che le statistiche
 * leggono (vedi slim). Nessun nome e nessun identificativo dei giocatori.
 *
 *     Scarica-partite.bat, oppure
 *     npm run partite -- [--patch 16.24] [--quante 30000] [--file nuove.jsonl.gz]
 *                        [--server euw1,na1,kr] [--ognuno 20]
 *
 * La chiave si crea su developer.riotgames.com. La si incolla quando la chiede, e resta in
 * tools/stats/chiave-riot.txt; oppure si mette in RIOT_API_KEY. Quella da sviluppatore
 * scade dopo 24 ore. I limiti di Riot valgono per regione: server di regioni diverse si
 * scaricano insieme senza rallentarsi.
 * Si parte dai giocatori di livello alto (Sfidante, Gran Maestro, Maestro, Diamante I) e
 * di ognuno si prendono le ultime partite. Se ci si ferma, lo stesso comando continua da
 * dov'era. Poi: npm run statistiche -- vecchio.jsonl.gz nuove.jsonl.gz
 */
import { appendFileSync, createReadStream, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGunzip, gzipSync } from "node:zlib";

const PATIENCE = 60; // tentativi, al massimo uno al minuto: di notte la rete puo' mancare un po'
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const REGION = { euw1: "europe", eun1: "europe", tr1: "europe", ru: "europe", me1: "europe", na1: "americas", br1: "americas", la1: "americas", la2: "americas", kr: "asia", jp1: "asia" };

/*
 * Un indirizzo alla volta, dentro i limiti che Riot dichiara a ogni risposta: "20:1,100:120"
 * vuol dire 20 richieste al secondo e 100 ogni due minuti. Si parte dai piu' bassi.
 */
export function door({ base, key = "", get = fetch, now = Date.now, sleep = wait, log = console.error }) {
  let limits = [[20, 1], [100, 120]];
  let times = [];
  async function turn() {
    for (;;) {
      const t = now();
      times = times.filter((x) => t - x < Math.max(...limits.map((l) => l[1])) * 1000);
      // Mezzo secondo di margine: gli orologi non sono uguali.
      const hold = Math.max(0, ...limits.map(([n, s]) => (times.length >= n ? times[times.length - n] + s * 1000 + 500 - t : 0)));
      if (!hold) { times.push(t); return; }
      await sleep(hold);
    }
  }
  return async function ask(path) {
    for (let tries = 0; ; tries++) {
      await turn();
      let r;
      try { r = await get(base + path, { headers: key ? { "X-Riot-Token": key } : {}, signal: AbortSignal.timeout?.(30000) }); }
      catch { if (tries >= PATIENCE) throw new Error(`Non riesco a collegarmi a ${base}.`); if (tries === 3) log("  Internet non risponde: riprovo da solo."); await sleep(Math.min(60000, 1000 * 2 ** tries)); continue; }
      const said = r.headers.get("x-app-rate-limit");
      if (said) limits = said.split(",").map((l) => l.split(":").map(Number));
      if (r.ok) return r.json();
      if (r.status === 404) return null;
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error(`Riot non accetta la chiave (${r.status}): manca, è scaduta oppure non vale per ${base}.`), { key: true });
      if (tries >= PATIENCE) throw new Error(`${r.status} da ${base}`);
      const rest = Number(r.headers.get("retry-after")) || Math.min(60, 2 ** tries);
      if (r.status === 429) log(`  Limite raggiunto: aspetto ${rest} secondi.`);
      await sleep(rest * 1000);
    }
  };
}

/*
 * Quello che i programmi in tools/stats/ leggono di una partita, e nient'altro: pesa un
 * quarto. Al posto dell'identificativo di Riot c'e' una sigla, che serve solo a sapere
 * quando in due partite c'e' lo stesso giocatore.
 */
const KEEP = {
  info: ["gameVersion", "gameCreation", "gameDuration", "queueId", "platformId"],
  player: ["teamId", "championId", "win", "participantId", "teamPosition", "positionAssignedByMatchmaking", "gameEndedInEarlySurrender", "gameEndedInSurrender", "summonerLevel",
    "physicalDamageDealtToChampions", "magicDamageDealtToChampions", "trueDamageDealtToChampions", "summoner1Id", "summoner2Id", "perks", "kills", "deaths", "assists",
    "totalMinionsKilled", "neutralMinionsKilled", "visionScore", "damageDealtToObjectives", "totalDamageDealtToChampions"],
  events: new Set(["ITEM_PURCHASED", "ITEM_UNDO", "ITEM_SOLD", "SKILL_LEVEL_UP", "CHAMPION_KILL", "BUILDING_KILL", "TURRET_PLATE_DESTROYED", "ELITE_MONSTER_KILL", "DRAGON_SOUL_GIVEN"]),
  event: ["type", "timestamp", "itemId", "participantId", "beforeId", "killerId", "victimId", "assistingParticipantIds", "position", "teamId", "killerTeamId", "laneType", "buildingType", "monsterType", "monsterSubType", "skillSlot", "levelUpType"],
  frame: ["level", "minionsKilled", "jungleMinionsKilled", "totalGold", "currentGold", "xp", "position"],
};
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
export function slim({ match, timeline, stratum }) {
  const { info } = match;
  const code = (id) => createHash("sha256").update(String(id)).digest("hex").slice(0, 16);
  return {
    match: { metadata: { matchId: match.metadata.matchId }, info: { ...pick(info, KEEP.info), participants: info.participants.map((p) => ({ puuid: code(p.puuid), ...pick(p, KEEP.player) })) } },
    timeline: { info: { frames: timeline.info.frames.map((f) => ({ timestamp: f.timestamp, events: f.events.filter((e) => KEEP.events.has(e.type)).map((e) => pick(e, KEEP.event)),
      participantFrames: Object.fromEntries(Object.entries(f.participantFrames || {}).map(([k, v]) => [k, { ...pick(v, KEEP.frame), championStats: pick(v.championStats, ["health", "healthMax"]) }])) })) } },
    stratum,
  };
}

const patchOf = (m) => m?.info?.gameVersion?.split(".").slice(0, 2).join(".") || "";
const pack = (lines) => gzipSync(lines.map((l) => l + "\n").join(""));
const whole = (line) => { try { JSON.parse(line); return true; } catch { return false; } };
/*
 * Le partite gia' scaricate. Se il PC si e' spento mentre scriveva, in fondo c'e' un pezzo
 * rotto e tutto quello aggiunto dopo non si leggerebbe piu': il file si rifa' senza.
 */
export async function had(file) {
  const ids = new Set();
  if (!existsSync(file)) return ids;
  let broken = false;
  const lines = async function* () {
    const text = createReadStream(file).pipe(createGunzip());
    text.on("error", () => { broken = true; });
    try { yield* createInterface({ input: text, crlfDelay: Infinity }); } catch { broken = true; }
  };
  for await (const line of lines()) { const m = /"matchId":"([A-Z0-9]+_\d+)"/.exec(line); if (m) ids.add(m[1]); }
  if (!broken) return ids;
  ids.clear();
  const next = file + ".rifatto";
  rmSync(next, { force: true });
  let rows = [];
  for await (const line of lines()) {
    if (!whole(line)) continue;
    ids.add(JSON.parse(line).match.metadata.matchId);
    if (rows.push(line) >= 25) { appendFileSync(next, pack(rows)); rows = []; }
  }
  appendFileSync(next, rows.length ? pack(rows) : "");
  renameSync(next, file);
  return ids;
}

/*
 * ask: { local, wide }, da door(): la classifica del server e le partite della regione.
 * save(righe): le partite finite, a gruppi. seen: quelle che ci sono gia'. tally: il conto,
 * in comune se si scarica da piu' server insieme.
 */
export async function crawl({ local, wide, patch, most, each = 20, seen = new Set(), save, log = console.error, now = Date.now, group = 25, tally = { got: seen.size, start: seen.size, t0: now() } }) {
  const Q = "RANKED_SOLO_5x5";
  let old = 0;            // il numero piu' alto di una partita di una patch prima: sotto non si guarda
  let rows = [];
  const from = Math.floor(now() / 1000) - 30 * 86400;
  const flush = () => { if (rows.length) { save(rows); rows = []; } };
  async function* people() {
    for (const tier of ["challengerleagues", "grandmasterleagues", "masterleagues"]) {
      const l = await local(`/lol/league/v4/${tier}/by-queue/${Q}`);
      // Mescolati: se ci si ferma prima, non ci sono solo i primi in classifica.
      if (l?.entries?.length && !l.entries.some((e) => e.puuid)) throw new Error("La classifica di Riot non dice più chi sono i giocatori: va aggiornato tools/stats/scarica.mjs.");
      const all = (l?.entries || []).filter((e) => e.puuid).map((e) => [Math.random(), e.puuid]).sort((a, b) => a[0] - b[0]);
      for (const [, id] of all) yield id;
    }
    for (let page = 1; ; page++) {
      const l = await local(`/lol/league/v4/entries/${Q}/DIAMOND/I?page=${page}`);
      if (!l?.length) return;
      for (const e of l) if (e.puuid) yield e.puuid;
    }
  }
  try {
    for await (const who of people()) {
      if (tally.got >= most) break;
      const ids = (await wide(`/lol/match/v5/matches/by-puuid/${who}/ids?queue=420&type=ranked&startTime=${from}&count=${each}`)) || [];
      for (const id of ids) {
        if (tally.got >= most) break;
        if (seen.has(id)) continue;
        // Arrivano dalla piu' recente: sotto una patch vecchia sono tutte vecchie.
        if (+id.split("_")[1] <= old) break;
        const match = await wide(`/lol/match/v5/matches/${id}`);
        const p = patchOf(match);
        if (!p) continue;
        if (p !== patch) {
          const [a, b] = [p, patch].map((x) => x.split(".").map(Number));
          if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) { old = Math.max(old, +id.split("_")[1]); break; }
          continue;
        }
        seen.add(id);
        // Le partite annullate nei primi minuti non servono a nessun conto.
        if (match.info.gameDuration < 600 || match.info.participants.length !== 10) continue;
        const timeline = await wide(`/lol/match/v5/matches/${id}/timeline`);
        if (!timeline?.info?.frames?.length) continue;
        rows.push(slim({ match, timeline, stratum: "high" }));
        tally.got++;
        if (rows.length >= group) flush();
        const { got, start, t0 } = tally;
        const speed = (got - start) / Math.max(1, now() - t0) * 3600e3;
        if (got - start === 10) log("  Le prime partite sono arrivate: tutto funziona.");
        if (got % 200 === 0) log(`  ${got} partite su ${most}, circa ${Math.round(speed / 100) * 100} all'ora: mancano ${((most - got) / speed).toFixed(1).replace(".", ",")} ore`);
      }
    }
  } finally { flush(); }
  return tally.got;
}

// La chiave non si vede mentre la si incolla, e resta in un file su questo PC.
async function askKey() {
  const hush = new Writable({ write(_, __, done) { done(); } });
  // Prima si smette di mostrare i tasti, poi si chiede.
  const rl = createInterface({ input: process.stdin, output: hush, terminal: true });
  process.stdout.write("\n  Serve una chiave di Riot. Entra su developer.riotgames.com con il tuo account,\n  premi Regenerate API Key e copiala. Vale 24 ore.\n\n  Incollala qui e premi Invio (non si vede mentre la incolli): ");
  const key = await new Promise((done) => rl.question("", done));
  rl.close();
  console.log("");
  return key.trim();
}

async function main() {
  const opt = { "--patch": "", "--quante": "30000", "--file": fileURLToPath(new URL("../../nuove.jsonl.gz", import.meta.url)), "--server": "euw1,na1,kr", "--ognuno": "20" };
  const args = process.argv.slice(2);
  while (args.length) { const a = args.shift(); if (!(a in opt)) throw new Error(`Non conosco ${a}`); opt[a] = args.shift() || ""; }
  const servers = opt["--server"].toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  for (const x of servers) if (!REGION[x]) throw new Error(`Non conosco il server ${x}: ${Object.keys(REGION).join(", ")}`);
  const most = +opt["--quante"];
  const each = +opt["--ognuno"];
  if (!(most > 0 && each > 0 && servers.length)) throw new Error("--quante e --ognuno vogliono un numero.");
  const patch = opt["--patch"] || (await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json())[0].split(".").slice(0, 2).join(".");

  // Senza chiave si prova lo stesso: in certi ambienti la mette la rete.
  const note = fileURLToPath(new URL("chiave-riot.txt", import.meta.url));
  let key = process.env.RIOT_API_KEY || (existsSync(note) ? readFileSync(note, "utf8").trim() : "");
  for (let typed = false; ;) {
    try {
      await door({ base: `https://${servers[0]}.api.riotgames.com`, key })("/lol/status/v4/platform-data");
      if (typed) writeFileSync(note, key, { mode: 0o600 });
      break;
    } catch (e) {
      if (!e.key || !process.stdin.isTTY) throw e;
      if (key) console.log("\n  Questa chiave non vale più, o è copiata male.");
      key = "";
      while (!key) key = await askKey();
      typed = true;
    }
  }

  const file = opt["--file"];
  if (existsSync(file)) console.log("\n  Rileggo le partite già scaricate...");
  const seen = await had(file);
  const tally = { got: seen.size, start: seen.size, t0: Date.now() };
  console.log(`\n  Patch ${patch}, da ${servers.join(", ")}. Partite già scaricate: ${seen.size}. Mi fermo a ${most}.\n  Puoi chiudere quando vuoi: la prossima volta riparto da qui. Il PC però non deve andare in sospensione.\n`);
  // Un server per regione alla volta; quelli della stessa regione hanno la stessa porta.
  const doors = {};
  // Ogni gruppo e' un pezzo compresso a se': se ci si ferma, quelli prima restano buoni.
  const save = (rows) => appendFileSync(file, pack(rows.map((r) => JSON.stringify(r))));
  const ends = await Promise.allSettled(servers.map((x) => crawl({
    local: door({ base: `https://${x}.api.riotgames.com`, key }), wide: (doors[REGION[x]] ||= door({ base: `https://${REGION[x]}.api.riotgames.com`, key })),
    patch, most, each, seen, tally, save, log: console.log,
  })));
  const bad = ends.filter((x) => x.status === "rejected").map((x) => x.reason);
  for (const e of bad) console.log(`  ${e.message}`);
  console.log(`\n  ${tally.got >= most ? "Fatto" : "Mi fermo qui"}: ${tally.got} partite in ${file}`);
  if (bad.some((e) => e.key)) console.log("  Se la chiave è scaduta, riapri questo programma e incolla quella nuova: riparte da qui.");
  if (bad.length === servers.length) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(`\n  ${e.message}`); process.exitCode = 1; });
