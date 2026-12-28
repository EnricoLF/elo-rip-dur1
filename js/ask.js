/*
 * Risposte alle domande fatte a voce in partita. Prima si guarda se la risposta
 * c'e' gia' tra quello che l'app sa (oggetti, obiettivi, jungler, corsia); se no
 * la domanda va al coach con Claude, quando e' acceso (coach/coach.mjs). Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const SHOP = node ? require("./shop.js") : root.EloShop;
  const { traitsOf } = node ? require("./traits.js") : root.EloTraits;
  const W = node ? require("./wave.js") : root.EloWave;

  const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");
  const span = (s) => {
    const [m, r] = [Math.floor(Math.max(0, s) / 60), Math.round(Math.max(0, s) % 60)];
    return [m ? (m === 1 ? "un minuto" : `${m} minuti`) : "", r ? `${r} secondi` : ""].filter(Boolean).join(" e ") || "adesso";
  };
  const join = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l.at(-1)}` : l[0] || "");
  const some = (n, one, many) => (n === 1 ? `una ${one}` : `${n} ${many}`);
  // Quello che ha fatto, solo se c'e': "2 uccisioni e una morte", oppure niente.
  const record = ({ k, d }) => join([k && some(k, "uccisione", "uccisioni"), d && some(d, "morte", "morti")].filter(Boolean));
  const end = (t) => (/[.!?]$/.test(t) ? t : t + ".");

  /*
   * ctx: { g, tips, trip, lead, chance, gold, jungler, setup, champs, brief, surf }.
   * g da coach.read(); jungler { name, text } come nel riquadro; gold la differenza
   * in oggetti; setup da setup.plan(); brief da intel.brief(). Quello che manca e' null.
   */
  // La mossa di adesso, in due frasi: e' quello che si sente con un tocco.
  function call({ g, tips }) {
    const t = tips.find((x) => !/^plan-/.test(x.id)) || tips[0];
    if (!g || !t) return "Ancora niente da dire: aspetto che la partita cominci.";
    if (g.me?.dead && !/^(buy|part|short|down)/.test(t.id)) {
      const shop = tips.find((x) => /^(buy|part)-/.test(x.id));
      if (shop) return `${end(shop.title)} Poi: ${end(t.brief || t.title)}`;
    }
    return [end(t.title), t.options[0] && end(t.options[0])].filter(Boolean).join(" ");
  }

  function buy({ g, trip }) {
    if (!g.me || !trip?.goal) return "Hai già tutto, oppure non ho abbastanza partite di questo campione.";
    const { goal, first } = trip;
    if (first) return `Parti con ${first.name}${first.potions ? ` e ${SHOP.sips(first.potions)}` : ""}.${first.alt ? ` Va bene anche ${first.alt.name}.` : ""} ${first.why[0][0].toUpperCase()}${first.why[0].slice(1)}. Poi punta a ${goal.name}.`;
    if (trip.whole) return `Puoi finire ${goal.name}: ti costa ${num(goal.left)} e hai ${num(g.me.gold)}.${goal.why[0] ? ` Perché: ${goal.why[0]}.` : ""}`;
    const names = SHOP.names(trip.buy);
    return `Punta a ${goal.name}. ${names.length ? `Se torni adesso prendi ${join(names)}, poi mancano ${num(trip.left - trip.rest)}.` : `Mancano ${num(goal.left - g.me.gold)} di oro.`}`;
  }
  function objectives({ g }, text) {
    if (!g.next) return "In questa modalità non conosco i tempi degli obiettivi.";
    const one = (name, t) => (t <= g.time ? `${name} è vivo adesso` : `${name} tra ${span(t - g.time)}`);
    const dragon = one(g.soul ? "il Drago Maggiore" : "il drago", g.next.dragon);
    const baron = one("il Barone", g.next.baron);
    const which = /baron|nash/.test(text) ? [baron] : /drag/.test(text) ? [dragon] : g.time > 1100 ? [dragon, baron] : [dragon];
    const s = join(which);
    return end(s[0].toUpperCase() + s.slice(1)) + (g.us.dragons || g.them.dragons ? ` Draghi: voi ${g.us.dragons}, loro ${g.them.dragons}.` : "");
  }
  function standing({ g, lead, chance, gold }) {
    const bits = [`${lead.text}: da qui si vince circa nel ${Math.round(chance * 100)} per cento dei casi`];
    if (Math.abs(gold || 0) >= 300) bits.push(`in oggetti avete ${num(Math.abs(gold))} ${gold > 0 ? "in più" : "in meno"}`);
    return end(bits.join(", ")) + ` Uccisioni ${g.us.kills} a ${g.them.kills}.`;
  }
  function jungle({ jungler, guess }) {
    if (!jungler) return "Non hanno un jungler, o non lo riconosco.";
    if (jungler.text) return `${jungler.name}: ${end(jungler.text)}${guess ? ` ${guess}` : ""}`;
    return `${jungler.name} non si è ancora visto.`;
  }
  const best = (list) => [...list].sort((a, b) => (b.k - b.d + b.level) - (a.k - a.d + a.level))[0];
  function target({ g }) {
    const foes = g.them.players.filter((p) => p.id);
    if (!foes.length) return "";
    const hot = best(foes);
    // Il bersaglio e' chi fa danni e non sta davanti.
    const soft = best(foes.filter((p) => { const t = traitsOf(p.id, p.role); return t.dmg >= 2 && t.front <= 1; }));
    if (!soft || soft.id === hot.id) return `${hot.name}${record(hot) && `, con ${record(hot)},`} è il più forte dei loro: tieni i controlli per quando si avvicina.`;
    return `Il bersaglio è ${soft.name}. Occhio a ${hot.name}, che è il più avanti${record(hot) && `, con ${record(hot)}`}.`;
  }
  function versus({ g, champs }, text) {
    const named = [...champs.values()].filter((c) => { const n = plain(c.name); return n.length > 1 && ` ${text} `.includes(` ${n} `); });
    const p = g.them.players.find((x) => named.some((c) => c.id === x.id)) || (/corsia|avversari|matchup|contro di me|davanti/.test(text) ? g.them.players.find((x) => x.role === g.me?.role) : null);
    if (!p?.id) return "";
    const t = traitsOf(p.id, p.role);
    const say = [`${p.name} è a livello ${p.level}${record(p) && `, con ${record(p)}`}`];
    if (g.me && Math.abs(p.level - g.me.level) >= 2) say.push(p.level > g.me.level ? `è sopra di ${p.level - g.me.level} livelli, niente duelli` : `sei sopra di ${g.me.level - p.level} livelli`);
    const how = t.tags.includes("H") ? "Resta dietro ai minion: vive di una presa." : t.tags.includes("D") ? "Ti salta addosso: tieni lo scatto per quando entra." : t.tags.includes("S") ? "Ti elimina in fretta: non farti trovare sotto i due terzi di vita." : t.tags.includes("N") ? "Si cura: scambi corti e Ferita grave." : t.front >= 2 ? "È un muro: ignoralo finché puoi e colpisci chi sta dietro." : "Colpisci quando ha appena usato le abilità.";
    return `${end(say.join(", "))} ${how}`;
  }
  function skills({ setup }) {
    if (!setup?.max.length) return "Per questo campione non ho abbastanza partite.";
    return `Massimizza ${setup.max[0]}, poi ${setup.max[1]}, poi ${setup.max[2]}. La R appena puoi.`;
  }
  function home({ g, tips, trip }) {
    const back = tips.find((t) => /^back-/.test(t.id));
    if (back) return `${end(back.title)} ${back.options[0] ? end(back.options[0]) : ""}`.trim();
    if (!g.me || !trip) return "";
    return trip.whole || g.me.gold >= 1300 ? `Sì: hai ${num(g.me.gold)} di oro. Spingi l'ondata e torna.` : `Non ancora: hai ${num(g.me.gold)} di oro, resta se hai abbastanza vita.`;
  }
  function minions({ g }) {
    const p = g.me;
    const f = p && p.role !== "support" ? SHOP.farm({ id: p.id, role: p.role, cs: p.cs, minute: g.time / 60 }) : null;
    if (!f) return "";
    return Math.abs(f.gap) < 5 ? `Ne hai ${p.cs}, nella media.` : `Ne hai ${p.cs}: ${Math.abs(f.gap)} ${f.gap > 0 ? "più" : "meno"} del solito per questo campione.`;
  }

  // Dov'e' l'ondata, e cosa farne se un consiglio lo dice gia'.
  function waves({ g, tips, surf }) {
    const text = W.line(surf, g.me?.role);
    if (!text) return surf ? "Adesso l'ondata non si vede sulla minimappa." : "Per le ondate accendi Guarda la minimappa, dalla pagina.";
    const back = tips.find((t) => /^back-/.test(t.id));
    return `${end(text)} ${back?.options[0] && /ondata/.test(back.options[0]) ? end(back.options[0]) : ""}`;
  }

  // In ordine: la prima che corrisponde e sa rispondere vince.
  const INTENTS = [
    [/jungl|gungl|giungl|\bjg\b/, jungle],
    [/\bdrag|baron|nash|arald|larve|obiettiv/, objectives],
    [/abilit|massimizz|\bmaxo\b|\bmaxar/, skills],
    [/compr|oggett|\bbuild|\bitem|spend|stival|negozio|\bshop/, buy],
    [/(torn|vado|andare).*\b(base|indietro)|\brecall|\bback\b|torno\b/, home],
    [/ondat|\bwave|\bwev\b/, waves],
    [/minion|\bfarm|\bcs\b/, minions],
    [/focus|bersagli|chi (attacc|colp|uccid|devo)|piu forte|pericolos|\bfed\b/, target],
    [/contro|corsia|avversari|matchup|battere|gioco con|davanti/, versus],
    [/vincend|perdend|avanti|messi|punteggi|quanto oro|situazione|vinciamo|perdiamo/, standing],
    [/(cosa|che).*(facci|fare|devo|dovrei|conviene)|mossa|\bpiano\b|adesso\b|consigli/, call],
  ];
  // La risposta pronta, oppure "" se non c'e': allora si prova con Claude.
  function answer(ctx, question) {
    const text = plain(question);
    if (!text || !ctx.g) return "";
    for (const [when, f] of INTENTS) if (when.test(text)) { const a = f(ctx, text); if (a) return a.replace(/\s+/g, " ").trim(); }
    return versus(ctx, text);
  }
  /*
   * Domande per cui la risposta pronta basta sempre: un tempo o una posizione.
   * Le altre, se c'e' il coach con Claude, le lascia a lui.
   */
  const sharp = (question) => /\bdrag|baron|nash|arald|larve|(dove|dov e|visto).*(jungl|gungl|giungl)|minion|\bcs\b|ondat|\bwave/.test(plain(question)) && !/perche|come|conviene|dovrei|meglio/.test(plain(question));

  /*
   * La partita in poche righe per il coach con Claude: solo campioni e numeri che
   * si vedono sul tabellone, mai i nomi dei giocatori.
   */
  function state({ g, tips, trip, lead, chance, gold, jungler, setup, focus, surf }) {
    const row = (p) => ({ campione: p.name, ruolo: p.role, livello: p.level, kda: `${p.k}/${p.d}/${p.a}`, minion: p.cs, oggetti: p.items.map((i) => SHOP.item(i)?.[0]).filter(Boolean), ...(p.dead ? { a_terra_per: Math.round(p.back) } : {}) });
    const left = (t) => (t <= g.time ? "vivo" : `tra ${Math.round(t - g.time)} s`);
    return {
      minuto: `${Math.floor(g.time / 60)}:${String(Math.floor(g.time % 60)).padStart(2, "0")}`,
      io: g.me ? { campione: g.me.name, ruolo: g.me.role, oro: g.me.gold, ...(g.me.hp !== null ? { vita_percento: g.me.hp } : {}), ...(g.me.dead ? { a_terra: true } : {}) } : null,
      noi: g.us.players.filter((p) => p.id).map(row), loro: g.them.players.filter((p) => p.id).map(row),
      torri: `${g.us.towers}-${g.them.towers}`, draghi: `${g.us.dragons}-${g.them.dragons}`,
      ...(g.next ? { drago: left(g.next.dragon), barone: left(g.next.baron) } : {}),
      situazione: lead?.text || "", probabilita_vittoria: Math.round((chance || 0.5) * 100), vantaggio_oro_oggetti: gold || 0,
      jungler_nemico: jungler?.text ? `${jungler.name}: ${jungler.text}` : "non visto",
      ...(W.line(surf, "jungle") ? { ondate: W.line(surf, "jungle").slice(8) } : {}),
      ...(trip?.first ? { oggetto_di_partenza: trip.first.name } : {}),
      prossimo_oggetto: trip?.goal ? { nome: trip.goal.name, mancano: Math.max(0, trip.goal.left - (g.me?.gold || 0)) } : null,
      ordine_abilita: setup?.max.join(" > ") || "", consigli_attuali: tips.slice(0, 3).map((t) => t.title), ...(focus ? { abitudine_da_correggere: focus } : {}),
    };
  }

  const api = { answer, call, sharp, state, plain };
  if (node) module.exports = api;
  else root.EloAsk = api;
})(typeof window !== "undefined" ? window : this);
