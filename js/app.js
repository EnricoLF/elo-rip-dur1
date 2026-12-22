/* Interfaccia: stato, portali, animazioni e pannelli. */
{
  const { CHAMPIONS, inferRoles } = window.EloChampions;
  const D = window.EloDraft;
  const C = window.EloComp;
  const FX = window.EloAudio;
  const DD = window.EloDdragon;
  const CDN = "https://ddragon.leagueoflegends.com";

  const ROLE_NAME = { top: "Top", jungle: "Jungle", mid: "Mid", adc: "ADC", support: "Support" };
  const TEAM = ["durone the real", "salvone bwc", "gianluc1 brontol1", "egopeng", "mattone mollone"];

  // Tempi in millisecondi. `mix` e `between` contano i giri di nomi, prima del
  // primo posto assegnato e tra uno e l'altro. `fake` e' la probabilita' della
  // finta: il rullo si ferma sul campione sbagliato e poi scatta di uno.
  const PACE = {
    rapido: { hop: 130, mix: 4, between: 0, reel: 1100, last: 1500, cells: 18, pause: 80, fake: 0 },
    normale: { hop: 200, mix: 6, between: 2, reel: 2300, last: 3800, cells: 32, pause: 350, fake: 0.2 },
    infarto: { hop: 230, mix: 11, between: 4, reel: 4800, last: 8000, cells: 56, pause: 700, fake: 0.45 },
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
    // Chi sa usare cosa: { giocatore: { campione: 0 mai, 1 ogni tanto, 2 spesso } }
    know: {},
    // "troll" estrae a caso, "seria" ragiona sulla draft. Ognuna ha le sue partite.
    mode: "troll",
    // La draft sul tavolo nella modalita' seria, e chi gioca in ogni ruolo.
    desk: null,
    places: TEAM.map((_, i) => "p" + i),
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
      state.know = saved.know || {};
      if (saved.mode === "seria") state.mode = "seria";
      if (saved.places?.length === 5) state.places = saved.places;
      // La draft sul tavolo e quella nel registro devono restare la stessa cosa.
      state.desk = state.games.find((g) => g.mode === "seria" && g.ts === saved.desk?.ts) || saved.desk || null;
    }
  } catch { /* archivio assente o rovinato: si parte dai valori iniziali */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* niente archivio */ } };

  const champs = new Map(CHAMPIONS.map((c) => [c.id, c]));
  const all = () => [...champs.values()];
  const poolOpts = () => ({ flex: state.opts.flex, overrides: state.overrides });
  // La partita in scena e' sempre la piu' recente.
  const serious = () => state.mode === "seria";
  const drawnGames = () => state.games.filter((g) => g.mode !== "seria");
  const ownGames = () => state.games.filter((g) => (g.mode === "seria") === serious());
  const blankDesk = () => ({ ts: Date.now(), mode: "seria", result: "", foes: ["", "", "", "", ""], bans: [],
    slots: D.ROLES.map((role, i) => ({ role, pid: state.places[i], name: "", champ: "", out: [] })) });
  state.desk ||= blankDesk();
  // Al posto della draft vera, mentre gira la partita finta.
  let guest = null;
  const current = () => (serious() ? guest || state.desk : state.showing ? drawnGames()[0] : null);
  // Chi ha segnato almeno tre campioni ha descritto cosa gioca: gli altri non li usa.
  const knowOf = (pid, id) => { const k = state.know[pid] || {}; return k[id] ?? (Object.values(k).filter((v) => v > 0).length >= 3 ? 0 : undefined); };
  // La formazione nel formato di comp.js.
  const lineup = (g) => g.slots.filter((s) => s.champ).map((s) => ({ role: s.role, id: s.champ, know: knowOf(s.pid, s.champ) }));
  const usedIds = () => new Set(drawnGames().filter((g) => g.ts > state.usedFrom).flatMap((g) => g.slots.flatMap((s) => [s.champ, ...s.out])));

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

  // Stesso foglio unico per gli oggetti, nell'ordine di js/builds.js.
  const kit = new Map(DD.kit ? Object.keys(window.EloBuilds.items).map((id, i) => [+id, i]) : []);
  function itemIcon(id) {
    const name = window.EloBuilds.items[id]?.[0] || "";
    if (!kit.has(id)) return el("img", { className: "itm", alt: name, title: name, src: `${CDN}/cdn/${DD.version}/img/item/${id}.png` });
    const { cols, rows } = DD.kit;
    const i = kit.get(id);
    const n = el("i", { className: "itm", title: name });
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

  // Le colonne sono i ruoli e non si muovono mai: a spostarsi sono i nomi.
  const booths = D.ROLES.map((role, i) => {
    const b = { i, role };
    b.name = el("h3", { className: "sign" }, el("span"));
    b.strip = el("div", { className: "strip" });
    b.art = el("img", { className: "art", alt: "" });
    b.medal = el("div", { className: "medal" }, icon("r-" + role), el("b", { textContent: ROLE_NAME[role] }));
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
  const boothOf = (slot) => booths[D.ROLES.indexOf(slot.role)];
  const slotAt = (i) => current()?.slots.find((s) => s.role === D.ROLES[i]);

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

  const PHASES = ["mix", "locked", "live", "open", "shown", "wait", "kept"];
  const clearBooth = (b, keep = []) => b.root.classList.remove(...PHASES.filter((c) => !keep.includes(c)));

  // Chi sta in quale colonna: un id per ruolo, null se il posto e' vuoto.
  let seats = [];
  let mixing = false;
  function idleSeats() {
    const team = state.players.filter((p) => p.on);
    const out = D.ROLES.map((r) => team.find((p) => p.fixed === r)?.id || null);
    for (const p of team) if (!p.fixed) out[out.indexOf(null)] = p.id;
    return out;
  }
  const nameAt = (i) => state.players.find((p) => p.id === seats[i])?.name || "";

  function renderSigns() {
    for (const b of booths) {
      b.name.firstChild.textContent = seats[b.i] ? nameAt(b.i) || "Senza nome" : mixing ? "" : "Nessuno";
      b.root.classList.toggle("off", !seats[b.i] && !mixing);
    }
  }

  // Disegna lo stato finale, senza animazione.
  function renderStage() {
    const g = current();
    seats = g ? D.ROLES.map((r) => g.slots.find((s) => s.role === r)?.pid || null) : idleSeats();
    renderSigns();
    for (const b of booths) {
      const slot = slotAt(b.i);
      clearBooth(b);
      if (!slot) continue;
      setChampion(b, slot);
      b.root.classList.add("locked", "open", "shown");
    }
    renderTools();
  }

  function renderTools() {
    const g = current();
    const present = state.players.filter((p) => p.on).length;
    for (const b of booths) {
      const slot = slotAt(b.i);
      const left = slot ? Math.max(0, state.opts.rerolls - slot.rerolls) : 0;
      b.root.classList.toggle("ready", !!slot && !busy);
      b.root.classList.toggle("kept", !!slot?.keep);
      b.lock.setAttribute("aria-pressed", !!slot?.keep);
      b.lock.setAttribute("aria-label", `Blocca ${nameAt(b.i)} e il suo campione`);
      b.lock.title = slot?.keep ? "Bloccato: resta fermo quando cambi gli altri" : "Blocca giocatore e campione";
      b.lock.querySelector("use").setAttribute("href", slot?.keep ? "#i-lock" : "#i-unlock");
      b.dice.disabled = busy || left === 0 || !!slot?.keep;
      const count = state.opts.rerolls >= 99 ? "" : ` (${left})`;
      b.dice.lastChild.textContent = "Rilancia" + count;
      b.dice.setAttribute("aria-label", `Rilancia il campione di ${nameAt(b.i)}${count}`);
    }
    $("go").firstChild.textContent = busy ? "Salta" : g ? "Nuova partita" : "Estrai la squadra";
    $("go").disabled = !busy && present === 0;
    $("go").classList.toggle("skip", busy);
    $("redo").hidden = $("swap").hidden = busy || !g;
    $("swap").disabled = !g || movable(g).length < 2;
    $("redo").disabled = !!g && g.slots.every((s) => s.keep);
    document.body.classList.toggle("busy", busy);
    document.body.classList.toggle("drawn", busy || !!g);
    if (!busy && !g) say(present ? "Prima i nomi, poi un campione alla volta." : "Accendi almeno un giocatore nella squadra.");
  }

  // Chi puo' cambiare posto: ne' bloccato ne' con il ruolo fisso.
  const movable = (g) => g.slots.filter((s) => !s.keep && !state.players.find((p) => p.id === s.pid)?.fixed);

  function toggleLock(i) {
    const slot = slotAt(i);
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

  // Un giro: ogni nome scivola fisicamente dalla vecchia colonna alla nuova.
  async function hop(next, ms) {
    const before = seats;
    const spots = booths.map((b) => b.name.getBoundingClientRect());
    seats = next;
    renderSigns();
    if (!skipping) {
      FX.tick(0);
      next.forEach((pid, i) => {
        const old = before.indexOf(pid);
        if (!pid || old < 0 || old === i) return;
        const x = spots[old].left - spots[i].left;
        const y = spots[old].top - spots[i].top;
        // Chi va in un verso passa sopra, chi va nell'altro passa sotto.
        const bend = x + y > 0 ? -15 : 15;
        booths[i].name.firstChild.animate([
          { transform: `translate(${x}px,${y}px)` },
          { transform: `translate(${x / 2 + (y ? bend : 0)}px,${y / 2 + (x ? bend : 0)}px)` },
          { transform: "none" },
        ], { duration: ms * 0.92, easing: "ease-in-out" });
      });
    }
    await wait(ms);
  }

  /*
   * Mescola i nomi e li ferma uno alla volta.
   *   target: chi deve finire in ogni colonna; free: le colonne in gioco
   */
  async function mixNames(target, free, pace) {
    say("Si mescolano i nomi…");
    const open = new Set(free);
    // Chi si e' aggiunto alla squadra prende un posto vuoto, chi e' uscito lo lascia.
    seats = seats.map((pid, i) => (!open.has(i) || target.includes(pid) ? pid : null));
    for (const pid of target) if (pid && !seats.includes(pid)) seats[seats.findIndex((x, i) => x === null && open.has(i))] = pid;
    mixing = true;
    renderSigns();
    for (const i of open) { booths[i].root.classList.remove("locked"); booths[i].root.classList.add("mix"); }

    const lock = (i) => {
      open.delete(i);
      booths[i].root.classList.remove("mix");
      booths[i].root.classList.add("locked");
      FX.thunk();
      if (seats[i]) say(`${ROLE_NAME[D.ROLES[i]]}: ${nameAt(i)}`);
    };
    // Nuova disposizione: `sure` va al posto giusto, gli altri dove capita.
    const deal = (sure = []) => {
      const next = seats.slice();
      const bag = [...open].map((i) => seats[i]);
      for (const i of sure) { next[i] = target[i]; bag.splice(bag.indexOf(target[i]), 1); }
      const rest = [...open].filter((i) => !sure.includes(i));
      let names = D.shuffle(bag);
      for (let n = 0; n < 8 && rest.some((i, k) => names[k] && names[k] === seats[i]); n++) names = D.shuffle(bag);
      rest.forEach((i, k) => { next[i] = names[k]; });
      return next;
    };

    if (calm.matches) {
      seats = target;
      renderSigns();
      [...open].forEach(lock);
    }
    const fixed = [...open].filter((i) => state.players.some((p) => p.id === target[i] && p.fixed));
    if (fixed.length) {
      await hop(deal(fixed), pace.hop * 1.6);
      fixed.forEach(lock);
    }
    for (let n = 0; n < pace.mix && open.size > 1; n++) await hop(deal(), pace.hop);
    for (const i of D.shuffle([...open])) {
      if (open.size > 1) {
        for (let n = 0; n < pace.between; n++) await hop(deal(), pace.hop * 1.15);
        await hop(deal([i]), pace.hop * 1.6);
      }
      lock(i);
      await wait(pace.pause * 0.7);
    }
    mixing = false;
    renderSigns();
    await wait(pace.pause + 350);
  }

  const nameOf = (slot) => state.players.find((p) => p.id === slot.pid)?.name || slot.name;

  function aim(b) {
    const stage = $("stage").getBoundingClientRect();
    const r = b.root.getBoundingClientRect();
    $("spot").style.transform = `translateX(${r.left - stage.left + r.width / 2}px)`;
    $("spot").classList.add("on");
  }

  // Le immagini del rullo, decise prima cosi' si caricano mentre girano i nomi.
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
    const b = boothOf(slot);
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
      say(`${ROLE_NAME[slot.role]}: ${champs.get(slot.champ).name} per ${nameOf(slot)}`);
    }
    await wait(pace.pause + 450);
  }

  /*
   * Porta in scena una partita gia' decisa.
   *   reveal: i posti di cui svelare il campione
   *   target, free: dove finiscono i nomi e quali colonne si mescolano
   */
  async function perform({ reveal = [], target = null, free = [] }) {
    const pace = PACE[state.opts.suspense] || PACE.normale;
    busy = true;
    skipping = false;
    $("verdict").hidden = true;
    renderTools();
    teamChanged();
    const reels = new Map(reveal.map((s) => [s, calm.matches ? [] : planReel(s, pace)]));
    for (const s of reveal) clearBooth(boothOf(s), target ? [] : ["locked"]);
    // In una partita nuova si richiudono anche i posti rimasti vuoti.
    if (reveal.length) for (const i of free) clearBooth(booths[i]);
    if (scrollY > 120) $("stage").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
    await wait(650);

    if (target) await mixNames(target, free, pace);
    if (reveal.length > 1) for (const s of reveal) boothOf(s).root.classList.add("wait");
    const order = reveal.slice().sort((a, b) => D.ROLES.indexOf(a.role) - D.ROLES.indexOf(b.role));
    for (const [i, s] of order.entries()) await revealChampion(s, reels.get(s), i, i === order.length - 1, pace);

    $("spot").classList.remove("on");
    busy = false;
  }

  async function play(scene, commit) {
    FX.wake();
    await perform(scene);
    FX.hush();
    commit();
    state.showing = true;
    save();
    renderAll();
    if (scene.reveal?.length !== 1) {
      FX.finale();
      if (!skipping) booths.filter((b) => b.root.classList.contains("shown")).forEach((b) => sparks(b, 10));
    }
    say(notice || "Formazione completa. In coda!");
    notice = "";
  }

  function archive(g) {
    state.games.unshift(g);
    state.games.length = Math.min(state.games.length, 200);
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
    const last = drawnGames()[0];
    const before = state.opts.noRepeat && last
      ? Object.fromEntries(last.slots.map((s) => [s.pid, s.role])) : null;
    const roles = D.assignRoles(team, { previous: before });
    const picks = draw(Object.values(roles));
    if (!picks) return;
    const slots = team.map((p) => ({ pid: p.id, name: p.name, role: roles[p.id], champ: picks[roles[p.id]], out: [], rerolls: 0 }));
    const lastDare = last?.dare;
    const game = {
      ts: Date.now(), slots, result: "",
      dare: state.opts.dares ? D.pick(DARES.filter((d) => d !== lastDare)) : "",
    };
    const target = D.ROLES.map((r) => slots.find((s) => s.role === r)?.pid || null);
    await play({ reveal: slots, target, free: [0, 1, 2, 3, 4] }, () => archive(game));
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
    await play({ reveal: next }, () => { g.slots = g.slots.map((s) => next.find((n) => n.pid === s.pid) || s); });
  }

  // Stessa formazione, giocatori rimescolati: i campioni restano fermi al loro posto.
  async function swapPlayers() {
    const g = current();
    if (busy || !g) return;
    const free = movable(g);
    if (free.length < 2) return;
    let deal;
    do deal = D.shuffle(free); while (deal.every((s, i) => s === free[i]));
    const next = free.map((s, i) => ({ ...s, role: deal[i].role, champ: deal[i].champ, out: deal[i].out }));
    const slots = g.slots.map((s) => next.find((n) => n.pid === s.pid) || s);
    const target = D.ROLES.map((r) => slots.find((s) => s.role === r)?.pid || null);
    await play({ target, free: next.map((s) => D.ROLES.indexOf(s.role)) }, () => { g.slots = slots; });
  }

  async function reroll(i) {
    const g = current();
    const slot = slotAt(i);
    if (busy || !slot || slot.keep || slot.rerolls >= state.opts.rerolls) return;
    const taken = g.slots.filter((s) => s !== slot).map((s) => s.champ);
    const used = [...(state.opts.fearless ? usedIds() : []), slot.champ, ...slot.out];
    const picks = draw([slot.role], { taken, used });
    if (!picks) return;
    if (picks[slot.role] === slot.champ) return say(`In ${ROLE_NAME[slot.role]} non c'è nessun altro da pescare.`, true);
    notice = "";
    const next = { ...slot, champ: picks[slot.role], out: [...slot.out, slot.champ], rerolls: slot.rerolls + 1 };
    await play({ reveal: [next] }, () => { g.slots = g.slots.map((s) => (s === slot ? next : s)); });
  }

  // Campione bannato o preso dagli altri: se ne estrae uno nuovo senza spendere rilanci.
  async function replace(role, gone) {
    const g = current();
    const slot = g?.slots.find((s) => s.role === role);
    if (busy || !slot) return;
    const picks = draw([role], { taken: [...gone, ...g.slots.map((s) => s.champ)], used: state.opts.fearless ? [...usedIds()] : [] });
    if (!picks) return;
    notice = "";
    const next = { ...slot, champ: picks[role], out: [...slot.out, slot.champ], keep: false };
    await play({ reveal: [next] }, () => { g.slots = g.slots.map((s) => (s === slot ? next : s)); });
  }

  /* ---------- pannelli ---------- */

  function renderVerdict() {
    const g = current();
    $("verdict").hidden = !g || serious();
    if ($("verdict").hidden) return;
    const pct = Math.round(C.damageSplit(lineup(g), champs) * 100);
    $("splitA").style.width = pct + "%";
    $("labA").textContent = `Fisici ${pct}%`;
    $("labP").textContent = `Magici ${100 - pct}%`;
    $("compText").textContent =
      pct >= 97 ? "Tutto fisico: dall'altra parte stanno già comprando armatura." :
      pct <= 3 ? "Tutto magico: un po' di resistenza magica e siamo a casa." :
      pct >= 75 ? "Quasi tutto fisico: occhio a chi compra armatura." :
      pct <= 25 ? "Quasi tutto magico: occhio a chi compra resistenza magica." :
      "Danni misti: non sapranno cosa comprare per difendersi.";
    $("dareCell").hidden = !g.dare;
    $("dare").textContent = g.dare;
    $("win").setAttribute("aria-pressed", g.result === "W");
    $("loss").setAttribute("aria-pressed", g.result === "L");
  }

  function record(pid) {
    const mine = ownGames().filter((g) => g.result && g.slots.some((s) => s.pid === pid));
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
    if (!current()) seats = idleSeats();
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
    const games = ownGames();
    const w = games.filter((g) => g.result === "W").length;
    const l = games.filter((g) => g.result === "L").length;
    let streak = 0;
    const rated = games.filter((g) => g.result);
    while (streak < rated.length && rated[streak].result === rated[0].result) streak++;
    $("gamesText").textContent = !games.length
      ? serious() ? "Ancora nessuna. Le draft finiscono qui quando segnate il risultato, o da sole a fine partita con il client collegato." : "Ancora nessuna. Le formazioni estratte finiscono qui, con il risultato."
      : !rated.length ? "Segna com'è andata e tengo il conto."
      : `${w} ${w === 1 ? "vittoria" : "vittorie"}, ${l} ${l === 1 ? "sconfitta" : "sconfitte"}.` +
        (streak > 1 ? ` ${streak} ${rated[0].result === "W" ? "vinte" : "perse"} di fila.` : "");
    const list = showAll ? games : games.slice(0, 8);
    $("more").hidden = games.length <= list.length;
    $("games").replaceChildren(...list.map((g) => {
      const res = el("select", { onchange: (e) => setResult(g, e.target.value) },
        new Option("Da segnare", ""), new Option("Vittoria", "W"), new Option("Sconfitta", "L"));
      res.value = g.result;
      res.className = g.result;
      res.setAttribute("aria-label", "Risultato");
      const del = el("button", { type: "button", className: "line", textContent: "Elimina", onclick: () => removeGame(g) });
      const row = D.ROLES.map((r) => g.slots.find((s) => s.role === r && s.champ)).filter(Boolean);
      return el("li", {},
        el("time", { textContent: when.format(g.ts) }),
        el("ul", {}, ...row.map((s) => el("li", {}, champIcon(s.champ),
          el("span", {}, el("b", { textContent: champs.get(s.champ)?.name || s.champ }), `${nameOf(s)}, ${ROLE_NAME[s.role]}`)))),
        el("div", { className: "end" }, res, del));
    }));
  }
  function setResult(g, value) {
    g.result = value;
    if (!state.games.includes(g)) archive(g);
    save();
    renderVerdictIfIdle();
    renderPlayers();
    renderGames();
    teamChanged();
  }
  // La stessa squadra ha giocato un'altra partita: nel registro e' una riga nuova.
  function playAgain(g, value) {
    const twin = { ...structuredClone(g), ts: Date.now(), result: "" };
    if (g === state.desk) state.desk = twin;
    setResult(twin, value);
  }
  function removeGame(g) {
    if (busy) return;
    if (g === state.desk) state.desk = blankDesk();
    else if (g === current()) state.showing = false;
    state.games = state.games.filter((x) => x !== g);
    save();
    renderAll();
  }
  const renderVerdictIfIdle = () => { if (!busy) renderVerdict(); };

  function renderMode() {
    document.body.dataset.mode = state.mode;
    for (const m of ["troll", "seria"]) $("mode-" + m).setAttribute("aria-pressed", m === state.mode);
  }
  function setMode(mode) {
    if (busy) skip();
    if (mode === state.mode) return;
    state.mode = mode;
    showAll = false;
    save();
    renderAll();
    scrollTo({ top: 0 });
  }

  function renderAll() {
    renderMode();
    if (!serious()) renderStage();
    renderVerdict();
    renderPlayers();
    renderRules();
    renderPool();
    renderGames();
    teamChanged();
  }

  /* ---------- comandi ---------- */

  $("mode-troll").onclick = () => setMode("troll");
  $("mode-seria").onclick = () => setMode("seria");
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
  async function copyTeam(button) {
    const g = current();
    const lines = D.ROLES.map((r) => g.slots.find((s) => s.role === r && s.champ)).filter(Boolean)
      .map((s) => `${ROLE_NAME[s.role]}: ${champs.get(s.champ)?.name || s.champ} (${nameOf(s)})`);
    const style = C.analyze(lineup(g), champs)?.style;
    if (style) lines.push(`Piano: ${style.title}. ${style.line}`);
    if (g.dare) lines.push(`Sfida: ${g.dare}`);
    let ok = true;
    try { await navigator.clipboard.writeText(lines.join("\n")); } catch { ok = false; }
    button.textContent = ok ? "Copiata" : "Copia non riuscita";
    setTimeout(() => { button.textContent = "Copia la formazione"; }, 1800);
  }
  $("copy").onclick = () => copyTeam($("copy"));
  narrow.onchange = () => { if (!busy && !serious()) renderStage(); };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && busy) skip();
    if (e.code === "Space" && !serious() && !e.repeat && !e.target.closest("button,a,input,select,textarea")) {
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
      DD.keys[c.key] = c.id;
      if (!champs.has(c.id)) {
        const { attack = 0, magic = 0 } = c.info || {};
        champs.set(c.id, { id: c.id, name: c.name, dmg: magic > attack ? "P" : "A", ...inferRoles(c.tags) });
      }
    }
    showVersion();
    if (!busy) renderAll();
  }
  const showVersion = () => { $("version").textContent = DD.version ? `${champs.size} campioni, patch ${DD.version.split(".").slice(0, 2).join(".")}.` : `${champs.size} campioni.`; };

  // Quello che serve a plan.js e live.js, caricati dopo questo file.
  const listeners = [];
  const teamChanged = () => { for (const f of listeners) f(); };
  window.EloApp = {
    $, el, icon, champIcon, itemIcon, champs, ROLE_NAME, current, lineup, nameOf, save, setResult, playAgain, replace,
    isBusy: () => busy,
    rated: () => ownGames().filter((g) => g.result),
    learn: (pid, id, level) => { (state.know[pid] ||= {})[id] = level; save(); },
    knowOf, serious, copyTeam, blankDesk, players: state.players,
    // Quello che serve alla modalita' seria (serious.js).
    known: (pid) => state.know[pid] || {},
    places: () => state.places,
    newDesk: () => { state.desk = blankDesk(); save(); teamChanged(); },
    setGuest: (g) => { guest = g; },
    refresh: () => { save(); teamChanged(); },
    renamed: () => { renderPlayers(); renderGames(); },
    champOf: (key) => champs.get(DD.keys[key])?.id || "",
    onTeam: (f) => { listeners.push(f); f(); },
  };

  FX.setOn(state.opts.sound);
  showVersion();
  renderAll();
  if (state.showing) say("Ultima formazione estratta.");
  refresh().catch(() => { /* offline o rete bloccata: bastano i dati nel progetto */ });
}
