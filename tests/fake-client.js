/* Un client di League of Legends finto, con lo stesso certificato fatto in casa. */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");

module.exports = async function fakeClient() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "finto-lol-"));
  const [key, cert] = [path.join(dir, "key.pem"), path.join(dir, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=rclient"], { stdio: "ignore" });
  const tls = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  const now = { phase: "None", session: null, game: null, flow: null, me: { puuid: "io", summonerId: 7, accountId: 9 }, ranks: {}, matches: {}, names: {},
    pages: [], sets: { accountId: 9, itemSets: [] }, full: false };
  const asked = [];
  const json = (res, body) => (body === null ? res.writeHead(404).end("{}") : res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body)));
  const listen = (handler) => new Promise((ok) => { const s = https.createServer(tls, handler).listen(0, "127.0.0.1", () => ok(s)); });

  const lcu = await listen(async (req, res) => {
    asked.push(`${req.method} ${req.url}`);
    if (req.headers.authorization !== "Basic " + Buffer.from("riot:segreta").toString("base64")) return res.writeHead(403).end();
    if (req.url === "/lol-gameflow/v1/gameflow-phase") return json(res, now.phase);
    if (req.url === "/lol-champ-select/v1/session") return json(res, now.session);
    if (req.url === "/lol-gameflow/v1/session") return json(res, now.flow);
    if (req.url === "/lol-summoner/v1/current-summoner") return json(res, now.me);
    let text = "";
    for await (const d of req) text += d;
    const body = text ? JSON.parse(text) : null;
    const { pathname, searchParams: q } = new URL(req.url, "http://x");
    const id = decodeURIComponent(pathname.split("/").at(-1));
    if (pathname.startsWith("/lol-ranked/v1/ranked-stats/")) return json(res, now.ranks[id] ?? null);
    if (pathname.startsWith("/lol-match-history/v1/products/lol/")) { const m = now.matches[decodeURIComponent(pathname.split("/")[5])]; return json(res, m ? { games: { games: m } } : null); }
    if (pathname === "/lol-summoner/v1/alias/lookup") { const puuid = now.names[`${q.get("gameName")}#${q.get("tagLine")}`]; return json(res, puuid ? { puuid } : null); }
    if (pathname === "/lol-perks/v1/pages") {
      if (req.method === "GET") return json(res, now.pages);
      if (now.full) return res.writeHead(400).end(JSON.stringify({ message: "Max pages reached" }));
      now.pages.push({ ...body, id: 100 + now.pages.length, isDeletable: true });
      return json(res, body);
    }
    if (req.method === "DELETE" && pathname.startsWith("/lol-perks/v1/pages/")) { now.pages = now.pages.filter((p) => p.id !== +id); return res.writeHead(204).end(); }
    if (/^\/lol-item-sets\/v1\/item-sets\/7\/sets$/.test(pathname)) { if (req.method === "PUT") { now.sets = body; return res.writeHead(201).end(); } return json(res, now.sets); }
    return json(res, null);
  });
  const game = await listen((req, res) => { asked.push(`${req.method} ${req.url}`); json(res, now.game); });
  const lockfile = path.join(dir, "lockfile");
  fs.writeFileSync(lockfile, `LeagueClient:1234:${lcu.address().port}:segreta:https`);
  return {
    dir, lockfile, now, asked, gamePort: game.address().port,
    // Il client si chiude male: smette di rispondere ma lascia il lockfile.
    stop() { for (const s of [lcu, game]) { s.close(); s.closeAllConnections(); } },
    close() { this.stop(); fs.rmSync(dir, { recursive: true }); },
  };
};
