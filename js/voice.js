/*
 * Il coach a richiesta. Un tocco del tasto dice la mossa di adesso; tenendolo
 * premuto si fa una domanda a voce. Le risposte vengono dalle regole di js/ask.js e,
 * se e' aperto Avvia-coach.bat, da Claude (coach/coach.mjs). Le stesse cose si
 * possono chiedere scrivendo nella pagina.
 */
{
  const { $, el } = window.EloApp;
  const A = window.EloAsk;
  const { speakable } = window.EloTeam;
  const KEEP = "elo-voce";
  const synth = window.speechSynthesis;
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const LATE = 6000;      // dopo cosi' si risponde con quello che si sa gia'
  const HELP = "A questa non so rispondere da solo. Prova con: cosa compro, dov'è il jungler, quando nasce il drago, come gioco contro il mio avversario.";

  let cfg = { mic: false, voice: "", rate: 1.05 };
  try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem(KEEP)) }; } catch { /* scelte normali */ }
  const store = () => { try { localStorage.setItem(KEEP, JSON.stringify(cfg)); } catch { /* vale per questa volta */ } };

  /* ---------- la voce che parla ---------- */

  const voices = () => (synth ? synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("it")) : []);
  // Se non se ne e' scelta una: la migliore tra quelle che restano sul computer.
  const GOOD = /natural|premium|enhanced|neural/i;
  const chosen = () => { const all = voices(); return all.find((v) => v.voiceURI === cfg.voice) || all.find((v) => v.localService && GOOD.test(v.name)) || all.find((v) => v.localService) || all[0] || null; };
  function talk(text, { rate = cfg.rate, over = false } = {}) {
    if (!synth || !text) return;
    if (over) synth.cancel();
    const u = new SpeechSynthesisUtterance(speakable(text));
    Object.assign(u, { rate, lang: "it-IT", voice: chosen() });
    synth.speak(u);
  }

  /* ---------- domanda e risposta ---------- */

  let context = () => null;
  let changed = () => {};
  let coach = false;
  let now = null;        // { id, q, a, busy, who }
  let serial = Date.now() % 1e9;
  let timer = 0;
  const set = (v) => { now = v; draw(); changed(); };

  function ask(q, tap = false) {
    clearTimeout(timer);
    synth?.cancel();
    const id = ++serial;
    const ctx = context();
    if (!ctx) return set({ id, q, a: "Non c'è una partita in corso.", who: "" });
    const ready = tap ? A.call(ctx) : A.answer(ctx, q);
    const local = () => { set({ id, q, a: ready || HELP, who: "" }); talk(ready || HELP); };
    if (!coach || (!tap && ready && A.sharp(q))) return local();
    set({ id, q, a: "", busy: true, who: "Claude" });
    // Se Claude tarda si risponde con le regole, se una risposta c'e'; quello che
    // arriva dopo non conta, perche' il numero della domanda e' cambiato.
    timer = setTimeout(() => {
      if (now?.id !== id || now.a) return;
      const text = ready || "Claude non ha risposto in tempo.";
      set({ id: ++serial, q, a: text, who: "" });
      talk(text);
    }, ready ? LATE : LATE * 2);
    fetch("/coach", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, text: tap ? "Cosa faccio adesso?" : q, state: A.state(ctx) }) })
      .then((r) => r.json()).then((r) => { if (!r.ok) throw new Error("nessun coach"); }).catch(() => { if (now?.id === id && !now.a) { clearTimeout(timer); local(); } });
  }
  // Un pezzo di risposta da Claude: una frase alla volta.
  function heard({ id, text, end, error }) {
    if (now?.id !== id) return;
    clearTimeout(timer);
    if (error && !now.a) {
      const ctx = context();
      const ready = ctx && (now.q === "Adesso" ? A.call(ctx) : A.answer(ctx, now.q));
      set({ ...now, a: ready || error, busy: false, who: ready ? "" : "Claude" });
      return talk(ready || error);
    }
    if (text) talk(text);
    set({ ...now, a: [now.a, text].filter(Boolean).join(" "), busy: !end });
  }

  /* ---------- il microfono ---------- */

  let rec = null;
  let wait = 0;
  let local = false;
  // Se il browser sa trascrivere sul computer, la voce non esce da li'.
  const lang = { langs: ["it-IT"], processLocally: true };
  async function check() { try { local = (await Speech.available(lang)) === "available"; } catch { local = false; } return local; }
  function listen() {
    clearTimeout(timer);
    synth?.cancel();
    if (!Speech || !cfg.mic) return set({ id: ++serial, q: "", a: Speech ? "Per fare domande a voce accendi il microfono dalla pagina, alla voce Coach." : "Questo browser non sa ascoltare: usa Chrome o Edge.", who: "" });
    stop();
    rec = new Speech();
    rec.lang = "it-IT";
    rec.interimResults = true;
    rec.continuous = true;
    if (local) rec.processLocally = true;
    let text = "";
    const mine = rec;
    let done = false;
    const finish = (why = "") => {
      if (done) return;
      done = true;
      clearTimeout(wait);
      if (rec === mine) rec = null;
      if (text.trim()) return ask(text.trim());
      set({ id: ++serial, q: "", a: why || "Non ho sentito la domanda.", who: "" });
    };
    mine.finish = finish;
    mine.onresult = (e) => { text = [...e.results].map((r) => r[0].transcript).join(" ").replace(/\s+/g, " "); set({ id: serial, q: text, a: "", busy: true, who: "Ti ascolto" }); };
    mine.onend = () => finish();
    mine.onerror = (e) => { if (/not-allowed|service/.test(e.error)) finish("Il microfono è bloccato: controlla il permesso nel browser."); else if (e.error === "network") finish("La trascrizione non è raggiungibile."); };
    set({ id: ++serial, q: "", a: "", busy: true, who: "Ti ascolto" });
    try { mine.start(); } catch { finish("Il microfono non parte."); }
  }
  function stop() {
    if (!rec) return;
    const mine = rec;
    try { mine.stop(); } catch { /* gia' fermo */ }
    // L'ultimo pezzo arriva un attimo dopo aver lasciato il tasto.
    clearTimeout(wait);
    wait = setTimeout(() => mine.finish(), 2500);
  }
  async function turn(on) {
    if (on) {
      try { for (const t of (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks()) t.stop(); } catch { note.textContent = "Il browser non ha dato il permesso per il microfono."; return draw(); }
      await check();
    }
    cfg.mic = on;
    store();
    note.textContent = "";
    draw();
  }

  /* ---------- nella pagina ---------- */

  const input = el("input", { type: "text", placeholder: "Cosa compro? Come gioco contro Zed?", autocomplete: "off", maxLength: 200 });
  input.setAttribute("aria-label", "Chiedi al coach");
  const form = el("form", { onsubmit: (e) => { e.preventDefault(); const q = input.value.trim(); if (q) ask(q); input.value = ""; } }, input, el("button", { className: "ghost", textContent: "Chiedi" }), el("button", { type: "button", className: "ghost", textContent: "Cosa faccio adesso?", onclick: () => ask("Adesso", true) }));
  const said = el("div", { className: "said" });
  said.setAttribute("role", "status");
  const panel = el("div", { className: "coach" }, el("h3", { textContent: "Coach" }), form, said);
  const note = el("p", { className: "fine" });
  note.setAttribute("role", "status");
  const mic = el("button", { type: "button", className: "ghost", onclick: () => turn(!cfg.mic) });
  const which = el("select", { onchange: () => { cfg.voice = which.value; store(); talk("Va bene, parlo così."); } });
  const speed = el("input", { type: "range", min: 0.8, max: 1.5, step: 0.05, value: cfg.rate, onchange: () => { cfg.rate = +speed.value; store(); talk("Va bene, parlo così."); } });
  const about = el("p", { className: "fine" });
  const mind = el("p", { className: "fine" });
  const settings = el("div", {}, el("h3", { textContent: "Coach a richiesta" }), about, el("div", { className: "marks3" }, mic), note,
    el("div", { className: "voicepick" }, el("label", {}, "Voce", which), el("label", {}, "Velocità", speed)), mind);
  function draw() {
    said.replaceChildren(...(now ? [now.q && now.q !== "Adesso" ? el("p", { className: "asked", textContent: now.q }) : "", el("p", { textContent: now.a || (now.who === "Ti ascolto" ? "Ti ascolto…" : "Ci penso…") }), now.a && now.who === "Claude" ? el("p", { className: "fine", textContent: "Risposta di Claude, da quello che si vede sul tabellone. Può sbagliare." }) : ""] : []));
    const key = window.EloPanels.key();
    about.textContent = `${key && key !== "Nessuno" ? `In partita tocca ${key} per sapere la prossima mossa. Tienilo premuto per fare una domanda, al massimo dieci secondi.` : "Scegli un tasto del coach nei riquadri per usarlo in partita."} Il tasto arriva anche al gioco.`;
    mic.hidden = !Speech;
    mic.textContent = cfg.mic ? "Microfono acceso: spegni" : "Accendi il microfono";
    mic.setAttribute("aria-pressed", cfg.mic);
    if (!note.textContent) note.textContent = !Speech ? "Questo browser non sa trascrivere la voce: per le domande a voce usa Chrome o Edge." : !cfg.mic ? "Si ascolta solo mentre tieni premuto il tasto. Se il browser non sa trascrivere da solo, manda la voce al suo servizio (Google per Chrome, Microsoft per Edge)." : local ? "La voce viene trascritta su questo computer." : "La voce viene trascritta dal servizio del browser, su internet.";
    mind.textContent = coach ? "Claude è collegato: risponde alle domande più difficili." : "Le risposte vengono dalle regole dell'app. Per domande libere apri Avvia-coach.bat: usa Claude con la tua chiave, a pagamento.";
    const list = voices();
    which.parentElement.hidden = speed.parentElement.hidden = !list.length;
    which.replaceChildren(...list.map((v) => el("option", { value: v.voiceURI, textContent: v.name.replace(/^Microsoft |^Google /, "") + (v.localService ? "" : " (via internet)") })));
    which.value = chosen()?.voiceURI || "";
  }
  synth?.addEventListener?.("voiceschanged", draw);
  if (cfg.mic && Speech) check().then(draw);

  // Le frasi della risposta, una per riga, per il riquadro in gioco.
  const lines = (a) => a.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 6);
  window.EloVoice = {
    panel, settings, talk, ask,
    wire(h) { ({ context, changed } = { context, changed, ...h }); draw(); },
    coach(on) { coach = on; draw(); },
    heard,
    deed(what) { if (what === "chiama") ask("Adesso", true); else if (what === "ascolta") listen(); else if (what === "basta") stop(); },
    block: () => (now ? { pane: "risposta", tone: "first", title: now.q && now.q !== "Adesso" ? now.q : now.busy ? now.who : "Adesso", lines: now.a ? lines(now.a) : now.q && now.busy ? [now.who === "Ti ascolto" ? "Ti ascolto…" : "Ci penso…"] : [] } : null),
    clear() { clearTimeout(timer); if (now) set(null); },
    draw,
  };
  draw();
}
