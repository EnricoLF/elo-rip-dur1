/*
 * Guarda la minimappa, senza fermare la pagina. Le immagini arrivano dallo schermo
 * condiviso, da js/sight.js, oppure le chiede da solo al programma su questo PC, che
 * copia solo il pezzo di gioco che serve (companion/Overlay.cs, Glance).
 * Risponde solo con quello che ha visto: le immagini non escono da qui, tranne
 * l'anteprima da mostrare nella pagina.
 */
importScripts("eye.js", "mapicons.js", "wave.js");
const E = self.EloEye;
const W = self.EloWave;
const I = self.EloMapIcons;
const EVERY = 240; // millisecondi tra due sguardi

const canvas = (w, h) => new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
const small = canvas(E.SIDE, E.SIDE);
const any = canvas(1, 1);
let frame = null; // l'ultima immagine, su una tela
let art = null;   // icone e mappa vuota, in punti
let cast = null;  // chi cercare: { target, ours, foes, blue, all }
let models = {};
let size = 0;
let box = null;   // { x, y, s } nello schermo
let hand = false; // riquadro indicato a mano
let watch = {};     // un osservatore per ogni nemico, vedi E.watcher
/*
 * I segni di chi non si vede piu' li disegniamo noi, e finiscono nell'immagine: vicino
 * al suo segno un campione non si considera visto. Se pero' li' c'e' un anello rosso,
 * sotto potrebbe esserci davvero: la pagina toglie il segno per un momento e si guarda.
 */
let ghosts = new Map();   // id -> { x, y, off }: off, da quando non e' piu' disegnato
let rings = [];           // gli anelli di pericolo: { x, y, off }, rossi come i minion loro
let doubts = new Map();   // id -> { x, y, at }: i segni tolti per guardarci sotto
const own = (id, hit, now) => { const g = ghosts.get(id); return !!g && (!g.off || now - g.off < 600) && Math.hypot(g.x - hit.x, g.y - hit.y) < 0.045; };
let mates = {};     // dove sono i vostri: servono a sapere quali minion coprono
let turn = 0;       // a chi tocca essere cercato su tutta la mappa
let told = "";
let alive = false;
let last = { look: 0, check: 0, search: 0, view: 0, all: 0 };
let status = "";
let bad = 0;

async function load() {
  const read = async (url) => {
    const pic = await createImageBitmap(await (await fetch(url)).blob());
    const c = canvas(pic.width, pic.height);
    c.drawImage(pic, 0, 0);
    return { c, w: pic.width, h: pic.height };
  };
  const [sheet, map] = await Promise.all([read("../assets/minimap.webp"), read("../assets/map11.webp")]);
  const icon = (k) => sheet.c.getImageData((k % I.cols) * I.size, Math.floor(k / I.cols) * I.size, I.size, I.size).data;
  art = { icon, map: map.c.getImageData(0, 0, map.w, map.h).data, side: map.w };
  art.ground = E.detail(E.shrink(art.map, art.side, E.SIDE), E.SIDE, E.SIDE, 3);
}
const icons = (id) => (I.of[id] || []).map(art.icon);
const model = (id) => (models[id] ||= E.model(icons(id), I.size, [size - 1, size, size + 1]));

function grab(x, y, w, h, W, H) {
  if (any.canvas.width !== W || any.canvas.height !== H) Object.assign(any.canvas, { width: W, height: H });
  any.fillStyle = "#000";
  any.fillRect(0, 0, W, H);
  any.imageSmoothingQuality = "high";
  any.drawImage(frame.canvas, x, y, w, h, 0, 0, W, H);
  return any.getImageData(0, 0, W, H).data;
}
function say(state, extra = {}) {
  const key = state + JSON.stringify(extra);
  if (key !== status) { status = key; postMessage({ type: "state", state, ...extra }); }
}
function crop() {
  small.imageSmoothingQuality = "high";
  small.drawImage(frame.canvas, box.x, box.y, box.s, box.s, 0, 0, E.SIDE, E.SIDE);
  const rgba = small.getImageData(0, 0, E.SIDE, E.SIDE).data;
  return { rgba, img: E.detail(rgba, E.SIDE, E.SIDE, 4) };
}

// Una minimappa vera e' quella dove si riconoscono almeno due dei vostri.
function search(now) {
  if (now - last.search < 3000) return;
  last.search = now;
  const { width: W, height: H } = frame.canvas;
  if (!hand) {
    box = E.locate(grab, W, H, art.map, art.side);
    if (!box || box.score < 0.45) { box = null; return say("search"); }
  } else {
    // Il riquadro fatto a mano e' sempre un po' storto.
    const r = E.refine(grab, W, H, art.map, art.side, box);
    if (r.score >= 0.45) box = r;
  }
  const m = E.measure(crop().img, cast.ours.map(icons).filter((l) => l.length), I.size);
  if (m.known < Math.min(2, cast.ours.length)) {
    if (!hand) box = null;
    return say(hand ? "blind" : "search");
  }
  size = m.size;
  models = {};
  bad = 0;
  last.check = now;
  watch = {};
  mates = {};
  say("ok", { known: m.known, all: cast.ours.length });
}

function look(now) {
  if (!art || !cast || !frame) return;
  if (!size) return search(now);
  // Ogni tanto si controlla che la minimappa sia ancora li': schermo cambiato, alt-tab.
  if (now - last.check > 4000) {
    last.check = now;
    const r = E.refine(grab, frame.canvas.width, frame.canvas.height, art.map, art.side, box, 0.03);
    if (r.score < 0.4) { if (++bad >= 2) { size = 0; if (!hand) box = null; postMessage({ type: "gone" }); return say("search"); } } else bad = 0;
  }
  const { rgba, img } = crop();
  /*
   * Cercare uno su tutta la mappa costa circa 25 ms, vicino a dov'era meno di uno.
   * Chi si segue di piu' (di solito il jungler) si cerca a ogni giro; degli altri
   * quelli che si vedono gia', piu' uno a turno tra quelli che non si vedono.
   */
  const rest = cast.all ? cast.foes.filter((id) => id !== cast.target && I.of[id]) : [];
  const lost = rest.filter((id) => !watch[id]?.seen);
  for (const [id, g] of ghosts) {
    if (g.off || now - (doubts.get(id)?.at ?? -1e9) < 4000 || !E.near(rgba, g.x, g.y, size)) continue;
    if ([cast.target, ...rest].some((x) => watch[x]?.seen && Math.hypot(watch[x].seen.x - g.x, watch[x].seen.y - g.y) < 0.06)) continue;
    doubts.set(id, { x: g.x, y: g.y, at: now });
    postMessage({ type: "doubt", id });
  }
  const extra = lost[turn++ % (lost.length || 1)];
  for (const id of [cast.target, ...rest]) {
    const w = (watch[id] ||= E.watcher(cast.blue));
    const under = !w.seen && now - (doubts.get(id)?.at ?? -1e9) < 2000 ? doubts.get(id) : null;
    if (id !== cast.target && id !== extra && !w.seen && !under) continue;
    let hit = spotted(id, w.seen || under, rgba, img, id === cast.target || id === extra);
    if (hit && own(id, hit, now)) hit = null;
    const was = !!w.seen;
    const out = w.step(now, hit && { x: hit.x, y: hit.y, score: hit.trust });
    w.seen = out.seen;
    if (id !== cast.target) continue;
    if (out.seen) postMessage({ type: "seen", spot: out.seen, id, at: Date.now() });
    else if (was) postMessage({ type: "gone" });
  }
  waves(rgba, img, [cast.target, ...rest]);
  const spots = [cast.target, ...rest].filter((id) => watch[id].seen).map((id) => { const { x, y, ms } = watch[id].seen; return { id, x, y, at: Date.now() - (now - ms) }; });
  // Dove sta la minimappa nello schermo serve ai segnali sopra il gioco.
  const { width: w, height: h } = frame.canvas;
  const all = { type: "all", spots, box: { x: Math.round(box.x), y: Math.round(box.y), s: Math.round(box.s), w, h } };
  // Una volta al secondo anche senza nessuno: chi e' sparito ha i secondi che passano.
  if (spots.length || told !== "" || now - last.all > 900) {
    last.all = now; told = spots.length ? "si" : ""; postMessage(all); }
  if (now - last.view > 900) {
    last.view = now;
    createImageBitmap(small.canvas).then((view) => postMessage({ type: "view", view, spot: watch[cast.target].seen, box: all.box }, [view]));
  }
}

/*
 * I minion e i campioni sulle corsie, per js/wave.js. I vostri si vedono sempre: vicino a
 * dov'erano cercarli costa poco, e chi si e' perso si ricerca ovunque una volta al secondo.
 */
function waves(rgba, img, foes) {
  const list = cast.ours.filter((id) => I.of[id]);
  const gone = list.filter((id) => !mates[id]);
  // A turno: chi e' a terra non deve impedire di ritrovare gli altri.
  const wide = turn % 4 === 0 ? gone[(turn / 4) % (gone.length || 1)] : null;
  for (const id of list) {
    const only = cast.foes.includes(id) ? (p) => !E.hostile(rgba, size)(p) : null;
    const was = mates[id];
    let hit = was ? E.find(img, model(id), { only, near: { x: was.px, y: was.py } }) : null;
    if (id === wide) hit = E.find(img, model(id), { only });
    mates[id] = hit && hit.score >= E.SURE ? hit : null;
  }
  const champs = [...Object.values(mates).filter(Boolean).map((h) => ({ x: h.px, y: h.py, mine: true })),
    ...foes.map((id) => watch[id]?.seen).filter(Boolean).map((s) => ({ x: s.x * E.SIDE - 0.5, y: s.y * E.SIDE - 0.5, mine: false }))];
  const r = size * 0.54;
  const now = performance.now();
  rings = rings.filter((x) => !x.off || now - x.off < 600);
  const hide = [...champs.map((c) => ({ ...c, r })), ...[...ghosts.values()].map((g) => W.own(g)), ...rings.map((x) => W.own(x, true))];
  postMessage({ type: "waves", lanes: W.fronts(W.minions(rgba, hide), champs, cast.blue) });
}

// Dove si vede un nemico in questa immagine, o null. wide: se vicino a dov'era non
// c'e' piu', cercalo su tutta la mappa.
function spotted(id, seen, rgba, img, wide) {
  const mine = model(id);
  // Lo stesso campione e' anche tra i vostri: conta solo chi ha l'anello rosso.
  const only = cast.ours.includes(id) ? E.hostile(rgba, size) : null;
  const trust = (h) => h && { ...h, trust: E.trust(rgba, img, art.ground, h, size) };
  let hit = seen && trust(E.find(img, mine, { only, near: { x: seen.x * E.SIDE, y: seen.y * E.SIDE } }));
  if (wide && (!hit || hit.trust < E.SURE)) hit = trust(E.find(img, mine, { only }));
  // Se li' ci somiglia di piu' un altro dei dieci, era lui.
  if (hit && hit.trust >= E.SURE && [...cast.ours, ...cast.foes].some((x) => x !== id && I.of[x] && E.at(img, model(x), hit) >= hit.score)) hit = null;
  return hit || null;
}

// Un'altra misura dello schermo: la minimappa va ritrovata.
function size0(w, h) {
  if (!frame) frame = canvas(w, h);
  if (frame.canvas.width !== w || frame.canvas.height !== h) { Object.assign(frame.canvas, { width: w, height: h }); size = 0; if (!hand) box = null; }
  if (told0 !== `${w}x${h}`) { told0 = `${w}x${h}`; postMessage({ type: "size", w, h }); }
}
let told0 = "";
function take(pic, w, h) {
  size0(w, h);
  frame.drawImage(pic, 0, 0, w, h);
}
function arrived(pic, w, h) {
  const now = performance.now();
  if (now - last.look >= EVERY && cast) { last.look = now; take(pic, w, h); pic.close(); try { look(now); } catch (e) { postMessage({ type: "error", text: String(e.message || e) }); } } else pic.close();
}

/*
 * Senza condivisione: si chiede al programma solo la minimappa, oppure l'angolo in
 * basso a destra finche' non la si trova. Una richiesta alla volta, e nessuna se non
 * c'e' una partita da seguire. whole: una volta sola tutto lo schermo, per indicarla.
 */
let whole = false;
let away = "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const parts = (W, H, x, y, w, h) => [x / W, y / H, w / W, h / H].map((v) => Math.min(10000, Math.max(0, Math.round(v * 10000))));
function room() {
  if (whole) return [0, 0, 10000, 10000];
  const { width: W, height: H } = frame?.canvas || { width: 16, height: 9 };
  if (!box || !frame) { const s = 0.6 * H; return parts(W, H, W - s, H - s, s, s); }
  const x = Math.max(0, box.x - box.s * 0.2);
  const y = Math.max(0, box.y - box.s * 0.2);
  return parts(W, H, x, y, Math.min(W - x, box.s * 1.4), Math.min(H - y, box.s * 1.4));
}
async function pull() {
  alive = true;
  while (alive) {
    const from = performance.now();
    if (cast || whole) {
      let how = "shut";
      try {
        const res = await fetch("/overlay/look?" + room());
        how = res.status === 200 ? "" : res.status === 204 ? "behind" : "shut";
        if (!how) {
          const [W, H, x, y, w, h] = res.headers.get("x-at").split(",").map(Number);
          const px = new Uint8ClampedArray(await res.arrayBuffer());
          // Windows scrive blu, verde, rosso.
          for (let i = 0; i < px.length; i += 4) { const b = px[i]; px[i] = px[i + 2]; px[i + 2] = b; px[i + 3] = 255; }
          size0(W, H);
          frame.putImageData(new ImageData(px, w, h), x, y);
          if (whole) { whole = false; createImageBitmap(frame.canvas).then((still) => postMessage({ type: "still", still }, [still])); }
          look(performance.now());
        }
      } catch (e) { how = "shut"; }
      if (how !== away) { away = how; postMessage({ type: "away", how }); }
    }
    await wait(Math.max(40, (away ? 1000 : size ? EVERY : 1000) - (performance.now() - from)));
  }
}

async function follow(stream) {
  const reader = stream.getReader();
  alive = true;
  while (alive) {
    const { value, done } = await reader.read();
    if (done) break;
    arrived(value, value.displayWidth, value.displayHeight);
  }
  reader.cancel().catch(() => {});
}

self.onmessage = async ({ data }) => {
  if (!art && data.type !== "stop") await (load.once ||= load());
  if (data.type === "stream") follow(data.stream);
  if (data.type === "pull") pull();
  // Per i browser che non danno le immagini una per una, le manda la pagina.
  if (data.type === "clock") setInterval(() => postMessage({ type: "tick" }), EVERY);
  if (data.type === "picture") arrived(data.picture, data.picture.width, data.picture.height);
  if (data.type === "cast" && !data.cast) { cast = null; size = 0; status = ""; }
  else if (data.type === "cast") {
    const fresh = JSON.stringify(data.cast) !== JSON.stringify(cast);
    if (fresh) { const same = cast && cast.ours.join() === data.cast.ours.join(); cast = data.cast; if (!same) { size = 0; last.search = 0; } models = {}; watch = {}; mates = {}; }
  }
  if (data.type === "marks") {
    const now = performance.now();
    for (const [id, g] of ghosts) if (!data.marks.some((m) => m.id === id)) { g.off ||= now; if (now - g.off > 600) ghosts.delete(id); }
    for (const m of data.marks) ghosts.set(m.id, { x: m.x, y: m.y, off: 0 });
    // Un anello segue il campione: per un attimo si vede ancora dov'era.
    for (const x of rings) x.off ||= now;
    rings.push(...data.rings.map(({ x, y }) => ({ x, y, off: 0 })));
  }
  if (data.type === "box") { hand = !!data.box; box = data.box; size = 0; last.search = 0; }
  if (data.type === "whole") whole = true;
  if (data.type === "still" && frame) createImageBitmap(frame.canvas).then((still) => postMessage({ type: "still", still }, [still]));
  if (data.type === "stop") { alive = false; self.close(); }
};
