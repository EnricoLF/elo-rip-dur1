const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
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

test("i primi consigli per intero, gli altri in una frase, poi l'acquisto con le icone e il jungler", () => {
  const g = read(1);
  const tips = [
    { id: "down-2", title: "Sono in due a terra", options: ["Torre in mid.", "b", "c"], brief: "2 a terra per 18 s: drago o torre" },
    { id: "buy-3006", title: "Puoi finire Gambali", options: ["x"], brief: "Puoi finire Gambali" },
    { id: "dragon", title: "Drago tra 60 secondi", options: ["Spingete mid.", "altro"], brief: "Drago tra 60 s: spingete mid e bot" },
    { id: "farm-X", title: "di troppo", options: ["y"], brief: "di troppo" },
  ];
  const trip = tripOf(g, { gold: 1000, items: [1055, 3006] });
  const out = O.blocks({ g, tips, trip, jungler: { name: "Lee Sin", text: "top, 12 s fa", seen: true } });
  assert.deepEqual(out[0], { pane: "consigli", tone: "first", title: "Sono in due a terra", lines: ["• Torre in mid.", "• b", "• c"] });
  assert.deepEqual(out[1], { pane: "consigli", tone: "", title: "Drago tra 60 secondi", lines: ["• Spingete mid.", "• altro"] });
  // Dal terzo in poi una frase sola, e nessuno resta fuori.
  assert.deepEqual(out[2], { pane: "consigli", tone: "", title: "di troppo", lines: [] });
  const buy = out[3];
  // Ogni oggetto ha la sua icona: il posto nel foglio, nell'ordine di builds.js.
  const shelf = Object.keys(B.items);
  assert.match(buy.title.text, new RegExp(`^${trip.goal.name}: mancano [\\d.]+$`));
  assert.deepEqual(buy.title.icons.map((n) => shelf[n]), [String(trip.goal.id)]);
  assert.match(buy.lines[0].text, /^Ora: /);
  assert.deepEqual(buy.lines[0].icons.map((n) => shelf[n]), trip.buy.map(String));
  // Perche' proprio quello, l'alternativa e quello che viene dopo: come nella pagina.
  const said = buy.lines.map((l) => l.text ?? l);
  for (const w of trip.goal.why) assert.ok(said.some((t) => t.toLowerCase().startsWith(w.toLowerCase())), w);
  assert.ok(said.some((t) => t.startsWith("In alternativa ")));
  assert.deepEqual(out[4], { pane: "jungler", tone: "alert", title: "Lee Sin: top, 12 s fa", lines: [] });
  assert.equal(out.length, 5);
  // Dove si trova l'ondata: subito dopo i due consigli piu' importanti.
  const surf = O.blocks({ g, tips, trip, wave: "L'ondata viene verso di te" });
  assert.deepEqual(surf.map((b) => b.title.text ?? b.title).slice(0, 4), ["Sono in due a terra", "Drago tra 60 secondi", "L'ondata viene verso di te", "di troppo"]);
  assert.equal(O.blocks({ g, wave: "L'ondata viene verso di te" }).length, 1);
  // Se l'obiettivo e' appena cambiato, si legge perche'.
  assert.ok(O.blocks({ g, trip, note: "Prima era X: ora hai Y" })[0].lines.includes("Prima era X: ora hai Y."));
  // Se il jungler e' gia' il primo consiglio non si ripete, e se non si sa dov'e' si tace.
  const once = O.blocks({ g, tips: [{ id: "jg-300", title: "Lee Sin visto in top", options: ["z"] }], jungler: { name: "Lee Sin", text: "t" } });
  assert.deepEqual(once.map((b) => b.title), ["Lee Sin visto in top"]);
  assert.deepEqual(O.blocks({ g, jungler: { name: "Lee Sin", text: "" } }), []);
  // Il recall c'e' anche quando sarebbe il terzo consiglio.
  const back = O.blocks({ g, tips: [tips[0], tips[2], { id: "back-push-1", title: "Recall", options: [], brief: "Recall: pusha forte prima" }] });
  assert.equal(back[1].title, "Recall");
});

test("ogni riquadro resta corto: la spesa al massimo sedici righe, e nessuna persa per strada", () => {
  // Quante righe prende un testo largo quanto il riquadro, in caratteri e con larghezza 34.
  const rows = (v) => Math.ceil(((v.text ?? v).length + 4 * (v.icons?.length || 0)) / 34);
  for (const [i] of frames.entries()) {
    const g = read(i);
    for (const gold of [300, 1400, 3600]) {
      const trip = tripOf(g, { gold, soon: 90 });
      const { tips } = K.advise({ ...g, me: { ...g.me, gold } }, C.analyze(US, champs), C.analyze(THEM, champs), 0.5, { trip, jungle: K.hunt(g) });
      const out = O.blocks({ g, tips, trip, jungler: { name: "Lee Sin", text: "fiume, lato top, 12 s fa" } });
      const size = {};
      for (const b of out) size[b.pane] = (size[b.pane] || 0) + rows(b.title) + b.lines.reduce((m, l) => m + rows(l), 0);
      assert.ok((size.spesa || 0) <= 16 && Math.max(...Object.values(size)) <= 32, JSON.stringify([size, out]));
      // Quello che si scrive arriva tutto alla finestra: ne' blocchi ne' righe tagliati.
      assert.ok(out.length <= 16 && out.every((b) => b.lines.length <= 9 && b.lines.every((l) => (l.text ?? l).length <= 220)));
    }
  }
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
  // La differenza resta con chi si affronta davvero, e si dice chi e'.
  assert.deepEqual(flat(O.board(g())), ["2.900 +1.800 0", "0 pari 0", "0 pari 1.100", "0 pari 0", "0 -400 400"]);
  assert.deepEqual(O.board(g()).rows.map((r) => r.foe), ["Ahri", "Darius", "LeeSin", null, null]);
  // Uno solo di qua: le altre righe restano senza differenza.
  raw.allPlayers = raw.allPlayers.filter((p) => p.team === "CHAOS" || p.riotIdGameName === "us-mid");
  assert.deepEqual(flat(O.board(g())).slice(0, 2), ["2.900 +1.800 0", "  0"]);
});

test("i numeri si spostano e si ingrandiscono come ha scelto chi gioca", () => {
  const b = O.board(read(1));
  const base = O.tags(b);
  assert.equal(base.length, 18);
  assert.deepEqual(O.tags(null), []);
  // Misure del tabellone vero a 1920x1080: righe ogni 76 punti, centro a x = 0.
  const leads = base.filter((t) => t.x === -58 || t.x === -61);
  assert.deepEqual(leads.map((t) => t.y), [312, 388, 464, 540, 616]);
  const moved = O.tags(b, { x: 30, y: -12, k: 1 });
  assert.deepEqual(moved.map((t, i) => [t.x - base[i].x, t.y - base[i].y, t.w, t.size]), base.map((t) => [30, -12, t.w, t.size]));
  // Piu' grande: si allarga dal centro e dal bordo alto del tabellone.
  const big = O.tags(b, { x: 0, y: 0, k: 1.5 });
  assert.deepEqual([big[0].x, big[0].y, big[0].w, big[0].size], [-843, 254, 174, 27]);
});

/* ---------- dal programma alla finestra ---------- */

const load = async () => ({ ...await import("../companion/server.mjs"), ...await import("../companion/overlay.mjs") });
const call = (url, { method = "GET", headers = {}, body } = {}) => new Promise((ok, no) => {
  const req = http.request(url, { method, headers }, (res) => { let b = ""; res.setEncoding("utf8").on("data", (d) => { b += d; }).on("end", () => ok({ status: res.statusCode, body: b })); });
  req.on("error", no).end(body);
});
const until = async (check) => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail("tempo scaduto"); };
// Al posto di PowerShell: un processo finto, che si puo' far morire.
function stage(serve, overlay, full, solo) {
  const born = [];
  const log = [];
  const launch = (port) => { const p = Object.assign(new EventEmitter(), { port, stdout: Object.assign(new EventEmitter(), { setEncoding() { return this; } }), killed: false, kill() { this.killed = true; this.emit("exit"); } }); born.push(p); return p; };
  const over = overlay({ can: true, launch, log: (t) => log.push(t) });
  return serve({ port: 4420, over, full, solo }).then((page) => {
    const origin = page.url.slice(0, -1);
    const post = (body, headers = {}) => call(page.url + "overlay", { method: "POST", headers: { origin, "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
    // La finestra: legge le righe man mano che arrivano.
    const open = () => { const w = { lines: [], closed: false }; http.get(page.url + "overlay/feed", (res) => { w.status = res.statusCode; let b = ""; res.setEncoding("utf8").on("data", (d) => { b += d; const l = b.split("\n"); b = l.pop(); w.lines.push(...l); }).on("close", () => { w.closed = true; }); }).on("error", () => { w.closed = true; }); return w; };
    return { page, over, born, log, post, open };
  });
}

test("il testo per la finestra sta in una riga, senza caratteri che la rompano", async () => {
  const { encode } = await load();
  assert.equal(encode([{ tone: "first", title: "Drago\u001e è\nvivo", lines: ["a\u001fb", "", "c"] }, { title: "" }, null, { title: "Due" }]), "consigli/first\u001fDrago è vivo\u001fa b\u001fc\u001econsigli/\u001fDue");
  assert.equal(encode("no"), "");
  // Icone e oro sul tabellone.
  assert.equal(encode([{ title: { icons: [12], text: "Compra" }, lines: [{ icons: [], text: "a" }, { icons: [-1, "3", 4, 5], text: "b" }, { icons: ["1\u001e"], text: "c" }, { icons: [3] }] }]), "consigli/\u001f12\u001dCompra\u001fa\u001f4,5\u001db\u001fc");
  const tag = { x: -58, y: 312, w: 64, h: 20, size: 16, ink: 1, icon: 7, text: "+1.800" };
  assert.equal(encode([], [tag, { ...tag, icon: null, text: "0" }]), "tags\u001f-58,312,64,20,16,1,7\u001d+1.800\u001f-58,312,64,20,16,1,-1\u001d0");
  // Numeri storti o enormi: quell'etichetta non parte.
  assert.equal(encode([], [{ ...tag, x: "1,2" }, { ...tag, w: 99999 }, { ...tag, size: 0 }, { ...tag, y: 1.5 }, null, { ...tag, text: "" }]), "");
  // Un blocco non puo' spacciarsi per le etichette.
  assert.equal(encode([{ tone: "tags", title: "x" }], { length: 3 }), "consigli/tags\u001fx");
  assert.equal(encode([{ pane: "tags", title: "x" }, { pane: "a/b", title: "y" }]), "tags/\u001fx\u001econsigli/\u001fy");
  // Un grafico sono solo numeri interi.
  assert.equal(encode([{ pane: "oro", title: "Oro", lines: [{ graph: [0, -300, 1200] }, { graph: [1.5, "2"], text: "a" }] }]), "oro/\u001fOro\u001f\u001c0,-300,1200\u001fa");
  assert.ok(encode(Array(50).fill({ title: "x".repeat(9000), lines: Array(50).fill("y".repeat(9000)) })).length < 36000);
});

test("la minimappa per la finestra: solo posti e numeri sensati", async () => {
  const { encodeMap } = await load();
  const box = { x: 1622, y: 781, s: 290, w: 1920, h: 1080 };
  const grid = "0Zz_-".repeat(80);
  assert.equal(encodeMap({ box, pulses: [{ kind: 0, x: 0.5294, y: 0.52 }, { kind: 9, x: 0, y: 0 }, { kind: 1, x: 2, y: 0 }], frame: true, alarm: 3, heat: { force: 150, grid } }), `\u00031622,781,290,1920,1080\u001e0,529,520\u001e1\u001e3\u001e150,${grid}\u001e`);
  assert.equal(encodeMap({ box, pulses: "no", alarm: -1, heat: { force: 900, grid } }), "\u00031622,781,290,1920,1080\u001e\u001e0\u001e0\u001e\u001e");
  // Chi non si vede piu': faccia, posto, secondi, se e' in base. Quello che non torna si salta.
  const marks = [{ icon: 151, x: 0.6154, y: 0.302, ago: 7.8, home: false }, { icon: 167, x: 0.93, y: 0.07, ago: 9999, home: true }, { icon: -1, x: 0, y: 0, ago: 1 }, { icon: 1, x: 2, y: 0, ago: 1 }, { icon: 1, x: 0, y: 0 }, null];
  assert.equal(encodeMap({ box, marks }).split("\u001e").at(-1), "151,615,302,8,0;167,930,70,5999,1");
  assert.equal(encodeMap({ box, heat: { force: 100, grid: grid + "\n" } }).split("\u001e").at(-2), "");
  for (const b of [null, { ...box, s: 1e6 }, { ...box, x: "1" }, { ...box, w: 0 }]) assert.equal(encodeMap({ box: b }), "\u0003");
});

test("le scelte per la finestra: un tasto della lista e riquadri con un posto", async () => {
  const { encodeSetup } = await load();
  const pane = { id: "oro", label: "Vantaggio\u001f in oro", mode: 2, moved: true, x: 590, y: 150, w: 356 };
  assert.equal(encodeSetup({ key: 46, glow: true, panes: [pane, { ...pane, id: "Oro!" }, { ...pane, mode: 5 }] }), "\u000446,1\u001eoro\u001fVantaggio in oro\u001f2,1,590,150,356");
  // Un tasto fuori lista resta spento: non si guardano le lettere che si scrivono.
  assert.equal(encodeSetup({ key: 65 }), "\u00040,0");
  assert.equal(encodeSetup({ key: "constructor" }), "\u00040,0");
});

test("la finestra si apre su richiesta, riceve gli aggiornamenti e si chiude", async () => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  try {
    assert.match((await call(s.page.url + "overlay")).body, /^\{"can":true,"state":"off","seen":"","why":"","keys":\{/);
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
    assert.equal(w.lines[0], "consigli/\u001fDrago\u001fgià vivo");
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
    assert.deepEqual(w.lines, ["consigli/\u001fBarone", ""]);
  } finally { s.page.close(); }
});

test("un pezzo di schermo si legge solo se la pagina lo chiede, e solo da qui", async () => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  const look = (q = "5000,5000,5000,5000", headers = {}) => fetch(`${s.page.url}overlay/look?${q}`, { headers });
  const give = (q, body, headers = {}) => fetch(`${s.page.url}overlay/picture?${q}`, { method: "POST", body, headers });
  try {
    // Senza la finestra non c'e' niente da leggere.
    assert.equal((await look()).status, 503);
    await s.post({ on: true });
    const w = s.open();
    await until(() => s.over.state === "on");
    const asked = () => w.lines.filter((l) => l[0] === "\u0005").at(-1)?.slice(1);
    const first = look();
    await until(() => asked());
    assert.equal(asked(), "1,5000,5000,5000,5000");
    const px = Buffer.alloc(4 * 2 * 4, 7);
    // Misure che non tornano, o la risposta a un'altra domanda: si buttano.
    assert.equal((await give("1,1920,1080,960,540,9,9", px)).status, 409);
    assert.equal((await give("7,1920,1080,960,540,4,2", px)).status, 409);
    assert.equal((await give("1,1920,1080,960,540,4,2", px, { origin: "https://altro.example" })).status, 403);
    assert.equal((await give("1,1920,1080,960,540,4,2", px)).status, 204);
    const got = await first;
    assert.deepEqual([got.status, got.headers.get("x-at")], [200, "1920,1080,960,540,4,2"]);
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), px);
    // Non chiesta: non serve a nessuno.
    assert.equal((await give("1,1920,1080,960,540,4,2", px)).status, 409);
    // Il gioco non e' davanti: risposta vuota.
    const second = look();
    await until(() => asked().startsWith("2,"));
    assert.equal((await give("2,0,0,0,0,0,0", "")).status, 204);
    assert.equal((await second).status, 204);
    // Un altro sito non puo' guardare, e i numeri strani non arrivano alla finestra.
    assert.equal((await look(undefined, { "sec-fetch-site": "cross-site" })).status, 403);
    for (const q of ["1,2,3", "-1,0,1,1", "0,0,1,99999", "a,b,c,d", ""]) assert.equal((await look(q)).status, 503);
    assert.equal(asked()[0], "2");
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

test("se con Tab non si vede niente, l'app dice perche'", async () => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  const read = async () => JSON.parse((await call(s.page.url + "overlay")).body);
  const why = async () => (await read()).why;
  try {
    await s.post({ on: true });
    const w = s.open();
    await until(() => w.lines.length === 1);
    const out = (d) => s.born[0].stdout.emit("data", d);
    // Una parola puo' arrivare spezzata in due.
    out("!sche");
    assert.equal(await why(), "");
    out("rmo\r\n");
    assert.match(await why(), /schermo intero.*Senza bordi/);
    assert.equal(s.log.length, 1);
    out("!altro Chrome_WidgetWin_1\u0007<b>\r\n");
    assert.match(await why(), /non c'era la finestra della partita\. C'era: Chrome_WidgetWin_1b\.$/);
    out("!altro\r\n");
    assert.match(await why(), /della partita\.$/);
    out("!vuoto\r\n");
    assert.match(await why(), /non ho consigli.*pagina aperta/);
    out("!tasto\r\n");
    assert.match(await why(), /amministratore/);
    out("!vista\r\n");
    // La finestra si e' aperta: se il gioco la copriva, la pagina lo fa capire.
    assert.equal(await why(), "");
    assert.match((await read()).seen, /ho aperto il riquadro.*Senza bordi/);
    assert.equal(s.log.at(-1), (await read()).seen);
    // Queste parole non finiscono nel motivo di una chiusura.
    out("!schermo\r\nerrore vero");
    s.born[0].emit("exit");
    assert.equal(s.log.at(-1), "Il riquadro in gioco si è chiuso: errore vero");
    await s.post({ on: true });
    assert.equal(await why(), "", "riacceso, si riparte da capo");
    assert.equal((await read()).seen, "");
  } finally { s.page.close(); }
});

test("lo schermo intero si legge dalle impostazioni del gioco, prima di giocare", async () => {
  const { serve, overlay, fullScreen } = await load();
  const lol = fs.mkdtempSync(path.join(os.tmpdir(), "lol-"));
  const cfg = path.join(lol, "Config", "game.cfg");
  const files = [path.join(lol, "altrove", "lockfile"), path.join(lol, "lockfile")];
  const set = (n) => fs.writeFileSync(cfg, `[General]\r\nHeight=1080\r\nWindowMode=${n}\r\nWidth=1920\r\n`);
  let s;
  try {
    assert.equal(await fullScreen(files), false, "senza file non si dice niente");
    fs.mkdirSync(path.dirname(cfg));
    for (const [n, full] of [[0, true], [1, false], [2, false]]) { set(n); assert.equal(await fullScreen(files), full, `WindowMode=${n}`); }
    fs.writeFileSync(cfg, "[General]\n; WindowMode=0\nOldWindowMode=0\n");
    assert.equal(await fullScreen(files), false);
    s = await stage(serve, overlay, () => fullScreen(files));
    const read = async () => JSON.parse((await call(s.page.url + "overlay")).body);
    set(0);
    assert.match((await read()).why, /Schermo intero.*Senza bordi/);
    // Cambiata l'impostazione, l'avviso va via senza riaprire niente.
    set(2);
    assert.equal((await read()).why, "");
    // Vale di piu' quello che si e' visto davvero premendo Tab.
    set(0);
    await s.post({ on: true });
    s.born[0].stdout.emit("data", "!altro Notepad\r\n");
    assert.match((await read()).why, /Notepad/);
    s.born[0].stdout.emit("data", "!vista\r\n");
    assert.equal((await read()).why, "");
  } finally { s?.page.close(); fs.rmSync(lol, { recursive: true, force: true }); }
});

test("si vede se Windows non puo' mettere niente sopra lo schermo intero", async () => {
  const { serve, overlay, alone } = await load();
  const asked = [];
  const says = (text) => ({ platform: "win32", read: async (key) => { asked.push(key); return key.startsWith("HKCU") ? text : ""; } });
  const line = (file, value) => `\r\nHKEY_CURRENT_USER\\...\\Layers\r\n    D:\\Riot Games\\League of Legends\\Game\\${file}    REG_SZ    ${value}\r\n\r\n`;
  assert.equal(await alone(says(line("League of Legends.exe", "~ HIGHDPIAWARE DISABLEDXMAXIMIZEDWINDOWEDMODE"))), true);
  assert.deepEqual(asked.map((k) => k.slice(0, 4)), ["HKCU", "HKLM"]);
  assert.equal(await alone(says(line("League of Legends.exe", "~ RUNASADMIN"))), false);
  assert.equal(await alone(says(line("Altro.exe", "~ DISABLEDXMAXIMIZEDWINDOWEDMODE") + line("League of Legends.exe", "~ HIGHDPIAWARE"))), false);
  assert.equal(await alone(says("")), false);
  assert.equal(await alone({ platform: "linux", read: async () => assert.fail("fuori da Windows non si chiede") }), false);

  // La pagina lo dice solo se il gioco e' davvero a schermo intero.
  let [whole, solo] = [true, true];
  const s = await stage(serve, overlay, async () => whole, async () => solo);
  const why = async () => JSON.parse((await call(s.page.url + "overlay")).body).why;
  try {
    assert.match(await why(), /ottimizzazioni a schermo intero.*Senza bordi/);
    solo = false;
    assert.match(await why(), /^Nelle impostazioni.*Schermo intero/);
    [whole, solo] = [false, true];
    assert.equal(await why(), "");
  } finally { s.page.close(); }
});

test("il riquadro si prova senza partita, e poi torna quello di prima", async (t) => {
  const { serve, overlay } = await load();
  const s = await stage(serve, overlay);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const soon = async (check) => { for (let i = 0; i < 2000; i++) { if (check()) return; await new Promise((r) => setImmediate(r)); } assert.fail("tempo scaduto"); };
  try {
    await s.post({ test: true });
    await s.post({ on: true, blocks: [{ title: "Drago" }] });
    const w = s.open();
    await soon(() => w.lines.length === 1);
    await s.post({ test: true });
    await soon(() => w.lines.length === 2);
    assert.match(w.lines[1], /^\u0002consigli\/first\u001fIl riquadro funziona\u001f/);
    // Un consiglio che arriva intanto non cancella la prova.
    await s.post({ blocks: [{ title: "Barone" }] });
    t.mock.timers.tick(4000);
    await soon(() => w.lines.length === 3);
    assert.equal(w.lines[2], "consigli/\u001fBarone");
  } finally { t.mock.timers.reset(); s.page.close(); }
});

test("i bottoni del riquadro si trovano anche prima di giocare", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const link = html.slice(html.indexOf('id="collega"'), html.indexOf('id="squadra"'));
  for (const id of ["glass", "overlay", "trial", "align", "overlayNote"]) assert.ok(link.includes(`id="${id}"`), id);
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
  // Finestre proprie, disegno, lo stato dei tasti e la copia di quello che si vede:
  // niente processi, memoria, clic finti, e niente per nascondersi da chi registra.
  assert.deepEqual(used, ["BitBlt", "CreateCompatibleDC", "CreateDIBSection", "DeleteDC", "DeleteObject", "GetAsyncKeyState", "GetClassNameW", "GetDC", "GetDesktopWindow", "GetForegroundWindow", "GetWindow", "GetWindowLongW", "GetWindowRect", "GetWindowTextW",
    "ReleaseDC", "SHQueryUserNotificationState", "SelectObject", "SetThreadDpiAwarenessContext", "SetWindowLongW", "SetWindowPos", "ShowWindow", "UpdateLayeredWindow"]);
  // Lo schermo si copia in un posto solo, su richiesta e con la partita davanti.
  const code = fs.readFileSync(path.join(dir, "Overlay.cs"), "utf8");
  assert.equal(code.split("BitBlt(").length - 1, 2);
  assert.match(code, /void Glance\(int\[\] ask\)[^]*?if \(IsGame\(top\)[^]*?BitBlt\(/);
});
