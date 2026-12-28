/*
 * Prova del coach senza chiave e senza spendere: il programma vero di Avvia.bat, la
 * libreria vera di Anthropic e, al posto di Claude, un finto server su questo PC.
 *   npm --prefix coach run prova
 */
import assert from "node:assert/strict";
import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import Anthropic from "@anthropic-ai/sdk";
import { serve } from "../companion/server.mjs";
import { overlay } from "../companion/overlay.mjs";
import { sentences, start } from "./coach.mjs";

assert.deepEqual(sentences("Costa 1.450 di oro. Torna in base! E poi"), { done: ["Costa 1.450 di oro.", "Torna in base!"], rest: "E poi" });

/* ---------- il finto Claude ---------- */

const asked = [];
let next = () => ({});
const api = http.createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  asked.push({ url: req.url, head: req.headers, body: JSON.parse(body) });
  const { status = 200, pieces = [], stop = "end_turn", error, slow = 0 } = next();
  if (status !== 200) { res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error })); return; }
  res.writeHead(200, { "content-type": "text/event-stream" });
  const say = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  say("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "finto", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 1 } } });
  // Prima il pensiero, che non si deve sentire.
  say("content_block_start", { index: 0, content_block: { type: "thinking", thinking: "", signature: "" } });
  say("content_block_delta", { index: 0, delta: { type: "signature_delta", signature: "x" } });
  say("content_block_stop", { index: 0 });
  say("content_block_start", { index: 1, content_block: { type: "text", text: "" } });
  for (const text of pieces) { say("content_block_delta", { index: 1, delta: { type: "text_delta", text } }); await sleep(slow); }
  say("content_block_stop", { index: 1 });
  say("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 60 } });
  say("message_stop", {});
  res.end();
});
await new Promise((ok) => api.listen(0, "127.0.0.1", ok));

/* ---------- il programma vero e una pagina ---------- */

const page = await serve({ port: 0, over: overlay({ can: false }) });
const url = page.url.replace(/\/$/, "");
const heard = [];
let on = false;
const live = await fetch(url + "/live");
(async () => {
  let text = "";
  for await (const part of live.body.pipeThrough(new TextDecoderStream())) {
    text += part;
    for (let end; (end = text.indexOf("\n\n")) >= 0; text = text.slice(end + 2)) {
      const block = text.slice(0, end);
      if (block.startsWith("event: coach")) on = block.endsWith("1");
      if (block.startsWith("event: risposta")) heard.push(JSON.parse(block.split("data: ")[1]));
    }
  }
})().catch(() => {});
const logs = [];
const client = new Anthropic({ apiKey: "prova", baseURL: `http://127.0.0.1:${api.address().port}`, maxRetries: 0 });
const close = start({ client, log: (t) => logs.push(t), ports: [+new URL(url).port], wait: 50 });
const until = async (test, what) => { for (let i = 0; i < 100; i++) { if (test()) return; await sleep(30); } assert.fail(what + "\n" + JSON.stringify({ heard, logs })); };
const ask = (id, text, minuto = "12:30") => fetch(url + "/coach", { method: "POST", headers: { origin: url, "content-type": "application/json" }, body: JSON.stringify({ id, text, state: { minuto, io: { campione: "Ahri" } } }) }).then((r) => r.json());
const done = (id) => until(() => heard.some((h) => h.id === id && h.end), `risposta ${id}`);
const words = (id) => heard.filter((h) => h.id === id).map((h) => h.text).filter(Boolean);

await until(() => on, "il coach si collega");

// Le frasi arrivano una per volta, in ordine, senza il pensiero.
next = () => ({ pieces: ["Prendi il dra", "go. Hai 1.4", "50 di oro! ", "Poi torna"] });
assert.deepEqual(await ask(1, "Cosa faccio?"), { ok: true });
await done(1);
assert.deepEqual(words(1), ["Prendi il drago.", "Hai 1.450 di oro!", "Poi torna"]);
const [first] = asked;
assert.match(first.url, /^\/v1\/messages/);
assert.equal(first.head["anthropic-beta"], "server-side-fallback-2026-07-01");
assert.equal(first.body.fallbacks, "default");
assert.equal(first.body.output_config.effort, "low");
assert.match(first.body.messages[0].content, /"campione":"Ahri"/);

// Ricorda le domande della stessa partita, e le dimentica in quella dopo.
await ask(2, "E dopo?", "13:00");
await done(2);
assert.match(asked[1].body.messages[0].content, /Prima, in questa partita:\nDomanda: Cosa faccio\?/);
await ask(3, "Ciao", "0:20");
await done(3);
assert.doesNotMatch(asked[2].body.messages[0].content, /Prima, in questa partita/);

// Una domanda nuova interrompe quella di prima.
next = () => ({ pieces: ["Una. ", "Due. ", "Tre. ", "Quattro. "], slow: 150 });
await ask(4, "Lunga", "1:00");
await until(() => words(4).length, "la prima frase");
next = () => ({ pieces: ["Eccomi."] });
await ask(5, "Altra", "1:05");
await done(5);
await sleep(500);
assert.ok(!heard.some((h) => h.id === 4 && h.end));
assert.deepEqual(words(5), ["Eccomi."]);

// Quando non va si dice perche', in italiano.
next = () => ({ status: 401, error: { type: "authentication_error", message: "invalid x-api-key" } });
await ask(6, "Prova", "1:10");
await done(6);
assert.equal(heard.at(-1).error, "La chiave di Claude non è valida.");
next = () => ({ stop: "refusal" });
await ask(7, "Prova", "1:15");
await done(7);
assert.match(heard.at(-1).error, /non può rispondere/);
next = () => ({ pieces: ["Una frase intera. E una taglia"], stop: "max_tokens" });
await ask(8, "Prova", "1:20");
await done(8);
assert.deepEqual(words(8), ["Una frase intera."]);

// Dopo quaranta domande in un'ora si ferma.
next = () => ({ pieces: ["Va bene."] });
for (let i = 9; i <= 40; i++) { await ask(i, "Ancora", "2:00"); await done(i); }
const before = asked.length;
await ask(41, "Ancora", "2:00");
await done(41);
assert.match(heard.at(-1).error, /40 domande/);
assert.equal(asked.length, before);

close();
page.close();
api.close();
api.closeAllConnections();
console.log("Coach con Claude: tutto a posto.");
process.exit(0);
