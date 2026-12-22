/*
 * Prova del bot senza Discord: un sostituto finto su questo PC fa da server, da canale
 * vocale e da utente che scrive i comandi. L'audio che arriva viene decifrato,
 * decodificato e confrontato con quello mandato. Serve openssl.
 *
 *     npm run prova
 *
 * Non copre la crittografia da utente a utente (DAVE) che usa Discord vero.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createDecipheriv, randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

// Il canale vocale vuole https: un certificato per localhost, usa e getta.
if (!process.env.ELO_PROVA) {
  const dir = mkdtempSync(join(tmpdir(), "elo-prova-"));
  const [key, crt] = [join(dir, "k.pem"), join(dir, "c.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", key, "-out", crt], { stdio: "ignore" });
  const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: "inherit", env: { ...process.env, ELO_PROVA: dir, NODE_EXTRA_CA_CERTS: crt } });
  rmSync(dir, { recursive: true });
  process.exit(run.status ?? 1);
}

const require = createRequire(import.meta.url);
const { WebSocketServer } = createRequire(require.resolve("@discordjs/voice"))("ws");
const OpusScript = require("opusscript");
const { start } = await import("./bot.mjs");
const { RATE } = await import("./audio.mjs");
const { serve } = await import("../companion/server.mjs");

const [APP, BOT, GUILD, ROOM, ROOM2, USER, OWNER] = ["100000000000000001", "100000000000000001", "200000000000000001", "300000000000000001", "300000000000000002", "400000000000000001", "400000000000000002"];
const listenOn = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s.address().port)));
const until = async (what, fn, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(20)) { const v = await fn(); if (v) return v; } throw new Error("mai successo: " + what); };

/* ---------- Discord finto ---------- */

const seen = { commands: null, replies: [], rooms: [], tokens: [], other: [] };
let gateway = null;
let seq = 0;
const send = (t, d) => gateway.send(JSON.stringify({ op: 0, t, s: ++seq, d }));

const api = http.createServer(async (req, res) => {
  let body = "";
  for await (const d of req) body += d;
  const path = decodeURIComponent(req.url.replace(/^\/api\/v\d+/, "").replace(/\?.*/, ""));
  const json = (v, code = 200) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(v));
  if (path === "/gateway/bot") {
    if (req.headers.authorization !== "Bot buono") return json({ message: "401: Unauthorized", code: 0 }, 401);
    return json({ url: `ws://127.0.0.1:${api.address().port}`, shards: 1, session_start_limit: { total: 1000, remaining: 999, reset_after: 1, max_concurrency: 1 } });
  }
  if (path === `/applications/${APP}/guilds/${GUILD}/commands`) { seen.commands = JSON.parse(body); return json(seen.commands.map((c, i) => ({ ...c, id: String(500000000000000001n + BigInt(i)), application_id: APP, guild_id: GUILD, version: "1", type: 1, default_member_permissions: null }))); }
  if (/\/callback$/.test(path)) return res.writeHead(204).end();
  if (/^\/webhooks\/.+\/messages\/@original$/.test(path)) { seen.replies.push(JSON.parse(body).content); return json({ id: "1", channel_id: ROOM, content: "", author: { id: BOT, username: "elo" }, timestamp: new Date().toISOString(), edited_timestamp: null, attachments: [], embeds: [], mentions: [], mention_roles: [], type: 0, flags: 64, components: [] }); }
  seen.other.push(`${req.method} ${path}`);
  json({}, 404);
});
new WebSocketServer({ server: api }).on("connection", (ws) => {
  gateway = ws;
  ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 41250 } }));
  ws.on("message", (m) => {
    const { op, d } = JSON.parse(m);
    if (op === 1) ws.send(JSON.stringify({ op: 11 }));
    if (op === 2) {
      seen.tokens.push(d.token);
      seen.intents = d.intents;
      send("READY", { v: 10, user: { id: BOT, username: "elo", discriminator: "0", bot: true, avatar: null }, guilds: [{ id: GUILD, unavailable: true }], session_id: "s", resume_gateway_url: `ws://127.0.0.1:${api.address().port}`, application: { id: APP, flags: 0 } });
      const room = (id, name) => ({ id, type: 2, name, position: 0, permission_overwrites: [], bitrate: 64000, user_limit: 0, parent_id: null });
      send("GUILD_CREATE", { id: GUILD, name: "Squadra", owner_id: OWNER, unavailable: false, member_count: 2, roles: [{ id: GUILD, name: "@everyone", permissions: String((1n << 10n) | (1n << 20n) | (1n << 21n)), position: 0, color: 0, hoist: false, managed: false, mentionable: false }],
        channels: [room(ROOM, "Generale"), room(ROOM2, "Altro")], members: [member(BOT, "elo", true), member(USER, "amico")], voice_states: [], presences: [], threads: [], emojis: [], stickers: [], stage_instances: [], guild_scheduled_events: [], features: [], joined_at: new Date().toISOString(), system_channel_flags: 0, premium_tier: 0, nsfw_level: 0, verification_level: 0, preferred_locale: "it" });
    }
    if (op === 4) {
      seen.rooms.push(d.channel_id);
      send("VOICE_STATE_UPDATE", { ...state(BOT, d.channel_id), session_id: "voce" });
      if (d.channel_id) send("VOICE_SERVER_UPDATE", { token: "t", guild_id: GUILD, endpoint: `localhost:${voiceHttp.address().port}` });
    }
  });
});
const member = (id, username, bot = false) => ({ user: { id, username, discriminator: "0", avatar: null, bot }, roles: [], joined_at: new Date().toISOString(), deaf: false, mute: false, flags: 0 });
const state = (id, channel_id) => ({ guild_id: GUILD, channel_id, user_id: id, session_id: "x" + id, deaf: false, mute: false, self_deaf: false, self_mute: false, self_video: false, suppress: false, request_to_speak_timestamp: null, member: member(id, id === BOT ? "elo" : "amico", id === BOT) });
const command = (name) => send("INTERACTION_CREATE", { id: String(600000000000000000n + BigInt(++seq)), application_id: APP, type: 2, data: { id: "500000000000000001", name, type: 1 }, guild_id: GUILD, channel_id: ROOM, channel: { id: ROOM, type: 2 }, member: { ...member(USER, "amico"), permissions: "8" }, token: "gettone", version: 1, locale: "it", guild_locale: "it", entitlements: [], authorizing_integration_owners: {}, context: 0, app_permissions: "8", attachment_size_limit: 1 });

// Il canale vocale: accoglie, da' una chiave, riceve i pacchetti e li apre.
const dir = process.env.ELO_PROVA;
const voiceHttp = https.createServer({ key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")) });
const secret = randomBytes(32);
const udp = createSocket("udp4");
const opus = new OpusScript(RATE, 2, OpusScript.Application.AUDIO);
let heard = [];
new WebSocketServer({ server: voiceHttp }).on("connection", (ws) => {
  const out = (op, d) => ws.send(JSON.stringify({ op, d }));
  out(8, { heartbeat_interval: 13750, v: 8 });
  ws.on("message", (m, binary) => {
    if (binary) return;
    const { op, d } = JSON.parse(m);
    if (op === 0) out(2, { ssrc: 77, ip: "127.0.0.1", port: udp.address().port, modes: ["aead_aes256_gcm_rtpsize", "aead_xchacha20_poly1305_rtpsize"] });
    if (op === 1) out(4, { mode: d.data.mode, secret_key: [...secret], dave_protocol_version: 0 });
    if (op === 3) out(6, { t: d.t });
  });
});
udp.on("message", (m, from) => {
  if (m.length === 74 && m.readUInt16BE(0) === 1) {
    const back = Buffer.alloc(74);
    back.writeUInt16BE(2, 0);
    back.writeUInt16BE(70, 2);
    back.write(from.address, 8);
    back.writeUInt16BE(from.port, 72);
    udp.send(back, from.port, from.address);
    return;
  }
  if (m.length < 40) return;
  const nonce = Buffer.alloc(12);
  m.copy(nonce, 0, m.length - 4);
  const lock = createDecipheriv("aes-256-gcm", secret, nonce);
  lock.setAAD(m.subarray(0, 12));
  lock.setAuthTag(m.subarray(m.length - 20, m.length - 4));
  const frame = Buffer.concat([lock.update(m.subarray(12, m.length - 20)), lock.final()]);
  if (frame.length > 3) heard.push(Buffer.from(opus.decode(frame)));
});

/* ---------- la prova ---------- */

// Al posto della voce, una nota diversa per ogni frase: cosi' si riconosce.
const asked = [];
const NOTES = [["Prova", 440], ["Ci sono", 520], ["Sono in tre", 880], ["Drago", 660], ["Barone", 330]];
const tone = (hz, secs = 0.6) => { const b = Buffer.alloc(RATE * secs * 4); for (let i = 0; i < RATE * secs; i++) { const v = Math.round(9000 * Math.sin((2 * Math.PI * hz * i) / RATE)); b.writeInt16LE(v, i * 4); b.writeInt16LE(v, i * 4 + 2); } return b; };
const voice = async (text) => { asked.push(text); return tone(NOTES.find(([s]) => text.startsWith(s))[1], text.startsWith("Barone") ? 6 : 0.6); };
const pitch = () => {
  const all = Buffer.concat(heard);
  const left = Array.from({ length: Math.floor(all.length / 4) }, (_, i) => all.readInt16LE(i * 4)).slice(4800);
  let turns = 0;
  for (let i = 1; i < left.length; i++) if (left[i - 1] < 0 && left[i] >= 0) turns++;
  return (turns * RATE) / left.length;
};
const quiet = async () => { let n = -1; await until("silenzio", async () => { const same = heard.length === n && n > 0; n = heard.length; await sleep(150); return same; }, 9000); };
const hears = async (hz, what) => { await quiet(); const got = pitch(); assert.ok(Math.abs(got - hz) < hz * 0.04, `${what}: attesa una nota a ${hz} Hz, sentita a ${got.toFixed(0)}`); console.log(`ok  ${what} (${heard.length} pacchetti, ${got.toFixed(0)} Hz)`); heard = []; };

await listenOn(api);
await listenOn(voiceHttp);
await new Promise((ok) => udp.bind(0, "127.0.0.1", ok));
const rest = { api: `http://127.0.0.1:${api.address().port}/api` };
const lines = [];
const log = (t) => lines.push(t.trim());

await assert.rejects(start({ token: "sbagliato", rest, log }), (e) => e.code === "TokenInvalid" || e.status === 401);
console.log("ok  un token sbagliato si riconosce");

let page = await serve({ port: 0 });
const port = +new URL(page.url).port;
const say = (body) => fetch(page.url + "say", { method: "POST", headers: { "content-type": "application/json", origin: page.url.slice(0, -1) }, body: JSON.stringify(body) });
const bot = await start({ token: "buono", rest, voice, log, ports: [port], wait: 200 });
await until("comandi", () => seen.commands);
assert.deepEqual(seen.commands.map((c) => c.name), ["entra", "esci", "prova"]);
assert.equal(seen.intents, 1 | (1 << 7), "niente messaggi, niente membri");
assert.match(bot.invite, /permissions=3145728$/);
await until("programma", () => lines.includes("Collegato a Elo Rip Dur1."));
console.log("ok  comandi aggiunti, nessun permesso in piu', collegato al programma");

command("entra");
await until("risposta", () => seen.replies.length === 1);
assert.match(seen.replies[0], /^Entra prima in un canale vocale/);
await say({ text: "Drago tra 60 secondi." });
await sleep(200);
assert.deepEqual(asked, [], "fuori dal canale non parla");

send("VOICE_STATE_UPDATE", state(USER, ROOM));
command("entra");
await until("risposta", () => seen.replies.length === 2);
assert.match(seen.replies[1], /^Fatto\. Parlo quando/);
assert.deepEqual(seen.rooms, [ROOM]);
await hears(520, "/entra: entra nel canale di chi lo chiama e si presenta");

await say({ text: "Drago già vivo. Mettete visione." });
await hears(660, "una frase della partita arriva nel canale");

// Una frase lunga, poi una normale e una urgente: si sente subito quella urgente.
await say({ text: "Barone tra 60 secondi." });
await until("inizio", () => heard.length > 20);
await say({ text: "Drago tra 30 secondi." });
await say({ text: "Sono in tre a terra.", urgent: true });
await sleep(100);
heard = [];
await hears(880, "una frase urgente interrompe, e quella in attesa si salta");
assert.equal(asked.filter((t) => t.startsWith("Drago")).length, 1);

command("prova");
await hears(440, "/prova");

page.close();
await until("programma chiuso", () => lines.at(-1).startsWith("Elo Rip Dur1 è chiuso"));
page = await serve({ port });
await until("programma riaperto", () => lines.at(-1) === "Collegato a Elo Rip Dur1.");
await say({ text: "Drago tra 60 secondi." });
await hears(660, "chiuso e riaperto Avvia.bat, riprende da solo");

send("VOICE_STATE_UPDATE", state(USER, ROOM2));
await until("uscita", () => seen.rooms.at(-1) === null);
console.log("ok  rimasto solo, esce");
command("entra");
await hears(520, "richiamato, entra nell'altro canale");
assert.equal(seen.rooms.at(-1), ROOM2);
command("esci");
await until("uscita", () => seen.rooms.at(-1) === null);
assert.match(seen.replies.at(-1), /^Esco/);
console.log("ok  /esci");
assert.deepEqual(seen.other, [], "nessuna richiesta inattesa a Discord");
assert.deepEqual(lines.filter((l) => /riuscit|Collegamento vocale/.test(l)), []);

await bot.close();
page.close();
console.log("\nTutto bene.");
process.exit(0);
