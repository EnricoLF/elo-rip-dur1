/*
 * Parte dal vivo. I dati arrivano da companion/server.mjs, quando la pagina e'
 * aperta da li', oppure dalla partita finta di demo.js.
 */
{
  const { $, el, icon, champIcon, itemIcon, champs, ROLE_NAME, current, lineup, nameOf, save, setResult, playAgain, replace, isBusy, champOf, onTeam, serious, setGuest, refresh } = window.EloApp;
  const { duel, odds, split } = window.EloPlan;
  const O = window.EloOdds;
  const C = window.EloComp;
  const K = window.EloCoach;
  const R = window.EloRecall;
  const SHOP = window.EloShop;
  const EYE = window.EloSight;
  const L = window.EloBoard;
  const OVER = window.EloOverlay;
  const ALIGN = window.EloAlign;
  const REVIEW = window.EloReview;
  const TEAM = window.EloTeam;
  const likes = window.EloAdvisor.likes(window.EloStats);

  let linked = false;
  let state = null;
  let demo = null;
  let ended = "";
  let over = false;
  // L'ultima volta che qualcuno ha premuto "visto": { zone, t }.
  let mark = null;
  let lastGame = null;
  // La partita vera che stiamo seguendo: { time, ts, had, line, question, brief }.
  let match = null;

  /* ---------- selezione dei campioni ---------- */

  // Chi abbiamo davvero in ogni ruolo, e a chi corrisponde nell'estrazione.
  function readSelect(sel) {
    const g = current();
    const drawn = g ? g.slots : [];
    const seats = sel.us.map((s) => ({ ...s, id: champOf(s.champ) }));
    const rows = C.ROLES.map((role) => ({ role, slot: drawn.find((s) => s.role === role) || null, seat: null }));
    const free = new Set(seats);
    const sit = (row, seat) => { row.seat = seat; free.delete(seat); };
    for (const r of rows) { const s = r.slot && seats.find((x) => x.id === r.slot.champ); if (s) sit(r, s); }
    for (const s of [...free]) { const r = rows.find((x) => !x.seat && x.role === s.role); if (r) sit(r, s); }
    const rest = [...free];
    C.seatRoles(rest.map((s) => ({ id: s.id })), champs, likes, rows.filter((r) => !r.seat).map((r) => r.role))
      .forEach((role, i) => { const r = rows.find((x) => x.role === role); if (r) sit(r, rest[i]); });

    const bans = [...sel.bans.us, ...sel.bans.them].map(champOf);
    const theirs = sel.them.map((s) => champOf(s.champ)).filter(Boolean);
    const gone = [...bans, ...theirs, ...seats.map((s) => s.id)].filter(Boolean);
    for (const r of rows) {
      const want = r.slot?.champ;
      r.id = r.seat?.id || want || "";
      r.solid = !!r.seat?.locked;
      r.name = r.slot ? nameOf(r.slot) : r.seat?.name || "";
      if (!want) r.note = r.solid ? "" : "in attesa";
      else if (bans.includes(want)) Object.assign(r, { note: `${champs.get(want).name} è tra i ban`, bad: true });
      else if (theirs.includes(want)) Object.assign(r, { note: `${champs.get(want).name} ce l'hanno loro`, bad: true });
      else if (r.seat?.id === want) r.note = r.solid ? "preso" : "scelto, da confermare";
      else r.note = r.seat?.locked ? `doveva essere ${champs.get(want).name}` : "da prendere";
      r.ok = r.note === "preso";
      if (r.bad && !r.seat?.id) r.id = want;
    }
    const foes = C.guessRoles(theirs, champs, likes);
    return { rows, foes, gone, bans: { us: sel.bans.us.map(champOf), them: sel.bans.them.map(champOf) } };
  }

  function pickRow(role, id, title, sub, extra) {
    return el("li", {}, icon("r-" + role), id ? champIcon(id) : el("i", { className: "ico blank" }),
      el("div", {}, el("b", { textContent: title }), el("span", { textContent: sub })), extra || "");
  }

  // Nella modalita' seria la selezione riempie il tavolo, che fa gia' vedere tutto.
  function followDraft(sel) {
    const out = window.EloSerious.feed(sel, !!demo);
    title("Selezione dei campioni", out.line);
    $("liveBody").replaceChildren();
    if (out.tip) speak(out.tip);
  }

  function renderSelect(sel) {
    const s = readSelect(sel);
    const ours = s.rows.filter((r) => r.id && !(r.bad && !r.seat?.id)).map((r) => ({ role: r.role, id: r.id }));
    const us = C.analyze(ours, champs);
    const them = C.analyze(s.foes, champs);
    // I nemici restano scritti nella partita estratta, cosi' il piano li conosce.
    const g = current();
    if (g && !demo && s.foes.length) {
      const foes = C.ROLES.map((r) => s.foes.find((f) => f.role === r)?.id || "");
      if (foes.join() !== (g.foes || []).join()) { g.foes = foes; save(); window.EloPlan.render(); }
    }
    title("Selezione dei campioni", us?.style ? `${us.style.title}. ${us.style.line}` : "Aspetto le prime scelte.");
    const banList = (ids, who) => ids.length ? el("p", { className: "bans" }, el("span", { textContent: who }), ...ids.filter(Boolean).map((id) => { const n = champIcon(id); n.title = champs.get(id).name; return n; })) : "";
    $("liveBody").replaceChildren(el("div", { className: "draft" },
      el("div", {}, el("h3", { textContent: "Voi" }),
        el("ul", { className: "seats" }, ...s.rows.map((r) => {
          const again = r.bad && !demo ? el("button", { type: "button", className: "line", textContent: "Estrai un altro", disabled: isBusy(), onclick: () => replace(r.role, s.gone) }) : "";
          const li = pickRow(r.role, r.id, r.id ? champs.get(r.id).name : "Da scegliere", [r.name, r.note].filter(Boolean).join(", "), again);
          li.className = [r.solid || !r.id ? "" : "soft", r.bad ? "bad" : "", r.ok ? "ok" : ""].join(" ").trim();
          return li;
        })), us ? split(us.phys) : "", banList(s.bans.us, "Ban")),
      el("div", {}, el("h3", { textContent: "Loro" }),
        el("ul", { className: "seats" }, ...C.ROLES.map((role) => {
          const f = s.foes.find((x) => x.role === role);
          const li = pickRow(role, f?.id, f ? champs.get(f.id).name : "In arrivo", f ? `${ROLE_NAME[role]}, probabile` : ROLE_NAME[role]);
          if (!f) li.className = "soft";
          return li;
        })), them ? split(them.phys) : "", banList(s.bans.them, "Ban"))),
      us && them ? duel(us, them) : el("p", { className: "fine", textContent: "Il confronto parte appena scelgono il primo campione." }));
  }

  /* ---------- partita ---------- */

  const num = (n) => n.toLocaleString("it-IT", { maximumFractionDigits: 1 });

  function renderGame(raw) {
    const g = K.read(raw, champs);
    if (!g) return title("Partita in caricamento", "I consigli partono appena il gioco risponde.");
    const side = (s) => C.analyze(s.players.filter((p) => p.id).map((p) => ({ role: p.role, id: p.id })), champs);
    const us = side(g.us);
    const them = side(g.them);
    const draft = us && them ? odds(us.team, them.team) : null;
    const chance = O.now(L, g, draft ? draft.z + draft.team.e : 0).p;
    // Una partita nuova riparte da zero: gli avvistamenti di prima non valgono.
    if (lastGame && g.time < lastGame.time - 30) mark = null;
    lastGame = { time: g.time, at: Date.now() };
    const foes = g.them.players.filter((p) => p.id).map((p) => ({ id: p.id, role: p.role, items: p.items, dmg: champs.get(p.id)?.dmg }));
    const buys = new Map(g.us.players.filter((p) => p.id).map((p) => [p.id, SHOP.next({ id: p.id, role: p.role, items: p.items, minute: g.time / 60, foes })]));
    if (EYE) EYE.game(demo ? null : g);
    const jungle = K.hunt(g, sighted(g));
    const soon = g.next ? Math.min(...[g.next.dragon, g.next.baron].map((t) => t - g.time).filter((t) => t > 0)) : Infinity;
    const trip = g.me?.id ? SHOP.trip({ ...g.me, minute: g.time / 60, foes, soon }) : null;
    const { state: lead, tips } = K.advise(g, us, them, chance, { stake: L.stake, jungle, trip });
    if (!demo) { follow(g); REVIEW.feed(g, tips); }
    if (g.result) finish(g);
    const question = !demo && g.result && match.question;
    title(!g.result ? lead.text : !demo && match.brief ? "Partita finita" : g.result === "W" ? "Vittoria" : "Sconfitta", ended || us.style?.line || "", K.mmss(g.time));
    const row = (label, a, b) => {
      const tr = el("tr", {}, el("td", { textContent: num(a) }), el("th", { textContent: label }), el("td", { textContent: num(b) }));
      tr.className = a > b ? "up" : a < b ? "down" : "";
      return tr;
    };
    const first = tips[0];
    const card = (t) => el("li", {}, el("h3", { textContent: t.title }), el("ul", {}, ...t.options.map((o) => el("li", { textContent: o }))),
      t.from ? el("p", { className: "fine" }, "Regole prese da: ", ...t.from.flatMap(([name, href], i) => [i ? ", " : "", el("a", { href, target: "_blank", rel: "noreferrer", textContent: name })]), ".") : "");
    $("liveBody").replaceChildren(question ? el("div", { className: "asked" }, ...question.map(([text, act]) => el("button", { type: "button", className: "ghost", textContent: text, onclick: act }))) : "", el("div", { className: "match" },
      el("div", {}, g.result ? (!demo && REVIEW.panel()) || "" : el("ul", { className: "tips" }, ...tips.map(card)), g.result ? "" : shopping(g, buys, trip)),
      el("div", {},
        g.result || g.time < 180 ? "" : el("div", { className: "odds" }, el("strong", { textContent: Math.round(chance * 100) + "%" }),
          el("span", { textContent: "di vittorie da una situazione così" })),
        el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Voi" }), el("td"), el("th", { textContent: "Loro" }))),
          el("tbody", {}, row("Uccisioni", g.us.kills, g.them.kills), row("Torri", g.us.towers, g.them.towers), row("Draghi", g.us.dragons, g.them.dragons),
            row("Livello medio", Math.round(g.us.level * 10) / 10, Math.round(g.them.level * 10) / 10), row("Minion", g.us.cs, g.them.cs))),
        g.result ? "" : jungle ? tracker(jungle) : g.rift && EYE?.can && linked && !demo ? el("div", { className: "tracker" }, el("h3", { textContent: "Minimappa" }), EYE.panel) : "",
        draft ? el("p", { className: "fine", textContent: `La draft dava ${Math.round(draft.p * 100)}%. Danni fisici: voi ${Math.round(us.phys * 100)}%, loro ${Math.round(them.phys * 100)}%.` }) : "")));
    if (!g.result && first) speak(first);
    // Alla squadra solo quello che si sa dal tabellone: ne' minimappa ne' cose di uno solo.
    if (!g.result && !demo && bot && aloud) toTeam(K.advise(g, us, them, chance, { stake: L.stake, jungle: K.hunt(g), trip: null }).tips);
    if (!demo) inGame(OVER.blocks({ g, tips, trip, jungler: jungle && { name: jungle.p.name, text: nearby(jungle), seen: !!jungle.spot?.eye && !!EYE.now() } }), OVER.tags(OVER.board(g), ALIGN.fit()));
  }

  // Il prossimo acquisto di ognuno. Per chi guarda, anche cosa ci sta con l'oro che ha.
  function shopping(g, buys, trip) {
    const min = g.time / 60;
    const row = (p) => {
      const b = buys.get(p.id);
      const best = b?.next[0];
      const mine = g.me?.id === p.id;
      const farm = p.role === "support" ? null : SHOP.farm({ id: p.id, role: p.role, cs: p.cs, minute: min });
      const pace = farm ? (Math.abs(farm.gap) < 5 ? "minion nella media" : `${Math.abs(farm.gap)} minion ${farm.gap > 0 ? "più" : "meno"} del solito`) : "";
      const text = [];
      if (mine && best) {
        const wait = Math.ceil((best.left - g.me.gold) / trip.rate);
        text.push(trip.whole ? `Hai già l'oro: ti costa ${R.num(best.left)}.` : `Ti mancano ${R.num(best.left - g.me.gold)} di oro, circa ${wait === 1 ? "un minuto" : wait + " minuti"} a questo ritmo.`);
      }
      if (best?.why.length) text.push(best.why.join(", ") + ".");
      const alt = b?.next[1];
      const li = el("li", {}, champIcon(p.id), el("div", { className: "who" }, el("b", { textContent: mine ? `${p.name}, tu` : p.name }), pace),
        best ? itemIcon(best.id) : el("i"), el("div", {}, el("b", { textContent: best ? best.name : b ? "Inventario completo" : "Pochi dati" }),
          text.length ? el("span", { textContent: text.map((t) => t[0].toUpperCase() + t.slice(1)).join(" ") }) : alt ? el("span", { textContent: `Oppure ${alt.name}.` }) : ""));
      if (mine) li.className = "me";
      // Tornando adesso: come spendere tutto l'oro che c'e'.
      const cart = mine && trip ? [...trip.buy.map((i) => ({ id: i, name: SHOP.item(i)[0], cost: SHOP.cost(i) })), ...(trip.ward ? [trip.ward] : [])] : [];
      if (cart.length) li.append(el("div", { className: "cart" }, el("span", { textContent: "Tornando adesso" }), ...cart.map((x) => el("span", {}, itemIcon(x.id), x.name)), trip.quick ? el("span", {}, "oppure subito", itemIcon(trip.quick.id), trip.quick.name) : ""));
      return li;
    };
    const list = g.us.players.filter((p) => p.id).sort((a, b) => (b.id === g.me?.id) - (a.id === g.me?.id));
    return el("div", { className: "buys" }, el("h3", { textContent: "Prossimo acquisto" }), el("ul", {}, ...list.map(row)));
  }

  // L'ultimo avvistamento tra quello premuto a mano e quello della minimappa.
  function sighted(g) {
    const last = !demo && EYE?.latest();
    if (!last || last.id !== g.hunter?.id) return mark;
    const t = g.time - (Date.now() - last.at) / 1000;
    return mark && mark.t > t ? mark : { zone: last.spot.zone, say: last.spot.say, t, eye: true, how: "sulla minimappa" };
  }

  function whereabouts({ p, spot, ago, place }) {
    return p.dead ? `A terra per ${Math.round(p.back)} secondi.`
      : !spot ? "Non ancora visto."
      : spot.eye ? (EYE.now() ? `Visibile adesso: ${spot.say}.` : `Visto ${ago < 60 ? `${Math.round(ago)} secondi` : K.mmss(ago)} fa: ${spot.say}.`)
      : `Visto in ${place} ${ago < 60 ? `${Math.round(ago)} secondi` : K.mmss(ago)} fa, ${spot.how}.`;
  }

  // Lo stesso, in poche parole per il riquadro in gioco. Se non si sa, niente.
  function nearby({ p, spot, ago, place }) {
    if (p.dead) return `a terra per ${Math.round(p.back)} s`;
    if (!spot) return "";
    if (spot.eye && EYE.now()) return `adesso ${spot.say}`;
    return `${spot.eye ? spot.say : place}, ${ago < 60 ? `${Math.round(ago)} s` : K.mmss(ago)} fa`;
  }

  // Dove si e' visto il loro jungler, e tre bottoni per segnarlo al volo.
  function tracker(jungle) {
    const { p, spot, odds } = jungle;
    const pct = (v) => Math.round(v * 100) + "%";
    const text = whereabouts(jungle);
    const bar = odds && !p.dead ? el("p", { className: "zones" }, ...K.PLACE.map((n, i) => {
      const z = el("span", {}, el("b", { textContent: pct(odds[i]) }), n);
      if (odds[i] === Math.max(...odds)) z.className = "hot";
      return z;
    })) : spot?.eye ? "" : el("p", { className: "fine", textContent: "Appena qualcuno lo vede, premete dove." });
    const press = (zone, label) => el("button", { type: "button", className: "ghost", textContent: label, onclick: () => {
      mark = { zone, t: lastGame.time + (demo ? 0 : (Date.now() - lastGame.at) / 1000) };
      render();
    } });
    return el("div", { className: "tracker" }, el("h3", { textContent: "Il loro jungler" }),
      el("div", { className: "spotted" }, champIcon(p.id), el("div", {}, el("b", { textContent: p.name }), el("span", { textContent: text }))),
      EYE?.can && linked && !demo ? EYE.panel : "", bar, el("div", { className: "marks" }, el("span", { textContent: "Visto in" }), ...K.PLACE.map((n, i) => press(i, n[0].toUpperCase() + n.slice(1)))));
  }

  // Una partita nuova si riconosce dall'orologio che torna indietro. Se la squadra
  // ha gia' un risultato quando comincia, quel risultato e' di un'altra partita.
  function follow(g) {
    const mine = current();
    if (!match || g.time < match.time - 30) {
      match = { ts: mine?.ts, had: g.result ? null : !!mine?.result, line: "", question: null, brief: false };
      over = false;
    }
    match.time = g.time;
  }

  // A fine partita il risultato si segna da solo, se la squadra era quella estratta.
  // Quando non e' sicuro si chiede, e finche' nessuno risponde non si scrive niente.
  function finish(g) {
    if (over) return;
    over = true;
    ended = "";
    const mine = current();
    if (demo || !mine) return;
    const m = match;
    if (m.line) { ended = m.line; return; }
    const ids = g.us.players.map((p) => p.id);
    if (mine.slots.filter((s) => ids.includes(s.champ)).length < Math.min(3, mine.slots.length)) return;
    const { ask, how } = K.settle({ time: g.time, had: m.ts === mine.ts ? m.had : null, marked: !!mine.result });
    const write = () => {
      m.line = how === "keep" ? "Risultato già segnato da voi: resta quello." : how === "add" ? "Risultato segnato nel registro come partita nuova." : "Risultato segnato nel registro.";
      if (how !== "keep") (how === "add" ? playAgain : setResult)(mine, g.result);
    };
    if (ask) {
      const what = g.result === "W" ? "vittoria" : "sconfitta";
      const answer = (yes) => () => {
        m.question = null;
        if (yes) { m.brief = false; write(); } else m.line = "Va bene, nel registro non cambia niente.";
        $("liveLine").textContent = ended = m.line;
        $("liveBody").querySelector(".asked")?.remove();
        render();
      };
      m.brief = ask === "short";
      m.line = ask === "short" ? `Chiusa al minuto ${K.mmss(g.time)}: se è stata annullata non va nel registro.` : "Questa squadra ha già un risultato nel registro. Era un'altra partita?";
      m.question = ask === "short" ? [[`Segna ${what}`, answer(true)], ["Non segnarla", answer(false)]] : [[`Sì, aggiungi una ${what}`, answer(true)], ["No, è la stessa", answer(false)]];
    } else write();
    ended = m.line;
  }

  /* ---------- voce ---------- */

  const synth = window.speechSynthesis;
  let voice = false;
  const said = new Map();
  $("voice").hidden = !synth;
  $("voice").onclick = () => {
    voice = !voice;
    $("voice").setAttribute("aria-pressed", voice);
    $("voice").textContent = voice ? "Voce accesa" : "Leggi ad alta voce";
    if (voice) talk("Va bene, vi leggo i consigli importanti."); else synth.cancel();
  };
  function talk(text, rate = 1) {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate;
    u.lang = "it-IT";
    u.voice = synth.getVoices().find((v) => v.lang.startsWith("it")) || null;
    synth.speak(u);
  }
  // Gli avvistamenti hanno la precedenza sul resto, e sono sempre a voce.
  EYE?.wire({
    tell(text, urgent) { if (!synth) return; if (urgent) synth.cancel(); talk(text, urgent ? 1.15 : 1); },
    changed() { if (!demo && state?.game) render(); },
  });
  // Solo le novita' che contano, e la stessa cosa non prima di tre minuti.
  function speak(tip) {
    if (!voice || tip.weight < 50 || synth.speaking || Date.now() - (said.get(tip.id) || 0) < 180000) return;
    said.set(tip.id, Date.now());
    talk([tip.title + ".", tip.options[0], tip.options[1] ? "Oppure: " + tip.options[1] : ""].join(" "));
  }

  /* ---------- voce su Discord ---------- */

  // Il bot e' un programma a parte, sullo stesso PC: qui si decide solo la frase.
  let bot = false;
  let aloud = true;
  const told = new Map();
  function toTeam(tips) {
    const next = TEAM.pick(tips, told, Date.now());
    if (next) fetch("/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(next) }).catch(() => { /* programma chiuso */ });
  }
  function showBot() {
    $("discord").hidden = !bot;
    $("discord").setAttribute("aria-pressed", aloud);
    $("discord").textContent = aloud ? "Voce su Discord: accesa" : "Voce su Discord: spenta";
  }
  $("discord").onclick = () => { aloud = !aloud; showBot(); };

  /* ---------- riquadro sopra il gioco ---------- */

  // La finestra la apre companion/overlay.mjs; qui si decide se e cosa mostrare.
  const KEEP = "elo-overlay";
  let glass = { can: false, state: "off" };
  let wanted = false;
  let shown = "";
  const NOTE = {
    opening: "Apro il riquadro.",
    on: "In partita tieni premuto Tab: a sinistra compaiono i consigli, sul tabellone l'oro speso in oggetti da ognuno, e tutto sparisce quando lo lasci. Il gioco deve essere a schermo intero senza bordi.",
    error: "Windows non ha aperto il riquadro. Il motivo è scritto nella finestra nera di Avvia.bat. Puoi riprovare con il bottone.",
  };
  const RISK = " Riot non ha approvato quest'app: il rischio per l'account è di chi gioca.";
  async function ask(body) {
    try {
      const res = await fetch("/overlay", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
      if (res.ok) glass = await res.json();
    } catch { /* programma chiuso: se ne accorge gia' il collegamento */ }
    if (glass.state === "error") wanted = false;
    $("glass").hidden = !glass.can;
    $("align").hidden = !wanted;
    $("overlay").setAttribute("aria-pressed", wanted);
    $("overlay").textContent = wanted ? "In gioco con Tab: acceso" : "Mostra in gioco con Tab";
    // Se con Tab non si e' visto niente, prima il motivo.
    const on = glass.state === "on";
    const note = wanted || glass.state === "error" ? ((on && (glass.why || glass.seen)) || NOTE[glass.state] || "") + (on ? RISK : "") : "";
    $("overlayNote").classList.toggle("bad", on && !!glass.why);
    if ($("overlayNote").textContent !== note) $("overlayNote").textContent = note;
    $("overlayNote").hidden = !note;
    if (glass.state === "opening") setTimeout(ask, 1000);
  }
  function wantOverlay(on) {
    wanted = on;
    shown = "[]";
    try { localStorage.setItem(KEEP, on ? "1" : ""); } catch { /* vale per questa volta */ }
    return ask({ on }).then(() => { if (state?.game) render(); });
  }
  function inGame(blocks, tags = []) {
    const text = JSON.stringify([blocks, tags]);
    if (!wanted || text === shown) return;
    shown = text;
    ask({ blocks, tags });
  }
  $("overlay").onclick = () => wantOverlay(!wanted);
  // Si prova anche senza partita: compare sullo schermo per quattro secondi.
  $("trial").onclick = async () => {
    if (!wanted) await wantOverlay(true);
    for (let i = 0; i < 40 && wanted && glass.state === "opening"; i++) await new Promise((r) => setTimeout(r, 250));
    if (wanted && glass.state === "on") ask({ test: true });
  };
  // Mentre si gioca la risposta puo' cambiare anche se i consigli restano uguali.
  setInterval(() => { if (wanted && state?.game && glass.state === "on") ask(); }, 3000);
  $("align").onclick = () => ALIGN.open(() => { if (state?.game) render(); });

  /* ---------- pannello ---------- */

  function title(head, line, clock = "") {
    $("liveTitle").textContent = head;
    $("liveLine").textContent = line;
    $("liveClock").textContent = clock;
  }

  // La partita si ridisegna di continuo: mai sotto il dito di chi sta premendo,
  // o mentre sceglie da un menu.
  let [held, late] = [false, false];
  $("liveBody").addEventListener("pointerdown", () => { held = true; });
  for (const e of ["pointerup", "pointercancel"]) window.addEventListener(e, () => setTimeout(() => { held = false; if (late) render(); }));

  function render() {
    late = held || (document.hasFocus() && document.activeElement?.tagName === "SELECT" && $("liveBody").contains(document.activeElement));
    if (late) return;
    const s = demo ? demo.state : state;
    const show = !!s && (s.select || s.game || (s.phase && /^(GameStart|InProgress)$/.test(s.phase)) || over);
    $("vivo").hidden = !show;
    // Il riquadro si accende anche prima di giocare: i suoi bottoni stanno dove si guarda.
    const place = $(show && !demo ? "glassLive" : "glassHome");
    if ($("glass").parentNode !== place) place.append($("glass"));
    $("demoTag").hidden = $("stopDemo").hidden = !demo;
    renderLink();
    if (!s?.select) window.EloSerious.feed(null);
    if (!s?.game) EYE?.game(null);
    if (!state?.game) inGame([]);
    if (!show) return;
    if (!demo && (s.select || /^(Lobby|Matchmaking|ReadyCheck)$/.test(s.phase))) match = null;
    if (s.select) { over = false; ended = ""; if (serious()) followDraft(s.select); else renderSelect(s.select); } else if (s.game) renderGame(s.game);
    else if (!over) { title("Partita in caricamento", "I consigli partono appena il gioco risponde."); $("liveBody").replaceChildren(); }
    if (/^(Lobby|Matchmaking|ReadyCheck)$/.test(s.phase)) { over = false; $("vivo").hidden = true; }
  }

  function renderLink() {
    $("howto").hidden = linked;
    $("linkState").hidden = !linked;
    $("linkState").textContent = !linked ? "" : !state?.client && !state?.game ? "Programma acceso. Apri il client di League of Legends e ci penso io."
      : state.game ? "Collegato: partita in corso." : state.select ? "Collegato: selezione dei campioni in corso." : "Collegato al client. Aspetto la selezione dei campioni.";
  }

  /* ---------- partita finta ---------- */

  function startDemo() {
    stopDemo();
    const D = window.EloDraft;
    const list = [...champs.values()];
    const g = current();
    const roll = (taken) => { const { picks } = D.assignChampions(list, C.ROLES, { taken }); return C.ROLES.map((role) => ({ role, id: picks[role], name: "" })); };
    const drawn = g ? g.slots.filter((s) => s.champ).map((s) => ({ role: s.role, id: s.champ, name: nameOf(s) })) : [];
    const spare = roll(drawn.map((s) => s.id));
    const us = C.ROLES.map((r, i) => drawn.find((s) => s.role === r) || spare[i]);
    const them = roll([...us, ...spare].map((s) => s.id));
    const busyIds = new Set([...us, ...them].map((s) => s.id));
    const bans = D.shuffle(list.filter((c) => !busyIds.has(c.id))).slice(0, 10).map((c) => c.id);
    const keys = Object.fromEntries(Object.entries(window.EloDdragon.keys).map(([k, id]) => [id, +k]));
    const frames = window.EloDemo.script({ us, them, champs, keyOf: (id) => keys[id] || 0, bans });
    over = false;
    mark = null;
    let i = 0;
    const step = () => {
      demo = { state: frames[i].state, timer: 0 };
      render();
      if (i === 0) $("vivo").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      if (++i < frames.length) demo.timer = setTimeout(step, frames[i - 1].ms);
    };
    step();
  }
  function stopDemo() {
    if (!demo) return;
    clearTimeout(demo.timer);
    demo = null;
    over = false;
    synth?.cancel();
    render();
    setGuest(null);
    refresh();
  }
  $("demo").onclick = startDemo;
  $("stopDemo").onclick = stopDemo;

  /* ---------- collegamento ---------- */

  async function link() {
    if (!/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
    const hello = await (await fetch("/live/hello")).json();
    if (hello.app !== "elo-rip-dur1") return;
    linked = true;
    renderLink();
    await ask();
    let before = "";
    try { before = localStorage.getItem(KEEP); } catch { /* si parte spenti */ }
    wanted = glass.can && !!before;
    const feed = new EventSource("/live");
    feed.onmessage = (e) => {
      const phase = state?.phase;
      state = JSON.parse(e.data);
      if (!demo) render(); else renderLink();
      // Tra una partita e l'altra le impostazioni del gioco possono essere cambiate.
      if (wanted && phase !== state.phase) ask();
    };
    feed.addEventListener("bot", (e) => { bot = e.data === "1"; showBot(); });
    // Anche dopo che il programma e' stato chiuso e riaperto.
    feed.onopen = () => { linked = true; renderLink(); if (wanted) wantOverlay(true); };
    feed.onerror = () => { $("linkState").textContent = "Il programma si è chiuso: riapri Avvia.bat e mi ricollego da solo."; };
  }
  link().catch(() => { /* pagina aperta senza il programma: resta la guida */ });
  // Cambiando modalita' a selezione aperta, il pannello si rifa' nell'altra forma.
  let was = serious();
  onTeam(() => {
    const switched = was !== serious();
    was = serious();
    if (switched && demo) stopDemo();
    else if (state?.select && !demo && (switched || !serious())) render();
  });
  renderLink();
}
