/*
 * Cosa scrivere nel riquadro sopra il gioco: poche righe, da leggere in un
 * attimo mentre si tiene premuto Tab. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const SHOP = node ? require("./shop.js") : root.EloShop;

  const thousands = (n) => String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, ".");
  const signed = (n) => (n > 0 ? "+" : n < 0 ? "-" : "") + thousands(n);

  // Oggetti che non si consigliano mai, e quindi mancano in builds.js, ma che
  // qualcuno puo' avere addosso: evoluzioni, stivali migliorati, avvio da support
  // e da jungler. Prezzi interi da Data Dragon 16.24.1; pozioni e ward non contano.
  const PRICE = { 3040: 2900, 3042: 2900, 3121: 2400, 3095: 3200, 2526: 2250, 2530: 2250, 2421: 1600, 3041: 1500, 3010: 900, 3013: 900, 2422: 300,
    3168: 1100, 3170: 1000, 3171: 900, 3172: 1100, 3173: 1250, 3174: 1200, 3175: 1100, 3176: 900, 2051: 950, 3112: 950, 3177: 950, 3184: 950,
    3865: 400, 3866: 400, 3867: 400, 3869: 400, 3870: 400, 3871: 400, 3876: 400, 3877: 400, 1105: 450, 1106: 450, 1107: 450 };

  /*
   * Differenza di oro, stimata dal prezzo degli oggetti che si vedono sul
   * tabellone: quello ancora in tasca il gioco lo dice solo per chi gioca.
   */
  function gold(g) {
    const spent = (p) => p.items.reduce((n, id) => n + (SHOP.cost(id) || PRICE[id] || 0), 0);
    const sum = (s) => s.players.reduce((n, p) => n + spent(p), 0);
    if (!g.them.players.length) return null;
    const foe = g.me && g.them.players.find((p) => p.role === g.me.role);
    return { team: sum(g.us) - sum(g.them), lane: foe ? spent(g.me) - spent(foe) : null, foe: foe?.name || "" };
  }

  function purchase(g, shop) {
    const best = shop?.next[0];
    if (!best || !g.me) return null;
    const cart = SHOP.basket(best.id, g.me.items, g.me.gold);
    const names = cart.buy.map((i) => SHOP.item(i)[0]).join(" e ");
    const other = shop.next[1];
    return { tone: "", title: `Compra: ${best.name}`, lines: [
      cart.whole ? `Hai già l'oro: costa ${thousands(best.left)}.` : `Ti mancano ${thousands(best.left - g.me.gold)} di oro.${names ? ` Intanto: ${names}.` : ""}`,
      other ? `Oppure ${other.name}.` : "",
    ].filter(Boolean) };
  }

  /*
   * g: partita da coach.js; tips: consigli in ordine di peso; shop: prossimi
   * acquisti di chi gioca; jungler: { name, text, seen } da js/live.js.
   * Restituisce i blocchi dall'alto in basso: [{ tone, title, lines }].
   */
  function blocks({ g, tips = [], shop = null, jungler = null }) {
    if (!g || g.result) return [];
    const out = [];
    // L'acquisto ha il suo blocco, e i "+N punti" qui sarebbero solo rumore.
    const plain = (t) => t.replace(/ \(\+\d+ punti\)/g, "");
    const [first, second] = tips.filter((t) => !/^(buy|part)-/.test(t.id));
    if (first) out.push({ tone: "first", title: plain(first.title), lines: first.options.slice(0, 3).map(plain) });
    if (second) out.push({ tone: "", title: plain(second.title), lines: second.options.slice(0, 1).map(plain) });
    const buy = purchase(g, shop);
    if (buy) out.push(buy);
    const lead = gold(g);
    if (lead) out.push({ tone: "", title: `Oro speso, squadra: ${lead.team ? signed(lead.team) : "pari"}`, lines: [
      lead.lane === null ? "" : `Tu contro ${lead.foe}: ${lead.lane ? signed(lead.lane) : "pari"}.`,
    ].filter(Boolean) });
    // Se il jungler e' gia' in uno dei due consigli non serve ripeterlo.
    if (jungler && ![first, second].some((t) => /^jg-/.test(t?.id))) out.push({ tone: jungler.seen ? "alert" : "", title: `Jungler: ${jungler.name}`, lines: [jungler.text] });
    return out;
  }

  const api = { blocks, gold };
  if (node) module.exports = api;
  else root.EloOverlay = api;
})(typeof window !== "undefined" ? window : this);
