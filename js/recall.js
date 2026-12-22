/*
 * Quando tornare in base durante la fase di corsia, e cosa fare prima con
 * l'ondata: spingere forte, spingere piano o tenerla ferma (freeze). Niente DOM.
 *
 * Le regole vengono dalle guide in FROM, lette negli estratti di un motore di
 * ricerca il 22 dicembre 2026. Le soglie (vita, vantaggio, secondi) sono scelte
 * nostre, non misurate. Dove si trova l'ondata e quanta vita ha la torre il gioco
 * non lo dice alle app: per questo c'e' sempre un'opzione con il "se".
 */
(function (root) {
  const node = typeof module !== "undefined";
  const SHOP = node ? require("./shop.js") : root.EloShop;

  const FROM = {
    recall: ["MetaBot, quando tornare", "https://metabot.gg/en/league/guides/when-to-recall-back-timing-economy"],
    wave: ["MetaBot, le ondate", "https://metabot.gg/en/league/guides/wave-management-freezing-slow-push"],
    surf: ["Dignitas, le ondate", "https://dignitas.gg/articles/blogs/League-of-Legends/14101/surfs-up-a-definitive-guide-to-wave-management-in-league-of-legends"],
    timers: ["Mobalytics, quando tornare", "https://mobalytics.gg/lol/guides/5-best-recall-timers"],
    cheater: ["Mobalytics, PHuffZone", "https://mobalytics.gg/blog/lol-top-lane-wave-management-guide-cheater-recall/"],
    mid: ["mid.gg, freeze e spinta", "https://mid.gg/guides/wave-management"],
  };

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

  /*
   * g: partita da coach.js; trip: la spesa da shop.js; jungle: da coach.hunt().
   * Restituisce null se non e' il momento, altrimenti
   * { kind, title, options, brief, from, risk, weight }.
   */
  function plan({ g, trip, jungle = null }) {
    const me = g.me;
    if (!me || !trip || g.result || !g.rift || me.dead || !(me.role in ZONE)) return null;
    const min = g.time / 60;
    // Dopo il 14' le corsie si sciolgono e le regole cambiano.
    if (min < 2.5 || min >= 14) return null;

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

    // Il drago: tornare almeno un minuto prima. Chi gioca top di solito non ci va.
    const wait = g.next && me.role !== "top" ? g.next.dragon - g.time : Infinity;
    const drake = wait > 60 && wait <= 120;
    const rush = wait > 0 && wait <= 60;

    /* ---------- perche' tornare ---------- */

    const names = trip.buy.map((i) => SHOP.item(i)[0]);
    const big = trip.whole || trip.spent >= 800;
    // Quanto manca al prossimo pezzo che conta: se basta un'ondata, conviene aspettarla.
    const steps = [trip.goal.left, ...trip.goal.missing.map((m) => m.cost).filter((c) => c >= 800)].map((c) => c - me.gold).filter((c) => c > 0);
    const short = steps.length ? Math.min(...steps) : Infinity;
    const almost = !trip.whole && short <= trip.rate / 2 ? Math.ceil(short) : 0;
    const useful = trip.spent >= 300;

    let title = "";
    let weight = 0;
    if (low) [title, weight] = [`Torna in base: sei al ${me.hp}% di vita`, 72];
    else if (away && (big || useful && (almost || trip.spent >= 400))) [title, weight] = [`Buon momento per il recall: ${lane.length > 1 ? "sono tutti e due" : `${them} è`} a terra`, 71];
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

    // Le ondate col cannone: la prima all'1:30, poi una ogni tre fino al 14'.
    const since = g.classic ? (g.time - 90) % 90 : -1;
    const cannon = since >= 0 && since < 35 && kind !== "hold" && !away;

    /* ---------- cosa si rischia ---------- */

    const herald = g.them.herald >= 0 && g.time - g.them.herald < 240;
    const risk = away ? ["basso", `${lane.length > 1 ? "sono a terra" : `${them} è a terra`}`]
      : herald ? ["alto", "hanno preso da poco l'Araldo"]
      : near ? ["alto", `${them} e ${j.name} sono dalla stessa parte`]
      : lead <= -1 && !far ? ["alto", `${them} è avanti e ${!j ? "può spingere da solo" : seen >= 0 ? `${j.name} può arrivare da ${jungle.place}` : `${j.name} non si sa dov'è`}`]
      : far ? ["basso", `${j.name} è ${j.dead ? "a terra" : "dall'altra parte"}`]
      : ["medio", "sale se lasci l'ondata a metà corsia"];

    const options = [
      wave + with_,
      kind === "push" || kind === "slow" ? "Se invece l'ondata sta già venendo verso la tua torre, fermala prima: partendo adesso perdi minion e piastre."
        : "Se invece i tuoi minion stanno già arrivando alla loro torre, parti subito: è il momento in cui perdi meno.",
      `Rischio per la torre, a stima: ${risk[0]}, ${risk[1]}.`,
      rush ? `Drago tra ${Math.max(5, Math.round(wait / 5) * 5)} secondi: per tornare prima è tardi, compra dopo.`
        : cannon ? "Sta arrivando l'ondata col cannone: prendila prima di partire." : "",
      names.length ? `Spesa: ${list(names)}${trip.ward ? ` e un ${trip.ward.name}` : ""}, ${num(trip.spent + (trip.ward ? trip.ward.cost : 0))} di oro.${trip.whole ? "" : ` Per ${trip.goal.name} poi mancano ${num(trip.left - trip.rest + (trip.ward ? trip.ward.cost : 0))}, circa ${Math.max(1, Math.round(trip.minutes))} ${Math.round(trip.minutes) > 1 ? "minuti" : "minuto"}.`}` : "",
      trip.quick && drake ? `Oppure finisci subito ${trip.quick.name}: è un oggetto intero, pronto per il drago.` : "",
    ].filter(Boolean);
    if (rush || cannon || drake) from = [...from, "timers"];
    // Tutto in una frase, per il riquadro sopra il gioco.
    const how = { push: "pusha forte prima", slow: "prima due ondate insieme", freeze: "prima freeza", hold: "resta sotto torre" }[kind];
    const brief = low ? `Torna, sei al ${me.hp}% di vita: ${away ? how : "niente spinta"}`
      : rush && !away ? `Drago tra ${Math.max(5, Math.round(wait / 5) * 5)} s: recall dopo`
      : almost && !drake && !away ? `Ancora un'ondata, ${num(almost)} di oro, poi recall: ${how}`
      : `Recall${drake ? " prima del drago" : ""}: ${how}, rischio torre ${risk[0]}`;
    return { kind, title, options, brief, risk: risk[0], weight, from: [...new Set(from)].map((k) => FROM[k]) };
  }

  const api = { plan, edge, num, FROM };
  if (node) module.exports = api;
  else root.EloRecall = api;
})(typeof window !== "undefined" ? window : this);
