/*
 * Trovare un campione sulla minimappa, da un'immagine. Niente DOM.
 *
 * Lavora solo su quello che si vede: un ritaglio dello schermo che chi gioca ha
 * scelto di condividere. Se l'icona non c'e', non c'e' niente da trovare.
 *
 * Il ritaglio si porta a 256x256 e ci si cerca l'icona tonda del campione con
 * una correlazione normalizzata sui colori. La stessa cosa, con la mappa vuota,
 * serve a trovare la minimappa dentro lo schermo.
 */
(function (root) {
  const SIDE = 256;
  // Diametro dell'icona rispetto al lato della minimappa.
  const ICON = 24 / SIDE;
  const DEEP = 0.8;

  /* ---------- dettagli ---------- */

  // Toglie le sfumature larghe e tiene i dettagli: due facce hanno macchie di
  // colore simili, ma non gli stessi contorni. src ha `step` valori per punto.
  function detail(src, w, h, step) {
    const out = new Float32Array(w * h * 3);
    const tmp = new Float32Array(w * h * 3);
    const R = 3;
    const line = (from, k, to, o, n, gap, jump) => {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let i = -R; i <= R; i++) sum += from[k + Math.min(n - 1, Math.max(0, i)) * gap + c];
        for (let i = 0; i < n; i++) {
          to[o + i * jump + c] = sum / (2 * R + 1);
          sum += from[k + Math.min(n - 1, i + R + 1) * gap + c] - from[k + Math.max(0, i - R) * gap + c];
        }
      }
    };
    for (let y = 0; y < h; y++) line(src, y * w * step, tmp, y * w * 3, w, step, 3);
    for (let x = 0; x < w; x++) line(tmp, x * 3, out, x * 3, h, w * 3, w * 3);
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = src[i * step + c] - DEEP * out[i * 3 + c];
    return out;
  }

  /* ---------- modelli ---------- */

  // Media delle aree: le icone si rimpiccioliscono sempre.
  function shrink(src, n, m) {
    const out = new Float32Array(m * m * 3);
    const k = n / m;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      let [r, g, b, w] = [0, 0, 0, 0];
      const [y0, y1, x0, x1] = [y * k, (y + 1) * k, x * k, (x + 1) * k];
      for (let v = Math.floor(y0); v < Math.min(n, y1); v++) for (let u = Math.floor(x0); u < Math.min(n, x1); u++) {
        const a = (Math.min(v + 1, y1) - Math.max(v, y0)) * (Math.min(u + 1, x1) - Math.max(u, x0));
        const i = (v * n + u) * 4;
        r += a * src[i]; g += a * src[i + 1]; b += a * src[i + 2]; w += a;
      }
      const o = (y * m + x) * 3;
      out[o] = r / w; out[o + 1] = g / w; out[o + 2] = b / w;
    }
    return out;
  }

  // Dal ritratto (RGBA, n x n) ai punti da confrontare: solo il disco interno,
  // perche' il bordo e' l'anello della squadra. Divisi in quattro spicchi.
  function template(rgba, n, d) {
    const small = detail(shrink(rgba, n, d), d, d, 3);
    const c = (d - 1) / 2;
    const points = [];
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      if (Math.hypot(x - c, y - c) > d * 0.4) continue;
      const o = (y * d + x) * 3;
      points.push([(x > c ? 1 : 0) + (y > c ? 2 : 0), x - Math.floor(d / 2), y - Math.floor(d / 2), small[o], small[o + 1], small[o + 2]]);
    }
    points.sort((a, b) => a[0] - b[0]);
    const t = { d, n: points.length, dx: new Int16Array(points.length), dy: new Int16Array(points.length), v: new Float32Array(points.length * 3), cut: [0, 0, 0, 0, points.length] };
    points.forEach((p, i) => { t.dx[i] = p[1]; t.dy[i] = p[2]; t.v.set(p.slice(3), i * 3); });
    for (let q = 1; q < 4; q++) t.cut[q] = points.findIndex((p) => p[0] >= q);
    // Somme pronte per ogni spicchio.
    t.s = []; t.ss = [];
    for (let q = 0; q < 4; q++) {
      let [s, ss] = [0, 0];
      for (let i = t.cut[q] * 3; i < t.cut[q + 1] * 3; i++) { s += t.v[i]; ss += t.v[i] * t.v[i]; }
      t.s.push(s); t.ss.push(ss);
    }
    return t;
  }

  // Un campione puo' avere piu' icone (forme) e la grandezza non e' certa.
  const model = (icons, n, sizes) => sizes.map((d) => icons.map((rgba) => template(rgba, n, d)));

  /* ---------- confronto ---------- */

  const corr = (n, s, ss, t, tt, st) => {
    const v = (ss - (s * s) / n) * (tt - (t * t) / n);
    return v > 1 ? (st - (s * t) / n) / Math.sqrt(v) : 0;
  };

  // Somiglianza veloce, un punto ogni `skip`.
  function rough(img, w, t, x, y, skip) {
    let [n, s, ss, tt, ts, st] = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < t.n; i += skip) {
      const p = ((y + t.dy[i]) * w + x + t.dx[i]) * 3;
      for (let c = 0; c < 3; c++) {
        const a = img[p + c];
        const b = t.v[i * 3 + c];
        s += a; ss += a * a; ts += b; tt += b * b; st += a * b;
      }
      n += 3;
    }
    return corr(n, s, ss, ts, tt, st);
  }

  // Somiglianza piena: tutto il disco, oppure i tre spicchi migliori se qualcosa
  // copre il quarto (un'altra icona, un ping).
  function full(img, w, t, x, y) {
    const q = [];
    let [N, S, SS, ST] = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      let [s, ss, st] = [0, 0, 0];
      for (let i = t.cut[k]; i < t.cut[k + 1]; i++) {
        const p = ((y + t.dy[i]) * w + x + t.dx[i]) * 3;
        for (let c = 0; c < 3; c++) {
          const a = img[p + c];
          s += a; ss += a * a; st += a * t.v[i * 3 + c];
        }
      }
      const n = (t.cut[k + 1] - t.cut[k]) * 3;
      q.push([n, s, ss, st]);
      N += n; S += s; SS += ss; ST += st;
    }
    const T = t.s[0] + t.s[1] + t.s[2] + t.s[3];
    const TT = t.ss[0] + t.ss[1] + t.ss[2] + t.ss[3];
    const all = corr(N, S, SS, T, TT, ST);
    let part = 0;
    for (let k = 0; k < 4; k++) part = Math.max(part, corr(N - q[k][0], S - q[k][1], SS - q[k][2], T - t.s[k], TT - t.ss[k], ST - q[k][3]));
    return Math.max(all, part - 0.06);
  }

  /*
   * Cerca un campione in un'immagine 256x256 RGBA. `m` da model().
   * Restituisce { x, y, score, size } del posto migliore, x e y da 0 a 1.
   * only(posto): se c'e', si tengono solo i posti per cui e' vero.
   */
  function find(img, m, { w = SIDE, h = SIDE, near = null, only = null } = {}) {
    let best = null;
    const mid = m[Math.floor(m.length / 2)];
    const r = Math.ceil(mid[0].d / 2) + 2;
    const [x0, x1, y0, y1] = near
      ? [Math.max(r, near.x - 14), Math.min(w - r, near.x + 14), Math.max(r, near.y - 14), Math.min(h - r, near.y + 14)].map(Math.round)
      : [r, w - r, r, h - r];
    for (const [form, t] of mid.entries()) {
      const top = [];
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
        const s = rough(img, w, t, x, y, 3);
        if (s < 0.3 || (top.length >= 14 && s <= top[top.length - 1].s)) continue;
        const twin = top.findIndex((p) => Math.abs(p.x - x) < 5 && Math.abs(p.y - y) < 5);
        if (twin >= 0) { if (top[twin].s >= s) continue; top.splice(twin, 1); }
        top.push({ x, y, s });
        top.sort((a, b) => b.s - a.s);
        if (top.length > 14) top.pop();
      }
      for (const p of top) for (const [size, forms] of m.entries()) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const [x, y] = [p.x + dx, p.y + dy];
        if (x < r || y < r || x >= w - r || y >= h - r) continue;
        const s = full(img, w, forms[form], x, y);
        if ((!best || s > best.score) && (!only || only({ px: x, py: y }))) best = { px: x, py: y, score: s, size, form };
      }
    }
    return best && { ...best, x: (best.px + 0.5) / w, y: (best.py + 0.5) / h };
  }
  // Quanto somiglia un campione in un punto preciso: per capire chi e' dei due.
  function at(img, m, p, w = SIDE) {
    let best = 0;
    for (const forms of m) for (const t of forms) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) best = Math.max(best, full(img, w, t, p.px + dx, p.py + dy));
    return best;
  }

  // Quanto si vede ancora la mappa vuota in un punto: se si vede, li' non c'e'
  // nessuna icona, anche quando il disegno del terreno somiglia a un viso.
  function bare(img, ground, p, d, w = SIDE) {
    let best = 0;
    const r = d * 0.4;
    for (let sy = -2; sy <= 2; sy++) for (let sx = -2; sx <= 2; sx++) {
      let [n, s, ss, t, tt, st] = [0, 0, 0, 0, 0, 0];
      for (let y = Math.ceil(-r); y <= r; y++) for (let x = Math.ceil(-r); x <= r; x++) {
        if (x * x + y * y > r * r) continue;
        const i = ((p.py + y) * w + p.px + x) * 3;
        const v = p.py + y + sy;
        const u = p.px + x + sx;
        if (v < 0 || u < 0 || v >= w || u >= w) continue;
        const j = (v * w + u) * 3;
        for (let c = 0; c < 3; c++) { const a = img[i + c]; const b = ground[j + c]; s += a; ss += a * a; t += b; tt += b * b; st += a * b; }
        n += 3;
      }
      best = Math.max(best, corr(n, s, ss, t, tt, st));
    }
    return best;
  }
  // Quanto e' rosso il bordo, da -1 a 1: i nemici hanno l'anello rosso.
  function ring(rgba, p, d, w = SIDE) {
    let [s, n] = [0, 0];
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * 2 * Math.PI;
      let top = -1;
      for (const r of [0.44, 0.48, 0.52, 0.56]) {
        const i = (Math.round(p.py + Math.sin(a) * r * d) * w + Math.round(p.px + Math.cos(a) * r * d)) * 4;
        const [R, G, B] = [rgba[i], rgba[i + 1], rgba[i + 2]];
        if (R === undefined) continue;
        const v = (R - Math.max(G, B)) / (Math.max(R, G, B) + 30);
        if (Math.abs(v) > Math.abs(top) || top === -1) top = v;
      }
      s += top; n++;
    }
    return s / n;
  }

  // Con lo stesso campione nelle due squadre il viso non basta: serve un anello
  // chiaramente rosso. Nel dubbio, per esempio con i colori per daltonici, si tace.
  const REDDISH = 0.2;
  // C'e' un anello rosso attorno a questo punto (da 0 a 1), o a pochi punti da li'?
  function near(rgba, x, y, d) {
    const [px, py] = [Math.round(x * SIDE - 0.5), Math.round(y * SIDE - 0.5)];
    for (let v = -6; v <= 6; v += 2) for (let u = -6; u <= 6; u += 2) if (ring(rgba, { px: px + u, py: py + v }, d) >= REDDISH) return true;
    return false;
  }
  const hostile = (rgba, d) => (p) => ring(rgba, p, d) >= REDDISH;

  /*
   * Quanto fidarsi di un nemico trovato: la somiglianza, corretta per l'anello
   * rosso e per la mappa che si intravede. Senza anello rosso (daltonismo, per
   * esempio) serve una somiglianza molto alta. Soglia: SURE.
   */
  function trust(rgba, img, ground, hit, d) {
    return hit.score + (ring(rgba, hit, d) >= 0.08 ? 0.1 : -0.12) - (bare(img, ground, hit, d) > 0.32 ? 0.3 : 0);
  }

  /* ---------- dov'e' la minimappa ---------- */

  const gray = (p, i) => 0.3 * p[i] + 0.6 * p[i + 1] + 0.1 * p[i + 2];
  // La mappa vuota, letta su una griglia n x n.
  function chart(rgba, side, n) {
    const small = shrink(rgba, side, n);
    const v = new Float32Array(n * n);
    for (let i = 0; i < v.length; i++) v[i] = gray(small, i * 3);
    let [t, tt] = [0, 0];
    for (const x of v) { t += x; tt += x * x; }
    return { n, v, t, tt };
  }
  function fit(lum, w, c, x, y, s) {
    const k = s / c.n;
    let [S, SS, ST] = [0, 0, 0];
    for (let j = 0, i = 0; j < c.n; j++) {
      const row = Math.floor(y + (j + 0.5) * k) * w;
      for (let u = 0; u < c.n; u++, i++) {
        const a = lum[row + Math.floor(x + (u + 0.5) * k)];
        S += a; SS += a * a; ST += a * c.v[i];
      }
    }
    return corr(c.n * c.n, S, SS, c.t, c.tt, ST);
  }
  const luminance = (rgba) => { const l = new Float32Array(rgba.length / 4); for (let i = 0; i < l.length; i++) l[i] = gray(rgba, i * 4); return l; };

  /*
   * Cerca la minimappa nell'angolo in basso a destra, dove sta di solito: cosi' una
   * finestra chiara o un'altra mappa sullo schermo non la confondono. Chi l'ha
   * spostata a sinistra la indica a mano. grab(x, y, w, h, W, H) restituisce quel
   * pezzo di schermo, in punti, ridotto a W x H (RGBA).
   * map: mappa vuota RGBA, di lato `side`.
   * Restituisce { x, y, s, score } in punti dello schermo, oppure null.
   */
  function locate(grab, W, H, map, side) {
    const h = 200;
    const w = Math.round((W / H) * h);
    const lum = luminance(grab(0, 0, W, H, w, h));
    const c = chart(map, side, 20);
    let top = [];
    for (let s = 18; s <= 96; s *= 1.055) for (let y = Math.max(0, Math.floor(h * 0.96 - s)); y + s <= h; y++) for (let x = Math.max(0, Math.floor(w - h * 0.04 - s)); x + s <= w; x++) {
      const v = fit(lum, w, c, x, y, s);
      if (v < 0.3 || (top.length >= 6 && v <= top[5].v)) continue;
      const twin = top.findIndex((p) => Math.abs(p.x - x) + Math.abs(p.y - y) + Math.abs(p.s - s) < 8);
      if (twin >= 0) { if (top[twin].v >= v) continue; top.splice(twin, 1); }
      top.push({ x, y, s, v });
      top = top.sort((a, b) => b.v - a.v).slice(0, 6);
    }
    if (!top.length) return null;
    const k = H / h;
    const best = top.map((p) => refine(grab, W, H, map, side, { x: p.x * k, y: p.y * k, s: p.s * k })).sort((a, b) => b.score - a.score)[0];
    return refine(grab, W, H, map, side, best, 0.02);
  }
  // Aggiusta un riquadro gia' quasi giusto.
  function refine(grab, W, H, map, side, box, reach = 0.07) {
    const pad = box.s * 0.16;
    const span = box.s + pad * 2;
    const n = 192;
    const lum = luminance(grab(box.x - pad, box.y - pad, span, span, n, n));
    const c = chart(map, side, 40);
    const k = n / span;
    let best = { score: -1 };
    const from = { x: pad * k, y: pad * k, s: box.s * k };
    for (const [step, wide] of [[reach / 3, reach], [reach / 9, reach / 3], [reach / 27, reach / 9]]) {
      const o = best.score < 0 ? from : best;
      const base = { x: o.x + o.s / 2, y: o.y + o.s / 2, s: o.s };
      for (let ds = -wide; ds <= wide + 1e-9; ds += step) for (let dy = -wide; dy <= wide + 1e-9; dy += step) for (let dx = -wide; dx <= wide + 1e-9; dx += step) {
        const s = base.s * (1 + ds);
        const x = base.x + dx * base.s - s / 2;
        const y = base.y + dy * base.s - s / 2;
        if (x < 0 || y < 0 || x + s >= n || y + s >= n) continue;
        const score = fit(lum, n, c, x, y, s);
        if (score > best.score) best = { x, y, s, score };
      }
    }
    return { x: box.x - pad + best.x / k, y: box.y - pad + best.y / k, s: best.s / k, score: best.score };
  }

  /* ---------- dove, a parole ---------- */

  // Da punto della minimappa a coordinate di gioco.
  const spot = (x, y) => [x * 14990 - 120, (1 - y) * 15100 - 120];
  const RED = [14870, 14980];

  /*
   * Che posto e'. blue: siete la squadra blu (in basso a sinistra).
   * say e' quello che si dice a voce; zone e' 0 alto, 1 centro, 2 basso, 3 base,
   * gli stessi confini delle statistiche in js/builds.js.
   */
  function place(x, y, blue = true) {
    const [a, b] = spot(x, y);
    const d = b - a;
    const sum = a + b - 14850;
    const zone = d > 2500 ? 0 : d < -2500 ? 2 : 1;
    const half = d > 0 ? "lato top" : "lato bot";
    const near = (u, v, r) => Math.hypot(a - u, b - v) < r;
    if (near(0, 0, 4900)) return { zone: 3, key: "base", say: blue ? "nella vostra base" : "nella sua base", home: !blue };
    if (near(...RED, 4900)) return { zone: 3, key: "base", say: blue ? "nella sua base" : "nella vostra base", home: blue };
    if (near(4950, 10350, 950)) return { zone, key: "baron", say: "fossa del Barone" };
    if (near(9870, 4400, 950)) return { zone, key: "dragon", say: "fossa del drago" };
    if ((a < 2300 && b > 4300) || (b > 12650 && a < 10700) || (a < 3300 && b > 11600)) return { zone: 0, key: "top", say: "top" };
    if ((b < 2250 && a > 4300) || (a > 12600 && b < 10700) || (a > 11500 && b < 3400)) return { zone: 2, key: "bot", say: "bot" };
    if (Math.abs(d) < 1500) return { zone: 1, key: "mid", say: "mid" };
    if (Math.abs(sum) < 1500) return { zone, key: "river-" + zone, say: `fiume, ${half}` };
    const ours = sum < 0 === blue;
    return { zone, key: `${ours ? "our" : "their"}-${d > 0}`, say: `${ours ? "vostra" : "sua"} giungla, ${half}` };
  }

  /* ---------- quando dirlo ---------- */

  const SURE = 0.66;   // basta un'immagine sola se supera SURE + 0.1, altrimenti due di fila
  const AWAY = 30000;  // si dice di nuovo solo dopo cosi' tanto senza vederlo mai

  /*
   * Trasforma i riconoscimenti, immagine per immagine, in avvistamenti.
   * step(ms, hit) con hit = { x, y, score } o null; restituisce { seen }: dov'e'
   * adesso, o null.
   */
  function watcher(blue) {
    let [seen, last, held] = [null, -Infinity, null];
    return {
      blue,
      step(ms, hit) {
        const ok = hit && hit.score >= SURE;
        const firm = ok && (hit.score >= SURE + 0.1 || !!seen || (held && ms - held.ms < 1200 && Math.hypot(held.x - hit.x, held.y - hit.y) < 0.06));
        held = ok ? { ...hit, ms } : held;
        if (firm) {
          seen = { ...place(hit.x, hit.y, blue), x: hit.x, y: hit.y, ms };
          last = ms;
        } else if (seen && ms - last > 1200) seen = null;
        return { seen };
      },
    };
  }

  /*
   * Quando dirlo a voce: la prima volta che si vede, poi silenzio finche' resta
   * visibile, anche se cambia zona. Si ridice solo dopo AWAY senza vederlo da nessuna
   * parte. Sta nella pagina e non nel worker, che riparte da zero ogni volta che
   * ritrova la minimappa. In base non interessa a nessuno.
   */
  function herald() {
    const last = new Map();
    return (id, spot, ms) => {
      if (spot.home) return false;
      const gap = ms - (last.get(id) ?? -Infinity);
      last.set(id, ms);
      return gap >= AWAY;
    };
  }

  /*
   * La grandezza vera delle icone, dai vostri cinque: quelli sulla minimappa ci
   * sono sempre. icons: [[rgba, ...], ...]. Restituisce { size, known }.
   */
  function measure(img, icons, n) {
    let best = { size: Math.round(ICON * SIDE), known: 0, sum: 0 };
    for (let d = 19; d <= 30; d++) {
      const hits = icons.map((forms) => find(img, model(forms, n, [d]))?.score || 0);
      const known = hits.filter((v) => v >= 0.66).length;
      const sum = hits.sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
      if (sum > best.sum) best = { size: d, known, sum };
    }
    return best;
  }

  const api = { bare, ring, near, hostile, trust, SURE, AWAY, place, watcher, herald, measure, chart, locate, refine, luminance, SIDE, ICON, shrink, detail, template, model, find, at, corr };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloEye = api;
})(typeof self !== "undefined" ? self : this);
