const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { CHAMPIONS } = require("../js/champions.js");
const B = require("../js/builds.js");
const C = require("../js/comp.js");
const Demo = require("../js/demo.js");
const K = require("../js/coach.js");
const O = require("../js/overlay.js");
const SHOP = require("../js/shop.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id, name: id }));
const US = team("Malphite", "Diana", "Yasuo", "MissFortune", "Leona");
const THEM = team("Darius", "LeeSin", "Ahri", "Caitlyn", "Soraka");
const frames = Demo.script({ us: US, them: THEM, champs, keyOf: (id) => id, bans: [] }).filter((f) => f.state.game).map((f) => f.state.game);
const read = (i) => K.read(structuredClone(frames.at(i)), champs);
const tripOf = (g, more) => SHOP.trip({ ...g.me, minute: g.time / 60, foes: [], ...more });

/* ---------- cosa si legge ---------- */

test("il riquadro dice due consigli, l'acquisto con le icone e il jungler", () => {
  const g = read(1);
  const tips = [
    { id: "down-2", title: "Sono in due a terra", options: ["Torre in mid.", "Drago: è vivo adesso.", "c", "d"] },
    { id: "buy-3006", title: "Puoi finire Gambali", options: ["x"] },
    { id: "dragon", title: "Drago tra 60 secondi", options: ["Spingete mid.", "altro"] },
    { id: "farm-X", title: "di troppo", options: ["y"] },
  ];
  const trip = tripOf(g, { gold: 1000, items: [1055, 3006] });
  const out = O.blocks({ g, tips, trip, jungler: { name: "Lee Sin", text: "Visto in top.", seen: true } });
  assert.deepEqual(out[0], { tone: "first", title: "Sono in due a terra", lines: ["Torre in mid.", "Drago: è vivo adesso.", "c"] });
  assert.deepEqual(out[1], { tone: "", title: "Drago tra 60 secondi", lines: ["Spingete mid."] });
  // Ogni oggetto ha la sua icona: il posto nel foglio, nell'ordine di builds.js.
  const shelf = Object.keys(B.items);
  assert.equal(out[2].title.text, `Prossimo: ${trip.goal.name}`);
  assert.equal(shelf[out[2].title.icon], String(trip.goal.id));
  assert.match(out[2].lines[0], /^Ti mancano [\d.]+ di oro dopo questa spesa:$/);
  assert.deepEqual(trip.buy.map((id, i) => shelf[out[2].lines[i + 1].icon] === String(id)), trip.buy.map(() => true));
  assert.deepEqual(out[3], { tone: "alert", title: "Jungler: Lee Sin", lines: ["Visto in top."] });
  assert.equal(out.length, 4);
  // Se il jungler e' gia' il primo consiglio, non si ripete sotto.
  const once = O.blocks({ g, tips: [{ id: "jg-300", title: "Lee Sin visto in top", options: ["z"] }], jungler: { name: "Lee Sin", text: "t" } });
  assert.equal(once.filter((b) => /Lee Sin/.test(b.title)).length, 1);
  // Il recall c'e' anche quando sarebbe il terzo consiglio; la spesa sta gia' nel suo blocco.
  const back = O.blocks({ g, tips: [tips[0], tips[2], { id: "back-push-1", title: "Recall", options: ["Pusha.", "Spesa: Piccone.", "Se invece."] }] });
  assert.deepEqual(back[1], { tone: "", title: "Recall", lines: ["Pusha.", "Se invece."] });
});

test("a partita finita, o senza partita, il riquadro resta vuoto", () => {
  assert.deepEqual(O.blocks({ g: null }), []);
  assert.equal(O.board(null), null);
  assert.deepEqual(O.blocks({ g: read(-1), tips: [{ id: "a", title: "a", options: [] }] }), []);
  assert.equal(O.board(read(-1)), null);
  // Da soli, senza avversari ne' consigli: nessun errore e nessuna differenza inventata.
  const g = read(1);
  g.them.players = [];
  assert.deepEqual(O.blocks({ g }), []);
  assert.equal(O.board(g), null);
});

test("l'oro sul tabellone segue le righe del gioco, non i ruoli", () => {
  const raw = structuredClone(frames.at(1));
  const items = (name, ...ids) => { raw.allPlayers.find((p) => p.riotIdGameName === name).items = ids.map((itemID) => ({ itemID })); };
  for (const p of raw.allPlayers) p.items = [];
  items("us-mid", 3040);              // Abbraccio serafico, 2900
  items("them-mid", 3172, 2003);      // stivali migliorati, 1100, e una pozione che non conta
  items("them-support", 3865);        // 400
  const g = () => K.read(structuredClone(raw), champs);
  const flat = (b) => b.rows.map((r) => [r.us?.text, r.lead, r.them?.text].join(" "));
  assert.deepEqual([O.board(g()).us, O.board(g()).them, O.board(g()).lead], ["2.900", "1.500", "+1.400"]);
  assert.deepEqual(flat(O.board(g())), ["0 pari 0", "0 pari 0", "2.900 +1.800 1.100", "0 pari 0", "0 -400 400"]);
  assert.deepEqual(O.blocks({ g: g() }), []);
  // In personalizzata chi gioca mid puo' stare nella prima riga, davanti a un top.
  const at = raw.allPlayers.findIndex((p) => p.riotIdGameName === "us-mid");
  raw.allPlayers.unshift(...raw.allPlayers.splice(at, 1));
  assert.deepEqual(flat(O.board(g())), ["2.900 +2.900 0", "0 pari 0", "0 -1.100 1.100", "0 pari 0", "0 -400 400"]);
  assert.deepEqual(O.blocks({ g: g() }), [{ tone: "", title: "Oro contro Ahri: +1.800", lines: [] }]);
  // Uno solo di qua: la riga resta, senza differenza.
  raw.allPlayers = raw.allPlayers.filter((p) => p.team === "CHAOS" || p.riotIdGameName === "us-mid");
  assert.deepEqual(flat(O.board(g())).slice(0, 2), ["2.900 +2.900 0", "  0"]);
});

/* ---------- dal programma alla finestra ---------- */

const load = async () => ({ ...await import("../companion/server.mjs"), ...await import("../companion/overlay.mjs") });
const call = (url, { method = "GET", headers = {}, body } = {}) => new Promise((ok, no) => {
  const req = http.request(url, { method, headers }, (res) => { let b = ""; res.setEncoding("utf8").on("data", (d) => { b += d; }).on("end", () => ok({ status: res.statusCode, body: b })); });
  req.on("error", no).end(body);
});
const until = async (check) => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail("tempo scaduto"); };
// Al posto di PowerShell: un processo finto, che si puo' far morire.
function stage(serve, overlay) {
  const born = [];
  const log = [];
  const launch = (port) => { const p = Object.assign(new EventEmitter(), { port, stdout: Object.assign(new EventEmitter(), { setEncoding() { return this; } }), killed: false, kill() { this.killed = true; this.emit("exit"); } }); born.push(p); return p; };
  const over = overlay({ can: true, launch, log: (t) => log.push(t) });
  return serve({ port: 4420, over }).then((page) => {
    const origin = page.url.slice(0, -1);
    const post = (body, headers = {}) => call(page.url + "overlay", { method: "POST", headers: { origin, "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
    // La finestra: legge le righe man mano che arrivano.
    const open = () => { const w = { lines: [], closed: false }; http.get(page.url + "overlay/feed", (res) => { w.status = res.statusCode; let b = ""; res.setEncoding("utf8").on("data", (d) => { b += d; const l = b.split("\n"); b = l.pop(); w.lines.push(...l); }).on("close", () => { w.closed = true; }); }).on("error", () => { w.closed = true; }); return w; };
    return { page, over, born, log, post, open };
  });
}

test("il testo per la finestra sta in una riga, senza caratteri che la rompano", async () => {
  const { encode } = await load();
  assert.equal(encode([{ tone: "first", title: "Drago\u001e è\nvivo", lines: ["a\u001fb", "", "c"] }, { title: "" }, null, { title: "Due" }]), "first\u001fDrago è vivo\u001fa b\u001fc\u001e\u001fDue");
  assert.equal(encode("no"), "");
  // Icone e oro sul tabellone.
  assert.equal(encode([{ title: { icon: 12, text: "Compra" }, lines: [{ icon: null, text: "a" }, { icon: -1, text: "b" }, { icon: "1\u001e", text: "c" }, { icon: 3 }] }]), "\u001f12\u001dCompra\u001fa\u001fb\u001fc");
  const board = { us: "2.900", them: "1.500", lead: "+1.400", rows: [{ us: { icon: 5, text: "2.900" }, lead: "+1.800", them: { icon: 7, text: "1.100" } }, { us: null, lead: "", them: { text: "0" } }] };
  assert.equal(encode([], board), "board\u001f2.900\u001f1.500\u001f+1.400\u001f5\u001d2.900\u001d+1.800\u001d1.100\u001d7\u001f\u001d\u001d\u001d0\u001d");
  // Un blocco non puo' spacciarsi per il tabellone.
  assert.equal(encode([{ tone: "board", title: "x" }], { rows: "no" }), "\u001fx");
  assert.ok(encode(Array(50).fill({ title: "x".repeat(9000), lines: Array(50).fill("y".repeat(9000)) })).length < 11000);
});

test("la finestra si apre su richiesta, riceve gli aggiornamenti e si chiude", async () => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  try {
    assert.equal((await call(s.page.url + "overlay")).body, '{"can":true,"state":"off"}');
    const early = s.open();
    await until(() => early.status);
    assert.equal(early.status, 404);
    await s.post({ blocks: [{ title: "spento" }] });
    assert.equal(s.born.length, 0);
    assert.equal(JSON.parse((await s.post({ on: true })).body).state, "opening");
    await s.post({ on: true });
    assert.equal(s.born.length, 1);
    assert.equal(`http://127.0.0.1:${s.born[0].port}/`, s.page.url);
    await s.post({ blocks: [{ title: "Drago", lines: ["già vivo"] }] });
    const w = s.open();
    await until(() => w.lines.length === 1);
    assert.equal(w.lines[0], "\u001fDrago\u001fgià vivo");
    assert.equal(s.over.state, "on");
    await s.post({ blocks: [{ title: "Drago", lines: ["già vivo"] }] });
    await s.post({ blocks: [] });
    await until(() => w.lines.length === 2);
    assert.equal(w.lines[1], "");
    assert.equal(JSON.parse((await s.post({ on: false })).body).state, "off");
    await until(() => w.closed);
    assert.ok(s.born[0].killed);
    assert.deepEqual(s.log, []);
  } finally { s.page.close(); }
});

test("chiusa la pagina, i consigli vecchi non restano sullo schermo", async () => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  try {
    let live;
    await new Promise((ok) => { live = http.get(s.page.url + "live", (res) => { res.resume(); ok(); }); });
    live.on("error", () => {});
    await s.post({ on: true, blocks: [{ title: "Barone" }] });
    const w = s.open();
    await until(() => w.lines.length === 1);
    live.destroy();
    await until(() => w.lines.length === 2);
    assert.deepEqual(w.lines, ["\u001fBarone", ""]);
  } finally { s.page.close(); }
});

test("se Windows blocca la finestra lo si dice, e si puo' riprovare", async () => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  try {
    await s.post({ on: true });
    s.born[0].stdout.emit("data", "script disabilitati \r\n");
    s.born[0].emit("exit");
    assert.equal(JSON.parse((await call(s.page.url + "overlay")).body).state, "error");
    assert.deepEqual(s.log, ["Il riquadro in gioco si è chiuso: script disabilitati"]);
    await s.post({ blocks: [{ title: "x" }] });
    assert.equal(s.born.length, 1);
    await s.post({ on: true });
    assert.equal(s.born.length, 2);
    assert.equal(s.over.state, "opening");
  } finally { s.page.close(); }
});

test("solo la nostra pagina puo' comandare il riquadro", async () => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  try {
    assert.equal((await s.post({ on: true }, { origin: "https://sito-cattivo.it" })).status, 403);
    assert.equal((await s.post({ on: true }, { origin: "null" })).status, 403);
    assert.equal((await s.post({ on: true }, { "content-type": "text/plain" })).status, 403);
    assert.equal((await call(s.page.url + "overlay", { method: "POST", headers: { "content-type": "application/json" }, body: '{"on":true}' })).status, 403);
    assert.equal((await s.post({ on: true }, { host: "sito-cattivo.it" })).status, 403);
    assert.equal((await s.post("{rotto")).status, 400);
    assert.equal((await s.post("null")).status, 400);
    assert.equal((await s.post(JSON.stringify({ on: true, blocks: "x".repeat(30000) }))).status, 400);
    assert.equal((await call(s.page.url + "live", { method: "POST" })).status, 405);
    assert.equal(s.born.length, 0);
  } finally { s.page.close(); }
});

test("i file per Windows sono in ASCII e non toccano il gioco", () => {
  const dir = path.join(__dirname, "../companion");
  // PowerShell 5 legge i file senza BOM nella codifica del PC: un accento si romperebbe.
  for (const f of ["Overlay.cs", "overlay.ps1"]) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), "utf8"), /[^\x00-\x7f]/, f);
  const used = [...fs.readFileSync(path.join(dir, "Overlay.cs"), "utf8").matchAll(/static extern \S+ (\w+)\(/g)].map((m) => m[1]).sort();
  assert.deepEqual(used, ["GetAsyncKeyState", "GetForegroundWindow", "GetWindowRect", "GetWindowTextW", "SetThreadDpiAwarenessContext", "SetWindowPos", "ShowWindow"]);
});
