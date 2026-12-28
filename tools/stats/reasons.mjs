/*
 * I motivi di ogni oggetto, per tools/stats/choice.py: gli stessi che l'app dice in
 * partita (js/counter.js), calcolati su acquisti veri.
 *
 *     node tools/stats/reasons.mjs profili.json FILE
 *
 * FILE.in: numeri a 16 bit, 48 per acquisto: i cinque nemici per ruolo, il minuto, sei
 * oggetti finiti per ognuno, e dodici oggetti tra cui scegliere (0: niente).
 * FILE.out: la forza, in cinquantesimi, per oggetto e per tipo di motivo (C.KINDS).
 * FILE.json: i tipi.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(fileURLToPath(new URL("../../js/shop.js", import.meta.url)));
const SHOP = require("./shop.js");
const C = require("./counter.js");
const [profiles, file] = process.argv.slice(2);
const names = JSON.parse(readFileSync(profiles));
const ROLES = ["top", "jungle", "mid", "adc", "support"];
const WIDE = 48;

const raw = readFileSync(`${file}.in`);
const rows = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
const total = rows.length / WIDE;
const K = new Map(C.KINDS.map((k, n) => [k, n]));
const deep = K.size;
const out = new Int8Array(total * 12 * deep);
const small = (v) => Math.max(-127, Math.min(127, Math.round(v * 50)));
for (let n = 0; n < total; n++) {
  const at = n * WIDE;
  const foes = ROLES.map((role, k) => ({ id: names[rows[at + k]]?.id, role, items: [...rows.subarray(at + 6 + k * 6, at + 12 + k * 6)].filter(Boolean) })).filter((f) => f.id);
  const { seen } = SHOP.threat(foes, rows[at + 5]);
  for (let j = 0; j < 12; j++) {
    const id = rows[at + 36 + j];
    if (!id) continue;
    const facts = C.reasons(id, seen);
    const to = (n * 12 + j) * deep;
    for (const f of facts) out[to + K.get(f.kind)] = small(f.force + out[to + K.get(f.kind)] / 50);
  }
}
writeFileSync(`${file}.out`, Buffer.from(out.buffer));
writeFileSync(`${file}.json`, JSON.stringify(C.KINDS));
