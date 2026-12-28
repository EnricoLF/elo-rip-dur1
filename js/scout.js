/*
 * Che giocatore e': dal grado e dalle ultime partite, senza nomi. Niente DOM.
 * I dati arrivano da companion/client.mjs, che li chiede al client; le medie per
 * ruolo con cui si confronta lo stile sono in js/style.js.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const STYLE = node ? require("./style.js") : root.EloStyle;

  const TIER = { IRON: "Ferro", BRONZE: "Bronzo", SILVER: "Argento", GOLD: "Oro", PLATINUM: "Platino", EMERALD: "Smeraldo", DIAMOND: "Diamante", MASTER: "Master", GRANDMASTER: "Grandmaster", CHALLENGER: "Challenger" };
  const TIERS = Object.keys(TIER);
  const STEP = { IV: 0, III: 1, II: 2, I: 3 };
  const AXIS = ["Combattimenti", "Minion", "Visione", "Obiettivi", "Danni", "Sopravvivenza"];

  function rank(r) {
    if (!r) return "Senza grado";
    const high = TIERS.indexOf(r.tier) >= TIERS.indexOf("MASTER");
    return `${TIER[r.tier] || r.tier}${r.division && !high ? " " + r.division : ""}, ${r.lp} LP`;
  }
  // Un numero solo per la linea nel tempo: 100 punti a divisione, 400 a grado.
  const points = (r) => {
    const t = r ? TIERS.indexOf(r.tier) : -1;
    if (t < 0) return null;
    const top = TIERS.indexOf("MASTER");
    return t >= top ? top * 400 + r.lp : t * 400 + (STEP[r.division] ?? 0) * 100 + r.lp;
  };

  const mean = (l, f) => (l.length ? l.reduce((n, x) => n + f(x), 0) / l.length : 0);
  const half = (n) => Math.round(n * 10) / 10;

  /*
   * Lo stile su sei assi, da 0 a 100 dove 50 e' la media di chi gioca lo stesso
   * ruolo. null se ci sono meno di cinque partite con il ruolo chiaro.
   */
  function radar(games) {
    const rows = games.filter((g) => STYLE.roles[g.role] && g.min >= 10);
    if (rows.length < 5) return null;
    const get = [(g) => g.k + g.a, (g) => g.cs, (g) => g.vision, (g) => g.objectives, (g) => g.damage, (g) => g.d];
    return AXIS.map((name, i) => {
      const z = mean(rows, (g) => { const [m, s] = STYLE.roles[g.role][i]; return (get[i](g) / g.min - m) / s; });
      // Una media di dieci partite sta quasi sempre entro uno scarto dalla media.
      return { name, value: Math.round(Math.max(4, Math.min(96, 50 + (i === 5 ? -z : z) * 30))), z };
    });
  }

  // I campioni piu' giocati: { champ, n, wins }.
  function pool(games) {
    const by = new Map();
    for (const g of games) { const x = by.get(g.champ) || { champ: g.champ, n: 0, wins: 0 }; x.n++; x.wins += g.win ? 1 : 0; by.set(g.champ, x); }
    return [...by.values()].sort((a, b) => b.n - a.n || b.wins - a.wins);
  }
  // Quante vinte o perse di fila, dalla piu' recente: 3 oppure -4.
  function streak(games) {
    if (!games.length) return 0;
    let n = 0;
    while (n < games.length && games[n].win === games[0].win) n++;
    return games[0].win ? n : -n;
  }

  /*
   * p: { rank, games } da companion/client.mjs, con la partita piu' recente per
   * prima; champ: il numero del campione di adesso; role: il suo ruolo adesso.
   * games null vuol dire che il client non ha dato lo storico.
   */
  function read(p, champ = 0, role = "") {
    const games = p.games || [];
    const n = games.length;
    const wins = games.filter((g) => g.win).length;
    const deaths = mean(games, (g) => g.d);
    const kda = n ? half((mean(games, (g) => g.k + g.a)) / Math.max(1, deaths)) : 0;
    const solo = p.rank?.solo || p.rank?.flex || null;
    const now = games.filter((g) => g.champ === champ);
    const roles = {};
    for (const g of games) if (g.role) roles[g.role] = (roles[g.role] || 0) + 1;
    const main = Object.entries(roles).sort((a, b) => b[1] - a[1])[0];
    const list = pool(games);
    const run = streak(games);
    // Al massimo tre cose, dalla piu' utile da sapere.
    const notes = [];
    if (n >= 10 && champ && !now.length) notes.push(["primo", `Non gioca questo campione da almeno ${n} partite`]);
    else if (now.length >= 5 && now.length >= n * 0.4) notes.push(["mano", `Lo gioca spesso: ${now.length} delle ultime ${n}`]);
    if (role && main && n >= 10 && main[0] !== role && main[1] >= n * 0.5 && (roles[role] || 0) <= n * 0.15) notes.push(["ruolo", "Fuori dal suo ruolo abituale"]);
    if (run <= -3) notes.push(["giu", `${-run} perse di fila`]);
    else if (run >= 3) notes.push(["su", `${run} vinte di fila`]);
    if (n >= 8 && deaths >= 7.5) notes.push(["muore", `Muore molto: ${half(deaths)} a partita`]);
    else if (n >= 8 && kda >= 4) notes.push(["solido", `Muore poco: ${half(deaths)} a partita`]);
    return { rank: rank(solo), ranked: solo, record: solo ? { n: solo.wins + solo.losses, wr: solo.wins + solo.losses ? Math.round((100 * solo.wins) / (solo.wins + solo.losses)) : null } : null,
      known: !!p.games, n, wins, wr: n ? Math.round((100 * wins) / n) : null, kda, deaths: half(deaths), cs: half(mean(games.filter((g) => g.role && g.role !== "support"), (g) => g.cs / g.min)),
      form: games.slice(0, 10).map((g) => g.win), pool: list.slice(0, 5), now: { n: now.length, wins: now.filter((g) => g.win).length }, run, notes: notes.slice(0, 3).map(([, t]) => t), kinds: notes.slice(0, 3).map(([k]) => k), radar: radar(games) };
  }

  /*
   * Una frase sola per il riquadro in gioco: quella che conta di piu' tra i nemici.
   * list: [{ name, card }] con card da read().
   */
  function headline(list) {
    const order = ["mano", "primo", "ruolo", "giu", "su", "muore", "solido"];
    return list.flatMap(({ name, card }) => card.kinds.map((k, i) => ({ name, rank: order.indexOf(k), text: card.notes[i] })))
      .sort((a, b) => a.rank - b.rank).filter((x, i, all) => all.findIndex((y) => y.name === x.name) === i).slice(0, 3);
  }

  const api = { read, rank, points, radar, headline, pool, streak, AXIS, TIER };
  if (node) module.exports = api;
  else root.EloScout = api;
})(typeof window !== "undefined" ? window : this);
