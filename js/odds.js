/*
 * Stima di vittoria da partite vere. Niente DOM: gira nel browser, nei test e
 * nell'addestramento (tools/stats), che usano la stessa definizione delle voci.
 *
 * E' una regressione logistica. Ogni voce vale in "logit": positivo aiuta voi,
 * negativo loro. I coefficienti stanno in js/stats.js, generato dai dati.
 *   campione   quanto vince in quel ruolo
 *   corsia     A contro B nello stesso ruolo, oltre alla forza dei due: quanto si
 *              vince, e quanto oro in piu' o in meno si ha al 15'
 *   coppia     A con B nella stessa squadra, oltre alla forza dei due
 *   incrocio   A contro B in ruoli diversi
 *   squadra    tratti della composizione: danni di un tipo solo, prima linea...
 *   pratica    quanto ognuno di voi conosce il campione che gli e' toccato
 *   voi        quanto avete vinto rispetto a quello che dicevano le draft
 */
(function (root) {
  const node = typeof module !== "undefined";
  const { traitsOf } = node ? require("./traits.js") : root.EloTraits;
  const { damageOf } = node ? require("./comp.js") : root.EloComp;

  const ROLES = ["top", "jungle", "mid", "adc", "support"];
  const DUOS = ROLES.flatMap((a, i) => ROLES.slice(i + 1).map((b) => [a, b]));
  const sigmoid = (z) => 1 / (1 + Math.exp(-z));
  const logit = (p) => Math.log(p / (1 - p));

  /* ---------- tratti della composizione ---------- */

  // Quello che serve di un campione, in numeri.
  function profile(id, role, dmg) {
    const t = traitsOf(id, role);
    const has = (tag) => (t.tags.includes(tag) ? 1 : 0);
    const [phys, w] = damageOf(id, role, dmg);
    return { w, phys: w * phys, engage: t.engage, front: t.front, cc: t.cc, peel: t.peel, poke: t.poke, split: t.split,
      early: t.early, late: t.late, dive: has("D"), shred: has("P"), carry: has("X"), area: has("A") };
  }

  // Somme sulla squadra: tutto il resto si ricava da qui.
  function totals(list) {
    const s = { n: 0, w: 0, phys: 0, engage: 0, starters: 0, wall: 0, tanks: 0, cc: 0, peel: 0, poke: 0, split: 0, early: 0, late: 0, dive: 0, shred: 0, carry: 0, area: 0 };
    for (const p of list) {
      s.n++;
      for (const k of ["w", "phys", "engage", "cc", "peel", "poke", "early", "late", "dive", "shred", "carry", "area"]) s[k] += p[k];
      s.starters += p.engage >= 2;
      s.wall += p.front >= 2;
      s.tanks += p.front === 3;
      s.split += p.split >= 3;
    }
    return s;
  }

  const mixOf = (s) => (s.w ? s.phys / s.w : 0.45);

  // Le somme semplici le spiega gia' la forza dei campioni: qui stanno solo
  // soglie e incroci, cioe' quello che nasce dal mettere insieme cinque scelte.
  const FEATURES = [
    // Il meglio sta intorno al 45% di danni fisici; oltre le soglie si perde piu' in fretta.
    ["phys", "Troppi danni fisici", (a) => Math.max(0, mixOf(a) - 0.5) / 0.5],
    ["allphys", "Troppi danni fisici", (a) => Math.max(0, mixOf(a) - 0.7) / 0.3],
    ["magic", "Troppi danni magici", (a) => Math.max(0, 0.4 - mixOf(a)) / 0.4],
    ["allmagic", "Troppi danni magici", (a) => Math.max(0, 0.25 - mixOf(a)) / 0.25],
    ["nofront", "Senza prima linea", (a) => +(a.wall === 0)],
    ["fronts", "Tre o più in prima linea", (a) => +(a.wall >= 3)],
    ["nostart", "Nessuno che inizi gli scontri", (a) => +(a.starters === 0)],
    ["nocc", "Pochissimi controlli", (a) => +(a.cc <= 5)],
    ["carries", "Tre o più carry da proteggere", (a) => +(a.carry >= 3)],
    ["area", "Tanti danni ad area insieme", (a) => +(a.area >= 3)],
    ["dive", "Chi salta contro chi non protegge", (a, b) => (a.dive * Math.max(0, 6 - b.peel)) / 12],
    ["reach", "Ingaggio contro danni da lontano", (a, b) => (a.engage * b.poke) / 30],
    ["tanks", "Tank contro chi non li scioglie", (a, b) => +(a.tanks >= 2 && b.shred === 0)],
    ["tempo", "Più forti presto contro chi cresce tardi", (a, b) => ((a.early - a.late) * (b.late - b.early)) / 9],
  ];

  function compose(us, them) {
    const [a, b] = [totals(us), totals(them)];
    return FEATURES.map(([, , f]) => f(a, b) - f(b, a));
  }

  /* ---------- lettura ---------- */

  const seat = (slots) => Object.fromEntries((slots || []).filter((s) => s?.id && ROLES.includes(s.role)).map((s) => [s.role, s.id]));

  // Nei file gli effetti sono interi, in millesimi.
  const pair = (table, a, b) => table?.[a]?.[b];
  const effect = (table, a, b) => (pair(table, a, b) || 0) / 1000;

  function champ(S, id, role) {
    const c = S.champs[id];
    const r = c?.[role];
    if (r) return { e: r[0] / 1000, wr: r[1] / 1000, n: r[2], gold: r[3] };
    return { e: ((c?.e || 0) + S.off) / 1000, wr: null, n: 0, gold: 0 };
  }

  // Una corsia sta scritta in un verso solo: nell'altro si cambia segno.
  function clash(S, role, a, b) {
    const t = S.lanes[role];
    const [d, k] = pair(t, a, b) ? [pair(t, a, b), 1] : [pair(t, b, a), -1];
    return d ? { e: (k * d[0]) / 1000, wr: k > 0 ? d[1] / 1000 : 1 - d[1] / 1000, n: d[2], gold: k * d[3] } : null;
  }

  /*
   * us, them: liste di posti { role, id }. them puo' mancare o essere a meta':
   * chi non c'e' vale come un avversario medio.
   * past: partite gia' giocate, [{ z, won }], per il vostro scarto dalla media.
   * practice: peso di "mai", "ogni tanto" e "spesso" (js/board.js); si applica
   * ai posti che hanno `know` 0, 1 o 2. Chi non lo dice vale come la media.
   */
  function read(S, us, them, champs, { past = [], practice = [] } = {}) {
    const [a, b] = [seat(us), seat(them)];
    const dmg = (id) => champs.get(id)?.dmg;
    const lines = { champs: 0, lanes: 0, duos: 0, cross: 0, comp: 0, know: (us || []).reduce((s, x) => s + (practice[x.know] || 0), 0) };
    let unsure = 0;

    const lanes = ROLES.map((role) => {
      const row = { role, us: null, them: null, duel: null };
      if (a[role]) { row.us = { id: a[role], ...champ(S, a[role], role) }; lines.champs += row.us.e; unsure += S.sd.champ ** 2 / (1 + row.us.n * S.sd.champ ** 2 * 0.25); }
      if (b[role]) { row.them = { id: b[role], ...champ(S, b[role], role) }; lines.champs -= row.them.e; unsure += S.sd.champ ** 2 / (1 + row.them.n * S.sd.champ ** 2 * 0.25); }
      if (a[role] && b[role]) {
        const d = clash(S, role, a[role], b[role]);
        if (d) { lines.lanes += d.e * S.mix.win + (d.gold / 1000) * S.mix.gold; row.duel = { ...d, gold: d.gold + row.us.gold - row.them.gold }; }
        unsure += S.sd.lane ** 2 / (1 + (d?.n || 0) * S.sd.lane ** 2 * 0.25);
      }
      return row;
    });

    for (const [r, q] of DUOS) {
      const [duo, cross] = [S.duos[`${r}+${q}`], S.cross[`${r}-${q}`]];
      lines.duos += effect(duo, a[r], a[q]) - effect(duo, b[r], b[q]);
      lines.cross += effect(cross, a[r], b[q]) - effect(cross, b[r], a[q]);
    }

    // I tratti di squadra hanno senso solo con cinque scelte. Se gli avversari
    // non sono completi, i vostri si confrontano con la squadra media.
    const comp = [];
    const full = (x) => ROLES.every((r) => x[r]);
    if (full(a)) {
      const side = (x) => totals(ROLES.map((r) => profile(x[r], r, dmg(x[r]))));
      const [ta, tb] = [side(a), full(b) ? side(b) : null];
      FEATURES.forEach(([key, , f], i) => {
        const v = tb ? f(ta, tb) - f(tb, ta) : f.length === 1 ? f(ta) - (S.average?.[key] || 0) : 0;
        const e = v * (S.comp[key] || 0);
        if (!e) return;
        lines.comp += e;
        const same = comp.find((c) => c.text === FEATURES[i][1]);
        if (same) same.e += e; else comp.push({ text: FEATURES[i][1], v, e });
      });
    }

    // Ogni voce si calibra; le corsie lo sono gia', perche' mescolano due misure.
    for (const k of ["champs", "duos", "cross", "comp"]) lines[k] *= S.mix.win;
    const draft = lines.champs + lines.lanes + lines.duos + lines.cross + lines.comp + lines.know;
    const team = habit(past);
    const z = draft + team.e;
    const sd = Math.sqrt(unsure * S.mix.win ** 2 + S.sd.rest ** 2 + team.sd ** 2);
    return {
      p: sigmoid(z), low: sigmoid(z - 1.28 * sd), high: sigmoid(z + 1.28 * sd),
      z: draft, lines: { ...lines, team: team.e },
      lanes, comp, team, against: Object.keys(b).length, size: Object.keys(a).length,
    };
  }

  /*
   * Il vostro scarto: quanto vincete oltre a quello che dicevano le draft.
   * Prior normale centrato su zero, cosi' poche partite spostano poco.
   */
  const HABIT = 0.25;
  function habit(past) {
    let t = 0;
    let h = 1 / HABIT ** 2;
    for (let k = 0; k < 20; k++) {
      let g = -t / HABIT ** 2;
      h = 1 / HABIT ** 2;
      for (const { z, won } of past) { const p = sigmoid(z + t); g += (won ? 1 : 0) - p; h += p * (1 - p); }
      t += g / h;
      if (Math.abs(g / h) < 1e-9) break;
    }
    return { e: t, sd: Math.sqrt(1 / h), n: past.length, won: past.filter((g) => g.won).length };
  }

  /* ---------- a partita in corso ---------- */

  // Solo cio' che si legge sul tabellone e negli annunci. Ogni voce e' "voi meno loro".
  const BOARD = ["kills", "towers", "dragons", "level", "cs", "soul", "elder", "baron", "inhibs"];
  function board(g) {
    const d = (f) => f(g.us) - f(g.them);
    const up = (t, last) => +(t >= 0 && g.time - t < last);
    return {
      kills: d((s) => s.kills), towers: d((s) => s.towers), dragons: d((s) => s.dragons), level: d((s) => s.level), cs: d((s) => s.cs),
      soul: d((s) => +(s.dragons >= 4)), elder: d((s) => up(s.elder, 150)), baron: d((s) => up(s.baron, 180)),
      // Contano gli inibitori a terra degli altri.
      inhibs: g.them.inhibs - g.us.inhibs,
    };
  }

  // Lo stesso vantaggio pesa in modo diverso al 10' e al 30': i pesi scorrono col tempo.
  function clock(seconds) {
    const s = Math.min(40, Math.max(3, seconds / 60)) / 20 - 1;
    return { mid: [1, s, s * s], late: [1, Math.max(0, s)] };
  }
  const at = (w, seconds) => { const t = clock(seconds); return w.reduce((sum, v, i) => sum + v * (w.length === 3 ? t.mid : t.late)[i], 0); };

  // L: i pesi di js/board.js.
  function now(L, g, draft = 0) {
    const x = board(g);
    const lines = Object.fromEntries(BOARD.map((k) => [k, x[k] * at(L.w[k], g.time)]));
    lines.draft = draft * Math.max(0, at(L.w.draft, g.time));
    return { p: sigmoid(Object.values(lines).reduce((a, b) => a + b, 0)), lines };
  }

  /* ---------- pezzi singoli, per spiegare un consiglio ---------- */

  // Quanto rendono insieme due compagni, e quanto uno soffre un avversario di un altro ruolo.
  function bond(S, r1, a, r2, b) {
    const straight = ROLES.indexOf(r1) < ROLES.indexOf(r2);
    return S.mix.win * (straight ? effect(S.duos[`${r1}+${r2}`], a, b) : effect(S.duos[`${r2}+${r1}`], b, a));
  }
  function rival(S, r1, a, r2, b) {
    const straight = ROLES.indexOf(r1) < ROLES.indexOf(r2);
    return S.mix.win * (straight ? effect(S.cross[`${r1}-${r2}`], a, b) : -effect(S.cross[`${r2}-${r1}`], b, a));
  }
  function lane(S, role, a, b) {
    const d = clash(S, role, a, b);
    return d ? d.e * S.mix.win + (d.gold / 1000) * S.mix.gold : 0;
  }

  const api = { ROLES, DUOS, BOARD, board, now, FEATURES, profile, totals, compose, read, bond, rival, lane, habit, sigmoid, logit };
  if (node) module.exports = api;
  else root.EloOdds = api;
})(this);
