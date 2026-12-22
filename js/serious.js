/*
 * Modalita' seria: la draft sul tavolo. Si riempie da sola dal client mentre
 * la selezione va avanti (live.js chiama `feed`), oppure a mano.
 */
{
  const { $, el, icon, champIcon, champs, ROLE_NAME, current, lineup, nameOf, champOf, serious, onTeam, setResult,
    learn, knowOf, known, players, places, blankDesk, newDesk, setGuest, refresh, renamed, copyTeam } = window.EloApp;
  const { duel, forecast, split, find, past, practice, it, pc, points } = window.EloPlan;
  const C = window.EloComp;
  const A = window.EloAdvisor;
  const S = window.EloStats;
  const ROLES = C.ROLES;

  // Il posto che si sta scegliendo: noi, loro, o un ban.
  let target = { side: "us", role: "top" };
  let more = false;
  // Quello che dice il client in questo momento, null se non c'e' una selezione.
  let live = null;

  const foes = (g) => ROLES.map((role, i) => ({ role, id: g.foes[i] })).filter((s) => s.id);
  const slotOf = (g, role) => g.slots.find((s) => s.role === role);
  const held = (g, t) => (t.side === "us" ? slotOf(g, t.role).champ : t.side === "them" ? g.foes[ROLES.indexOf(t.role)] : "");
  const same = (a, b) => a.side === b.side && a.role === b.role;

  // Un nostro campione di cui il client non ha detto il ruolo.
  const guessed = (id) => !!id && !!live?.sel.us.some((s) => !s.role && champOf(s.champ) === id);

  /* ---------- modifiche a mano ---------- */

  // Dopo una scelta si passa al prossimo posto vuoto della stessa parte, poi all'altra.
  function next(g) {
    const empty = (side) => ROLES.map((role) => ({ side, role })).find((t) => !held(g, t));
    const other = target.side === "us" ? "them" : "us";
    return empty(target.side) || empty(other) || target;
  }
  function put(t, id) {
    const g = current();
    if (t.side === "ban") g.bans = g.bans.includes(id) ? g.bans.filter((x) => x !== id) : [...g.bans, id].slice(0, 10);
    else {
      // Se e' gia' in un altro posto della stessa parte, i due si scambiano.
      const old = held(g, t);
      const twin = ROLES.find((role) => id && role !== t.role && held(g, { side: t.side, role }) === id);
      const set = (role, value) => { if (t.side === "us") slotOf(g, role).champ = value; else g.foes[ROLES.indexOf(role)] = value; };
      set(t.role, id);
      if (twin) set(twin, old);
      if (t.side === "them" && live) live.sorted = true;
      // Un vostro campione spostato di ruolo a mano: il client non l'aveva detto.
      if (t.side === "us" && guessed(id)) live.moved = live.again = true;
      if (id && !live) target = next(g);
    }
    $("pickSearch").value = "";
    more = false;
    // Chi stava in quel posto si risistema subito.
    if (live?.again) { live.again = false; feed(live.sel); } else refresh();
  }
  function aim(t) {
    target = t;
    more = false;
    $("pickSearch").value = "";
    render();
    // Sul telefono la lista sta piu' in basso: ci si arriva da soli.
    if (matchMedia("(max-width: 900px)").matches) $("picker").scrollIntoView({ block: "start" });
  }

  /* ---------- posti ---------- */

  function seat(g, side, role) {
    const id = held(g, { side, role });
    const s = side === "us" ? slotOf(g, role) : null;
    const note = side === "them" ? ROLE_NAME[role] : [nameOf(s), id && live ? (s.locked ? "preso" : "non ancora confermato") : ""].filter(Boolean).join(", ");
    const b = el("button", { type: "button", className: "seat", onclick: () => aim({ side, role }) },
      icon("r-" + role), id ? champIcon(id) : el("i", { className: "ico blank" }),
      el("span", {}, el("b", { textContent: id ? champs.get(id).name : "Da scegliere" }), note));
    b.setAttribute("aria-pressed", same(target, { side, role }));
    const li = el("li", {}, b);
    li.className = [id ? "" : "soft", live?.turn.some((t) => t.side === side && t.role === role) ? "now" : ""].join(" ").trim();
    return li;
  }

  /* ---------- cosa prendere ---------- */

  function reasons(p, role) {
    const mix = p.why.filter((w) => w.kind === "comp" && /^Troppi danni/.test(w.text));
    const list = p.why.filter((w) => !mix.includes(w));
    if (mix.length) {
      const e = mix.reduce((s, w) => s + w.e, 0);
      if (Math.abs(e) >= 0.02) list.push({ e, kind: "mix" });
    }
    const name = (id) => champs.get(id).name;
    const say = {
      champ: () => `vince il ${pc(p.wr ?? 0.5)} in ${ROLE_NAME[role]}`,
      lane: (w) => `in corsia contro ${name(w.id)}`,
      foe: (w) => `contro ${name(w.id)}`,
      mate: (w) => `con ${name(w.id)}`,
      mix: (w) => (w.e > 0 ? "danni più misti" : "danni troppo simili"),
      comp: (w) => w.text[0].toLowerCase() + w.text.slice(1),
      know: (w) => ["mai usato", "usato ogni tanto", "usato spesso"][w.text],
    };
    return list.sort((a, b) => Math.abs(b.e) - Math.abs(a.e)).slice(0, 3)
      .map((w) => el("em", { className: w.e > 0 ? "up" : "down" }, el("b", { textContent: points(w.e) }), " " + say[w.kind](w)));
  }

  function options(g) {
    const t = target;
    const others = [...g.bans, ...g.slots.map((s) => s.champ), ...g.foes].filter((id) => id && id !== held(g, t));
    if (t.side === "us") {
      const pid = slotOf(g, t.role).pid;
      const list = A.picks({ S, champs, role: t.role, us: lineup(g), them: foes(g), gone: g.bans, know: (id) => knowOf(pid, id), practice, past: past(g) });
      return list.map((p) => ({ id: p.id, usual: p.usual, value: pc(p.p), note: reasons(p, t.role) }));
    }
    if (t.side === "them") {
      return A.likely({ S, champs, role: t.role, gone: others }).map((c) => ({
        id: c.id, usual: c.seen > 0.004, value: c.wr ? pc(c.wr) : "n.d.", note: [`preso in ${pc(c.seen * 2).replace("%", "")} partite su 100`],
      }));
    }
    return A.bans({ S, champs, us: lineup(g), them: foes(g), gone: g.bans }).map((b) => ({
      id: b.id, usual: true, value: points(-b.cost), note: [`c'è in ${pc(b.seen * 2, 0).replace("%", "")} partite su 100, di solito ${ROLE_NAME[b.role]}`],
    }));
  }

  function renderPicker(g) {
    const t = target;
    const id = held(g, t);
    const who = t.side === "us" ? nameOf(slotOf(g, t.role)) : "";
    $("pickTitle").textContent = t.side === "ban" ? "Cosa bannare" : t.side === "us" ? `${ROLE_NAME[t.role]}: ${who}` : `${ROLE_NAME[t.role]} nemico`;
    $("pickNote").textContent = t.side === "ban" ? "In cima chi vi toglierebbe più punti, contando anche quanto spesso lo prendono."
      : t.side === "us" ? `Percentuale di vittoria se ${who} gioca quel campione.`
      : "I più giocati, con quanto vincono in quel ruolo.";
    if (live && t.side === "us") $("pickNote").textContent += " Qui si prova soltanto: la scelta vera si fa nel client.";
    if (t.side === "us" && guessed(id)) $("pickNote").textContent = `Il client non dice i ruoli: li ricavo dai campioni. Se ${champs.get(id).name} gioca altrove, toglietelo da qui e sceglietelo nel posto giusto.`;
    $("pickClear").hidden = !id;
    $("pickClear").textContent = id ? `Togli ${champs.get(id).name}` : "";
    $("pickClear").onclick = () => put(t, "");

    const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const q = flat($("pickSearch").value);
    const all = options(g).filter((o) => (q ? flat(champs.get(o.id).name).includes(q) : o.usual));
    const list = all.slice(0, more ? 40 : 7);
    $("pickMore").hidden = more || all.length <= list.length;
    $("pickList").replaceChildren(...list.map((o) => {
      const b = el("button", { type: "button", onclick: () => put(t, o.id) }, champIcon(o.id),
        el("span", {}, el("b", { className: "name", textContent: champs.get(o.id).name }), el("span", { className: "why" }, ...o.note)),
        el("strong", { textContent: o.value }));
      b.setAttribute("aria-pressed", o.id === id);
      return el("li", {}, b);
    }), ...(list.length ? [] : [el("li", { className: "fine", textContent: "Nessun campione con questo nome, o è già preso." })]));
  }

  /* ---------- pannello ---------- */

  function render() {
    if (!serious()) return;
    const g = current();
    $("deskHead").hidden = !!live;
    $("deskEnd").hidden = !!live || !g.slots.some((s) => s.champ);
    $("deskLine").textContent = "Toccate un posto e scegliete dalla lista: ogni scelta rifà i conti. Con l'app aperta da Avvia.bat si riempie da sola dal client, ban compresi.";
    $("deskUs").replaceChildren(...ROLES.map((r) => seat(g, "us", r)));
    $("deskThem").replaceChildren(...ROLES.map((r) => seat(g, "them", r)));
    $("banSeat").setAttribute("aria-pressed", target.side === "ban");
    $("deskBans").replaceChildren(...g.bans.map((id) => {
      const b = el("button", { type: "button", onclick: () => put({ side: "ban" }, id) }, champIcon(id));
      b.setAttribute("aria-label", `Togli ${champs.get(id).name} dai ban`);
      b.title = champs.get(id).name;
      return b;
    }), ...(g.bans.length ? [] : [el("span", { className: "fine", textContent: "Ancora nessuno." })]));
    renderPicker(g);

    const us = C.analyze(lineup(g), champs);
    const them = C.analyze(foes(g), champs);
    $("splitUs").replaceChildren(us ? split(us.phys) : "");
    $("splitThem").replaceChildren(them ? split(them.phys) : "");
    $("deskOdds").replaceChildren(!us ? "" : them ? duel(us, them, g) : forecast(us.team, [], g));
    $("deskWin").setAttribute("aria-pressed", g.result === "W");
    $("deskLoss").setAttribute("aria-pressed", g.result === "L");
  }

  $("banSeat").onclick = () => aim({ side: "ban" });
  $("pickSearch").oninput = () => renderPicker(current());
  $("pickSearch").onkeydown = (e) => { if (e.key === "Enter") $("pickList").querySelector("button")?.click(); };
  $("pickMore").onclick = () => { more = true; renderPicker(current()); };
  $("newDesk").onclick = () => { target = { side: "us", role: "top" }; newDesk(); };
  $("copyDesk").onclick = () => copyTeam($("copyDesk"));
  for (const [id, r] of [["deskWin", "W"], ["deskLoss", "L"]]) $(id).onclick = () => { const g = current(); setResult(g, g.result === r ? "" : r); };

  /* ---------- dal client ---------- */

  const flatName = (s) => (s || "").split("#")[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

  /*
   * sel: la selezione in corso (vedi companion/server.mjs), null quando finisce.
   * Restituisce cosa dire in testata e il consiglio da leggere ad alta voce.
   */
  function feed(sel, demo = false) {
    if (!sel) {
      if (!live) return null;
      live = null;
      refresh();
      return null;
    }
    if (!live) {
      if (demo) setGuest(blankDesk()); else newDesk();
      live = { sorted: false, moved: false, again: false, sel: null, turn: [], turnKey: "" };
    }
    const g = current();

    // Noi: ogni posto al suo ruolo. Se il client non lo dice si guarda il campione,
    // a meno che non l'abbiate gia' messo a posto voi.
    live.sel = sel;
    const byHand = (id) => (live.moved && g.slots.find((s) => id && s.champ === id)?.role) || "";
    const seats = sel.us.map((s) => { const id = champOf(s.champ); return { id, role: s.role || byHand(id) }; });
    const mine = new Map();
    C.seatRoles(seats, champs, A.likes(S)).forEach((role, i) => { if (role) mine.set(role, sel.us[i]); });
    // Se il client dice chi e' seduto dove, i nomi si spostano di conseguenza.
    const left = new Set(players.map((p) => p.id));
    const who = {};
    for (const [role, s] of mine) {
      const p = players.find((x) => left.has(x.id) && flatName(x.name) && flatName(x.name) === flatName(s.name));
      if (p) { who[role] = p.id; left.delete(p.id); }
    }
    ROLES.forEach((role, i) => { if (!who[role] && left.has(places()[i])) { who[role] = places()[i]; left.delete(places()[i]); } });
    for (const role of ROLES) if (!who[role]) { who[role] = [...left][0]; left.delete(who[role]); }
    g.slots = ROLES.map((role) => ({ role, pid: who[role], name: "", champ: champOf(mine.get(role)?.champ), locked: !!mine.get(role)?.locked, out: [] }));

    // Loro: si dispongono nei ruoli dove quei campioni si giocano di solito,
    // a meno che non li abbiate gia' messi a posto voi.
    const theirs = sel.them.map((s) => champOf(s.champ)).filter(Boolean);
    const sat = g.foes.filter((id) => theirs.includes(id));
    if (!live.sorted) {
      const guess = C.guessRoles(theirs, champs, A.likes(S));
      g.foes = ROLES.map((role) => guess.find((s) => s.role === role)?.id || "");
    } else {
      g.foes = g.foes.map((id) => (theirs.includes(id) ? id : ""));
      for (const id of theirs) if (!sat.includes(id)) {
        const spots = ROLES.filter((_, i) => !g.foes[i]).sort((a, b) => A.share(S, id, b) - A.share(S, id, a));
        if (spots.length) g.foes[ROLES.indexOf(spots[0])] = id;
      }
    }
    g.bans = [...new Set([...sel.bans.us, ...sel.bans.them].map(champOf).filter(Boolean))];

    // A chi tocca.
    const seatRole = (cell) => [...mine].find(([, s]) => s.cell === cell)?.[0];
    live.turn = (sel.turn || []).map((t) => ({ side: seatRole(t.cell) ? "us" : "them", role: seatRole(t.cell) || "", type: t.type }));
    const ours = live.turn.filter((t) => t.side === "us");
    const key = JSON.stringify(live.turn);
    const fresh = key !== live.turnKey;
    live.turnKey = key;
    if (fresh && ours.length) target = ours[0].type === "ban" ? { side: "ban" } : { side: "us", role: ours[0].role };
    refresh();

    const names = (list) => C.names(list.map((id) => champs.get(id)));
    const top = () => options(g).filter((o) => o.usual).slice(0, 3).map((o) => o.id);
    if (!ours.length) {
      const done = g.slots.every((s) => s.locked) && theirs.length === 5;
      return { line: done ? "Draft completa: sotto trovate come giocarla." : live.turn.length ? "Tocca a loro." : "Aspetto la prossima mossa.", tip: null };
    }
    const best = top();
    if (ours[0].type === "ban") return { line: "Fase dei ban: in lista chi vi costa di più.", tip: fresh ? { id: "ban" + key, weight: 60, title: "Ban", options: [names(best)] } : null };
    const turn = ours.map((t) => `${nameOf(slotOf(g, t.role))} (${ROLE_NAME[t.role]})`);
    return {
      line: `Tocca a ${turn.join(" e ")}. Le scelte migliori: ${names(best)}.`,
      tip: fresh ? { id: "pick" + key, weight: 60, title: `Tocca a ${nameOf(slotOf(g, ours[0].role))}`, options: [`Le scelte migliori sono ${names(best)}`] } : null,
    };
  }

  /* ---------- chi sa usare cosa ---------- */

  function renderPools() {
    if (!serious()) return;
    const gap = it((practice[2] - practice[0]) * 25, 1);
    $("poolsText").textContent = `Chi gioca un campione che usa spesso vince ${gap} punti in più di chi lo prova quasi da zero: conta quanto la scelta giusta. Segnate almeno tre campioni a testa e i consigli partono da lì.`;
    $("pools").replaceChildren(...ROLES.map((role, i) => {
      const p = players.find((x) => x.id === places()[i]);
      const name = el("input", { type: "text", value: p.name, maxLength: 24, autocomplete: "off" });
      name.setAttribute("aria-label", `Nome di chi gioca ${ROLE_NAME[role]}`);
      name.onchange = () => { p.name = name.value.trim() || p.name; refresh(); renamed(); renderPools(); };
      const lane = el("select", {}, ...ROLES.map((r) => new Option(ROLE_NAME[r], r)));
      lane.value = role;
      lane.setAttribute("aria-label", `Ruolo di ${p.name}`);
      lane.onchange = () => {
        const k = ROLES.indexOf(lane.value);
        const list = places();
        [list[i], list[k]] = [list[k], list[i]];
        const g = current();
        if (!live) g.slots.forEach((s) => { s.pid = list[ROLES.indexOf(s.role)]; });
        refresh();
        renderPools();
      };
      const chips = Object.entries(known(p.id)).filter(([id, v]) => v > 0 && champs.has(id)).sort((a, b) => b[1] - a[1]).map(([id, v]) => {
        const swap = el("button", { type: "button", onclick: () => { learn(p.id, id, 3 - v); refresh(); renderPools(); } }, champIcon(id),
          el("span", {}, el("b", { textContent: champs.get(id).name }), v === 2 ? "spesso" : "ogni tanto"));
        swap.setAttribute("aria-label", `${champs.get(id).name}: ${v === 2 ? "lo usa spesso, passa a ogni tanto" : "lo usa ogni tanto, passa a spesso"}`);
        const drop = el("button", { type: "button", className: "x", textContent: "×", onclick: () => { learn(p.id, id, undefined); refresh(); renderPools(); } });
        drop.setAttribute("aria-label", `Togli ${champs.get(id).name}`);
        return el("div", { className: v === 2 ? "chip often" : "chip" }, swap, drop);
      });
      const add = el("input", { type: "text", placeholder: "Aggiungi un campione", autocomplete: "off", spellcheck: false });
      add.setAttribute("list", "champNames");
      add.setAttribute("aria-label", `Aggiungi un campione a ${p.name}`);
      add.onchange = () => {
        const id = find(add.value);
        add.classList.toggle("bad", !!add.value.trim() && !id);
        if (!id) return;
        learn(p.id, id, 2);
        refresh();
        renderPools();
        $("pools").children[i].querySelector("input[list]").focus();
      };
      return el("li", {}, name, lane, el("div", { className: "chips" }, ...chips, add));
    }));
  }

  $("champNames").append(...[...champs.values()].map((c) => el("option", { value: c.name })));
  let shown = false;
  window.EloSerious = { feed };
  onTeam(() => {
    render();
    // La lista si rifa' solo entrando nella modalita': altrimenti ruberebbe il cursore.
    if (serious() && !shown) renderPools();
    shown = serious();
  });
}
