/*
 * Chi c'e' in partita: grado, ultime partite, campioni preferiti. Lo chiede al
 * client che e' aperto su questo PC, una persona alla volta, e mostra il campione
 * al posto del nome. Qui sta anche la ricerca di un giocatore.
 */
{
  const { $, el, champIcon, champs, ROLE_NAME, champOf } = window.EloApp;
  const S = window.EloScout;
  const CH = window.EloCharts;
  const WHY = window.EloSetup.WHY;
  const LP = "elo-lp";

  const post = async (body) => {
    const res = await fetch("/client", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const num = (n) => n.toLocaleString("it-IT", { maximumFractionDigits: 1 });

  /* ---------- tutti e dieci ---------- */

  let list = [];       // { side, cell, id, raw }
  let state = { key: "", all: 0, done: false };
  let busy = false;
  let stop = true;
  let changed = () => {};
  const role = new Map(); // campione -> ruolo in questa partita
  async function pull() {
    if (busy || stop) return;
    busy = true;
    let next = 0;
    try {
      const r = await post({ do: "roster" });
      if (!stop && r.players) {
        list = r.players.map((p) => ({ side: p.side, cell: p.cell, champ: p.champ, id: champOf(p.champ), raw: p }));
        state = { key: r.key, all: r.all, done: r.done };
        changed();
        // Finita la lista si riguarda ogni tanto: qualcuno puo' cambiare campione.
        next = r.done ? 6000 : 400;
      } else next = 5000;
    } catch { next = 8000; }
    busy = false;
    if (!stop) setTimeout(pull, next);
  }
  function follow(on) {
    if (on === !stop) return;
    stop = !on;
    if (on) pull(); else { list = []; state = { key: "", all: 0, done: false }; }
  }
  // La selezione e' piu' svelta del giro qui sopra: chi ha appena scelto si vede subito.
  function picks(us) {
    for (const p of list) {
      const now = p.side === "us" && us.find((s) => s.cell === p.cell);
      if (now && now.champ !== p.champ) { p.champ = now.champ; p.id = champOf(now.champ); }
    }
  }
  const card = (p) => S.read(p.raw, p.champ, role.get(p.id) || "");
  const seat = (f) => list.find(f) || null;

  const form = (l) => { const n = el("span", { className: "form" }, ...l.map((w) => el("i", { className: w ? "won" : "lost" }))); n.setAttribute("role", "img"); n.setAttribute("aria-label", `Ultime ${l.length}, dalla più recente: ${l.map((w) => (w ? "vinta" : "persa")).join(", ")}`); return n; };
  const pct = (w, n) => `${Math.round((100 * w) / n)}%`;
  const poolRow = (c) => el("div", { className: "poolrow" }, ...c.pool.slice(0, 4).map((x) => { const id = champOf(x.champ); return id ? el("span", {}, champIcon(id), `${x.n} · ${pct(x.wins, x.n)}`) : ""; }));
  function person(p) {
    const c = card(p);
    const bits = [c.rank, c.known && c.n ? `${c.wr}% nelle ultime ${c.n}` : c.known ? "Nessuna partita recente" : "Storico non disponibile", c.n ? `KDA ${num(c.kda)}` : "", c.cs ? `${num(c.cs)} minion/min` : ""].filter(Boolean);
    return el("li", {}, p.id ? champIcon(p.id) : el("i", { className: "ico blank" }), el("div", {}, el("b", { textContent: p.id ? champs.get(p.id).name : "Deve scegliere" }), el("span", { textContent: bits.join(", ") }),
      ...c.notes.map((t) => el("em", { textContent: t }))), el("div", { className: "side" }, c.form.length ? form(c.form) : "", c.pool.length ? poolRow(c) : ""));
  }
  const order = (l) => l.sort((a, b) => Object.keys(ROLE_NAME).indexOf(role.get(a.id)) - Object.keys(ROLE_NAME).indexOf(role.get(b.id)));
  function panel() {
    if (!list.length) return "";
    const col = (side, title) => { const l = order(list.filter((p) => p.side === side)); return l.length ? el("div", {}, el("h3", { textContent: title }), el("ul", { className: "people" }, ...l.map(person))) : ""; };
    return el("section", { className: "scout" }, el("div", { className: "sides" }, col("us", "Voi, dalle ultime partite"), col("them", "Loro, dalle ultime partite")),
      el("p", { className: "fine", textContent: `${state.done ? "" : `Letti ${list.length} di ${state.all}. `}Chi ha nascosto il nome non c'è. Restano campioni e numeri, i nomi non arrivano alla pagina.` }));
  }
  // Le cose piu' utili sui nemici, per il riquadro in gioco.
  const headline = () => S.headline(list.filter((p) => p.side === "them" && p.id).map((p) => ({ name: champs.get(p.id).name, card: card(p) })));

  /* ---------- cerca un giocatore ---------- */

  function trend() { try { const l = JSON.parse(localStorage.getItem(LP)); return Array.isArray(l) ? l : []; } catch { return []; } }
  // Il proprio grado, una volta per partita: il client non conserva l'andamento.
  async function note() {
    try {
      const r = await post({ do: "me" });
      const p = S.points(r.rank?.solo);
      if (!r.ok || p === null) return;
      const l = trend();
      if (l.at(-1)?.[1] !== p) localStorage.setItem(LP, JSON.stringify([...l, [Date.now(), p]].slice(-300)));
    } catch { /* client chiuso: si riprova alla prossima partita */ }
  }
  // Da punti a grado, per leggere la linea.
  const TIERS = Object.values(S.TIER);
  const rankOf = (p) => { const t = Math.min(7, Math.floor(p / 400)); return t >= 7 ? `Master, ${Math.round(p - 2800)} LP` : `${TIERS[t]} ${["IV", "III", "II", "I"][Math.min(3, Math.floor((p % 400) / 100))]}, ${Math.round(p % 100)} LP`; };
  const date = (t) => new Date(t).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  function trendChart() {
    const l = trend();
    return l.length > 1 ? CH.line({ points: l, x: date, y: rankOf, label: "I tuoi punti lega nel tempo", height: 160 }) : "";
  }
  function profile(r, mine) {
    const c = S.read(r);
    const tile = (big, small) => el("div", { className: "tile" }, el("strong", { textContent: big }), el("span", { textContent: small }));
    const last = (r.games || []).slice(0, 12).map((g) => { const id = champOf(g.champ); return el("tr", {}, el("td", {}, id ? champIcon(id) : ""), el("td", { textContent: g.win ? "Vinta" : "Persa" }), el("td", { textContent: `${g.k}/${g.d}/${g.a}` }), el("td", { textContent: g.cs }), el("td", { textContent: `${Math.round(g.min)}'` }), el("td", { textContent: g.at ? date(g.at) : "" })); });
    return el("div", { className: "profile" }, el("h3", { textContent: mine ? "Il tuo profilo" : r.name }),
      el("div", { className: "tiles" }, tile(c.rank, c.record?.wr !== null && c.record ? `${c.record.wr}% su ${c.record.n} classificate` : "Coda singola/duo"), c.n ? tile(`${c.wr}%`, `vinte nelle ultime ${c.n}`) : "", c.n ? tile(num(c.kda), "KDA") : "", c.cs ? tile(num(c.cs), "minion al minuto") : ""),
      el("div", { className: "sides" },
        c.radar ? el("div", {}, el("h3", { textContent: "Stile di gioco" }), CH.radar({ axes: c.radar.map((a) => a.name), series: [{ name: "Giocatore", color: CH.LONE, values: c.radar.map((a) => a.value / 100) }], mid: 0.5, label: "Stile rispetto alla media del ruolo" }), el("p", { className: "fine", textContent: "La linea in mezzo è la media di chi gioca lo stesso ruolo in classificata." })) : "",
        c.pool.length ? el("div", {}, el("h3", { textContent: "Campioni preferiti" }), el("ul", { className: "signature" }, ...c.pool.map((x) => { const id = champOf(x.champ); return id ? el("li", {}, champIcon(id), el("b", { textContent: champs.get(id).name }), el("span", { textContent: `${x.n} ${x.n === 1 ? "partita" : "partite"}, ${pct(x.wins, x.n)} vinte` })) : ""; }))) : ""),
      mine ? (trendChart() ? el("div", {}, el("h3", { textContent: "Punti lega" }), trendChart()) : el("p", { className: "fine", textContent: "La linea dei punti lega parte da oggi: si aggiunge un punto dopo ogni partita vista." })) : "",
      last.length ? el("div", { className: "review" }, el("h3", { textContent: "Ultime partite" }), el("div", { className: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ...["Campione", "Esito", "KDA", "Minion", "Durata", "Data"].map((t) => el("th", { textContent: t })))), el("tbody", {}, ...last)))) : "");
  }
  const out = $("found");
  const say = $("findSay");
  async function look(body, mine) {
    say.textContent = "Chiedo al client…";
    try {
      const r = await post(body);
      say.textContent = r.ok ? "" : WHY[r.why] || WHY.errore;
      out.replaceChildren(r.ok ? profile(r, mine) : "");
    } catch { say.textContent = "Il programma non risponde: controlla che Avvia.bat sia aperto."; }
  }
  $("find").onsubmit = (e) => { e.preventDefault(); const name = $("findName").value.trim(); if (name) look({ do: "find", name }, false); };
  $("findMe").onclick = () => look({ do: "me" }, true);

  window.EloPeople = {
    post, follow, picks, panel, headline, note, seat, card,
    wire(h) { ({ changed } = h); },
    // Chi gioca in che ruolo, da quello che si sa in quel momento.
    roles(pairs) { role.clear(); for (const [id, r] of pairs) role.set(id, r); },
    any: () => list.length > 0,
  };
}
