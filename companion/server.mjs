/*
 * Collega l'app al client di League of Legends di questo PC.
 *
 *   node companion/server.mjs [--porta 4321] [--lol "D:\Riot Games\League of Legends"] [--no-open]
 *
 * Serve l'app su http://127.0.0.1:4321 e le passa quello che legge dal client e
 * dalla partita in corso. Non accetta partite, non sceglie campioni e non tocca la
 * memoria del gioco. Nel client scrive solo rune e oggetti, quando si preme il
 * bottone (client.mjs). Se glielo si chiede, apre i riquadri sopra il gioco
 * (overlay.mjs). Da qui non esce niente verso internet.
 */
import { execFile, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { call, desk } from "./client.mjs";
import { KEYS, overlay } from "./overlay.mjs";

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
 * WindowMode=0 e' lo schermo intero, che puo' coprire i riquadri. Si legge e basta.
 */
export async function fullScreen(lockfiles) {
  for (const file of lockfiles) {
    try { return /^\s*WindowMode\s*=\s*0\s*$/m.test(await readFile(join(dirname(file), "Config", "game.cfg"), "utf8")); } catch { /* non e' qui */ }
  }
  return false;
}
const FULL = "Nelle impostazioni del gioco risulta Schermo intero. Se in partita i riquadri non compaiono, premi Esc, poi Video, e scegli Senza bordi.";

/*
 * Di norma Windows fa girare lo schermo intero come una finestra senza bordi, e le
 * altre finestre possono starci sopra. Nelle proprieta' di un programma si puo'
 * spegnere: allora il gioco copre tutto. Si legge dal registro, senza cambiarlo.
 */
const query = (key) => new Promise((done) => execFile("reg", ["query", key], { windowsHide: true, timeout: 3000 }, (e, out) => done(e ? "" : String(out))));
export async function alone({ platform = process.platform, read = query } = {}) {
  if (platform !== "win32") return false;
  const where = "\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Layers";
  const found = await Promise.all(["HKCU", "HKLM"].map((root) => read(root + where)));
  return found.some((out) => /\\League of Legends\.exe\s+REG_SZ\s.*\bDISABLEDXMAXIMIZEDWINDOWEDMODE\b/i.test(out));
}
const ALONE = "Il gioco è su Schermo intero e in Windows, per League of Legends.exe, sono disattivate le ottimizzazioni a schermo intero: così copre i riquadri. Tasto destro sul file nella cartella Game, Proprietà, Compatibilità: togli quella spunta e riavvia il gioco. Oppure in partita premi Esc, poi Video, e scegli Senza bordi.";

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

// Porta e password del client, se e' aperto.
export async function signIn(lockfiles) {
  for (const file of lockfiles) {
    try {
      const found = parseLockfile(await readFile(file, "utf8"));
      if (found) return found;
    } catch { /* client chiuso, o non e' qui */ }
  }
  return null;
}

export function watch({ lockfiles, gamePort = 2999, onChange, log = () => {} }) {
  let login = null;
  let online = false;
  let last = "";
  let stopped = false;
  let timer;

  async function look() {
    const out = { client: false, phase: "None", select: null, game: null };
    if (!login) login = await signIn(lockfiles);
    if (login) {
      try {
        out.phase = await call(login.port, "/lol-gameflow/v1/gameflow-phase", login.password);
        out.client = true;
        if (out.phase === "ChampSelect") out.select = trimSession(await call(login.port, "/lol-champ-select/v1/session", login.password));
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
      try { out.game = trimGame(await call(gamePort, "/liveclientdata/allgamedata")); } catch { /* fuori partita, o in caricamento */ }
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
async function posted(req, max = 24000) {
  let text = "";
  for await (const d of req.setEncoding("utf8")) { text += d; if (text.length > max) throw new Error("troppo lungo"); }
  return JSON.parse(text);
}

// Un'immagine grezza: al massimo uno schermo 4K intero.
async function raw(req, max = 34e6) {
  const parts = [];
  let size = 0;
  for await (const d of req) { size += d.length; if (size > max) throw new Error("troppo grande"); parts.push(d); }
  return Buffer.concat(parts);
}

const LINE = (v, max) => String(v ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, max);

export function serve({ port, tries = 10, over = overlay(), full = async () => false, solo = async () => false, client = desk(async () => null) }) {
  const pages = new Set();
  const event = (name, data) => { for (const p of pages) p.write(`event: ${name}\ndata: ${data}\n\n`); };
  /*
   * I programmi a parte, sullo stesso PC, che restano in ascolto: il bot Discord
   * (bot/bot.mjs) legge le frasi, il coach (coach/coach.mjs) risponde alle domande.
   */
  const bots = new Set();
  const coaches = new Set();
  let phrase = { text: "", at: 0 };
  let state = JSON.stringify({ client: false, phase: "None", select: null, game: null });
  // Quello che si fa sopra il gioco: il tasto del coach, un riquadro spostato.
  over.deed = (text) => event("riquadro", text);
  // Quello che si e' visto premendo Tab vale piu' di quello che dicono le impostazioni.
  const glass = async () => {
    const whole = over.can && await full();
    const why = whole && await solo() ? ALONE : over.why || (whole && !over.seen ? FULL : "");
    return JSON.stringify({ can: over.can, state: over.state, seen: over.seen, why, keys: KEYS });
  };

  // Cosa si puo' mandare, e che cosa torna indietro.
  const POST = {
    async "/overlay"(ask, mine) {
      if (ask.setup) over.setup(ask.setup);
      if (ask.on === true) over.start(mine);
      else if (ask.on === false) over.stop();
      if (ask.blocks) over.show(ask.blocks, ask.tags);
      if ("map" in ask) over.map(ask.map);
      if (ask.test === true) over.test();
      return glass();
    },
    async "/say"(ask) {
      const text = LINE(ask.text, 300);
      if (!text) throw new Error("niente da dire");
      // Con la pagina aperta due volte la stessa frase arriva doppia.
      if (text !== phrase.text || Date.now() - phrase.at > 15000) {
        phrase = { text, at: Date.now() };
        for (const b of bots) b.write(`data: ${JSON.stringify({ text, urgent: ask.urgent === true })}\n\n`);
      }
      return "";
    },
    async "/client"(ask) { return JSON.stringify(await client(ask)); },
    // Una domanda al coach: la gira al suo programma, la risposta arriva dopo.
    async "/coach"(ask) {
      const text = LINE(ask.text, 400);
      if (!text || !Number.isInteger(ask.id) || typeof ask.state !== "object") throw new Error("domanda storta");
      for (const c of coaches) c.write(`data: ${JSON.stringify({ id: ask.id, text, state: ask.state })}\n\n`);
      return JSON.stringify({ ok: coaches.size > 0 });
    },
  };
  const FEEDS = { "/say/feed": [bots, "bot"], "/coach/feed": [coaches, "coach"] };

  const server = http.createServer(async (req, res) => {
    // Solo questo PC, chiamato per nome: un sito esterno non puo' fingersi noi.
    const { port: mine } = server.address();
    if (![`127.0.0.1:${mine}`, `localhost:${mine}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
    // I programmi a parte non sono siti: un browser aggiunge sempre una di queste due righe.
    const site = !!(req.headers.origin || req.headers["sec-fetch-site"]);
    if (req.method === "POST" && req.url === "/coach/answer") {
      if (site || !coaches.size) { res.writeHead(403).end(); return; }
      try {
        const { id, text, end, error } = await posted(req);
        if (!Number.isInteger(id)) throw new Error("senza numero");
        event("risposta", JSON.stringify({ id, text: LINE(text, 700), end: end === true, error: LINE(error, 200) }));
      } catch { res.writeHead(400).end(); return; }
      res.writeHead(204).end();
      return;
    }
    // Il pezzo di schermo che la pagina ha appena chiesto, dalla finestra in gioco.
    if (req.method === "POST" && req.url.startsWith("/overlay/picture?")) {
      if (site) { res.writeHead(403).end(); return; }
      const [n, ...head] = req.url.slice(17).split(",").map(Number);
      try { res.writeHead(over.picture(n, head, await raw(req)) ? 204 : 409).end(); } catch { res.writeHead(400).end(); }
      return;
    }
    if (req.method === "POST" && Object.hasOwn(POST, req.url)) {
      // Un altro sito aperto nel browser puo' mandare richieste qui, ma non puo'
      // togliere il suo indirizzo da Origin: si accetta solo la nostra pagina.
      if (req.headers.origin !== `http://${req.headers.host}` || !/^application\/json\b/.test(req.headers["content-type"] || "")) { res.writeHead(403).end(); return; }
      let out;
      try { out = await POST[req.url](await posted(req), mine); } catch { res.writeHead(400).end(); return; }
      if (out) res.writeHead(200, { "content-type": "application/json" }).end(out); else res.writeHead(204).end();
      return;
    }
    if (req.method !== "GET") { res.writeHead(405).end(); return; }
    let path;
    try { path = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400).end(); return; }
    if (path === "/live/hello") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end('{"app":"elo-rip-dur1"}'); return; }
    if (path === "/overlay") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(await glass()); return; }
    if (path === "/overlay/feed") { over.feed(res); return; }
    // Solo la nostra pagina: 200 con l'immagine, 204 se il gioco non e' davanti.
    if (path === "/overlay/look") {
      if (!["same-origin", undefined].includes(req.headers["sec-fetch-site"])) { res.writeHead(403).end(); return; }
      const got = await over.look(new URL(req.url, "http://x").search.slice(1).split(",").map(Number));
      if (!got) { res.writeHead(503).end(); return; }
      if (!got.body.length) { res.writeHead(204).end(); return; }
      res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store", "x-at": got.head.join() }).end(got.body);
      return;
    }
    if (Object.hasOwn(FEEDS, path)) {
      if (site) { res.writeHead(403).end(); return; }
      const [set, name] = FEEDS[path];
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write(": pronto\n\n");
      set.add(res);
      event(name, set.size ? 1 : 0);
      req.on("close", () => { set.delete(res); event(name, set.size ? 1 : 0); });
      return;
    }
    if (path === "/live") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write(`retry: 2000\ndata: ${state}\n\nevent: bot\ndata: ${bots.size ? 1 : 0}\n\nevent: coach\ndata: ${coaches.size ? 1 : 0}\n\n`);
      pages.add(res);
      // Senza la pagina i consigli non si aggiornano piu': meglio niente che vecchi.
      req.on("close", () => { pages.delete(res); if (!pages.size) { over.show([]); over.map(null); } });
      return;
    }
    const file = normalize(path === "/" ? "index.html" : path.slice(1));
    if (!PUBLIC.test(file) || file.split(sep).includes("..")) { res.writeHead(404).end(); return; }
    try {
      const body = await readFile(join(ROOT, file));
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-cache" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  const beat = setInterval(() => { for (const p of [...pages, ...bots, ...coaches]) p.write(": vivo\n\n"); }, 15000);
  const listen = (n, left) => new Promise((resolve, reject) => {
    server.once("error", (e) => (e.code === "EADDRINUSE" && left > 0 ? resolve(listen(n + 1, left - 1)) : reject(e)));
    server.listen(n, "127.0.0.1", () => resolve(n));
  });
  return listen(port, tries).then(() => ({
    url: `http://127.0.0.1:${server.address().port}/`,
    push(text) { state = text; for (const p of pages) p.write(`data: ${text}\n\n`); },
    close() { clearInterval(beat); over.stop(); for (const p of [...pages, ...bots, ...coaches]) p.end(); server.close(); server.closeAllConnections?.(); },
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
  const page = await serve({ port: +arg("--porta") || 4321, over: overlay({ log }), full: () => fullScreen(lockfiles), solo: alone, client: desk(() => signIn(lockfiles)) });
  console.log(`\n  Elo Rip Dur1 è aperto su ${page.url}\n  Lascia questa finestra aperta mentre giocate. Per chiudere: Ctrl+C.\n`);
  log("Aspetto il client di League of Legends.");
  watch({ lockfiles, log, onChange: page.push });
  if (!process.argv.includes("--no-open")) openBrowser(page.url);
}
