/*
 * Quello che si prepara prima di giocare: rune, incantesimi, ordine delle
 * abilita', oggetti. I numeri vengono dalle partite vere (js/runes.js e
 * js/builds.js); qui diventano anche la pagina di rune e il set di oggetti da
 * mettere nel client. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const DATA = node ? require("./runes.js") : root.EloRunes;
  const SHOP = node ? require("./shop.js") : root.EloShop;

  const KEY = ["", "Q", "W", "E", "R"];
  const POTION = 2003;
  const FEW = 400;    // sotto queste partite i numeri dicono poco

  const label = (id) => DATA.runes[id] || DATA.shards[id] || DATA.styles[id] || "";

  /*
   * id e role di chi gioca; foes: i nemici { id, role } gia' scelti. Se in quel
   * ruolo il campione non si vede quasi mai, si usa il ruolo dove si gioca di piu'
   * e lo si dice in `from`. Restituisce null se non c'e' niente.
   */
  function plan({ id, role, foes = [] }) {
    const all = DATA.pages[id];
    if (!all) return null;
    const usual = Object.keys(all).sort((a, b) => all[b].n - all[a].n)[0];
    const at = all[role] ? role : usual;
    const d = all[at];
    const pages = d.p.map((p) => ({
      primary: p[0], sub: p[5], perks: [...p.slice(1, 5), ...p.slice(6, 11)], share: p[11], wr: p[12],
      names: { primary: label(p[0]), key: label(p[1]), sub: label(p[5]), small: [...p.slice(2, 5), ...p.slice(6, 8)].map(label), shards: p.slice(8, 11).map(label) },
    }));
    const [one, two, sure] = d.k || [];
    const third = one && two ? 6 - one - two : 0;
    return {
      id, role: at, from: at === role ? "" : at, n: d.n, few: d.n < FEW, wr: d.wr, pages,
      spells: d.s.map(([a, b, share]) => ({ ids: [a, b], names: [DATA.spells[a], DATA.spells[b]], share })),
      max: third ? [one, two, third].map((k) => KEY[k]) : [], sure, open: (d.o || []).map((k) => KEY[k]),
      path: SHOP.path({ id, role: at, foes }),
    };
  }

  // La pagina di rune come la vuole companion/client.mjs.
  const runes = (p, page, name) => ({ do: "runes", title: name, primary: page.primary, sub: page.sub, perks: page.perks });

  /*
   * Il set di oggetti: si trova nel negozio, gia' in ordine. champ e' il numero
   * del campione per il client. L'ordine delle abilita' sta nel titolo del primo
   * blocco, cosi' si legge anche in partita.
   */
  function items(p, name, champ) {
    if (!p.path) return null;
    const { start, boots, steps } = p.path;
    const blocks = [];
    const skills = p.max.length ? `, abilità ${p.open.length ? `${p.open.join(" ")}, poi ` : ""}${p.max.join(" > ")}` : "";
    if (start) {
      // Con l'oro che resta si prendono pozioni.
      const left = Math.floor((500 - (SHOP.cost(start.id) || 0)) / 50);
      blocks.push({ type: `Avvio${skills}`, items: [start.id, ...(left > 0 ? [POTION] : [])] });
    }
    if (steps.length) blocks.push({ type: "In ordine", items: steps.map((s) => s.id) });
    if (boots) blocks.push({ type: "Stivali", items: [boots.id] });
    const alts = [...new Set(steps.map((s) => s.alt?.id).filter((x) => x && !steps.some((s) => s.id === x)))];
    if (alts.length) blocks.push({ type: "Se serve altro", items: alts });
    // Prima i pezzi grossi, quelli che si comprano al primo ritorno.
    const parts = steps[0] ? SHOP.recipe(steps[0].id, []).missing.map((x) => x.id).sort((a, b) => SHOP.cost(b) - SHOP.cost(a)) : [];
    if (parts.length) blocks.push({ type: `Pezzi per ${steps[0].name}`, items: [...new Set(parts)].slice(0, 6) });
    return blocks.length ? { do: "items", title: name, champ, blocks } : null;
  }

  // Quello che il programma risponde, a parole.
  const WHY = {
    chiuso: "Il client di LoL è chiuso.",
    piene: "Le tue pagine di rune sono tutte occupate: cancellane una nel client e riprova.",
    rifiutata: "Il client non ha accettato questa pagina: forse le rune sono cambiate con una patch.",
    errore: "Il client non ha risposto. Riprova tra un attimo.",
    nome: "Scrivi il nome completo, con il cancelletto: Nome#EUW.",
    nessuno: "Nessun giocatore con questo nome sul tuo server.",
  };

  const api = { plan, runes, items, label, WHY };
  if (node) module.exports = api;
  else root.EloSetup = api;
})(typeof window !== "undefined" ? window : this);
