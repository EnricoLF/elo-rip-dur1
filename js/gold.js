/*
 * Il vantaggio in oro lungo la partita e i momenti che l'hanno cambiato. L'oro
 * e' quello degli oggetti che si vedono sul tabellone: quello in tasca agli altri il
 * gioco non lo dice, quindi la linea si muove quando si compra. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const EVERY = 10;     // secondi tra due punti
  const WORTH = { Barone: 7, inibitore: 6, drago: 4, Araldo: 3, torre: 3 };

  // s: [[secondi, differenza]], dal primo punto; con una partita nuova riparte.
  function feed(s, time, diff) {
    const last = s.at(-1);
    if (last && time < last[0] - 30) s.length = 0;
    else if (last && time - last[0] < EVERY) { if (time >= last[0]) last[1] = diff; return s; }
    s.push([Math.round(time), diff]);
    return s;
  }
  // Al massimo max numeri a distanza regolare, per la finestra in gioco.
  function line(s, max = 60) {
    if (s.length < 2) return [];
    const [a, b] = [s[0][0], s.at(-1)[0]];
    const n = Math.min(max, s.length);
    let i = 0;
    return Array.from({ length: n }, (_, k) => {
      const t = a + ((b - a) * k) / (n - 1);
      while (i < s.length - 1 && s[i + 1][0] <= t) i++;
      return Math.round(s[i][1]);
    });
  }
  // La versione da tenere in archivio: un punto al minuto circa.
  const thin = (s, max = 45) => { const k = Math.ceil(s.length / max); return s.filter((_, i) => i % k === 0 || i === s.length - 1); };
  const at = (s, t) => { let v = 0; for (const [u, d] of s) { if (u > t) break; v = d; } return v; };

  // Uccisioni vicine nel tempo sono lo stesso scontro.
  function fights(frags) {
    const out = [];
    for (const f of [...frags].sort((a, b) => a.t - b.t)) {
      const last = out.at(-1);
      if (last && f.t - last.end <= 18) { last.end = f.t; last[f.side]++; } else out.push({ t: f.t, end: f.t, us: 0, them: 0, [f.side]: 1 });
    }
    return out;
  }

  /*
   * I momenti della partita, in ordine: [{ t, side, text, w }]. g da coach.read().
   * Uno scontro e quello che si e' preso subito dopo stanno nella stessa riga.
   */
  function story(g, max = 12) {
    const list = [];
    const log = [...g.log].sort((a, b) => a.t - b.t);
    const used = new Set();
    const name = { drago: "un drago", Barone: "il Barone", Araldo: "l'Araldo", inibitore: "un inibitore", torre: "una torre" };
    const say = (items) => {
      const n = new Map();
      for (const x of items) n.set(x.what, (n.get(x.what) || 0) + 1);
      const parts = [...n].sort((a, b) => WORTH[b[0]] - WORTH[a[0]]).map(([w, k]) => (k === 1 ? name[w] : `${k} ${{ drago: "draghi", torre: "torri", inibitore: "inibitori" }[w] || w}`));
      return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : parts[0];
    };
    for (const f of fights(g.frags)) {
      const n = f.us + f.them;
      if (n < 3) continue;
      const side = f.us > f.them ? "us" : f.them > f.us ? "them" : "";
      const got = side ? log.filter((x) => x.side === side && x.t >= f.t - 5 && x.t <= f.end + 50) : [];
      got.forEach((x) => used.add(x));
      const score = `${Math.max(f.us, f.them)} a ${Math.min(f.us, f.them)}`;
      const head = side === "us" ? `Scontro vinto ${score}` : side === "them" ? `Scontro perso ${score}` : `Scontro pari, ${score}`;
      list.push({ t: Math.round(f.t), side, text: got.length ? `${head}, poi ${say(got)}` : head, w: n + got.reduce((s, x) => s + WORTH[x.what], 0) });
    }
    // Il resto, raggruppato quando cade insieme.
    let pack = null;
    for (const x of log) {
      if (used.has(x)) continue;
      if (pack && pack.side === x.side && x.t - pack.last <= 40) { pack.items.push(x); pack.last = x.t; continue; }
      pack = { t: x.t, last: x.t, side: x.side, items: [x] };
      list.push(pack);
    }
    for (const p of list) if (p.items) { const t = say(p.items); p.text = `${p.side === "us" ? "Avete preso" : "Hanno preso"} ${t}`; p.w = p.items.reduce((s, x) => s + WORTH[x.what], 0); }
    return list.sort((a, b) => b.w - a.w).slice(0, max).sort((a, b) => a.t - b.t).map(({ t, side, text, w }) => ({ t, side, text, w }));
  }

  // Il tratto di tre minuti che ha spostato di piu', oppure null se e' stato piatto.
  function swing(s, wide = 180) {
    let best = null;
    for (const [t, d] of s) {
      const from = t - wide;
      if (from < (s[0]?.[0] ?? 0)) continue;
      const move = d - at(s, from);
      if (!best || Math.abs(move) > Math.abs(best.move)) best = { from, to: t, move };
    }
    return best && Math.abs(best.move) >= 1500 ? best : null;
  }

  const api = { feed, line, thin, at, fights, story, swing, EVERY };
  if (node) module.exports = api;
  else root.EloGold = api;
})(typeof window !== "undefined" ? window : this);
