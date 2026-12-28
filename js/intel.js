/*
 * Due parole prima di giocare: com'e' la tua corsia, cosa sanno fare quelli che hai
 * davanti, quando sei piu' forte tu. Dai numeri delle partite vere e dai tratti dei
 * campioni. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const O = node ? require("./odds.js") : root.EloOdds;
  const S = node ? require("./stats.js") : root.EloStats;
  const B = node ? require("./builds.js") : root.EloBuilds;
  const { traitsOf } = node ? require("./traits.js") : root.EloTraits;

  // Cosa ti puo' succedere davanti a chi ha un certo tratto.
  const WATCH = [
    ["H", (n) => `${n} vive di una presa: resta dietro ai minion e non camminare in linea retta.`],
    ["D", (n) => `${n} ti salta addosso: tieni lo scatto o il controllo per quando entra.`],
    ["S", (n) => `${n} ti elimina in un attimo: sotto i due terzi di vita, resta lontano.`],
    ["N", (n) => `${n} si cura: scambi corti, e Ferita grave appena potete.`],
    ["G", (n) => `${n} aiuta le altre corsie da lontano: quando sparisce, dillo subito.`],
    ["K", (n) => `${n} ti solleva: tieni qualche passo di distanza quando ha tutto pronto.`],
    ["W", (n) => `${n} pulisce in fretta le ondate: guarda la mappa, può muoversi prima di te.`],
  ];
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");

  /*
   * me: { id, role }; us, them: [{ id, role }]; champs: come in tutta l'app.
   * Restituisce { foe, wr, gold, lines } oppure null se non c'e' ancora nessuno
   * davanti. wr: quanto vince chi gioca il tuo campione in questa corsia.
   */
  function brief({ me, us, them, champs }) {
    const foe = them.find((x) => x.role === me?.role);
    if (!foe || !me.id) return null;
    const [mine, his] = [champs.get(me.id)?.name || me.id, champs.get(foe.id)?.name || foe.id];
    const lines = [];
    const duel = O.read(S, us, them, champs).lanes.find((l) => l.role === me.role)?.duel || null;
    if (duel) {
      const g = Math.round(duel.gold / 10) * 10;
      const money = Math.abs(g) < 60 ? "l'oro al 15' è pari" : `al 15' di solito hai ${num(Math.abs(g))} di oro ${g > 0 ? "in più" : "in meno"}`;
      lines.push(`${duel.wr >= 0.515 ? "Corsia buona" : duel.wr <= 0.485 ? "Corsia difficile" : "Corsia alla pari"}: ${money}.`);
    } else lines.push(`${mine} contro ${his} si vede troppo poco per dare un numero.`);
    const [a, b] = [traitsOf(me.id, me.role), traitsOf(foe.id, foe.role)];
    if (a.early > b.early) lines.push("All'inizio sei più forte: cerca scambi nei primi livelli.");
    else if (a.early < b.early) lines.push(`All'inizio è più forte ${his}: prima i minion, poi gli scambi.`);
    else if (a.late > b.late) lines.push("Più passa il tempo, più pesi tu: nessuna fretta.");
    const watch = WATCH.find(([t]) => b.tags.includes(t));
    if (watch) lines.push(watch[1](his));
    const jungle = them.find((x) => x.role === "jungle");
    const hit = jungle && B.jungle.hits[jungle.id];
    if (hit && me.role !== "jungle") {
      const d = hit[0] - B.jungle.average[0];
      if (d >= 0.03) lines.push(`${champs.get(jungle.id)?.name} arriva presto nelle corsie: ward sul fiume prima della terza ondata.`);
      else if (d <= -0.05) lines.push(`${champs.get(jungle.id)?.name} di solito pensa ai campi: i primi minuti sono più tranquilli.`);
    }
    return { foe, wr: duel?.wr ?? null, gold: duel?.gold ?? null, lines };
  }

  /*
   * Il piano da leggere nel caricamento e nel primo minuto: { title, lines, skills },
   * oppure null. skills e' la riga che serve anche dopo. style da comp.analyze(); setup da setup.plan(); focus: la cosa su cui
   * lavorare, da js/habits.js.
   */
  const skills = (s) => (s?.max.length ? `Abilità: ${s.max.join(" > ")}` : "");
  function opening({ brief: b = null, style = null, setup = null, focus = "" }) {
    const lines = [...(b ? b.lines.slice(0, 2) : []), style ? style.line : "", skills(setup) && skills(setup) + (setup.open?.length ? `, primi livelli ${setup.open.join(" ")}` : ""), focus ? `Oggi: ${focus[0].toLowerCase()}${focus.slice(1)}` : ""].filter(Boolean);
    return lines.length ? { title: style ? `Piano: ${style.title[0].toLowerCase()}${style.title.slice(1)}` : "Il piano", lines, skills: skills(setup) } : null;
  }

  const api = { brief, opening };
  if (node) module.exports = api;
  else root.EloIntel = api;
})(typeof window !== "undefined" ? window : this);
