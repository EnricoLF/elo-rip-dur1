/*
 * Quando tornare in base nei primi 14 minuti e, per chi e' in corsia, cosa fare
 * prima con l'ondata: spingere forte, spingere piano o tenerla ferma (freeze).
 * Niente DOM.
 *
 * Cosa fare con l'ondata viene dalle guide in FROM, lette negli estratti di un
 * motore di ricerca il 22 dicembre 2026. Oro, secondi dal drago e rischio per la
 * torre vengono da 115.657 partite (tools/stats/recall.py). Quanto vantaggio serve
 * per freezare o spingere piano e' una scelta nostra. Dove si trova l'ondata il
 * gioco non lo dice alle app: si legge dalla minimappa (js/wave.js) se chi gioca l'ha
 * accesa, altrimenti c'e' un'opzione con il "se".
 */
(function (root) {
  const node = typeof module !== "undefined";
  const SHOP = node ? require("./shop.js") : root.EloShop;
  const W = node ? require("./wave.js") : root.EloWave;

  const FROM = {
    recall: ["MetaBot, quando tornare", "https://metabot.gg/en/league/guides/when-to-recall-back-timing-economy"],
    wave: ["MetaBot, le ondate", "https://metabot.gg/en/league/guides/wave-management-freezing-slow-push"],
    surf: ["Dignitas, le ondate", "https://dignitas.gg/articles/blogs/League-of-Legends/14101/surfs-up-a-definitive-guide-to-wave-management-in-league-of-legends"],
    timers: ["Mobalytics, quando tornare", "https://mobalytics.gg/lol/guides/5-best-recall-timers"],
    cheater: ["Mobalytics, PHuffZone", "https://mobalytics.gg/blog/lol-top-lane-wave-management-guide-cheater-recall/"],
    mid: ["mid.gg, freeze e spinta", "https://mid.gg/guides/wave-management"],
  };

  // Sotto POOR chi torna perde piu' di quanto guadagna; da RICH in su no. Al jungler,
  // che lascia i campi, ne serve di piu'.
  const POOR = 500;
  const RICH = 900;
  const RICH_JUNGLE = 1300;
  // Il drago lo prende piu' spesso chi ha comprato tra 90 e 30 secondi prima che
  // nasca. Tra la decisione e l'acquisto ne passano una quindicina.
  const DRAKE = [40, 105];
  // La corsia perde una piastra o la torre entro 75 secondi: base, vantaggio, vantaggio
  // al quadrato, avversario a terra, minuto, minuto al quadrato. Dove si trova il loro
  // jungler e se si torna o si resta non cambiano quasi niente.
  const WALL = {
    top: [-2.474, -0.215, 0.007, -0.176, 0.132, 0.001],
    mid: [-3.483, -0.156, 0.005, -0.219, 0.480, -0.021],
    adc: [-2.614, -0.211, 0.008, 0.022, 0.204, -0.005],
  };
  function wall(role, lead, down, min) {
    const w = WALL[role] || WALL.adc;
    const l = Math.max(-4, Math.min(4, lead));
    const m = Math.max(3, Math.min(12, min));
    return 1 / (1 + Math.exp(-(w[0] + w[1] * l + w[2] * l * l + w[3] * (down ? 1 : 0) + w[4] * m + w[5] * m * m)));
  }

  const ZONE = { top: 0, mid: 1, adc: 2, support: 2 };
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");
  const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`);

  // Vantaggio sull'avversario diretto: livelli, oro negli oggetti e minion. Sopra 1 si
  // e' avanti, sotto -1 indietro.
  function edge(me, foe) {
    if (!foe) return 0;
    return (me.level - foe.level) + (SHOP.worth(me.items) - SHOP.worth(foe.items)) / 600 + (me.role === "support" ? 0 : (me.cs - foe.cs) / 25);
  }

  // La spesa in una riga, e l'oggetto intero che si puo' finire prima del drago.
  function basket(trip, drake) {
    const names = SHOP.names(trip.buy);
    const ward = trip.ward ? trip.ward.cost : 0;
    const mins = Math.max(1, Math.round(trip.minutes));
    return [
      names.length ? `Spesa: ${list(names)}${trip.ward ? ` e un ${trip.ward.name}` : ""}, ${num(trip.spent + ward)} di oro.${trip.whole ? "" : ` Per ${trip.goal.name} poi mancano ${num(trip.left - trip.rest + ward)}, circa ${mins} ${mins > 1 ? "minuti" : "minuto"}.`}` : "",
      trip.quick && drake ? `Oppure finisci subito ${trip.quick.name}: è un oggetto intero, pronto per il drago.` : "",
    ];
  }

  // La corsia dove un gank e' piu' facile: l'ondata e' dalla vostra parte e non se ne sta
  // andando: chi vuole i minion deve allontanarsi dalla sua torre. "" se non ce n'e'.
  const LANE = { top: ["top"], mid: ["mid"], bot: ["adc", "support"] };
  function ripe(g, surf) {
    if (!surf) return "";
    const good = W.KEYS.filter((k) => {
      const w = surf[k];
      return w && !w.coming && (w.at === "near" || w.at === "ours") && w.going !== 1 && g.them.players.some((p) => LANE[k].includes(p.role) && !p.dead);
    });
    // Prima quella ferma vicino alla torre: sotto la torre l'ondata sta gia' finendo.
    return good.sort((a, b) => (surf[a].at === "ours") - (surf[b].at === "ours"))[0] || "";
  }

  /*
   * Per chi gioca in giungla: niente ondate. Le regole vengono dalle stesse partite,
   * non da guide.
   */
  function camps({ g, trip, jungle, surf }) {
    const me = g.me;
    const low = me.hp !== null && me.hp !== undefined && me.hp <= 25;
    const j = jungle?.p || null;
    const down = !!j && j.dead && j.back >= 12;
    const wait = g.next ? g.next.dragon - g.time : Infinity;
    const up = wait <= 0;
    // Chi compra negli ultimi 30 secondi in giungla arriva comunque in tempo.
    const drake = wait > 20 && wait <= DRAKE[1];
    const useful = trip.spent >= POOR;
    const secs = Math.round(wait / 5) * 5;
    let title;
    let brief;
    let weight;
    let first;
    if (low) [title, brief, weight, first] = [`Torna in base: sei al ${me.hp}% di vita`, `Torna, sei al ${me.hp}% di vita: niente gank`, 72, "Niente gank adesso: con questa vita si muore entro un minuto circa 3 volte su 10, il doppio di chi sta bene."];
    // Il drago e' li' e il loro jungler no: prima quello.
    else if (up && down) return null;
    else if (drake && useful) [title, brief, weight, first] = [`Recall prima del drago: nasce tra ${secs} secondi`, `Recall prima del drago: nasce tra ${secs} s`, 67, "Chi compra nel minuto e mezzo prima prende il drago un po' più spesso di chi ci arriva senza essere tornato."];
    else if (down && useful) [title, brief, weight, first] = [`Buon momento per il recall: ${j.name} è a terra`, `Recall adesso: ${j.name} è a terra`, 66, `${j.name} torna tra ${Math.round(j.back)} secondi: è il momento in cui tornare costa meno. Prima, se è vicino, prendi un suo campo.`];
    else if (trip.whole || trip.spent >= RICH_JUNGLE) [title, brief, weight, first] = [trip.whole ? `Recall: puoi finire ${trip.goal.name}` : `Recall: hai l'oro per ${list(SHOP.names(trip.buy))}`, "Recall: finisci il campo e parti", 56, "Finisci il campo che stai facendo, poi parti."];
    else return null;
    const options = [
      first,
      up ? "Se invece il drago è vivo e siete in più, prima quello." : ripe(g, surf) ? `Se sei lì vicino, prima un gank in ${ripe(g, surf)}: l'ondata è dalla vostra parte.` : "Se invece una corsia vi chiede aiuto con il nemico sotto la vostra torre, prima quella.",
      ...basket(trip, drake),
    ].filter(Boolean);
    return { kind: low ? "hold" : "camp", title, options, brief, risk: "", weight, from: [] };
  }

  /*
   * Dov'e' l'ondata, se la si vede sulla minimappa (js/wave.js): cosi' il consiglio non ha
   * bisogno del "se". Restituisce { kind, wave, how, go } oppure null: vale quello di prima.
   */
  function shape(w, kind, low) {
    if (!w || w.coming) return null;
    const push = kind === "push" || kind === "slow";
    const soon = w.eta !== null && w.eta >= 3 && w.eta <= 20 ? ` tra circa ${w.eta} secondi` : "";
    if (w.at === "theirs") return { kind: "go", go: true, how: "parti adesso", wave: "L'ondata è sotto la loro torre: parti adesso, è il momento in cui perdi meno minion." };
    if (low) return null;
    if (push && w.going > 0) return { kind, how: "accompagna l'ondata", wave: `L'ondata va già verso la loro torre: accompagnala e parti appena la tocca${soon}.` };
    if (push && (w.going < 0 || w.at === "ours" || w.at === "near")) return { kind: "clear", how: "prima pulisci l'ondata", wave: `L'ondata ${w.going < 0 ? "viene verso di te" : `è ${w.at === "ours" ? "sotto la" : "vicino alla"} tua torre`}: se parti adesso perdi minion. Puliscila, portala fino alla loro torre e poi parti.` };
    if (kind === "freeze" && w.going > 0) return { kind, how: "non spingere", wave: "L'ondata va verso la loro torre: colpisci i minion solo per ucciderli, così torna verso di te." };
    if (kind === "freeze" && w.at === "near") return { kind, how: "tieni il freeze", wave: "L'ondata è già vicino alla tua torre: tienila lì, e torna in base quando riparte verso di loro." };
    return null;
  }

  /*
   * g: partita da coach.js; trip: la spesa da shop.js; jungle: da coach.hunt(); surf: le
   * ondate da js/sight.js, o null.
   * Restituisce null se non e' il momento, altrimenti
   * { kind, title, options, brief, from, risk, weight }. In giungla risk e' "" e from
   * e' vuoto.
   */
  function plan({ g, trip, jungle = null, surf = null }) {
    const me = g.me;
    if (!me || !trip || g.result || !g.rift || me.dead) return null;
    const min = g.time / 60;
    // Dopo il 14' le corsie si sciolgono e le regole cambiano.
    if (min < 2.5 || min >= 14) return null;
    if (me.role === "jungle") return camps({ g, trip, jungle, surf });
    if (!(me.role in ZONE)) return null;

    const foe = g.them.players.find((p) => p.role === me.role) || null;
    const lane = me.role === "adc" || me.role === "support" ? g.them.players.filter((p) => p.role === "adc" || p.role === "support") : foe ? [foe] : [];
    const away = lane.length && lane.every((p) => p.dead && p.back >= 12) ? Math.round(Math.min(...lane.map((p) => p.back))) : 0;
    const them = foe?.name || "l'avversario";
    const lead = edge(me, foe);
    const low = me.hp !== null && me.hp !== undefined && me.hp <= 35;

    // Il loro jungler: lontano, dalla nostra parte, o non si sa.
    const j = jungle?.p || null;
    const seen = jungle?.spot && jungle.ago <= 45 ? jungle.spot.zone : -1;
    const far = !!j && (j.dead && j.back >= 12 || (seen >= 0 && Math.abs(seen - ZONE[me.role]) === 2));
    const near = !!j && !j.dead && seen === ZONE[me.role];

    // Il drago. Chi gioca top di solito non ci va.
    const wait = g.next && me.role !== "top" ? g.next.dragon - g.time : Infinity;
    const drake = wait > DRAKE[0] && wait <= DRAKE[1];
    const rush = wait > 0 && wait <= DRAKE[0];

    /* ---------- perche' tornare ---------- */

    const names = SHOP.names(trip.buy);
    const big = trip.whole || trip.spent >= RICH;
    // Quanto manca al prossimo pezzo che conta: se basta un'ondata, conviene aspettarla.
    const steps = [trip.goal.left, ...trip.goal.missing.map((m) => m.cost).filter((c) => c >= RICH)].map((c) => c - me.gold).filter((c) => c > 0);
    const short = steps.length ? Math.min(...steps) : Infinity;
    const almost = !trip.whole && short <= trip.rate / 2 ? Math.ceil(short) : 0;
    const useful = trip.spent >= POOR;

    let title = "";
    let weight = 0;
    if (low) [title, weight] = [`Torna in base: sei al ${me.hp}% di vita`, 72];
    else if (away && (big || useful)) [title, weight] = [`Buon momento per il recall: ${lane.length > 1 ? "sono tutti e due" : `${them} è`} a terra`, 71];
    else if (drake && useful) [title, weight] = [`Recall prima del drago: nasce tra ${Math.round(wait / 5) * 5} secondi`, 67];
    else if (almost) [title, weight] = [`Ancora un'ondata e poi recall: ti mancano ${num(almost)} di oro`, 47];
    else if (trip.whole) [title, weight] = [`Recall: puoi finire ${trip.goal.name}`, 60];
    else if (big) [title, weight] = [`Recall: hai l'oro per ${list(names)}`, 56];
    else return null;

    /* ---------- cosa fare con l'ondata ---------- */

    const mate = me.role === "support" ? g.us.players.find((p) => p.role === "adc") : null;
    const with_ = mate && !mate.dead ? ` Torna insieme a ${mate.name}.` : "";
    let kind;
    let wave;
    let from;
    if (away) [kind, wave, from] = ["push", `Pusha forte: ${lane.length > 1 ? "tornano" : `${them} torna`} tra ${away} secondi. Porta l'ondata sotto la loro torre e parti appena i minion la toccano.`, ["surf", "recall"]];
    else if (low) [kind, wave, from] = ["hold", "Non forzare la spinta: resta sotto torre, pulisci quello che arriva e torna quando l'ondata riparte verso di loro.", ["recall"]];
    else if (near) [kind, wave, from] = ["freeze", `Prima freeza: ${j.name} è stato visto dalla tua parte. Tieni l'ondata poco fuori dalla tua torre, e pusha quando si mostra altrove.`, ["mid", "wave"]];
    else if (lead <= -1 && !far) [kind, wave, from] = ["freeze", `Sei indietro: freeza poco fuori dalla tua torre, dove ${them} deve esporsi. Torna quando l'ondata riparte verso di loro.`, ["wave", "recall"]];
    else if (lead >= 1 && !drake && !far) [kind, wave, from] = ["slow", "Sei avanti: spingi piano la prossima ondata, poi forte quella dopo. Ne arriva una doppia sotto la loro torre, e parti lì.", ["cheater", "wave"]];
    else [kind, wave, from] = ["push", `Pusha forte sotto la loro torre e parti appena i minion la toccano${far ? `: ${j.name} è ${j.dead ? "a terra" : "dall'altra parte"}` : ""}.`, ["recall", "surf"]];

    const known = almost ? null : shape(surf?.[W.of(me.role)], kind, low);
    if (known) ({ kind, wave } = known);
    if (known?.go) { title = title.replace(/^Recall:/, "Recall adesso:"); if (weight < 66) weight += 5; }

    // Le ondate col cannone: la prima all'1:30, poi una ogni tre fino al 14'.
    const since = g.classic ? (g.time - 90) % 90 : -1;
    const cannon = since >= 0 && since < 35 && kind !== "hold" && kind !== "go" && !away;

    /* ---------- cosa si rischia ---------- */

    const odds = wall(me.role, lead, !!away, min);
    const risk = odds < 0.15 ? "basso" : odds < 0.3 ? "medio" : "alto";
    const tenth = Math.max(1, Math.round(odds * 10));

    const options = [
      wave + with_,
      known ? "" : kind === "push" || kind === "slow" ? "Se invece l'ondata sta già venendo verso la tua torre, fermala prima: partendo adesso perdi minion e piastre."
        : "Se invece i tuoi minion stanno già arrivando alla loro torre, parti subito: è il momento in cui perdi meno.",
      `Rischio per la torre ${risk}: in corsie così, entro un minuto cade una piastra o la torre circa ${tenth === 1 ? "una volta" : `${tenth} volte`} su 10, anche restando.`,
      rush ? `Drago tra ${Math.max(5, Math.round(wait / 5) * 5)} secondi: se parti adesso arrivi a cosa iniziata.`
        : cannon ? "Sta arrivando l'ondata col cannone: prendila prima di partire." : "",
      ...basket(trip, drake),
    ].filter(Boolean);
    if (rush || cannon || drake) from = [...from, "timers"];
    // Tutto in una frase, per il riquadro sopra il gioco.
    const how = known?.how || { push: "pusha forte prima", slow: "prima due ondate insieme", freeze: "prima freeza", hold: "resta sotto torre" }[kind];
    const brief = low ? `Torna, sei al ${me.hp}% di vita: ${away || known ? how : "niente spinta"}`
      : almost && !drake && !away ? `Ancora un'ondata, ${num(almost)} di oro, poi recall: ${how}`
      : `Recall${drake ? " prima del drago" : ""}: ${how}, rischio torre ${risk}`;
    return { kind, title, options, brief, risk, weight, from: [...new Set(from)].map((k) => FROM[k]) };
  }

  const api = { plan, ripe, edge, wall, num, FROM };
  if (node) module.exports = api;
  else root.EloRecall = api;
})(typeof window !== "undefined" ? window : this);
