/*
 * Cosa dire a voce a tutta la squadra, su Discord. Solo quello che riguarda tutti:
 * niente spesa, recall o minion di una persona. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";

  const TEAM = /^(down|short|soul|elder|dragon|baron|nash|inhib|threat|star|wounds|jg-dead|jg-early|jg-\d)/;
  const URGENT = 90;      // da qui in su si parla anche sopra il resto
  const PAUSE = 20000;    // tra una frase e l'altra
  const AGAIN = 180000;   // la stessa cosa, non prima di cosi'
  const SOON = 60000;     // ... se e' urgente

  // Come si leggono i numeri: "9/2/2" e "2:41" una voce li dice male.
  const plural = (n, one, many) => `${n === 1 ? (one === "minuto" ? "un" : "una") : n} ${n === 1 ? one : many}`;
  function speakable(text) {
    return text.replace(/\b(\d+)\/(\d+)\/\d+\b/g, (_, k, d) => `a ${plural(+k, "uccisione", "uccisioni")} e ${+d ? plural(+d, "morte", "morti") : "nessuna morte"}`)
      .replace(/\b(\d+):(\d\d)\b/g, (_, m, s) => [+m ? plural(+m, "minuto", "minuti") : "", +s ? `${+s} secondi` : ""].filter(Boolean).join(" e "));
  }

  /*
   * tips: da coach.advise(), i primi in cima; said: Map tenuta da chi chiama;
   * now: millisecondi. Restituisce { id, text, urgent } oppure null se si tace.
   */
  function pick(tips, said, now) {
    for (const t of tips) {
      if (t.weight < 50 || !TEAM.test(t.id)) continue;
      const urgent = t.weight >= URGENT;
      if (!urgent && now - (said.get("*") ?? -Infinity) < PAUSE) continue;
      // "Sono in due a terra" e "in tre" sono notizie diverse: contano da sole.
      if (now - (said.get(t.id) ?? -Infinity) < (urgent ? SOON : AGAIN)) continue;
      said.set(t.id, now);
      said.set("*", now);
      return { id: t.id, urgent, text: speakable([`${t.title}.`, t.options[0]].filter(Boolean).join(" ")) };
    }
    return null;
  }

  const api = { pick, speakable };
  if (node) module.exports = api;
  else root.EloTeam = api;
})(typeof window !== "undefined" ? window : this);
