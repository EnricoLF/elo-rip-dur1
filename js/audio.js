/* Effetti sonori sintetizzati con Web Audio: nessun file da scaricare. */
(function () {
  let ctx = null;
  let out = null;
  let on = true;

  // Va chiamata da un click: prima i browser tengono l'audio bloccato.
  function wake() {
    if (!on) return;
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        out = ctx.createDynamicsCompressor();
        out.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
    } catch { ctx = null; }
  }
  const ready = () => on && ctx && ctx.state === "running";

  function tone({ type = "sine", from, to = from, at = 0, len, vol }) {
    if (!ready()) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + len + 0.02);
  }

  let hum = null;
  let noiseBuf = null;
  function noise({ at = 0, len, vol, from, to = from, q = 0.8 }) {
    if (!ready()) return;
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = noiseBuf;
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + len);
  }

  window.EloAudio = {
    wake,
    setOn(v) { on = v; if (v) wake(); else if (hum) this.hush(); },
    // k da 0 a 1: verso la fine del rullo il ticchettio sale di tono.
    tick(k = 0) { tone({ type: "triangle", from: 900 + 700 * k, to: 500, len: 0.035, vol: 0.12 + 0.12 * k }); },
    thunk() {
      tone({ from: 190, to: 55, len: 0.22, vol: 0.6 });
      noise({ len: 0.06, vol: 0.3, from: 1800, to: 500 });
    },
    // Il portale che si apre: un colpo basso e un soffio d'aria.
    gate() {
      tone({ type: "triangle", from: 70, to: 130, len: 0.5, vol: 0.4 });
      noise({ len: 0.6, vol: 0.2, from: 300, to: 2600, q: 0.5 });
    },
    heart() {
      tone({ from: 75, to: 42, len: 0.16, vol: 0.8 });
      tone({ from: 68, to: 38, at: 0.2, len: 0.2, vol: 0.6 });
    },
    // Energia che sale mentre gira il rullo; hush() la spegne.
    charge(ms) {
      this.hush();
      if (!ready()) return;
      const t = ctx.currentTime;
      const end = t + ms / 1000;
      const osc = ctx.createOscillator();
      const low = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(48, t);
      osc.frequency.exponentialRampToValueAtTime(130, end);
      low.type = "lowpass";
      low.frequency.setValueAtTime(120, t);
      low.frequency.exponentialRampToValueAtTime(900, end);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, end);
      osc.connect(low).connect(g).connect(out);
      osc.start(t);
      osc.stop(end + 2);
      hum = { osc, g };
    },
    hush() {
      if (!hum) return;
      const t = ctx.currentTime;
      hum.g.gain.cancelScheduledValues(t);
      hum.g.gain.setTargetAtTime(0.0001, t, 0.03);
      try { hum.osc.stop(t + 0.2); } catch { /* gia' fermo */ }
      hum = null;
    },
    // Accordo del reveal: sale di un gradino a ogni campione svelato.
    reveal(step) {
      this.hush();
      const root = 261.6 * 2 ** ([0, 2, 4, 5, 7][step % 5] / 12);
      [1, 1.26, 1.498, 2].forEach((m, i) => tone({ type: "triangle", from: root * m, at: i * 0.045, len: 0.7, vol: 0.2 }));
      noise({ len: 0.9, vol: 0.18, from: 6500, to: 4200, q: 0.4 });
      tone({ from: 120, to: 45, len: 0.3, vol: 0.6 });
    },
    // Accordo largo di campane, per la squadra al completo.
    finale() {
      [196, 293.7, 392, 493.9, 587.3, 784].forEach((f, i) => tone({ type: "triangle", from: f, at: i * 0.09, len: 1.8, vol: 0.16 }));
      tone({ from: 98, to: 49, len: 1.2, vol: 0.5 });
      noise({ at: 0.4, len: 1.6, vol: 0.12, from: 7000, to: 4000, q: 0.4 });
    },
  };
})();
