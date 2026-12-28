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
  const COUNTER = window.EloCounter;
  const EYE = window.EloSight;
  const WAVE = window.EloWave;
  const L = window.EloBoard;
  const OVER = window.EloOverlay;
  const ALIGN = window.EloAlign;
  const REVIEW = window.EloReview;
  const TEAM = window.EloTeam;
  const PREP = window.EloPrep;
  const PEOPLE = window.EloPeople;
  const PANELS = window.EloPanels;
  const VOICE = window.EloVoice;
  const CLIPS = window.EloClips;
  const GOLD = window.EloGold;
  const HABITS = window.EloHabits;
  const likes = window.EloAdvisor.likes(window.EloStats);
  const IN_GAME = /^(GameStart|InProgress|Reconnect)$/;

  const NAME = document.title;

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
  // Le due squadre come si erano viste nella selezione: { me, us, them }.
  let picked = null;
  // Il vantaggio in oro di questa partita, un punto ogni dieci secondi.
  let gold = [];
  // Quello che serve al coach per rispondere, dall'ultima lettura.
  let ctx = null;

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

  // Chi sei e chi c'e', per il pannello di preparazione.
  function lineups(sel) {
    const seats = sel.us.map((s) => ({ id: champOf(s.champ), role: s.role, cell: s.cell }));
    PEOPLE.picks(sel.us);
    C.seatRoles(seats, champs, likes).forEach((role, i) => { seats[i].role ||= role; });
    const them = C.guessRoles(sel.them.map((s) => champOf(s.champ)).filter(Boolean), champs, likes);
    const us = seats.filter((s) => s.id && s.role).map(({ id, role }) => ({ id, role }));
    const mine = seats.find((s) => s.cell === sel.me);
    PEOPLE.roles([...us, ...them].map((x) => [x.id, x.role]));
    return { me: mine?.id && mine.role ? { id: mine.id, role: mine.role } : null, us, them };
  }
  function prepare(sel) {
    picked = lineups(sel);
    const { us, them } = picked;
    return [PREP.panel({ ...picked, a: C.analyze(us, champs), b: C.analyze(them, champs), can: linked && !demo }), demo ? "" : PEOPLE.panel()];
  }
  // Nel caricamento il client dice gia' tutti e dieci; se no resta la selezione.
  function loading() {
    if (!picked) return;
    const { us, them } = picked;
    $("liveBody").replaceChildren(PREP.panel({ ...picked, a: C.analyze(us, champs), b: C.analyze(them, champs), can: false }), PEOPLE.panel());
  }
  // Il piano per il caricamento e il primo minuto.
  function opening() {
    if (!picked?.me || demo) return null;
    const { setup, brief } = PREP.gather(picked);
    return window.EloIntel.opening({ brief, setup, style: C.analyze(picked.us, champs)?.style, focus: REVIEW.habits().find((x) => x.bad)?.title });
  }

  // Nella modalita' seria la selezione riempie il tavolo, che fa gia' vedere tutto.
  function followDraft(sel) {
    const out = window.EloSerious.feed(sel, !!demo);
    title("Selezione dei campioni", out.line);
    $("liveBody").replaceChildren(...prepare(sel));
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
    const [ready, people] = prepare(sel);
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
      ready, el("div", { className: "draft" }, us && them ? duel(us, them) : el("p", { className: "fine", textContent: "Il confronto parte appena scelgono il primo campione." })), people);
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
    if (lastGame && g.time < lastGame.time - 30) { mark = null; aims.clear(); }
    const diff = g.rift ? OVER.total(g.us) - OVER.total(g.them) : 0;
    if (g.rift && !g.result) GOLD.feed(gold, g.time, diff);
    lastGame = { time: g.time, at: Date.now() };
    const foes = g.them.players.filter((p) => p.id).map((p) => ({ id: p.id, role: p.role, items: p.items, level: p.level, dmg: champs.get(p.id)?.dmg }));
    const facing = COUNTER.sheet(SHOP.threat(foes, g.time / 60).seen, { role: g.me?.role, phys: champs.get(g.me?.id)?.dmg === "P" ? 0 : 1 });
    const buys = new Map(g.us.players.filter((p) => p.id).map((p) => [p.id, aim(p.id, SHOP.next({ id: p.id, role: p.role, items: p.items, minute: g.time / 60, foes, keep: aims.get(p.id)?.goal }), g.time)]));
    if (EYE) EYE.game(demo ? null : g);
    const jungle = K.hunt(g, sighted(g));
    const surf = (!demo && EYE?.waves(g)) || null;
    const wave = g.result ? "" : WAVE.line(surf, g.me?.role);
    const soon = g.next ? Math.min(...[g.next.dragon, g.next.baron].map((t) => t - g.time).filter((t) => t > 0)) : Infinity;
    // L'obiettivo e' gia' quello deciso qui sopra; se e' appena cambiato si dice perche'.
    const mine = aims.get(g.me?.id);
    const trip = g.me?.id ? SHOP.trip({ ...g.me, minute: g.time / 60, foes, soon, keep: mine?.goal }) : null;
    const note = mine?.note && g.time - mine.at < 180 ? mine.note : "";
    const { state: lead, tips: raws } = K.advise(g, us, them, chance, { stake: L.stake, jungle, trip, surf });
    // Le cose che sbagli piu' spesso, e i consigli che hai bocciato, cambiano l'ordine.
    const tips = demo ? raws : HABITS.order(raws, REVIEW.habits(), REVIEW.past());
    const story = GOLD.story(g);
    PEOPLE.roles([...g.us.players, ...g.them.players].map((p) => [p.id, p.role]));
    if (!demo) {
      follow(g);
      REVIEW.feed(g, tips, { gold, story });
      PANELS.game(g);
      CLIPS.game(g);
    }
    if (!g.result && ctx?.g?.me?.id !== g.me?.id) opened = opening();
    ctx = { g, tips, trip, surf, lead, chance, gold: diff, champs, setup: g.me?.id ? window.EloSetup.plan({ id: g.me.id, role: g.me.role }) : null, focus: demo ? "" : REVIEW.habits().find((x) => x.bad)?.title,
      jungler: jungle && { name: jungle.p.name, text: nearby(jungle) }, guess: likely(jungle) };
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
    const score = el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Voi" }), el("td"), el("th", { textContent: "Loro" }))),
      el("tbody", {}, row("Uccisioni", g.us.kills, g.them.kills), row("Torri", g.us.towers, g.them.towers), row("Draghi", g.us.dragons, g.them.dragons),
        row("Livello medio", Math.round(g.us.level * 10) / 10, Math.round(g.them.level * 10) / 10), row("Minion", g.us.cs, g.them.cs)));
    $("liveOdds").hidden = !!g.result || g.time < 180;
    $("liveOdds").replaceChildren(el("strong", { textContent: Math.round(chance * 100) + "%" }), el("span", { textContent: "di vittorie da una situazione così" }));
    // Un colpo d'occhio: cosa fare, cosa comprare, dov'e' il loro jungler. Il resto sotto.
    $("liveBody").replaceChildren(
      question ? el("div", { className: "choose" }, ...question.map(([text, act]) => el("button", { type: "button", className: "ghost", textContent: text, onclick: act }))) : "",
      g.result ? (!demo && REVIEW.panel()) || "" : el("div", { className: "glance" },
        el("ul", { className: "tips" }, ...tips.map(card)),
        purchase(g, buys, trip, note, facing),
        jungle ? tracker(jungle, wave) : g.rift && EYE?.ready() && linked && !demo ? el("div", { className: "tracker" }, el("h3", { textContent: "Minimappa" }), EYE.panel, wave ? el("p", { textContent: wave + "." }) : "", lastSeen()) : ""),
      g.result ? "" : el("div", { className: "sides deck" }, VOICE.panel, flow(g, story)),
      el("div", { className: "match" }, g.result ? "" : mates(g, buys),
        el("div", {}, score, draft ? el("p", { className: "fine", textContent: `La draft dava ${Math.round(draft.p * 100)}%. Danni fisici: voi ${Math.round(us.phys * 100)}%, loro ${Math.round(them.phys * 100)}%.` }) : "")),
      demo ? "" : PEOPLE.panel());
    // Si legge anche dalla barra delle applicazioni, senza aprire la pagina.
    document.title = g.result ? NAME : `${first.title} | ${K.mmss(g.time)}`;
    if (!g.result && first) speak(first);
    // Alla squadra solo quello che si sa dal tabellone: ne' minimappa ne' cose di uno solo.
    if (!g.result && !demo && bot && aloud) toTeam(K.advise(g, us, them, chance, { stake: L.stake, jungle: K.hunt(g), trip: null }).tips);
    const others = g.us.players.filter((p) => p.id && p.id !== g.me?.id).map((p) => ({ id: p.id, best: buys.get(p.id)?.next[0] }));
    glassText = () => [OVER.blocks({ g, tips, trip, note, jungler: jungle && { name: jungle.p.name, text: nearby(jungle), seen: !!jungle.spot?.eye && !!EYE.now(), guess: likely(jungle) },
      line: GOLD.line(gold), chance, foes: [...facing, ...PEOPLE.headline().map((f) => ({ ...f, text: f.text[0].toLowerCase() + f.text.slice(1) }))], mates: others, plan: opened, answer: VOICE.block(), wave }), OVER.tags(OVER.board(g), ALIGN.fit())];
    if (!demo) inGame(...glassText());
  }
  // Cosa scrivere sopra il gioco adesso: si rifa' anche quando risponde solo il coach.
  let glassText = () => [[], []];
  let opened = null;

  // Il grafico resta lo stesso elemento finche' non c'e' un punto nuovo, o finche'
  // qualcuno lo sta leggendo.
  let graph = { key: "", node: "" };
  function flow(g, story) {
    if (!g.rift || gold.length < 3) return "";
    const key = `${gold[0][0]} ${gold.length} ${story.length}`;
    if (graph.key !== key && !(graph.node && graph.node.matches(":hover, :focus-within"))) {
      const open = !!graph.node && !!graph.node.querySelector("details[open]");
      graph = { key, node: el("div", { className: "flow" }, el("h3", { textContent: "Vantaggio in oro" }), REVIEW.goldChart(gold, story, 150)) };
      if (open) graph.node.querySelector("details").open = true;
    }
    return graph.node;
  }
  // Dove puo' essere adesso il loro jungler, a parole.
  function likely(jungle) {
    if (!jungle?.odds || jungle.p.dead) return "";
    const top = Math.max(...jungle.odds);
    return `Adesso è più probabile in ${K.PLACE[jungle.odds.indexOf(top)]}, ${Math.round(top * 100)} per cento.`;
  }

  // L'oggetto a cui punta ognuno: { goal, note, at }. Resta quello finche' non c'e' un motivo.
  const aims = new Map();
  function aim(id, plan, time) {
    const goal = plan?.next[0]?.id;
    if (goal && aims.get(id)?.goal !== goal) aims.set(id, { goal, note: plan.turn, at: time });
    return plan;
  }

  const upper = (t) => t[0].toUpperCase() + t.slice(1);
  const pace = (g, p) => {
    const farm = p.role === "support" ? null : SHOP.farm({ id: p.id, role: p.role, cs: p.cs, minute: g.time / 60 });
    return farm ? (Math.abs(farm.gap) < 5 ? "minion nella media" : `${Math.abs(farm.gap)} minion ${farm.gap > 0 ? "più" : "meno"} del solito`) : "";
  };

  // Il tuo prossimo acquisto: cosa, con che oro, e perche' contro questi nemici.
  function purchase(g, buys, trip, note, facing) {
    const p = g.me;
    const b = p && buys.get(p.id);
    if (!b) return "";
    const foe = g.them.players.find((x) => x.role === p.role && x.id);
    const [best, alt] = b.next;
    const head = [el("h3", { textContent: "Il tuo prossimo acquisto" }),
      el("div", { className: "facing" }, champIcon(p.id), foe ? champIcon(foe.id) : "", el("div", {}, el("b", { textContent: foe ? `${p.name} contro ${foe.name}` : p.name }), el("span", { textContent: upper(pace(g, p) || ROLE_NAME[p.role]) })))];
    if (!best) return el("div", { className: "mine" }, ...head, el("p", { textContent: "Inventario completo." }));
    const f = trip.first;
    if (f) return el("div", { className: "mine" }, ...head,
      el("div", { className: "goal" }, SHOP.item(f.id) ? itemIcon(f.id) : "", el("div", {}, el("b", { textContent: `Parti con ${f.name}` }), el("span", { textContent: f.potions ? `E ${SHOP.sips(f.potions)}, con l'oro che avanza.` : "Costa quasi tutto l'oro che hai." }))),
      el("ul", { className: "why" }, ...f.why.map((t) => el("li", { textContent: upper(t) + "." }))),
      el("p", { className: "fine", textContent: [f.alt && `Oppure ${f.alt.name}.`, `Poi ${best.name}.`].filter(Boolean).join(" ") }), about(facing));
    const wait = Math.ceil((best.left - p.gold) / trip.rate);
    const money = trip.whole ? `Hai già l'oro: ti costa ${R.num(best.left)}.` : `Ti mancano ${R.num(best.left - p.gold)} di oro, circa ${wait === 1 ? "un minuto" : wait + " minuti"} a questo ritmo.`;
    // Tornando adesso: come spendere tutto l'oro che c'e'.
    const cart = [...trip.buy.map((i) => ({ id: i, name: SHOP.item(i)[0] })), ...(trip.ward ? [trip.ward] : [])];
    const then = b.after[0];
    // Cosa cambia contro l'avversario di corsia, anche quando non cambia niente.
    const why = [...(note ? [note] : []), ...SHOP.motives(best, note)];
    return el("div", { className: "mine" }, ...head,
      el("div", { className: "goal" }, itemIcon(best.id), el("div", {}, el("b", { textContent: best.name }), el("span", { textContent: money }))),
      cart.length ? el("p", { className: "cart" }, el("span", { textContent: "Se torni adesso:" }), ...cart.map((x) => el("span", {}, itemIcon(x.id), x.name)), trip.quick ? el("span", {}, "oppure subito", itemIcon(trip.quick.id), trip.quick.name) : "") : "",
      why.length ? el("ul", { className: "why" }, ...why.map((t) => el("li", { textContent: upper(t) + "." }))) : "",
      el("p", { className: "fine", textContent: [alt && `Oppure ${SHOP.option(alt)}.`, b.side && `${SHOP.option(b.side)}.`, then && `Poi ${then.name}.`].filter(Boolean).join(" ") }), about(facing));
  }
  // Chi avete davanti: di cosa vive, le sue statistiche di adesso, chi fa piu' danni.
  const about = (facing) => (facing.length ? el("details", { className: "facts" }, el("summary", { textContent: "Chi avete davanti" }), el("ul", {}, ...facing.map((x) => el("li", {}, el("b", { textContent: x.name }), `: ${x.text}.`)))) : "");

  // Quanto e' avanti in oggetti su chi ha davanti; se e' poco, come va con i minion.
  function versus(g, p) {
    const foe = g.them.players.find((x) => x.role === p.role && x.id);
    const n = foe ? OVER.spent(p) - OVER.spent(foe) : 0;
    return Math.abs(n) < 300 ? pace(g, p) : `${R.num(Math.abs(n))} di oro ${n > 0 ? "avanti a" : "dietro a"} ${foe.name}`;
  }

  // Gli altri quattro, in una riga a testa.
  function mates(g, buys) {
    const row = (p) => {
      const b = buys.get(p.id);
      const [best, alt] = b?.next || [];
      const text = best?.why.length ? upper(best.why[0]) + "." : alt ? `Oppure ${alt.name}.` : "";
      return el("li", {}, champIcon(p.id), el("div", { className: "who" }, el("b", { textContent: p.name }), versus(g, p)),
        best ? itemIcon(best.id) : el("i"), el("div", {}, el("b", { textContent: best ? best.name : b ? "Inventario completo" : "Pochi dati" }), text ? el("span", { textContent: text }) : ""));
    };
    return el("div", { className: "buys" }, el("h3", { textContent: g.me ? "Cosa comprano gli altri" : "Prossimo acquisto" }), el("ul", {}, ...g.us.players.filter((p) => p.id && p.id !== g.me?.id).map(row)));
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

  // I cinque nemici: chi si vede adesso, e degli altri dove e quando l'ultima volta.
  function lastSeen() {
    const list = PANELS.foes();
    return list.length ? el("ul", { className: "five" }, ...list.map((m) => el("li", { className: m.here ? "here" : "" }, champIcon(m.id), el("b", { textContent: m.name }), el("span", { textContent: m.text })))) : "";
  }

  // Dove si e' visto il loro jungler, e tre bottoni per segnarlo al volo.

  function tracker(jungle, wave) {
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
      EYE?.ready() && linked && !demo ? EYE.panel : "", wave ? el("p", { textContent: wave + "." }) : "", demo ? "" : lastSeen(), bar, el("div", { className: "marks" }, el("span", { textContent: "Visto in" }), ...K.PLACE.map((n, i) => press(i, n[0].toUpperCase() + n.slice(1)))));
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
    // I punti lega cambiano qualche secondo dopo la fine.
    if (!demo) setTimeout(PEOPLE.note, 45000);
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
        $("liveBody").querySelector(".choose")?.remove();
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
  const talk = (text, rate) => VOICE.talk(text, { rate });
  // Gli avvistamenti hanno la precedenza sul resto, e sono sempre a voce.
  EYE?.wire({
    tell(text, urgent) { if (!urgent) talk(text); else if (PANELS.on("voice")) VOICE.talk(text, { rate: 1.15, over: true }); },
    changed() { if (!demo && state?.game) render(); },
    moved() { PANELS.tick(); },
    shared(stream) { CLIPS.share(stream); if (!stream) PANELS.tick(); },
    // La finestra in gioco sa leggere la minimappa da sola, senza condividere lo schermo.
    glass: () => ({ can: linked && glass.can, on: wanted && glass.state === "on" }),
    async wake() {
      if (!wanted || glass.state !== "opening") await wantOverlay(true);
      for (let i = 0; i < 40 && wanted && glass.state === "opening"; i++) { await new Promise((r) => setTimeout(r, 250)); await ask(); }
      return wanted && glass.state === "on";
    },
  });
  // La risposta del coach compare subito, senza aspettare la prossima lettura.
  VOICE.wire({ context: () => ctx, changed() { if (!demo && state?.game) inGame(...glassText()); } });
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
    on: "In partita tieni premuto Tab: compaiono i riquadri e, sul tabellone, l'oro speso in oggetti da ognuno. Con Ctrl+Maiusc+H li sposti. Nelle impostazioni video del gioco scegli Senza bordi: a Schermo intero può coprirli.",
    error: "Windows non ha aperto il riquadro. Il motivo è scritto nella finestra nera di Avvia.bat. Puoi riprovare con il bottone.",
  };
  const RISK = " Riot non ha approvato quest'app: il rischio per l'account è di chi gioca.";
  async function ask(body) {
    try {
      const res = await fetch("/overlay", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
      if (res.ok) glass = await res.json();
      if (glass.keys) PANELS.keys(glass.keys);
    } catch { /* programma chiuso: se ne accorge gia' il collegamento */ }
    if (glass.state === "error") wanted = false;
    $("glass").hidden = !glass.can;
    $("align").hidden = !wanted;
    $("overlay").setAttribute("aria-pressed", wanted);
    $("overlay").textContent = wanted ? "Sopra il gioco: acceso" : "Mostra sopra il gioco";
    // Se con Tab non si e' visto niente, prima il motivo.
    const on = glass.state === "on";
    const note = wanted || glass.state === "error" ? ((on && (glass.why || glass.seen)) || NOTE[glass.state] || "") + (on ? RISK : "") : "";
    $("overlayNote").classList.toggle("bad", on && !!glass.why);
    if ($("overlayNote").textContent !== note) $("overlayNote").textContent = note;
    $("overlayNote").hidden = !note;
    EYE?.draw();
    if (glass.state === "opening") setTimeout(ask, 1000);
  }
  function wantOverlay(on) {
    wanted = on;
    shown = "[]";
    try { localStorage.setItem(KEEP, on ? "1" : ""); } catch { /* vale per questa volta */ }
    return ask({ on, setup: PANELS.setup() }).then(() => { if (state?.game) render(); });
  }
  function inGame(blocks, tags = []) {
    const text = JSON.stringify([blocks, tags]);
    if (!wanted || text === shown) return;
    shown = text;
    ask({ blocks, tags });
  }
  // I segnali sulla minimappa cambiano piu' volte al secondo: solo se sono diversi.
  let drawn = "null";
  function onMap(map) {
    const text = JSON.stringify(map);
    if (!wanted || text === drawn) return;
    drawn = text;
    fetch("/overlay", { method: "POST", headers: { "content-type": "application/json" }, body: `{"map":${text}}` }).catch(() => { /* programma chiuso */ });
  }
  $("prefsMore").append(VOICE.settings, CLIPS.settings);
  PANELS.wire({ setup(setup) { if (wanted) ask({ setup }); }, map: onMap });
  PREP.wire(() => { if (state?.select && !demo || demo?.state.select) render(); });
  PEOPLE.wire({ changed() { if (!demo && state && !state.game) render(); } });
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
    stand(show && !s.select && !!s.game);
    // Il riquadro si accende anche prima di giocare: i suoi bottoni stanno dove si guarda.
    const place = $(show && !demo ? "glassLive" : "glassHome");
    if ($("glass").parentNode !== place) place.append($("glass"));
    $("demoTag").hidden = $("stopDemo").hidden = !demo;
    renderLink();
    if (!s?.select) window.EloSerious.feed(null);
    if (!s?.game) EYE?.game(null);
    if (!s?.game) { graph = { key: "", node: "" }; ctx = null; gold = []; VOICE.clear(); }
    // Scouting: dalla selezione alla fine della partita, mai fuori.
    PEOPLE.follow(!demo && linked && !!state && (!!state.select || IN_GAME.test(state.phase)) && !over);
    if (!state?.game) { PANELS.game(null); CLIPS.game(null); inGame(OVER.blocks({ plan: IN_GAME.test(state?.phase || "") && !over ? opening() : null, foes: IN_GAME.test(state?.phase || "") ? PEOPLE.headline() : [] })); }
    if (!show) return;
    if (!demo && (s.select || /^(Lobby|Matchmaking|ReadyCheck)$/.test(s.phase))) match = null;
    if (!demo && /^(Lobby|Matchmaking|ReadyCheck|None)$/.test(s.phase)) picked = null;
    if (s.select) { over = false; ended = ""; if (serious()) followDraft(s.select); else renderSelect(s.select); } else if (s.game) renderGame(s.game);
    else if (!over) { title("Partita in caricamento", "I consigli partono appena il gioco risponde."); $("liveBody").replaceChildren(); loading(); }
    if (/^(Lobby|Matchmaking|ReadyCheck)$/.test(s.phase)) { over = false; $("vivo").hidden = true; stand(false); }
  }

  // Durante la partita il pannello sta in cima a tutto, sopra anche al titolo:
  // con un alt-tab si legge subito. Finita la partita torna al suo posto.
  function stand(top) {
    if (document.body.classList.contains("ingame") === top) return;
    document.body.classList.toggle("ingame", top);
    if (top) { document.querySelector(".bar").before($("vivo")); scrollTo(0, 0); } else { document.querySelector("main").prepend($("vivo")); $("liveOdds").hidden = true; document.title = NAME; }
  }

  function renderLink() {
    // Sempre in vista, per capire al volo a che punto e' il collegamento.
    const chip = $("linkChip");
    const game = IN_GAME.test(state?.phase || "");
    chip.textContent = !linked ? "Non collegato al gioco" : state?.game ? "In partita" : game ? "Partita trovata, il gioco non risponde ancora" : state?.select ? "Selezione in corso" : state?.client ? "Client collegato" : "Aspetto il client di LoL";
    chip.className = "linkchip" + (!linked ? "" : state?.game || state?.client ? " on" : " wait");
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
    gold = [];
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
  $("linkChip").onclick = () => $("collega").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  $("demo").onclick = startDemo;
  $("stopDemo").onclick = stopDemo;

  /* ---------- collegamento ---------- */

  async function link() {
    if (!/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
    const hello = await (await fetch("/live/hello")).json();
    if (hello.app !== "elo-rip-dur1") return;
    linked = true;
    $("cerca").hidden = false;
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
    feed.addEventListener("coach", (e) => VOICE.coach(e.data === "1"));
    feed.addEventListener("risposta", (e) => VOICE.heard(JSON.parse(e.data)));
    feed.addEventListener("riquadro", (e) => { PANELS.deed(e.data); VOICE.deed(e.data); });
    feed.addEventListener("bot", (e) => { bot = e.data === "1"; showBot(); });
    // Anche dopo che il programma e' stato chiuso e riaperto.
    feed.onopen = () => { linked = true; renderLink(); if (wanted) wantOverlay(true); };
    feed.onerror = () => { $("linkState").textContent = "Il programma si è chiuso: riapri Avvia.bat e mi ricollego da solo."; $("linkChip").textContent = "Programma chiuso: riapri Avvia.bat"; $("linkChip").className = "linkchip"; };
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
