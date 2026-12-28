const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS } = require("../js/champions.js");
const S = require("../js/shop.js");
const RULE = require("../js/choice.js");
const B = require("../js/builds.js");

const ROLES = ["top", "jungle", "mid", "adc", "support"];
const dmg = new Map(CHAMPIONS.map((c) => [c.id, c.dmg]));
const foes = (...ids) => ids.map((id, i) => ({ id, role: ROLES[i], dmg: dmg.get(id) }));
const AP = foes("Malphite", "Diana", "Ahri", "Ziggs", "Soraka");
const AD = foes("Darius", "LeeSin", "Zed", "Caitlyn", "Pyke");
const grants = (id, tag) => S.item(id)[3].includes(tag);

test("la strada ha oggetti finiti, diversi e compatibili, per ogni campione", () => {
  const clash = new Set(B.clash.map((p) => p.slice().sort((a, b) => a - b).join()));
  let seen = 0;
  for (const c of CHAMPIONS) for (const role of c.main) for (const f of [[], AP, AD]) {
    const p = S.path({ id: c.id, role, foes: f });
    if (!p) continue;
    seen++;
    const ids = p.steps.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, c.id);
    for (const s of p.steps) { assert.ok(S.cost(s.id) >= 1600, `${c.id} ${s.name}`); assert.ok(s.share > 0 && s.share <= 1); }
    for (const a of ids) for (const b of ids) if (a < b) assert.ok(!clash.has([a, b].join()), `${c.id} ${a} ${b}`);
  }
  assert.ok(seen > 400);
});

test("le difese seguono i danni di chi si ha davanti", () => {
  const path = (f) => S.path({ id: "Malphite", role: "top", foes: f });
  assert.ok(path(AP).steps.some((s) => grants(s.id, "m")));
  assert.ok(path(AD).steps.every((s) => !grants(s.id, "m") || grants(s.id, "a")));
  assert.ok(grants(path(AP).boots.id, "m"));
  assert.ok(grants(path(AD).boots.id, "a"));
  assert.match(path(AP).boots.why.join(), /danni è magico/);
  assert.match(path(AD).boots.why.join(), /danni è fisico/);
});

test("l'avversario di corsia e gli altri nemici cambiano gli acquisti", () => {
  const mix = (top, support = "Leona") => foes(top, "LeeSin", "Ahri", "Caitlyn", support);
  const path = (id, role, f) => S.path({ id, role, foes: f });
  // Stessa squadra, cambia solo chi si ha davanti.
  const share = (id, role, f, item) => { const r = S.next({ id, role, items: [], minute: 8, foes: f }); return [...r.next, ...r.after].find((x) => x.id === item)?.share || 0; };
  const swap = (x) => foes("Darius", "LeeSin", x, "Caitlyn", "Leona");
  const zed = S.path({ id: "Ahri", role: "mid", foes: swap("Zed") });
  assert.ok(zed.steps.some((s) => s.id === 3157), "Zhonya contro Zed");
  assert.ok(share("Darius", "top", mix("Fiora"), 3047) > share("Darius", "top", mix("Teemo"), 3047));
  // Se in quel matchup sale un oggetto diverso da quello consigliato, lo si dice.
  const second = S.next({ id: "Ahri", role: "mid", items: [6655, 3158], minute: 16, foes: swap("Zed") }).next[0];
  assert.ok(second.id === 3157 || /^contro Zed sale .+: \d+% invece di \d+%$/.test(second.shift), second.shift);
  // Un campione che nella tabella non c'e' non rompe niente.
  assert.ok(S.path({ id: "Darius", role: "top", foes: [{ id: "Nuovo", role: "top" }] }).steps.length);
});

test("si consiglia solo cio' che i forti comprano davvero contro quei nemici", () => {
  const M = require("../js/matchups.js");
  for (const c of CHAMPIONS) for (const role of c.main) for (const f of [AP, AD]) {
    const r = S.next({ id: c.id, role, items: [], minute: 9, foes: f })?.next[0];
    if (!r) continue;
    assert.ok(r.why.length >= 1 && r.why.length <= 4 && r.versus <= 1 && r.usual <= 1);
    // Di base, oppure situazionale con un motivo che nelle partite conta, scritto per primo.
    if (r.main) assert.ok(r.base >= 0.1, `${c.id} ${role} ${r.name} ${r.base}`);
    else assert.ok(r.proof >= RULE.proof && /^situazionale: (?!qui)/.test(r.why[0]), `${c.id} ${role} ${r.name}: ${r.why}`);
    if (/come al solito/.test(r.shift)) assert.ok(Math.abs(r.versus - r.usual) < 0.05);
  }
  assert.equal(M.champs.length, new Set(M.champs).size);
  for (const t of Object.values(M.items)) for (const rows of Object.values(t)) for (const x of rows) assert.ok(x === "" || x.length === M.champs.length);
  assert.ok(M.meta.test.matchup.gain > M.meta.test.usual.gain);
});

test("chi e' piu' avanti con gli oggetti pesa di piu' nei danni", () => {
  const mix = foes("Darius", "LeeSin", "Ahri", "Caitlyn", "Leona");
  const rich = mix.map((f) => ({ ...f, items: f.id === "Ahri" ? [3089, 3157] : [1055] }));
  assert.ok(S.threat(rich).phys < S.threat(mix.map((f) => ({ ...f, items: [1055] }))).phys);
});

test("il prossimo acquisto non ripete, finisce quello iniziato e poi si ferma", () => {
  const next = (items, minute) => S.next({ id: "Jinx", role: "adc", items, minute, foes: AD });
  const first = next([1055], 10);
  assert.equal(first.next.length, 2);
  const plan = S.path({ id: "Jinx", role: "adc", foes: AD });
  const own = [plan.boots.id, plan.steps[0].id];
  assert.ok(!next(own, 18).next.some((r) => own.includes(r.id)));
  assert.ok(!next(own, 18).boots);
  // Un pezzo grosso gia' comprato decide.
  const piece = S.item(plan.steps[1].id)[2].slice().sort((a, b) => S.cost(b) - S.cost(a))[0];
  const target = next([...own, piece], 18).next.find((r) => r.started > 0);
  assert.ok(target && target.left < target.total);
  assert.equal(S.next({ id: "Jinx", role: "adc", items: [3006, 3031, 3085, 3036, 3072, 6672], minute: 40, foes: AD }).next.length, 0);
  assert.equal(S.next({ id: "Inventato", role: "adc", items: [], minute: 3 }), null);
});

test("con poco oro compra i pezzi giusti, mai piu' di quanto si ha", () => {
  const id = S.path({ id: "Ahri", role: "mid", foes: AD }).steps[0].id;
  for (const gold of [0, 350, 900, 1300, 2100, 5000]) {
    const c = S.basket(id, [1056], gold);
    assert.ok(c.spent <= gold);
    assert.equal(c.whole, gold >= S.recipe(id, [1056]).left);
    assert.equal(c.spent + c.left, S.recipe(id, [1056]).left, `oro ${gold}`);
  }
});

test("i pezzi scelti spendono piu' oro possibile, e a parita' vince il piu' grosso", () => {
  const names = (c) => c.buy.map((i) => S.item(i)[0]);
  // Frammento d'infinito: M.C. Spada 1300, Piccone 875, Mantello d'agilita' 600.
  // Prendendo sempre il pezzo piu' caro con 1500 di oro ne restavano in tasca 200.
  assert.deepEqual(names(S.basket(3031, [], 1500)), ["Piccone", S.item(1018)[0]]);
  assert.equal(S.basket(3031, [], 1500).spent, 1475);
  assert.deepEqual(names(S.basket(3031, [], 1300)), ["M.C. Spada"]);
  assert.deepEqual(names(S.basket(3031, [1037, 1018], 1300)), ["M.C. Spada"]);
  // Per ogni oggetto e ogni somma: mai peggio di qualunque altro modo di spendere.
  for (const id of [3031, 6655, 3078, 3071, 3157, 6676]) for (let gold = 300; gold < 3200; gold += 70) {
    const c = S.basket(id, [], gold);
    assert.ok(c.spent <= gold);
    assert.equal(c.spent + c.left, S.recipe(id, []).left);
    if (!c.whole) assert.equal(c.left, S.recipe(id, c.bag).left, `${id} con ${gold}`);
    for (const m of S.recipe(id, []).missing) if (m.cost <= gold) assert.ok(c.spent >= m.cost - 50 || c.whole, `${id} con ${gold}`);
  }
  // Con l'inventario quasi pieno si sceglie il pezzo unico, non due.
  const full = [1036, 1036, 1036, 2003, 2031, 3340];
  assert.equal(S.basket(3031, full, 1500).buy.length, 1);
});

test("i doppioni si contano una volta sola", () => {
  assert.deepEqual(S.names([1042, 1001, 1042]), ["Daga x2", "Stivali"]);
  assert.deepEqual(S.names([]), []);
});

test("quello che avanza va su stivali, oggetto dopo o lume di controllo", () => {
  const go = (o) => S.trip({ id: "Caitlyn", role: "adc", minute: 8, cs: 60, foes: [], ...o });
  assert.equal(go({ id: "Nessuno" }), null);
  for (let gold = 0; gold < 5000; gold += 90) for (const items of [[1055], [1055, 1001, 1037], [1055, 3006]]) {
    const t = go({ gold, items });
    assert.equal(t.spent + t.rest, gold);
    assert.ok(t.spent >= S.basket(t.goal.id, items, gold).spent);
    assert.equal(!!t.ward, t.rest >= 75);
    assert.ok(t.whole ? t.minutes === 0 : t.minutes >= 0);
  }
  assert.equal(go({ gold: 400, items: [1055, 2055] }).ward, null);
  // Prima di un obiettivo, se l'oggetto non si finisce ma gli stivali si', lo dice.
  const base = go({ gold: 1150, items: [1055], minute: 3 });
  const late = go({ gold: 1150, items: [1055], minute: 3, soon: 90 });
  assert.equal(base.quick, null);
  assert.ok(!late.whole && late.quick.left <= 1150);
});

test("in base, senza niente, si dice con che cosa partire", () => {
  // Dallo strumento di allenamento vero: Ambessa, 55 secondi, 500 di oro, solo il ciondolo.
  const go = (o) => S.trip({ id: "Ambessa", role: "top", items: [3340], gold: 500, minute: 55 / 60, foes: [{ id: "Lillia", role: "jungle", items: [] }], ...o }).first;
  const f = go();
  assert.match(f.name, /^(Scudo|Lama) di Doran$/);
  assert.equal(f.potions, 1);
  assert.match(f.alt.name, /^(Scudo|Lama) di Doran$/);
  assert.notEqual(f.alt.name, f.name);
  assert.equal(go({ id: "Ahri", role: "mid" }).potions, 2);
  assert.equal(go({ id: "Thresh", role: "support" }).name, "Atlante del mondo");
  assert.match(go({ id: "Lillia", role: "jungle", foes: [] }).name, /Passavento|Artigliardente|Calcamuschio/);
  // Comprato l'oggetto, passato il tempo o con l'oro infinito, si guarda al prossimo.
  for (const o of [{ items: [3340, 1054, 2003], gold: 0 }, { minute: 2.5 }, { gold: 20000 }, { gold: 300 }]) assert.equal(go(o), null);
  // Per ogni campione, nel suo ruolo, c'e' una partenza che si puo' pagare.
  for (const c of CHAMPIONS) for (const role of [...c.main, ...c.flex]) { const x = go({ id: c.id, role }); assert.ok(x && x.cost + 50 * x.potions <= 500, `${c.id} ${role}`); }
});

test("la partenza guarda corsia e partita di quel matchup, e dice i numeri", () => {
  const D = require("../js/starts.js");
  const go = (id, role, foe) => S.first({ id, role, gold: 500, minute: 0.5, foes: [{ id: foe, role }] });
  // Lo stesso campione non parte sempre uguale: dipende da chi ha davanti.
  assert.notEqual(go("Poppy", "top", "Aatrox").id, go("Poppy", "top", "Irelia").id);
  const f = go("Ambessa", "top", "Teemo");
  assert.match(f.why[0], /^contro Teemo è avanti al 15' (il |l')\d+%/);
  assert.match(f.why[1], /partita/);
  assert.match(f.why[2], /partite di questo matchup/);
  assert.ok(f.why.length <= 4 && f.lane > 0.3 && f.lane < 0.7 && f.won > 0.3 && f.won < 0.7);
  // Il primo e' il migliore dei due numeri messi insieme, tra quelli che si usano davvero.
  const all = S.openings({ id: "Ambessa", role: "top", foes: [{ id: "Teemo", role: "top" }] });
  assert.ok(all.every((x, i) => (!i || all[i - 1].score >= x.score) && x.share >= 0.14));
  // Senza sapere chi c'e' davanti si parte come si parte di solito.
  assert.equal(S.first({ id: "Ambessa", role: "top", gold: 500, minute: 0.5, foes: [] }).foe, undefined);
  // La tabella: un numero per ognuno dei campioni, per tutti.
  for (const [role, t] of Object.entries(D.roles)) for (const [id, c] of Object.entries(t)) {
    assert.ok([c.n, c.lane, c.won, ...c.items.flatMap((x) => x.slice(2))].every((x) => x.length === D.champs.length), `${role} ${id}`);
    assert.ok(c.items.every(([i]) => S.item(i)));
  }
});

test("l'obiettivo resta fermo dopo un acquisto, e se cambia dice perche'", () => {
  const team = foes("Lillia", "LeeSin", "Ahri", "Jinx", "Leona");
  const go = (items, keep, more) => S.next({ id: "Ambessa", role: "top", items, minute: 6, foes: team, keep, ...more });
  const name = (i) => S.item(i)[0];
  const id = (n) => +Object.keys(B.items).find((i) => name(i) === n);
  const [volt, hydra, brute, tiamat] = ["Ciclospada voltaica", "Idra profana", "Brutalizzatore", "Tiamat"].map(id);
  // Il caso visto in gioco: il Brutalizzatore serve a tutti e due.
  for (const keep of [volt, hydra]) { const r = go([1055, brute], keep); assert.equal(r.next[0].id, keep); assert.equal(r.turn, ""); }
  // Tiamat invece porta solo a Idra: si cambia, e si dice che cosa e' successo.
  const r = go([1055, tiamat], volt);
  assert.equal(r.next[0].id, hydra);
  assert.match(r.turn, /^Prima era Ciclospada voltaica: ora hai Tiamat, che serve per Idra profana$/);
  // Comprato l'obiettivo, quello dopo non e' un ripensamento.
  assert.equal(go([1055, volt], volt).turn, "");
  // Per tutti: comprando un pezzo dell'obiettivo l'obiettivo resta.
  for (const c of CHAMPIONS) for (const role of c.main) {
    const goal = S.next({ id: c.id, role, items: [], minute: 8, foes: team })?.next[0];
    if (!goal) continue;
    const cart = S.basket(goal.id, [], 1300);
    if (cart.whole || !cart.buy.length) continue;
    const then = S.next({ id: c.id, role, items: cart.bag, minute: 8.2, foes: team, keep: goal.id });
    assert.ok(then.next[0].id === goal.id || then.turn, `${c.id} ${role}: ${goal.name} -> ${then.next[0].name}`);
  }
});

test("un situazionale si dice a parte, oppure passa davanti solo con un motivo che conta", () => {
  const go = (id, role, f, items = [], minute = 15) => S.next({ id, role, items, minute, foes: f });
  const fed = (l, ids) => l.map((f) => ({ ...f, items: ids[f.id] || [3031], level: 14 }));
  // Due corazzati veri: tra i primi due c'e' chi taglia l'armatura, e dice quanta ne hanno.
  const tanks = fed(foes("Malphite", "Rammus", "Ahri", "Caitlyn", "Leona"), { Malphite: [3068, 3075, 3047], Rammus: [3075, 3110, 3047] });
  const r = go("Jinx", "adc", tanks, [3031, 3006, 3085], 26);
  assert.ok(r.next.some((x) => /ha \d+ di armatura/.test(x.why[0])), r.next.map((x) => x.why[0]).join());
  // Tutti danni fisici, e in corsia Zed: la Clessidra passa davanti e dice perche'.
  const zed = go("Ahri", "mid", foes("Darius", "LeeSin", "Zed", "Caitlyn", "Pyke"), [6655, 3020]).next[0];
  assert.ok(!zed.main && zed.proof >= RULE.proof && /^situazionale: \d+% dei loro danni è fisico/.test(zed.why[0]), zed.why.join());
  // Contro chi non si cura e non ha scudi, niente antiferita ne' antiscudo in cima.
  for (const [id, role] of [["Jinx", "adc"], ["Zed", "mid"], ["Lux", "mid"]]) {
    const best = go(id, role, foes("Renekton", "Graves", "Zoe", "Ezreal", "Leona")).next[0];
    assert.ok(best.main || !/Ferita grave|scudi/.test(best.why.join()), `${id}: ${best.name}`);
  }
  assert.equal(S.option({ name: "A", main: true, why: ["b"] }), "A");
  assert.equal(S.option({ name: "A", main: false, why: ["situazionale: b"] }), "A, situazionale: b");
});

test("le soglie dei situazionali vengono dalle partite, e sono coerenti", () => {
  assert.deepEqual(Object.keys(RULE.worth), require("../js/counter.js").KINDS);
  assert.ok(Object.values(RULE.worth).every((v) => v >= 0) && RULE.scale > 0 && RULE.proof > 0);
  const [edge, share, each, , , , win] = RULE.meta.test;
  // La conferma e' sulla stessa soglia che si usa, e li' i situazionali non fanno perdere.
  assert.equal(edge, RULE.edge);
  assert.ok(share < 15 && each >= 0 && win >= 0);
  // Quante volte l'app ne mette uno davanti: poche, ma non mai.
  let first = 0, all = 0;
  CHAMPIONS.forEach((c, n) => {
    for (const role of c.main) for (let k = 0; k < 6; k++) {
      const pick = (r, i) => { const l = CHAMPIONS.filter((x) => x.main.includes(r) && x.id !== c.id); return l[(n * 7 + k * 13 + i * 29) % l.length].id; };
      const r = S.next({ id: c.id, role, items: [], minute: 9, foes: foes(...["top", "jungle", "mid", "adc", "support"].map(pick)) })?.next[0];
      if (r) { all++; first += !r.main; }
    }
  });
  assert.ok(first / all > 0.005 && first / all < 0.15, `${first} su ${all}`);
});

test("i minion si confrontano con chi gioca lo stesso campione", () => {
  const f = S.farm({ id: "Ahri", role: "mid", cs: 60, minute: 10 });
  assert.ok(f.usual > 70 && f.usual < 90 && f.gap === 60 - f.usual);
  assert.equal(S.farm({ id: "Ahri", role: "mid", cs: 10, minute: 2 }), null);
  const rate = (cs) => S.income({ role: "mid", cs, minute: 15 });
  assert.ok(rate(140) > rate(80) && rate(80) > 200);
});
