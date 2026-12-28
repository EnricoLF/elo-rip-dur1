/*
 * Cosa si vede sopra il gioco e cosa si segnala: i riquadri, il tasto del coach,
 * gli avvisi sulla minimappa e la mappa di calore. Le scelte restano in questo
 * browser; la finestra vera e' in companion/Overlay.cs.
 */
{
  const { $, el } = window.EloApp;
  const EYE = window.EloSight;
  const A = window.EloAlarm;
  const H = window.EloHeat;
  const T = window.EloTrace;
  const KEEP = "elo-riquadri";

  // id, nome, quando si vede (0 mai, 1 con Tab, 2 sempre) e in quale fila: 0 a sinistra, 1 a destra.
  const PANES = [
    ["consigli", "Consigli", 1, 0], ["spesa", "Cosa comprare", 1, 0], ["risposta", "Risposta del coach", 2, 0], ["piano", "Piano della partita", 1, 0],
    ["jungler", "Il loro jungler", 1, 1], ["oro", "Vantaggio in oro", 1, 1], ["nemici", "Chi avete davanti", 1, 1], ["squadra", "Cosa comprano gli altri", 1, 1],
  ];
  // Dove stavano due riquadri quando la fila a destra non c'era: chi non li ha toccati passa in fila.
  const OLD = { oro: 150, nemici: 330 };
  const fresh = () => ({
    key: 46,
    panes: Object.fromEntries(PANES.map(([id, , mode, side]) => [id, { mode, moved: false, x: side, y: 0, w: 356 }])),
    on: { danger: true, roam: true, jungle: true, icon: true, frame: true, last: true, edge: true, sound: false, voice: true, heat: false }, force: 100,
  });
  let cfg = fresh();
  try {
    const old = JSON.parse(localStorage.getItem(KEEP));
    const whole = (v, lo, hi, or) => (Number.isInteger(v) && v >= lo && v <= hi ? v : or);
    if (old) {
      cfg.key = whole(old.key, 0, 255, cfg.key);
      cfg.force = whole(old.force, 50, 400, cfg.force);
      for (const k of Object.keys(cfg.on)) if (typeof old.on?.[k] === "boolean") cfg.on[k] = old.on[k];
      for (const [id, p] of Object.entries(cfg.panes)) { const o = old.panes?.[id]; const moved = !!o?.moved && !(o.x === 590 && o.y === OLD[id]); if (o) cfg.panes[id] = { mode: whole(o.mode, 0, 2, p.mode), moved, x: moved ? whole(o.x, -4000, 4000, 0) : p.x, y: moved ? whole(o.y, -200, 2000, 0) : 0, w: whole(o.w, 200, 800, 356) }; }
    }
  } catch { /* si parte dalle scelte normali */ }
  let hooks = { setup() {}, map() {}, deed() {} };
  let keys = {};
  const store = () => { try { localStorage.setItem(KEEP, JSON.stringify(cfg)); } catch { /* vale per questa volta */ } };
  const setup = () => ({ key: cfg.key, glow: cfg.on.edge, panes: PANES.map(([id, label]) => ({ id, label, ...cfg.panes[id] })) });
  const change = () => { store(); hooks.setup(setup()); tick(); };

  /* ---------- suono ---------- */

  let ctx = null;
  function beep() {
    try {
      ctx ||= new AudioContext();
      ctx.resume();
      [0, 0.16].forEach((d, i) => {
        const [o, g] = [ctx.createOscillator(), ctx.createGain()];
        o.frequency.value = i ? 660 : 880;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d + 0.14);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + d);
        o.stop(ctx.currentTime + d + 0.15);
      });
    } catch { /* senza audio resta il segnale a schermo */ }
  }

  /* ---------- minimappa: chi segnalare ---------- */

  let game = null;            // { g, at }: l'ultima lettura della partita, e quando
  const state = A.fresh();
  let calm = null;            // la mappa di calore di adesso, per non rifarla sempre
  let lastSeen = null;        // da dove far partire il jungler: { x, y, at }
  let grave = false;
  let trace = T.fresh();      // dove si e' visto l'ultima volta ognuno
  let lost = [];
  const alpha = (grid, force) => Uint8ClampedArray.from(grid, (c) => Math.min(200, (H.ABC.indexOf(c) * force) / 40));

  // Dove puo' essere il loro jungler: solo se adesso non si vede e non e' a terra.
  function heat(g, time, now) {
    const j = g.hunter;
    if (!cfg.on.heat || !j) return null;
    const seen = EYE.all().find((s) => s.id === j.id);
    if (seen && (!lastSeen || seen.at > lastSeen.at)) lastSeen = { x: seen.x, y: seen.y, at: seen.at };
    // Quando rinasce riparte dalla sua base.
    if (grave && !j.dead) lastSeen = { ...(g.blue ? { x: 0.95, y: 0.05 } : { x: 0.05, y: 0.95 }), at: now };
    grave = j.dead;
    if (j.dead || !lastSeen || now - lastSeen.at < 1500) return null;
    if (calm && now - calm.made < 2000 && calm.from === lastSeen.at) return calm.grid;
    const p = H.spread({ at: lastSeen, ago: (now - lastSeen.at) / 1000, blue: !g.blue, time });
    calm = { made: now, from: lastSeen.at, grid: p && H.grid(p) };
    return calm.grid;
  }
  function tick() {
    const box = EYE.box();
    if (!game || !box) { EYE.heat(null); return hooks.map(null); }
    const now = Date.now();
    const time = game.g.time + (now - game.at) / 1000;
    const g = { ...game.g, time };
    const role = new Map(g.them.players.map((p) => [p.id, p.role]));
    const spots = EYE.all().map((s) => ({ ...s, role: role.get(s.id) }));
    const out = A.step(state, { g, spots, now, on: cfg.on });
    lost = T.step(trace, { g, spots, now });
    const pulses = cfg.on.icon ? out.pulses : [];
    const marks = EYE.marks(cfg.on.last ? T.spread(lost) : [], pulses).map((m) => ({ icon: window.EloOverlay.face(m.id), x: m.x, y: m.y, ago: m.ago, home: !!m.home }));
    if (cfg.on.sound && out.news.some((n) => n.kind === "danger")) beep();
    const grid = heat(g, time, now);
    EYE.heat(grid && alpha(grid, cfg.force));
    hooks.map({ box, pulses, frame: out.frame && cfg.on.frame, alarm: out.alarm, marks, heat: grid ? { force: cfg.force, grid } : null });
  }
  setInterval(() => { if (game) tick(); }, 1000);

  /* ---------- scelte nella pagina ---------- */

  const MODE = ["Mai", "Con Tab", "Sempre"];
  const box = $("prefs");
  const check = (name, title, text) => {
    const i = el("input", { type: "checkbox", checked: cfg.on[name], onchange: () => { cfg.on[name] = i.checked; if (name === "sound" && i.checked) beep(); change(); } });
    return el("label", { className: "switch" }, i, el("i"), el("span", {}, el("b", { textContent: title }), text));
  };
  const button = (textContent, onclick) => el("button", { type: "button", className: "line", textContent, onclick });
  const sample = el("canvas", { width: 180, height: 180, className: "eyeview" });
  sample.setAttribute("role", "img");
  sample.setAttribute("aria-label", "Un esempio della mappa di calore");
  const plain = new Image();
  plain.onload = () => paint();
  // Un esempio: visto quaranta secondi fa nel suo bosco.
  function paint() {
    const c = sample.getContext("2d");
    c.globalAlpha = 1;
    if (plain.complete && plain.naturalWidth) c.drawImage(plain, 0, 0, 180, 180); else c.fillRect(0, 0, 180, 180);
    const v = alpha(H.grid(H.spread({ at: { x: 0.52, y: 0.27 }, ago: 40, blue: false, time: 400 })), cfg.force);
    const px = new ImageData(H.N, H.N);
    v.forEach((a, i) => px.data.set([150, 90, 255, a], i * 4));
    const small = el("canvas", { width: H.N, height: H.N });
    small.getContext("2d").putImageData(px, 0, 0);
    c.imageSmoothingQuality = "high";
    c.drawImage(small, 0, 0, 180, 180);
  }
  let open = false;
  function draw() {
    if (!box || !open) return;
    const row = ([id, label]) => {
      const s = el("select", { onchange: () => { cfg.panes[id].mode = +s.value; change(); } }, ...MODE.map((t, i) => el("option", { value: i, textContent: t })));
      s.value = cfg.panes[id].mode;
      return el("li", { className: "pane" }, el("label", {}, el("b", { textContent: label }), s));
    };
    const key = el("select", { onchange: () => { cfg.key = +key.value; change(); } }, ...Object.entries(keys).map(([v, t]) => el("option", { value: v, textContent: t })));
    key.value = cfg.key;
    const says = el("output", { textContent: `${cfg.force}%` });
    const force = el("input", { type: "range", min: 50, max: 400, step: 10, value: cfg.force, oninput: () => { cfg.force = +force.value; says.textContent = `${cfg.force}%`; paint(); }, onchange: () => change() });
    box.lastElementChild.replaceChildren(
      el("div", {}, el("h3", { textContent: "Riquadri sopra il gioco" }),
        el("p", { className: "fine", textContent: "In partita, Ctrl+Maiusc+H li sblocca: si trascinano, si allargano dall'angolo, e il bottone in alto sceglie quando si vedono." }),
        el("ul", { className: "panes" }, ...PANES.map(row), el("li", { className: "pane" }, el("label", {}, el("b", { textContent: "Tasto del coach" }), key))),
        button("Rimetti tutto al suo posto", () => { cfg.panes = fresh().panes; change(); draw(); })),
      el("div", {}, el("h3", { textContent: "Avvisi dalla minimappa" }),
        el("p", { className: "fine", textContent: "Funzionano mentre l'app guarda la minimappa. Segnalano solo chi si vede già lì." }),
        check("danger", "Pericolo in corsia", "Un nemico arriva vicino alla tua corsia, finché la loro torre esterna è in piedi."),
        check("roam", "Nemici in giro", "Un nemico di corsia si vede lontano dalla sua, nei primi quindici minuti."),
        check("jungle", "Il loro jungler", "Un segnale sulla sua icona ogni volta che si vede."),
        check("voice", "Jungler a voce", "Lo dice la prima volta che si vede, poi solo dopo trenta secondi senza vederlo."),
        check("last", "Ultimo avvistamento", "Chi sparisce resta sulla minimappa, in grigio, dove si è visto l'ultima volta, con i secondi passati. Bordo azzurro se si sa che è in base.")),
      el("div", {}, el("h3", { textContent: "Come avvisa" }),
        check("icon", "Anello sull'icona", "Rosso per il pericolo, arancio per chi gira, viola per il jungler."),
        check("frame", "Cornice della minimappa", "Pulsa finché c'è un pericolo."),
        check("edge", "Bordi dello schermo", "Un lampo rosso a ogni pericolo nuovo."),
        check("sound", "Suono", "Due note brevi a ogni pericolo nuovo."), button("Senti il suono", beep),
        check("heat", "Dove può essere il jungler", "Colora la minimappa in base a come si muovono i jungler nelle partite vere. È una stima."),
        el("label", { className: "alignsize" }, "Intensità", force, says), sample));
    paint();
  }
  if (box) box.addEventListener("toggle", () => { open = box.open; if (open && !plain.src) plain.src = "assets/map11.webp"; draw(); });

  /* ---------- per js/live.js ---------- */

  window.EloPanels = {
    wire(h) { hooks = { ...hooks, ...h }; },
    setup,
    // I tasti che la finestra sa riconoscere, dal programma.
    keys(list) { if (JSON.stringify(list) !== JSON.stringify(keys)) { keys = list || {}; if ($("prefs")) $("prefs").hidden = false; draw(); } },
    key: () => keys[cfg.key] || "",
    on: (name) => cfg.on[name],
    // I loro cinque, nell'ordine dei ruoli: { id, name, here, text }. here: si vede adesso.
    foes: () => (!game || !EYE.box() ? [] : game.g.them.players.filter((p) => p.id).map((p) => {
      const m = lost.find((x) => x.id === p.id);
      const s = !m && !p.dead && EYE.all().find((x) => x.id === p.id);
      return { id: p.id, name: p.name, here: !!s, text: p.dead ? `a terra per ${Math.round(p.back)} s` : m ? T.line(m) : s ? `adesso ${window.EloEye.place(s.x, s.y, game.g.blue).say}` : "non ancora visto" };
    })),
    // Una lettura della partita, oppure null quando finisce.
    game(g) {
      const again = !g || !game || g.time < game.g.time - 30;
      if (again) { state.told.clear(); state.roamed.clear(); lastSeen = calm = null; grave = false; trace = T.fresh(); lost = []; }
      const had = !!game;
      game = g && !g.result ? { g, at: Date.now() } : null;
      if (game || had) tick();
    },
    tick,
    // Quello che si fa sopra il gioco: "posto consigli 1 -900 150 356", "modo oro 2".
    deed(text) {
      const [what, id, ...n] = text.split(" ");
      if (what === "posto" && cfg.panes[id]) { const [moved, x, y, w] = n.map(Number); Object.assign(cfg.panes[id], moved ? { moved: true, x, y, w } : { w }); store(); }
      if (what === "modo" && cfg.panes[id]) { cfg.panes[id].mode = +n[0]; store(); draw(); }
      if (what === "fatto") hooks.setup(setup());
    },
  };
}
