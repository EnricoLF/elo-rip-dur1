/*
 * Le clip delle giocate migliori, dallo schermo gia' condiviso per la minimappa e
 * con l'audio del gioco. Mai il microfono. Spente finche' non le accende chi gioca.
 *
 * Si registra a pezzi di un minuto e mezzo e si tengono solo gli ultimi: quando
 * c'e' una giocata (js/moments.js) i pezzi che la contengono si mettono da parte, e
 * a partita finita si ritaglia la clip. Tutto resta in questo browser.
 */
{
  const { $, el, champIcon, champs } = window.EloApp;
  const M = window.EloMoments;
  const KEEP = "elo-clip-accese";
  const PIECE = 90000;    // quanto dura un pezzo
  const LEAVE = 3;        // pezzi finiti da tenere, se nessuno li vuole
  const MOST = 30;        // clip salvate: oltre, via la piu' vecchia
  const TYPE = ["video/mp4;codecs=avc1.64002a,mp4a.40.2", "video/webm;codecs=h264,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => window.MediaRecorder?.isTypeSupported(t)) || "";
  const can = !!TYPE && !!window.indexedDB;

  let on = false;
  try { on = can && localStorage.getItem(KEEP) === "1"; } catch { /* spente */ }

  /* ---------- archivio ---------- */

  const db = () => new Promise((ok, no) => {
    const r = indexedDB.open("elo-clip", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("clip", { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  async function store(mode, act) {
    const d = await db();
    try {
      return await new Promise((ok, no) => { const t = d.transaction("clip", mode); const r = act(t.objectStore("clip")); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
    } finally { d.close(); }
  }

  /* ---------- registrare ---------- */

  let stream = null;
  let running = null;         // { rec, from }
  let pieces = [];            // { from, to, blob }, in millisecondi
  let wanted = new Map();     // giocate di questa partita: key -> { ..., a, b }
  let turn = 0;
  let trouble = "";
  function start() {
    const piece = { from: Date.now(), parts: [] };
    const rec = new MediaRecorder(stream, { mimeType: TYPE, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128e3 });
    rec.ondataavailable = (e) => { if (e.data.size) piece.parts.push(e.data); };
    piece.done = new Promise((ok) => {
      rec.onstop = () => {
        if (piece.parts.length) pieces.push({ from: piece.from, to: Date.now(), blob: new Blob(piece.parts, { type: TYPE.split(";")[0] }) });
        // Restano gli ultimi, e quelli dove c'e' una giocata.
        pieces = pieces.filter((p, i) => i >= pieces.length - LEAVE || [...wanted.values()].some((w) => w.a < p.to && w.b > p.from));
        ok();
      };
    });
    rec.start();
    running = { rec, done: piece.done };
  }
  // Il pezzo nuovo comincia prima di chiudere il vecchio: in mezzo non si perde niente.
  function next() { const old = running; start(); old?.rec.stop(); }
  async function finish() {
    clearInterval(turn);
    const old = running;
    running = null;
    if (old && old.rec.state !== "inactive") { old.rec.stop(); await old.done; }
  }
  async function share(s) {
    await finish();
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    if (!s) { cut(); return; }
    if (!on) return;
    try {
      const [video] = s.getVideoTracks();
      const copy = video.clone();
      // La minimappa vuole lo schermo intero, alla clip basta il Full HD.
      await copy.applyConstraints({ height: { max: 1080 }, frameRate: { max: 30 } }).catch(() => {});
      stream = new MediaStream([copy, ...s.getAudioTracks()]);
      start();
      turn = setInterval(next, PIECE);
      trouble = s.getAudioTracks().length ? "" : "Lo schermo è condiviso senza audio: le clip saranno mute. Per averlo, spunta \"Condividi l'audio\" quando il browser chiede lo schermo.";
    } catch { trouble = "Non riesco a registrare lo schermo."; }
    draw();
  }

  // Una lettura della partita: ci sono giocate nuove? at: quando e' stata fatta.
  let clock = -1;
  let about = {};
  function game(g) {
    if (!g) { if (clock >= 0) { clock = -1; over(); } return; }
    if (g.time < clock - 30) wanted.clear();
    clock = g.time;
    about = { champ: g.me?.id || "", min: Math.floor(g.time / 60) };
    if (!stream && !wanted.size) return;
    const real = (t) => Date.now() - (g.time - t) * 1000;
    for (const m of M.find(g)) {
      const old = wanted.get(m.key);
      // Le uccisioni di prima di accendere non ci sono: non si promette niente.
      if (!old && (!stream || real(m.to) < Date.now() - 60000)) continue;
      wanted.set(m.key, { ...m, ...about, min: Math.floor(m.to / 60), a: old?.a ?? real(m.from), b: Math.max(old?.b ?? 0, real(m.to)) });
    }
    if (g.result) over();
  }
  // Fine partita: si chiude il pezzo in corso e si ritagliano le clip.
  let closing = false;
  async function over() {
    if (closing || !wanted.size) return;
    closing = true;
    const live = !!stream;
    await finish();
    await cut();
    if (live && stream && on) { start(); turn = setInterval(next, PIECE); }
    closing = false;
  }

  /* ---------- ritagliare ---------- */

  let doing = "";
  const seen = () => new Promise((ok) => { if (!document.hidden) return ok(); const f = () => { if (!document.hidden) { document.removeEventListener("visibilitychange", f); ok(); } }; document.addEventListener("visibilitychange", f); });
  async function cut() {
    const list = [...wanted.values()];
    const mine = pieces;
    wanted = new Map();
    pieces = [];
    for (const [i, w] of list.entries()) {
      // I pezzi che la contengono, senza ripetere la parte che si sovrappone.
      const parts = [];
      let from = w.a;
      for (const p of mine) if (p.to > from && p.from < w.b) { const a = Math.max(from, p.from); parts.push({ blob: p.blob, a: (a - p.from) / 1000, b: (Math.min(w.b, p.to) - p.from) / 1000 }); from = p.to; }
      if (!parts.length) continue;
      doing = `Preparo le clip: ${i + 1} di ${list.length}. Lascia aperta questa pagina.`;
      draw();
      try {
        // Una scheda nascosta non disegna: se succede a meta', si rifa' da capo.
        let blob = null;
        for (let n = 0; n < 4 && !blob; n++) {
          await seen();
          let gone = false;
          const note = () => { gone ||= document.hidden; };
          document.addEventListener("visibilitychange", note);
          const made = await trim(parts).finally(() => document.removeEventListener("visibilitychange", note));
          if (!gone) blob = made;
        }
        if (blob?.size) await store("readwrite", (s) => s.put({ id: `${Date.now()}-${w.key}`, at: Math.round(w.b), title: w.title, kind: w.kind, champ: w.champ, min: w.min, blob }));
      } catch { trouble = "Una clip non si è salvata: forse manca spazio sul disco."; }
    }
    if (list.length) {
      const all = await store("readonly", (s) => s.getAllKeys()).catch(() => []);
      for (const id of all.slice(0, Math.max(0, all.length - MOST))) await store("readwrite", (s) => s.delete(id));
    }
    doing = "";
    draw();
  }
  // Rivede i tratti che servono, senza farli sentire, e li registra di nuovo.
  async function trim(parts) {
    const c = el("canvas", { width: 1280, height: 720 });
    const g = c.getContext("2d");
    const sound = new AudioContext();
    const to = sound.createMediaStreamDestination();
    const out = [];
    let rec = null;
    const urls = [];
    try {
      for (const p of parts) {
        const v = el("video", { playsInline: true, preload: "auto" });
        const url = URL.createObjectURL(p.blob);
        urls.push(url);
        v.src = url;
        await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; });
        // Un video appena registrato non sa quanto dura finche' non lo si scorre.
        if (!Number.isFinite(v.duration)) await new Promise((ok) => { v.ontimeupdate = () => { v.ontimeupdate = null; ok(); }; v.currentTime = 1e7; });
        const end = Number.isFinite(v.duration) && v.duration > p.a + 0.5 ? Math.min(p.b, v.duration) : p.b;
        await new Promise((ok) => { v.onseeked = ok; v.currentTime = Math.min(p.a, Math.max(0, end - 0.1)); });
        // Con questo collegamento il suono va solo nella clip, non nelle casse.
        sound.createMediaElementSource(v).connect(to);
        await sound.resume();
        if (!rec) {
          [c.width, c.height] = [v.videoWidth, v.videoHeight];
          rec = new MediaRecorder(new MediaStream([...c.captureStream(30).getVideoTracks(), ...to.stream.getAudioTracks()]), { mimeType: TYPE, videoBitsPerSecond: 6e6 });
          rec.ondataavailable = (e) => { if (e.data.size) out.push(e.data); };
          g.drawImage(v, 0, 0, c.width, c.height);
          rec.start();
        } else if (rec.state === "paused") rec.resume();
        await v.play();
        await new Promise((ok) => {
          const limit = setTimeout(ok, (end - p.a) * 1000 + 5000);
          const step = () => { g.drawImage(v, 0, 0, c.width, c.height); if (v.currentTime >= end || v.ended) { clearTimeout(limit); ok(); } else requestAnimationFrame(step); };
          step();
        });
        rec.pause();
        v.pause();
      }
      if (!rec) return null;
      await new Promise((ok) => { rec.onstop = ok; rec.stop(); });
      return new Blob(out, { type: TYPE.split(";")[0] });
    } finally { urls.forEach((u) => URL.revokeObjectURL(u)); sound.close(); }
  }

  /* ---------- nella pagina ---------- */

  const box = $("clips");
  const urls = new Set();
  const size = (n) => `${Math.max(0.1, n / 1048576).toLocaleString("it-IT", { maximumFractionDigits: 1 })} MB`;
  async function draw() {
    settings.lastElementChild.textContent = !can ? "Questo browser non sa registrare lo schermo." : trouble || (on ? "Partono la prossima volta che accendi la minimappa: si registra lo stesso schermo." : "");
    const list = can ? (await store("readonly", (s) => s.getAll()).catch(() => [])) || [] : [];
    box.hidden = !list.length && !doing;
    for (const u of urls) URL.revokeObjectURL(u);
    urls.clear();
    const row = (c) => {
      const url = URL.createObjectURL(c.blob);
      urls.add(url);
      const v = el("video", { src: url, controls: true, preload: "metadata" });
      v.setAttribute("aria-label", c.title);
      const file = `${c.title.toLowerCase().replace(/ /g, "-")}-${new Date(c.at).toLocaleDateString("sv")}.${/mp4/.test(c.blob.type) ? "mp4" : "webm"}`;
      return el("li", {}, v, el("div", {}, champs.has(c.champ) ? champIcon(c.champ) : "", el("b", { textContent: c.title }), el("span", { textContent: `minuto ${c.min}, ${new Date(c.at).toLocaleDateString("it-IT")}, ${size(c.blob.size)}` })),
        el("div", { className: "marks3" }, el("a", { className: "line", href: url, download: file, textContent: "Scarica" }), el("button", { type: "button", className: "line", textContent: "Cancella", onclick: async () => { await store("readwrite", (s) => s.delete(c.id)); draw(); } })));
    };
    box.replaceChildren(el("h3", { textContent: "Le tue clip" }), el("p", { className: "fine", role: "status", textContent: doing || `${list.length} di ${MOST}, in tutto ${size(list.reduce((n, c) => n + c.blob.size, 0))}. Restano in questo browser.` }), el("ul", { className: "cliplist" }, ...list.reverse().map(row)));
  }
  const toggle = el("input", { type: "checkbox", checked: on, disabled: !can, onchange: () => { on = toggle.checked; try { localStorage.setItem(KEEP, on ? "1" : ""); } catch { /* vale per questa volta */ } if (!on) { finish(); pieces = []; wanted.clear(); } draw(); } });
  const settings = el("div", {}, el("h3", { textContent: "Clip" }), el("label", { className: "switch" }, toggle, el("i"), el("span", {}, el("b", { textContent: "Salva le giocate migliori" }), "Penta, quadruple, obiettivi rubati e uccisioni in solitaria, con l'audio del gioco e mai il microfono. Impegna un po' la scheda video.")), el("p", { className: "fine" }));

  window.EloClips = { wants: () => on, share, game, settings };
  draw();
}
