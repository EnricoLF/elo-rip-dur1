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
let cast = null;  // chi cercare: { target, ours, foes, blue }
let models = {};
let size = 0;
let box = null;   // { x, y, s } nello schermo
let hand = false; // riquadro indicato a mano
let watch = null;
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
  watch = E.watcher(cast.blue);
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
  const mine = model(cast.target);
  // Lo stesso campione e' anche tra i vostri: conta solo chi ha l'anello rosso.
  const only = cast.ours.includes(cast.target) ? E.hostile(rgba, size) : null;
  let hit = watch.seen && E.find(img, mine, { only, near: { x: watch.seen.x * E.SIDE, y: watch.seen.y * E.SIDE } });
  const trust = (h) => h && { ...h, trust: E.trust(rgba, img, art.ground, h, size) };
  hit = trust(hit);
  if (!hit || hit.trust < E.SURE) hit = trust(E.find(img, mine, { only }));
  // Se li' ci somiglia di piu' un altro dei dieci, era lui.
  if (hit && hit.trust >= E.SURE && [...cast.ours, ...cast.foes].some((id) => id !== cast.target && I.of[id] && E.at(img, model(id), hit) >= hit.score)) hit = null;
  const was = !!watch.seen;
  const out = watch.step(now, hit && { x: hit.x, y: hit.y, score: hit.trust });
  watch.seen = out.seen;
  if (out.seen) postMessage({ type: "seen", news: out.news, spot: out.seen, id: cast.target, at: Date.now() });
  else if (was) postMessage({ type: "gone" });
  if (now - last.view > 900) {
    last.view = now;
    createImageBitmap(small.canvas).then((view) => postMessage({ type: "view", view, spot: out.seen }, [view]));
  }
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
    if (fresh) { const same = cast && cast.ours.join() === data.cast.ours.join(); cast = data.cast; if (!same) { size = 0; last.search = 0; } models = {}; watch = E.watcher(cast.blue); }
  }
  if (data.type === "box") { hand = !!data.box; box = data.box; size = 0; last.search = 0; }
  if (data.type === "still" && frame) createImageBitmap(frame.canvas).then((still) => postMessage({ type: "still", still }, [still]));
  if (data.type === "stop") { alive = false; self.close(); }
};
