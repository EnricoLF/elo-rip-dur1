/*
 * Le ondate, lette dalla minimappa: dove si incontrano i minion delle tre corsie e
 * da che parte si stanno spostando. Niente DOM.
 *
 * Sulla minimappa ogni minion e' un puntino pieno: azzurro i vostri, rosso i loro, da
 * qualsiasi lato si giochi. Quelli nemici ci sono solo quando qualcuno li vede. Per gli
 * altri vale l'orologio: le due squadre fanno uscire le ondate insieme e i minion
 * camminano uguale, quindi un'ondata che nessuno ha toccato si incontra a meta' strada.
 * Colori e misure vengono da uno screenshot vero a 1920x1080.
 */
(function (root) {
  const SIDE = 256;

  /* ---------- le corsie ---------- */

  // La strada dei minion dalla base blu a quella rossa, in coordinate di gioco, e le torri
  // della corsia dalla piu' esterna. Le posizioni delle torri sono quelle del gioco.
  const LANES = {
    top: { road: [[1750, 1750], [1200, 3600], [1200, 11300], [1700, 12650], [2700, 13350], [4000, 13700], [11600, 13700], [13100, 13150]], blue: [[981, 10441], [1512, 6699], [1169, 4287]], red: [[4318, 13875], [7943, 13411], [10481, 13650]] },
    mid: { road: [[1750, 1750], [13100, 13150]], blue: [[5846, 6396], [5048, 4812], [3651, 3696]], red: [[8955, 8510], [9767, 10113], [11134, 11207]] },
    bot: { road: [[1750, 1750], [3600, 1180], [11300, 1180], [12600, 1700], [13350, 2700], [13600, 4000], [13600, 11600], [13100, 13150]], blue: [[10504, 1029], [6919, 1483], [4281, 1253]], red: [[13866, 4505], [13327, 8226], [13624, 10572]] },
  };
  const KEYS = Object.keys(LANES);
  // Inibitori, torri del Nexus e i due Nexus.
  const BASE = [[1171, 3571], [3203, 3208], [3452, 1236], [1748, 2270], [2177, 1807], [1551, 1659], [11261, 13676], [11598, 11667], [13604, 11316], [12611, 13084], [13052, 12612], [13142, 12964]];
  const WIDE = 900;       // quanto un minion puo' stare lontano dal centro della strada
  const world = (x, y) => [((x + 0.5) / SIDE) * 14990 - 120, (1 - (y + 0.5) / SIDE) * 15100 - 120];
  const pixel = ([a, b]) => [((a + 120) / 14990) * SIDE - 0.5, (1 - (b + 120) / 15100) * SIDE - 0.5];
  const HOUSES = [...BASE, ...Object.values(LANES).flatMap((l) => [...l.blue, ...l.red])].map(pixel);
  // Quanta strada ha fatto chi sta in un punto, e quanto e' lontano dalla corsia.
  function along(road, [a, b]) {
    let best = { off: Infinity, s: 0 };
    let done = 0;
    for (let i = 1; i < road.length; i++) {
      const [x0, y0] = road[i - 1];
      const [u, v] = [road[i][0] - x0, road[i][1] - y0];
      const n = Math.hypot(u, v);
      const k = Math.min(1, Math.max(0, ((a - x0) * u + (b - y0) * v) / (n * n)));
      const off = Math.hypot(a - x0 - k * u, b - y0 - k * v);
      if (off < best.off) best = { off, s: done + k * n };
      done += n;
    }
    return best;
  }
  for (const l of Object.values(LANES)) {
    l.long = l.road.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - l.road[i][0], p[1] - l.road[i][1]), 0);
    for (const side of ["blue", "red"]) l[side] = l[side].map((t) => along(l.road, t).s);
  }
  /* ---------- i puntini ---------- */

  // Azzurro da minion: le torri vostre tirano al verde (tinta 195 contro 205-210), il
  // fiume e' piu' spento. Rosso: le torri loro hanno lo stesso colore, ma linee sottili.
  function tint(r, g, b) {
    if (b >= 115 && b > g && g >= r && b - r >= 45) {
      const h = 240 - (60 * (g - r)) / (b - r);
      return h >= 200 && h <= 222 ? 1 : h >= 197 && h < 200 ? 0.5 : 0;
    }
    return r >= 115 && r - Math.max(g, b) >= 62 && Math.abs(g - b) <= 26 ? -1 : 0;
  }
  /*
   * I minion in un'immagine 256x256 RGBA della minimappa: [{ x, y, mine }], in punti.
   * hide: [{ x, y, r, hole }] dove c'e' l'icona di un campione o un segno disegnato da noi,
   * che hanno gli stessi colori. hole: di un anello, da che distanza comincia.
   */
  function minions(rgba, hide = []) {
    const map = new Float32Array(SIDE * SIDE);
    for (let i = 0; i < map.length; i++) map[i] = tint(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    for (const h of hide) for (let y = Math.max(0, Math.floor(h.y - h.r)); y <= Math.min(SIDE - 1, h.y + h.r); y++) for (let x = Math.max(0, Math.floor(h.x - h.r)); x <= Math.min(SIDE - 1, h.x + h.r); x++) { const d = Math.hypot(x - h.x, y - h.y); if (d <= h.r && d >= (h.hole || 0)) map[y * SIDE + x] = 0; }
    const full = (x, y, side) => {
      let n = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) n += Math.max(0, map[(y + v) * SIDE + x + u] * side);
      return n;
    };
    const top = [];
    for (let y = 1; y < SIDE - 1; y++) for (let x = 1; x < SIDE - 1; x++) {
      const side = Math.sign(map[y * SIDE + x]);
      if (!side) continue;
      const n = full(x, y, side);
      // Sull'icona di una torre o di un inibitore ci sono linee dello stesso colore: li' il
      // puntino deve essere pieno.
      if (n >= 7 && (n > 8.5 || !HOUSES.some(([u, v]) => Math.abs(u - x) < 8 && Math.abs(v - y) < 9))) top.push({ x, y, side, n });
    }
    top.sort((a, b) => b.n - a.n);
    const out = [];
    for (const p of top) if (!out.some((o) => Math.abs(o.x - p.x) < 4 && Math.abs(o.y - p.y) < 4 && Math.hypot(o.x - p.x, o.y - p.y) < 3.4)) out.push({ x: p.x, y: p.y, mine: p.side > 0 });
    return out;
  }

  /*
   * Cosa si vede in ogni corsia, in strada fatta dalla vostra base: { top: { us, them,
   * ally, foe }, ... }. us e' il vostro minion piu' avanti, them il loro; ally e foe lo
   * stesso per i campioni. null se non se ne vedono.
   * list: da minions(); champs: [{ x, y, mine }], in punti come i minion.
   */
  function fronts(list, champs, blue) {
    const out = {};
    for (const key of KEYS) {
      const { road, long } = LANES[key];
      const ahead = (all, mine) => {
        let best = null;
        for (const m of all) {
          if (m.mine !== mine) continue;
          const { off, s } = along(road, world(m.x, m.y));
          const d = blue ? s : long - s;
          // Appena usciti dalla base le tre corsie sono una sopra l'altra.
          if (off > WIDE || d < 1200 || d > long - 1200) continue;
          if (best === null || (mine ? d > best : d < best)) best = d;
        }
        return best;
      };
      out[key] = { us: ahead(list, true), them: ahead(list, false), ally: ahead(champs, true), foe: ahead(champs, false) };
    }
    return out;
  }

  /*
   * Dov'e' l'ondata. Se i due fronti si toccano, li' in mezzo. L'icona di un campione pero'
   * e' larga 1.400 unita' e di solito copre proprio i minion che si scontrano: se due
   * campioni si fronteggiano l'ondata e' tra loro, se ce n'e' uno solo e' davanti a lui, o
   * sotto di lui se era gia' li' (was: dov'era un attimo fa, o null).
   * Lontano dai campioni si guarda chi ha passato la meta': quell'ondata ha vinto e avanza.
   * Se nessuna l'ha passata devono ancora incontrarsi (coming), e sara' a meta': escono
   * nello stesso momento e camminano uguale.
   */
  const TOUCH = 1300;
  function meet({ us, them, ally, foe }, half, was = null) {
    const at = (s, coming = false) => ({ s, coming });
    if (us !== null && them !== null && Math.abs(them - us) <= TOUCH) return at((us + them) / 2);
    if (ally !== null && foe !== null && foe > ally && foe - ally < 2 * TOUCH && !(them !== null && them < ally - TOUCH) && !(us !== null && us > foe + TOUCH)) return at((ally + foe) / 2);
    if (them !== null && ally !== null && Math.abs(them - ally) < TOUCH) return at(them);
    if (us !== null && foe !== null && Math.abs(foe - us) < TOUCH) return at(us);
    if (was !== null && [ally, foe].some((c) => c !== null && Math.abs(c - was) < 900)) return at(was);
    if (us !== null && us > half) return at(us);
    if (them !== null && them < half) return at(them);
    return us !== null || them !== null ? at(half, true) : null;
  }

  /* ---------- da un'immagine all'altra ---------- */

  const RANGE = 800;      // a questa distanza dalla torre i minion sono sotto tiro
  const EDGE = 200;       // margine sui confini, perche' la scritta non balli
  /*
   * Un'ondata marcia, sulle 330 unita' al secondo, o sta ferma a combattere: da che parte
   * va si giudica su pochi secondi, e si dice solo se il movimento e' netto. Su partite
   * simulate cosi' e' giusto 8 volte su 10; guardando 14 secondi, 3 su 10.
   */
  const SPAN = 5000;
  const MARCH = 120;      // unita' al secondo
  const STEADY = 0.8;     // quanto le letture stanno su una retta, da 0 a 1
  // Quanto spazio prendono i nostri segni sulla minimappa (companion/Overlay.cs): il cerchio
  // di chi non si vede piu' e i due anelli che pulsano attorno a un pericolo.
  const own = ({ x, y }, ring) => ({ x: x * SIDE - 0.5, y: y * SIDE - 0.5, ...(ring ? { r: 33, hole: 17 } : { r: 12 }) });
  const fresh = () => Object.fromEntries(KEYS.map((k) => [k, { raw: [], past: [] }]));

  // Una lettura nuova. f: da fronts(); now: millisecondi. Una volta al secondo resta il
  // valore di mezzo di quelle appena fatte: un'immagine sbagliata non conta.
  function feed(state, f, now) {
    for (const key of KEYS) {
      const m = state[key];
      const last = m.past.at(-1);
      m.raw.push({ at: now, m: meet(f[key], LANES[key].long / 2, last && !last.coming && now - last.at < 3000 ? last.s : null) });
      while (now - m.raw[0].at > 1600) m.raw.shift();
      while (m.past.length && now - m.past[0].at > SPAN) m.past.shift();
      if (m.past.length && now - m.past.at(-1).at < 900) continue;
      const seen = m.raw.filter((r) => r.m).map((r) => r.m).sort((a, b) => a.s - b.s);
      if (seen.length * 2 <= m.raw.length) continue;
      const { s, coming } = seen[Math.floor(seen.length / 2)];
      // Finche' non si sono incontrate non si va da nessuna parte: la storia riparte.
      if (m.past.length && m.past.at(-1).coming !== coming) m.past = [];
      m.past.push({ at: now, s, coming });
    }
    return state;
  }
  /*
   * Com'e' adesso l'ondata di una corsia, o null se non la si vede da un po'.
   * lost: { us, them }, vero se quella squadra li' ha gia' perso la torre esterna.
   * at: "ours" sotto la vostra torre, "near" vicino, "half" a meta', "far" vicino alla
   * loro, "theirs" sotto la loro. going: 1 va verso di loro, -1 viene verso di voi, 0
   * non si muove in modo netto, null non si sa ancora. eta: secondi prima che tocchi la
   * torre, se corre.
   * coming: le due ondate non si sono ancora incontrate.
   */
  function read(state, key, { now, blue, lost = {} }) {
    const { past } = state[key];
    const last = past.at(-1);
    if (!last || now - last.at > 4000) return null;
    const lane = LANES[key];
    const [ours, theirs] = blue ? [lane.blue, lane.red] : [lane.red.map((s) => lane.long - s), lane.blue.map((s) => lane.long - s)];
    const a = ours[lost.us ? 1 : 0];
    const b = theirs[lost.them ? 1 : 0];
    const close = Math.min(2100, (b - a) * 0.35);
    const { s } = last;
    // Chi era da una parte di un confine ci resta finche' non lo passa di EDGE: cosi' la
    // scritta non va avanti e indietro quando l'ondata sta proprio li'.
    const was = state[key].was && now - state[key].was.now < 4000 ? state[key].was : null;
    const zone = [a + RANGE, a + close, b - close, b - RANGE].filter((c, i) => s > c + (was ? (was.zone > i ? -EDGE : EDGE) : 0)).length;
    const at = ["ours", "near", "half", "far", "theirs"][zone];
    let going = null;
    let speed = 0;
    if (!last.coming && past.length >= 4 && last.at - past[0].at >= 3500) {
      const mean = (f) => past.reduce((n, p) => n + f(p), 0) / past.length;
      const [t, m] = [mean((p) => p.at), mean((p) => p.s)];
      const [a, b, c] = [mean((p) => (p.at - t) * (p.s - m)), mean((p) => (p.at - t) ** 2), mean((p) => (p.s - m) ** 2)];
      speed = (1000 * a) / b;
      going = Math.abs(speed) >= MARCH && a * a >= STEADY * b * c ? Math.sign(speed) : 0;
    }
    state[key].was = { now, zone };
    const left = going > 0 ? b - RANGE - s : s - a - RANGE;
    const eta = Math.abs(speed) >= 150 && left > 0 ? Math.round(left / Math.abs(speed)) : null;
    return { lane: key, at, going, eta, coming: last.coming };
  }

  /* ---------- a parole ---------- */

  const of = (role) => ({ top: "top", mid: "mid", adc: "bot", support: "bot" })[role] || "";
  // you: se la corsia e' quella di chi legge si da' del tu.
  function say({ at, going, eta, coming }, you = true) {
    const mine = you ? "tua" : "vostra";
    const to = you ? "te" : "voi";
    const soon = eta !== null && eta >= 3 && eta <= 20 ? `, ci arriva tra circa ${eta} secondi` : "";
    if (coming) return "sta arrivando: le due ondate si incontrano a metà corsia";
    if (at === "theirs") return "è sotto la loro torre";
    if (at === "ours") return `è sotto la ${mine} torre`;
    if (going > 0) return `va verso la loro torre${soon}`;
    if (going < 0) return `viene verso di ${to}${soon ? `: è sotto la ${mine} torre tra circa ${eta} secondi` : ""}`;
    const place = at === "near" ? `vicino alla ${mine} torre` : at === "far" ? "vicino alla loro torre" : "a metà corsia";
    return `è ${place}`;
  }

  /*
   * Una riga per chi legge: la sua corsia, oppure tutte e tre per chi gioca in giungla.
   * waves: { top, mid, bot } da read(), null dove non si sa. "" se non c'e' niente da dire.
   */
  const SHORT = (w) => (w.coming ? "in arrivo" : w.at === "theirs" ? "sotto la loro torre" : w.at === "ours" ? "sotto la vostra torre" : w.going > 0 ? "verso di loro" : w.going < 0 ? "verso di voi" : w.at === "near" ? "vicino alla vostra torre" : w.at === "far" ? "vicino alla loro torre" : "a metà");
  function line(waves, role) {
    if (!waves) return "";
    const mine = waves[of(role)];
    if (of(role)) return mine ? `L'ondata ${say(mine)}` : "";
    const list = KEYS.filter((k) => waves[k]).map((k) => `${k} ${SHORT(waves[k])}`);
    return list.length ? `Ondate: ${list.join(", ")}` : "";
  }

  const api = { minions, fronts, meet, line, own, fresh, feed, read, say, of, along, tint, KEYS, LANES, SIDE };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloWave = api;
})(typeof self !== "undefined" ? self : this);
