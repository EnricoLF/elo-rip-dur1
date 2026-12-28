/*
 * Quali giocate vale la pena rivedere, e da quando a quando: penta, quadra,
 * obiettivo rubato, uccisione da solo contro uno. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const BEFORE = 5;     // secondi prima della prima uccisione
  const AFTER = 2;      // ... e dopo l'ultima
  const LONG = 60;
  const NAME = { penta: "Pentakill", quadra: "Quadrupla", furto: "Obiettivo rubato", solo: "Uccisione in solitaria" };
  const RANK = ["penta", "quadra", "furto", "solo"];

  /*
   * g: da coach.read(). Restituisce [{ key, kind, title, from, to }] in secondi di
   * gioco. key resta uguale da una lettura all'altra; se una quadra diventa penta
   * il pezzo si allunga e cambia nome.
   */
  function find(g) {
    const mine = g.frags.filter((f) => f.mine).map((f) => f.t).sort((a, b) => a - b);
    const raw = g.feats.map((f) => {
      let start = f.t;
      if (f.n) {
        // Le uccisioni che hanno fatto la serie sono le ultime n fino a quel momento.
        const last = mine.filter((t) => t <= f.t + 1).slice(-f.n);
        if (last.length) start = last[0];
      }
      return { kind: f.kind, start, end: f.t };
    }).sort((a, b) => a.start - b.start);
    const out = [];
    for (const r of raw) {
      const last = out.at(-1);
      if (last && r.start <= last.end + BEFORE + AFTER) {
        last.end = Math.max(last.end, r.end);
        if (RANK.indexOf(r.kind) < RANK.indexOf(last.kind)) last.kind = r.kind;
      } else out.push({ ...r });
    }
    return out.map((r) => {
      const to = r.end + AFTER;
      return { key: `m${Math.round(r.start)}`, kind: r.kind, title: NAME[r.kind], from: Math.max(0, r.start - BEFORE, to - LONG), to };
    });
  }

  const api = { find, NAME, LONG, BEFORE, AFTER };
  if (node) module.exports = api;
  else root.EloMoments = api;
})(typeof window !== "undefined" ? window : this);
