/*
 * Scarica da Data Dragon (Riot) le icone di rune, incantesimi e frammenti, in un
 * foglio unico: assets/runes.webp, nell'ordine di js/runes.js (rami, rune,
 * frammenti, incantesimi).
 *
 *   node tools/sync-runes.mjs
 *
 * Da rifare dopo tools/stats/pages.py. Per convertire le immagini serve ffmpeg.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CDN = "https://ddragon.leagueoflegends.com/cdn";
const root = fileURLToPath(new URL("..", import.meta.url));
const R = createRequire(import.meta.url)("../js/runes.js");
const get = async (url, as) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r[as](); };
const trees = await get(`${CDN}/${R.meta.version}/data/it_IT/runesReforged.json`, "json");
const { data } = await get(`${CDN}/${R.meta.version}/data/it_IT/summoner.json`, "json");

const SHARD = { 5008: "AdaptiveForce", 5005: "AttackSpeed", 5007: "CDRScaling", 5001: "HealthScaling", 5011: "HealthPlus", 5010: "MovementSpeed", 5013: "Tenacity" };
const file = new Map(trees.flatMap((t) => [[t.id, t.icon], ...t.slots.flatMap((s) => s.runes.map((r) => [r.id, r.icon]))]));
const url = [
  ...[...Object.keys(R.styles), ...Object.keys(R.runes)].map((id) => `${CDN}/img/${file.get(+id)}`),
  ...Object.keys(R.shards).map((id) => `${CDN}/img/perk-images/StatMods/StatMods${SHARD[id]}Icon.png`),
  ...Object.keys(R.spells).map((id) => `${CDN}/${R.meta.version}/img/spell/${Object.values(data).find((s) => s.key === id).id}.png`),
];
const tmp = mkdtempSync(join(tmpdir(), "rune-"));
const pic = (i) => join(tmp, `r-${String(i).padStart(3, "0")}.png`);
for (const [i, u] of url.entries()) writeFileSync(pic(i), Buffer.from(await get(u, "arrayBuffer")));
// Grandezze e formati diversi: prima tutte uguali, poi nel foglio.
for (let i = 0; i < url.length; i++) execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", pic(i), "-vf", "scale=48:48,format=rgba", join(tmp, `s-${String(i).padStart(3, "0")}.png`)]);
const COLS = 14;
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(tmp, "s-%03d.png"), "-vf", `tile=${COLS}x${Math.ceil(url.length / COLS)}:color=0x00000000`, "-frames:v", "1", "-c:v", "libwebp", "-quality", "82", join(root, "assets/runes.webp")]);
rmSync(tmp, { recursive: true });
console.log(`${url.length} icone in assets/runes.webp`);
