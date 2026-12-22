const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAMPIONS, inferRoles } = require("../js/champions.js");
const D = require("../js/draft.js");

const players = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
const byId = Object.fromEntries(CHAMPIONS.map((c) => [c.id, c]));

test("la tabella dei campioni e' coerente", () => {
  assert.equal(new Set(CHAMPIONS.map((c) => c.id)).size, CHAMPIONS.length);
  for (const c of CHAMPIONS) {
    assert.match(c.dmg, /^[APH]$/, c.id);
    assert.ok(c.main.length > 0, `${c.id} non ha un ruolo`);
    const all = [...c.main, ...c.flex];
    assert.ok(all.every((r) => D.ROLES.includes(r)), `${c.id} ha un ruolo sconosciuto`);
    assert.equal(new Set(all).size, all.length, `${c.id} ha un ruolo doppio`);
  }
  for (const r of D.ROLES) assert.ok(D.pool(CHAMPIONS, r).length >= 20, r);
});

test("cinque giocatori ricevono cinque ruoli diversi", () => {
  for (let i = 0; i < 500; i++) {
    const roles = Object.values(D.assignRoles(players));
    assert.deepEqual(roles.sort(), D.ROLES.slice().sort());
  }
});

test("la distribuzione dei ruoli e' uniforme", () => {
  const n = 20000;
  const count = {};
  for (let i = 0; i < n; i++) {
    const r = D.assignRoles(players).a;
    count[r] = (count[r] || 0) + 1;
  }
  for (const r of D.ROLES) assert.ok(Math.abs(count[r] / n - 0.2) < 0.02, `${r}: ${count[r]}`);
});

test("i ruoli fissi restano fissi, anche con meno di cinque giocatori", () => {
  const team = [{ id: "a", fixed: "mid" }, { id: "b" }, { id: "c" }];
  for (let i = 0; i < 200; i++) {
    const roles = D.assignRoles(team);
    assert.equal(roles.a, "mid");
    assert.equal(new Set(Object.values(roles)).size, 3);
  }
});

test("con i ruoli precedenti nessuno ripete, se possibile", () => {
  let previous = D.assignRoles(players);
  for (let i = 0; i < 300; i++) {
    const next = D.assignRoles(players, { previous });
    for (const p of players) assert.notEqual(next[p.id], previous[p.id]);
    previous = next;
  }
});

test("ogni campione e' adatto al ruolo e nessuno e' doppio", () => {
  for (let i = 0; i < 500; i++) {
    const flex = i % 2 === 0;
    const { picks } = D.assignChampions(CHAMPIONS, D.ROLES, { flex });
    assert.equal(new Set(Object.values(picks)).size, 5);
    for (const [role, id] of Object.entries(picks)) {
      const c = byId[id];
      assert.ok(c.main.includes(role) || (flex && c.flex.includes(role)), `${id} in ${role}`);
    }
  }
});

test("prima o poi escono tutti i campioni", () => {
  const seen = new Set();
  for (let i = 0; i < 4000; i++) Object.values(D.assignChampions(CHAMPIONS, D.ROLES).picks).forEach((id) => seen.add(id));
  assert.equal(seen.size, CHAMPIONS.length);
});

test("senza ripetizioni: esclude i gia' usciti e ricicla solo a pool finito", () => {
  const supports = D.pool(CHAMPIONS, "support").map((c) => c.id);
  const last = supports.pop();
  const almost = D.assignChampions(CHAMPIONS, ["support"], { used: supports });
  assert.equal(almost.picks.support, last);
  assert.deepEqual(almost.recycled, []);
  const done = D.assignChampions(CHAMPIONS, ["support"], { used: [...supports, last] });
  assert.deepEqual(done.recycled, ["support"]);
});

test("le modifiche manuali al pool valgono e i conflitti si risolvono", () => {
  const only = (role, ids) =>
    Object.fromEntries(CHAMPIONS.map((c) => [c.id, ids.includes(c.id)]));
  const overrides = { top: only("top", ["Garen"]), mid: only("mid", ["Garen", "Ahri"]) };
  for (let i = 0; i < 50; i++) {
    const { picks } = D.assignChampions(CHAMPIONS, ["top", "mid"], { overrides });
    assert.deepEqual(picks, { top: "Garen", mid: "Ahri" });
  }
  assert.throws(
    () => D.assignChampions(CHAMPIONS, ["top"], { overrides: { top: only("top", []) } }),
    (e) => e.message === "empty" && e.role === "top"
  );
  assert.throws(
    () => D.assignChampions(CHAMPIONS, ["top", "mid"], { overrides: { top: only("top", ["Garen"]), mid: only("mid", ["Garen"]) } }),
    /conflict/
  );
});

test("un campione nuovo riceve un ruolo dalla classe", () => {
  assert.deepEqual(inferRoles(["Marksman"]), { main: ["adc"], flex: [] });
  assert.deepEqual(inferRoles(["Mage", "Support"]), { main: ["mid"], flex: ["support"] });
});
