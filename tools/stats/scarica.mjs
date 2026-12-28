/*
 * Scarica partite classificate recenti con l'API di Riot, nello stesso formato
 * dell'archivio da cui vengono i numeri dell'app: una per riga, partita e linea del tempo.
 *
 *     npm run partite -- [--patch 16.24] [--quante 10000] [--file nuove.jsonl.gz]
 *                        [--server euw1] [--ognuno 20]
 *
 * La chiave si crea su developer.riotgames.com e si mette nella variabile RIOT_API_KEY,
 * oppure in tools/stats/chiave-riot.txt, che resta su questo PC. Quella da sviluppatore
 * scade dopo 24 ore.
 * Si parte dai giocatori di livello alto (Sfidante, Gran Maestro, Maestro, Diamante I) e
 * di ognuno si prendono le ultime partite. Se ci si ferma, lo stesso comando continua da
 * dov'era. Poi: npm run statistiche -- vecchio.jsonl.gz nuove.jsonl.gz
 */
import { appendFileSync, createReadStream, existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGunzip, gzipSync } from "node:zlib";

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
      catch (e) { if (tries >= 6) throw e; await sleep(Math.min(60000, 1000 * 2 ** tries)); continue; }
      const said = r.headers.get("x-app-rate-limit");
      if (said) limits = said.split(",").map((l) => l.split(":").map(Number));
      if (r.ok) return r.json();
      if (r.status === 404) return null;
      if (r.status === 401 || r.status === 403) throw new Error(`Riot non accetta la chiave (${r.status}): manca, è scaduta oppure non vale per ${base}.`);
      if (tries >= 6) throw new Error(`${r.status} da ${base}`);
      const rest = Number(r.headers.get("retry-after")) || Math.min(60, 2 ** tries);
      if (r.status === 429) log(`  Limite raggiunto: aspetto ${rest} secondi.`);
      await sleep(rest * 1000);
    }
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
 * save(righe): le partite finite, a gruppi. seen: quelle che ci sono gia'.
 */
export async function crawl({ local, wide, patch, most, each = 20, seen = new Set(), save, log = console.error, now = Date.now, group = 25 }) {
  const Q = "RANKED_SOLO_5x5";
  let got = seen.size;
  let old = 0;            // il numero piu' alto di una partita di una patch prima: sotto non si guarda
  let rows = [];
  const from = Math.floor(now() / 1000) - 30 * 86400;
  const flush = () => { if (rows.length) { save(rows); rows = []; } };
  async function* people() {
    for (const [tier, name] of [["challengerleagues", "CHALLENGER"], ["grandmasterleagues", "GRANDMASTER"], ["masterleagues", "MASTER"]]) {
      const l = await local(`/lol/league/v4/${tier}/by-queue/${Q}`);
      // Mescolati: se ci si ferma prima, non ci sono solo i primi in classifica.
      const all = (l?.entries || []).filter((e) => e.puuid).map((e) => [Math.random(), e.puuid]).sort((a, b) => a[0] - b[0]);
      for (const [, id] of all) yield [id, name];
    }
    for (let page = 1; ; page++) {
      const l = await local(`/lol/league/v4/entries/${Q}/DIAMOND/I?page=${page}`);
      if (!l?.length) return;
      for (const e of l) if (e.puuid) yield [e.puuid, "DIAMOND"];
    }
  }
  const t0 = now();
  const start = got;
  try {
    for await (const [who, tier] of people()) {
      if (got >= most) break;
      const ids = (await wide(`/lol/match/v5/matches/by-puuid/${who}/ids?queue=420&type=ranked&startTime=${from}&count=${each}`)) || [];
      for (const id of ids) {
        if (got >= most) break;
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
        rows.push({ match, timeline, stratum: "high", tier });
        got++;
        if (rows.length >= group) flush();
        if (got % 100 === 0) { const h = (now() - t0) / 3600e3; log(`  ${got} partite su ${most}, circa ${Math.round((got - start) / h)} all'ora, mancano ${((most - got) / ((got - start) / h)).toFixed(1)} ore`); }
      }
    }
  } finally { flush(); }
  return got;
}

async function main() {
  const opt = { "--patch": "", "--quante": "10000", "--file": "nuove.jsonl.gz", "--server": "euw1", "--ognuno": "20" };
  const args = process.argv.slice(2);
  while (args.length) { const a = args.shift(); if (!(a in opt)) throw new Error(`Non conosco ${a}`); opt[a] = args.shift() || ""; }
  const server = opt["--server"].toLowerCase();
  if (!REGION[server]) throw new Error(`Non conosco il server ${server}: ${Object.keys(REGION).join(", ")}`);
  const patch = opt["--patch"] || (await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json())[0].split(".").slice(0, 2).join(".");
  const note = fileURLToPath(new URL("chiave-riot.txt", import.meta.url));
  // Senza chiave si prova lo stesso: in certi ambienti la mette la rete.
  const key = process.env.RIOT_API_KEY || (existsSync(note) ? readFileSync(note, "utf8").trim() : "");
  const file = opt["--file"];
  const seen = await had(file);
  console.error(`Patch ${patch}, server ${server}: ${seen.size} partite già in ${file}, ne voglio ${opt["--quante"]}.`);
  const got = await crawl({
    local: door({ base: `https://${server}.api.riotgames.com`, key }), wide: door({ base: `https://${REGION[server]}.api.riotgames.com`, key }),
    patch, most: +opt["--quante"], each: +opt["--ognuno"], seen,
    // Ogni gruppo e' un pezzo compresso a se': se ci si ferma, quelli prima restano buoni.
    save: (rows) => appendFileSync(file, pack(rows.map((r) => JSON.stringify(r)))),
  });
  console.error(`Fatto: ${got} partite in ${file}.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1); });
