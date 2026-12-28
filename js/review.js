/*
 * Il riepilogo a fine partita e le ultime cinquanta partite viste. Tutto resta in
 * questo browser: si puo' scaricare o cancellare. I conti sono in js/diary.js, il
 * vantaggio in oro in js/gold.js, quello che si ripete in js/habits.js.
 */
{
  const { $, el, champIcon, champs } = window.EloApp;
  const D = window.EloDiary;
  const H = window.EloHabits;
  const G = window.EloGold;
  const CH = window.EloCharts;
  const SHOP = window.EloShop;
  const MOST = 50;
  const KEEP = "elo-diario";
  const NOW = "elo-diario-adesso";
  const load = (key, or) => { try { return JSON.parse(localStorage.getItem(key)) ?? or; } catch { return or; } };
  const store = (key, v) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* niente archivio */ } };

  let diary = null;
  let votes = {};
  let saved = null;   // l'indice della partita appena finita tra quelle salvate, o null
  let wrote = 0;
  let extra = {};     // { gold, story } della partita in corso
  let past = load(KEEP, []);
  if (!Array.isArray(past)) past = [];

  const day = () => new Date().toLocaleDateString("sv");
  const button = (textContent, onclick, className = "line") => el("button", { type: "button", className, textContent, onclick });

  // Una lettura della partita vera.
  function feed(g, tips, more = {}) {
    if (!g?.me?.id || g.result && diary?.result) return;
    extra = more;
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
    past.unshift(D.keep(diary, votes, day(), { gold: G.thin(extra.gold || []), story: extra.story || [] }));
    past = past.slice(0, MOST);
    saved = 0;
    store(KEEP, past);
    history();
  }

  // Il vantaggio in oro nel tempo, e sotto i momenti che l'hanno cambiato.
  const gap = (n) => (Math.abs(n) < 50 ? "pari" : `${n > 0 ? "+" : "-"}${D.num(Math.abs(n))}`);
  const goldChart = (points, story, height) => CH.line({ points, zero: true, height, marks: story.map((m) => ({ x: m.t, side: m.side, text: m.text })), x: D.mmss, y: gap, label: "Vantaggio in oro degli oggetti nel tempo" });
  function timeline(points = [], story = []) {
    const swing = G.swing(points);
    return el("div", { className: "timeline" },
      points.length > 1 ? el("div", {}, el("h3", { textContent: "Vantaggio in oro" }), goldChart(points, story), el("p", { className: "fine", textContent: `Conta gli oggetti sul tabellone: l'oro in tasca agli altri il gioco non lo dice.${swing ? ` Il tratto che ha spostato di più va dal ${D.mmss(swing.from)} al ${D.mmss(swing.to)}: ${gap(swing.move)}.` : ""}` })) : "",
      story.length ? el("div", {}, el("h3", { textContent: "I momenti della partita" }), el("ol", { className: "moments" }, ...story.map((m) => el("li", { className: m.side }, el("i", { textContent: D.mmss(m.t) }), el("span", { textContent: m.text }))))) : "");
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
      timeline(extra.gold, extra.story),
      tips.length ? el("div", {}, el("h3", { textContent: "I consigli che hai visto" }), el("p", { className: "fine", textContent: "Segna quelli utili e quelli sbagliati: serve a correggerli. Resta tutto in questo browser." }), el("ol", { className: "voted" }, ...tips.map(vote))) : "");
  }

  /* ---------- tutte le partite ---------- */

  let only = "";      // un campione solo, oppure ""
  let open = -1;      // la partita aperta nella tabella
  const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
  const dec = (n) => n.toLocaleString("it-IT", { maximumFractionDigits: 1 });
  const farmGap = (g) => (g.role !== "support" && g.cs10 !== null ? SHOP.farm({ id: g.champ, role: g.role, cs: g.cs10, minute: 10 })?.gap ?? null : null);
  function history() {
    const box = $("review");
    box.hidden = !past.length;
    if (!past.length) return;
    const all = past.map((g, i) => ({ ...g, i })).filter((g) => champs.has(g.champ));
    if (!all.some((g) => g.champ === only)) only = "";
    const list = all.filter((g) => !only || g.champ === only);
    const count = (v) => past.flatMap((g) => g.tips).filter((t) => t.vote === v).length;
    const tile = (big, small) => el("div", { className: "tile" }, el("strong", { textContent: big }), el("span", { textContent: small }));
    const wins = list.filter((g) => g.result === "W").length;
    const farm = list.map(farmGap).filter((v) => v !== null);
    const care = mean(list.map((g) => g.costly.length));
    const tiles = el("div", { className: "tiles" }, tile(`${wins} su ${list.length}`, "vinte"), tile(dec(mean(list.map((g) => g.deaths))), "morti a partita"),
      tile(dec(care), "morti che costano un obiettivo"), farm.length ? tile(`${mean(farm) > 0 ? "+" : ""}${Math.round(mean(farm))}`, "minion al 10' rispetto al solito") : "", tile(`${dec(mean(list.map((g) => g.rich)) / 60)} min`, "con troppo oro in tasca"));
    const seen = H.read(list);
    const what = seen.length ? el("div", {}, el("h3", { textContent: "Cosa si ripete" }), el("ul", { className: "habits" }, ...seen.map((x) => el("li", { className: x.bad ? "bad" : "good" }, el("b", { textContent: x.title }), el("span", { textContent: x.line })))),
      el("p", { className: "fine", textContent: "Dalle ultime dieci. In partita i consigli che riguardano queste cose salgono in lista." })) : "";
    // Nel tempo, dalla piu' vecchia: solo dove il numero c'e'.
    const trend = [...list].reverse().map((g, k) => [k + 1, farmGap(g), g]).filter(([, v]) => v !== null);
    const chart = trend.length >= 4 ? el("div", {}, el("h3", { textContent: "Minion al 10', rispetto al solito" }), CH.line({ points: trend.map(([k, v]) => [k, v]), zero: true, sides: ["Più del solito", "Meno del solito"], least: 15, height: 160, label: "Minion al decimo minuto rispetto al solito, partita per partita",
      x: (v) => { const g = trend.reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a))[2]; return `${champs.get(g.champ).name}, ${g.day.split("-").reverse().slice(0, 2).join("/")}`; }, y: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}` })) : "";
    const pick = el("select", { onchange: () => { only = pick.value; open = -1; history(); } }, el("option", { value: "", textContent: "Tutti i campioni" }), ...[...new Set(all.map((g) => g.champ))].map((id) => el("option", { value: id, textContent: champs.get(id).name })));
    pick.value = only;
    const row = (g) => {
      const gold = g.homes.length ? D.num(mean(g.homes.map((h) => h[1]))) : "";
      const more = g.gold?.length > 1 || g.story?.length;
      const b = more ? button(open === g.i ? "Chiudi" : "Rivedi", () => { open = open === g.i ? -1 : g.i; history(); }) : "";
      if (b) b.setAttribute("aria-expanded", open === g.i);
      const tr = el("tr", {}, el("td", { className: "pair2" }, champIcon(g.champ), g.foe && champs.has(g.foe) ? champIcon(g.foe) : ""), el("td", { textContent: g.result === "W" ? "Vinta" : "Persa" }), el("td", { textContent: `${g.min}'` }), el("td", { textContent: g.score ? g.score.join("/") : "" }),
        el("td", { textContent: g.cs10 ?? "" }), el("td", { textContent: gold }), el("td", { textContent: g.costly.length ? `${g.deaths}, ${g.costly.length === 1 ? "una cara" : `${g.costly.length} care`}` : g.deaths }), el("td", {}, b));
      return open === g.i ? [tr, el("tr", { className: "open" }, el("td", { colSpan: 8 }, timeline(g.gold, g.story)))] : [tr];
    };
    const [good, bad] = [count("si"), count("no")];
    box.replaceChildren(el("h3", { textContent: "Le tue partite, da vicino" }), new Set(all.map((g) => g.champ)).size > 1 ? el("label", { className: "only" }, "Mostra", pick) : "", tiles, el("div", { className: "sides" }, what, chart),
      el("div", { className: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ...["Campione", "Esito", "Durata", "KDA", "Minion al 10'", "Oro medio al recall", "Morti", ""].map((t) => el("th", { textContent: t })))), el("tbody", {}, ...list.flatMap(row)))),
      el("p", { className: "fine", textContent: `Le morti "care" sono quelle dopo cui loro hanno preso un obiettivo.${good + bad ? ` Consigli segnati: ${good} utili, ${bad} sbagliati.` : ""} Si tengono le ultime ${MOST}, in questo browser e senza nomi di giocatori.` }),
      el("div", { className: "marks3" }, button("Scarica", () => {
        const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(past, null, 1)], { type: "application/json" })), download: "elo-rip-dur1-partite.json" });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }), button("Cancella tutto", () => { past = []; saved = null; store(KEEP, null); history(); })));
  }

  history();
  window.EloReview = { feed, panel, goldChart, past: () => past, habits: () => H.read(past) };
}
