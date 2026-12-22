/*
 * Cosa prendere e cosa bannare, dalle stesse statistiche della stima. Niente DOM.
 *
 * Ogni campione possibile si prova nel posto libero e si guarda dove finisce la
 * percentuale: contano la sua forza, la corsia, i compagni gia' scelti, gli
 * avversari gia' visti, la composizione e quanto lo conosce chi lo gioca.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const O = node ? require("./odds.js") : root.EloOdds;
  const { ROLES, sigmoid } = O;

  // Sotto questa quota un campione in quel ruolo e' una stranezza, non un consiglio.
  const RARE = 0.004;
  const share = (S, id, role) => (S.champs[id]?.[role]?.[2] || 0) / (2 * S.meta.matches);

  /*
   * table: { us, them } liste di posti { role, id, know }, gone: id non disponibili.
   * know(id): 0, 1, 2 o undefined per chi gioca in quel ruolo.
   */
  function picks({ S, champs, role, us = [], them = [], gone = [], know = () => undefined, practice = [], past = [] }) {
    const mates = us.filter((s) => s.id && s.role !== role);
    const foes = them.filter((s) => s.id);
    const taken = new Set([...gone, ...mates.map((s) => s.id), ...foes.map((s) => s.id)]);
    const base = O.read(S, mates, foes, champs, { past, practice });
    const out = [];
    for (const c of champs.values()) {
      if (taken.has(c.id)) continue;
      const level = know(c.id);
      const r = O.read(S, [...mates, { role, id: c.id, know: level }], foes, champs, { past, practice });
      const seen = r.lanes.find((l) => l.role === role).us;
      const why = [];
      const add = (e, kind, id = "", text = "") => { if (Math.abs(e) >= 0.02) why.push({ e, kind, id, text }); };
      add(seen.e * S.mix.win, "champ");
      for (const f of foes) add(f.role === role ? O.lane(S, role, c.id, f.id) : O.rival(S, role, c.id, f.role, f.id), f.role === role ? "lane" : "foe", f.id);
      for (const m of mates) add(O.bond(S, role, c.id, m.role, m.id), "mate", m.id);
      for (const x of r.comp) add(x.e * S.mix.win, "comp", "", x.text);
      if (level !== undefined) add(practice[level] || 0, "know", "", String(level));
      out.push({
        id: c.id, p: r.p, gain: r.z - base.z, wr: seen.wr, n: seen.n, know: level,
        usual: share(S, c.id, role) >= RARE || level > 0,
        why: why.sort((a, b) => Math.abs(b.e) - Math.abs(a.e)),
      });
    }
    return out.sort((a, b) => b.usual - a.usual || b.p - a.p);
  }

  /*
   * Il ban migliore toglie piu' punti in media: quanto vi costa quel campione
   * per quanto spesso lo prendono. Uno fortissimo che non gioca nessuno non serve.
   */
  function bans({ S, champs, us = [], them = [], gone = [] }) {
    const mates = us.filter((s) => s.id);
    const foes = them.filter((s) => s.id);
    const taken = new Set([...gone, ...mates.map((s) => s.id), ...foes.map((s) => s.id)]);
    const base = O.read(S, mates, foes, champs).z;
    const out = [];
    for (const c of champs.values()) {
      if (taken.has(c.id)) continue;
      const row = { id: c.id, worth: 0, seen: 0, cost: 0, role: "" };
      for (const role of ROLES) {
        if (foes.some((f) => f.role === role)) continue;
        const often = share(S, c.id, role);
        if (often < RARE) continue;
        const cost = base - O.read(S, mates, [...foes, { role, id: c.id }], champs).z;
        row.seen += often;
        row.worth += often * cost;
        if (!row.role || often > share(S, c.id, row.role)) Object.assign(row, { role, cost });
      }
      if (row.role) out.push(row);
    }
    return out.sort((a, b) => b.worth - a.worth);
  }

  // Chi potrebbero prendere loro in un ruolo: prima i piu' giocati.
  function likely({ S, champs, role, gone = [] }) {
    const taken = new Set(gone);
    return [...champs.values()].filter((c) => !taken.has(c.id)).map((c) => ({ id: c.id, seen: share(S, c.id, role), wr: S.champs[c.id]?.[role]?.[1] / 1000 || null }))
      .sort((a, b) => b.seen - a.seen);
  }

  // In che ruolo si gioca di solito un campione, per disporre i nemici.
  const likes = (S) => (id, role) => {
    const total = ROLES.reduce((s, r) => s + share(S, id, r), 0);
    return Math.log((share(S, id, role) + 0.0005) / (total + 0.0025));
  };

  const api = { picks, bans, likely, likes, share, points: (z) => 100 * (sigmoid(z) - 0.5) };
  if (node) module.exports = api;
  else root.EloAdvisor = api;
})(this);
