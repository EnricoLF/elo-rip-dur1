/*
 * Da testo ad audio per Discord. La voce e' quella del sistema: su Windows le voci
 * gia' installate (parla.ps1), altrove espeak-ng. Niente viene mandato in rete.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RATE = 48000;

// Un WAV a 16 bit diventa quello che vuole Discord: 48 kHz, due canali, 16 bit.
export function pcm(wav) {
  if (wav.length < 12 || wav.toString("latin1", 0, 4) !== "RIFF" || wav.toString("latin1", 8, 12) !== "WAVE") throw new Error("audio non riconosciuto");
  let fmt = null;
  let data = null;
  for (let i = 12; i + 8 <= wav.length && !data;) {
    const id = wav.toString("latin1", i, i + 4);
    // Chi scrive al volo non sa ancora la lunghezza e ci mette un numero enorme.
    const size = Math.min(wav.readUInt32LE(i + 4), wav.length - i - 8);
    if (id === "fmt " && size >= 16) fmt = { kind: wav.readUInt16LE(i + 8), channels: wav.readUInt16LE(i + 10), rate: wav.readUInt32LE(i + 12), bits: wav.readUInt16LE(i + 22) };
    if (id === "data") data = wav.subarray(i + 8, i + 8 + size);
    i += 8 + size + (size % 2);
  }
  if (!fmt || !data || fmt.bits !== 16 || ![1, 0xfffe].includes(fmt.kind) || ![1, 2].includes(fmt.channels) || !fmt.rate) throw new Error("audio non riconosciuto");
  const step = fmt.channels * 2;
  const n = Math.floor(data.length / step);
  if (!n) return Buffer.alloc(0);
  const at = (i, c) => data.readInt16LE(Math.min(i, n - 1) * step + (fmt.channels === 2 ? c * 2 : 0));
  const total = Math.floor((n * RATE) / fmt.rate);
  const out = Buffer.alloc(total * 4);
  for (let i = 0; i < total; i++) {
    const x = (i * fmt.rate) / RATE;
    const k = Math.floor(x);
    for (const c of [0, 1]) out.writeInt16LE(Math.round(at(k, c) + (at(k + 1, c) - at(k, c)) * (x - k)), i * 4 + c * 2);
  }
  return out;
}

function command() {
  if (process.platform === "win32") {
    const exe = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    return [exe, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", fileURLToPath(new URL("parla.ps1", import.meta.url))]];
  }
  return ["espeak-ng", ["-v", "it", "-s", "165", "--stdin", "--stdout"]];
}

// Il testo passa da stdin, mai nella riga di comando.
export function say(text, [exe, args] = command()) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    const out = [];
    let err = "";
    const slow = setTimeout(() => child.kill(), 15000);
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.setEncoding("utf8").on("data", (d) => { err = (err + d).slice(-300); });
    child.on("error", (e) => { clearTimeout(slow); reject(e); });
    child.on("close", () => {
      clearTimeout(slow);
      try { resolve(pcm(Buffer.concat(out))); } catch (e) { reject(new Error(err.trim() || e.message)); }
    });
    child.stdin.on("error", () => { /* gia' chiuso: lo dice "close" */ });
    child.stdin.end(text, "utf8");
  });
}
