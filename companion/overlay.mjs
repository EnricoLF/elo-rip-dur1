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
 * come { icons, text }. tags: le etichette sul tabellone, da js/overlay.js:
 * { x, y, w, h, size, ink, icon, text }. Tutto in una riga sola: 0x1E tra i blocchi,
 * 0x1F tra i campi, 0x1D tra i numeri e il loro testo. Il testo passa dalla pagina:
 * niente caratteri di controllo, lunghezze e numeri entro un limite.
 */
export function encode(blocks, tags = []) {
  const clean = (v, max = 220) => String(v ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, max);
  const list = (v) => (Array.isArray(v) ? v : []);
  const pic = (n) => Number.isInteger(n) && n >= 0 && n < 1000;
  const mark = (v) => { const text = clean(v?.text ?? (typeof v === "object" ? "" : v)); const icons = list(v?.icons).filter(pic).slice(0, 4); return text && icons.length ? `${icons}\u001d${text}` : text; };
  const out = list(blocks).slice(0, 6).filter((b) => b && mark(b.title))
    .map((b) => [b.tone === "tags" ? "" : clean(b.tone, 20), mark(b.title), ...list(b.lines).slice(0, 4).map(mark).filter(Boolean)].join("\u001f"));
  const good = (t) => t && [t.x, t.y, t.w, t.h, t.size, t.ink].every((n) => Number.isInteger(n) && Math.abs(n) <= 4000) && t.w > 0 && t.w <= 600 && t.h > 0 && t.h <= 200 && t.size > 0 && t.size <= 100 && clean(t.text);
  const labels = list(tags).filter(good).slice(0, 20).map((t) => `${[t.x, t.y, t.w, t.h, t.size, t.ink, pic(t.icon) ? t.icon : -1]}\u001d${clean(t.text, 14)}`);
  if (labels.length) out.push(["tags", ...labels].join("\u001f"));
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
    show(blocks, tags) {
      const next = encode(blocks, tags);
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
