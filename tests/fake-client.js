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
  const now = { phase: "None", session: null, game: null };
  const asked = [];
  const json = (res, body) => (body === null ? res.writeHead(404).end("{}") : res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body)));
  const listen = (handler) => new Promise((ok) => { const s = https.createServer(tls, handler).listen(0, "127.0.0.1", () => ok(s)); });

  const lcu = await listen((req, res) => {
    asked.push(`${req.method} ${req.url}`);
    if (req.headers.authorization !== "Basic " + Buffer.from("riot:segreta").toString("base64")) return res.writeHead(403).end();
    if (req.url === "/lol-gameflow/v1/gameflow-phase") return json(res, now.phase);
    if (req.url === "/lol-champ-select/v1/session") return json(res, now.session);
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
