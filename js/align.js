/*
 * Allineare i numeri dell'oro al tabellone di chi gioca: il gioco lo ingrandisce
 * o lo sposta a seconda delle opzioni. Si carica uno screenshot fatto con Tab
 * premuto, si trascinano i numeri al loro posto e la misura resta salvata.
 * Lo screenshot resta nella pagina: non si salva e non si manda a nessuno.
 */
{
  const { el } = window.EloApp;
  const { tags } = window.EloOverlay;
  const KEEP = "elo-overlay-posto";
  const ZERO = { x: 0, y: 0, k: 1 };
  const INK = ["#f0d78c", "#82e6aa", "#ff968c", "#bebeb4"];
  // Numeri finti, solo per vedere dove cadono.
  const SAMPLE = { us: "12.400", them: "11.900", lead: "+500", rows: [0, 1, 2, 3, 4].map((i) => ({ us: { text: "2.700" }, them: { text: "2.450" }, lead: i % 2 ? "-150" : "+250", foe: null })) };

  const tidy = (f) => {
    const n = (v, lo, hi, or) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
    return { x: Math.round(n(f?.x, -900, 900, 0)), y: Math.round(n(f?.y, -500, 800, 0)), k: Math.round(n(f?.k, 0.5, 1.8, 1) * 100) / 100 };
  };
  let fit = ZERO;
  try { fit = tidy(JSON.parse(localStorage.getItem(KEEP))); } catch { /* si parte dalla misura normale */ }

  function open(done) {
    let now = { ...fit };
    let shot = null;
    const c = el("canvas", { width: 1920, height: 1080, tabIndex: 0 });
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", "Dove cadono i numeri sul tabellone. Le frecce li spostano.");
    const g = c.getContext("2d");
    const size = el("input", { type: "range", min: 50, max: 180, step: 1, oninput: () => { now = tidy({ ...now, k: size.value / 100 }); paint(); } });
    const says = el("output");

    // Senza screenshot si disegna un tabellone di misura normale, solo per orientarsi.
    function plain(u) {
      g.fillStyle = "#1c2c30";
      g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = "#5b5a56";
      g.lineWidth = 2 * u;
      const mid = c.width / 2;
      g.strokeRect(mid - 578 * u, 237 * u, 1154 * u, 463 * u);
      for (let i = 0; i < 5; i++) g.strokeRect(mid - 565 * u, (312 + i * 76) * u, 1128 * u, 74 * u);
    }
    function paint() {
      const u = c.height / 1080;
      if (shot) g.drawImage(shot, 0, 0, c.width, c.height); else plain(u);
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const t of tags(SAMPLE, now)) {
        const [x, y, w, h] = [c.width / 2 + t.x * u, t.y * u, t.w * u, t.h * u];
        g.fillStyle = "#06141ce0";
        g.fillRect(x, y, w, h);
        g.fillStyle = INK[t.ink];
        g.font = `bold ${t.size * u}px "Segoe UI", sans-serif`;
        g.fillText(t.text, x + w / 2, y + h / 2);
      }
      size.value = Math.round(now.k * 100);
      says.textContent = `${Math.round(now.k * 100)}%`;
    }
    async function load(file) {
      if (!file || !file.type.startsWith("image/")) return;
      try { shot = await createImageBitmap(file); } catch { return; }
      [c.width, c.height] = [shot.width, shot.height];
      paint();
    }

    let from = null;
    const point = (e) => { const r = c.getBoundingClientRect(); const k = 1080 / r.height; return [e.clientX * k, e.clientY * k]; };
    c.onpointerdown = (e) => { from = { at: point(e), x: now.x, y: now.y }; c.setPointerCapture(e.pointerId); };
    c.onpointermove = (e) => { if (!from) return; const [x, y] = point(e); now = tidy({ ...now, x: from.x + x - from.at[0], y: from.y + y - from.at[1] }); paint(); };
    c.onpointerup = c.onpointercancel = () => { from = null; };
    const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    c.onkeydown = (e) => { const s = STEP[e.key]; if (!s) return; e.preventDefault(); const n = e.shiftKey ? 10 : 1; now = tidy({ ...now, x: now.x + s[0] * n, y: now.y + s[1] * n }); paint(); };

    const pick = el("input", { type: "file", accept: "image/*", onchange: () => load(pick.files[0]) });
    const button = (textContent, onclick, className = "ghost") => el("button", { type: "button", className, textContent, onclick });
    const dialog = el("dialog", { className: "eyepick align" },
      el("p", { textContent: "In partita tieni premuto Tab e fai uno screenshot. Caricalo o incollalo qui, poi trascina i numeri al loro posto. Le frecce li spostano di un punto." }),
      el("label", { className: "alignfile" }, "Screenshot", pick), c, el("label", { className: "alignsize" }, "Grandezza", size, says),
      el("div", { className: "marks3" }, button("Salva", () => {
        fit = now;
        try { localStorage.setItem(KEEP, JSON.stringify(fit)); } catch { /* vale per questa volta */ }
        dialog.close();
        done();
      }), button("Misura normale", () => { now = { ...ZERO }; paint(); }), button("Annulla", () => dialog.close())));
    dialog.onpaste = (e) => load([...e.clipboardData.files][0]);
    dialog.onclose = () => { shot?.close(); dialog.remove(); };
    document.body.append(dialog);
    paint();
    dialog.showModal();
  }

  window.EloAlign = { fit: () => fit, open };
}
