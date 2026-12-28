/*
 * Perche' un oggetto serve, o non serve, contro questi nemici. Niente DOM.
 *
 * Mette insieme tre cose: quello che fa l'oggetto e quello che sanno fare i nemici,
 * dai dati ufficiali (js/knowledge.js, js/scout-notes.js), e come sta andando: livello
 * e oggetti di ognuno, dal tabellone. Da qui le statistiche vere di adesso: vita,
 * armatura, resistenza magica, attacco, critici.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const K = node ? require("./knowledge.js") : root.EloKnowledge;
  const N = node ? require("./scout-notes.js") : root.EloScoutNotes;
  const { CHAMPIONS } = node ? require("./champions.js") : root.EloChampions;
  const { traitsOf } = node ? require("./traits.js") : root.EloTraits;
  const { damageOf } = node ? require("./comp.js") : root.EloComp;

  const NAME = new Map(CHAMPIONS.map((c) => [c.id, c.name]));
  const of = (name) => "di " + name;
  const list = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} ${/^E/.test(l.at(-1)) ? "ed" : "e"} ${l.at(-1)}` : l[0] || "");
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");
  const pct = (v) => Math.round(v * 100) + "%";
  const KEY = ["passiva", "Q", "W", "E", "R"];

  /* ---------- un campione, adesso ---------- */

  // Le statistiche crescono poco ai primi livelli e di piu' dopo: e' la formula del gioco.
  const grow = (base, per, level) => base + per * (level - 1) * (0.7025 + 0.0175 * (level - 1));
  function stats(id, level = 1, items = []) {
    const c = K.champs[id];
    if (!c) return null;
    const [hp, hpl, ar, arl, mr, mrl, ad, adl, as, asl, range] = c.s;
    const sum = (k) => items.reduce((n, i) => n + (K.items[i]?.[k] || 0), 0);
    return {
      hp: grow(hp, hpl, level) + sum("hp"), ar: grow(ar, arl, level) + sum("ar"), mr: grow(mr, mrl, level) + sum("mr"), ad: grow(ad, adl, level) + sum("ad"), ap: sum("ap"),
      as: as * (1 + (grow(0, asl, level) + sum("as")) / 100), crit: Math.min(100, sum("crit")), steal: sum("ls") + sum("omni"), range, melee: range < 300,
    };
  }

  /*
   * Che tipo di campione e', dalle sue abilita': { attacks 0-3, heals, shields, aimed:
   * a bersaglio, dodge: da schivare, near: attorno a lui, blocks: controlli, true, life,
   * suppress }. Ogni abilita' e' { key, name }.
   */
  function kit(id) {
    const c = K.champs[id];
    if (!c) return null;
    const all = c.kit.map(([name, aim, does], i) => ({ key: KEY[i], name, aim: N.AIM[id]?.[KEY[i]] || aim, does }));
    const cast = all.slice(1).filter((a) => /[dc]/.test(a.does) || a.aim === "t" && a.key === "R");
    return {
      style: c.style, dmg: c.dmg, attacks: N.ATTACKS[id] || 0, heals: N.HEALS[id] || 0, shields: N.SHIELDS[id] || 0,
      aimed: cast.filter((a) => a.aim === "t"), dodge: cast.filter((a) => a.aim === "s"), near: cast.filter((a) => a.aim === "a"),
      blocks: all.slice(1).filter((a) => a.does.includes("c")), pure: all.filter((a) => a.does.includes("v")), life: all.filter((a) => a.does.includes("p")), passive: all[0].name,
    };
  }

  // Di cosa vive, cosa ha, e che cosa si puo' schivare.
  const HARM = { A: "danni fisici", P: "danni magici", M: "danni fisici e magici" };
  const way = (k) => (k.attacks >= 3 ? "attacchi base" : k.attacks === 2 ? "attacchi e abilità" : "abilità");
  function portrait(id) {
    const k = kit(id);
    if (!k) return "";
    const more = [k.heals >= 2 && "molte cure", k.shields >= 2 && "scudi", k.pure.length && "danni veri"].filter(Boolean);
    const keys = (l) => list(l.map((a) => a.key));
    const aim = [k.dodge.length && `si ${k.dodge.length > 1 ? "schivano" : "schiva"} ${keys(k.dodge)}`, k.aimed.length && `a bersaglio ${keys(k.aimed)}`].filter(Boolean).join(", ");
    return `${way(k)}, ${HARM[k.dmg] || "danni misti"}${more.length ? `; ha ${list(more)}` : ""}${aim ? `; ${aim}` : ""}`;
  }

  /* ---------- la squadra nemica, adesso ---------- */

  /*
   * foes: [{ id, role, items, level, dmg, worth }]; worth: l'oro in oggetti. Chi e'
   * avanti pesa di piu': fino al doppio di uno nella media.
   */
  function scan(foes) {
    const known = foes.filter((f) => K.champs[f.id]);
    const mean = known.reduce((n, f) => n + (f.worth || 0), 0) / (known.length || 1);
    const team = known.map((f) => {
      const [phys, share] = damageOf(f.id, f.role, f.dmg);
      const fed = mean > 1500 ? Math.min(2, Math.max(0.5, f.worth / mean)) : 1;
      return { ...f, name: NAME.get(f.id), phys, fed, now: stats(f.id, f.level || 1, f.items || []), kit: kit(f.id), tags: traitsOf(f.id, f.role).tags, hit: share * fed };
    });
    const all = team.reduce((n, f) => n + f.hit, 0) || 1;
    for (const f of team) f.hit /= all;
    // Con pochi nemici noti non si puo' parlare di "loro": i conti valgono meno.
    return { team, trust: Math.min(1, team.length / 5), later: known.some((f) => (f.level || 1) >= 6) };
  }

  const by = (team, value, min) => team.map((f) => [f, value(f)]).filter(([, v]) => v >= min).sort((a, b) => b[1] - a[1]).map(([f]) => f);
  const names = (l, n = 2) => list(l.slice(0, n).map((f) => f.name));
  const many = (l) => l.length > 1;

  // I tipi di motivo: quanto vale ognuno lo misura tools/stats/choice.py sulle partite.
  const KINDS = ["wounds", "shields", "armor", "resist", "soft", "giant", "phys", "magic", "attacks", "crit", "stasis", "cleanse", "veil", "tenacity", "wall", "burst", "pure"];

  /*
   * I motivi per cui un oggetto serve contro di loro: [{ kind, force, text }], dal piu'
   * forte. force: quanto pesa quella caratteristica in questa partita, da 0,25 a 2; negativo
   * se contro di loro rende meno. Quanti punti vale lo dice js/choice.js.
   */
  function reasons(id, view) {
    const it = K.items[id];
    if (!it || !view.team.length) return [];
    const { team, trust } = view;
    const out = [];
    const add = (kind, force, text) => { if (Math.abs(force) >= 0.25) out.push({ kind, force: Math.min(2, force), text }); };
    const does = (k) => !!it.f?.includes(k);

    if (does("wounds")) {
      const cure = (f) => f.kit.heals / 3 + (f.now.steal >= 10 ? 0.35 : 0);
      const who = by(team, cure, 0.6);
      const sum = team.reduce((n, f) => n + cure(f) * Math.min(1.4, f.fed), 0);
      if (who.length) add("wounds", (sum - 0.55) * 0.9, `${names(who)} si cura${many(who) ? "no" : ""} molto, e la Ferita grave riduce le cure del 40%`);
    }
    if (does("fang")) {
      const who = by(team, (f) => f.kit.shields, 2);
      if (who.length) add("shields", (team.reduce((n, f) => n + f.kit.shields / 3, 0) - 0.6) * 0.9, `riduce gli scudi ${list(who.slice(0, 2).map((f) => of(f.name)))}`);
    }
    // Quanto si passa dalle difese che hanno addosso adesso, non da quelle sulla carta:
    // i due piu' corazzati, rispetto a una squadra normale.
    for (const [stat, pen, flat, usual, word] of [["ar", it.arpen || (does("carve") ? 30 : 0), it.let, 100, "armatura"], ["mr", it.mpen || (does("melt") ? 20 : 0), it.mflat, 75, "resistenza magica"]]) {
      const more = (v) => (100 + v) / (100 + v * (1 - pen / 100));
      const front = by(team, (f) => f.now[stat], 0).slice(0, 2);
      const who = front.filter((f) => f.now[stat] >= usual * 1.25);
      if (pen && who.length) add(stat === "ar" ? "armor" : "resist", (more(front.reduce((n, f) => n + f.now[stat], 0) / front.length) - more(usual)) * 9 * trust, list(who.map((f) => `${f.name} ha ${num(f.now[stat])} di ${word}`)));
      const soft = by(team, (f) => -f.now[stat], -(stat === "ar" ? 70 : 50)).filter((f) => f.role !== "support");
      if (flat >= 10 && view.later && soft.length >= 3) add("soft", 0.3 * trust, `${names(soft)} hanno poca ${word}`);
    }
    if (does("giant")) {
      const who = by(team, (f) => f.now.hp, 3000);
      if (who.length) add("giant", 0.3 * who.length, list(who.slice(0, 2).map((f) => `${f.name} ha ${num(f.now.hp)} di vita`)));
    }

    // Da che parte arrivano i danni, pesati per chi e' avanti.
    const phys = team.reduce((n, f) => n + f.hit * f.phys, 0);
    if (it.ar >= 25 && phys >= 0.6) add("phys", (phys - 0.52) * 3 * trust, `${pct(phys)} dei loro danni è fisico`);
    if (it.mr >= 20 && phys <= 0.45) add("magic", (0.52 - phys) * 3.4 * trust, `${pct(1 - phys)} dei loro danni è magico`);
    const swing = team.reduce((n, f) => n + f.hit * f.phys * (f.kit.attacks / 3), 0);
    if (does("noattack") || does("thorns")) {
      const who = by(team, (f) => (f.kit.attacks >= 2 ? f.hit : 0), 0.12);
      if (who.length) add("attacks", (swing - 0.24) * 4.5 * trust, `${names(who, 3)} fa${many(who) ? "nno" : ""} danni con gli attacchi base`);
    }
    if (does("nocrit")) {
      const who = by(team, (f) => f.now.crit, 25);
      const crit = who.reduce((n, f) => n + f.hit * (f.now.crit / 100), 0);
      if (who.length) add("crit", crit * 4, `${names(who)} colpisc${many(who) ? "ono" : "e"} con i critici`);
    }

    // Una sola abilita' che decide lo scontro.
    const spell = (f, i) => `la ${KEY[i]} ${of(f.name)}`;
    if (does("stasis")) {
      const who = by(team, (f) => (N.STASIS[f.id] ? f.fed : 0), 0.1);
      const dive = by(team, (f) => (/[DS]/.test(f.tags) && f.phys >= 0.6 ? f.hit : 0), 0.18);
      if (who.length && view.later) add("stasis", 0.55 * who[0].fed + 0.2 * (who.length - 1), `con la stasi non subisci ${list(who.slice(0, 2).map((f) => spell(f, N.STASIS[f.id])))}`);
      else if (dive.length) add("stasis", 0.35 * Math.min(1.5, dive[0].fed), `${names(dive)} ti salta${many(dive) ? "no" : ""} addosso`);
    }
    if (does("cleanse")) {
      const who = by(team, (f) => (N.CLEANSE[f.id] ? (K.champs[f.id].kit[N.CLEANSE[f.id]][2].includes("x") ? 2 : 1) : 0), 1);
      const force = who.reduce((n, f) => n + (K.champs[f.id].kit[N.CLEANSE[f.id]][2].includes("x") ? 0.9 : 0.35), 0);
      if (who.length && view.later) add("cleanse", force, `ti libera dalla ${list(who.slice(0, 2).map((f) => spell(f, N.CLEANSE[f.id]).slice(3)))}`);
    }
    if (does("veil")) {
      const hook = team.filter((f) => f.tags.includes("H")).map((f) => [f, K.champs[f.id].kit.findIndex(([, aim, d], i) => i > 0 && d.includes("c") && aim !== "a")]).filter(([, i]) => i > 0);
      if (hook.length) add("veil", 0.3 * hook.length + 0.15, `blocca ${list(hook.slice(0, 2).map(([f, i]) => spell(f, i)))}`);
    }
    if (it.ten) {
      const stops = team.reduce((n, f) => n + f.kit.blocks.length, 0);
      if (stops >= 7) add("tenacity", (stops - 5) * 0.14, `hanno ${stops} abilità che bloccano`);
    }
    if (does("magicwall") && phys <= 0.6) {
      const who = by(team, (f) => (f.phys <= 0.35 ? f.hit * f.fed : 0), 0.25);
      if (who.length) add("wall", 0.4 * who[0].fed, `${who[0].name} fa tanti danni magici`);
    }
    if (does("life") || does("bleed") || does("rebirth")) {
      const who = by(team, (f) => (f.tags.includes("S") ? f.hit * f.fed : 0), 0.24);
      if (who.length) add("burst", 0.35 * who[0].fed, `${names(who)} ti elimina${many(who) ? "no" : ""} in un attimo`);
    }
    // Tanta vita e poche difese: chi fa danni in base alla vita, o danni veri, ringrazia.
    if (it.hp >= 600 && !it.ar && !it.mr) {
      const who = by(team, (f) => (f.kit.life.length + f.kit.pure.length >= 2 && f.role !== "support" ? f.hit : 0), 0.15);
      if (who.length) add("pure", -0.35 * who.length, `${names(who)} fa${many(who) ? "nno" : ""} danni in base alla vita o danni veri`);
    }
    return out.sort((a, b) => b.force - a.force);
  }

  /*
   * Chi avete davanti, adesso: prima l'avversario di corsia con le sue statistiche, poi
   * chi fa piu' danni e chi regge di piu' ai tuoi. role e phys sono di chi gioca: il
   * ruolo, e quanta parte dei suoi danni e' fisica. Restituisce [{ name, text }].
   */
  function sheet(view, { role, phys = 0.5 } = {}) {
    const out = [];
    const f = view.team.find((x) => x.role === role);
    if (f) {
      const { now, kit: k } = f;
      out.push({ name: f.name, text: portrait(f.id) });
      if (N.TRICKS[f.id]) out.push({ name: "La sua passiva", text: N.TRICKS[f.id] });
      const magic = k.dmg === "P" ? `${num(now.ap)} di potere magico` : `${num(now.ad)} di attacco`;
      out.push({ name: "Adesso", text: `${num(now.hp)} di vita, ${num(now.ar)} di armatura, ${num(now.mr)} di resistenza magica; ${magic}${k.attacks >= 2 ? `, ${now.as.toFixed(2).replace(".", ",")} attacchi al secondo` : ""}${now.crit ? `, ${now.crit}% di critico` : ""}` });
    }
    const hot = by(view.team, (x) => x.hit, 0).slice(0, 2);
    if (view.team.length > 1) out.push({ name: "Fa più danni", text: list(hot.map((x) => `${x.name} (${way(x.kit)}, ${x.phys >= 0.7 ? "fisici" : x.phys <= 0.3 ? "magici" : "misti"})`)) });
    const stat = phys >= 0.5 ? "ar" : "mr";
    const hard = by(view.team, (x) => x.now[stat], 0).slice(0, 2);
    if (view.team.length > 1) out.push({ name: `Più ${stat === "ar" ? "armatura" : "resistenza magica"}`, text: hard.map((x) => `${x.name} ${num(x.now[stat])}`).join(", ") });
    return out;
  }

  const api = { KINDS, stats, kit, portrait, scan, reasons, sheet };
  if (node) module.exports = api;
  else root.EloCounter = api;
})(this);
