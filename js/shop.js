/*
 * Cosa comprare, dalle partite vere (js/builds.js). Niente DOM.
 *
 * Per ogni campione, ruolo e punto della partita si parte dagli oggetti che i
 * giocatori forti scelgono davvero. Poi si corregge per gli avversari:
 *   - che squadra e' (danni fisici o magici, tank, cure, controlli);
 *   - chi si ha davanti in corsia, e ognuno degli altri quattro (js/matchups.js).
 * L'oggetto di partenza si sceglie sul matchup di corsia: chi arriva avanti al 15' e
 * chi vince, partendo con l'uno o con l'altro (js/starts.js).
 * Si sceglie tra gli oggetti di base, quelli che con quel campione si comprano di solito:
 * vince chi rende di piu' a parita' di partita, contando anche cosa fa l'oggetto contro
 * quello che sanno fare e hanno addosso i nemici (js/counter.js). Un oggetto situazionale
 * passa davanti solo con un motivo, che si dice, e se rende abbastanza di piu': quanto lo
 * decidono le partite (js/choice.js).
 */
(function (root) {
  const node = typeof module !== "undefined";
  const B = node ? require("./builds.js") : root.EloBuilds;
  const M = node ? require("./matchups.js") : root.EloMatchups;
  const S = node ? require("./starts.js") : root.EloStarts;
  const C = node ? require("./counter.js") : root.EloCounter;
  const RULE = node ? require("./choice.js") : root.EloChoice;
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
  function threat(foes, minute = 14) {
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
    // Prima della partita, o se manca, il livello e' quello che si ha di solito a quel minuto.
    const usual = Math.max(1, Math.min(18, Math.round(2 + minute * 0.62)));
    return { ...s, z, known: foes.length, foes, seen: C.scan(foes.map((f, i) => ({ ...f, level: f.level || usual, worth: values[i] }))) };
  }

  /* ---------- chi si ha davanti ---------- */

  // "il 45%", "l'11%": la percentuale con il suo articolo.
  const the = (v) => { const n = Math.round(v * 100); return `${n === 1 || n === 8 || n === 11 || (n >= 80 && n < 90) ? "l'" : "il "}${n}%`; };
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

  const FIRM = 0.4;             // da qui un oggetto e' gia' iniziato
  /*
   * Le soglie di js/choice.js, cercate da tools/stats/choice.py. base: da quanto si compra
   * un oggetto e' "di base"; proof: quanti punti devono dare i motivi di un situazionale;
   * edge: di quanti punti deve rendere di piu'; scale: quanto vale un punto stimato; worth:
   * punti per unita' di forza di ogni tipo di motivo di js/counter.js;
   * cap: quanti punti danno al massimo; habit: a resa quasi uguale, quello piu' comprato.
   * meta: quanto si guadagna con ogni soglia.
   */
  const { base: BASE, proof: PROOF, edge: EDGE, scale: SCALE, worth: WORTH, cap: CAP, habit: HABIT } = RULE;
  const STAY = 1;               // l'obiettivo gia' detto cambia solo per almeno un punto: scelta nostra, per non cambiare idea di continuo
  // I punti di un motivo. Quelli che nelle partite non rendono valgono zero: si dicono, ma dopo gli altri.
  const value = (f) => f.force * (WORTH[f.kind] || 0);
  // Gli oggetti di un posto, dal consigliato.
  function rank(list, view, owned, { id, role, later = false, start = false, keep = 0 }) {
    const has = new Set(owned);
    const rows = list.filter(([id]) => !has.has(id) && ![...(CLASH.get(id) || [])].some((x) => has.has(x)) && item(id)).map(([i, share, post]) => {
      const fit = B.fit[i]?.[later ? 1 : 0] || B.fit[i]?.[later ? 0 : 1] || null;
      const n = B.ctx.names.length;
      const pull = fit ? view.z.map((z, k) => z * fit[k]) : [];
      const gain = fit ? view.z.map((z, k) => (z * fit[n + k]) / 10) : [];
      const sum = (l) => l.reduce((a, b) => a + b, 0);
      const vs = against(id, role, view.foes, i, later);
      const lane = vs.find((v) => v.lane) || null;
      const facts = start ? [] : C.reasons(i, view.seen).sort((a, b) => value(b) - value(a) || b.force - a.force);
      const proof = Math.min(CAP, sum(facts.map(value)));
      const points = post / 10 + sum(gain) + sum(vs.map((v) => v.gain));
      return { id: i, base: share / 100, odds: (share / 100) * Math.exp(sum(pull) + sum(vs.map((v) => v.pull))), points, facts, proof, score: SCALE * points + proof + HABIT * Math.log(share / 100),
        inLane: (share / 100) * Math.exp(lane?.pull || 0), lane, vs, pull, gain, ...recipe(i, owned) };
    });
    // Fuori dalla lista restano le scelte rare: contano nel totale.
    const rare = Math.max(0, 1 - list.reduce((s, [, share]) => s + share / 100, 0));
    const total = rows.reduce((s, r) => s + r.odds, 0) || 1;
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0) || 1;
    const [solo, plain, top] = [sum("inLane"), sum("base"), Math.max(...rows.map((r) => r.base))];
    for (const r of rows) {
      r.odds /= total; r.share = r.odds * (1 - rare); r.started = r.have / cost(r.id);
      r.main = r.base >= top * BASE[0] || r.base >= BASE[1];
      // Quanti lo prendono contro quell'avversario di corsia, e quanti di solito.
      r.versus = (r.inLane / solo) * (1 - rare); r.usual = (r.base / plain) * (1 - rare);
    }
    // Chi ha gia' in tasca quasi meta' di un oggetto lo finisce. Lo stesso pezzo puo'
    // servire a due oggetti: anche li' prima quello di base, a meno che dell'altro non
    // si abbia gia' molto di piu'. Poi quelli di base, dal migliore contro questi nemici.
    const most = Math.max(...rows.map((r) => r.started));
    const tier = (r) => (start ? 0 : r.started < FIRM ? +r.main : r.started < most - 0.15 ? 1.5 : 2 + r.main);
    rows.sort((a, b) => tier(b) - tier(a) || (tier(a) ? b.score - a.score : b.share - a.share));
    // Fuori da quelli di base si va solo con un motivo da dire, e se rende abbastanza di piu'.
    if (!start && rows[0]?.started < FIRM) {
      const other = rows.filter((r) => !r.main && r.proof >= PROOF && r.score >= rows[0].score + EDGE).sort((a, b) => b.score - a.score)[0];
      if (other) rows.unshift(...rows.splice(rows.indexOf(other), 1));
    }
    hold(rows, keep, owned);
    // L'alternativa e' quello che i forti prendono di piu', se non e' gia' il primo.
    const [best, ...others] = rows;
    others.sort((a, b) => b.share - a.share);
    const usual = rows.reduce((a, b) => (b.base > a.base ? b : a), best);
    if (best && !start && usual.base > best.base * 1.25) best.few = `${item(usual.id)[0]}, che è il più comprato`;
    if (best?.lane) best.shift = shift(rows, best);
    return best ? [best, ...others] : [];
  }

  /*
   * L'obiettivo gia' detto resta quello, finche' non succede qualcosa: chi gioca ha
   * preso la strada di un altro oggetto, oppure l'obiettivo e' appena iniziato e contro
   * questi nemici un altro rende molto di piu' (almeno un punto), o il motivo di un
   * situazionale non c'e' piu'. Quando cambia, il nuovo primo porta in `turn` il perche'.
   */
  function hold(rows, keep, owned) {
    const [now, was] = [rows[0], rows.find((r) => r.id === keep)];
    if (!was || was === now) return;
    const mine = (r) => used(tree(r.id, owned.slice()));
    const spare = mine(was);
    const own = mine(now).filter((i) => { const at = spare.indexOf(i); if (at < 0) return true; spare.splice(at, 1); return false; });
    if (now.started >= FIRM && now.started >= was.started + 0.15 && own.length) now.turn = { from: was.id, own };
    else if (was.started < FIRM && (was.main ? now.score >= was.score + STAY : was.proof < PROOF / 2)) now.turn = { from: was.id, own: [] };
    else rows.unshift(...rows.splice(rows.indexOf(was), 1));
  }

  // Cosa cambia contro l'avversario di corsia, se non e' gia' il motivo del consiglio.
  function shift(rows, best) {
    const up = (r) => r.versus - r.usual;
    const foe = NAME.get(best.lane.id) || best.lane.id;
    const top = rows.reduce((a, b) => (up(b) > up(a) ? b : a));
    if (up(top) >= 0.05) return top === best ? "" : `contro ${foe} sale ${item(top.id)[0]}: ${Math.round(top.versus * 100)}% invece di ${Math.round(top.usual * 100)}%`;
    return rows.every((r) => Math.abs(up(r)) < 0.05) ? `contro ${foe} si compra come al solito` : "";
  }

  /*
   * Perche' proprio questo, dal motivo piu' importante. Un situazionale dice subito che
   * lo e', e perche'; uno di base dice quanto si compra.
   */
  function why(r, view) {
    const out = [];
    const tags = item(r.id)[3];
    const name = (v) => NAME.get(v.id) || v.id;
    const facts = r.facts.filter((f) => f.force > 0).map((f) => f.text);
    if (!r.main) out.push(facts.length ? `situazionale: ${facts.shift()}` : "situazionale: qui lo compra solo qualcuno");
    // Il matchup: contro chi si e' in corsia, poi gli altri nemici.
    const lane = r.lane && r.versus - r.usual >= 0.05 && r.lane.pull >= 0.1;
    if (lane) out.push(`contro ${name(r.lane)} lo prende ${the(r.versus)}, di solito ${the(r.usual)}`);
    out.push(...facts.slice(0, 2));
    const said = facts.join();
    // Quello che sentono i dati e i motivi non hanno detto.
    const strong = (k, use) => view.z[k] > 0 && ((r.pull[k] || 0) >= 0.2 || (r.gain[k] || 0) >= 0.3) && [...use].some((t) => tags.includes(t));
    if (strong(1, "x") && !/ di (armatura|vita|resistenza)/.test(said)) out.push(view.tanks >= 2 ? "hanno due tank" : "hanno un tank");
    if (strong(3, "ahm") && !/addosso|in un attimo/.test(said)) out.push("vi saltano addosso");
    const met = r.vs.filter((v) => !v.lane && v.pull >= 0.2 && !said.includes(name(v))).sort((a, b) => b.pull - a.pull).slice(0, 2);
    if (met.length && out.length < 3) out.push(`si compra di più contro ${met.map(name).join(" e ")}`);
    if (r.started >= FIRM) out.push("è già iniziato");
    else if (r.few) out.push(`qui rende più di ${r.few}`);
    if (r.main && !lane) out.push(`è un oggetto di base: lo compra ${the(r.usual)}`);
    const but = r.facts.find((f) => f.force < 0);
    if (but) out.push(`attenzione: ${but.text}`);
    return out.slice(0, 4);
  }

  const table = (id, role) => {
    const c = B.builds[id];
    if (!c) return null;
    if (c[role]?.["1"]) return c[role];
    // Ruolo insolito: si usa quello dove si gioca di piu'.
    return Object.values(c).filter((t) => t["1"]).sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0] || null;
  };

  /*
   * Il prossimo acquisto. items: id nell'inventario; minute: minuto di gioco; keep:
   * l'obiettivo detto un momento fa, che senza un motivo non cambia.
   * Restituisce { boots, next: [migliore, alternativa], side, done, turn } oppure null;
   * side: un situazionale che qui vale quanto il consigliato, ma non abbastanza di piu' da passare davanti; turn:
   * perche' non e' piu' quello di prima, da dire a chi gioca.
   */
  function next({ id, role, items = [], minute = 0, foes = [], keep = 0 }) {
    const t = table(id, role);
    if (!t) return null;
    const view = threat(foes, minute);
    const bag = items.map((i) => UPGRADED[i] || i);
    const done = bag.filter(finished).filter((i) => !bootsIds.has(i)).length;
    const shod = bag.some((i) => bootsIds.has(i));
    const key = String(Math.min(done, 3) + 1);
    const dress = (r) => ({ ...r, name: item(r.id)[0], total: cost(r.id), why: why(r, view) });
    const all = (k, later) => (t[k] ? rank(t[k][1], view, bag, { id, role, later, keep }).map(dress) : []);
    const boots = !shod && t.b ? all("b", false) : [];
    const own = done >= 5 + !shod ? [] : all(key, done > 0);
    const main = own.length || done >= 5 + !shod ? own : all("3", true);
    // Prima quello che di solito si finisce prima.
    const due = boots.length && (!main.length || t.b[0] <= (t[key]?.[0] ?? 99) || minute > t.b[0] + 2);
    // Un oggetto quasi a meta' si finisce, poi gli stivali; e gli stivali gia' detti restano.
    const early = !!due && !(main[0]?.id === keep && main[0].started >= FIRM) || !!boots.length && boots[0].id === keep;
    const list = early ? boots : main;
    const side = list.slice(2).filter((r) => !r.main && r.proof >= PROOF && r.score >= list[0].score).sort((a, b) => b.score - a.score)[0] || null;
    return { next: list.slice(0, 2), side, after: (early ? main : boots).slice(0, 2), boots: early, done, due: early ? t.b[0] : t[key]?.[0] ?? null, view, turn: turn(list[0], keep, bag, early) };
  }

  // Il perche' di un obiettivo nuovo, in una frase. Se il vecchio e' stato comprato non c'e' niente da spiegare.
  function turn(best, keep, bag, boots) {
    if (!best || !keep || best.id === keep || bag.includes(keep) || !item(keep)) return "";
    const old = item(keep)[0];
    if (best.turn?.own.length) return `Prima era ${old}: ora hai ${names(best.turn.own).join(" e ")}, che serve per ${best.name}`;
    if (boots) return `Prima era ${old}: a questo minuto di solito gli stivali ci sono già`;
    if (!best.main && best.why[0]) return `Prima era ${old}, ora ${option(best)}`;
    if (best.turn) return `Prima era ${old}, ora ${best.name}: ${best.why[0] || "contro gli oggetti che hanno adesso rende di più"}`;
    return bag.some((i) => CLASH.get(keep)?.has(i)) ? `Prima era ${old}: non va insieme a quello che hai` : `Prima era ${old}: a questo punto della partita di solito si compra ${best.name}`;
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
   * Con che cosa partire contro l'avversario di corsia, dal migliore. Solo oggetti con
   * cui parte almeno uno su sette; tra questi decide quanto rendono in quel matchup:
   * lane, quanti arrivano avanti al 15', e won, quanti vincono la partita. Sono stime:
   * con poche partite di quel matchup (games) contano di piu' il campione e l'avversario
   * presi da soli. A parita', quello piu' usato.
   */
  function openings({ id, role, foes = [] }) {
    if (role === "support") return [{ ...ATLAS, share: 1 }];
    // Chi in quel ruolo ha poche partite puo' avere solo la partenza; in giungla un cucciolo serve sempre.
    const usual = (B.builds[id]?.[role]?.s || (role === "jungle" ? PETS : table(id, role)?.s))?.[1] || [];
    const dress = (i, share, more) => ({ id: i, name: item(i)[0], cost: cost(i), share, ...more });
    const c = S.roles[role]?.[id];
    const foe = foes.find((f) => f.role === role);
    const n = foe ? S.champs.indexOf(foe.id) : -1;
    if (!c || n < 0) return rank(usual, threat(foes), [], { id, role, start: true }).map((r) => dress(r.id, r.share));
    const num = (text, step, zero = 80) => (text.charCodeAt(n) - zero) * step;
    const [lane, won, games] = [0.5 + num(c.lane, 0.005), 0.5 + num(c.won, 0.005), num(c.n, 1, 35) ** 2];
    return c.items.filter(([i]) => item(i)).map(([i, share, l, w]) => {
      const [dl, dw] = [num(l, 0.0015), num(w, 0.001)];
      return dress(i, share / 100, { foe: foe.id, games, lane: lane + dl, won: won + dw, score: dl / S.meta.scale[role] + S.meta.win * dw + S.meta.habit * Math.log(share / 100) });
    }).sort((a, b) => b.score - a.score);
  }
  // Cosa da' ogni oggetto di partenza, dai testi ufficiali.
  const GIFT = {
    1054: "dà più vita, e ne ridà dopo ogni danno di un campione", 1055: "dà attacco, vita e una piccola cura sui danni", 1056: "dà potere magico e mana; a chi non usa mana ridà vita",
    1086: "dà velocità d'attacco e una piccola cura sui danni", 1120: "dà vita, armatura e resistenza magica insieme", 1082: "costa poco e cresce con uccisioni e assist",
    1101: "da cresciuto brucia e rallenta i nemici", 1102: "da cresciuto fa correre di più nei cespugli", 1103: "da cresciuto dà uno scudo fuori dal combattimento",
  };
  // I motivi della partenza: i numeri del matchup, poi quanti la usano, poi cosa fa l'oggetto.
  function whyFirst(best, list, id) {
    if (best.id === ATLAS.id) return ["da support si parte sempre così"];
    const who = NAME.get(id) || id;
    if (!best.foe) return [`parte così ${the(best.share)} di chi gioca ${who}`];
    const foe = NAME.get(best.foe) || best.foe;
    const other = list.filter((x) => x !== best).sort((a, b) => b.share - a.share)[0];
    const out = [];
    if (other) {
      // Una differenza che sparisce arrotondando non e' una differenza.
      const same = (k) => the(best[k]) === the(other[k]);
      out.push(`contro ${foe} è avanti al 15' ${the(best.lane)}, ${same("lane") ? "con l'uno o con l'altro" : `con ${other.name} ${the(other.lane)}`}`);
      out.push(same("won") ? `la partita la vince ${the(best.won)} in tutti e due i casi` : `vince la partita ${the(best.won)}, con ${other.name} ${the(other.won)}`);
    }
    out.push(best.games >= 30 ? `stima su ${best.games} partite di questo matchup; parte così ${the(best.share)}` : `poche partite di questo matchup: vale come va di solito; parte così ${the(best.share)}`);
    const gift = best.id === 1054 && C.stats(best.foe)?.range >= 300 ? `${foe} colpisce da lontano, e lo Scudo ridà vita dopo ogni danno` : GIFT[best.id];
    if (gift) out.push(gift);
    return out;
  }
  /*
   * Con che cosa si parte, finche' si e' in base senza niente: l'oggetto di avvio e
   * le pozioni che ci stanno. Con tanto oro (strumento di allenamento) non serve.
   */
  function first({ id, role, items = [], gold = 0, minute = 0, foes = [] }) {
    if (minute * 60 >= FOUNTAIN || gold > 1000 || items.some((i) => !TRINKET.has(i) && !SIP.has(i))) return null;
    const list = openings({ id, role, foes }).filter((x) => x.cost <= gold);
    const [best, alt] = list;
    if (!best) return null;
    return { ...best, potions: Math.min(2, Math.floor((gold - best.cost) / POTION)), alt: alt?.share >= 0.2 ? alt : null, why: whyFirst(best, list, id) };
  }
  /*
   * Cosa comprare tornando in base adesso. Prima l'oggetto consigliato; quello che
   * avanza va sugli stivali, sull'oggetto dopo se il primo e' finito, e in fondo su
   * un lume di controllo. Un oggetto alla volta: niente pezzi sparsi.
   * soon: secondi al prossimo obiettivo. Se li' l'oggetto non si finisce ma un altro
   * dei consigliati si', lo dice in `quick`.
   */
  function trip({ id, role, items = [], gold = 0, minute = 0, cs = 0, foes = [], soon = Infinity, keep = 0 }) {
    const plan = next({ id, role, items, minute, foes, keep });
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
      goal, turn: plan.turn, alt: plan.next[1] || null, side: plan.side, then: plan.after[0] || null, whole: cart.whole, buy, spent: gold - rest, left: cart.left, rest,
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
    const boots = t.b && rank(t.b[1], view, [], { id, role })[0];
    const opens = openings({ id, role, foes });
    return {
      start: opens[0] && role !== "support" ? { ...opens[0], why: whyFirst(opens[0], opens, id) } : null,
      boots: boots ? { id: boots.id, name: item(boots.id)[0], share: boots.share, why: why(boots, view) } : null, steps,
    };
  }

  // Tutti i motivi di un consiglio, anche quello che dice che la corsia non cambia niente.
  // note: la frase appena detta sul cambio di obiettivo; quello che c'e' gia' li' non si ripete.
  const motives = (b, note = "") => (b?.shift && !b.why.some((t) => t.startsWith("contro ")) ? [...b.why, b.shift] : b?.why || []).filter((t) => !note.includes(t));

  // "X", oppure "X, situazionale: perche'": per dire in una riga anche le altre strade.
  const option = (r) => (!r ? "" : r.main || !r.why?.length ? r.name : `${r.name}, ${r.why[0]}`);

  // I nomi di quello che si compra, con i doppioni contati: ["Daga x2", "Stivali"].
  const names = (ids) => [...new Set(ids)].map((id) => { const n = ids.filter((x) => x === id).length; return item(id)[0] + (n > 1 ? ` x${n}` : ""); });

  // "una pozione", "2 pozioni": quello che si aggiunge all'oggetto di partenza.
  const sips = (n) => (n > 1 ? `${n} pozioni` : n ? "una pozione" : "");

  const api = { names, sips, motives, option, next, basket, trip, first, openings, path, threat, farm, income, recipe, item, cost, worth };
  if (node) module.exports = api;
  else root.EloShop = api;
})(this);
