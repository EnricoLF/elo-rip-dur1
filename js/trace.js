/*
 * L'ultima volta che si e' visto ogni nemico, e dove. Niente DOM.
 *
 * Tiene solo quello che si e' visto davvero: il punto sulla minimappa, letto da
 * js/eye-worker.js, e da quanto. Non prova a indovinare dove uno sta andando. Un nemico
 * si segna in base quando lo si sa: e' appena rinato, oppure sul tabellone ha un oggetto
 * che prima non aveva mentre nessuno lo vedeva, e gli oggetti si comprano solo li'.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const EYE = node ? require("./eye.js") : root.EloEye;
  const SHOP = node ? require("./shop.js") : root.EloShop;

  const WAIT = 3000;      // un acquisto conta se dopo cosi' tanto non lo si e' ancora rivisto
  const GONE = 2000;      // millisecondi senza vederlo: da qui conta come sparito
  const BUY = 250;        // di quanto oro deve crescere l'inventario: sotto sono pozioni o regali delle rune
  const FORGE = new Set(["Ornn"]);  // compra dove vuole
  const HOME = { true: [0.93, 0.07], false: [0.07, 0.93] }; // la loro base: in alto a destra se voi siete blu

  const fresh = () => ({ of: new Map() });
  const worth = (items) => (items || []).reduce((n, i) => n + SHOP.cost(i), 0);

  /*
   * Un giro. s: da fresh(); g: partita da coach.read(); spots: [{ id, x, y, at }] da
   * js/sight.js; now: millisecondi, lo stesso orologio di at.
   * Restituisce i nemici che adesso non si vedono e sono vivi, dal piu' recente:
   * [{ id, name, x, y, ago, home, say }]. ago: secondi da quando si e' visto o si e'
   * saputo; home: "" oppure perche' e' in base, "rinato" o "compra"; say: dove, a parole.
   * Chi non si e' mai visto non c'e'.
   */
  function step(s, { g, spots, now }) {
    const seen = new Map(spots.map((x) => [x.id, x]));
    const out = [];
    for (const p of g.them.players) {
      if (!p.id) continue;
      const m = s.of.get(p.id) || { worth: null, dead: false, spot: null, bought: 0 };
      s.of.set(p.id, m);
      const x = seen.get(p.id);
      if (x && x.at > m.bought) m.bought = 0;
      if (x && (!m.spot || x.at > m.spot.at)) m.spot = { x: x.x, y: x.y, at: x.at, home: "" };
      const visible = m.spot && !m.spot.home && now - m.spot.at < GONE;
      const total = worth(p.items);
      // Appena rinato e' nella sua base. Quando muore l'ultimo punto non serve piu'.
      if (p.dead) { m.spot = null; m.bought = 0; }
      else if (m.dead) m.spot = { at: now, home: "rinato" };
      // Un oggetto nuovo mentre non si vedeva: e' passato dalla base. Il tabellone pero' puo'
      // aggiornarsi proprio quando ricompare: si aspetta un attimo, e se si rivede non vale.
      else if (m.worth !== null && total >= m.worth + BUY && !visible && !FORGE.has(p.id)) m.bought = now;
      if (m.bought && now - m.bought >= WAIT) { m.spot = { at: m.bought, home: "compra" }; m.bought = 0; }
      m.dead = p.dead;
      m.worth = Math.max(p.dead ? 0 : m.worth ?? 0, total);
      if (p.dead || !m.spot || now - m.spot.at < GONE && !m.spot.home) continue;
      const [u, v] = m.spot.home ? HOME[g.blue] : [m.spot.x, m.spot.y];
      out.push({ id: p.id, name: p.name, x: u, y: v, ago: Math.floor((now - m.spot.at) / 1000), home: m.spot.home, say: m.spot.home ? "in base" : EYE.place(u, v, g.blue).say });
    }
    return out.sort((a, b) => a.ago - b.ago);
  }

  // Due segni nello stesso punto si coprirebbero: si spostano di poco, il piu' recente resta.
  function spread(list, gap = 0.085) {
    const put = [];
    for (const a of list) {
      let [x, y] = [a.x, a.y];
      for (let k = 0; k < 12 && put.some((b) => Math.hypot(b.x - x, b.y - y) < gap); k++) {
        const turn = (k * 2 * Math.PI) / 6 + (k >= 6 ? 0.5 : 0);
        const far = gap * (k >= 6 ? 1.8 : 1.05);
        [x, y] = [a.x + Math.cos(turn) * far, a.y + Math.sin(turn) * far].map((v) => Math.min(0.96, Math.max(0.04, v)));
      }
      put.push({ ...a, x, y });
    }
    return put;
  }

  // "8", "45", "1:20": corto, sta sotto un'icona della minimappa.
  const clock = (s) => (s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
  // La stessa cosa in una riga, per la pagina.
  function line(m) {
    const ago = `${clock(m.ago)}${m.ago < 60 ? " s" : ""} fa`;
    return m.home === "rinato" ? `rinato ${ago} nella sua base` : m.home ? `in base ${ago}: ha un oggetto nuovo` : `${ago}, ${m.say}`;
  }

  const api = { fresh, step, spread, clock, line, GONE };
  if (node) module.exports = api;
  else root.EloTrace = api;
})(typeof window !== "undefined" ? window : this);
