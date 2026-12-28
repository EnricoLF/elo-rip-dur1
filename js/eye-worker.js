/*
 * Guarda la minimappa dallo schermo condiviso, senza fermare la pagina.
 * Riceve le immagini da js/sight.js e risponde solo con quello che ha visto:
 * le immagini non escono da qui, tranne l'anteprima da mostrare nella pagina.
 */
importScripts("eye.js", "mapicons.js");
const E = self.EloEye;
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
let turn = 0;       // a chi tocca essere cercato su tutta la mappa
let told = "";
let alive = false;
let last = { look: 0, check: 0, search: 0, view: 0 };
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
  const extra = lost[turn++ % (lost.length || 1)];
  for (const id of [cast.target, ...rest]) {
    const w = (watch[id] ||= E.watcher(cast.blue));
    if (id !== cast.target && id !== extra && !w.seen) continue;
    const hit = spotted(id, w.seen, rgba, img, id === cast.target || id === extra);
    const was = !!w.seen;
    const out = w.step(now, hit && { x: hit.x, y: hit.y, score: hit.trust });
    w.seen = out.seen;
    if (id !== cast.target) continue;
    if (out.seen) postMessage({ type: "seen", news: out.news, spot: out.seen, id, at: Date.now() });
    else if (was) postMessage({ type: "gone" });
  }
  const spots = [cast.target, ...rest].filter((id) => watch[id].seen).map((id) => { const { x, y, ms } = watch[id].seen; return { id, x, y, at: Date.now() - (now - ms) }; });
  // Dove sta la minimappa nello schermo serve ai segnali sopra il gioco.
  const { width: w, height: h } = frame.canvas;
  const all = { type: "all", spots, box: { x: Math.round(box.x), y: Math.round(box.y), s: Math.round(box.s), w, h } };
  if (spots.length || told !== "") { told = spots.length ? "si" : ""; postMessage(all); }
  if (now - last.view > 900) {
    last.view = now;
    createImageBitmap(small.canvas).then((view) => postMessage({ type: "view", view, spot: watch[cast.target].seen, box: all.box }, [view]));
  }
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

function take(pic, w, h) {
  if (!frame) frame = canvas(w, h);
  if (frame.canvas.width !== w || frame.canvas.height !== h) { Object.assign(frame.canvas, { width: w, height: h }); size = 0; if (!hand) box = null; }
  frame.drawImage(pic, 0, 0, w, h);
}
function arrived(pic, w, h) {
  const now = performance.now();
  if (now - last.look >= EVERY && cast) { last.look = now; take(pic, w, h); pic.close(); try { look(now); } catch (e) { postMessage({ type: "error", text: String(e.message || e) }); } } else pic.close();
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
  // Per i browser che non danno le immagini una per una, le manda la pagina.
  if (data.type === "clock") setInterval(() => postMessage({ type: "tick" }), EVERY);
  if (data.type === "picture") arrived(data.picture, data.picture.width, data.picture.height);
  if (data.type === "cast" && !data.cast) { cast = null; size = 0; status = ""; }
  else if (data.type === "cast") {
    const fresh = JSON.stringify(data.cast) !== JSON.stringify(cast);
    if (fresh) { const same = cast && cast.ours.join() === data.cast.ours.join(); cast = data.cast; if (!same) { size = 0; last.search = 0; } models = {}; watch = {}; }
  }
  if (data.type === "box") { hand = !!data.box; box = data.box; size = 0; last.search = 0; }
  if (data.type === "still" && frame) createImageBitmap(frame.canvas).then((still) => postMessage({ type: "still", still }, [still]));
  if (data.type === "stop") { alive = false; self.close(); }
};
