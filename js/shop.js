/*
 * Cosa comprare, dalle partite vere (js/builds.js). Niente DOM.
 *
 * Per ogni campione, ruolo e punto della partita si parte dagli oggetti che i
 * giocatori forti scelgono davvero. Poi si corregge per gli avversari:
 *   - che squadra e' (danni fisici o magici, tank, cure, controlli);
 *   - chi si ha davanti in corsia, e ognuno degli altri quattro (js/matchups.js).
 * Tra gli oggetti plausibili si prende chi rende di piu' a parita' di partita.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const B = node ? require("./builds.js") : root.EloBuilds;
  const M = node ? require("./matchups.js") : root.EloMatchups;
  const { CHAMPIONS } = node ? require("./champions.js") : root.EloChampions;
  const { traitsOf } = node ? require("./traits.js") : root.EloTraits;
  const { damageOf } = node ? require("./comp.js") : root.EloComp;

  const item = (id) => B.items[id];
  const cost = (id) => item(id)?.[1] || 0;
  const finished = (id) => !!item(id) && cost(id) >= 1600;
  const bootsIds = new Set(Object.values(B.builds).flatMap((r) => Object.values(r)).flatMap((s) => (s.b ? s.b[1].map((x) => x[0]) : [])));
  // Gli stivali della missione dei ruoli non hanno una scheda: valgono come quelli da cui nascono.
  const UPGRADED = { 3168: 3008, 3170: 3009, 3171: 3158, 3172: 3006, 3173: 3111, 3174: 3047, 3175: 3020 };
  const CLASH = new Map();
  for (const [a, b] of B.clash) for (const [x, y] of [[a, b], [b, a]]) CLASH.set(x, (CLASH.get(x) || new Set()).add(y));

  /* ---------- gli avversari, in numeri ---------- */

  // Quanto ha speso uno, da quello che si vede sul tabellone.
  const worth = (items) => (items || []).reduce((s, i) => s + cost(i), 0);

  /*
   * foes: [{ id, role, dmg, items }]. In partita chi ha piu' oggetti pesa di piu':
   * se il loro danno magico e' tutto sul mid in vantaggio, i conti lo sentono.
   */
  function threat(foes) {
    const values = foes.map((f) => worth(f.items));
    const mean = values.reduce((a, b) => a + b, 0) / (values.length || 1);
    const s = { phys: 0, tanks: 0, heal: 0, dive: 0, cc: 0 };
    let w = 0;
    foes.forEach((f, i) => {
      const t = traitsOf(f.id, f.role);
      const [phys, share] = damageOf(f.id, f.role, f.dmg);
      const k = share * (mean > 1500 ? Math.min(2, Math.max(0.5, values[i] / mean)) : 1);
      w += k;
      s.phys += k * phys;
      s.tanks += +(t.front === 3);
      s.heal += +t.tags.includes("N");
      s.dive += +(t.tags.includes("D") || t.tags.includes("S"));
      s.cc += t.cc;
    });
    if (w) s.phys /= w;
    // Con meno di cinque avversari noti gli altri valgono come la media.
    const part = foes.length / 5;
    const z = B.ctx.names.map((n, k) => {
      const v = n === "phys" ? s.phys : foes.length ? s[n] / part : B.ctx.mean[k];
      return foes.length ? Math.max(-2.5, Math.min(2.5, ((v - B.ctx.mean[k]) / B.ctx.sd[k]) * Math.sqrt(part))) : 0;
    });
    return { ...s, z, known: foes.length, foes };
  }

  /* ---------- chi si ha davanti ---------- */

  const NAME = new Map(CHAMPIONS.map((c) => [c.id, c.name]));
  const AT = new Map(M.champs.map((id, i) => [id, i]));
  // Un numero per carattere: 80 e' zero.
  const read = (text, i, step) => (text && i >= 0 ? (text.charCodeAt(i) - 80) * step : 0);

  /*
   * Quanto un oggetto si compra in piu' (pull) e rende in piu' (gain, in punti)
   * contro ognuno dei nemici. role: il ruolo di chi compra.
   */
  function against(id, role, foes, i, later) {
    const key = i + (later ? "+" : "");
    const t = M.items[role]?.[key];
    return foes.map((f) => {
      const n = AT.get(f.id) ?? -1;
      const lane = f.role === role;
      const pair = lane ? (M.pairs[role]?.[id]?.[f.id]?.[key] || 0) / 20 : 0;
      return { id: f.id, lane, pull: (t ? read(t[lane ? 0 : 1], n, 0.05) : 0) + pair, gain: t ? read(t[lane ? 2 : 3], n, 0.1) : 0 };
    });
  }

  /* ---------- la scelta ---------- */

  // Quanto di un oggetto si ha gia' in tasca, seguendo la ricetta.
  function recipe(id, owned) {
    const bag = owned.slice();
    const missing = [];
    const walk = (i, top) => {
      const at = top ? -1 : bag.indexOf(i);
      if (at >= 0) { bag.splice(at, 1); return cost(i); }
      const parts = item(i)?.[2] || [];
      const have = parts.reduce((s, p) => s + walk(p, false), 0);
      if (!top) missing.push({ id: i, cost: cost(i) - have });
      return have;
    };
    const have = walk(id, true);
    return { have, left: Math.max(0, cost(id) - have), missing };
  }

  function rank(list, view, owned, { id, role, later = false, start = false }) {
    const has = new Set(owned);
    const rows = list.filter(([id]) => !has.has(id) && ![...(CLASH.get(id) || [])].some((x) => has.has(x)) && item(id)).map(([i, share, post]) => {
      const fit = B.fit[i]?.[later ? 1 : 0] || B.fit[i]?.[later ? 0 : 1] || null;
      const n = B.ctx.names.length;
      const pull = fit ? view.z.map((z, k) => z * fit[k]) : [];
      const gain = fit ? view.z.map((z, k) => (z * fit[n + k]) / 10) : [];
      const sum = (l) => l.reduce((a, b) => a + b, 0);
      const vs = against(id, role, view.foes, i, later);
      const lane = vs.find((v) => v.lane) || null;
      return { id: i, base: share / 100, odds: (share / 100) * Math.exp(sum(pull) + sum(vs.map((v) => v.pull))), points: post / 10 + sum(gain) + sum(vs.map((v) => v.gain)),
        inLane: (share / 100) * Math.exp(lane?.pull || 0), lane, vs, pull, gain, ...recipe(i, owned) };
    });
    // Fuori dalla lista restano le scelte rare: contano nel totale.
    const rare = Math.max(0, 1 - list.reduce((s, [, share]) => s + share / 100, 0));
    const total = rows.reduce((s, r) => s + r.odds, 0) || 1;
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0) || 1;
    const [solo, plain] = [sum("inLane"), sum("base")];
    for (const r of rows) {
      r.odds /= total; r.share = r.odds * (1 - rare); r.started = r.have / cost(r.id);
      // Quanti lo prendono contro quell'avversario di corsia, e quanti di solito.
      r.versus = (r.inLane / solo) * (1 - rare); r.usual = (r.base / plain) * (1 - rare);
    }
    // Chi ha gia' in tasca quasi meta' di un oggetto lo finisce. Tra gli altri conta
    // la resa, ma solo per quelli scelti davvero contro questi nemici. All'inizio
    // della partita la resa non distingue gli oggetti: vale la scelta dei piu'.
    const tier = (r) => (start ? 0 : r.started >= 0.4 ? 2 : r.odds >= M.meta.rare ? 1 : 0);
    rows.sort((a, b) => tier(b) - tier(a) || (tier(a) ? b.points - a.points : b.share - a.share));
    // L'alternativa e' quello che i forti prendono di piu', se non e' gia' il primo.
    const [best, ...others] = rows;
    others.sort((a, b) => b.share - a.share);
    if (best && best.share < 0.25 && others[0]?.share > best.share * 1.4) best.few = item(others[0].id)[0];
    if (best?.lane) best.shift = shift(rows, best);
    return best ? [best, ...others] : [];
  }

  // Cosa cambia contro l'avversario di corsia, se non e' gia' il motivo del consiglio.
  function shift(rows, best) {
    const up = (r) => r.versus - r.usual;
    const foe = NAME.get(best.lane.id) || best.lane.id;
    const top = rows.reduce((a, b) => (up(b) > up(a) ? b : a));
    if (up(top) >= 0.05) return top === best ? "" : `contro ${foe} sale ${item(top.id)[0]}: ${Math.round(top.versus * 100)}% invece di ${Math.round(top.usual * 100)}%`;
    return rows.every((r) => Math.abs(up(r)) < 0.05) ? `contro ${foe} si compra come al solito` : "";
  }

  // Perche' proprio questo: solo i motivi che i dati sentono davvero.
  function why(r, view) {
    const out = [];
    const tags = item(r.id)[3];
    const pct = (v) => Math.round(v * 100) + "%";
    const name = (v) => NAME.get(v.id) || v.id;
    // Prima il matchup: contro chi si e' in corsia, poi gli altri nemici.
    if (r.lane && r.versus - r.usual >= 0.05 && r.lane.pull >= 0.1) out.push(`contro ${name(r.lane)} lo prende il ${pct(r.versus)}, di solito il ${pct(r.usual)}`);
    const met = r.vs.filter((v) => !v.lane && v.pull >= 0.2).sort((a, b) => b.pull - a.pull).slice(0, 2);
    if (met.length) out.push(`si compra di più contro ${met.map(name).join(" e ")}`);
    // Il motivo si dice se lo sentono i dati e se l'oggetto serve proprio a quello.
    const strong = (k, use) => ((r.pull[k] || 0) >= 0.2 || (r.gain[k] || 0) >= 0.3) && [...use].some((t) => tags.includes(t));
    if (strong(0, view.phys >= 0.5 ? "a" : "m")) out.push(view.phys >= 0.5 ? `${Math.round(view.phys * 100)}% dei loro danni è fisico` : `${Math.round(100 - view.phys * 100)}% dei loro danni è magico`);
    if (strong(1, "x") && view.z[1] > 0) out.push(view.tanks >= 2 ? "hanno due tank" : "hanno un tank");
    if (tags.includes("w") && view.heal >= 1) out.push("si curano molto");
    if (strong(3, "ahm") && view.z[3] > 0) out.push("vi saltano addosso");
    if (strong(4, "m") && view.z[4] > 0) out.push("hanno tanti controlli");
    if (r.started >= 0.4) out.push("è già iniziato");
    else if (r.few) out.splice(2, 9, `rende più di ${r.few}, che è il più scelto`);
    return out.slice(0, 3);
  }

  const table = (id, role) => {
    const c = B.builds[id];
    if (!c) return null;
    if (c[role]?.["1"]) return c[role];
    // Ruolo insolito: si usa quello dove si gioca di piu'.
    return Object.values(c).filter((t) => t["1"]).sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0] || null;
  };

  /*
   * Il prossimo acquisto. items: id nell'inventario; minute: minuto di gioco.
   * Restituisce { boots, next: [migliore, alternativa], done } oppure null.
   */
  function next({ id, role, items = [], minute = 0, foes = [] }) {
    const t = table(id, role);
    if (!t) return null;
    const view = threat(foes);
    const bag = items.map((i) => UPGRADED[i] || i);
    const done = bag.filter(finished).filter((i) => !bootsIds.has(i)).length;
    const shod = bag.some((i) => bootsIds.has(i));
    const key = String(Math.min(done, 3) + 1);
    const dress = (r) => ({ ...r, name: item(r.id)[0], total: cost(r.id), why: why(r, view) });
    const pick = (k, later) => (t[k] ? rank(t[k][1], view, bag, { id, role, later }).slice(0, 2).map(dress) : []);
    const boots = !shod && t.b ? pick("b", false) : [];
    const main = done >= 5 + !shod ? [] : pick(key, done > 0).length ? pick(key, done > 0) : pick("3", true);
    // Prima quello che di solito si finisce prima.
    const early = boots.length && (!main.length || t.b[0] <= (t[key]?.[0] ?? 99) || minute > t.b[0] + 2);
    return { next: early ? boots : main, after: early ? main : boots, boots: !!early, done, due: early ? t.b[0] : t[key]?.[0] ?? null, view };
  }

  // La ricetta come albero: cosa si ha gia', e quanto manca per chiudere ogni pezzo.
  function tree(id, bag, top = true) {
    const at = top ? -1 : bag.indexOf(id);
    if (at >= 0) { bag.splice(at, 1); return { id, owned: true, left: 0, have: cost(id), kids: [] }; }
    const kids = (item(id)?.[2] || []).map((k) => tree(k, bag, false));
    const have = kids.reduce((n, k) => n + k.have, 0);
    return { id, owned: false, left: Math.max(0, cost(id) - have), have, kids };
  }
  const used = (n) => (n.owned ? [n.id] : n.kids.flatMap(used));
  // Tutti i modi di comprare qualcosa per quel pezzo: intero, a parti, o niente.
  function ways(n, gold) {
    if (n.owned) return [{ cost: 0, buy: [], gone: [] }];
    let parts = [{ cost: 0, buy: [], gone: [] }];
    for (const k of n.kids) parts = parts.flatMap((a) => ways(k, gold - a.cost).map((b) => ({ cost: a.cost + b.cost, buy: [...a.buy, ...b.buy], gone: [...a.gone, ...b.gone] })));
    return n.left <= gold ? [...parts, { cost: n.left, buy: [n.id], gone: used(n) }] : parts;
  }
  // I ciondoli non occupano un posto dell'inventario.
  const TRINKET = new Set([3330, 3340, 3363, 3364, 3348]);
  const after = (bag, w) => { const left = bag.slice(); for (const g of w.gone) left.splice(left.indexOf(g), 1); return [...left, ...w.buy]; };
  const fits = (bag) => bag.filter((i) => !TRINKET.has(i)).length <= 6;

  /*
   * Con l'oro che si ha adesso: l'oggetto intero, oppure i pezzi che ne spendono di
   * piu'. A parita' (50 di oro) vince il pezzo piu' grosso, poi chi occupa meno posti.
   */
  function basket(target, items, gold) {
    const bag = items.map((i) => UPGRADED[i] || i);
    const root = tree(target, bag.slice());
    const all = ways(root, gold);
    const big = (w) => Math.max(0, ...w.buy.map(cost));
    const room = all.filter((w) => fits(after(bag, w)));
    const list = room.length ? room : all;
    const whole = gold >= root.left ? all[all.length - 1] : null;
    const most = Math.max(...list.map((w) => w.cost));
    const best = whole || list.filter((w) => w.cost >= most - 50).sort((a, b) => big(b) - big(a) || b.cost - a.cost || a.buy.length - b.buy.length)[0];
    return { whole: !!whole, buy: best.buy.slice().sort((a, b) => cost(b) - cost(a)), spent: best.cost, left: root.left - best.cost, bag: after(bag, best) };
  }

  const WARD = { id: 2055, name: "Lume di controllo", cost: 75 };
  // L'oggetto da support non e' tra i numeri di builds.js: e' uguale per tutti.
  const ATLAS = { id: 3865, name: "Atlante del mondo", cost: 400 };
  const PETS = [0, [[1102, 34, 0], [1103, 33, 0], [1101, 33, 0]]];
  const [POTION, FOUNTAIN, SIP] = [50, 120, new Set([2003, 2010, 2055])];
  /*
   * Con che cosa si parte, finche' si e' in base senza niente: l'oggetto di avvio e
   * le pozioni che ci stanno. Con tanto oro (strumento di allenamento) non serve.
   */
  function first({ id, role, items = [], gold = 0, minute = 0, foes = [] }) {
    if (minute * 60 >= FOUNTAIN || gold > 1000 || items.some((i) => !TRINKET.has(i) && !SIP.has(i))) return null;
    // Chi in quel ruolo ha poche partite puo' avere solo la partenza; in giungla un cucciolo serve sempre.
    const start = (B.builds[id]?.[role]?.s || (role === "jungle" ? PETS : table(id, role)?.s))?.[1];
    const list = role === "support" ? [ATLAS] : start ? rank(start, threat(foes), [], { id, role, start: true }).map((r) => ({ id: r.id, name: item(r.id)[0], cost: cost(r.id), share: r.share })) : [];
    const [best, alt] = list.filter((x) => x.cost <= gold);
    if (!best) return null;
    return { ...best, potions: Math.min(2, Math.floor((gold - best.cost) / POTION)), alt: alt?.share >= 0.2 ? alt : null };
  }
  /*
   * Cosa comprare tornando in base adesso. Prima l'oggetto consigliato; quello che
   * avanza va sugli stivali, sull'oggetto dopo se il primo e' finito, e in fondo su
   * un lume di controllo. Un oggetto alla volta: niente pezzi sparsi.
   * soon: secondi al prossimo obiettivo. Se li' l'oggetto non si finisce ma un altro
   * dei consigliati si', lo dice in `quick`.
   */
  function trip({ id, role, items = [], gold = 0, minute = 0, cs = 0, foes = [], soon = Infinity }) {
    const plan = next({ id, role, items, minute, foes });
    const goal = plan?.next[0];
    if (!goal) return null;
    const cart = basket(goal.id, items, gold);
    const buy = cart.buy.slice();
    let rest = gold - cart.spent;
    const more = cart.whole ? next({ id, role, items: cart.bag, minute, foes })?.next[0] : plan.after[0];
    const boots = more && bootsIds.has(more.id);
    if (more && rest >= 300 && (cart.whole || boots || bootsIds.has(goal.id))) {
      const extra = basket(more.id, cart.bag, rest);
      buy.push(...extra.buy);
      rest -= extra.spent;
    }
    const rate = income({ role, cs, minute });
    const quick = !cart.whole && soon <= 120 ? [plan.next[1], plan.after[0]].find((x) => x && x.total >= 900 && x.left <= gold) || null : null;
    return {
      goal, alt: plan.next[1] || null, whole: cart.whole, buy, spent: gold - rest, left: cart.left, rest,
      ward: rest >= WARD.cost && !items.includes(WARD.id) ? WARD : null,
      // Quanto manca a finire l'oggetto, dopo questa spesa, al ritmo di sempre.
      minutes: cart.whole ? 0 : Math.max(0, (cart.left - rest) / rate), rate, quick,
      first: first({ id, role, items, gold, minute, foes }),
    };
  }

  /* ---------- ritmo ---------- */

  const at = (list, minute) => {
    const x = Math.min(30, Math.max(5, minute)) / 5 - 1;
    const i = Math.min(list.length - 2, Math.floor(x));
    return list[i].map((v, k) => v + (list[i + 1][k] - v) * (x - i));
  };
  /*
   * Minion rispetto a chi gioca lo stesso campione nello stesso ruolo.
   * gap: quanti in piu' o in meno; z: in deviazioni standard.
   */
  function farm({ id, role, cs, minute }) {
    if (!B.pace[role] || minute < 4 || minute > 32) return null;
    const [mean, sd] = at(B.pace[role], minute);
    const f = B.farm[id]?.[role];
    const own = f ? (minute <= 10 || f.length < 2 ? f[0] / B.pace[role][1][0] : minute >= 20 ? f[1] / B.pace[role][3][0] : f[0] / B.pace[role][1][0] + ((minute - 10) / 10) * (f[1] / B.pace[role][3][0] - f[0] / B.pace[role][1][0])) : 1;
    const usual = mean * own * (minute < 5 ? minute / 5 : 1);
    return { usual: Math.round(usual), gap: Math.round(cs - usual), z: (cs - usual) / sd };
  }
  // Oro al minuto che ci si puo' aspettare nei prossimi minuti.
  function income({ role, cs, minute }) {
    const [a, b, c] = B.income[role] || B.income.mid;
    const t = Math.min(33, Math.max(6, minute));
    return Math.max(150, a + (b * t) / 10 + (c * cs) / Math.max(1, minute));
  }

  /*
   * La strada intera, per quando la partita non e' ancora cominciata.
   * Ogni passo tiene conto di quelli prima.
   */
  function path({ id, role, foes = [] }) {
    const t = table(id, role);
    if (!t) return null;
    const view = threat(foes);
    const bag = [];
    const steps = ["1", "2", "3"].filter((k) => t[k]).map((k, i) => {
      const [best, alt] = rank(t[k][1], view, bag, { id, role, later: i > 0 });
      if (!best) return null;
      bag.push(best.id);
      return { id: best.id, name: item(best.id)[0], minute: t[k][0], share: best.share, why: why(best, view), alt: alt ? { id: alt.id, name: item(alt.id)[0], share: alt.share } : null };
    }).filter(Boolean);
    const one = (k) => { const r = t[k] && rank(t[k][1], view, [], { id, role, start: k === "s" })[0]; return r ? { id: r.id, name: item(r.id)[0], share: r.share, why: why(r, view) } : null; };
    return { start: one("s"), boots: one("b"), steps };
  }

  // I nomi di quello che si compra, con i doppioni contati: ["Daga x2", "Stivali"].
  const names = (ids) => [...new Set(ids)].map((id) => { const n = ids.filter((x) => x === id).length; return item(id)[0] + (n > 1 ? ` x${n}` : ""); });

  // "una pozione", "2 pozioni": quello che si aggiunge all'oggetto di partenza.
  const sips = (n) => (n > 1 ? `${n} pozioni` : n ? "una pozione" : "");

  const api = { names, sips, next, basket, trip, path, threat, farm, income, recipe, item, cost, worth };
  if (node) module.exports = api;
  else root.EloShop = api;
})(this);
