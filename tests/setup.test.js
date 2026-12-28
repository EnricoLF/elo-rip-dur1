const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const C = require("../js/comp.js");
const I = require("../js/intel.js");
const R = require("../js/runes.js");
const S = require("../js/setup.js");
const SHOP = require("../js/shop.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id }));

test("per ogni campione c'e' una pagina di rune che il client puo' accettare", async () => {
  const { runePage, itemSet } = await import("../companion/client.mjs");
  for (const { id } of CHAMPIONS) {
    const p = S.plan({ id, role: "mid" });
    if (!p) continue;
    for (const page of p.pages) {
      // Quattro rune, due secondarie e tre frammenti, tutte con un nome.
      assert.equal(new Set(page.perks.slice(0, 6)).size, 6, id);
      assert.ok(page.perks.every((n) => R.runes[n] || R.shards[n]), id);
      assert.equal(runePage(S.runes(p, page, "prova")).selectedPerkIds.length, 9);
    }
    const set = S.items(p, "prova", 1);
    if (set) assert.ok(itemSet(set).blocks.length);
    assert.ok(!p.max.length || new Set(p.max).size === 3, id);
  }
});

test("in un ruolo che non fa mai si usa quello vero, e lo si dice", () => {
  const usual = S.plan({ id: "Ahri", role: "mid" });
  assert.equal(usual.from, "");
  const odd = S.plan({ id: "Ahri", role: "jungle" });
  assert.equal(odd.role, "mid");
  assert.equal(odd.from, "mid");
  assert.equal(S.plan({ id: "NonEsiste", role: "mid" }), null);
});

test("il set di oggetti comincia con quello che si compra con 500 di oro", () => {
  const p = S.plan({ id: "Ahri", role: "mid", foes: team("Darius", "Vi", "Zed", "Caitlyn", "Leona") });
  const { blocks } = S.items(p, "Ahri mid", 103);
  assert.match(blocks[0].type, /^Avvio, abilità [QWER ]+, poi [QWE] > [QWE] > [QWE]$/);
  assert.ok(blocks[0].items.reduce((s, id) => s + (SHOP.cost(id) || 50), 0) <= 500);
  assert.equal(blocks[1].type, "In ordine");
  assert.ok(blocks.at(-1).items.length <= 6);
});

test("prima della partita si sa chi si ha davanti, e il piano sta in poche righe", () => {
  const us = team("Aatrox", "LeeSin", "Ahri", "Jinx", "Thresh");
  const them = team("Darius", "Vi", "Zed", "Caitlyn", "Leona");
  const b = I.brief({ me: us[2], us, them, champs });
  assert.equal(b.foe.id, "Zed");
  assert.ok(b.wr > 0.4 && b.wr < 0.6);
  assert.match(b.lines[0], /^Corsia (buona|difficile|alla pari): /);
  assert.ok(b.lines.some((l) => l.includes("Zed")));
  const plan = I.opening({ brief: b, style: C.analyze(us, champs).style, setup: S.plan({ id: "Ahri", role: "mid" }), focus: "Meno morti" });
  assert.match(plan.title, /^Piano: /);
  assert.ok(plan.lines.length <= 5);
  assert.equal(plan.lines.at(-1), "Oggi: meno morti");
  // Se davanti non c'e' ancora nessuno non si inventa niente.
  assert.equal(I.brief({ me: us[2], us, them: them.slice(0, 2), champs }), null);
  assert.equal(I.opening({}), null);
});
