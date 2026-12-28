/*
 * Prima di giocare: rune, incantesimi, abilita' e oggetti del tuo campione, con il
 * bottone che li mette nel client; la tua corsia in due parole; le due squadre a
 * confronto. Si vede nella selezione e nel caricamento.
 */
{
  const { el, champIcon, itemIcon, champs, ROLE_NAME } = window.EloApp;
  const S = window.EloSetup;
  const I = window.EloIntel;
  const CH = window.EloCharts;
  const DATA = window.EloRunes;
  const COLS = 14;

  // Rune e incantesimi stanno in un foglio solo, nell'ordine di js/runes.js.
  const list = [DATA.styles, DATA.runes, DATA.shards].flatMap((x) => Object.entries(x));
  const names = [...list, ...Object.entries(DATA.spells)];
  const place = new Map([...list.map(([id], i) => ["r" + id, i]), ...Object.keys(DATA.spells).map((id, i) => ["s" + id, list.length + i])]);
  const rows = Math.ceil(names.length / COLS);
  function pic(key, cls = "") {
    const i = place.get(key);
    const n = el("i", { className: `rune ${cls}`.trim(), title: names[i]?.[1] || "" });
    n.setAttribute("role", "img");
    n.setAttribute("aria-label", names[i]?.[1] || "");
    n.style.backgroundSize = `${COLS * 100}% ${rows * 100}%`;
    n.style.backgroundPosition = `${((i % COLS) / (COLS - 1)) * 100}% ${(Math.floor(i / COLS) / (rows - 1)) * 100}%`;
    return n;
  }
  const rune = (id, cls) => pic("r" + id, cls);

  let chosen = 0;            // quale pagina di rune, tra quelle piu' usate
  let whose = "";
  let said = "";
  let busy = false;
  let redraw = () => {};
  const numberOf = (id) => +Object.entries(window.EloDdragon.keys).find(([, x]) => x === id)?.[0] || 0;

  async function send(p, title) {
    busy = true;
    said = "Scrivo nel client…";
    redraw();
    const tell = (r) => S.WHY[r?.why] || S.WHY.errore;
    try {
      const set = S.items(p, title, numberOf(p.id));
      const a = await window.EloPeople.post(S.runes(p, p.pages[chosen], title));
      const b = set ? await window.EloPeople.post(set) : { ok: true };
      said = a.ok && b.ok ? `Fatto: rune già scelte${set ? " e oggetti nel negozio, sotto i set personalizzati" : ""}.`
        : a.ok ? `Rune a posto, gli oggetti no. ${tell(b)}` : b.ok && set ? `Oggetti a posto, le rune no. ${tell(a)}` : tell(a);
    } catch { said = "Il programma non risponde: controlla che Avvia.bat sia aperto."; }
    busy = false;
    redraw();
  }

  function gear(p, can) {
    const c = champs.get(p.id);
    if (whose !== `${p.id} ${p.role}`) { whose = `${p.id} ${p.role}`; chosen = 0; said = ""; }
    const page = p.pages[chosen] || p.pages[0];
    const title = `${c.name} ${ROLE_NAME[p.role].toLowerCase()}`;
    const tab = (x, i) => { const b = el("button", { type: "button", className: "ghost", onclick: () => { chosen = i; said = ""; redraw(); } }, rune(x.perks[0]), `${Math.round(x.share)}%`); b.setAttribute("aria-pressed", i === chosen); b.setAttribute("aria-label", `${x.names.key}, scelta dal ${Math.round(x.share)}%, vince il ${x.wr.toFixed(1).replace(".", ",")}%`); return b; };
    const { path } = p;
    const row = (label, ...what) => el("div", { className: "gearrow" }, el("span", { textContent: label }), el("div", {}, ...what));
    return el("div", { className: "mine gear" }, el("h3", { textContent: "Preparati" }),
      el("div", { className: "facing" }, champIcon(p.id), el("div", {}, el("b", { textContent: c.name }), el("span", { textContent: `${ROLE_NAME[p.role]}, da ${p.n.toLocaleString("it-IT")} partite vere${p.few ? ": poche, prendile con cautela" : ""}` }))),
      p.from ? el("p", { className: "fine", textContent: `In questo ruolo non si gioca quasi mai: questi sono i numeri da ${ROLE_NAME[p.role].toLowerCase()}.` }) : "",
      p.pages.length > 1 ? el("div", { className: "marks3" }, ...p.pages.map(tab)) : "",
      row(page.names.primary, rune(page.perks[0], "key"), ...page.perks.slice(1, 4).map((x) => rune(x))),
      row(page.names.sub, ...page.perks.slice(4, 6).map((x) => rune(x)), ...page.perks.slice(6).map((x) => rune(x, "shard"))),
      p.spells[0] ? row("Incantesimi", ...p.spells[0].ids.map((x) => pic("s" + x)), p.spells[1] && p.spells[1].share >= 15 ? el("span", {}, "oppure ", p.spells[1].names.join(" e ")) : "") : "",
      p.max.length ? row("Abilità", el("b", { textContent: p.max.join(" > ") }), p.open.length ? el("span", { textContent: `primi livelli ${p.open.join(" ")}` }) : "") : "",
      path ? row("Oggetti", ...[path.start, ...path.steps.slice(0, 1), path.boots, ...path.steps.slice(1)].filter(Boolean).map((x) => itemIcon(x.id))) : "",
      can ? el("button", { type: "button", className: "ghost", disabled: busy, textContent: "Importa nel client", onclick: () => send(p, title) }) : "",
      el("p", { className: "fine", role: "status", textContent: said || (can ? "Mette nel client una pagina di rune e un set di oggetti con il nome dell'app. Le tue pagine non si toccano." : "") }));
  }

  const lane = (b) => el("div", { className: "brief" }, el("h3", { textContent: `Contro ${champs.get(b.foe.id).name}` }), el("div", { className: "facing" }, champIcon(b.foe.id), el("div", {}, el("b", { textContent: b.wr === null ? "Matchup raro" : `${(b.wr * 100).toFixed(1).replace(".", ",")}% vinte` }), el("span", { textContent: "da chi gioca il tuo campione in questa corsia" }))),
    el("ul", { className: "why" }, ...b.lines.map((t) => el("li", { textContent: t }))));

  // Le due squadre su sei assi: i tratti di js/comp.js, tutti da 0 a 1.
  const AXES = [["Ingaggio", (a) => a.bars.engage], ["Prima linea", (a) => a.bars.front], ["Controllo", (a) => a.bars.cc], ["Distanza", (a) => a.bars.poke], ["Protezione", (a) => a.bars.peel], ["Fine partita", (a) => Math.max(0, Math.min(1, a.curve[2] / 3))]];
  const teams = (a, b) => el("div", { className: "teams" }, el("h3", { textContent: "Le squadre a confronto" }), CH.radar({ axes: AXES.map(([n]) => n), label: "Le due squadre a confronto",
    series: [a && { name: "Voi", color: CH.US, values: AXES.map(([, f]) => f(a)) }, b && { name: "Loro", color: CH.THEM, values: AXES.map(([, f]) => f(b)) }].filter(Boolean) }));

  // Tutto quello che si sa: me { id, role }, us e them [{ id, role }].
  function gather({ me, us, them }) {
    return { setup: me?.id ? S.plan({ id: me.id, role: me.role, foes: them.map((f) => ({ ...f, dmg: champs.get(f.id)?.dmg })) }) : null, brief: me?.id ? I.brief({ me, us, them, champs }) : null };
  }
  function panel({ me, us, them, a, b, can }) {
    const { setup, brief } = gather({ me, us, them });
    const cells = [setup ? gear(setup, can) : "", brief ? lane(brief) : "", us.length + them.length >= 2 ? teams(a, b) : ""].filter(Boolean);
    return cells.length ? el("div", { className: "prep" }, ...cells) : "";
  }

  window.EloPrep = { panel, gather, wire(f) { redraw = f; } };
}
