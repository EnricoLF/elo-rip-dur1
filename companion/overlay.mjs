/*
 * I riquadri sopra il gioco, visti dal programma: li apre, gli passa cosa mostrare
 * e li chiude. Le finestre vere sono in Overlay.cs, solo per Windows.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("overlay.ps1", import.meta.url));

// Con il percorso intero, cosi' nessun altro "powershell" puo' mettersi in mezzo.
// -File e non -Command: lo stesso file che si legge qui e' quello che gira.
function windows(port) {
  const exe = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return spawn(exe, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, String(port)], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
}

/*
 * blocks: [{ pane, tone, title, lines }], con titolo e righe scritti come testo,
 * oppure come { icons, text } o { graph: [numeri] }. pane: in quale riquadro va.
 * tags: le etichette sul tabellone, da js/overlay.js: { x, y, w, h, size, ink, icon,
 * text }. Tutto in una riga sola: 0x1E tra i blocchi, 0x1F tra i campi, 0x1D tra i
 * numeri e il loro testo, 0x1C davanti a un grafico. Il testo passa dalla pagina:
 * niente caratteri di controllo, lunghezze e numeri entro un limite.
 */
const clean = (v, max = 220) => String(v ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, max);
const list = (v) => (Array.isArray(v) ? v : []);
const word = (v) => (typeof v === "string" && /^[a-z]{1,20}$/.test(v) ? v : "");
const between = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
export function encode(blocks, tags = []) {
  // Da mille in su sono le facce dei campioni, sotto gli oggetti.
  const pic = (n) => between(n, 0, 1999);
  const mark = (v) => {
    const graph = list(v?.graph).filter((n) => between(n, -99999, 99999)).slice(-120);
    if (graph.length > 1) return `\u001c${graph}`;
    const text = clean(v?.text ?? (typeof v === "object" ? "" : v));
    const icons = list(v?.icons).filter(pic).slice(0, 6);
    return text && icons.length ? `${icons}\u001d${text}` : text;
  };
  const out = list(blocks).slice(0, 16).filter((b) => b && mark(b.title))
    .map((b) => [`${word(b.pane) || "consigli"}/${word(b.tone)}`, mark(b.title), ...list(b.lines).slice(0, 9).map(mark).filter(Boolean)].join("\u001f"));
  const good = (t) => t && [t.x, t.y, t.w, t.h, t.size, t.ink].every((n) => between(n, -4000, 4000)) && t.w > 0 && t.w <= 600 && t.h > 0 && t.h <= 200 && t.size > 0 && t.size <= 100 && clean(t.text);
  const labels = list(tags).filter(good).slice(0, 20).map((t) => `${[t.x, t.y, t.w, t.h, t.size, t.ink, between(t.icon, 0, 999) ? t.icon : -1]}\u001d${clean(t.text, 14)}`);
  if (labels.length) out.push(["tags", ...labels].join("\u001f"));
  return out.join("\u001e");
}

/*
 * La minimappa: { box: { x, y, s, w, h }, pulses: [{ kind, x, y }], frame, alarm,
 * marks: [{ icon, x, y, ago, home }], heat: { force, grid } }. box e' nello schermo condiviso, grande w x h; x e y dei
 * segnali vanno da 0 a 1; kind 0 pericolo, 1 roaming, 2 jungler; alarm cresce a ogni
 * pericolo nuovo; marks: chi non si vede piu', con i secondi passati, home se e' in
 * base; grid sono i caratteri di js/heat.js, un quadrato per riga.
 */
export function encodeMap(m) {
  const b = m?.box;
  if (!b || ![b.x, b.y].every((n) => between(n, -100, 20000)) || !between(b.s, 20, 8000) || ![b.w, b.h].every((n) => between(n, 200, 20000))) return "\u0003";
  const pulses = list(m.pulses).filter((p) => p && between(p.kind, 0, 2) && [p.x, p.y].every((v) => v >= 0 && v <= 1)).slice(0, 5).map((p) => `${p.kind},${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`);
  const marks = list(m.marks).filter((p) => p && between(p.icon, 0, 999) && [p.x, p.y].every((v) => v >= 0 && v <= 1) && p.ago >= 0).slice(0, 5)
    .map((p) => [p.icon, Math.round(p.x * 1000), Math.round(p.y * 1000), Math.min(5999, Math.round(p.ago)), p.home ? 1 : 0].join());
  const h = m.heat;
  const heat = h && between(h.force, 1, 400) && /^[\w-]{16,900}$/.test(h.grid) ? `${h.force},${h.grid}` : "";
  return "\u0003" + [`${b.x},${b.y},${b.s},${b.w},${b.h}`, pulses.join(";"), m.frame ? 1 : 0, between(m.alarm, 0, 1e6) ? m.alarm : 0, heat, marks.join(";")].join("\u001e");
}

/*
 * Le scelte di chi gioca: { key, glow, panes: [{ id, label, mode, moved, x, y, w }] }.
 * key: il tasto del coach per Windows, tra quelli di KEYS; glow: il bordo rosso.
 */
export const KEYS = { 0: "Nessuno", 46: "Canc", 45: "Ins", 36: "Inizio", 35: "Fine", 20: "Bloc Maiusc", 119: "F8", 120: "F9", 121: "F10", 5: "Mouse, tasto indietro", 6: "Mouse, tasto avanti" };
export function encodeSetup(c) {
  const key = Object.hasOwn(KEYS, c?.key) ? +c.key : 0;
  const panes = list(c?.panes).slice(0, 12).filter((p) => word(p?.id) && clean(p.label) && between(p.mode, 0, 2))
    .map((p) => [p.id, clean(p.label, 40), [p.mode, p.moved ? 1 : 0, between(p.x, -4000, 4000) ? p.x : 0, between(p.y, -200, 2000) ? p.y : 0, between(p.w, 200, 800) ? p.w : 356]].join("\u001f"));
  return "\u0004" + [`${key},${c?.glow ? 1 : 0}`, ...panes].join("\u001e");
}

// Quello che si vede premendo "Prova il riquadro".
const SAMPLE = [{ tone: "first", title: "Il riquadro funziona", lines: ["In partita i riquadri compaiono da questa parte.", "Questo sparisce da solo tra pochi secondi."] }];
const WHY = {
  schermo: "Ho visto Tab e ho aperto i riquadri, ma il gioco è a schermo intero e può averli coperti. Se non li hai visti, nelle sue impostazioni video scegli Senza bordi.",
  altro: "Ho visto Tab, ma davanti non c'era la finestra della partita.",
  vuoto: "Ho visto Tab, ma non ho consigli da mostrare. Tieni questa pagina aperta, davanti alle altre schede della sua finestra.",
  tasto: "Il gioco è davanti da tre minuti e Tab non mi arriva. Se lo hai premuto, di solito vuol dire che il gioco è aperto come amministratore.",
};
// La finestra sa di essersi aperta, non se il gioco la copre: lo dice solo chi guarda.
const SEEN = "Con Tab ho aperto il riquadro. Se non l'hai visto, lo copriva il gioco: nelle sue impostazioni video scegli Senza bordi.";

// Quello che chi gioca fa sopra il gioco, da passare alla pagina: parola e numeri.
const DEEDS = /^(chiama|ascolta|basta|fatto|modo [a-z]{1,20} [012]|posto [a-z]{1,20} [01] -?\d{1,5} -?\d{1,5} \d{1,4})$/;

/*
 * why: perche' con Tab non si vede niente, o "" se va tutto bene.
 * seen: cosa dire quando in partita Tab ha aperto il riquadro, "" se non e' successo.
 * state: "off", "opening", "on" (la finestra si e' collegata) oppure "error".
 * Dopo un errore non riprova da solo: si riaccende dalla pagina.
 */
export function overlay({ can = process.platform === "win32", launch = windows, log = () => {} } = {}) {
  const feeds = new Set();
  let child = null;
  let state = "off";
  let text = "";
  let map = "";
  let setup = "";
  let why = "";
  let seen = "";
  let trial = null;
  let turn = 0;       // l'ultima richiesta di guardare lo schermo, e chi la aspetta
  let waiting = null;
  const write = (line) => { for (const f of feeds) f.write(line + "\n"); };
  // La finestra scrive "!" e una parola quando si preme Tab. Il resto e' un errore.
  function hear(line) {
    if (!line.startsWith("!")) return line;
    if (DEEDS.test(line.slice(1))) { api.deed(line.slice(1)); return ""; }
    const [word, ...kind] = line.slice(1).split(" ");
    const front = kind.join(" ").replace(/[^\w .:#-]/g, "").slice(0, 40);
    const next = (WHY[word] || "") + (word === "altro" && front ? ` C'era: ${front}.` : "");
    const open = word === "vista" ? SEEN : "";
    if (next !== why || open !== seen) { why = next; seen = open; log(why || seen); }
    return "";
  }
  function answer(n, picture) {
    if (!waiting || n !== turn) return false;
    const { done, timer } = waiting;
    waiting = null;
    clearTimeout(timer);
    done(picture);
    return true;
  }
  function stop() {
    const old = child;
    child = null;
    state = "off";
    text = map = "";
    why = seen = "";
    answer(turn, null);
    clearTimeout(trial);
    trial = null;
    for (const f of feeds) f.end();
    feeds.clear();
    old?.kill();
  }
  function start(port) {
    if (!can || child) return;
    const mine = launch(port);
    let said = "";
    let rest = "";
    child = mine;
    state = "opening";
    why = seen = "";
    const gone = (why) => {
      if (child !== mine) return;
      child = null;
      state = "error";
      log("Il riquadro in gioco si è chiuso" + (why ? ": " + why : "."));
    };
    mine.stdout?.setEncoding("utf8").on("data", (d) => {
      const lines = (rest + d).split(/\r?\n/);
      rest = lines.pop().slice(-300);
      for (const l of lines) said = `${said} ${child === mine ? hear(l) : l}`.trim().slice(-300);
    });
    mine.on("error", (e) => gone(e.message));
    mine.on("exit", () => gone(`${said} ${rest}`.trim()));
  }
  const api = {
    can, start, stop,
    // Chi vuole sapere cosa si fa sopra il gioco mette qui la sua funzione.
    deed: () => {},
    get state() { return state; },
    get why() { return why; },
    get seen() { return seen; },
    // Quattro secondi sullo schermo, senza gioco e senza Tab. Poi torna com'era.
    test() {
      if (state !== "on") return;
      clearTimeout(trial);
      write("\u0002" + encode(SAMPLE));
      trial = setTimeout(() => { trial = null; write(text); }, 4000);
    },
    show(blocks, tags) {
      const next = encode(blocks, tags);
      if (!child || next === text) return;
      text = next;
      if (!trial) write(text);
    },
    // Quello che si vede sulla minimappa cambia piu' in fretta del resto.
    map(m) {
      const next = m ? encodeMap(m) : "\u0003";
      // Se non si e' mai mandata non c'e' niente da togliere.
      if (!child || next === (map || "\u0003")) return;
      map = next;
      write(map);
    },
    /*
     * Un pezzo dello schermo del gioco: r = [x, y, larghezza, altezza] in decimillesimi
     * della finestra. Si fa solo quando la pagina lo chiede, una volta per richiesta.
     * Restituisce { head: [W, H, x, y, w, h], body }, vuoto se il gioco non e' davanti,
     * oppure null se la finestra non risponde.
     */
    look(r) {
      if (!child || state !== "on" || r.length !== 4 || !r.every((n) => between(n, 0, 10000))) return Promise.resolve(null);
      answer(turn, null);
      turn = (turn % 1e6) + 1;
      const n = turn;
      return new Promise((done) => {
        waiting = { done, timer: setTimeout(() => answer(n, null), 2500) };
        write("\u0005" + [n, ...r]);
      });
    },
    // La risposta della finestra. Vale solo per l'ultima richiesta, e con le misure giuste.
    picture(n, head, body) {
      const [W, H, x, y, w, h] = head;
      const fine = body.length ? head.length === 6 && head.every((v) => between(v, 0, 20000)) && x + w <= W && y + h <= H && body.length === w * h * 4 : true;
      return fine && answer(n, { head, body });
    },
    setup(c) {
      const next = encodeSetup(c);
      if (next === setup) return;
      setup = next;
      write(setup);
    },
    // La finestra chiede cosa mostrare e resta in ascolto.
    feed(res) {
      if (!child) { res.writeHead(404).end(); return; }
      state = "on";
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      for (const line of [setup, map]) if (line) res.write(line + "\n");
      res.write(text + "\n");
      feeds.add(res);
      res.on("close", () => feeds.delete(res));
    },
  };
  return api;
}
