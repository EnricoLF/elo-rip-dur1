const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const C = require("../js/counter.js");
const K = require("../js/knowledge.js");
const N = require("../js/scout-notes.js");
const S = require("../js/shop.js");

const ROLES = ["top", "jungle", "mid", "adc", "support"];
const team = (ids, more = {}) => C.scan(ids.map((id, i) => ({ id, role: ROLES[i], dmg: CHAMPIONS.find((c) => c.id === id).dmg, level: 12, items: [], worth: 6000, ...more[id] })));
const says = (item, view) => C.reasons(item, view).map((r) => r.text).join(" | ");
const id = (name) => +Object.keys(K.items).find((i) => S.item(i)?.[0] === name);

test("ogni campione ha la sua scheda: statistiche, abilita' e un ritratto", () => {
  for (const c of CHAMPIONS) {
    const k = C.kit(c.id);
    assert.ok(k, c.id);
    const s = C.stats(c.id, 1);
    assert.ok(s.hp > 300 && s.hp < 800 && s.ar >= 10 && s.ar < 60 && s.mr >= 20 && s.mr < 50 && s.ad > 35 && s.ad < 80 && s.as > 0.4 && s.as < 1 && s.range >= 100, `${c.id} ${JSON.stringify(s)}`);
    const late = C.stats(c.id, 18);
    assert.ok(late.hp > s.hp && late.ar >= s.ar);
    assert.ok(k.attacks >= 0 && k.attacks <= 3 && k.heals <= 3 && k.shields <= 3);
    assert.ok([...k.aimed, ...k.dodge, ...k.near].every((a) => /^[QWER]$/.test(a.key)));
    assert.match(C.portrait(c.id), /^(attacchi|abilità)/);
    assert.ok(C.portrait(c.id).length <= 120, C.portrait(c.id));
  }
  // Le note a mano parlano solo di campioni che esistono.
  for (const t of [N.ATTACKS, N.HEALS, N.SHIELDS, N.STASIS, N.CLEANSE, N.AIM, N.TRICKS]) for (const x of Object.keys(t)) assert.ok(K.champs[x], x);
  for (const t of Object.values(N.TRICKS)) assert.ok(t.length <= 64, t);
});

test("chi attacca, chi lancia abilita', cosa si schiva e cosa no", () => {
  assert.match(C.portrait("Jinx"), /^attacchi base, danni fisici/);
  assert.match(C.portrait("Vayne"), /danni veri/);
  assert.match(C.portrait("Ahri"), /si schivano Q ed E/);
  assert.match(C.portrait("Malphite"), /si schiva R, a bersaglio Q/);
  assert.match(C.portrait("Soraka"), /molte cure/);
  assert.match(C.portrait("Shen"), /scudi/);
  assert.equal(C.portrait("Nuovo"), "");
});

test("le statistiche sono quelle di adesso: livello e oggetti", () => {
  // Malphite al 9 con la Corazza spinata: base e crescita dai dati ufficiali, piu' l'oggetto.
  const [hp, , ar, arl] = K.champs.Malphite.s;
  const now = C.stats("Malphite", 9, [3075]);
  assert.equal(now.ar, ar + arl * 8 * (0.7025 + 0.0175 * 8) + K.items[3075].ar);
  assert.ok(now.hp > hp);
  assert.equal(C.stats("Jinx", 9, [3031]).crit, K.items[3031].crit);
  assert.equal(C.stats("Nuovo", 3), null);
});

test("ogni caratteristica dei nemici chiama l'oggetto giusto, e solo quello", () => {
  const heal = team(["Aatrox", "Warwick", "Vladimir", "Draven", "Soraka"]);
  const plain = team(["Renekton", "Graves", "Zoe", "Ezreal", "Leona"]);
  const shield = team(["Shen", "Ivern", "Orianna", "Ashe", "Janna"]);
  const swing = team(["Vayne", "MasterYi", "Yasuo", "Jinx", "Leona"]);
  const magic = team(["Kennen", "Diana", "Ahri", "Ziggs", "Lulu"]);
  const [grave, fang, frozen, banshee] = ["Memento mori", "Zanna del serpente", "Fulcro dei geli", "Velo della Banshee"].map(id);
  assert.match(says(grave, heal), /si curano molto, e la Ferita grave riduce le cure del 40%/);
  assert.doesNotMatch(says(grave, plain), /Ferita grave/);
  assert.match(says(fang, shield), /^riduce gli scudi di/);
  assert.doesNotMatch(says(fang, plain), /scudi/);
  assert.match(says(frozen, swing), /fanno danni con gli attacchi base/);
  assert.doesNotMatch(says(frozen, magic), /attacchi base/);
  assert.match(says(banshee, magic), /dei loro danni è magico/);
  assert.doesNotMatch(says(banshee, swing), /magico/);
});

test("la penetrazione serve quando l'armatura c'e' davvero, non sulla carta", () => {
  const ids = ["Malphite", "Rammus", "Ahri", "Caitlyn", "Leona"];
  const pen = id("Saluti di Lord Dominik");
  const early = team(ids, Object.fromEntries(ids.map((x) => [x, { level: 6 }])));
  const late = team(ids, { Malphite: { items: [3068, 3075], level: 15 }, Rammus: { items: [3075, 3110], level: 15 } });
  const force = (v) => C.reasons(pen, v).find((r) => /armatura/.test(r.text))?.force || 0;
  assert.ok(force(late) >= 0.7 && force(late) > force(early) + 0.3, `${force(early)} ${force(late)}`);
  assert.match(says(pen, late), /ha \d+ di armatura/);
});

test("ogni motivo e' una frase finita, per ogni oggetto e squadra", () => {
  const all = [["Aatrox", "Warwick", "Vladimir", "Draven", "Soraka"], ["Shen", "Ivern", "Orianna", "Ashe", "Janna"], ["Malphite", "Rammus", "Ahri", "Caitlyn", "Leona"], ["Darius", "LeeSin", "Zed", "Caitlyn", "Pyke"], ["Kennen", "Diana", "Syndra", "Ziggs", "Blitzcrank"]];
  for (const ids of all) for (const i of Object.keys(K.items)) for (const r of C.reasons(+i, team(ids))) {
    assert.ok(r.text.length > 8 && r.text.length <= 130 && !/undefined|NaN|null/.test(r.text) && Math.abs(r.force) <= 2, r.text);
  }
  assert.deepEqual(C.reasons(3031, C.scan([])), []);
});

test("chi avete davanti: l'avversario di corsia, poi chi fa danni e chi regge", () => {
  const v = team(["Lillia", "Malphite", "Ahri", "Jinx", "Soraka"], { Malphite: { items: [3075] } });
  const out = C.sheet(v, { role: "top", phys: 1 });
  assert.equal(out[0].name, "Lillia");
  const now = out.find((x) => x.name === "Adesso").text;
  assert.match(now, /di vita, \d+ di armatura, \d+ di resistenza magica; \d+ di potere magico/);
  assert.match(out.find((x) => x.name === "Fa più danni").text, /Jinx \(attacchi base, fisici\)/);
  assert.match(out.at(-1).text, /^Malphite \d+/);
  assert.equal(out.at(-1).name, "Più armatura");
  assert.equal(C.sheet(v, { role: "top", phys: 0 }).at(-1).name, "Più resistenza magica");
  // Con l'attaccante si dice anche quanto attacca in fretta.
  assert.match(C.sheet(v, { role: "adc" }).find((x) => x.name === "Adesso").text, /attacchi al secondo/);
  assert.deepEqual(C.sheet(C.scan([]), { role: "top" }), []);
});
