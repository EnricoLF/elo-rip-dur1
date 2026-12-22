/* Sezione "Come giocarla": piano della squadra estratta e confronto con i nemici. */
{
  const { $, el, icon, champIcon, itemIcon, champs, ROLE_NAME, current, lineup, nameOf, save, isBusy, onTeam, rated, learn, serious } = window.EloApp;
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

  /* ---------- stima dalle partite vere ---------- */

  const S = window.EloStats;
  const O = window.EloOdds;
  const SHOP = window.EloShop;
  const it = (n, digits = 0) => n.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const pc = (p, digits = 1) => it(p * 100, digits) + "%";
  // Vicino al 50% un punto di logit ne vale 25 di percentuale.
  const points = (e) => (Math.abs(e) < 0.002 ? "0" : (e > 0 ? "+" : "−") + it(Math.abs(e) * 25, 1));
  const foesOf = (g) => C.ROLES.map((role, i) => ({ role, id: g.foes?.[i] })).filter((s) => s.id);

  // Le partite gia' segnate, con quello che ne diceva la draft: da qui il vostro scarto.
  const past = (except) => rated().filter((g) => g !== except).map((g) => ({ won: g.result === "W", z: O.read(S, lineup(g), foesOf(g), champs, { practice }).z }));
  const practice = window.EloBoard.know.e;
  function odds(us, them, g = current()) {
    // Chi conosce il suo campione lo sa solo la formazione estratta.
    const drawn = g ? lineup(g) : [];
    const seats = us.map((x) => ({ role: x.role, id: x.id, know: drawn.find((s) => s.id === x.id && s.role === x.role)?.know }));
    return O.read(S, seats, them, champs, { past: past(g), practice });
  }

  function sources(r) {
    const { lines } = r;
    const top = r.comp.slice().sort((a, b) => Math.abs(b.e) - Math.abs(a.e))[0];
    const mostly = top && Math.abs(top.e) >= 0.02 ? `Composizione: ${(top.v > 0 ? "" : "loro, ") + top.text[0].toLowerCase() + top.text.slice(1)}` : "Composizione delle squadre";
    return [
      [lines.champs, r.against ? "Forza dei campioni, i vostri contro i loro" : "Forza dei vostri campioni"],
      [lines.lanes, "Scontri in corsia"],
      [lines.cross, "Scontri tra ruoli diversi"],
      [lines.duos, "Campioni che rendono di più insieme"],
      [lines.comp, mostly],
      [lines.know, "Quanto conoscete i vostri campioni"],
      [lines.team, `Il vostro storico: ${r.team.won} ${r.team.won === 1 ? "vinta" : "vinte"} su ${r.team.n}`],
    ].filter(([e]) => Math.abs(e) >= 0.002).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
  }

  // Ruolo per ruolo: quanto vince ognuno e com'e' andata quando si sono incontrati.
  const gold = (g) => `${g > 0 ? "+" : g < 0 ? "−" : ""}${it(Math.abs(Math.round(g / 10) * 10))} oro al 15'`;
  function lanes(r) {
    const cell = (x, other) => {
      const td = el("td", {}, x ? champIcon(x.id) : "", x ? el("div", {}, el("b", { textContent: x.wr === null ? "n.d." : pc(x.wr) }), el("small", { textContent: x.wr === null ? "mai visto qui" : `${it(x.n)} partite` })) : "");
      if (x?.wr && other?.wr && x.wr > other.wr) td.className = "best";
      return td;
    };
    return el("table", { className: "lanes" },
      el("thead", {}, el("tr", {}, el("th", { textContent: "Voi" }), el("th", { textContent: r.against ? "Vincete la sfida" : "" }), el("th", { textContent: r.against ? "Loro" : "" }))),
      el("tbody", {}, ...r.lanes.filter((l) => l.us || l.them).map((l) => {
        const mid = el("th", { scope: "row" }, el("span", { textContent: ROLE_NAME[l.role] }));
        if (l.us && l.them) mid.append(el("b", { textContent: l.duel ? pc(l.duel.wr) : "n.d." }), el("small", { textContent: l.duel ? gold(l.duel.gold) : "troppo rara" }));
        return el("tr", {}, cell(l.us, l.them), mid, cell(l.them, l.us));
      })));
  }

  function proof() {
    const { meta, test } = S;
    const [first, last] = [meta.patches[0], meta.patches[meta.patches.length - 1]];
    const [said, won] = test.bins[test.bins.length - 1];
    return `Modello su ${it(meta.matches)} classificate${meta.where ? ` ${meta.where}` : ""}, patch ${first === last ? first : `${first}-${last}`}. Provato su ${it(test.n)} partite successive che non aveva visto: dove dava ${pc(said, 0)} si è vinto nel ${pc(won, 0)}. La sola draft indovina chi vince nel ${pc(test.accuracy, 0)} dei casi: il resto lo decidete giocando.`;
  }

  function forecast(us, them, g) {
    const r = odds(us, them, g);
    const label = !r.against ? "contro una squadra media" : r.against < 5 || r.size < 5 ? "stima di vittoria, provvisoria" : "stima di vittoria";
    const list = sources(r);
    return el("div", { className: "duel" },
      el("div", { className: "odds" }, el("strong", { textContent: pc(r.p, 0) }), el("span", { textContent: label }),
        el("small", { textContent: `margine da ${it(r.low * 100)} a ${pc(r.high, 0)}` })),
      el("ul", { className: "factors" }, ...(list.length ? list : [[0, "Le due squadre si equivalgono"]]).map(([e, text]) =>
        el("li", { className: e > 0 ? "up" : e < 0 ? "down" : "" }, el("b", { textContent: points(e) }), text))),
      lanes(r),
      el("p", { className: "fine", textContent: proof() }));
  }

  // Stima e risposte a quello che hanno loro.
  function duel(us, them, g) {
    const box = forecast(us.team, them.team, g);
    box.append(el("ul", { className: "answers" }, ...C.answers(us, them).map((a) => el("li", {}, a.ids.length ? pair(a.ids) : "", el("p", { textContent: a.text })))));
    return box;
  }

  /* ---------- la squadra estratta ---------- */

  function render() {
    const g = current();
    const a = g && !isBusy() ? C.analyze(lineup(g), champs) : null;
    $("piano").hidden = !a;
    if (!a) return;
    $("planOdds").hidden = serious();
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

    renderShop(g);
    const risks = a.risks.map((r) => el("li", {}, el("b", { textContent: r.what }), " ", r.fix));
    if (a.second) risks.push(el("li", {}, el("b", { textContent: `Se non funziona, ${a.second.title.toLowerCase()}.` }), " ", a.second.line));
    $("planRisks").hidden = !risks.length;
    $("planRisks").lastElementChild.replaceChildren(...risks);
    if (!serious()) renderFoes(g, a);
  }

  // Che cosa comprare, passo per passo, per ognuno e contro chi avete davanti.
  function renderShop(g) {
    const foes = foesOf(g).map((f) => ({ ...f, dmg: champs.get(f.id)?.dmg }));
    const rows = C.ROLES.map((role) => g.slots.find((s) => s.role === role && s.champ)).filter(Boolean).map((s) => {
      const p = SHOP.path({ id: s.champ, role: s.role, foes });
      const name = champs.get(s.champ).name;
      if (!p || !p.steps.length) return el("li", {}, champIcon(s.champ), el("div", { className: "who" }, el("b", { textContent: name }), "Troppo poche partite in questo ruolo per consigliare."));
      const step = (x, label) => el("li", {}, itemIcon(x.id), el("div", {}, el("small", { textContent: label }), el("b", { textContent: x.name }),
        x.why?.length ? el("span", { textContent: x.why[0] }) : x.alt ? el("span", { textContent: `oppure ${x.alt.name}` }) : ""));
      return el("li", {}, champIcon(s.champ), el("div", { className: "who" }, el("b", { textContent: name }), nameOf(s)),
        el("ol", { className: "path" }, ...(p.start ? [step(p.start, "Partenza")] : []), ...(p.boots ? [step(p.boots, "Stivali")] : []),
          ...p.steps.map((x) => step(x, `Verso il ${Math.round(x.minute)}'`))));
    });
    $("planShop").lastElementChild.replaceChildren(...rows);
    const t = window.EloBuilds.meta;
    $("shopText").textContent = `Da ${it(t.matches)} partite, minuto per minuto. Conta quanto si vince a parità di oro, non la percentuale grezza: gli oggetti comprati quando si è già avanti sembrano sempre fortissimi.${foes.length ? "" : " Con i nemici scritti gli oggetti si adattano a chi avete davanti, corsia per corsia."}`;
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

  // Quanto ognuno conosce il campione che gli e' toccato. Resta per la prossima volta.
  function renderKnow(g) {
    const seats = C.ROLES.map((role) => g.slots.find((s) => s.role === role)).filter(Boolean);
    $("know").replaceChildren(...seats.map((s, i) => {
      const pick = el("select", {}, new Option("Non so", ""), new Option("Non lo usa", 0), new Option("Ogni tanto", 1), new Option("Lo usa spesso", 2));
      pick.value = lineup(g).find((x) => x.role === s.role).know ?? "";
      pick.setAttribute("aria-label", `Quanto ${nameOf(s)} conosce ${champs.get(s.champ).name}`);
      pick.onchange = () => {
        learn(s.pid, s.champ, pick.value === "" ? undefined : +pick.value);
        render();
        $("know").querySelectorAll("select")[i].focus();
      };
      return el("div", {}, champIcon(s.champ), el("span", { textContent: nameOf(s) }), pick);
    }));
  }

  function renderFoes(g, us) {
    renderKnow(g);
    inputs.forEach(({ input }, i) => {
      const name = champs.get(g.foes?.[i])?.name || "";
      if (!input.classList.contains("bad")) input.value = name;
    });
    const slots = foesOf(g);
    $("clearFoes").hidden = !slots.length;
    $("versus").replaceChildren(slots.length ? duel(us, C.analyze(slots, champs), g) : forecast(us.team, [], g));
  }

  window.EloPlan = { duel, forecast, odds, split, pair, render, find, past, practice, it, pc, points };
  onTeam(render);
}
