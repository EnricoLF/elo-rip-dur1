/*
 * Il diario di una partita, per chi la gioca: quando e' tornato in base e con
 * quanto oro, quanto ne ha tenuto fermo, i minion al 10', le morti che sono
 * costate un obiettivo e i consigli visti. Niente DOM e nessun nome di giocatore.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const SHOP = node ? require("./shop.js") : root.EloShop;

  const RICH = 1500;      // sopra questo oro in tasca, si conta come fermo
  const EARLY = 1200;     // solo nei primi 20 minuti: dopo gli oggetti costano di piu'
  const VISIT = 45;       // acquisti piu' vicini di cosi' sono la stessa visita in base
  const BACK = 15;        // appena rinati si e' ancora lontani da tutto
  const AWAY = 20;        // senza letture per piu' di cosi': un buco
  const WORTH = { drago: 4, Barone: 6, Araldo: 3, inibitore: 5, torre: 2 };

  const start = (g) => ({ v: 1, champ: g.me.id, role: g.me.role, from: Math.round(g.time), time: g.time, gold: g.me.gold, items: [...g.me.items], dead: false,
    visits: [], deaths: [], rich: 0, blind: 0, cs10: null, score: [0, 0, 0], cs: 0, foe: "", tips: [], took: [], result: "" });

  // Gli oggetti di adesso che prima non c'erano.
  function gained(before, now) {
    const left = [...before];
    return now.filter((id) => { const i = left.indexOf(id); if (i < 0) return true; left.splice(i, 1); return false; });
  }

  /*
   * Una lettura in piu'. d: da start(), oppure null; g: da coach.read(); tips: i
   * consigli in cima alla pagina. Restituisce il diario aggiornato.
   */
  function feed(d, g, tips = []) {
    if (!g?.me?.id || !g.rift) return d;
    if (!d || d.champ !== g.me.id || g.time < d.time - 30) d = start(g);
    const dt = g.time - d.time;
    const me = g.me;
    if (dt > AWAY) d.blind += dt;
    else if (dt > 0) {
      if (!me.dead && d.gold >= RICH && g.time <= EARLY) d.rich += dt;
      if (d.time < 600 && g.time >= 600) d.cs10 = me.cs;
    }
    if (me.dead && !d.dead) d.deaths.push({ t: Math.round(g.time), back: Math.round(g.time + me.back) });
    // Una visita in base: oggetti nuovi e oro che scende. All'inizio non conta.
    const paid = d.gold - me.gold;
    if (g.time > 90 && paid >= 40 && gained(d.items, me.items).length) {
      const last = d.visits.at(-1);
      const died = d.deaths.at(-1);
      if (last && g.time - last.t < VISIT) { last.spent += paid; last.t = Math.round(g.time); }
      else d.visits.push({ at: Math.round(g.time), t: Math.round(g.time), gold: d.gold, spent: paid, dead: me.dead || (!!died && g.time - died.back < 25) });
    }
    Object.assign(d, { time: g.time, gold: me.gold, items: [...me.items], dead: me.dead, took: g.log || [], result: g.result || "",
      score: [me.k, me.d, me.a], cs: me.cs, foe: g.them?.players.find((p) => p.role === me.role)?.id || d.foe || "" });
    // I consigli di sempre (il filo della partita) non si votano: non dicono una cosa precisa.
    if (!g.result) for (const t of tips.slice(0, 2)) {
      if (/^plan-/.test(t.id)) continue;
      const kind = t.id.split("-")[0];
      const seen = d.tips.find((x) => x.id === t.id && g.time - x.last < 120);
      if (seen) { seen.last = g.time; seen.secs += dt > 0 && dt <= AWAY ? dt : 0; } else d.tips.push({ id: t.id, kind, text: t.brief || t.title, t: Math.round(g.time), last: g.time, secs: 0 });
    }
    return d;
  }

  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");

  // Le morti dopo cui loro hanno preso qualcosa, mentre chi gioca era a terra.
  const costly = (d) => d.deaths.map((x) => {
    const lost = d.took.filter((o) => o.side === "them" && o.t >= x.t - 5 && o.t <= x.back + BACK).sort((a, b) => WORTH[b.what] - WORTH[a.what])[0];
    return lost && { t: x.t, what: lost.what };
  }).filter(Boolean);

  /*
   * Quello che si legge a fine partita: { lines: [[titolo, testo]], focus, tips }.
   * name: il nome del campione. Se manca un pezzo di partita, lo si dice.
   */
  function report(d, name) {
    const lines = [];
    const homes = d.visits.filter((v) => !v.dead);
    const mean = homes.length ? homes.reduce((n, v) => n + v.gold, 0) / homes.length : 0;
    lines.push(["Ritorni in base", homes.length ? `${homes.length}, senza contare le morti. In media con ${num(mean)} di oro: ${homes.slice(0, 6).map((v) => `${mmss(v.at)} con ${num(v.gold)}`).join(", ")}${homes.length > 6 ? "…" : ""}.` : "Nessuno, tranne dopo le morti."]);
    lines.push(["Oro fermo", d.rich >= 30 ? `${mmss(d.rich)} con più di ${num(RICH)} in tasca, nei primi ${EARLY / 60} minuti.` : `Quasi mai più di ${num(RICH)} in tasca, nei primi ${EARLY / 60} minuti.`]);
    const farm = d.role !== "support" && d.cs10 !== null ? SHOP.farm({ id: d.champ, role: d.role, cs: d.cs10, minute: 10 }) : null;
    if (farm) lines.push(["Minion al 10'", `${d.cs10}: ${Math.abs(farm.gap) < 5 ? "nella media" : `${Math.abs(farm.gap)} ${farm.gap > 0 ? "più" : "meno"} del solito`} per ${name}.`]);
    const cost = costly(d);
    lines.push(["Morti", !d.deaths.length ? "Nessuna." : `${d.deaths.length}. ${cost.length ? `Dopo ${cost.length === 1 ? "una" : cost.length} loro hanno preso qualcosa: ${cost.map((c) => `${c.what} (morte a ${mmss(c.t)})`).join(", ")}.` : "Nessuna ha lasciato un obiettivo a loro."}`]);
    const gap = d.blind + (d.from > 120 ? d.from : 0);
    if (gap > 60) lines.push(["Non visto", `L'app ha perso ${mmss(gap)} di questa partita: i conti qui sopra sono parziali.`]);
    const focus = cost.length >= 2 ? "Parti dalle morti prima degli obiettivi: due volte o più loro ne hanno approfittato."
      : d.rich >= 180 ? "Parti dai recall: l'oro fermo in tasca non ti fa vincere gli scontri."
      : farm && farm.gap <= -12 ? "Parti dai minion dei primi dieci minuti."
      : "";
    // Al massimo dieci, quelli rimasti di piu' sullo schermo, nell'ordine in cui sono usciti.
    const tips = d.tips.filter((t) => t.secs >= 6).sort((a, b) => b.secs - a.secs).slice(0, 10).sort((a, b) => a.t - b.t);
    return { lines, focus, tips };
  }

  // La versione da tenere, piu' corta. votes: { posto nella lista: "si" | "no" };
  // gold e story: il vantaggio nel tempo e i momenti della partita, da js/gold.js.
  function keep(d, votes = {}, day = "", { gold = [], story = [] } = {}) {
    const { tips } = report(d, "");
    return { v: 1, day, champ: d.champ, role: d.role, result: d.result, min: Math.round(d.time / 60), from: d.from, blind: Math.round(d.blind),
      homes: d.visits.filter((v) => !v.dead).map((v) => [v.at, v.gold]), rich: Math.round(d.rich), cs10: d.cs10, deaths: d.deaths.length, costly: costly(d), score: d.score, cs: d.cs, foe: d.foe, gold, story: story.map(({ t, side, text }) => ({ t, side, text })),
      tips: tips.map((t, i) => ({ t: t.t, kind: t.kind, text: t.text, vote: votes[i] || "" })) };
  }

  const api = { feed, report, keep, costly, mmss, num };
  if (node) module.exports = api;
  else root.EloDiary = api;
})(typeof window !== "undefined" ? window : this);
