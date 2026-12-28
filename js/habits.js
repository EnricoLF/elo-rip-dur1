/*
 * Che cosa si ripete nelle tue partite, dal diario che resta in questo browser
 * (js/diary.js). Da qui una cosa sola su cui concentrarsi nella prossima, e quali
 * consigli contano di piu' per te. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const SHOP = node ? require("./shop.js") : root.EloShop;
  const LAST = 10;      // si guardano le ultime dieci
  const LEAST = 3;      // sotto queste non si dice niente

  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");

  /*
   * past: le partite tenute da diary.keep(), la piu' recente per prima.
   * Restituisce [{ id, title, line, lift, bad }] dalla piu' importante. lift:
   * quanto alzare i consigli con quell'inizio, se e' una cosa da correggere.
   */
  function read(past) {
    // Le partite viste a pezzi non fanno media.
    const games = past.filter((g) => (g.blind || 0) < 180 && (g.from || 0) < 240).slice(0, LAST);
    if (games.length < LEAST) return [];
    const out = [];
    const rich = mean(games.map((g) => g.rich || 0));
    if (rich >= 120) out.push({ id: "oro", w: rich / 60, bad: true, lift: ["back", "buy", "part"], title: "Torna prima a spendere", line: `Tieni fermi più di 1.500 di oro per ${Math.round(rich / 60)} minuti a partita, nei primi venti.` });
    const care = mean(games.map((g) => g.costly?.length || 0));
    if (care >= 0.8) out.push({ id: "morti", w: care * 2.5, bad: true, lift: ["dragon", "soul", "baron", "elder", "short"], title: "Vivo quando nasce l'obiettivo", line: `In media ${care.toFixed(1).replace(".", ",")} morti a partita regalano un obiettivo a loro.` });
    const farm = games.filter((g) => g.role !== "support" && g.cs10 !== null).map((g) => SHOP.farm({ id: g.champ, role: g.role, cs: g.cs10, minute: 10 })?.gap).filter((v) => Number.isFinite(v));
    if (farm.length >= LEAST) {
      const gap = mean(farm);
      if (gap <= -8) out.push({ id: "minion", w: -gap / 4, bad: true, lift: ["farm"], title: "Minion nei primi dieci minuti", line: `Al 10' ne hai ${num(-gap)} meno di chi gioca gli stessi campioni.` });
      else if (gap >= 6) out.push({ id: "minion", w: 0.5, bad: false, lift: [], title: "Minion", line: `Al 10' ne hai ${num(gap)} più di chi gioca gli stessi campioni.` });
    }
    const deaths = mean(games.map((g) => g.deaths || 0));
    if (deaths >= 7) out.push({ id: "troppe", w: deaths - 5, bad: true, lift: ["gap", "threat", "jg"], title: "Meno morti", line: `In media ${deaths.toFixed(1).replace(".", ",")} a partita.` });
    return out.sort((a, b) => b.bad - a.bad || b.w - a.w).map(({ w, ...x }) => x);
  }

  /*
   * I consigli di coach.advise() riordinati sulle tue abitudini: quelli che
   * toccano una cosa da correggere salgono, quelli che hai segnato piu' volte come
   * sbagliati scendono. I momenti urgenti (da 84 in su) non si toccano.
   */
  function order(tips, list, past = []) {
    const lift = new Set(list.filter((x) => x.bad).slice(0, 2).flatMap((x) => x.lift));
    const votes = new Map();
    for (const g of past) for (const t of g.tips || []) if (t.vote) votes.set(t.kind, (votes.get(t.kind) || 0) + (t.vote === "si" ? 1 : -1));
    const w = (t) => {
      if (t.weight >= 84) return t.weight;
      const kind = t.id.split("-")[0];
      const v = votes.get(kind) || 0;
      return Math.min(83, t.weight + (lift.has(kind) ? 12 : 0) + Math.max(-15, Math.min(6, v * 3)));
    };
    return tips.map((t) => ({ t, w: w(t) })).sort((a, b) => b.w - a.w).map((x) => x.t);
  }

  const api = { read, order };
  if (node) module.exports = api;
  else root.EloHabits = api;
})(typeof window !== "undefined" ? window : this);
