const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

/*
 * js/sight.js in una pagina finta: quanto basta per accendere, spegnere e
 * guardare cosa resta visibile. Il tempo lo muove il test.
 */
function page() {
  const el = (tag, props = {}, ...kids) => {
    const node = { tag, hidden: false, kids: [], setAttribute() {}, append(...k) { for (const x of k) { this.kids.push(x); if (x && typeof x === "object") x.parentElement = this; } }, replaceChildren(...k) { this.kids = []; this.append(...k); }, ...props };
    node.append(...kids);
    return node;
  };
  const body = el("body");
  const timers = new Map();
  const log = { tracks: [], workers: [] };
  let n = 0;
  const window = {
    EloEye: require("../js/eye.js"),
    EloWave: require("../js/wave.js"),
    EloApp: { $: () => null, el, champs: new Map([["LeeSin", { name: "Lee Sin" }], ["Ahri", { name: "Ahri" }]]) },
    MediaStreamTrackProcessor: class { constructor() { this.readable = {}; } }, OffscreenCanvas: class {},
  };
  class Worker { constructor() { this.sent = []; log.workers.push(this); } postMessage(m) { this.sent.push(m.type); } }
  window.Worker = Worker;
  const getDisplayMedia = async () => {
    const track = { live: true, stop() { this.live = false; }, getSettings: () => ({ width: 1920, height: 1080 }) };
    log.tracks.push(track);
    return { getVideoTracks: () => [track] };
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../js/sight.js"), "utf8"), {
    window, document: { body }, Worker, navigator: { mediaDevices: { getDisplayMedia } }, localStorage: { getItem: () => null },
    MediaStreamTrackProcessor: window.MediaStreamTrackProcessor, clearTimeout: (id) => timers.delete(id), setTimeout: (f, ms) => (timers.set(++n, { f, ms }), n),
  });
  const all = (node, text) => (node.textContent === text ? [node] : (node.kids || []).flatMap((k) => (k && typeof k === "object" ? all(k, text) : [])));
  // Si vede solo se e' nella pagina e nessuno sopra e' nascosto.
  const shown = (text) => all(body, text).some((x) => { for (let y = x; y; y = y.parentElement) if (y.hidden) return false; return true; });
  const press = (text) => [...all(body, text), ...all(window.EloSight.panel, text)][0].onclick();
  const pass = (ms) => { for (const [id, t] of [...timers]) if (t.ms <= ms) { timers.delete(id); t.f(); } };
  const hear = (m) => log.workers[0].onmessage({ data: m });
  return { S: window.EloSight, log, shown, press, pass, hear };
}
const GAME = { rift: true, result: "", blue: true, hunter: { id: "LeeSin" }, us: { players: [{ id: "Ahri" }] }, them: { players: [{ id: "LeeSin" }] } };
const STOP = "Smetti di guardare";

test("finche' lo schermo e' condiviso si puo' sempre smettere, anche a partita finita", async () => {
  const { S, log, shown, press } = page();
  S.wire({ tell() {}, changed() {} });
  S.game(GAME);
  assert.equal(shown(STOP), false);
  await press("Guarda la minimappa");
  // Il pannello della partita qui non e' nella pagina, come a partita finita.
  assert.equal(shown(STOP), true);
  S.game(null);
  assert.equal(shown(STOP), true);
  assert.equal(log.tracks[0].live, true);
  press(STOP);
  assert.deepEqual([shown(STOP), log.tracks[0].live, log.workers[0].sent.at(-1)], [false, false, "stop"]);
});

test("senza una partita da seguire smette da solo dopo cinque minuti", async () => {
  const { S, log, shown, press, pass } = page();
  S.wire({ tell() {}, changed() {} });
  S.game(GAME);
  await press("Guarda la minimappa");
  pass(3600000);
  assert.equal(log.tracks[0].live, true, "durante la partita non si ferma");
  S.game(null);
  pass(4 * 60000);
  assert.equal(log.tracks[0].live, true);
  // Comincia un'altra partita: il conto riparte.
  S.game(GAME);
  pass(3600000);
  assert.equal(log.tracks[0].live, true);
  S.game({ ...GAME, result: "W" });
  pass(5 * 60000);
  assert.deepEqual([log.tracks[0].live, shown(STOP)], [false, false]);
});

test("il jungler si annuncia una volta, anche se la minimappa si perde e si ritrova", async () => {
  const { S, press, hear } = page();
  const said = [];
  S.wire({ tell: (text, urgent) => { if (urgent) said.push(text); }, changed() {} });
  S.game(GAME);
  await press("Guarda la minimappa");
  const see = (say, at) => hear({ type: "seen", id: "LeeSin", at, spot: { x: 0.5, y: 0.5, key: say, say, home: false } });
  see("mid", 1000);
  see("fossa del drago", 9000);
  hear({ type: "gone" });
  // Una lettura saltata chiude e riapre la partita: e' sempre lo stesso avvistamento.
  S.game(null);
  S.game(GAME);
  see("bot", 20000);
  assert.deepEqual(said, ["Lee Sin, mid."]);
  see("top", 50000);
  assert.deepEqual(said, ["Lee Sin, mid.", "Lee Sin, top."]);
});
