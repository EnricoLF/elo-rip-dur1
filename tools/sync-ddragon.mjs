/*
 * Scarica da Data Dragon (Riot) titoli e immagini dei campioni.
 *
 *   node tools/sync-ddragon.mjs           solo quello che manca
 *   node tools/sync-ddragon.mjs --force   riscarica tutto
 *
 * Scrive js/ddragon.js e le immagini in assets/ (icons, tiles, loading).
 * Per convertire le immagini serve ffmpeg.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const { CHAMPIONS } = createRequire(import.meta.url)("../js/champions.js");
const CDN = "https://ddragon.leagueoflegends.com";
const force = process.argv.includes("--force");

async function get(url, as) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res[as]();
    } catch (e) {
      if (attempt === 4 || /^4/.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

const [version] = await get(`${CDN}/api/versions.json`, "json");
const { data } = await get(`${CDN}/cdn/${version}/data/it_IT/champion.json`, "json");
const list = Object.values(data).sort((a, b) => a.id.localeCompare(b.id));
console.log(`Patch ${version}, ${list.length} campioni`);

// L'elenco dei ruoli e quello ufficiale devono coincidere.
const known = new Set(CHAMPIONS.map((c) => c.id));
const missing = list.filter((c) => !known.has(c.id));
const extra = [...known].filter((id) => !data[id]);
for (const c of missing) console.warn(`Manca in js/champions.js: ${c.id} (${c.name}, ${c.tags.join("/")})`);
for (const id of extra) console.warn(`In js/champions.js ma non su Data Dragon: ${id}`);

// Alcuni file di Riot hanno il nome vecchio, con maiuscole diverse dall'id.
const OLD_NAME = { Fiddlesticks: "FiddleSticks" };
const tile = (id) => `${CDN}/cdn/img/champion/tiles/${OLD_NAME[id] || id}_0.jpg`;

const KINDS = [
  // I ritagli tolgono il bordo nero sfumato delle immagini originali.
  { dir: "assets/icons", url: (id) => `${CDN}/cdn/${version}/img/champion/${id}.png`, filter: "crop=108:108", quality: 82 },
  { dir: "assets/tiles", url: tile, filter: "scale=256:256", quality: 74 },
  { dir: "assets/loading", url: (id) => `${CDN}/cdn/img/champion/loading/${id}_0.jpg`, filter: "crop=iw-20:ih-20", quality: 80 },
];
const tmp = await mkdtemp(join(tmpdir(), "ddragon-"));
const jobs = [];
for (const k of KINDS) {
  await mkdir(join(root, k.dir), { recursive: true });
  for (const c of list) {
    const file = join(root, k.dir, `${c.id}.webp`);
    if (force || !existsSync(file)) jobs.push({ ...k, url: k.url(c.id), file });
  }
}
let done = 0;
async function worker(n) {
  const raw = join(tmp, `raw-${n}`);
  for (let job; (job = jobs.pop()); done++) {
    await writeFile(raw, Buffer.from(await get(job.url, "arrayBuffer")));
    await run("ffmpeg", ["-loglevel", "error", "-y", "-i", raw, "-vf", job.filter, "-c:v", "libwebp", "-quality", String(job.quality), "-compression_level", "6", job.file]);
  }
}
await Promise.all(Array.from({ length: 8 }, (_, n) => worker(n)));
await rm(tmp, { recursive: true });
console.log(`${done} immagini scaricate`);

const titles = Object.fromEntries(list.map((c) => [c.id, c.title]));
await writeFile(join(root, "js/ddragon.js"),
  "// Generato da tools/sync-ddragon.mjs: non modificare a mano.\n" +
  `window.EloDdragon = ${JSON.stringify({ version, local: true, titles }, null, 1)};\n`);
