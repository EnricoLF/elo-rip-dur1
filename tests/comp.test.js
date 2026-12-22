const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const { TRAITS } = require("../js/traits.js");
const D = require("../js/draft.js");
const C = require("../js/comp.js");

const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
const team = (...ids) => ids.map((id, i) => ({ role: C.ROLES[i], id }));
const random = (n = 5) => { const { picks } = D.assignChampions(CHAMPIONS, D.ROLES.slice(0, n)); return Object.entries(picks).map(([role, id]) => ({ role, id })); };
const read = (...ids) => C.analyze(team(...ids), champs);

test("ogni campione ha voti, tratti e un consiglio", () => {
  assert.deepEqual(Object.keys(TRAITS).sort(), CHAMPIONS.map((c) => c.id).sort());
  for (const [id, t] of Object.entries(TRAITS)) {
    for (const k of ["engage", "front", "cc", "peel", "poke", "split", "dmg"]) assert.ok(t[k] >= 0 && t[k] <= 3, `${id}.${k}`);
    for (const k of ["early", "mid", "late"]) assert.ok(t[k] >= 1 && t[k] <= 3, `${id}.${k}`);
    assert.match(t.tags, /^[KAHSDXBPNGW]*$/, id);
    assert.equal(new Set(t.tags).size, t.tags.length, id);
    assert.ok(t.tip.length > 20 && t.tip.length < 110, `${id}: ${t.tip.length}`);
  }
});

test("qualunque estrazione ha un piano completo e senza buchi nel testo", () => {
  const styles = new Set();
  for (let i = 0; i < 1500; i++) {
    const [a, b] = [C.analyze(random(), champs), C.analyze(random(), champs)];
    styles.add(a.style.id);
    assert.equal(a.style.steps.length, 4);
    assert.ok(a.early.length >= 2 && a.risks.length <= 3 && a.synergies.length <= 4);
    const text = JSON.stringify([a.style, a.second || 0, a.early, a.risks, a.synergies, C.answers(a, b)]);
    assert.doesNotMatch(text, /undefined|null|NaN/);
  }
  assert.equal(styles.size, 7);
});

test("anche una squadra incompleta si legge", () => {
  assert.equal(C.analyze([], champs), null);
  for (let n = 1; n < 5; n++) for (let i = 0; i < 100; i++) {
    const a = C.analyze(random(n), champs);
    assert.equal(a.jobs.length, n);
    assert.equal(!!a.style, n >= 3);
  }
  assert.ok(C.analyze([{ role: "mid", id: "CampioneNuovo" }], champs));
});

test("le sinergie note vengono riconosciute", () => {
  const has = (a, x, y) => a.synergies.some((s) => s.ids.includes(x) && s.ids.includes(y));
  assert.ok(has(read("Malphite", "Diana", "Yasuo", "Xayah", "Rakan"), "Xayah", "Rakan"));
  assert.ok(has(read("Malphite", "MasterYi", "Yasuo", "Caitlyn", "Karma"), "Malphite", "Yasuo"));
  assert.ok(has(read("Garen", "MasterYi", "Ahri", "KogMaw", "Lulu"), "KogMaw", "Lulu"));
});

test("lo stile segue la composizione", () => {
  assert.equal(read("Malphite", "Amumu", "Orianna", "MissFortune", "Leona").style.id, "engage");
  assert.equal(read("Jayce", "Nidalee", "Xerath", "Ezreal", "Karma").style.id, "poke");
  assert.equal(read("Garen", "Ivern", "Lux", "KogMaw", "Lulu").style.id, "protect");
  assert.ok(read("Teemo", "Shaco", "Lux", "Ezreal", "Soraka").risks.some((r) => /prima linea/.test(r.what)));
});

test("i danni pesano per chi li fa", () => {
  // Le quote vengono dalle partite: nessuno fa solo danni di un tipo.
  assert.ok(C.damageSplit(team("Garen", "LeeSin", "Zed", "Jinx", "Pyke"), champs) > 0.9);
  assert.ok(C.damageSplit(team("Teemo", "Lillia", "Ahri", "Ziggs", "Lux"), champs) < 0.12);
  // Un support tank magico conta meno di un tiratore fisico.
  assert.ok(C.damageSplit([{ role: "adc", id: "Jinx" }, { role: "support", id: "Leona" }], champs) > 0.75);
});

test("i ruoli nemici si ricavano dai campioni", () => {
  const order = ["Soraka", "Caitlyn", "Ahri", "LeeSin", "Darius"];
  assert.deepEqual(C.guessRoles(order, champs).map((s) => s.id), order.slice().reverse());
  assert.deepEqual(C.guessRoles([], champs), []);
});

test("anche i nostri ruoli si ricavano dai campioni, se il client non li dice", () => {
  const likes = require("../js/advisor.js").likes(require("../js/stats.js"));
  const seats = (...list) => list.map(([id, role = ""]) => ({ id, role }));
  for (const how of [undefined, likes]) {
    const roles = (list, open) => C.seatRoles(list, champs, how, open);
    // Il caso del rapporto: in ordine di posto Miss Fortune finiva top e Leona jungle.
    assert.deepEqual(roles(seats(["MissFortune"], ["Leona"], ["Malphite"], ["Yasuo"], ["Diana"])), ["adc", "support", "top", "mid", "jungle"]);
    // Il ruolo detto dal client vince sempre, anche se il campione e' insolito.
    assert.deepEqual(roles(seats(["MissFortune", "top"], ["Leona"], ["Yasuo"])), ["top", "support", "mid"]);
    // Chi non ha ancora scelto prende quello che resta, senza rubare il posto a nessuno.
    assert.deepEqual(roles(seats([""], ["Leona"], [""], ["MissFortune"], ["", "mid"])), ["top", "support", "jungle", "adc", "mid"]);
    // Si puo' scegliere solo tra i ruoli rimasti liberi.
    assert.deepEqual(roles(seats(["Leona"], ["MissFortune"]), ["top", "adc"]), ["top", "adc"]);
    // Due volte lo stesso ruolo dal client, lo stesso campione due volte, piu' posti che ruoli: nessun doppione.
    assert.deepEqual(roles(seats(["Yasuo", "mid"], ["Leona", "mid"])), ["mid", "support"]);
    const crowd = roles(seats(["Lux"], ["Lux"], ["Lux"], ["Lux"], ["Lux"], ["Lux"], [""]));
    assert.deepEqual(crowd.slice(0, 5).sort(), C.ROLES.slice().sort());
    assert.deepEqual(crowd.slice(5), ["", ""]);
    assert.deepEqual(roles([]), []);
  }
});
