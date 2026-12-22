/*
 * Collega l'app al client di League of Legends di questo PC.
 *
 *   node companion/server.mjs [--porta 4321] [--lol "D:\Riot Games\League of Legends"] [--no-open]
 *
 * Serve l'app su http://127.0.0.1:4321 e le passa quello che legge dal client e
 * dalla partita in corso. Legge e basta: non accetta partite, non sceglie
 * campioni, non tocca la memoria del gioco e non manda niente fuori da questo
 * computer. Se glielo si chiede, apre il riquadro sopra il gioco (overlay.mjs).
 */
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { overlay } from "./overlay.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/* ---------- dove si trova il client ---------- */

// Il client, quando e' aperto, scrive porta e password in un file "lockfile".
export async function lockfilePaths({ lol = "", platform = process.platform } = {}) {
  const dirs = lol ? [lol] : [];
  const meta = platform === "darwin"
    ? "/Users/Shared/Riot Games/Metadata/league_of_legends.live/league_of_legends.live.product_settings.yaml"
    : join(process.env.ProgramData || "C:\\ProgramData", "Riot Games/Metadata/league_of_legends.live/league_of_legends.live.product_settings.yaml");
  try {
    const found = /product_install_full_path:\s*"?([^"\r\n]+)"?/.exec(await readFile(meta, "utf8"));
    if (found) dirs.push(found[1].trim());
  } catch { /* gioco installato in altro modo */ }
  if (platform === "darwin") dirs.push("/Applications/League of Legends.app/Contents/LoL");
  else for (const d of "CDEFG") dirs.push(`${d}:/Riot Games/League of Legends`);
  return [...new Set(dirs)].flatMap((d) => (platform === "darwin" ? [join(d, "lockfile"), join(d, "Contents/LoL/lockfile")] : [join(d, "lockfile")]));
}

export function parseLockfile(text) {
  const [name, , port, password, protocol] = String(text).trim().split(":");
  return name && +port && password ? { port: +port, password, protocol: protocol || "https" } : null;
}

/*
 * Il gioco scrive le sue impostazioni in Config/game.cfg, accanto al lockfile.
 * WindowMode=0 e' lo schermo intero, che copre il riquadro. Si legge e basta.
 */
export async function fullScreen(lockfiles) {
  for (const file of lockfiles) {
    try { return /^\s*WindowMode\s*=\s*0\s*$/m.test(await readFile(join(dirname(file), "Config", "game.cfg"), "utf8")); } catch { /* non e' qui */ }
  }
  return false;
}
const FULL = "Nelle impostazioni del gioco risulta Schermo intero, che copre il riquadro. In partita premi Esc, poi Video, e scegli Senza bordi.";

/* ---------- letture locali ---------- */

// Client e gioco usano un certificato fatto in casa da Riot, che i browser e
// Node non riconoscono: si accetta solo perche' la richiesta resta su 127.0.0.1.
const agent = new https.Agent({ keepAlive: true, rejectUnauthorized: false });
function read(port, path, password) {
  return new Promise((resolve, reject) => {
    const req = https.get({
      host: "127.0.0.1", port, path, agent, timeout: 2500,
      headers: { accept: "application/json", ...(password ? { authorization: "Basic " + Buffer.from("riot:" + password).toString("base64") } : {}) },
    }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { body += d; });
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(Object.assign(new Error(String(res.statusCode)), { status: res.statusCode }));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/* ---------- alla pagina arriva solo quello che le serve ---------- */

const SEAT = { top: "top", jungle: "jungle", middle: "mid", bottom: "adc", utility: "support" };

export function trimSession(s) {
  const done = (s.actions || []).flat();
  const picked = (cell) => done.some((a) => a.type === "pick" && a.actorCellId === cell && a.completed);
  const seat = (p) => ({
    cell: p.cellId,
    role: SEAT[String(p.assignedPosition || "").toLowerCase()] || "",
    champ: p.championId || p.championPickIntent || 0,
    locked: picked(p.cellId),
    name: p.gameName || p.summonerName || "",
  });
  // Il formato dei ban e' cambiato piu' volte: due liste, oppure solo le azioni.
  const listed = (v) => (Array.isArray(v) ? v : []).map((b) => (typeof b === "object" ? b?.championId : b)).filter((id) => id > 0);
  const acted = (ally) => done.filter((a) => a.type === "ban" && a.completed && !!a.isAllyAction === ally && a.championId > 0).map((a) => a.championId);
  const ours = listed(s.bans?.myTeamBans);
  const theirs = listed(s.bans?.theirTeamBans);
  return {
    me: s.localPlayerCellId ?? -1,
    stage: s.timer?.phase || "",
    us: (s.myTeam || []).map(seat),
    them: (s.theirTeam || []).map((p) => ({ ...seat(p), name: "" })),
    bans: { us: ours.length ? ours : acted(true), them: theirs.length ? theirs : acted(false) },
    // Chi sta scegliendo o bannando in questo momento.
    turn: done.filter((a) => a.isInProgress && !a.completed && /^(pick|ban)$/.test(a.type)).map((a) => ({ cell: a.actorCellId, type: a.type, champ: a.championId || 0 })),
  };
}

export function trimGame(raw) {
  const a = raw.activePlayer || {};
  const { currentHealth: hp, maxHealth: full } = a.championStats || {};
  return {
    activePlayer: { riotId: a.riotId, riotIdGameName: a.riotIdGameName, summonerName: a.summonerName, currentGold: a.currentGold, level: a.level, hp: full > 0 ? Math.round((100 * hp) / full) : undefined },
    allPlayers: (raw.allPlayers || []).map((p) => ({
      championName: p.championName, rawChampionName: p.rawChampionName, riotId: p.riotId, riotIdGameName: p.riotIdGameName,
      summonerName: p.summonerName, team: p.team, position: p.position, level: p.level, isDead: p.isDead, respawnTimer: p.respawnTimer,
      scores: p.scores, items: (p.items || []).map((i) => ({ itemID: i.itemID })),
    })),
    events: raw.events,
    gameData: raw.gameData,
  };
}

/* ---------- osservatore ---------- */

const IN_GAME = new Set(["GameStart", "InProgress", "Reconnect"]);

export function watch({ lockfiles, gamePort = 2999, onChange, log = () => {} }) {
  let login = null;
  let online = false;
  let last = "";
  let stopped = false;
  let timer;

  async function connect() {
    for (const file of lockfiles) {
      try {
        const found = parseLockfile(await readFile(file, "utf8"));
        if (found) return found;
      } catch { /* client chiuso, o non e' qui */ }
    }
    return null;
  }

  async function look() {
    const out = { client: false, phase: "None", select: null, game: null };
    if (!login) login = await connect();
    if (login) {
      try {
        out.phase = await read(login.port, "/lol-gameflow/v1/gameflow-phase", login.password);
        out.client = true;
        if (out.phase === "ChampSelect") out.select = trimSession(await read(login.port, "/lol-champ-select/v1/session", login.password));
      } catch (e) {
        // 404 vuol dire che la selezione e' appena finita. Se invece non risponde
        // nessuno il client e' chiuso, anche quando ha lasciato indietro il lockfile.
        if (e.status) out.client = true; else login = null;
      }
    }
    if (out.client !== online) {
      online = out.client;
      log(online ? "Client di League of Legends collegato." : "Client chiuso: aspetto che riparta.");
    }
    // La partita risponde da sola, anche se il client non si trova.
    if (!out.client || IN_GAME.has(out.phase)) {
      try { out.game = trimGame(await read(gamePort, "/liveclientdata/allgamedata")); } catch { /* fuori partita, o in caricamento */ }
    }
    return out;
  }

  async function loop() {
    const now = await look().catch((e) => { log("Lettura non riuscita: " + e.message); return null; });
    if (stopped) return;
    const text = now && JSON.stringify(now);
    if (text && text !== last) { last = text; onChange(text); }
    timer = setTimeout(loop, now?.select ? 1000 : 2000);
  }
  loop();
  return () => { stopped = true; clearTimeout(timer); };
}

/* ---------- pagina ---------- */

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp" };
const PUBLIC = /^(index\.html|(css|js|assets)[\\/].+)$/;

// Quello che la pagina manda, solo in JSON e mai troppo lungo.
async function posted(req, max = 20000) {
  let text = "";
  for await (const d of req.setEncoding("utf8")) { text += d; if (text.length > max) throw new Error("troppo lungo"); }
  return JSON.parse(text);
}

export function serve({ port, tries = 10, over = overlay(), full = async () => false }) {
  const pages = new Set();
  // Il bot Discord (bot/bot.mjs): si collega da questo stesso PC e legge le frasi.
  const bots = new Set();
  let phrase = { text: "", at: 0 };
  const tell = () => { for (const p of pages) p.write(`event: bot\ndata: ${bots.size ? 1 : 0}\n\n`); };
  let state = JSON.stringify({ client: false, phase: "None", select: null, game: null });
  // Quello che si e' visto premendo Tab vale piu' di quello che dicono le impostazioni.
  const glass = async () => JSON.stringify({ can: over.can, state: over.state, seen: over.seen, why: over.why || (over.can && !over.seen && await full() ? FULL : "") });
  const server = http.createServer(async (req, res) => {
    // Solo questo PC, chiamato per nome: un sito esterno non puo' fingersi noi.
    const { port: mine } = server.address();
    if (![`127.0.0.1:${mine}`, `localhost:${mine}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
    if (req.method === "POST" && (req.url === "/overlay" || req.url === "/say")) {
      // Un altro sito aperto nel browser puo' mandare richieste qui, ma non puo'
      // togliere il suo indirizzo da Origin: si accetta solo la nostra pagina.
      if (req.headers.origin !== `http://${req.headers.host}` || !/^application\/json\b/.test(req.headers["content-type"] || "")) { res.writeHead(403).end(); return; }
      try {
        const ask = await posted(req);
        if (req.url === "/say") {
          const text = String(ask.text ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, 300);
          if (!text) throw new Error("niente da dire");
          // Con la pagina aperta due volte la stessa frase arriva doppia.
          if (text !== phrase.text || Date.now() - phrase.at > 15000) {
            phrase = { text, at: Date.now() };
            for (const b of bots) b.write(`data: ${JSON.stringify({ text, urgent: ask.urgent === true })}\n\n`);
          }
          res.writeHead(204).end();
          return;
        }
        if (ask.on === true) over.start(mine);
        else if (ask.on === false) over.stop();
        if (ask.blocks) over.show(ask.blocks, ask.tags);
        if (ask.test === true) over.test();
      } catch { res.writeHead(400).end(); return; }
      res.writeHead(200, { "content-type": "application/json" }).end(await glass());
      return;
    }
    if (req.method !== "GET") { res.writeHead(405).end(); return; }
    let path;
    try { path = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400).end(); return; }
    if (path === "/live/hello") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end('{"app":"elo-rip-dur1"}'); return; }
    if (path === "/overlay") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(await glass()); return; }
    if (path === "/overlay/feed") { over.feed(res); return; }
    if (path === "/say/feed") {
      // Il bot non e' un sito: un browser aggiunge sempre una di queste due righe.
      if (req.headers.origin || req.headers["sec-fetch-site"]) { res.writeHead(403).end(); return; }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write(": pronto\n\n");
      bots.add(res);
      tell();
      req.on("close", () => { bots.delete(res); tell(); });
      return;
    }
    if (path === "/live") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write(`retry: 2000\ndata: ${state}\n\nevent: bot\ndata: ${bots.size ? 1 : 0}\n\n`);
      pages.add(res);
      // Senza la pagina i consigli non si aggiornano piu': meglio niente che vecchi.
      req.on("close", () => { pages.delete(res); if (!pages.size) over.show([]); });
      return;
    }
    const file = normalize(path === "/" ? "index.html" : path.slice(1));
    if (!PUBLIC.test(file) || file.split(sep).includes("..")) { res.writeHead(404).end(); return; }
    try {
      const body = await readFile(join(ROOT, file));
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-cache" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  const beat = setInterval(() => { for (const p of [...pages, ...bots]) p.write(": vivo\n\n"); }, 15000);
  const listen = (n, left) => new Promise((resolve, reject) => {
    server.once("error", (e) => (e.code === "EADDRINUSE" && left > 0 ? resolve(listen(n + 1, left - 1)) : reject(e)));
    server.listen(n, "127.0.0.1", () => resolve(n));
  });
  return listen(port, tries).then(() => ({
    url: `http://127.0.0.1:${server.address().port}/`,
    push(text) { state = text; for (const p of pages) p.write(`data: ${text}\n\n`); },
    close() { clearInterval(beat); over.stop(); for (const p of [...pages, ...bots]) p.end(); server.close(); server.closeAllConnections?.(); },
  }));
}

function openBrowser(url) {
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : ""; };
  const log = (text) => console.log(`${new Date().toLocaleTimeString("it-IT")}  ${text}`);
  const lockfiles = await lockfilePaths({ lol: arg("--lol") || process.env.LOL_PATH || "" });
  const page = await serve({ port: +arg("--porta") || 4321, over: overlay({ log }), full: () => fullScreen(lockfiles) });
  console.log(`\n  Elo Rip Dur1 è aperto su ${page.url}\n  Lascia questa finestra aperta mentre giocate. Per chiudere: Ctrl+C.\n`);
  log("Aspetto il client di League of Legends.");
  watch({ lockfiles, log, onChange: page.push });
  if (!process.argv.includes("--no-open")) openBrowser(page.url);
}
