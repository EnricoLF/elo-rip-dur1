/*
 * La minimappa: spenta finche' non la accende chi gioca, ogni volta. Dice dove si
 * vedono i nemici che sono gia' sulla minimappa; quali segnalare lo decidono
 * js/alarm.js e js/panels.js.
 * Due strade. Con il programma su Windows si legge solo il quadrato della minimappa,
 * senza condividere niente: Windows non disegna nessun bordo. Oppure si condivide lo
 * schermo dal browser: il permesso lo chiede lui, e Windows 11 ci mette un bordo.
 * In tutti e due i casi, finche' si guarda, nella pagina resta scritto.
 */
{
  const { $, el, champs } = window.EloApp;
  const SAVED = "elo-rip-dur1-minimappa";
  const can = !!navigator.mediaDevices?.getDisplayMedia && !!window.Worker && !!window.OffscreenCanvas;

  let track = null;
  let worker = null;
  let video = null;
  let state = "off";
  let info = {};
  let now = null;     // dove si vede adesso, o null
  let latest = null;  // { spot, at } dell'ultima volta che si e' visto
  let cast = null;
  let target = "";
  let tell = () => {};
  let changed = () => {};
  let moved = () => {};
  let shared = () => {};
  let glass = () => ({ can: false, on: false }); // la finestra in gioco: si puo' aprire, e' aperta
  let wake = async () => false;                   // la apre, e dice se c'e' riuscita
  let away = "";      // perche' la finestra in gioco adesso non risponde
  const fresh = window.EloEye.herald(); // se vale la pena dirlo a voce
  let spots = new Map(); // tutti i nemici: id -> { id, x, y, at }
  let box = null;        // dove sta la minimappa nello schermo condiviso
  const WAVE = window.EloWave;
  let surf = WAVE.fresh(); // le ondate delle tre corsie, vedi js/wave.js
  const bared = new Map(); // i segni da non disegnare per un momento, vedi eye-worker.js
  let size = {};         // quanto e' grande lo schermo del gioco, senza condivisione
  let lay = null;        // la mappa di calore da disegnare sull'anteprima

  /* ---------- pannello: sempre gli stessi elementi, la partita si ridisegna attorno ---------- */

  const view = el("canvas", { width: 200, height: 200, className: "eyeview" });
  view.setAttribute("role", "img");
  view.setAttribute("aria-label", "La minimappa come la vede l'app");
  const line = el("p", { className: "fine" });
  line.setAttribute("role", "status");
  const start = el("button", { type: "button", className: "ghost", textContent: "Guarda la minimappa", onclick: () => begin(glass().can) });
  const other = el("button", { type: "button", className: "line", textContent: "Condividi tutto lo schermo", onclick: () => begin(false) });
  // Finche' lo schermo e' condiviso questa striscia resta in vista, anche a partita
  // finita, quando il pannello non c'e' piu'.
  const bar = el("div", { className: "eyebar", hidden: true }, el("span", { textContent: "L'app sta guardando la minimappa." }),
    el("button", { type: "button", className: "ghost", textContent: "Smetti di guardare", onclick: () => end() }));
  document.body.append(bar);
  // Senza una partita da seguire, dopo un po' si smette da soli.
  const IDLE = 5 * 60000;
  let idle = 0;
  const rest = () => { clearTimeout(idle); idle = track && !cast ? setTimeout(() => { end(); state = "rested"; draw(); }, IDLE) : 0; };
  const byHand = el("button", { type: "button", className: "line", textContent: "Indica dov'è la minimappa", onclick: () => worker?.postMessage({ type: track?.quiet ? "whole" : "still" }) });
  const save = el("button", { type: "button", className: "line", textContent: "Salva quello che vede", onclick: () => download() });
  const who = el("select", { onchange: () => { target = who.value; who.blur(); send(); } });
  const pick = el("label", { className: "eyewho" }, "Cerca", who);
  const panel = el("div", { className: "eye" }, line, el("div", { className: "eyerow" }, view, el("div", {}, pick, byHand, save)), el("div", { className: "eyestart" }, start, other));

  const TEXT = {
    off: "Dice a voce dove si vede il loro jungler e segna sulla mappa chi sparisce. Riot non l'ha approvata e potrebbe punire l'account: decidi tu, e provala prima in una partita personalizzata.",
    wait: "Scegli lo schermo intero dove giochi.",
    waking: "Apro la finestra che legge la minimappa.",
    noglass: "La finestra in gioco non si è aperta. Riprova, oppure condividi lo schermo.",
    search: "Cerco la minimappa. Nelle impostazioni video del gioco scegli Senza bordi.",
    blind: "In quel riquadro non riconosco i vostri campioni. Prova a indicarlo di nuovo.",
    idle: "Pronto: parte da solo quando comincia la partita.",
    rested: "Per cinque minuti non c'è stata una partita, quindi ho smesso di guardare lo schermo.",
    denied: "Schermo non condiviso, quindi non guardo niente.",
    error: "Qualcosa è andato storto con lo schermo condiviso. Riprova.",
  };
  // Il jungler ha gia' la sua riga: se si cerca un altro, il posto si scrive qui.
  const aside = () => {
    const id = cast && (target || cast.target);
    return now && id !== cast?.hunter ? ` ${champs.get(id).name}: ${now.say}.` : "";
  };
  function draw() {
    const on = !!track;
    line.textContent = on && away ? (away === "behind" ? "Aspetto che la partita sia davanti." : "La finestra in gioco non risponde: controlla che Riquadri in gioco sia acceso.") : state === "ok" ? `Minimappa trovata, riconosco ${info.known} dei vostri ${info.all}.${aside()}` : TEXT[state] + (state === "off" && glass().can ? " Legge solo la minimappa, senza condividere lo schermo: per le clip serve condividerlo." : "");
    start.hidden = on;
    other.hidden = on || !glass().can;
    bar.hidden = !on;
    view.parentElement.hidden = !on;
    view.hidden = state !== "ok";
    save.hidden = state !== "ok";
    byHand.hidden = !cast || state === "idle";
    pick.hidden = !cast;
  }

  /* ---------- accendi e spegni ---------- */

  async function begin(quiet) {
    if (track) return;
    away = "";
    state = quiet ? "waking" : "wait";
    draw();
    if (quiet) {
      if (!glass().on && !(await wake())) { state = "noglass"; return draw(); }
      // Al posto dello schermo condiviso: la misura arriva con la prima immagine.
      track = { quiet: true, stop() {}, getSettings: () => size };
      size = {};
    } else try {
      // Le clip vogliono piu' fotogrammi e l'audio del gioco: solo se sono accese.
      const clips = window.EloClips?.wants();
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: clips ? { ideal: 30, max: 30 } : { ideal: 5, max: 10 }, displaySurface: "monitor" }, audio: !!clips, systemAudio: clips ? "include" : "exclude", selfBrowserSurface: "exclude" });
      [track] = stream.getVideoTracks();
      shared(stream);
    } catch { state = "denied"; return draw(); }
    if (!quiet) track.onended = () => end();
    // Una pagina dietro alle altre il browser puo' addormentarla: con un blocco preso no.
    else navigator.locks?.request("elo-rip-dur1-minimappa", () => new Promise((free) => { track.stop = free; })).catch(() => {});
    worker = new Worker("js/eye-worker.js");
    worker.onmessage = ({ data }) => heard(data);
    worker.onerror = () => { end(); state = "error"; draw(); };
    if (quiet) worker.postMessage({ type: "pull" });
    else if (window.MediaStreamTrackProcessor) {
      const stream = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable;
      worker.postMessage({ type: "stream", stream }, [stream]);
    } else {
      video = el("video", { muted: true, srcObject: new MediaStream([track]) });
      video.play();
      worker.postMessage({ type: "clock" });
    }
    const box = quiet ? null : savedBox();
    if (box) worker.postMessage({ type: "box", box });
    state = cast ? "search" : "idle";
    tell("Va bene, guardo la minimappa.");
    if (cast) send();
    rest();
    draw();
  }
  function end() {
    track?.stop();
    shared(null);
    worker?.postMessage({ type: "stop" });
    [track, worker, video, now, info, state, box] = [null, null, null, null, {}, "off", null];
    spots = new Map();
    surf = WAVE.fresh();
    rest();
    draw();
    changed();
  }
  function send() {
    worker?.postMessage({ type: "cast", cast: cast && { ...cast, target: target || cast.target } });
  }

  /* ---------- quello che arriva ---------- */

  async function heard(m) {
    // Gli ultimi messaggi possono arrivare a partita gia' finita.
    if (!cast && /^(state|seen|gone|view|all|waves)$/.test(m.type)) { m.view?.close(); return; }
    if (m.type === "state") { info = m; state = m.state; }
    if (m.type === "away") away = m.how;
    if (m.type === "doubt") { bared.set(m.id, Date.now() + 2000); moved(); return; }
    // Senza condivisione il riquadro indicato a mano si puo' usare solo da qui.
    if (m.type === "size") {
      size = { width: m.w, height: m.h };
      const mine = track?.quiet && savedBox();
      if (mine) worker?.postMessage({ type: "box", box: mine });
      return;
    }
    if (m.type === "seen") {
      const before = now?.key;
      const news = fresh(m.id, m.spot, m.at);
      now = m.spot;
      latest = { spot: m.spot, id: m.id, at: m.at };
      if (news) tell(`${champs.get(m.id).name}, ${m.spot.say}.`, true);
      if (news || before !== now.key) changed();
    }
    if (m.type === "gone") { now = null; changed(); }
    if (m.type === "waves") { WAVE.feed(surf, m.lanes, Date.now()); return; }
    if (m.type === "all") {
      box = m.box;
      for (const x of m.spots) spots.set(x.id, x);
      return moved();
    }
    if (m.type === "tick" && video?.videoWidth) { const picture = await createImageBitmap(video); worker?.postMessage({ type: "picture", picture }, [picture]); }
    if (m.type === "view") {
      const c = view.getContext("2d");
      c.drawImage(m.view, 0, 0, view.width, view.height);
      m.view.close();
      box = m.box;
      if (lay) {
        const n = Math.sqrt(lay.length);
        const px = new ImageData(n, n);
        for (let i = 0; i < lay.length; i++) px.data.set([150, 90, 255, lay[i]], i * 4);
        const h = el("canvas", { width: n, height: n });
        h.getContext("2d").putImageData(px, 0, 0);
        c.imageSmoothingQuality = "high";
        c.drawImage(h, 0, 0, view.width, view.height);
      }
      if (m.spot) { c.strokeStyle = "#fff"; c.lineWidth = 3; c.beginPath(); c.arc(m.spot.x * view.width, m.spot.y * view.height, 13, 0, 7); c.stroke(); }
      return;
    }
    if (m.type === "still") return choose(m.still);
    if (m.type === "error") state = "error";
    draw();
  }

  /* ---------- riquadro a mano, se da sola non la trova ---------- */

  function savedBox() {
    const { width: w, height: h } = track.getSettings();
    try { const b = JSON.parse(localStorage.getItem(SAVED)); return b && b.w === w && b.h === h ? b.box : null; } catch { return null; }
  }
  function choose(still) {
    const dialog = el("dialog", { className: "eyepick" });
    const c = el("canvas", { width: still.width, height: still.height });
    const g = c.getContext("2d");
    let box = null;
    const paint = () => {
      g.drawImage(still, 0, 0);
      if (box) { g.strokeStyle = "#c8aa6e"; g.lineWidth = still.width / 400; g.strokeRect(box.x, box.y, box.s, box.s); }
      ok.disabled = !box || box.s < 80;
    };
    const point = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (still.width / r.width), (e.clientY - r.top) * (still.height / r.height)]; };
    let from = null;
    c.onpointerdown = (e) => { from = point(e); c.setPointerCapture(e.pointerId); };
    c.onpointermove = (e) => {
      if (!from) return;
      const [x, y] = point(e);
      const s = Math.max(Math.abs(x - from[0]), Math.abs(y - from[1]));
      box = { x: x < from[0] ? from[0] - s : from[0], y: y < from[1] ? from[1] - s : from[1], s };
      paint();
    };
    c.onpointerup = () => { from = null; };
    const use = (b) => {
      if (b) localStorage.setItem(SAVED, JSON.stringify({ w: still.width, h: still.height, box: b })); else localStorage.removeItem(SAVED);
      worker?.postMessage({ type: "box", box: b });
      dialog.close();
    };
    const ok = el("button", { type: "button", className: "ghost", textContent: "È questa", onclick: () => use(box) });
    dialog.append(el("p", { textContent: "Trascina un riquadro sulla minimappa, da un angolo all'altro." }), c,
      el("div", { className: "marks3" }, ok, el("button", { type: "button", className: "ghost", textContent: "Cercala da sola", onclick: () => use(null) }), el("button", { type: "button", className: "ghost", textContent: "Annulla", onclick: () => dialog.close() })));
    dialog.onclose = () => { still.close(); dialog.remove(); };
    document.body.append(dialog);
    paint();
    dialog.showModal();
  }
  function download() {
    view.toBlob((b) => { const a = el("a", { href: URL.createObjectURL(b), download: "minimappa.png" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
  }

  /* ---------- per js/live.js ---------- */

  window.EloSight = {
    can,
    panel,
    on: () => state === "ok",
    now: () => now,
    // L'ultima volta che si e' visto: { id, spot, at } con at in millisecondi.
    latest: () => latest,
    // tell: dirlo a voce; changed: il pannello va rifatto; moved: ci sono posizioni
    // nuove; shared: lo schermo condiviso, o null quando si smette; glass e wake: la
    // finestra in gioco, che puo' leggere la minimappa senza condividere niente.
    wire(hooks) { ({ tell, changed, moved = moved, shared = shared, glass = glass, wake = wake } = hooks); },
    // Si puo' accendere: serve il programma, oppure un browser che condivide.
    ready: () => glass().can || can,
    // Tutti i nemici visti, anche quelli che adesso non si vedono: [{ id, x, y, at }].
    all: () => [...spots.values()],
    box: () => (state === "ok" ? box : null),
    // Le ondate adesso: { top, mid, bot } da js/wave.js, o null se non si guarda.
    waves(g) {
      if (!track || state !== "ok" || !g) return null;
      const one = (k) => WAVE.read(surf, k, { now: Date.now(), blue: g.blue, lost: { us: g.us.outer?.has(k), them: g.them.outer?.has(k) } });
      return Object.fromEntries(WAVE.KEYS.map((k) => [k, one(k)]));
    },
    // Sull'anteprima: 0-255 per quadrato, dall'alto, oppure null.
    heat(v) { lay = v; },
    // I segni di chi non si vede piu': restituisce quelli da disegnare adesso. rings: gli
    // anelli di pericolo, che chi guarda la minimappa non deve scambiare per minion.
    marks(list, rings = []) {
      const now = Date.now();
      const put = list.filter((m) => !(bared.get(m.id) > now));
      worker?.postMessage({ type: "marks", marks: put.map(({ id, x, y }) => ({ id, x, y })), rings: rings.map(({ x, y }) => ({ x, y })) });
      return put;
    },
    share: () => begin(false),
    draw,
    active: () => !!track,
    // Chi c'e' in partita. Senza argomenti: partita finita.
    game(g) {
      const ids = (s) => s.players.map((p) => p.id).filter(Boolean);
      // Basta la Landa: vale anche in rapida, nello strumento di allenamento e
      // contro pochi bot, dove un jungler puo' non esserci.
      const foes = g ? ids(g.them) : [];
      const next = foes.length && !g.result && g.rift && ids(g.us).length ? { target: g.hunter?.id || foes[0], hunter: g.hunter?.id || "", ours: ids(g.us), foes, blue: g.blue, all: true } : null;
      if (JSON.stringify(next) === JSON.stringify(cast)) return;
      cast = next;
      if (!cast?.foes.includes(target)) target = "";
      who.replaceChildren(...(cast?.foes || []).map((id) => el("option", { value: id, textContent: champs.get(id).name })));
      if (cast) who.value = target || cast.target;
      now = latest = null;
      spots = new Map();
      surf = WAVE.fresh();
      if (track) state = cast ? "search" : "idle";
      rest();
      send();
      draw();
    },
  };
  draw();
}
