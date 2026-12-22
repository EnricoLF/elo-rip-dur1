/*
 * Parte dal vivo. I dati arrivano da companion/server.mjs, quando la pagina e'
 * aperta da li', oppure dalla partita finta di demo.js.
 */
{
  const { $, el, icon, champIcon, champs, ROLE_NAME, current, lineup, nameOf, save, setResult, replace, isBusy, champOf, onTeam } = window.EloApp;
  const { duel, split } = window.EloPlan;
  const C = window.EloComp;
  const K = window.EloCoach;

  let linked = false;
  let state = null;
  let demo = null;
  let ended = "";
  let over = false;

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
    const foes = C.guessRoles(theirs, champs);
    return { rows, foes, gone, bans: { us: sel.bans.us.map(champOf), them: sel.bans.them.map(champOf) } };
  }

  function pickRow(role, id, title, sub, extra) {
    return el("li", {}, icon("r-" + role), id ? champIcon(id) : el("i", { className: "ico blank" }),
      el("div", {}, el("b", { textContent: title }), el("span", { textContent: sub })), extra || "");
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
    const { state: lead, tips } = K.advise(g, us, them);
    if (g.result) finish(g);
    title(g.result ? (g.result === "W" ? "Vittoria" : "Sconfitta") : lead.text, ended || us.style?.line || "", K.mmss(g.time));
    const row = (label, a, b) => {
      const tr = el("tr", {}, el("td", { textContent: num(a) }), el("th", { textContent: label }), el("td", { textContent: num(b) }));
      tr.className = a > b ? "up" : a < b ? "down" : "";
      return tr;
    };
    const first = tips[0];
    const card = (t) => el("li", {}, el("h3", { textContent: t.title }), el("ul", {}, ...t.options.map((o) => el("li", { textContent: o }))));
    $("liveBody").replaceChildren(el("div", { className: "match" },
      g.result ? el("div") : el("ul", { className: "tips" }, ...tips.map(card)),
      el("div", {},
        el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Voi" }), el("td"), el("th", { textContent: "Loro" }))),
          el("tbody", {}, row("Uccisioni", g.us.kills, g.them.kills), row("Torri", g.us.towers, g.them.towers), row("Draghi", g.us.dragons, g.them.dragons),
            row("Livello medio", Math.round(g.us.level * 10) / 10, Math.round(g.them.level * 10) / 10), row("Minion", g.us.cs, g.them.cs))),
        us && them ? el("p", { className: "fine", textContent: `La draft dava ${C.estimate(us, them).pct}%. Danni fisici: voi ${Math.round(us.phys * 100)}%, loro ${Math.round(them.phys * 100)}%.` }) : "")));
    if (!g.result && first) speak(first);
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
  function talk(text) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "it-IT";
    u.voice = synth.getVoices().find((v) => v.lang.startsWith("it")) || null;
    synth.speak(u);
  }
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

  function render() {
    const s = demo ? demo.state : state;
    const show = !!s && (s.select || s.game || (s.phase && /^(GameStart|InProgress)$/.test(s.phase)) || over);
    $("vivo").hidden = !show;
    $("demoTag").hidden = $("stopDemo").hidden = !demo;
    renderLink();
    if (!show) return;
    if (s.select) { over = false; ended = ""; renderSelect(s.select); } else if (s.game) renderGame(s.game);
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
    const drawn = g ? g.slots.map((s) => ({ role: s.role, id: s.champ, name: nameOf(s) })) : [];
    const spare = roll(drawn.map((s) => s.id));
    const us = C.ROLES.map((r, i) => drawn.find((s) => s.role === r) || spare[i]);
    const them = roll([...us, ...spare].map((s) => s.id));
    const busyIds = new Set([...us, ...them].map((s) => s.id));
    const bans = D.shuffle(list.filter((c) => !busyIds.has(c.id))).slice(0, 10).map((c) => c.id);
    const keys = Object.fromEntries(Object.entries(window.EloDdragon.keys).map(([k, id]) => [id, +k]));
    const frames = window.EloDemo.script({ us, them, champs, keyOf: (id) => keys[id] || 0, bans });
    over = false;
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
    const feed = new EventSource("/live");
    feed.onmessage = (e) => { state = JSON.parse(e.data); if (!demo) render(); else renderLink(); };
    feed.onopen = () => { linked = true; renderLink(); };
    feed.onerror = () => { $("linkState").textContent = "Il programma si è chiuso: riapri Avvia.bat e mi ricollego da solo."; };
  }
  link().catch(() => { /* pagina aperta senza il programma: resta la guida */ });
  onTeam(() => { if (state?.select && !demo) render(); });
  renderLink();
}
