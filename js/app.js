/* Interfaccia: stato, portali, animazioni e pannelli. */
{
  const { CHAMPIONS, inferRoles } = window.EloChampions;
  const D = window.EloDraft;
  const FX = window.EloAudio;
  const DD = window.EloDdragon;
  const CDN = "https://ddragon.leagueoflegends.com";

  const ROLE_NAME = { top: "Top", jungle: "Jungle", mid: "Mid", adc: "ADC", support: "Support" };
  const TEAM = ["durone the real", "salvone bwc", "gianluc1 brontol1", "egopeng", "mattone mollone"];

  // Tempi in millisecondi. `fake` e' la probabilita' della finta: il rullo si
  // ferma sul campione sbagliato e poi scatta di uno.
  const PACE = {
    rapido: { rolesFirst: 500, rolesGap: 180, reel: 1100, last: 1500, cells: 18, pause: 80, fake: 0 },
    normale: { rolesFirst: 1300, rolesGap: 520, reel: 2300, last: 3800, cells: 32, pause: 350, fake: 0.2 },
    infarto: { rolesFirst: 2200, rolesGap: 1100, reel: 4800, last: 8000, cells: 56, pause: 700, fake: 0.45 },
  };

  const DARES = [
    "Il primo che muore offre il caffè a tutti.",
    "Vietato pingare i punti interrogativi fino al minuto 15.",
    "Al primo drago si balla tutti e cinque dentro la fossa.",
    "Fino al minuto 10 le call le fa solo il support.",
    "Ogni uccisione va raccontata in vocale da telecronista.",
    "Chi dice \"gap\" tace per due minuti.",
    "Il top deve arrivare in bot almeno una volta prima del minuto 12.",
    "Una ward di controllo a testa prima di ogni oggetto completo.",
    "Niente resa: si gioca fino al Nexus.",
    "Chi ha meno minion al minuto 15 sceglie la penitenza della prossima.",
    "Il jungler decide il primo oggetto del mid.",
    "Chi ruba un buff al jungler chiede scusa in vocale, con sentimento.",
    "Flash sul tasto opposto al solito, per tutti.",
    "Se muore l'ADC in corsia, è colpa del top. Per regolamento.",
    "Barone solo dopo votazione: servono tre sì.",
    "Ogni morte va giustificata in meno di cinque secondi.",
    "Il mid deve complimentarsi con chiunque faccia un'assistenza.",
    "La prima torre si festeggia con l'emote, tutti insieme.",
    "Chi manca la Punizione su un obiettivo canta il ritornello scelto dagli altri.",
    "Il support può chiedere un'uccisione in regalo: una sola, ma va concessa.",
    "Per tutta la partita ci si chiama con il nome del campione.",
    "Nessuno torna in base da solo prima del minuto 8.",
    "Chi finisce con più morti offre il prossimo giro.",
    "Al minuto 20 tutti dicono una cosa bella del proprio compagno di sinistra.",
  ];

  /* ---------- stato ---------- */

  const KEY = "elo-rip-dur1";
  const state = {
    players: TEAM.map((name, i) => ({ id: "p" + i, name, on: true, fixed: "" })),
    opts: { suspense: "normale", sound: true, flex: false, fearless: false, noRepeat: false, dares: true, rerolls: 1 },
    overrides: {},
    games: [],
    usedFrom: 0,
    showing: false,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) {
      if (saved.players?.length === 5) state.players = saved.players;
      Object.assign(state.opts, saved.opts);
      state.overrides = saved.overrides || {};
      state.games = saved.games || [];
      state.usedFrom = saved.usedFrom || 0;
      state.showing = !!saved.showing;
    }
  } catch { /* archivio assente o rovinato: si parte dai valori iniziali */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* niente archivio */ } };

  const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
  const all = () => [...champs.values()];
  const poolOpts = () => ({ flex: state.opts.flex, overrides: state.overrides });
  // La partita in scena e' sempre la piu' recente.
  const current = () => (state.showing ? state.games[0] : null);
  const usedIds = () => new Set(state.games.filter((g) => g.ts > state.usedFrom).flatMap((g) => g.slots.flatMap((s) => [s.champ, ...s.out])));

  /* ---------- utilita' DOM ---------- */

  const $ = (id) => document.getElementById(id);
  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k in n && k !== "list") n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  }
  function icon(ref) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    const use = document.createElementNS(NS, "use");
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute("href", "#" + ref);
    svg.append(use);
    return svg;
  }

  // Prima il file nel progetto, poi Data Dragon: cosi' funziona offline e
  // anche per i campioni usciti dopo l'ultimo aggiornamento delle immagini.
  const remote = {
    tiles: (id) => `${CDN}/cdn/img/champion/tiles/${id}_0.jpg`,
    icons: (id) => `${CDN}/cdn/${DD.version}/img/champion/${id}.png`,
    loading: (id) => `${CDN}/cdn/img/champion/loading/${id}_0.jpg`,
  };
  function setArt(img, kind, id) {
    const sources = [remote[kind](id), remote.icons(id)];
    if (DD.local) sources.unshift(`assets/${kind}/${id}.webp`);
    img.onerror = () => { if (sources.length) img.src = sources.shift(); };
    img.src = sources.shift();
    return img;
  }
  // Le icone stanno in un foglio unico, nell'ordine dei titoli. Chi e' uscito
  // dopo l'ultimo aggiornamento non c'e' ancora e arriva da Data Dragon.
  const onSheet = new Map(DD.local ? Object.keys(DD.titles).map((id, i) => [id, i]) : []);
  function champIcon(id) {
    if (!onSheet.has(id)) return el("img", { className: "ico", alt: "", src: remote.icons(id) });
    const { cols, rows } = DD.sheet;
    const i = onSheet.get(id);
    const n = el("i", { className: "ico" });
    n.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
    n.style.backgroundPosition = `${(i % cols) / (cols - 1) * 100}% ${Math.floor(i / cols) / (rows - 1) * 100}%`;
    return n;
  }

  /* ---------- tempo: attese e animazioni che si possono saltare ---------- */

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 639px)");
  let busy = false;
  let skipping = false;
  const pending = new Set();
  const wait = (ms) => skipping || ms <= 0 ? Promise.resolve() : new Promise((resolve) => {
    const done = () => { clearTimeout(timer); pending.delete(done); resolve(); };
    const timer = setTimeout(done, ms);
    pending.add(done);
  });
  function skip() {
    skipping = true;
    for (const done of [...pending]) done();
  }
  const tween = (ms, draw) => new Promise((resolve) => {
    const start = performance.now();
    const step = (now) => {
      const t = skipping ? 1 : Math.min(1, Math.max(0, (now - start) / ms));
      draw(t);
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });

  /* ---------- portali ---------- */

  const booths = state.players.map((p, i) => {
    const b = { i };
    b.name = el("h3", { className: "sign" }, el("span"));
    b.strip = el("div", { className: "strip" });
    b.art = el("img", { className: "art", alt: "" });
    b.medal = el("div", { className: "medal" }, icon("r-top"), el("b"));
    b.champ = el("strong");
    b.title = el("span");
    b.lock = el("button", { type: "button", className: "lock", onclick: () => toggleLock(i) }, icon("i-unlock"));
    b.box = el("div", { className: "box" },
      el("div", { className: "reel" }, b.strip), b.art,
      el("div", { className: "cap" }, b.champ, b.title),
      el("div", { className: "flash" }),
      el("div", { className: "door l" }), el("div", { className: "door r" }), b.medal, b.lock);
    b.dice = el("button", { type: "button", className: "tool", onclick: () => reroll(i) }, icon("i-dice"), el("span"));
    b.build = el("a", { className: "tool", target: "_blank", rel: "noopener" }, icon("i-book"), el("span", { textContent: "Build" }));
    b.root = el("article", { className: "booth" }, b.name, b.box, el("div", { className: "tools" }, b.dice, b.build));
    $("booths").append(b.root);
    return b;
  });
  const boothOf = (pid) => booths[state.players.findIndex((p) => p.id === pid)];

  function setMedal(b, role) {
    b.medal.querySelector("use").setAttribute("href", "#r-" + role);
    b.medal.querySelector("b").textContent = ROLE_NAME[role];
  }

  function setChampion(b, slot) {
    const c = champs.get(slot.champ);
    const name = c?.name || slot.champ;
    b.champ.textContent = name;
    // La parola piu' lunga decide il corpo: cosi' non si spezza mai.
    b.champ.style.setProperty("--len", Math.max(...name.split(" ").map((w) => w.length)));
    b.title.textContent = DD.titles[slot.champ] || "";
    b.art.alt = name;
    // Nelle righe basse del telefono il ritratto quadrato inquadra meglio il volto.
    setArt(b.art, narrow.matches ? "tiles" : "loading", slot.champ);
    b.build.href = `https://op.gg/lol/champions/${slot.champ.toLowerCase()}/build/${slot.role}`;
    b.build.setAttribute("aria-label", `Build di ${name} ${ROLE_NAME[slot.role]} su OP.GG`);
  }

  const PHASES = ["cast", "locked", "live", "open", "shown", "wait"];
  const clearBooth = (b, keep = []) => b.root.classList.remove(...PHASES.filter((c) => !keep.includes(c)));

  function renderSigns() {
    state.players.forEach((p, i) => {
      booths[i].name.firstChild.textContent = p.name || `Giocatore ${i + 1}`;
      booths[i].root.classList.toggle("off", !p.on);
    });
  }

  // Disegna lo stato finale, senza animazione.
  function renderStage() {
    const g = current();
    renderSigns();
    for (const b of booths) {
      const slot = g?.slots.find((s) => s.pid === state.players[b.i].id);
      clearBooth(b);
      if (!slot) continue;
      setMedal(b, slot.role);
      setChampion(b, slot);
      b.root.classList.add("cast", "locked", "open", "shown");
    }
    renderTools();
  }

  function renderTools() {
    const g = current();
    const present = state.players.filter((p) => p.on).length;
    for (const b of booths) {
      const slot = g?.slots.find((s) => s.pid === state.players[b.i].id);
      const left = slot ? Math.max(0, state.opts.rerolls - slot.rerolls) : 0;
      b.root.classList.toggle("ready", !!slot && !busy);
      b.root.classList.toggle("kept", !!slot?.keep);
      b.lock.setAttribute("aria-pressed", !!slot?.keep);
      b.lock.setAttribute("aria-label", `Blocca il campione di ${state.players[b.i].name}`);
      b.lock.title = slot?.keep ? "Bloccato: resta fermo quando rifai gli altri" : "Blocca questo campione";
      b.lock.querySelector("use").setAttribute("href", slot?.keep ? "#i-lock" : "#i-unlock");
      b.dice.disabled = busy || left === 0 || !!slot?.keep;
      const count = state.opts.rerolls >= 99 ? "" : ` (${left})`;
      b.dice.lastChild.textContent = "Rilancia" + count;
      b.dice.setAttribute("aria-label", `Rilancia il campione di ${state.players[b.i].name}${count}`);
    }
    $("go").firstChild.textContent = busy ? "Salta" : g ? "Nuova partita" : "Estrai la squadra";
    $("go").disabled = !busy && present === 0;
    $("go").classList.toggle("skip", busy);
    $("redo").hidden = $("swap").hidden = busy || !g;
    $("swap").disabled = !g || movable(g).length < 2;
    $("redo").disabled = !!g && g.slots.every((s) => s.keep);
    document.body.classList.toggle("busy", busy);
    document.body.classList.toggle("drawn", busy || !!g);
    if (!busy && !g) say(present ? "Prima escono i ruoli, poi un campione alla volta." : "Accendi almeno un giocatore nella squadra.");
  }

  // Chi puo' cambiare posto: ne' bloccato ne' con il ruolo fisso.
  const movable = (g) => g.slots.filter((s) => !s.keep && !state.players.find((p) => p.id === s.pid)?.fixed);

  function toggleLock(i) {
    const slot = current()?.slots.find((s) => s.pid === state.players[i].id);
    if (busy || !slot) return;
    slot.keep = !slot.keep;
    save();
    renderTools();
  }

  const say = (text, bad = false) => {
    $("status").textContent = text;
    $("status").classList.toggle("bad", bad);
  };

  /* ---------- sequenza ---------- */

  async function revealRoles(slots, pace, roles) {
    say("Si decidono i ruoli…");
    const locked = new Set();
    const lock = (s) => {
      locked.add(s);
      const b = boothOf(s.pid);
      setMedal(b, s.role);
      b.root.classList.add("locked");
      FX.thunk();
    };
    for (const s of slots) boothOf(s.pid).root.classList.add("cast");
    if (calm.matches) { slots.forEach(lock); return wait(500); }

    // Le medaglie libere girano solo tra i ruoli ancora da assegnare.
    let spinning = true;
    (async () => {
      while (spinning && !skipping) {
        const taken = [...locked].map((s) => s.role);
        const bag = D.shuffle(roles.filter((r) => !taken.includes(r)));
        slots.filter((s) => !locked.has(s)).forEach((s, i) => setMedal(boothOf(s.pid), bag[i]));
        FX.tick(0);
        await wait(80);
      }
    })();

    const isFixed = (s) => !!state.players.find((p) => p.id === s.pid).fixed;
    slots.filter(isFixed).forEach(lock);
    await wait(pace.rolesFirst);
    const rest = D.shuffle(slots.filter((s) => !isFixed(s)));
    for (const [i, s] of rest.entries()) {
      if (i) await wait(pace.rolesGap);
      lock(s);
      say(`${nameOf(s)}: ${ROLE_NAME[s.role]}`);
    }
    spinning = false;
    await wait(pace.pause + 350);
  }

  const nameOf = (slot) => state.players.find((p) => p.id === slot.pid)?.name || slot.name;

  function aim(b) {
    const stage = $("stage").getBoundingClientRect();
    const r = b.root.getBoundingClientRect();
    $("spot").style.transform = `translateX(${r.left - stage.left + r.width / 2}px)`;
    $("spot").classList.add("on");
  }

  // Le immagini del rullo, decise prima cosi' si caricano durante i ruoli.
  function planReel(slot, pace) {
    const options = D.pool(all(), slot.role, poolOpts()).map((c) => c.id);
    const target = pace.cells - 3;
    const ids = [];
    for (let i = 0; i < pace.cells; i++) {
      if (i === target) { ids.push(slot.champ); continue; }
      const near = [ids[i - 1], Math.abs(i - target) < 3 ? slot.champ : null];
      const fit = options.filter((id) => !near.includes(id));
      ids.push(D.pick(fit.length ? fit : options.length ? options : [slot.champ]));
    }
    return ids.map((id) => setArt(el("img", { alt: "" }), "tiles", id));
  }

  async function spinReel(b, images, ms, pace) {
    const wide = b.box.clientWidth > b.box.clientHeight;
    const cell = wide ? b.box.clientHeight : b.box.clientWidth;
    const span = wide ? b.box.clientWidth : b.box.clientHeight;
    const target = pace.cells - 3;
    b.strip.replaceChildren(...images);
    b.strip.style.setProperty("--cell", cell + "px");
    b.strip.classList.toggle("wide", wide);

    const place = (p) => {
      const d = span / 2 - (p + 0.5) * cell;
      b.strip.style.transform = wide ? `translate3d(${d}px,0,0)` : `translate3d(0,${d}px,0)`;
    };
    place(1);
    // Il rullo parte quando le immagini ci sono, ma non aspetta una rete lenta.
    await Promise.race([Promise.allSettled(images.map((i) => i.decode())), wait(1500)]);

    b.root.classList.add("open");
    FX.gate();
    FX.charge(ms);

    const fake = Math.random() < pace.fake;
    const stopAt = (fake ? target - 1 : target) + (Math.random() - 0.5) * 0.8;
    let seen = 1;
    const glide = (from, to, len, ease) => tween(len, (t) => {
      const p = from + (to - from) * ease(t);
      place(p);
      if (Math.round(p) !== seen && !skipping) { seen = Math.round(p); FX.tick(t); }
    });
    await glide(1, stopAt, ms, (t) => 1 - (1 - t) ** 4);
    if (fake) {
      FX.heart();
      await wait(850);
    }
    await glide(stopAt, target, fake ? 220 : 320, (t) => 1 - (1 - t) ** 2);
    await wait(fake ? 200 : 260);
  }

  function sparks(b, amount) {
    if (calm.matches || skipping) return;
    const stage = $("stage").getBoundingClientRect();
    const r = b.box.getBoundingClientRect();
    for (let i = 0; i < amount; i++) {
      const bit = el("i", { className: "bit" });
      bit.style.left = r.left - stage.left + r.width / 2 + "px";
      bit.style.top = r.top - stage.top + r.height * 0.4 + "px";
      bit.style.background = D.pick(["#c8aa6e", "#f0e6d2", "#0ac8b9", "#cdfafa"]);
      $("stage").append(bit);
      const x = (Math.random() - 0.5) * r.width * 2.2;
      const y = (Math.random() - 0.62) * r.height * 1.3;
      const size = 0.5 + Math.random();
      bit.animate([
        { transform: `translate(0,0) rotate(45deg) scale(${size})`, opacity: 1 },
        { transform: `translate(${x * 0.85}px,${y * 0.85}px) rotate(45deg) scale(${size})`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x}px,${y - 30}px) rotate(45deg) scale(0)`, opacity: 0 },
      ], { duration: 900 + Math.random() * 900, easing: "cubic-bezier(.1, .8, .3, 1)" }).onfinish = () => bit.remove();
    }
  }

  async function revealChampion(slot, images, step, isLast, pace) {
    const b = boothOf(slot.pid);
    b.root.classList.remove("wait");
    b.root.classList.add("live");
    aim(b);
    say(isLast && step ? `Manca solo ${nameOf(slot)}…` : `Tocca a ${nameOf(slot)}…`);
    setChampion(b, slot);
    await wait(pace.pause);
    if (!skipping && !calm.matches) await spinReel(b, images, isLast ? pace.last : pace.reel, pace);
    b.root.classList.add("open", "shown");
    b.root.classList.remove("live");
    if (!skipping) {
      FX.reveal(step);
      sparks(b, 22);
      say(`${nameOf(slot)}: ${champs.get(slot.champ).name} ${ROLE_NAME[slot.role]}`);
    }
    await wait(pace.pause + 450);
  }

  /*
   * Porta in scena una partita gia' decisa.
   *   slots: chi va svelato; keep: chi resta scoperto com'e'
   *   roles: i ruoli tra cui girano le medaglie, null se i ruoli non cambiano
   */
  async function perform(slots, keep, roles) {
    const pace = PACE[state.opts.suspense] || PACE.normale;
    busy = true;
    skipping = false;
    $("verdict").hidden = true;
    renderSigns();
    renderTools();
    const reels = new Map(slots.map((s) => [s, calm.matches ? [] : planReel(s, pace)]));
    for (const b of booths) {
      const pid = state.players[b.i].id;
      if (slots.some((s) => s.pid === pid)) clearBooth(b, roles ? [] : ["cast", "locked"]);
      else if (!keep.some((s) => s.pid === pid)) clearBooth(b);
    }
    if (scrollY > 120) $("stage").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
    await wait(650);

    if (roles) await revealRoles(slots, pace, roles);
    if (slots.length > 1) slots.forEach((s) => boothOf(s.pid).root.classList.add("wait"));
    const order = D.shuffle(slots);
    for (const [i, s] of order.entries()) await revealChampion(s, reels.get(s), i, i === order.length - 1, pace);

    $("spot").classList.remove("on");
    busy = false;
  }

  async function play(slots, { keep = [], roles = null }, commit) {
    FX.wake();
    await perform(slots, keep, roles);
    FX.hush();
    commit();
    state.showing = true;
    save();
    renderAll();
    if (slots.length > 1) {
      FX.finale();
      if (!skipping) booths.filter((b) => b.root.classList.contains("shown")).forEach((b) => sparks(b, 10));
    }
    say(notice || "Formazione completa. In coda!");
    notice = "";
  }

  let notice = "";
  function draw(roles, extra = {}) {
    try {
      const { picks, recycled } = D.assignChampions(all(), roles, {
        ...poolOpts(), used: state.opts.fearless ? [...usedIds()] : [], ...extra,
      });
      notice = recycled.length
        ? `In ${recycled.map((r) => ROLE_NAME[r]).join(", ")} erano già usciti tutti: per quel ruolo si riparte.` : "";
      return picks;
    } catch (e) {
      if (!e.role) throw e;
      say(e.message === "empty"
        ? `Nessun campione disponibile in ${ROLE_NAME[e.role]}: aggiungine qualcuno nella sezione Campioni.`
        : `Troppo pochi campioni diversi in ${ROLE_NAME[e.role]}: aggiungine qualcuno nella sezione Campioni.`, true);
      return null;
    }
  }

  async function newGame() {
    if (busy) return skip();
    const team = state.players.filter((p) => p.on);
    if (!team.length) return;
    const before = state.opts.noRepeat && state.games[0]
      ? Object.fromEntries(state.games[0].slots.map((s) => [s.pid, s.role])) : null;
    const roles = D.assignRoles(team, { previous: before });
    const picks = draw(Object.values(roles));
    if (!picks) return;
    const slots = team.map((p) => ({ pid: p.id, name: p.name, role: roles[p.id], champ: picks[roles[p.id]], out: [], rerolls: 0 }));
    const lastDare = state.games[0]?.dare;
    const game = {
      ts: Date.now(), slots, result: "",
      dare: state.opts.dares ? D.pick(DARES.filter((d) => d !== lastDare)) : "",
    };
    await play(slots, { roles: D.ROLES }, () => { state.games.unshift(game); state.games.length = Math.min(state.games.length, 100); });
  }

  // Stessi ruoli, campioni nuovi per chi non e' bloccato.
  async function redoChampions() {
    const g = current();
    if (busy || !g) return;
    const keep = g.slots.filter((s) => s.keep);
    const free = g.slots.filter((s) => !s.keep);
    if (!free.length) return;
    const picks = draw(free.map((s) => s.role), {
      taken: keep.map((s) => s.champ),
      used: [...(state.opts.fearless ? usedIds() : []), ...free.map((s) => s.champ)],
    });
    if (!picks) return;
    notice = "";
    const next = free.map((s) => ({ ...s, champ: picks[s.role], out: [...s.out, s.champ] }));
    await play(next, { keep }, () => { g.slots = g.slots.map((s) => next.find((n) => n.pid === s.pid) || s); });
  }

  // Stessa formazione, giocatori rimescolati: ruolo e campione viaggiano insieme.
  async function swapPlayers() {
    const g = current();
    if (busy || !g) return;
    const free = movable(g);
    if (free.length < 2) return;
    let deal;
    do deal = D.shuffle(free); while (deal.every((s, i) => s === free[i]));
    const next = free.map((s, i) => ({ ...s, role: deal[i].role, champ: deal[i].champ, out: deal[i].out }));
    const keep = g.slots.filter((s) => !free.includes(s));
    await play(next, { keep, roles: next.map((s) => s.role) }, () => { g.slots = g.slots.map((s) => next.find((n) => n.pid === s.pid) || s); });
  }

  async function reroll(i) {
    const g = current();
    const slot = g?.slots.find((s) => s.pid === state.players[i].id);
    if (busy || !slot || slot.keep || slot.rerolls >= state.opts.rerolls) return;
    const taken = g.slots.filter((s) => s !== slot).map((s) => s.champ);
    const used = [...(state.opts.fearless ? usedIds() : []), slot.champ, ...slot.out];
    const picks = draw([slot.role], { taken, used });
    if (!picks) return;
    if (picks[slot.role] === slot.champ) return say(`In ${ROLE_NAME[slot.role]} non c'è nessun altro da pescare.`, true);
    notice = "";
    const next = { ...slot, champ: picks[slot.role], out: [...slot.out, slot.champ], rerolls: slot.rerolls + 1 };
    await play([next], { keep: g.slots.filter((s) => s !== slot) }, () => { g.slots = g.slots.map((s) => (s === slot ? next : s)); });
  }

  /* ---------- pannelli ---------- */

  function renderVerdict() {
    const g = current();
    $("verdict").hidden = !g;
    if (!g) return;
    const share = D.physicalShare(g.slots.map((s) => champs.get(s.champ)).filter(Boolean));
    const pct = Math.round(share * 100);
    $("splitA").style.width = pct + "%";
    $("labA").textContent = `Fisici ${pct}%`;
    $("labP").textContent = `Magici ${100 - pct}%`;
    $("compText").textContent =
      pct === 100 ? "Tutto fisico: dall'altra parte stanno già comprando armatura." :
      pct === 0 ? "Tutto magico: un po' di resistenza magica e siamo a casa." :
      pct >= 75 ? "Quasi tutto fisico: occhio a chi compra armatura." :
      pct <= 25 ? "Quasi tutto magico: occhio a chi compra resistenza magica." :
      "Danni misti: non sapranno cosa comprare per difendersi.";
    $("dareCell").hidden = !g.dare;
    $("dare").textContent = g.dare;
    $("win").setAttribute("aria-pressed", g.result === "W");
    $("loss").setAttribute("aria-pressed", g.result === "L");
  }

  function record(pid) {
    const mine = state.games.filter((g) => g.result && g.slots.some((s) => s.pid === pid));
    const w = mine.filter((g) => g.result === "W").length;
    return { w, l: mine.length - w };
  }

  function renderPlayers() {
    $("players").replaceChildren(...state.players.map((p, i) => {
      const { w, l } = record(p.id);
      const score = el("span", { className: "score", textContent: w + l ? `${w} V, ${l} S` : "" });
      const on = el("input", { type: "checkbox", id: `on-${i}`, checked: p.on, onchange: (e) => { p.on = e.target.checked; changed(); } });
      on.setAttribute("aria-label", `${p.name} gioca`);
      const name = el("input", { type: "text", id: `name-${i}`, value: p.name, maxLength: 24, autocomplete: "off" });
      name.setAttribute("aria-label", `Nome del giocatore ${i + 1}`);
      name.oninput = () => { p.name = name.value; save(); if (!busy) renderSigns(); };
      name.onchange = () => { p.name = name.value.trim() || TEAM[i]; changed(); };
      const role = el("select", { id: `fixed-${i}` }, new Option("Ruolo a caso", ""), ...D.ROLES.map((r) => new Option(ROLE_NAME[r], r)));
      role.value = p.fixed;
      role.setAttribute("aria-label", `Ruolo di ${p.name}`);
      role.onchange = () => {
        // Un ruolo ha un solo titolare: chi lo aveva prima torna a caso.
        for (const q of state.players) if (q !== p && role.value && q.fixed === role.value) q.fixed = "";
        p.fixed = role.value;
        changed();
      };
      return el("li", { className: p.on ? "" : "off" }, el("label", { className: "switch" }, on, el("i")), name, role, score);
    }));
  }
  function changed() {
    save();
    renderPlayers();
    if (busy) return;
    renderSigns();
    renderTools();
  }

  function renderRules() {
    for (const k of ["flex", "fearless", "noRepeat", "dares"]) $("o-" + k).checked = state.opts[k];
    $("o-rerolls").value = String(state.opts.rerolls);
    const n = usedIds().size;
    $("usedText").textContent = state.opts.fearless && n
      ? `${n === 1 ? "1 campione già uscito, escluso" : n + " campioni già usciti, esclusi"} finché non azzeri.`
      : "Chi è già uscito non torna finché non azzeri.";
    $("resetUsed").hidden = !(state.opts.fearless && n);
    for (const r of document.getElementsByName("suspense")) r.checked = r.value === state.opts.suspense;
    $("sound").setAttribute("aria-pressed", state.opts.sound);
  }

  let tab = "top";
  function renderTabs() {
    $("tabs").replaceChildren(...D.ROLES.map((r) => {
      const n = D.pool(all(), r, poolOpts()).length;
      const b = el("button", { type: "button", id: "tab-" + r, onclick: () => { tab = r; renderPool(); $("tab-" + r).focus(); } },
        icon("r-" + r), el("span", { textContent: ROLE_NAME[r] }), el("small", { textContent: n }));
      b.setAttribute("aria-pressed", r === tab);
      return b;
    }));
    $("resetPool").hidden = !Object.keys(state.overrides[tab] || {}).length;
  }
  function renderPool() {
    renderTabs();
    const inside = new Set(D.pool(all(), tab, poolOpts()).map((c) => c.id));
    const used = state.opts.fearless ? usedIds() : new Set();
    const sorted = all().sort((a, b) => inside.has(b.id) - inside.has(a.id) || a.name.localeCompare(b.name, "it"));
    $("grid").replaceChildren(...sorted.map((c) => {
      const b = el("button", { type: "button", className: used.has(c.id) ? "used" : "" },
        champIcon(c.id), el("span", { textContent: c.name }));
      b.dataset.name = c.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      b.setAttribute("aria-pressed", inside.has(c.id));
      b.onclick = () => {
        const now = b.getAttribute("aria-pressed") !== "true";
        const natural = c.main.includes(tab) || (state.opts.flex && c.flex.includes(tab));
        const o = (state.overrides[tab] ||= {});
        if (now === natural) delete o[c.id]; else o[c.id] = now;
        b.setAttribute("aria-pressed", now);
        save();
        renderTabs();
      };
      return b;
    }));
    filterPool();
  }
  function filterPool() {
    const q = $("search").value.toLowerCase().replace(/[^a-z0-9]/g, "");
    let hits = 0;
    for (const b of $("grid").children) {
      b.hidden = !b.dataset.name.includes(q);
      hits += !b.hidden;
    }
    $("noMatch").hidden = hits > 0;
  }

  const when = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  let showAll = false;
  function renderGames() {
    const w = state.games.filter((g) => g.result === "W").length;
    const l = state.games.filter((g) => g.result === "L").length;
    let streak = 0;
    const rated = state.games.filter((g) => g.result);
    while (streak < rated.length && rated[streak].result === rated[0].result) streak++;
    $("gamesText").textContent = !state.games.length
      ? "Ancora nessuna. Le formazioni estratte finiscono qui, con il risultato."
      : !rated.length ? "Segna com'è andata e tengo il conto."
      : `${w} ${w === 1 ? "vittoria" : "vittorie"}, ${l} ${l === 1 ? "sconfitta" : "sconfitte"}.` +
        (streak > 1 ? ` ${streak} ${rated[0].result === "W" ? "vinte" : "perse"} di fila.` : "");
    const list = showAll ? state.games : state.games.slice(0, 8);
    $("more").hidden = state.games.length <= list.length;
    $("games").replaceChildren(...list.map((g) => {
      const res = el("select", { onchange: (e) => setResult(g, e.target.value) },
        new Option("Da segnare", ""), new Option("Vittoria", "W"), new Option("Sconfitta", "L"));
      res.value = g.result;
      res.className = g.result;
      res.setAttribute("aria-label", "Risultato");
      const del = el("button", { type: "button", className: "line", textContent: "Elimina", onclick: () => removeGame(g) });
      const row = D.ROLES.map((r) => g.slots.find((s) => s.role === r)).filter(Boolean);
      return el("li", {},
        el("time", { textContent: when.format(g.ts) }),
        el("ul", {}, ...row.map((s) => el("li", {}, champIcon(s.champ),
          el("span", {}, el("b", { textContent: champs.get(s.champ)?.name || s.champ }), `${nameOf(s)}, ${ROLE_NAME[s.role]}`)))),
        el("div", { className: "end" }, res, del));
    }));
  }
  function setResult(g, value) {
    g.result = value;
    save();
    renderVerdictIfIdle();
    renderPlayers();
    renderGames();
  }
  function removeGame(g) {
    if (busy) return;
    if (g === current()) state.showing = false;
    state.games = state.games.filter((x) => x !== g);
    save();
    renderAll();
  }
  const renderVerdictIfIdle = () => { if (!busy) renderVerdict(); };

  function renderAll() {
    renderStage();
    renderVerdict();
    renderPlayers();
    renderRules();
    renderPool();
    renderGames();
  }

  /* ---------- comandi ---------- */

  $("go").onclick = newGame;
  $("redo").onclick = redoChampions;
  $("swap").onclick = swapPlayers;
  $("more").onclick = () => { showAll = true; renderGames(); };
  $("search").oninput = filterPool;
  $("resetPool").onclick = () => { delete state.overrides[tab]; save(); renderPool(); };
  $("resetUsed").onclick = () => { state.usedFrom = Date.now(); save(); renderRules(); renderPool(); };
  $("suspense").onchange = (e) => { state.opts.suspense = e.target.value; save(); };
  $("sound").onclick = () => { state.opts.sound = !state.opts.sound; FX.setOn(state.opts.sound); save(); renderRules(); };
  for (const k of ["flex", "fearless", "noRepeat", "dares"]) {
    $("o-" + k).onchange = (e) => { state.opts[k] = e.target.checked; save(); renderRules(); renderPool(); };
  }
  $("o-rerolls").onchange = (e) => { state.opts.rerolls = +e.target.value; save(); if (!busy) renderTools(); };
  $("win").onclick = () => setResult(current(), current().result === "W" ? "" : "W");
  $("loss").onclick = () => setResult(current(), current().result === "L" ? "" : "L");
  $("newDare").onclick = () => {
    const g = current();
    g.dare = D.pick(DARES.filter((d) => d !== g.dare));
    save();
    renderVerdict();
  };
  $("copy").onclick = async () => {
    const g = current();
    const lines = D.ROLES.map((r) => g.slots.find((s) => s.role === r)).filter(Boolean)
      .map((s) => `${ROLE_NAME[s.role]}: ${champs.get(s.champ)?.name || s.champ} (${nameOf(s)})`);
    if (g.dare) lines.push(`Sfida: ${g.dare}`);
    let ok = true;
    try { await navigator.clipboard.writeText(lines.join("\n")); } catch { ok = false; }
    $("copy").textContent = ok ? "Copiata" : "Copia non riuscita";
    setTimeout(() => { $("copy").textContent = "Copia la formazione"; }, 1800);
  };
  narrow.onchange = () => { if (!busy) renderStage(); };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && busy) skip();
    if (e.code === "Space" && !e.repeat && !e.target.closest("button,a,input,select,textarea")) {
      e.preventDefault();
      newGame();
    }
  });

  /* ---------- avvio ---------- */

  // Se la rete lo permette, versione e campioni nuovi arrivano da Data Dragon.
  async function refresh() {
    const versions = await (await fetch(`${CDN}/api/versions.json`)).json();
    if (!versions[0] || versions[0] === DD.version) return;
    const { data } = await (await fetch(`${CDN}/cdn/${versions[0]}/data/it_IT/champion.json`)).json();
    DD.version = versions[0];
    for (const c of Object.values(data)) {
      DD.titles[c.id] = c.title;
      if (!champs.has(c.id)) {
        const { attack = 0, magic = 0 } = c.info || {};
        champs.set(c.id, { id: c.id, name: c.name, dmg: magic > attack ? "P" : "A", ...inferRoles(c.tags) });
      }
    }
    showVersion();
    if (!busy) renderAll();
  }
  const showVersion = () => { $("version").textContent = DD.version ? `${champs.size} campioni, patch ${DD.version.split(".").slice(0, 2).join(".")}.` : `${champs.size} campioni.`; };

  FX.setOn(state.opts.sound);
  showVersion();
  renderAll();
  if (current()) say("Ultima formazione estratta.");
  refresh().catch(() => { /* offline o rete bloccata: bastano i dati nel progetto */ });
}
