/*
 * I grafici della pagina: il radar e la linea nel tempo. Ogni grafico ha anche la
 * sua tabella, e i valori si leggono con il mouse o con le frecce.
 */
{
  const { el } = window.EloApp;
  const NS = "http://www.w3.org/2000/svg";
  // Provati con chi non distingue il rosso dal verde: vedi README.
  const US = "#08a89c";
  const THEM = "#e8694a";
  const LONE = "#c8aa6e";

  function svg(tag, props = {}, ...kids) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(props)) if (k === "text") n.textContent = v; else n.setAttribute(k, v);
    n.append(...kids);
    return n;
  }
  const table = (head, rows) => el("details", { className: "numbers" }, el("summary", { textContent: "Vedi i numeri" }),
    el("div", { className: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ...head.map((t) => el("th", { textContent: t })))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((t) => el("td", { textContent: t }))))))));

  /*
   * axes: i nomi; series: [{ name, color, values }] con valori da 0 a 1; mid: dove
   * segnare la media, se c'e'; show(v, serie, asse): come scrivere un valore.
   */
  function radar({ axes, series, label, mid = null, show = (v) => String(Math.round(v * 100)) }) {
    const [W, H, R] = [340, 262, 88];
    const [cx, cy] = [W / 2, H / 2 + 4];
    const at = (i, v) => { const a = (i / axes.length) * 2 * Math.PI - Math.PI / 2; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
    const ring = (f) => axes.map((_, i) => at(i, f(i)).map((n) => n.toFixed(1)).join(",")).join(" ");
    const box = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart radar", role: "img", "aria-label": `${label}. ${series.map((s) => `${s.name}: ${axes.map((a, i) => `${a} ${show(s.values[i], s, i)}`).join(", ")}`).join(". ")}` });
    for (const v of [0.5, 1]) box.append(svg("polygon", { points: ring(() => v), class: "grid" }));
    axes.forEach((_, i) => { const [x, y] = at(i, 1); box.append(svg("line", { x1: cx, y1: cy, x2: x, y2: y, class: "grid" })); });
    if (mid !== null) box.append(svg("polygon", { points: ring(() => mid), class: "mid" }));
    for (const s of series) box.append(svg("polygon", { points: ring((i) => Math.max(0.04, s.values[i])), fill: s.color, "fill-opacity": 0.16, stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round" }));
    axes.forEach((name, i) => {
      const [x, y] = at(i, 1.16);
      const side = Math.abs(x - cx) < 12 ? "middle" : x > cx ? "start" : "end";
      box.append(svg("text", { x, y: y + 4, "text-anchor": side, text: name }));
      for (const s of series) {
        const [u, v] = at(i, Math.max(0.04, s.values[i]));
        const dot = svg("g", { class: "dot" }, svg("circle", { cx: u, cy: v, r: 12, fill: "transparent" }), svg("circle", { cx: u, cy: v, r: 4, fill: s.color, class: "ring" }));
        dot.append(svg("title", { text: `${name}, ${s.name}: ${show(s.values[i], s, i)}` }));
        box.append(dot);
      }
    });
    const legend = series.length > 1 ? el("p", { className: "legend" }, ...series.map((s) => { const k = el("i"); k.style.background = s.color; return el("span", {}, k, s.name); })) : "";
    return el("figure", { className: "figure" }, legend, box, table(["", ...series.map((s) => s.name)], axes.map((a, i) => [a, ...series.map((s) => show(s.values[i], s, i))])));
  }

  /*
   * points: [[x, y]]; zero: due colori sopra e sotto lo zero, con i loro nomi in
   * sides e almeno least di altezza; marks: [{ x, side,
   * text }], i momenti da segnare; x e y: come scrivere i valori. Ritorna un elemento, oppure "" se i punti sono pochi.
   */
  function line({ points, zero = false, sides = ["Avanti voi", "Avanti loro"], least = 500, marks = [], x: sx, y: sy, label, height = 190 }) {
    if (points.length < 2) return "";
    const [W, H, L, T, B] = [720, height, 8, 14, 24];
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    let [y0, y1] = zero ? [-Math.max(least, ...ys.map(Math.abs)), Math.max(least, ...ys.map(Math.abs))] : [Math.min(...ys), Math.max(...ys)];
    if (!zero) { const pad = Math.max(10, (y1 - y0) * 0.15); y0 -= pad; y1 += pad; }
    const X = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L * 2);
    const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const box = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", tabindex: 0, "aria-label": `${label}. Da ${sy(ys[0])} a ${sy(ys.at(-1))}.` });
    const path = points.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("");
    const id = `c${Math.random().toString(36).slice(2)}`;
    if (zero) {
      const z = Y(0);
      box.append(svg("defs", {}, svg("clipPath", { id: id + "a" }, svg("rect", { x: 0, y: 0, width: W, height: z })), svg("clipPath", { id: id + "b" }, svg("rect", { x: 0, y: z, width: W, height: H - z }))));
      for (const [k, c] of [["a", US], ["b", THEM]]) box.append(svg("g", { "clip-path": `url(#${id}${k})` },
        svg("path", { d: `${path}L${X(x1)} ${z}L${X(x0)} ${z}Z`, fill: c, "fill-opacity": 0.16 }), svg("path", { d: path, fill: "none", stroke: c, "stroke-width": 2, "stroke-linejoin": "round" })));
      box.append(svg("line", { x1: L, x2: W - L, y1: z, y2: z, class: "axis" }));
      box.append(svg("text", { x: L, y: T + 8, text: sides[0] }), svg("text", { x: L, y: H - B - 4, text: sides[1] }));
    } else box.append(svg("path", { d: path, fill: "none", stroke: LONE, "stroke-width": 2, "stroke-linejoin": "round" }));
    for (const k of [0, 0.5, 1]) box.append(svg("text", { x: L + k * (W - L * 2), y: H - 6, "text-anchor": ["start", "middle", "end"][k * 2], text: sx(x0 + k * (x1 - x0)) }));
    for (const m of marks) if (m.x >= x0 && m.x <= x1) box.append(svg("circle", { cx: X(m.x), cy: Y(near(points, m.x)[1]), r: 5, fill: m.side === "us" ? US : m.side === "them" ? THEM : "#a9a593", class: "ring" }));
    // Il valore di adesso, sempre scritto.
    const last = Y(ys.at(-1));
    box.append(svg("text", { x: W - L, y: last > T + 26 ? last - 9 : last + 20, "text-anchor": "end", class: "now", text: sy(ys.at(-1)) }));
    // Una riga che segue il puntatore e si ferma sul punto piu' vicino.
    const hair = svg("line", { y1: T, y2: H - B, class: "hair", visibility: "hidden" });
    const spot = svg("circle", { r: 5, fill: "#f0e6d2", class: "ring", visibility: "hidden" });
    box.append(hair, spot);
    const tip = el("output", { className: "tip", hidden: true });
    let now = points.length - 1;
    const show = (i) => {
      now = Math.max(0, Math.min(points.length - 1, i));
      const p = points[now];
      for (const n of [hair, spot]) n.setAttribute("visibility", "visible");
      hair.setAttribute("x1", X(p[0])); hair.setAttribute("x2", X(p[0]));
      spot.setAttribute("cx", X(p[0])); spot.setAttribute("cy", Y(p[1]));
      const m = marks.filter((k) => Math.abs(k.x - p[0]) <= (x1 - x0) / 40);
      tip.replaceChildren(el("b", { textContent: sy(p[1]) }), el("span", { textContent: sx(p[0]) }), ...m.map((k) => el("span", { textContent: k.text })));
      tip.hidden = false;
      const at = X(p[0]) / W;
      tip.style.left = `${at * 100}%`;
      tip.classList.toggle("left", at > 0.6);
    };
    const hide = () => { tip.hidden = true; for (const n of [hair, spot]) n.setAttribute("visibility", "hidden"); };
    box.addEventListener("pointermove", (e) => { const r = box.getBoundingClientRect(); const v = x0 + (((e.clientX - r.left) / r.width) * W - L) / (W - L * 2) * (x1 - x0); show(points.indexOf(near(points, v))); });
    box.addEventListener("pointerleave", hide);
    box.addEventListener("focus", () => show(now));
    box.addEventListener("blur", hide);
    box.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(now + d); } });
    const few = points.filter((_, i) => i % Math.ceil(points.length / 24) === 0 || i === points.length - 1);
    return el("figure", { className: "figure" }, el("div", { className: "plot" }, box, tip), table(["Quando", "Valore"], few.map((p) => [sx(p[0]), sy(p[1])])));
  }
  const near = (points, x) => points.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a));

  window.EloCharts = { radar, line, US, THEM, LONE };
}
