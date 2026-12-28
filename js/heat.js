/*
 * Dove puo' essere il loro jungler adesso, dall'ultimo posto dove si e' visto e da
 * quanto tempo e' passato. Parte da come si muovono davvero i jungler
 * (js/prowl.js, dalle partite vere): e' una probabilita', non dove sta. Niente DOM.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const DATA = node ? require("./prowl.js") : root.EloProwl;

  const { fine: N, coarse: C, size: SIZE, late: LATE, test } = DATA.meta;
  const STEP = test.after;    // secondi tra una posizione e la successiva
  const LONG = 240;           // oltre non si sa piu' niente di utile
  const WALK = 430;           // unita' al secondo, con gli stivali
  const ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
  const value = new Map([...ABC].map((c, i) => [c, i * i]));

  const norm = (v) => { const t = v.reduce((a, b) => a + b, 0) || 1; return v.map((x) => x / t); };
  const memo = new Map();
  // Le tabelle sono scritte come radici, da 0 a 63: qui tornano probabilita'.
  function row(side, late, from) {
    const key = `${side}${late}${from}`;
    if (!memo.has(key)) memo.set(key, norm([...DATA.move[side][late][from]].map((c) => value.get(c))));
    return memo.get(key);
  }
  const mid = (i) => [((i % N) + 0.5) * (SIZE / N), (Math.floor(i / N) + 0.5) * (SIZE / N)];
  const coarse = (x, y) => Math.min(C - 1, Math.max(0, Math.floor((y * C) / SIZE))) * C + Math.min(C - 1, Math.max(0, Math.floor((x * C) / SIZE)));

  // Un minuto piu' avanti, partendo da una probabilita' invece che da un punto.
  function next(p, side, late) {
    const by = new Float64Array(C * C);
    p.forEach((v, i) => { by[coarse(...mid(i))] += v; });
    const out = new Array(N * N).fill(0);
    by.forEach((w, from) => { if (w > 0.001) row(side, late, from).forEach((v, i) => { out[i] += w * v; }); });
    return norm(out);
  }

  /*
   * at: { x, y } sulla minimappa, da 0 a 1; ago: secondi; blue: il jungler e'
   * della squadra blu; time: a che punto e' la partita. Restituisce 400
   * probabilita', riga per riga dal basso, oppure null se e' passato troppo tempo.
   */
  function spread({ at, ago, blue, time }) {
    if (!at || !(ago >= 0) || ago > LONG) return null;
    const side = blue ? 0 : 1;
    const late = time >= LATE ? 1 : 0;
    const [x, y] = [at.x * SIZE, (1 - at.y) * SIZE];
    let p = row(side, late, coarse(x, y));
    let was = null;
    for (let t = STEP; t < ago; t += STEP) { was = p; p = next(p, side, late); }
    const k = (ago % STEP || (ago ? STEP : 0)) / STEP;
    if (was) return norm(p.map((v, i) => v * k + was[i] * (1 - k)));
    // Nel primo minuto: attorno all'ultimo posto, dove e' potuto arrivare a piedi.
    const wide = 500 + ago * 95;
    const reach = 1100 + ago * WALK;
    const near = norm(p.map((_, i) => { const [u, v] = mid(i); const d = Math.hypot(u - x, v - y); return d > reach ? 0 : Math.exp((-d * d) / (2 * wide * wide)); }));
    const can = norm(p.map((v, i) => { const [a, b] = mid(i); return Math.hypot(a - x, b - y) > reach ? 0 : v; }));
    return norm(near.map((v, i) => v * (1 - k) + can[i] * k));
  }

  // Per la finestra in gioco: un carattere per quadrato, dall'alto, senza le code.
  function grid(p) {
    const top = Math.max(...p);
    let out = "";
    for (let y = N - 1; y >= 0; y--) for (let x = 0; x < N; x++) {
      const v = p[y * N + x] / top;
      out += ABC[v < 0.12 ? 0 : Math.round(63 * v)];
    }
    return out;
  }
  // Quanto e' probabile che sia dalla parte alta, centrale e bassa della mappa.
  function thirds(p) {
    const out = [0, 0, 0];
    p.forEach((v, i) => { const [x, y] = mid(i); out[y - x > 2500 ? 0 : y - x < -2500 ? 2 : 1] += v; });
    return out;
  }

  const api = { spread, grid, thirds, N, ABC, LONG };
  if (node) module.exports = api;
  else root.EloHeat = api;
})(typeof window !== "undefined" ? window : this);
