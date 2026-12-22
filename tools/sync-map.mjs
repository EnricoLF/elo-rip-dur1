/*
 * Quello che serve per riconoscere i campioni sulla minimappa, dai file del
 * gioco pubblicati da CommunityDragon:
 *   assets/minimap.webp   le icone tonde, in fila per colonne
 *   assets/map11.webp     la mappa vuota
 *   js/mapicons.js        a chi appartiene ogni icona
 * Il gioco usa la stessa icona per tutte le skin (campo iconCircle).
 * Serve ffmpeg. Uso: node tools/sync-map.mjs
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const GAME = "https://raw.communitydragon.org/latest/game";
const COLS = 16;
const SIZE = 48;
const { CHAMPIONS } = createRequire(import.meta.url)("../js/champions.js");
// Chi si trasforma cambia icona: queste vanno riconosciute come lo stesso campione.
const FORMS = { Elise: ["elisespider"], Nidalee: ["nidaleecougar"], Gnar: ["gnarbig"], Shyvana: ["shyvanadragon"], Quinn: ["quinnvalor"] };
const EXTRA = { Kayn: ["assets/characters/kayn/hud/kayn_ass_circle.png", "assets/characters/kayn/hud/kayn_slay_circle.png"] };

async function get(path, as) {
  for (let left = 3; ; left--) {
    const res = await fetch(`${GAME}/${path}`).catch(() => null);
    if (res?.ok) return as === "text" ? res.text() : Buffer.from(await res.arrayBuffer());
    if (res?.status === 404 || !left) throw new Error(`${path}: ${res?.status ?? "rete"}`);
  }
}
async function circle(character) {
  const skin = await get(`data/characters/${character}/skins/skin0.bin.json`, "text");
  const path = /"iconCircle":\s*"([^"]+)"/i.exec(skin)?.[1];
  if (!path) throw new Error(`${character}: nessuna icona`);
  return path.toLowerCase().replace(/\.(tex|dds)$/, ".png");
}

const jobs = CHAMPIONS.flatMap(({ id }) => [id.toLowerCase(), ...(FORMS[id] || [])].map((character) => ({ id, character }))
  .concat((EXTRA[id] || []).map((path) => ({ id, path }))));
const tmp = await mkdtemp(join(tmpdir(), "minimap-"));
let at = 0;
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let i; (i = at++) < jobs.length;) {
    const job = jobs[i];
    try {
      job.path ||= await circle(job.character);
      job.image = await get(job.path);
    } catch (e) { console.log("saltata:", e.message); }
  }
}));
// Le trasformazioni con la stessa icona del campione non aggiungono niente.
const seen = new Set();
const icons = jobs.filter((j) => j.image && !seen.has(j.id + j.path) && seen.add(j.id + j.path));
await Promise.all(icons.map((j, i) => writeFile(join(tmp, `i-${String(i).padStart(3, "0")}.png`), j.image)));
const rows = Math.ceil(icons.length / COLS);
await run("ffmpeg", ["-loglevel", "error", "-y", "-i", join(tmp, "i-%03d.png"), "-vf", `scale=${SIZE}:${SIZE}:flags=area,format=rgba,tile=${COLS}x${rows}`,
  "-frames:v", "1", "-c:v", "libwebp", "-quality", "90", "-compression_level", "6", join(root, "assets/minimap.webp")]);
await writeFile(join(tmp, "map.png"), await get("assets/maps/info/map11/2dlevelminimap_base_baron1.png"));
await run("ffmpeg", ["-loglevel", "error", "-y", "-i", join(tmp, "map.png"), "-vf", "scale=256:256:flags=area", "-c:v", "libwebp", "-quality", "85", join(root, "assets/map11.webp")]);
await rm(tmp, { recursive: true });

const of = {};
icons.forEach((j, i) => (of[j.id] ||= []).push(i));
await writeFile(join(root, "js/mapicons.js"), `// Generato da tools/sync-map.mjs: non modificare a mano.
(function (root) {
  const D = ${JSON.stringify({ size: SIZE, cols: COLS, rows, of })};
  if (typeof module !== "undefined") module.exports = D;
  else root.EloMapIcons = D;
})(typeof self !== "undefined" ? self : this);
`);
console.log(`${icons.length} icone per ${Object.keys(of).length} campioni`, CHAMPIONS.filter((c) => !of[c.id]).map((c) => c.id));
