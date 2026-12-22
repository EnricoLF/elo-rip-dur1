/* Sezione "Come giocarla": piano della squadra estratta e confronto con i nemici. */
{
  const { $, el, icon, champIcon, champs, ROLE_NAME, current, lineup, nameOf, save, isBusy, onTeam } = window.EloApp;
  const C = window.EloComp;

  const BARS = {
    engage: ["Ingaggio", "alto", "medio", "basso", "assente"],
    front: ["Prima linea", "solida", "discreta", "fragile", "assente"],
    cc: ["Controllo", "alto", "medio", "basso", "assente"],
    poke: ["Danni da lontano", "alti", "medi", "bassi", "assenti"],
    peel: ["Protezione", "alta", "media", "bassa", "assente"],
  };
  const level = (v) => (v >= 0.7 ? 0 : v >= 0.4 ? 1 : v > 0.12 ? 2 : 3);
  const pair = (ids) => el("span", { className: "pairs" }, ...ids.map(champIcon));

  // La forza di un momento della partita, in rombi da uno a cinque.
  function gems(value) {
    const n = Math.round((value - 1) * 2) + 1;
    const box = el("span", { className: "gems" }, ...[1, 2, 3, 4, 5].map((i) => el("i", { className: i <= n ? "on" : "" })));
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", `Forza ${n} su 5`);
    return box;
  }

  function bars(values) {
    return el("ul", { className: "bars" }, ...Object.entries(BARS).map(([k, [label, ...words]]) => {
      const fill = el("i");
      fill.style.width = Math.max(2, Math.round(values[k] * 100)) + "%";
      return el("li", {}, el("span", { textContent: label }), el("b", { textContent: words[level(values[k])] }), el("div", { className: "track" }, fill));
    }));
  }

  // Le due quote di danno, sempre con il numero accanto.
  function split(phys) {
    const pct = Math.round(phys * 100);
    const fill = el("i");
    fill.style.width = pct + "%";
    return el("div", {}, el("div", { className: "split" }, fill), el("p", { className: "ends" },
      el("span", { textContent: `Fisici ${pct}%` }), el("span", { textContent: `Magici ${100 - pct}%` })));
  }

  const signed = (n) => (n > 0 ? "+" : "−") + Math.abs(n).toLocaleString("it-IT", { maximumFractionDigits: 1 });

  // Stima, voci che la compongono e risposte a quello che hanno loro.
  function duel(us, them) {
    const e = C.estimate(us, them);
    return el("div", { className: "duel" },
      el("div", { className: "odds" }, el("strong", { textContent: e.pct + "%" }),
        el("span", { textContent: e.partial ? "stima di vittoria, provvisoria" : "stima di vittoria" })),
      el("div", {},
        el("ul", { className: "factors" }, ...(e.factors.length ? e.factors.slice(0, 5) : [{ pts: 0, text: "Le due squadre si equivalgono" }]).map((f) =>
          el("li", { className: f.pts > 0 ? "up" : f.pts < 0 ? "down" : "" }, el("b", { textContent: f.pts ? signed(f.pts) : "0" }), f.text))),
        el("p", { className: "fine", textContent: "Nasce dal confronto tra le due composizioni, non da partite vere: dice chi parte meglio, non chi vince." })),
      el("ul", { className: "answers" }, ...C.answers(us, them).map((a) => el("li", {}, a.ids.length ? pair(a.ids) : "", el("p", { textContent: a.text })))));
  }

  /* ---------- la squadra estratta ---------- */

  function render() {
    const g = current();
    $("piano").hidden = !g || isBusy();
    if ($("piano").hidden) return;
    const a = C.analyze(lineup(g), champs);
    $("planTitle").textContent = a.style?.title || "Come giocarla";
    $("planLine").textContent = a.style?.line || "In meno di tre non c'è un piano di squadra: ecco cosa sa fare ognuno.";
    $("planSteps").replaceChildren(...(a.style?.steps || []).map((t) => el("li", { textContent: t })));
    $("planBars").replaceChildren(bars(a.bars));

    $("planDuos").hidden = !a.synergies.length;
    $("planDuos").lastElementChild.replaceChildren(...a.synergies.map((s) => el("li", {}, pair(s.ids), el("p", { textContent: s.text }))));

    $("planTime").hidden = !a.style;
    if (a.style) {
      const parts = [["Fino al 14'", a.early], ["Dal 14' al 25'", [a.style.mid]], ["Dal 25' in poi", [a.style.late]]];
      $("planTime").lastElementChild.replaceChildren(...parts.map(([when, text], i) =>
        el("li", {}, el("h4", {}, when, gems(a.curve[i])), ...text.map((t) => el("p", { textContent: t })))));
    }

    $("planJobs").lastElementChild.replaceChildren(...C.ROLES.map((r) => a.jobs.find((j) => j.role === r)).filter(Boolean).map((j) =>
      el("li", {}, champIcon(j.id), el("div", {},
        el("b", { textContent: nameOf(g.slots.find((s) => s.role === j.role)) }),
        el("span", { textContent: `${j.name}, ${ROLE_NAME[j.role]}` }),
        el("p", { textContent: j.tip || "Campione appena uscito: per ora nessun consiglio." })))));

    const risks = a.risks.map((r) => el("li", {}, el("b", { textContent: r.what }), " ", r.fix));
    if (a.second) risks.push(el("li", {}, el("b", { textContent: `Se non funziona, ${a.second.title.toLowerCase()}.` }), " ", a.second.line));
    $("planRisks").hidden = !risks.length;
    $("planRisks").lastElementChild.replaceChildren(...risks);
    renderFoes(g, a);
  }

  /* ---------- i nemici, a mano o dal client ---------- */

  const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  function find(text) {
    const q = flat(text);
    if (!q) return "";
    const list = [...champs.values()];
    const starts = list.filter((c) => flat(c.name).startsWith(q));
    return (list.find((c) => flat(c.name) === q) || (starts.length === 1 ? starts[0] : null))?.id || "";
  }

  const inputs = C.ROLES.map((role, i) => {
    const input = el("input", { type: "text", id: "foe-" + role, autocomplete: "off", spellcheck: false, placeholder: ROLE_NAME[role] });
    input.setAttribute("list", "champNames");
    input.setAttribute("aria-label", `Campione nemico in ${ROLE_NAME[role]}`);
    input.onchange = () => {
      const g = current();
      if (!g) return;
      const id = find(input.value);
      g.foes = C.ROLES.map((r, k) => (k === i ? id : g.foes?.[k] || ""));
      input.classList.toggle("bad", !!input.value.trim() && !id);
      save();
      render();
    };
    const box = el("label", {}, icon("r-" + role), input);
    $("foes").append(box);
    return { input, box };
  });
  $("clearFoes").onclick = () => { delete current().foes; save(); for (const { input } of inputs) input.classList.remove("bad"); render(); };

  function renderFoes(g, us) {
    if (!$("champNames").childElementCount) $("champNames").append(...[...champs.values()].map((c) => el("option", { value: c.name })));
    inputs.forEach(({ input }, i) => {
      const name = champs.get(g.foes?.[i])?.name || "";
      if (!input.classList.contains("bad")) input.value = name;
    });
    const slots = C.ROLES.map((role, i) => ({ role, id: g.foes?.[i] })).filter((s) => s.id);
    $("clearFoes").hidden = !slots.length;
    $("versus").replaceChildren(...(slots.length ? [duel(us, C.analyze(slots, champs))] : []));
  }

  window.EloPlan = { duel, split, pair, render };
  onTeam(render);
}
