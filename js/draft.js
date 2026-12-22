/*
 * Motore di estrazione: niente DOM, solo regole. Lo stesso file gira nel
 * browser (window.EloDraft) e nei test con Node.
 */
(function (root) {
  const ROLES = ["top", "jungle", "mid", "adc", "support"];

  // Intero uniforme in [0, n) dal generatore crittografico, senza bias da modulo.
  function randInt(n) {
    const limit = Math.floor(2 ** 32 / n) * n;
    const buf = new Uint32Array(1);
    do crypto.getRandomValues(buf); while (buf[0] >= limit);
    return buf[0] % n;
  }
  const pick = (list, rnd = randInt) => list[rnd(list.length)];

  function shuffle(list, rnd = randInt) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /*
   * Campioni disponibili in un ruolo.
   *   flex:      include anche i ruoli alternativi
   *   overrides: { ruolo: { id: true | false } }, scelte manuali del team
   */
  function pool(champions, role, { flex = false, overrides = {} } = {}) {
    const forced = overrides[role] || {};
    return champions.filter((c) => {
      if (c.id in forced) return forced[c.id];
      return c.main.includes(role) || (flex && c.flex.includes(role));
    });
  }

  /*
   * Ruolo a ciascun giocatore. Chi ha un ruolo fisso lo tiene, gli altri si
   * dividono i rimanenti. Con `previous` ({ id: ruolo }) si evita, finche'
   * possibile, che qualcuno ripeta il ruolo della partita prima.
   */
  function assignRoles(players, { previous = null, rnd = randInt } = {}) {
    const fixed = {};
    for (const p of players) {
      if (p.fixed && !Object.values(fixed).includes(p.fixed)) fixed[p.id] = p.fixed;
    }
    const open = players.filter((p) => !fixed[p.id]);
    const free = ROLES.filter((r) => !Object.values(fixed).includes(r));
    const deal = () => {
      const roles = shuffle(free, rnd);
      return Object.fromEntries(open.map((p, i) => [p.id, roles[i]]));
    };
    const repeats = (d) => open.filter((p) => previous && previous[p.id] === d[p.id]).length;

    let best = deal();
    for (let i = 0; previous && i < 200 && repeats(best) > 0; i++) {
      const next = deal();
      if (repeats(next) < repeats(best)) best = next;
    }
    return { ...fixed, ...best };
  }

  /*
   * Un campione diverso per ogni ruolo richiesto.
   *   used: id da evitare (modalita' senza ripetizioni). Se in un ruolo non
   *         resta nessuno, per quel ruolo si riparte dal pool intero.
   * Lancia un errore con `.role` se non c'e' modo di completare la squadra.
   */
  function assignChampions(champions, roles, { used = [], taken = [], rnd = randInt, ...poolOpts } = {}) {
    const usedSet = new Set(used);
    const takenSet = new Set(taken);
    const recycled = [];
    const slots = roles.map((role) => {
      const all = pool(champions, role, poolOpts).filter((c) => !takenSet.has(c.id));
      if (!all.length) throw Object.assign(new Error("empty"), { role });
      const fresh = all.filter((c) => !usedSet.has(c.id));
      if (!fresh.length) recycled.push(role);
      return { role, options: fresh.length ? fresh : all };
    });

    // Prima i ruoli con meno scelta, tornando indietro se ci si incastra.
    const order = slots.slice().sort((a, b) => a.options.length - b.options.length);
    const result = {};
    const chosen = new Set();
    const place = (i) => {
      if (i === order.length) return true;
      for (const c of shuffle(order[i].options, rnd)) {
        if (chosen.has(c.id)) continue;
        chosen.add(c.id);
        result[order[i].role] = c.id;
        if (place(i + 1)) return true;
        chosen.delete(c.id);
      }
      return false;
    };
    if (!place(0)) throw Object.assign(new Error("conflict"), { role: order[0].role });
    return { picks: result, recycled };
  }

  // Quota di danno fisico della squadra, da 0 (tutto magico) a 1 (tutto fisico).
  function physicalShare(champs) {
    if (!champs.length) return 0.5;
    const w = { A: 1, H: 0.5, P: 0 };
    return champs.reduce((s, c) => s + (w[c.dmg] ?? 0.5), 0) / champs.length;
  }

  const api = { ROLES, randInt, pick, shuffle, pool, assignRoles, assignChampions, physicalShare };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloDraft = api;
})(this);
