/*
 * Il riepilogo a fine partita e le ultime dieci partite viste. Tutto resta in
 * questo browser: si puo' scaricare o cancellare. I conti sono in js/diary.js.
 */
{
  const { $, el, champIcon, champs } = window.EloApp;
  const D = window.EloDiary;
  const KEEP = "elo-diario";
  const NOW = "elo-diario-adesso";
  const load = (key, or) => { try { return JSON.parse(localStorage.getItem(key)) ?? or; } catch { return or; } };
  const store = (key, v) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* niente archivio */ } };

  let diary = null;
  let votes = {};
  let saved = null;   // l'indice della partita appena finita tra quelle salvate, o null
  let wrote = 0;
  let past = load(KEEP, []);
  if (!Array.isArray(past)) past = [];

  const day = () => new Date().toLocaleDateString("sv");
  const button = (textContent, onclick, className = "line") => el("button", { type: "button", className, textContent, onclick });

  // Una lettura della partita vera.
  function feed(g, tips) {
    if (!g?.me?.id || g.result && diary?.result) return;
    if (!diary) {
      // Pagina ricaricata a meta' partita: si riprende da dove si era.
      const half = load(NOW, null);
      const gone = half ? (Date.now() - half.at) / 1000 : 0;
      if (half?.diary?.v === 1 && half.diary.champ === g.me.id && Math.abs(g.time - half.diary.time - gone) < 45) diary = half.diary;
    }
    const before = diary;
    diary = D.feed(diary, g, tips);
    if (diary && diary !== before) { votes = {}; saved = null; }
    if (g.result && diary) return finish();
    if (diary && Date.now() - wrote > 10000) { wrote = Date.now(); store(NOW, { at: wrote, diary }); }
  }
  function finish() {
    store(NOW, null);
    // Sotto i cinque minuti e' quasi sempre una partita annullata.
    if (diary.time < 300) return;
    past.unshift(D.keep(diary, votes, day()));
    past = past.slice(0, 10);
    saved = 0;
    store(KEEP, past);
    history();
  }

  // Il pannello di fine partita, oppure null se non c'e' niente da dire.
  function panel() {
    if (!diary?.result || diary.time < 300) return null;
    const { lines, focus, tips } = D.report(diary, champs.get(diary.champ).name);
    const vote = (t, i) => {
      const pair = [["si", "Utile"], ["no", "Sbagliato"]].map(([v, text]) => {
        const b = button(text, () => {
          votes[i] = votes[i] === v ? "" : v;
          for (const [n, x] of pair.entries()) x.setAttribute("aria-pressed", votes[i] === ["si", "no"][n]);
          if (saved !== null && past[saved]) { past[saved].tips[i].vote = votes[i]; store(KEEP, past); }
        });
        b.setAttribute("aria-pressed", votes[i] === v);
        b.setAttribute("aria-label", `${text}: ${t.text}`);
        return b;
      });
      return el("li", {}, el("i", { textContent: D.mmss(t.t) }), el("span", { textContent: t.text }), el("div", { className: "votes" }, ...pair));
    };
    return el("div", { className: "review" }, el("h3", { textContent: "Com'è andata a te" }),
      focus ? el("p", { className: "focus", textContent: focus }) : "",
      el("dl", {}, ...lines.flatMap(([a, b]) => [el("dt", { textContent: a }), el("dd", { textContent: b })])),
      tips.length ? el("div", {}, el("h3", { textContent: "I consigli che hai visto" }), el("p", { className: "fine", textContent: "Segna quelli utili e quelli sbagliati: serve a correggerli. Resta tutto in questo browser." }), el("ol", { className: "voted" }, ...tips.map(vote))) : "");
  }

  function history() {
    const box = $("review");
    box.hidden = !past.length;
    if (!past.length) return;
    const count = (v) => past.flatMap((g) => g.tips).filter((t) => t.vote === v).length;
    const row = (g) => {
      const gold = g.homes.length ? D.num(g.homes.reduce((n, h) => n + h[1], 0) / g.homes.length) : "";
      return el("tr", {}, el("td", {}, champIcon(g.champ)), el("td", { textContent: g.result === "W" ? "Vinta" : "Persa" }), el("td", { textContent: `${g.min}'` }),
        el("td", { textContent: g.cs10 ?? "" }), el("td", { textContent: gold }), el("td", { textContent: g.costly.length ? `${g.deaths}, ${g.costly.length === 1 ? "una cara" : `${g.costly.length} care`}` : g.deaths }));
    };
    const [good, bad] = [count("si"), count("no")];
    box.replaceChildren(el("h3", { textContent: "Le tue ultime partite, da vicino" }),
      el("div", { className: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ...["Campione", "Esito", "Durata", "Minion al 10'", "Oro medio al recall", "Morti"].map((t) => el("th", { textContent: t })))), el("tbody", {}, ...past.filter((g) => champs.has(g.champ)).map(row)))),
      el("p", { className: "fine", textContent: `Le morti "care" sono quelle dopo cui loro hanno preso un obiettivo.${good + bad ? ` Consigli segnati: ${good} utili, ${bad} sbagliati.` : ""} Tutto resta in questo browser, senza nomi di giocatori.` }),
      el("div", { className: "marks3" }, button("Scarica", () => {
        const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(past, null, 1)], { type: "application/json" })), download: "elo-rip-dur1-partite.json" });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }), button("Cancella tutto", () => { past = []; saved = null; store(KEEP, null); history(); })));
  }

  history();
  window.EloReview = { feed, panel };
}
