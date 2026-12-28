/*
 * Chi segnalare sulla minimappa. Parte solo da quello che si vede gia' li': dove
 * sono adesso le icone dei nemici, lette da js/eye-worker.js. Niente DOM.
 *
 *   pericolo  un nemico che non e' il tuo avversario arriva vicino alla tua corsia,
 *             finche' la loro torre esterna in quella corsia e' in piedi;
 *   roaming   un nemico di corsia si vede lontano dalla sua, nella fase di corsia;
 *   jungler   il loro jungler, ovunque si veda.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const EYE = node ? require("./eye.js") : root.EloEye;

  const KIND = { danger: 0, roam: 1, jungle: 2 };
  const LANING = 900;     // dopo il quarto d'ora non e' piu' fase di corsia
  const NEAR = 2500;      // quanto e' vicino alla corsia, in unita' di gioco
  const TIGHT = 1300;     // ... se e' ancora nel suo bosco
  const FAR = 3000;       // quanto e' lontano dalla sua corsia chi va in giro
  const STAY = 4000;      // il segnale resta un po' dopo che sparisce
  const AGAIN = 30000;    // lo stesso nemico: un pericolo nuovo solo dopo tutto questo tempo fuori

  // Le corsie, dalla base blu a quella rossa.
  const LANES = {
    top: [[1100, 3300], [1150, 10800], [2300, 12800], [4200, 13750], [11600, 13850]],
    mid: [[3300, 3300], [11600, 11600]],
    bot: [[3300, 1100], [10800, 1150], [12800, 2300], [13750, 4200], [13850, 11600]],
  };
  const LANE = { top: "top", mid: "mid", adc: "bot", support: "bot" };

  // Quanto dista un punto da una corsia, e a che punto della corsia e' (0 base blu, 1 rossa).
  function along([x, y], line) {
    let [best, at, done, total] = [Infinity, 0, 0, 0];
    const parts = line.slice(1).map((b, i) => { const a = line[i]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); total += l; return [a, b, l]; });
    for (const [a, b, l] of parts) {
      const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (l * l)));
      const d = Math.hypot(x - a[0] - t * (b[0] - a[0]), y - a[1] - t * (b[1] - a[1]));
      if (d < best) [best, at] = [d, (done + t * l) / total];
      done += l;
    }
    return { d: best, at };
  }
  const game = (s) => [s.x * 14990 - 120, (1 - s.y) * 15100 - 120];

  // Fino a dove vale "vicino alla mia corsia": dalla vostra torre interna alla loro esterna.
  function close(spot, lane, blue) {
    const { d, at } = along(game(spot), LANES[lane]);
    const mine = blue ? at : 1 - at;
    if (mine < 0.06 || mine > 0.78) return false;
    const { key } = EYE.place(spot.x, spot.y, blue);
    return d <= (/^their-/.test(key) ? TIGHT : NEAR);
  }
  function away(spot, role, blue) {
    if (!LANE[role] || EYE.place(spot.x, spot.y, blue).key === "base") return false;
    return along(game(spot), LANES[LANE[role]]).d > FAR;
  }

  const fresh = () => ({ count: 0, told: new Map(), roamed: new Map() });

  /*
   * Un giro. s: da fresh(); g: partita da coach.read(); spots: [{ id, role, x, y,
   * at }], l'ultima volta che si e' visto ognuno, con at nello stesso orologio di
   * now (millisecondi); on: { danger, roam, jungle }, quali avvisi servono.
   * Restituisce { pulses, frame, alarm, news }: pulses per la finestra in gioco,
   * frame se c'e' un pericolo adesso, alarm un numero che cresce a ogni pericolo
   * nuovo, news [{ kind, id, spot }] quello che e' appena successo.
   */
  function step(s, { g, spots, now, on = {} }) {
    const news = [];
    const lane = LANE[g.me?.role];
    const early = g.time < LANING;
    const laning = early && lane && !g.me.dead && !g.them.outer?.has(lane);
    const dead = new Set(g.them.players.filter((p) => p.dead).map((p) => p.id));
    // In bot l'avversario di corsia sono due.
    const facing = (role) => LANE[role] === lane && role !== "jungle";
    const pulses = [];
    let frame = false;
    for (const x of spots) {
      if (now - x.at > STAY || dead.has(x.id)) continue;
      const hunter = x.role === "jungle";
      const danger = on.danger && laning && !facing(x.role) && close(x, lane, g.blue);
      const roam = on.roam && early && !hunter && away(x, x.role, g.blue);
      if (danger) {
        frame = true;
        if (now - (s.told.get(x.id) ?? -Infinity) > AGAIN) { s.count++; news.push({ kind: "danger", id: x.id, spot: x }); }
        s.told.set(x.id, now);
      } else if (roam) {
        if (now - (s.roamed.get(x.id) ?? -Infinity) > AGAIN) news.push({ kind: "roam", id: x.id, spot: x });
        s.roamed.set(x.id, now);
      }
      const kind = danger ? "danger" : hunter && on.jungle ? "jungle" : roam ? "roam" : "";
      if (kind) pulses.push({ kind: KIND[kind], x: x.x, y: x.y, id: x.id });
    }
    return { pulses, frame, alarm: s.count, news };
  }

  const api = { step, fresh, along, close, away, LANES, LANE, KIND, STAY };
  if (node) module.exports = api;
  else root.EloAlarm = api;
})(typeof window !== "undefined" ? window : this);
