/*
 * Il riquadro sopra il gioco, visto dal programma: lo apre, gli passa cosa
 * mostrare e lo chiude. La finestra vera e' in Overlay.cs, solo per Windows.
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
 * blocks: [{ tone, title, lines }], con titolo e righe scritti come testo oppure
 * come { icon, text }. board: { us, them, lead, rows: [{ us, lead, them }] }, l'oro
 * sul tabellone. Tutto in una riga sola: 0x1E tra i blocchi, 0x1F tra i campi, 0x1D
 * dopo il numero dell'icona. Il testo passa dalla pagina: niente caratteri di
 * controllo e lunghezze finite.
 */
export function encode(blocks, board = null) {
  const clean = (v, max = 220) => String(v ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, max);
  const pic = (n) => (Number.isInteger(n) && n >= 0 && n < 1000 ? String(n) : "");
  const mark = (v) => { const text = clean(v?.text ?? (typeof v === "object" ? "" : v)); return text && pic(v?.icon) ? `${pic(v.icon)}\u001d${text}` : text; };
  const out = (Array.isArray(blocks) ? blocks : []).slice(0, 6).filter((b) => b && mark(b.title))
    .map((b) => [b.tone === "board" ? "" : clean(b.tone, 20), mark(b.title), ...(Array.isArray(b.lines) ? b.lines : []).slice(0, 7).map(mark).filter(Boolean)].join("\u001f"));
  if (board && Array.isArray(board.rows)) {
    const n = (v) => clean(v, 12);
    out.push(["board", n(board.us), n(board.them), n(board.lead), ...board.rows.slice(0, 5)
      .map((r) => [pic(r?.us?.icon), n(r?.us?.text), n(r?.lead), n(r?.them?.text), pic(r?.them?.icon)].join("\u001d"))].join("\u001f"));
  }
  return out.join("\u001e");
}

/*
 * state: "off", "opening", "on" (la finestra si e' collegata) oppure "error".
 * Dopo un errore non riprova da solo: si riaccende dalla pagina.
 */
export function overlay({ can = process.platform === "win32", launch = windows, log = () => {} } = {}) {
  const feeds = new Set();
  let child = null;
  let state = "off";
  let text = "";
  function stop() {
    const old = child;
    child = null;
    state = "off";
    text = "";
    for (const f of feeds) f.end();
    feeds.clear();
    old?.kill();
  }
  function start(port) {
    if (!can || child) return;
    const mine = launch(port);
    let said = "";
    child = mine;
    state = "opening";
    const gone = (why) => {
      if (child !== mine) return;
      child = null;
      state = "error";
      log("Il riquadro in gioco si è chiuso" + (why ? ": " + why : "."));
    };
    mine.stdout?.setEncoding("utf8").on("data", (d) => { said = (said + d).slice(-300); });
    mine.on("error", (e) => gone(e.message));
    mine.on("exit", () => gone(said.trim()));
  }
  return {
    can, start, stop,
    get state() { return state; },
    show(blocks, board) {
      const next = encode(blocks, board);
      if (!child || next === text) return;
      text = next;
      for (const f of feeds) f.write(text + "\n");
    },
    // La finestra chiede cosa mostrare e resta in ascolto.
    feed(res) {
      if (!child) { res.writeHead(404).end(); return; }
      state = "on";
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.write(text + "\n");
      feeds.add(res);
      res.on("close", () => feeds.delete(res));
    },
  };
}
