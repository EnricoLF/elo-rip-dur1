const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../js/team.js");

const tip = (id, weight, title = id, first = "Fate così.") => ({ id, weight, title, options: [first, "Oppure altro."] });

test("alla squadra solo quello che riguarda tutti", () => {
  for (const id of ["back-push-3031", "buy-3031", "part-3031", "farm-Yasuo", "gap-Yasuo", "plan-early-0", "late", "jg-lost", "armor"])
    assert.equal(T.pick([tip(id, 99)], new Map(), 0), null, id);
  for (const id of ["down-3", "short-2", "soul-us", "elder", "dragon", "baron-soon", "nash-them", "inhib-us", "threat-Ahri", "star-Yasuo", "wounds", "jg-412", "jg-dead-600", "jg-early-LeeSin"])
    assert.equal(T.pick([tip(id, 70)], new Map(), 0)?.id, id);
  assert.equal(T.pick([tip("dragon", 49)], new Map(), 0), null);
  assert.equal(T.pick([], new Map(), 0), null);
  // Un consiglio personale in cima non zittisce quello dopo.
  assert.equal(T.pick([tip("back-push-1", 72), tip("dragon", 62)], new Map(), 0).id, "dragon");
});

test("non ripete e non parla di continuo, tranne quando e' urgente", () => {
  const said = new Map();
  const at = (sec, ...tips) => T.pick(tips, said, sec * 1000)?.id || "";
  assert.equal(at(100, tip("dragon", 62)), "dragon");
  assert.equal(at(102, tip("dragon", 62)), "");
  assert.equal(at(110, tip("threat-Ahri", 74)), "", "venti secondi di pausa");
  assert.equal(at(112, tip("down-3", 103)), "down-3");
  assert.equal(at(114, tip("down-3", 103)), "");
  assert.equal(at(140, tip("dragon", 62), tip("threat-Ahri", 74)), "threat-Ahri");
  assert.equal(at(281, tip("dragon", 62)), "dragon", "tre minuti dopo si puo' ridire");
});

test("i numeri si leggono come li direbbe una persona", () => {
  assert.equal(T.speakable("Ahri è 9/2/2."), "Ahri è a 9 uccisioni e 2 morti.");
  assert.equal(T.speakable("Yasuo è 5/0/1: giocateci attorno."), "Yasuo è a 5 uccisioni e nessuna morte: giocateci attorno.");
  assert.equal(T.speakable("Avete il Barone ancora per 2:41."), "Avete il Barone ancora per 2 minuti e 41 secondi.");
  assert.equal(T.speakable("ancora per 1:00, poi 0:08"), "ancora per un minuto, poi 8 secondi");
  assert.equal(T.speakable("6/1/0"), "a 6 uccisioni e una morte");
  assert.equal(T.pick([tip("dragon", 62, "Drago già vivo", "Mettete visione.")], new Map(), 0).text, "Drago già vivo. Mettete visione.");
});
