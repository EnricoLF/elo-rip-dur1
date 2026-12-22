import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { serve } from "../companion/server.mjs";
import { pcm } from "../bot/audio.mjs";

const until = async (fn) => { for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail("mai arrivato"); };
// Una connessione che resta aperta, e quello che ci passa.
const follow = (url, headers = {}) => new Promise((resolve, reject) => {
  const req = http.get(url, { headers }, (res) => {
    const f = { status: res.statusCode, text: "", close: () => req.destroy() };
    res.setEncoding("utf8").on("data", (d) => { f.text += d; }).on("error", () => {});
    resolve(f);
  }).on("error", reject);
});

test("le frasi per Discord: dalla pagina al bot, e da nessun altro", async (t) => {
  const page = await serve({ port: 0 });
  t.after(() => page.close());
  const origin = page.url.slice(0, -1);
  const say = (body, headers = {}) => fetch(page.url + "say", { method: "POST", headers: { "content-type": "application/json", origin, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const tab = await follow(page.url + "live");
  await until(() => /event: bot\ndata: 0\n/.test(tab.text));
  // Un sito aperto nel browser non puo' ascoltare al posto del bot.
  for (const h of [{ origin: "https://altro.example" }, { "sec-fetch-site": "cross-site" }]) assert.equal((await follow(page.url + "say/feed", h)).status, 403);

  const bot = await follow(page.url + "say/feed");
  assert.equal(bot.status, 200);
  await until(() => /event: bot\ndata: 1\n/.test(tab.text));
  assert.equal((await say({ text: "Drago\ntra\u0007 60 secondi.", id: "dragon" })).status, 204);
  await until(() => bot.text.includes("data: "));
  assert.ok(bot.text.includes('data: {"text":"Drago tra 60 secondi.","urgent":false}\n\n'), bot.text);
  // La pagina aperta due volte non fa parlare il bot due volte.
  await say({ text: "Drago tra 60 secondi." });
  await say({ text: "Sono in tre a terra.", urgent: true });
  await until(() => bot.text.includes("tre a terra"));
  assert.equal(bot.text.match(/Drago/g).length, 1);
  assert.ok(bot.text.includes('"urgent":true'));

  assert.equal((await say({ text: "ciao" }, { origin: "https://altro.example" })).status, 403);
  assert.equal((await say("text=ciao", { "content-type": "text/plain" })).status, 403);
  for (const bad of [{}, { text: "" }, { text: null }, "{"]) assert.equal((await say(bad)).status, 400);
  await say({ text: "a".repeat(5000) });
  await until(() => bot.text.includes("aaa"));
  assert.equal(bot.text.match(/a{50,}/)[0].length, 300);
  assert.doesNotMatch(bot.text, /ciao/);

  bot.close();
  await until(() => (tab.text.match(/event: bot\ndata: 0\n/g) || []).length === 2);
  tab.close();
});

test("l'audio diventa quello che vuole Discord, e un file rotto non passa", () => {
  const wav = ({ rate = 22050, channels = 1, bits = 16, size, samples = [0, 1000, 2000, 3000], extra = Buffer.alloc(0) } = {}) => {
    const data = Buffer.alloc(samples.length * 2);
    samples.forEach((v, i) => data.writeInt16LE(v, i * 2));
    const head = Buffer.alloc(36);
    head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16);
    head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22); head.writeUInt32LE(rate, 24); head.writeUInt16LE(bits, 34);
    const tag = Buffer.alloc(8);
    tag.write("data", 0); tag.writeUInt32LE(size ?? data.length, 4);
    return Buffer.concat([head, extra, tag, data]);
  };
  const read = (b) => Array.from({ length: b.length / 2 }, (_, i) => b.readInt16LE(i * 2));
  assert.deepEqual(read(pcm(wav({ rate: 24000 }))), [0, 0, 500, 500, 1000, 1000, 1500, 1500, 2000, 2000, 2500, 2500, 3000, 3000, 3000, 3000]);
  assert.deepEqual(read(pcm(wav({ rate: 48000, channels: 2 }))), [0, 1000, 2000, 3000]);
  // Lunghezza non ancora scritta (espeak-ng), e un blocco in piu' prima dell'audio.
  assert.equal(pcm(wav({ rate: 48000, size: 0x7ffff000 })).length, 16);
  assert.equal(pcm(wav({ rate: 48000, extra: Buffer.from("LIST\x03\0\0\0abc\0", "latin1") })).length, 16);
  assert.equal(pcm(wav({ samples: [] })).length, 0);
  for (const bad of [Buffer.alloc(0), Buffer.from("non un audio, davvero"), wav({ bits: 8 }), wav({ channels: 6 }), wav().subarray(0, 30)]) assert.throws(() => pcm(bad), /non riconosciuto/);
});
