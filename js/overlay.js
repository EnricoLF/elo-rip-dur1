/*
 * Cosa scrivere nel riquadro sopra il gioco: poche righe, da leggere in un
 * attimo mentre si tiene premuto Tab. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const SHOP = node ? require("./shop.js") : root.EloShop;
  const B = node ? require("./builds.js") : root.EloBuilds;

  const thousands = (n) => String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, ".");
  const signed = (n) => (n > 0 ? "+" : n < 0 ? "-" : "") + thousands(n);

  // Oggetti che non si consigliano mai, e quindi mancano in builds.js, ma che
  // qualcuno puo' avere addosso: evoluzioni, stivali migliorati, avvio da support
  // e da jungler. Prezzi interi da Data Dragon 16.24.1; pozioni e ward non contano.
  const PRICE = { 3040: 2900, 3042: 2900, 3121: 2400, 3095: 3200, 2526: 2250, 2530: 2250, 2421: 1600, 3041: 1500, 3010: 900, 3013: 900, 2422: 300,
    3168: 1100, 3170: 1000, 3171: 900, 3172: 1100, 3173: 1250, 3174: 1200, 3175: 1100, 3176: 900, 2051: 950, 3112: 950, 3177: 950, 3184: 950,
    3865: 400, 3866: 400, 3867: 400, 3869: 400, 3870: 400, 3871: 400, 3876: 400, 3877: 400, 1105: 450, 1106: 450, 1107: 450 };

  // Il posto di un'icona nel suo foglio: oggetti nell'ordine di builds.js, facce in
  // quello dei titoli di ddragon.js (vedi tools/sync-ddragon.mjs).
  const shelf = new Map(Object.keys(B.items).map((id, i) => [+id, i]));
  const faces = new Map(Object.keys((!node && root.EloDdragon?.titles) || {}).map((id, i) => [id, i]));
  const pic = (id, text) => ({ icon: shelf.has(id) ? shelf.get(id) : null, text });

  /*
   * L'oro di ognuno, stimato dal prezzo degli oggetti che si vedono sul tabellone:
   * quello ancora in tasca il gioco lo dice solo per chi gioca.
   */
  const spent = (p) => p.items.reduce((n, id) => n + (SHOP.cost(id) || PRICE[id] || 0), 0);
  const total = (s) => s.players.reduce((n, p) => n + spent(p), 0);
  const gap = (n) => (n ? signed(n) : "pari");

  // I numeri da scrivere sul tabellone, riga per riga, nell'ordine in cui li da' il gioco.
  function board(g) {
    if (!g || g.result || !g.us.players.length || !g.them.players.length) return null;
    const side = (p) => (p ? { icon: faces.has(p.id) ? faces.get(p.id) : null, text: thousands(spent(p)) } : null);
    const rows = [0, 1, 2, 3, 4].map((row) => {
      const [a, b] = [g.us, g.them].map((s) => s.players.find((p) => p.row === row));
      return { us: side(a), them: side(b), lead: a && b ? gap(spent(a) - spent(b)) : "" };
    });
    return { us: thousands(total(g.us)), them: thousands(total(g.them)), lead: gap(total(g.us) - total(g.them)), rows };
  }

  // Cosa comprare tornando adesso, ogni pezzo con la sua icona.
  function purchase(trip) {
    if (!trip) return null;
    const { goal } = trip;
    const piece = (id) => pic(id, `${SHOP.item(id)[0]}, ${thousands(SHOP.cost(id))}`);
    const parts = trip.whole ? trip.buy.slice(1) : trip.buy;
    return { tone: "", title: pic(goal.id, trip.whole ? `Compra ${goal.name}` : `Prossimo: ${goal.name}`), lines: [
      trip.whole ? `Hai già l'oro: costa ${thousands(goal.left)}.${parts.length ? " Con il resto:" : ""}`
        : `Ti mancano ${thousands(trip.left - trip.rest)} di oro${parts.length ? " dopo questa spesa:" : "."}`,
      ...parts.slice(0, 4).map(piece),
      trip.ward && parts.length < 4 ? `${trip.ward.name}, ${trip.ward.cost}` : "",
      trip.quick ? pic(trip.quick.id, `Oppure subito ${trip.quick.name}`) : trip.alt && !trip.whole ? pic(trip.alt.id, `Oppure ${trip.alt.name}`) : "",
    ].filter(Boolean) };
  }

  /*
   * g: partita da coach.js; tips: consigli in ordine di peso; trip: la spesa da
   * shop.js; jungler: { name, text, seen } da js/live.js.
   * Restituisce i blocchi dall'alto in basso: [{ tone, title, lines }].
   */
  function blocks({ g, tips = [], trip = null, jungler = null }) {
    if (!g || g.result) return [];
    const out = [];
    // L'acquisto ha il suo blocco. Il recall c'e' sempre, anche se non e' tra i primi due.
    const list = tips.filter((t) => !/^(buy|part)-/.test(t.id));
    const first = list[0];
    const second = list.slice(1).find((t) => /^back-/.test(t.id)) || list[1];
    const lines = (t, n) => t.options.filter((o) => !/^Spesa: /.test(o)).slice(0, n);
    if (first) out.push({ tone: "first", title: first.title, lines: lines(first, 3) });
    if (second) out.push({ tone: "", title: second.title, lines: lines(second, /^back-/.test(second.id) ? 3 : 1) });
    const buy = purchase(trip);
    if (buy) out.push(buy);
    // Se davanti, sul tabellone, non c'e' chi si affronta in corsia, lo si dice qui.
    const foe = g.me && g.them.players.find((p) => p.role === g.me.role);
    if (foe && foe.row !== g.me.row) out.push({ tone: "", title: `Oro contro ${foe.name}: ${gap(spent(g.me) - spent(foe))}`, lines: [] });
    // Se il jungler e' gia' in uno dei due consigli non serve ripeterlo.
    if (jungler && ![first, second].some((t) => /^jg-/.test(t?.id))) out.push({ tone: jungler.seen ? "alert" : "", title: `Jungler: ${jungler.name}`, lines: [jungler.text] });
    return out;
  }

  const api = { blocks, board };
  if (node) module.exports = api;
  else root.EloOverlay = api;
})(typeof window !== "undefined" ? window : this);
