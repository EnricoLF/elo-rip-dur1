// Tratti dei campioni nel formato che serve a builds.py: { numero: { id, r: [per ruolo] } }.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.window = {};
require("../../js/ddragon.js");
const { CHAMPIONS } = require("../../js/champions.js");
const { traitsOf } = require("../../js/traits.js");
const C = require("../../js/comp.js");
const keys = Object.fromEntries(Object.entries(window.EloDdragon.keys).map(([n, id]) => [id, n]));
const has = (t, tags) => +[...tags].some((k) => t.tags.includes(k));
process.stdout.write(JSON.stringify(Object.fromEntries(CHAMPIONS.filter((c) => keys[c.id]).map((c) => [keys[c.id], {
  id: c.id,
  // danni fisici, peso nei danni, tank, si cura, salta addosso o elimina, controlli
  r: C.ROLES.map((role) => { const t = traitsOf(c.id, role); const [phys, w] = C.damageOf(c.id, role, c.dmg); return [phys, w, +(t.front === 3), has(t, "N"), has(t, "DS"), t.cc]; }),
}]))));
