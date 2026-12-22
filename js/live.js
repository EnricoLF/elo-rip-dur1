/*
 * Parte dal vivo. I dati arrivano da companion/server.mjs, quando la pagina e'
 * aperta da li', oppure dalla partita finta di demo.js.
 */
{
  const { $, el, icon, champIcon, itemIcon, champs, ROLE_NAME, current, lineup, nameOf, save, setResult, replace, isBusy, champOf, onTeam, serious, setGuest, refresh } = window.EloApp;
  const { duel, odds, split } = window.EloPlan;
  const O = window.EloOdds;
  const C = window.EloComp;
  const K = window.EloCoach;
  const SHOP = window.EloShop;
  const EYE = window.EloSight;
  const L = window.EloBoard;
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
    for (const s of [...free]) { const r = rows.find((x) => !x.seat); if (r) sit(r, s); }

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
    const { state: lead, tips } = K.advise(g, us, them, chance, { stake: L.stake, jungle, shop: g.me && buys.get(g.me.id) });
    if (g.result) finish(g);
    title(g.result ? (g.result === "W" ? "Vittoria" : "Sconfitta") : lead.text, ended || us.style?.line || "", K.mmss(g.time));
    const row = (label, a, b) => {
      const tr = el("tr", {}, el("td", { textContent: num(a) }), el("th", { textContent: label }), el("td", { textContent: num(b) }));
      tr.className = a > b ? "up" : a < b ? "down" : "";
      return tr;
    };
    const first = tips[0];
    const card = (t) => el("li", {}, el("h3", { textContent: t.title }), el("ul", {}, ...t.options.map((o) => el("li", { textContent: o }))));
    const score = el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Voi" }), el("td"), el("th", { textContent: "Loro" }))),
      el("tbody", {}, row("Uccisioni", g.us.kills, g.them.kills), row("Torri", g.us.towers, g.them.towers), row("Draghi", g.us.dragons, g.them.dragons),
        row("Livello medio", Math.round(g.us.level * 10) / 10, Math.round(g.them.level * 10) / 10), row("Minion", g.us.cs, g.them.cs)));
    $("liveOdds").hidden = !!g.result || g.time < 180;
    $("liveOdds").replaceChildren(el("strong", { textContent: Math.round(chance * 100) + "%" }), el("span", { textContent: "di vittorie da una situazione così" }));
    // Un colpo d'occhio: cosa fare, cosa comprare, dov'e' il loro jungler. Il resto sotto.
    $("liveBody").replaceChildren(
      g.result ? "" : el("div", { className: "glance" },
        el("ul", { className: "tips" }, ...tips.map(card)),
        purchase(g, buys),
        jungle ? tracker(jungle) : g.rift && EYE?.can && linked && !demo ? el("div", { className: "tracker" }, el("h3", { textContent: "Minimappa" }), EYE.panel) : ""),
      el("div", { className: "match" }, g.result ? "" : mates(g, buys),
        el("div", {}, score, draft ? el("p", { className: "fine", textContent: `La draft dava ${Math.round(draft.p * 100)}%. Danni fisici: voi ${Math.round(us.phys * 100)}%, loro ${Math.round(them.phys * 100)}%.` }) : "")));
    // Si legge anche dalla barra delle applicazioni, senza aprire la pagina.
    document.title = g.result ? NAME : `${first.title} | ${K.mmss(g.time)}`;
    if (!g.result && first) speak(first);
  }

  const upper = (t) => t[0].toUpperCase() + t.slice(1);
  const pace = (g, p) => {
    const farm = p.role === "support" ? null : SHOP.farm({ id: p.id, role: p.role, cs: p.cs, minute: g.time / 60 });
    return farm ? (Math.abs(farm.gap) < 5 ? "minion nella media" : `${Math.abs(farm.gap)} minion ${farm.gap > 0 ? "più" : "meno"} del solito`) : "";
  };

  // Il tuo prossimo acquisto: cosa, con che oro, e perche' contro questi nemici.
  function purchase(g, buys) {
    const p = g.me;
    const b = p && buys.get(p.id);
    if (!b) return "";
    const foe = g.them.players.find((x) => x.role === p.role && x.id);
    const [best, alt] = b.next;
    const head = [el("h3", { textContent: "Il tuo prossimo acquisto" }),
      el("div", { className: "facing" }, champIcon(p.id), foe ? champIcon(foe.id) : "", el("div", {}, el("b", { textContent: foe ? `${p.name} contro ${foe.name}` : p.name }), el("span", { textContent: upper(pace(g, p) || ROLE_NAME[p.role]) })))];
    if (!best) return el("div", { className: "mine" }, ...head, el("p", { textContent: "Inventario completo." }));
    const cart = SHOP.basket(best.id, p.items, p.gold);
    const wait = Math.ceil((best.left - p.gold) / SHOP.income({ role: p.role, cs: p.cs, minute: g.time / 60 }));
    const money = cart.whole ? `Hai già l'oro: ti costa ${best.left}.` : `Ti mancano ${best.left - p.gold} di oro, circa ${wait === 1 ? "un minuto" : wait + " minuti"}.`;
    const then = b.after[0];
    // Cosa cambia contro l'avversario di corsia, anche quando non cambia niente.
    const why = best.shift && !best.why.some((t) => t.startsWith("contro ")) ? [...best.why, best.shift] : best.why;
    return el("div", { className: "mine" }, ...head,
      el("div", { className: "goal" }, itemIcon(best.id), el("div", {}, el("b", { textContent: best.name }), el("span", { textContent: money }))),
      cart.buy.length && !cart.whole ? el("p", { className: "cart" }, el("span", { textContent: "Se torni adesso:" }), ...cart.buy.map((i) => el("span", {}, itemIcon(i), SHOP.item(i)[0]))) : "",
      why.length ? el("ul", { className: "why" }, ...why.map((t) => el("li", { textContent: upper(t) + "." }))) : "",
      el("p", { className: "fine", textContent: [alt && `Oppure ${alt.name}.`, then && `Poi ${then.name}.`].filter(Boolean).join(" ") }));
  }

  // Gli altri quattro, in una riga a testa.
  function mates(g, buys) {
    const row = (p) => {
      const b = buys.get(p.id);
      const [best, alt] = b?.next || [];
      const text = best?.why.length ? upper(best.why[0]) + "." : alt ? `Oppure ${alt.name}.` : "";
      return el("li", {}, champIcon(p.id), el("div", { className: "who" }, el("b", { textContent: p.name }), pace(g, p)),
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

  // Dove si e' visto il loro jungler, e tre bottoni per segnarlo al volo.
  function tracker({ p, spot, ago, odds, place }) {
    const pct = (v) => Math.round(v * 100) + "%";
    const text = p.dead ? `A terra per ${Math.round(p.back)} secondi.`
      : !spot ? "Non ancora visto."
      : spot.eye ? (EYE.now() ? `Visibile adesso: ${spot.say}.` : `Visto ${ago < 60 ? `${Math.round(ago)} secondi` : K.mmss(ago)} fa: ${spot.say}.`)
      : `Visto in ${place} ${ago < 60 ? `${Math.round(ago)} secondi` : K.mmss(ago)} fa, ${spot.how}.`;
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

  // A fine partita il risultato si segna da solo, se la squadra era quella estratta.
  function finish(g) {
    if (over) return;
    over = true;
    ended = "";
    const mine = current();
    if (demo || !mine) return;
    const ids = g.us.players.map((p) => p.id);
    if (mine.slots.filter((s) => ids.includes(s.champ)).length < Math.min(3, mine.slots.length)) return;
    if (!mine.result) setResult(mine, g.result);
    ended = "Risultato segnato nel registro.";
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
    $("demoTag").hidden = $("stopDemo").hidden = !demo;
    renderLink();
    if (!s?.select) window.EloSerious.feed(null);
    if (!s?.game) EYE?.game(null);
    if (!show) return;
    if (s.select) { over = false; ended = ""; if (serious()) followDraft(s.select); else renderSelect(s.select); } else if (s.game) renderGame(s.game);
    else if (!over) { title("Partita in caricamento", "I consigli partono appena il gioco risponde."); $("liveBody").replaceChildren(); }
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
    renderLink();
    const feed = new EventSource("/live");
    feed.onmessage = (e) => { state = JSON.parse(e.data); if (!demo) render(); else renderLink(); };
    feed.onopen = () => { linked = true; renderLink(); };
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
