/*
 * Rifa' tutti i numeri dell'app con le partite che gli si danno. Si lancia quando si
 * scaricano altre partite o esce una patch.
 *
 *     npm run statistiche -- matches.jsonl.gz [altri.jsonl.gz] [--da 16.10] [--a 16.17]
 *                            [--cartella lavoro] [--processi 3] [--solo choice]
 *
 * Servono Python con numpy e msgspec, e la rete per gli oggetti della patch in corso.
 * Ogni passo finito lascia un segno nella cartella di lavoro: se ci si ferma, rilanciando
 * lo stesso comando si riparte da li'. Con altre partite, altre patch o altri testi di
 * Data Dragon si ricomincia da capo da solo. --solo rifa' quel passo e quelli dopo.
 * Alla fine partono i test: se non passano, i file nuovi non vanno tenuti.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, openSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const args = process.argv.slice(2);
const files = [];
const opt = { "--da": "", "--a": "", "--cartella": "lavoro", "--processi": "3", "--solo": "" };
while (args.length) {
  const a = args.shift();
  if (a in opt) opt[a] = args.shift() || "";
  else files.push(resolve(a));
}
const lost = files.filter((f) => !existsSync(f));
if (!files.length || lost.length) {
  console.error(lost.length ? `Non trovo ${lost.join(", ")}` : "Dimmi quali partite leggere: npm run statistiche -- matches.jsonl.gz");
  process.exit(1);
}
const work = resolve(opt["--cartella"]);
const at = (...p) => join(work, ...p);
const N = opt["--processi"];
const python = process.platform === "win32" ? "python" : "python3";
const tool = (name) => join(root, "tools", "stats", name);
mkdirSync(work, { recursive: true });

// Gli oggetti, le rune e i campioni della patch in corso, in italiano.
const DD = "https://ddragon.leagueoflegends.com";
const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };
const [patch] = await json(`${DD}/api/versions.json`);
for (const f of ["item", "runesReforged", "summoner", "champion"]) {
  if (!existsSync(at(`${patch}-${f}.json`))) writeFileSync(at(`${patch}-${f}.json`), JSON.stringify(await json(`${DD}/cdn/${patch}/data/it_IT/${f}.json`)));
}
const dd = (f) => at(`${patch}-${f}.json`);

const run = (cmd, a, { from, to } = {}) => new Promise((done, fail) => {
  const p = spawn(cmd, a, { cwd: root, stdio: [from ? from.stdout : "ignore", to ? openSync(to, "w") : "inherit", "inherit"] });
  // Il tubo e' dei due programmi: se chi legge ha finito, chi scrive deve accorgersene.
  if (from) from.stdout.destroy();
  p.on("error", fail);
  p.on("exit", (code) => (code ? fail(new Error(`${a.join(" ")} si è fermato (${code})`)) : done()));
});
const py = (name, ...a) => run(python, ["-I", tool(name), ...a]);
const node = (...a) => run(process.execPath, a);
// Le partite, lette dagli archivi e passate a chi le estrae.
const feed = async (name, ...a) => {
  const from = spawn(python, ["-I", tool("partite.py"), ...(opt["--da"] ? ["--da", opt["--da"]] : []), ...(opt["--a"] ? ["--a", opt["--a"]] : []), ...files], { stdio: ["ignore", "pipe", "inherit"] });
  const read = new Promise((done, fail) => from.on("exit", (code) => (code ? fail(new Error(`partite.py si è fermato (${code})`)) : done())));
  await Promise.all([run(python, ["-I", tool(name), ...a], { from }), read]);
};
const clean = (dir) => { rmSync(at(dir), { recursive: true, force: true }); mkdirSync(at(dir)); return at(dir); };

const STEPS = [
  ["archive", "la draft: una riga per partita", () => feed("archive.py", clean("tab"), N)],
  ["train", "pesi della draft, danni e probabilità in partita", async () => {
    await py("tables.py", at("tab"));
    await node(tool("train.mjs"), at("tab", "partite.csv"), "--z", at("tab", "z.csv"), "--out", join(root, "js", "stats.js"), "--dove", "in Nord America, livello alto");
    await py("tables.py", at("tab"), "--z", at("tab", "z.csv"));
  }],
  ["story", "acquisti, oro e minion minuto per minuto", () => feed("story.py", clean("storia"), N, dd("item"))],
  ["builds", "oggetti, tempi e jungler", async () => {
    await run(process.execPath, [tool("profile.mjs")], { to: at("profili.json") });
    await py("builds.py", at("storia"), dd("item"), at("profili.json"));
  }],
  ["matchups", "oggetti contro ogni avversario", () => py("matchups.py", at("storia"), dd("item"), at("profili.json"), N)],
  ["openings", "con cosa si parte", () => feed("openings.py", clean("avvii"), N)],
  ["starts", "oggetti di partenza per matchup", () => py("starts.py", at("avvii"), dd("item"), at("profili.json"))],
  ["sync", "nomi, immagini e schede della patch in corso", async () => {
    await node(join(root, "tools", "sync-ddragon.mjs"));
    await node(join(root, "tools", "sync-knowledge.mjs"));
  }],
  ["choice", "quando conviene un oggetto situazionale", () => py("choice.py", at("storia"), dd("item"), at("profili.json"), N)],
  ["lanes", "la corsia, per i recall", () => feed("lanes.py", clean("corsie"), N)],
  ["recall", "quando tornare in base", () => py("recall.py", at("corsie"))],
  ["setup", "rune, incantesimi e abilità", () => feed("setup.py", clean("prepara"), N)],
  ["pages", "pagine di rune e giri del jungler", async () => {
    await py("pages.py", at("prepara", "setup.pkl"), dd("runesReforged"), dd("summoner"), dd("champion"));
    await node(join(root, "tools", "sync-runes.mjs"));
  }],
  ["style", "lo stile di gioco medio", () => feed("style.py", join(root, "js", "style.js"), "12000")],
  ["test", "le prove", () => node("--test").catch(() => {
    console.error("\nLe prove non passano. Con poche partite è normale: campioni e oggetti rari restano senza numeri.\nPer tornare ai file di prima: git checkout js/");
    process.exit(1);
  })],
];
const names = STEPS.map(([n]) => n);
if (opt["--solo"] && !names.includes(opt["--solo"])) { console.error(`I passi sono: ${names.join(", ")}`); process.exit(1); }

// Lo stesso lavoro: stesse partite, stesse patch, stessi oggetti.
const sign = createHash("sha256").update(JSON.stringify([files.map((f) => [f, statSync(f).size, statSync(f).mtimeMs]), opt["--da"], opt["--a"], patch])).digest("hex").slice(0, 12);
const mark = (n) => at(`fatto-${sign}-${n}`);
if (opt["--solo"]) for (const n of names.slice(names.indexOf(opt["--solo"]))) rmSync(mark(n), { force: true });
let fresh = false;
for (const [n, what, go] of STEPS) {
  // Un passo rifatto rifa' anche quelli dopo, che partono dai suoi numeri.
  if (!fresh && existsSync(mark(n)) && n !== "test") { console.log(`già fatto: ${n}`); continue; }
  fresh = true;
  rmSync(mark(n), { force: true });
  const start = Date.now();
  console.log(`\n== ${n}: ${what}`);
  await go();
  writeFileSync(mark(n), "");
  console.log(`== ${n}: ${Math.round((Date.now() - start) / 1000)} secondi`);
}
console.log("\nFinito. Prima di tenere i file nuovi guarda i numeri scritti qui sopra e le differenze in js/.");
