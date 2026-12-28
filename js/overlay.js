/*
 * Cosa scrivere nei riquadri sopra il gioco: tutto quello che la pagina consiglia,
 * con la cosa piu' importante per prima. Se non ci sta tutto la finestra toglie le
 * ultime righe (companion/Overlay.cs). Niente DOM.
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
  const face = (id) => (faces.has(id) ? faces.get(id) : null);

  /*
   * L'oro di ognuno, stimato dal prezzo degli oggetti che si vedono sul tabellone:
   * quello ancora in tasca il gioco lo dice solo per chi gioca.
   */
  const spent = (p) => p.items.reduce((n, id) => n + (SHOP.cost(id) || PRICE[id] || 0), 0);
  const total = (s) => s.players.reduce((n, p) => n + spent(p), 0);
  const gap = (n) => (n ? signed(n) : "pari");

  /*
   * I numeri del tabellone, riga per riga, nell'ordine in cui li da' il gioco. La
   * differenza e' sempre con l'avversario dello stesso ruolo: se in quella riga
   * davanti c'e' un altro, `foe` dice chi e' quello giusto.
   */
  function board(g) {
    if (!g || g.result || !g.us.players.length || !g.them.players.length) return null;
    const side = (p) => (p ? { id: p.id, text: thousands(spent(p)) } : null);
    const rows = [0, 1, 2, 3, 4].map((row) => {
      const [a, b] = [g.us, g.them].map((s) => s.players.find((p) => p.row === row));
      const foe = a && a.role && g.them.players.find((p) => p.role === a.role);
      return { us: side(a), them: side(b), lead: foe ? gap(spent(a) - spent(foe)) : "", foe: foe && foe !== b ? foe.id : null };
    });
    return { us: thousands(total(g.us)), them: thousands(total(g.them)), lead: gap(total(g.us) - total(g.them)), rows };
  }

  /*
   * Dove scriverli. Misure prese da un tabellone vero a 1920x1080: x parte dal
   * centro dello schermo, y dall'alto, righe ogni 76 punti; tutto cresce con
   * l'altezza dello schermo. fit: { x, y, k }, lo spostamento e la grandezza scelti
   * in js/align.js. ink: 0 oro, 1 verde, 2 rosso, 3 grigio.
   */
  const TOP = 237;
  function tags(b, fit) {
    if (!b) return [];
    const { x: dx = 0, y: dy = 0, k = 1 } = fit || {};
    const out = [];
    const put = (x, y, w, h, size, ink, text, id = "") => out.push({
      x: Math.round(x * k + dx), y: Math.round(TOP + (y - TOP) * k + dy), w: Math.round(w * k), h: Math.round(h * k), size: Math.round(size * k), ink, icon: face(id), text });
    const sign = (t) => (t[0] === "+" ? 1 : t[0] === "-" ? 2 : 3);
    put(-562, 248, 116, 24, 18, 0, `${b.us} oro`);
    put(446, 248, 116, 24, 18, 0, `${b.them} oro`);
    put(-562, 273, 116, 22, 17, sign(b.lead), b.lead);
    b.rows.forEach((r, i) => {
      const y = 312 + i * 76;
      if (r.us) put(-136, y, 74, 20, 15, 0, r.us.text, r.us.id);
      if (r.lead) put(r.foe === null ? -58 : -61, y, r.foe === null ? 64 : 70, 20, r.foe === null ? 16 : 14, sign(r.lead), r.lead, r.foe);
      if (r.them) put(455, y, 74, 20, 15, 0, r.them.text, r.them.id);
    });
    return out;
  }

  const upper = (t) => t[0].toUpperCase() + t.slice(1);
  const pics = (ids) => ids.map((id) => shelf.get(id)).filter((n) => n !== undefined);

  /*
   * Cosa comprare tornando adesso: l'oggetto a cui si punta, i pezzi, perche', e cosa
   * viene dopo. note: perche' l'obiettivo e' cambiato, se e' appena successo.
   */
  function purchase(trip, note = "") {
    if (!trip) return null;
    const { goal, whole } = trip;
    const f = trip.first;
    if (f) return { pane: "spesa", tone: "", title: { icons: pics([f.id]), text: `Parti con ${f.name}` }, lines: [
      f.potions ? `E ${SHOP.sips(f.potions)}` : "", ...f.why.map((t) => upper(t) + "."), f.alt ? { icons: pics([f.alt.id]), text: `Oppure ${f.alt.name}` } : "",
      { icons: pics([goal.id]), text: `Poi ${goal.name}` },
    ].filter(Boolean) };
    const names = [...SHOP.names(whole ? trip.buy.slice(1) : trip.buy), ...(trip.ward ? [trip.ward.name] : [])];
    const parts = whole ? trip.buy.slice(1) : trip.buy;
    return { pane: "spesa", tone: "", title: { icons: pics([goal.id]), text: whole ? `Compra ${goal.name}` : `${goal.name}: mancano ${thousands(trip.left - trip.rest)}` }, lines: [
      names.length ? { icons: pics(parts).slice(0, 4), text: `${whole ? "Poi" : "Ora"}: ${names.join(", ")}` } : "",
      trip.quick ? { icons: pics([trip.quick.id]), text: `Oppure subito ${trip.quick.name}` } : "",
      note ? `${note}.` : "",
      ...SHOP.motives(goal, note).slice(0, 3).map((t) => upper(t) + "."),
      trip.alt ? { icons: pics([trip.alt.id]), text: `In alternativa ${SHOP.option(trip.alt)}` } : "",
      trip.side ? { icons: pics([trip.side.id]), text: SHOP.option(trip.side) } : "",
      trip.then ? { icons: pics([trip.then.id]), text: `Dopo: ${trip.then.name}` } : "",
    ].filter(Boolean).slice(0, 9) };
  }

  /*
   * g: partita da coach.js; tips: consigli in ordine di peso; trip: la spesa da
   * shop.js; note: perche' l'obiettivo e' cambiato; jungler: { name, text, seen, guess }
   * da js/live.js, text vuoto se non si sa; line: il vantaggio in oro nel tempo, da
   * js/gold.js; chance: le vittorie da qui, da 0 a 1; foes: [{ name, text }], cosa
   * sapere di chi avete davanti (da js/counter.js e da js/people.js); mates: [{ id, best }], cosa comprano gli altri; plan:
   * { title, lines } da js/intel.js; answer: il blocco del coach, da js/voice.js; wave:
   * dov'e' l'ondata, in una riga da js/wave.js.
   * I primi due consigli hanno tutti i dettagli, gli altri una frase sola.
   * Restituisce i blocchi dall'alto in basso: [{ pane, tone, title, lines }].
   */
  const EARLY = 100;      // dopo questi secondi del piano restano solo le abilita'
  const FULL = 2;         // quanti consigli si scrivono per intero
  function blocks({ g = null, tips = [], trip = null, note = "", jungler = null, line = [], chance = null, foes = [], mates = [], plan = null, answer = null, wave = "" }) {
    const out = [];
    if (g?.result) return out;
    if (plan && (!g || g.time < EARLY)) out.push({ pane: "piano", tone: "", title: plan.title, lines: plan.lines });
    else if (plan?.skills) out.push({ pane: "piano", tone: "", title: plan.skills, lines: [] });
    if (g) {
      // L'acquisto ha il suo blocco. Il recall sta sempre tra i primi due.
      const list = tips.filter((t) => !/^(buy|part)-/.test(t.id));
      const back = list.findIndex((t) => /^back-/.test(t.id));
      if (back > 1) list.splice(1, 0, ...list.splice(back, 1));
      out.push(...list.map((t, i) => ({ pane: "consigli", tone: i ? "" : "first", title: i < FULL ? t.title : t.brief || t.title, lines: i < FULL ? t.options.map((o) => `• ${o}`) : [] })));
      // Dov'e' l'ondata: subito dopo i due consigli piu' importanti.
      if (wave) out.splice(out.length - Math.max(0, list.length - FULL), 0, { pane: "consigli", tone: "", title: wave, lines: [] });
      const buy = purchase(trip, note);
      if (buy) out.push(buy);
      // Se il jungler e' gia' in un consiglio non serve ripeterlo.
      if (jungler?.text && !list.some((t) => /^jg-/.test(t.id))) out.push({ pane: "jungler", tone: jungler.seen ? "alert" : "", title: `${jungler.name}: ${jungler.text}`, lines: jungler.guess ? [jungler.guess] : [] });
      const n = line.at(-1) || 0;
      if (g.time >= 180 && line.length > 2) out.push({ pane: "oro", tone: "", title: Math.abs(n) < 100 ? "Oro in oggetti: pari" : `${n > 0 ? "Avanti" : "Indietro"} di ${thousands(n)} in oggetti`, lines: [{ graph: line }, chance === null ? "" : `${Math.round(chance * 100)}% di vittorie da una situazione così`].filter(Boolean) });
      const buys = mates.filter((m) => m.best);
      if (buys.length) out.push({ pane: "squadra", tone: "", title: "Cosa comprano gli altri", lines: buys.map(({ id, best }) => ({ icons: [...(face(id) === null ? [] : [1000 + face(id)]), ...pics([best.id])], text: best.name })) });
    }
    if (foes.length) out.push({ pane: "nemici", tone: "", title: "Chi avete davanti", lines: foes.map((f) => `${f.name}: ${f.text}`) });
    if (answer) out.push(answer);
    return out;
  }

  const api = { blocks, board, tags, total, spent, face };
  if (node) module.exports = api;
  else root.EloOverlay = api;
})(typeof window !== "undefined" ? window : this);
