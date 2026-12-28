/*
 * Lettura di una partita in corso, dai dati che il gioco stesso espone sul PC
 * di chi gioca (Live Client Data API). Niente DOM.
 *
 * Due regole, prese dalle linee guida di Riot per le app esterne:
 *   - si usa solo cio' che i giocatori vedono gia' (tabellone, annunci, timer
 *     degli obiettivi): niente ultimate o incantesimi nemici;
 *   - si segnalano i momenti importanti con piu' strade possibili, senza dire
 *     cosa fare tasto per tasto.
 */
(function (root) {
  const node = typeof module !== "undefined";
  const C = node ? require("./comp.js") : root.EloComp;
  const SHOP = node ? require("./shop.js") : root.EloShop;
  const B = node ? require("./builds.js") : root.EloBuilds;
  const R = node ? require("./recall.js") : root.EloRecall;

  const POSITION = { TOP: "top", JUNGLE: "jungle", MIDDLE: "mid", BOTTOM: "adc", UTILITY: "support" };
  const flat = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const bare = (s) => String(s || "").split("#")[0].trim().toLowerCase();

  // Oggetti completi di difesa e oggetti con Ferita grave, da Data Dragon.
  const ARMOR = new Set([2502, 2524, 3026, 3050, 3068, 3075, 3109, 3110, 3143, 3157, 3190, 3742, 6333, 6662, 6665]);
  const RESIST = new Set([2504, 2524, 3065, 3091, 3102, 3139, 3156, 4401, 6664, 6665, 8020]);
  const WOUNDS = new Set([3033, 3075, 3076, 3123, 3165, 3916, 6609]);

  function championId(p, champs) {
    const raw = flat(String(p.rawChampionName || "").replace(/^.*displayname_/i, ""));
    const name = flat(p.championName);
    let byName = null;
    for (const c of champs.values()) {
      if (raw && flat(c.id) === raw) return c.id;
      if (name && (flat(c.name) === name || flat(c.id) === name)) byName = c.id;
    }
    return byName;
  }

  /* ---------- dai dati grezzi a una partita ---------- */

  function read(raw, champs) {
    const list = raw?.allPlayers;
    if (!Array.isArray(list) || !list.length) return null;
    const labels = (p) => [p.riotId, p.riotIdGameName, p.summonerName].filter(Boolean).map(bare);
    const mine = labels(raw.activePlayer || {});
    const meRaw = list.find((p) => labels(p).some((n) => mine.includes(n)));
    const ourTeam = meRaw?.team || "ORDER";

    const build = (team) => {
      const rows = list.filter((p) => p.team === team).map((p, row) => ({
        // row: la riga sul tabellone, che nelle personalizzate non segue i ruoli.
        raw: p, row, id: championId(p, champs), role: POSITION[String(p.position).toUpperCase()] || "",
        k: p.scores?.kills || 0, d: p.scores?.deaths || 0, a: p.scores?.assists || 0, cs: p.scores?.creepScore || 0,
        level: p.level || 1, dead: !!p.isDead, back: p.isDead ? Math.max(0, p.respawnTimer || 0) : 0,
        items: (p.items || []).map((i) => i.itemID),
      }));
      // Fuori dalla coda con i ruoli la posizione non c'e': la si ricava.
      if (new Set(rows.map((r) => r.role).filter(Boolean)).size < rows.length && rows.length <= 5) {
        const guess = C.guessRoles(rows.map((r) => r.id), champs);
        for (const r of rows) r.role = guess.find((g) => g.id === r.id)?.role || r.role || "mid";
      }
      for (const r of rows) r.name = r.id === "Nunu" ? "Nunu" : champs.get(r.id)?.name || r.raw.championName;
      rows.sort((a, b) => C.ROLES.indexOf(a.role) - C.ROLES.indexOf(b.role));
      return rows;
    };
    const us = { players: build(ourTeam) };
    const them = { players: build(ourTeam === "ORDER" ? "CHAOS" : "ORDER") };
    const time = raw.gameData?.gameTime || 0;

    const owner = new Map();
    for (const p of list) for (const n of labels(p)) owner.set(n, p.team === ourTeam ? us : them);
    // "Turret_T1_L_03_A" nei vecchi client, "Turret_TOrder_L1_P2_..." nei nuovi.
    const sideOf = (name) => {
      const m = /_T(100|200|1|2|order|chaos)_/i.exec(name || "");
      return m ? ((/^(1|100|order)$/i.test(m[1]) ? "ORDER" : "CHAOS") === ourTeam ? us : them) : null;
    };
    const other = (s) => (s === us ? them : us);
    for (const s of [us, them]) {
      // outer: le corsie dove ha gia' perso la torre esterna.
      Object.assign(s, { towers: 0, dragons: 0, baron: -1, elder: -1, herald: -1, open: new Map(), outer: new Set() });
      s.kills = s.players.reduce((n, p) => n + p.k, 0);
      s.cs = s.players.reduce((n, p) => n + p.cs, 0);
      s.level = s.players.length ? s.players.reduce((n, p) => n + p.level, 0) / s.players.length : 0;
      s.dead = s.players.filter((p) => p.dead);
    }
    const seat = new Map();
    for (const s of [us, them]) for (const p of s.players) for (const n of labels(p.raw)) seat.set(n, p);
    const hunter = them.players.find((p) => p.role === "jungle") || null;
    let spot = null;
    let lastDragon = -1;
    let lastBaron = -1;
    let result = "";
    // Gli obiettivi presi, in ordine: { t, side, what }.
    const log = [];
    const mark = (side, what, e) => { if (side) log.push({ t: Math.round(e.EventTime), side: side === us ? "us" : "them", what }); };
    // Le uccisioni, { t, side, by, on }, e le giocate di chi guarda, { t, kind }.
    const frags = [];
    const feats = [];
    const self = meRaw ? seat.get(labels(meRaw)[0]) : null;
    for (const e of raw.events?.Events || []) {
      const by = owner.get(bare(e.KillerName)) || (e.Assisters || []).map((n) => owner.get(bare(n))).find(Boolean) || null;
      const there = where(e, seat, hunter);
      if (there && e.EventTime >= (spot?.t ?? 0)) spot = { ...there, t: e.EventTime };
      const killer = seat.get(bare(e.KillerName)) || null;
      if (killer && killer === self) {
        if (/^(Dragon|Baron|Herald)Kill$/.test(e.EventName) && /^true$/i.test(e.Stolen)) feats.push({ t: e.EventTime, kind: "furto" });
        if (e.EventName === "Multikill" && e.KillStreak >= 4) feats.push({ t: e.EventTime, kind: e.KillStreak >= 5 ? "penta" : "quadra", n: e.KillStreak });
        if (e.EventName === "ChampionKill" && !(e.Assisters || []).length) feats.push({ t: e.EventTime, kind: "solo" });
      }
      if (e.EventName === "ChampionKill" && owner.get(bare(e.VictimName))) {
        const dead = seat.get(bare(e.VictimName));
        frags.push({ t: e.EventTime, side: us.players.includes(dead) ? "them" : "us", by: killer?.id || "", on: dead.id, mine: !!killer && killer === self });
      }
      if (e.EventName === "TurretKilled") {
        const lost = sideOf(e.TurretKilled);
        const won = lost ? other(lost) : by;
        if (won) won.towers++;
        // La prima torre che cade in una corsia e' per forza quella esterna.
        const lane = lost && laneOf(e, seat);
        if (lane) lost.outer.add(lane);
        mark(won, "torre", e);
      } else if (e.EventName === "InhibKilled") {
        const lost = sideOf(e.InhibKilled) || (by && other(by));
        if (lost) lost.open.set(e.InhibKilled, e.EventTime);
        mark(lost && other(lost), "inibitore", e);
      } else if (e.EventName === "InhibRespawned") {
        for (const s of [us, them]) s.open.delete(e.InhibRespawned);
      } else if (e.EventName === "DragonKill") {
        lastDragon = e.EventTime;
        if (by && /elder/i.test(e.DragonType)) by.elder = e.EventTime;
        else if (by) by.dragons++;
        mark(by, "drago", e);
      } else if (e.EventName === "BaronKill") {
        lastBaron = e.EventTime;
        if (by) by.baron = e.EventTime;
        mark(by, "Barone", e);
      } else if (e.EventName === "HeraldKill") {
        if (by) by.herald = e.EventTime;
        mark(by, "Araldo", e);
      } else if (e.EventName === "GameEnd") {
        result = e.Result === "Win" ? "W" : "L";
      }
    }
    for (const s of [us, them]) s.inhibs = [...s.open.values()].filter((t) => time - t < 300).length;

    // I tempi valgono solo per la mappa e la modalita' normali.
    const rift = (raw.gameData?.mapNumber ?? 11) === 11 && raw.gameData?.gameMode !== "ARAM";
    const classic = rift && raw.gameData?.gameMode === "CLASSIC";
    const soul = us.dragons >= 4 || them.dragons >= 4;
    const next = classic ? {
      dragon: lastDragon < 0 ? 300 : lastDragon + (soul ? 360 : 300),
      baron: lastBaron < 0 ? 1200 : lastBaron + 360,
    } : null;
    const me = meRaw ? { ...us.players.find((p) => p.raw === meRaw), gold: Math.floor(raw.activePlayer?.currentGold || 0), hp: raw.activePlayer?.hp ?? null } : null;
    return { time, us, them, me, rift, classic, soul, next, result, hunter, spot, log, frags, feats, blue: ourTeam === "ORDER" };
  }

  /* ---------- dove si e' visto il loro jungler ---------- */

  /*
   * Solo dagli annunci che leggono tutti: chi ha partecipato a un'uccisione o a
   * un mostro. 0 parte alta, 1 centro, 2 parte bassa. Fino al 14' chi sta in
   * corsia dice dove e' successo (giusto nel 93% dei casi in top, 96% con l'ADC,
   * 80% col support, meta' delle volte in mid); dopo no, si gira troppo.
   */
  // In che corsia era una torre. La lettera o il numero dopo L lo dice; top e bot nei
  // client nuovi non sono documentati, e allora conta prima chi l'ha buttata giu'.
  function laneOf(e, seat) {
    const m = /_T[a-z0-9]+_(?:L([012])|([LCR]))_/i.exec(e.TurretKilled || "");
    if (!m) return "";
    const key = (m[1] ?? m[2]).toUpperCase();
    if (key === "1" || key === "C") return "mid";
    if (key === "L" || key === "R") return key === "L" ? "top" : "bot";
    const roles = [e.KillerName, ...(e.Assisters || [])].map((n) => seat.get(bare(n))?.role);
    if (e.EventTime < 840) {
      const bot = roles.includes("adc") || roles.includes("support");
      if (bot !== roles.includes("top")) return bot ? "bot" : "top";
    }
    return key === "2" ? "top" : "bot";
  }

  const PIT = { DragonKill: [2, "al drago"], HordeKill: [0, "alle larve"], HeraldKill: [0, "all'Araldo"], BaronKill: [0, "al Barone"] };
  function where(e, seat, hunter) {
    if (!hunter) return null;
    const people = [e.KillerName, ...(e.Assisters || []), e.EventName === "ChampionKill" ? e.VictimName : ""].map((n) => seat.get(bare(n))).filter(Boolean);
    if (!people.includes(hunter)) return null;
    if (PIT[e.EventName]) return { zone: PIT[e.EventName][0], how: PIT[e.EventName][1] };
    if (e.EventName !== "ChampionKill" || e.EventTime > 840 || seat.get(bare(e.VictimName)) === hunter) return null;
    const roles = new Set(people.map((p) => p.role));
    const zone = roles.has("adc") ? 2 : roles.has("top") ? 0 : roles.has("support") ? 2 : roles.has("mid") ? 1 : -1;
    return zone < 0 ? null : { zone, how: "in un'uccisione" };
  }

  const PLACE = ["top", "mid", "bot"];
  /*
   * manual: { zone, t } se qualcuno ha premuto "visto", oppure dalla minimappa
   * condivisa (js/sight.js), con eye e il posto in `say`. Vale l'avvistamento piu'
   * recente. `odds` e' dove si trova di solito un jungler dopo quel tempo:
   * [alto, centro, basso, base], misurato sulle partite vere.
   */
  function hunt(g, manual = null) {
    const p = g.hunter;
    if (!p) return null;
    const spot = manual && manual.t <= g.time + 5 && (!g.spot || manual.t >= g.spot.t) ? { how: "da voi", ...manual } : g.spot;
    const ago = spot ? Math.max(0, g.time - spot.t) : Infinity;
    const after = B.jungle.after.findIndex((s) => ago <= s);
    const odds = spot && !spot.eye && after >= 0 ? B.jungle[g.time < 840 ? "early" : "late"][after][spot.zone] : null;
    return { p, spot, ago, odds, place: spot ? PLACE[spot.zone] || "base" : "" };
  }

  /*
   * A parole, da quanto spesso si vince in una situazione cosi' (js/odds.js).
   */
  function lead(p) {
    if (p > 0.78) return { step: 2, text: "Siete molto avanti" };
    if (p > 0.58) return { step: 1, text: "Siete avanti" };
    if (p >= 0.42) return { step: 0, text: "Partita in equilibrio" };
    if (p >= 0.22) return { step: -1, text: "Siete indietro" };
    return { step: -2, text: "Siete molto indietro" };
  }

  /* ---------- consigli ---------- */

  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const kda = (p) => `${p.k}/${p.d}/${p.a}`;
  const COUNT = ["zero", "uno", "due", "tre", "quattro", "cinque"];

  /*
   * g: partita letta da read(); us, them: analisi delle due squadre;
   * p: probabilita' di vincere adesso.
   * stake: quanto conta ogni obiettivo (js/board.js), solo per ordinare i consigli:
   * comprende anche lo scontro appena vinto, quindi non si dice; jungle: da hunt();
   * trip: cosa comprerebbe chi guarda tornando adesso, da js/shop.js; surf: le ondate
   * viste sulla minimappa, da js/sight.js.
   * Ogni consiglio ha un `id` stabile, cosi' non lampeggia a ogni lettura,
   * piu' opzioni tra cui scegliere, e un `brief`: tutto in una frase sola, per il
   * riquadro sopra il gioco (al massimo 66 caratteri, due righe).
   */
  function advise(g, us, them, p, { stake = {}, jungle = null, trip = null, surf = null } = {}) {
    const min = g.time / 60;
    const state = lead(p);
    const tips = [];
    const add = (weight, id, title, options, brief) => tips.push({ weight, id, title, options: options.filter(Boolean), brief });
    const ago = (t) => (t < 0 ? Infinity : g.time - t);
    const alive = g.us.players.length - g.us.dead.length;
    const w = us?.who;
    const dragonKey = (s) => (g.soul ? "elder" : s.dragons >= 3 ? "soul" : `dragon${s.dragons + 1}`);

    // Superiorita' numerica: e' il momento che vale di piu'.
    const gone = g.them.dead.filter((p) => p.back >= 8);
    // Conta chi torna per primo: da li' in poi non sono piu' tutti a terra.
    const window = gone.length ? Math.round(Math.min(...gone.map((p) => p.back))) : 0;
    const enough = window >= 20;
    if (gone.length >= 2 && alive > g.them.players.length - gone.length) {
      const take = [enough && (g.them.inhibs || (min > 28 && gone.length >= 4)) && "Nexus", g.next && g.time >= g.next.baron && enough && alive >= 4 && "Barone",
        g.next && g.time >= g.next.dragon && "drago", "torre"].filter(Boolean).slice(0, 2).join(" o ");
      add(100 + gone.length, `down-${gone.length}`, `${gone.length === 5 ? "Sono tutti" : `Sono in ${COUNT[gone.length]}`} a terra, per circa ${window} secondi`, [
        enough && (g.them.inhibs || (min > 28 && gone.length >= 4)) ? "Nexus, se le vostre ondate sono già avanti." : "",
        g.next && g.time >= g.next.baron && enough && alive >= 4 ? "Barone, se avete vita e Punizione pronta." : "",
        g.next && g.time >= g.next.dragon ? `${g.soul ? "Drago Maggiore" : "Drago"}: è vivo adesso.` : "",
        `${min >= 25 ? "Torre e inibitore" : "Torre"} nella corsia dove l'ondata è già dalla vostra parte.`,
        "Se siete a poca vita: spingete e tornate in base tutti insieme.",
      ].slice(0, 4), `${gone.length} a terra per ${window} s: ${take}`);
    }
    if (g.us.dead.length >= 2 && g.us.dead.length > g.them.dead.length) {
      add(92, `short-${g.us.dead.length}`, `Siete in ${COUNT[alive] || alive}: prendete tempo`, [
        "Pulite l'ondata sotto torre e basta.",
        "Se loro vanno su un obiettivo, prendete qualcosa dalla parte opposta della mappa.",
      ], `Siete in ${COUNT[alive] || alive}: solo ondate, sotto torre`);
    }

    // Obiettivi
    if (g.next) {
      const wait = g.next.dragon - g.time;
      const near = wait <= 90;
      const label = g.soul ? "Drago Maggiore" : "Drago";
      const when = wait > 0 ? `tra ${Math.max(5, Math.round(wait / 5) * 5)} secondi` : "già vivo";
      const short = `${label} ${when.replace("secondi", "s")}`;
      if (near && !g.soul && g.us.dragons === 3) {
        add(88, "soul-us", `${label} ${when}: è la vostra Anima`, [
          "Arrivate prima di loro, con visione e ultimate pronte.",
          "Usatelo come esca: chi deve fermarvi è costretto a entrare.",
        ], `${short}, è la vostra Anima: arrivate prima`);
      } else if (near && !g.soul && g.them.dragons === 3) {
        add(90, "soul-them", `${label} ${when}: a loro manca solo questo per l'Anima`, [
          "Contestatelo con tutte le ultimate: è lo scontro da non saltare.",
          "Se non siete pronti, spingete due corsie adesso e costringeteli a dividersi.",
        ], `${short}, è la loro Anima: contestatelo`);
      } else if (near && wait > -60) {
        add(g.soul ? 86 : 53 + (stake[dragonKey(g.us)] || 9), g.soul ? "elder" : "dragon", `${label} ${when}`, [
          state.step >= 0 ? "Spingete mid e bot, poi occupate la fossa per primi." : "Mettete visione e guardate quanti si presentano prima di decidere.",
          state.step < 0 || min < 14 ? "Se non è il momento, scambiatelo con una torre in top." : "",
          us?.style ? firstSentence(us.style.steps[0]) : "",
        ], `${short}: ${state.step >= 0 ? "spingete mid e bot, poi fossa" : "prima visione, poi si decide"}`);
      }
      const nash = g.next.baron - g.time;
      if (nash > 0 && nash <= 90) add(66, "baron-soon", `Barone tra ${Math.max(5, Math.round(nash / 5) * 5)} secondi`, [
        "Una ward di controllo nella fossa e le corsie spinte prima che nasca.",
        "Se siete voi in vantaggio, basta minacciarlo: dovranno venire a guardare.",
      ], `Barone tra ${Math.max(5, Math.round(nash / 5) * 5)} s: ward nella fossa e corsie spinte`);
    }
    if (ago(g.us.baron) < 180) add(84, "nash-us", `Avete il Barone ancora per ${mmss(180 - ago(g.us.baron))}`, [
      "Due corsie spinte insieme: non possono difenderle tutte e due.",
      "Restate vicini alle ondate potenziate, le torri cadono da sole.",
      "Non serve inseguire nessuno finché dura.",
    ], `Barone vostro per ${mmss(180 - ago(g.us.baron))}: spingete due corsie`);
    if (ago(g.them.baron) < 180) add(84, "nash-them", `Hanno il Barone ancora per ${mmss(180 - ago(g.them.baron))}`, [
      "Difendete dentro le torri e pulite le ondate da lontano.",
      "Una persona per ogni corsia laterale, le altre in mezzo.",
    ], `Barone loro per ${mmss(180 - ago(g.them.baron))}: difendete sotto torre`);
    if (g.them.inhibs) add(70, "inhib-them", "Il loro inibitore è a terra", [
      "Quella corsia spinge da sola: giocate dalla parte opposta.",
      g.next && g.time > g.next.baron ? "Barone: qualcuno di loro deve restare in base." : "Visione nel loro bosco, poi il secondo inibitore.",
    ], "Loro inibitore a terra: giocate dalla parte opposta");
    if (g.us.inhibs) add(68, "inhib-us", "Il vostro inibitore è a terra", [
      `Uno solo pulisce i superminion${w?.clearers.length ? `: meglio ${w.clearers[0].name}` : ""}.`,
      "Gli altri restano a portata: non fatevi trovare divisi.",
    ], "Vostro inibitore a terra: uno pulisce, gli altri vicini");

    // Chi sta decidendo la partita
    const hot = (p) => p.k - p.d >= 4 && p.k >= 5;
    const threat = g.them.players.filter(hot).sort((a, b) => (b.k - b.d) - (a.k - a.d))[0];
    const type = (id) => them?.team.find((c) => c.id === id)?.type;
    if (threat) {
      const guard = w && [...w.catchers, ...w.peelers, ...w.engagers][0];
      const kind = { A: "contro i danni fisici", P: "contro i danni magici" }[type(threat.id)];
      add(74, `threat-${threat.id}`, `${threat.name} è ${kda(threat)}`, [
        guard ? `Il controllo di ${guard.name} va tenuto per ${threat.name}.` : `I controlli vanno tutti su ${threat.name}.`,
        kind ? `Un oggetto ${kind} subito, per chi si trova davanti.` : "Un oggetto difensivo subito, per chi si trova davanti.",
        "Giocate dove non c'è: non può stare dappertutto.",
      ], `${threat.name} è ${kda(threat)}: controlli pronti, niente duelli`);
    }
    const star = g.us.players.filter(hot).sort((a, b) => (b.k - b.d) - (a.k - a.d))[0];
    if (star) add(58, `star-${star.id}`, `${star.name} è ${kda(star)}: giocateci attorno`, [
      `Visione e ondate vicino a ${star.name}, e ci si muove in coppia.`,
      "Alzate il ritmo adesso, prima che completino gli oggetti di difesa.",
    ], `${star.name} è ${kda(star)}: giocateci attorno`);

    // Corsia in difficolta'
    const gaps = g.us.players.map((p) => ({ p, foe: g.them.players.find((q) => q.role === p.role) })).filter((x) => x.foe)
      .map((x) => ({ ...x, gap: x.p.level - x.foe.level })).sort((a, b) => a.gap - b.gap);
    if (gaps[0]?.gap <= -2 && min < 28) add(48, `gap-${gaps[0].p.id}`, `${gaps[0].p.name} è sotto di ${COUNT[-gaps[0].gap] || -gaps[0].gap} livelli`, [
      "Minion sotto torre e niente duelli, finché non recupera.",
      `A ${gaps[0].p.name} l'ondata laterale più sicura, mentre gli altri stanno insieme.`,
    ], `${gaps[0].p.name} è sotto di ${COUNT[-gaps[0].gap] || -gaps[0].gap} livelli: niente duelli`);

    // Il loro jungler
    if (jungle && !g.result) {
      const { p: j, spot, ago: since, odds, place } = jungle;
      const far = spot && (spot.zone === 0 ? "bot" : spot.zone === 2 ? "top" : "");
      const pct = (v) => Math.round(v * 100) + "%";
      // "nel 36%", ma "nell'86%" e "nell'1%".
      const inPct = (v) => (/^(1|8|11|8\d)%$/.test(pct(v)) ? "nell'" : "nel ") + pct(v);
      const pit = g.next && g.next.dragon - g.time < 40;
      if (j.dead && j.back >= 12) add(pit ? 78 : 60, `jg-dead-${Math.round(g.time + j.back)}`, `${j.name}, il loro jungler, è a terra per ${Math.round(j.back)} secondi`, [
        pit ? "Drago senza la loro Punizione." : "Entrate nel suo bosco: campi e visione dalla parte della corsia che spinge.",
        "Chi è in corsia può spingere senza guardarsi le spalle.",
      ], `${j.name} a terra per ${Math.round(j.back)} s: ${pit ? "drago senza Punizione" : "entrate nel suo bosco"}`);
      // Quello che si legge dalla minimappa si dice e basta, senza consigli sopra.
      else if (spot?.eye) { /* niente */ }
      else if (odds && since <= 60 && min < 25) add(since <= 25 ? 73 : 56, `jg-${Math.round(spot.t)}`, `${j.name} visto ${since < 8 ? "adesso " : ""}in ${place}`, [
        far ? `${far === "top" ? "Top" : "Bot"} può spingere: in questo momento è lì solo ${inPct(odds[2 - spot.zone])} dei casi.` : "Top e bot: è a metà strada da tutti e due, spinta solo con la ward messa.",
        `Chi è in ${place} non si allunghi ancora: ci resta ${inPct(odds[spot.zone])} dei casi.`,
        spot.zone === 0 && pit ? "Drago: è dalla parte opposta." : spot.zone === 2 && min > 6 && min < 20 ? "Larve o Araldo, se sono vivi: è dalla parte opposta." : "",
      ], `${j.name} in ${place} ${since < 8 ? "adesso" : `${Math.round(since)} s fa`}: ${far ? `${far} può spingere` : "ward prima di spingere"}`);
      else if (min < 4.5 && min > 1.5 && !spot) {
        const [six] = B.jungle.hits[j.id] || [0];
        if (six >= B.jungle.average[0] + 0.03) add(49, `jg-early-${j.id}`, `${j.name} colpisce presto`, [
          `Entro il 6' ha già partecipato a un'uccisione ${inPct(six)} delle partite: la media dei jungler è ${pct(B.jungle.average[0])}.`,
          "Ward sul fiume prima della terza ondata, e niente scambi lunghi senza sapere dov'è.",
        ], `${j.name} colpisce presto: ward sul fiume`);
      } else if (min >= 4 && min < 14 && since > 150) add(38, "jg-lost", `Nessuno vede ${j.name} da un po'`, [
        "Chi è oltre metà corsia senza ward fa un passo indietro.",
        "Appena uno lo vede, lo dica: tutti sanno quale parte è libera.",
      ], `${j.name} non si vede da un po': un passo indietro`);
    }

    // Nei primi 14 minuti: quando tornare, e in corsia cosa fare prima con l'ondata.
    const back = R.plan({ g, trip, jungle, surf });
    // Per chi gioca in giungla: la corsia dove l'ondata e' dalla vostra parte.
    const gank = g.me?.role === "jungle" && !g.me.dead && min >= 3 && min < 14 && !(back && g.me.hp !== null && g.me.hp <= 25) ? R.ripe(g, surf) : "";
    if (gank) add(52, `gank-${gank}`, `Gank in ${gank}: l'ondata è ${surf[gank].at === "ours" ? "sotto la" : "vicino alla"} vostra torre`, [
      "Per prendere i minion devono allontanarsi dalla loro torre: la strada per scappare è più lunga.",
      jungle?.spot && jungle.ago <= 45 && !jungle.p.dead ? `${jungle.p.name} è stato visto in ${jungle.place} ${Math.round(jungle.ago)} secondi fa.` : "Prima guarda se hanno già usato le fughe, e se c'è visione sul fiume.",
    ], `Gank in ${gank}: l'ondata è dalla vostra parte`);
    if (back) tips.push({ weight: back.weight, id: `back-${back.kind}-${trip.goal.id}`, title: back.title, options: back.options, brief: back.brief, from: back.from.length ? back.from : null });

    // Oggetti: cosa si puo' finire adesso, e se conviene farlo prima di un obiettivo.
    const goal = trip?.goal;
    if (goal && !back && min > 3) {
      const names = SHOP.names(trip.buy).join(" e ");
      const reason = goal.why.length ? `${goal.name}: ${goal.why.slice(0, 2).join("; ")}.` : "";
      const soon = g.next ? Math.min(...[g.next.dragon, g.next.baron].map((t) => t - g.time).filter((t) => t > 25)) : Infinity;
      const rush = soon < 110 ? `L'obiettivo nasce tra ${Math.round(soon / 5) * 5} secondi: compra e poi vacci.` : "";
      if (trip.whole) add(g.me.dead ? 79 : rush ? 65 : 57, `buy-${goal.id}`, g.me.dead ? `Compra ${goal.name}` : `Puoi finire ${goal.name}`, [
        g.me.dead ? `Hai ${R.num(g.me.gold)} di oro, ne bastano ${R.num(goal.left)}.` : `Ti costa ${R.num(goal.left)} e hai ${R.num(g.me.gold)}: spingi l'ondata e torna in base.`, rush, reason], `${g.me.dead ? "Compra" : "Puoi finire"} ${goal.name}`);
      else if (names && (g.me.dead || g.me.gold >= (min > 25 ? 1800 : 1200))) add(g.me.dead ? 75 : 50, `part-${goal.id}`, `${g.me.dead ? "Compra" : "Puoi comprare"} ${names}`, [
        `Porta a ${goal.name}: poi ti mancano ${R.num(trip.left - trip.rest)} di oro.`, rush, reason], `${g.me.dead ? "Compra" : "Puoi comprare"} ${names}`);
    }
    // Chi resta indietro con i minion rispetto a chi gioca lo stesso campione.
    const slow = min > 6 && min < 26 ? g.us.players.filter((p) => p.role !== "support").map((p) => ({ p, f: SHOP.farm({ id: p.id, role: p.role, cs: p.cs, minute: min }) }))
      .filter((x) => x.f && x.f.z < -1.1 && x.f.gap <= -10).sort((a, b) => a.f.z - b.f.z)[0] : null;
    if (slow) add(44, `farm-${slow.p.id}`, `${slow.p.name} ha ${-slow.f.gap} minion meno del solito`, [
      `Di solito a questo punto ne ha ${slow.f.usual}: ${slow.p.role === "jungle" ? "prima i campi vivi, poi la prossima mossa" : "la prossima ondata laterale è sua"}.`,
      "Dopo ogni obiettivo, prima si raccoglie quello che c'è e poi si gira la mappa.",
    ], `${slow.p.name}: ${-slow.f.gap} minion meno del solito`);
    const heals = them?.who.healers || [];
    if (heals.length && min > 11 && !g.us.players.some((p) => p.items.some((i) => WOUNDS.has(i)))) add(52, "wounds", `${C.names(heals.slice(0, 2))} si cura${heals.length > 1 ? "no" : ""} molto, e nessuno di voi ha Ferita grave`, [
      "Chi fa danni fisici: Chiamata del carnefice, 800 di oro.",
      "Chi fa danni magici: Sfera dell'oblio, 800 di oro.",
    ], `Serve Ferita grave contro ${C.names(heals.slice(0, 2))}`);
    const stack = (set) => g.them.players.filter((p) => p.items.some((i) => set.has(i))).length;
    if (us && us.phys >= 0.6 && stack(ARMOR) >= 3) add(46, "armor", "Stanno comprando armatura", [
      "Penetrazione dell'armatura al prossimo oggetto per chi fa più danni fisici.",
      magic(us) ? `Più ondate e uccisioni a ${magic(us)}: i danni magici passano ancora.` : "Colpite prima chi non si è ancora difeso.",
    ], "Comprano armatura: serve penetrazione");
    if (us && us.phys <= 0.4 && stack(RESIST) >= 3) add(46, "resist", "Stanno comprando resistenza magica", [
      "Penetrazione magica al prossimo oggetto per chi fa più danni.",
      physical(us) ? `Più ondate e uccisioni a ${physical(us)}: i danni fisici passano ancora.` : "Colpite prima chi non si è ancora difeso.",
    ], "Comprano resistenza magica: serve penetrazione");
    if (min >= 32 && state.step >= -1) add(40, "late", "Da qui in poi una morte può costare la partita", [
      "Nessuno vada a mettere visione in solitaria.",
      "Se non vedete dove sono, aspettate che si muovano loro.",
    ], "Da qui una morte può costare la partita");

    // Nei primi minuti il vantaggio e' solo quello della draft: niente da allargare.
    const step = min < 4 ? 0 : state.step;
    add(30, `plan-${min < 14 ? "early" : min < 25 ? "mid" : "late"}-${Math.sign(step)}`, ...plan(min, step, us));
    tips.sort((a, b) => b.weight - a.weight);
    return { state, tips: tips.slice(0, 4) };
  }

  const firstSentence = (s) => s.split(/(?<=[.:]) /)[0].replace(/:$/, ".");
  const top = (us, type) => us.team.filter((c) => c.type === type).sort((a, b) => b.dmg - a.dmg)[0]?.name;
  const magic = (us) => top(us, "P");
  const physical = (us) => top(us, "A");

  // Il filo della partita, quando non succede niente di urgente.
  function plan(min, step, us) {
    const s = us?.style;
    if (min < 14) {
      if (step > 0) return ["Allargate il vantaggio", ["Chi ha appena vinto uno scambio spinge l'ondata e colpisce la torre.", "Il jungler entra nel loro bosco dalla parte della corsia che vince."], "Siete avanti: dopo ogni scambio vinto, torre"];
      if (step < 0) return ["Fermate le perdite", ["Minion sotto torre e nessun duello: per ora pareggiare va bene.", "Il jungler gioca solo dove la corsia è ancora in partita."], "Siete indietro: minion sotto torre, niente duelli"];
      return ["Fase di corsia", us?.early?.length ? us.early.slice(0, 2) : ["Scambi corti e visione sul fiume.", "Muovetevi quando la vostra ondata è già spinta."], "Scambi corti e visione sul fiume"];
    }
    if (min < 25) {
      if (step > 0) return ["Stringete la mappa", ["Visione nel loro bosco e poi la torre esterna rimasta.", s?.mid], "Siete avanti: visione nel loro bosco, poi torre"];
      if (step < 0) return ["Giocate vicino a casa", ["Combattete solo attorno alle vostre torri.", "Cercate chi si allunga troppo: una presa sola rimette tutto in gioco."], "Siete indietro: combattete solo vicino alle torri"];
      return [s?.title || "Metà partita", [s?.mid || "Raggruppatevi per gli obiettivi.", s && firstSentence(s.steps[3])], "Raggruppatevi per gli obiettivi"];
    }
    if (step > 0) return ["Chiudete senza regalare niente", ["Barone con la visione attorno, poi assedio tutti insieme.", "Un inibitore alla volta: poi base, oggetti, e si riparte."], "Siete avanti: Barone, poi assedio tutti insieme"];
    if (step < 0) return ["Vi basta uno scontro", ["Pulite le ondate e aspettate il loro errore sotto le torri.", s?.line], "Vi basta uno scontro: aspettate il loro errore"];
    return [s?.title || "Finale", [s?.late || "Restate uniti attorno agli obiettivi.", s && s.steps[1]], "Restate uniti attorno agli obiettivi"];
  }

  /* ---------- a partita finita ---------- */

  /*
   * Cosa fare del risultato nel registro. time: quanto e' durata; marked: la
   * squadra ha gia' un risultato adesso; had: ce l'aveva gia' quando questa partita
   * e' cominciata, null se non l'abbiamo vista cominciare.
   * how: "set" lo scrive, "add" aggiunge una partita con la stessa squadra, "keep"
   * lascia quello segnato a mano. ask: prima si chiede, perche' e' finita troppo
   * presto ("short") o perche' puo' essere la stessa di prima ("again").
   */
  function settle({ time, had, marked }) {
    if (marked && had === false) return { ask: "", how: "keep" };
    return { ask: marked && had === null ? "again" : time < 300 ? "short" : "", how: marked ? "add" : "set" };
  }

  const api = { read, lead, advise, hunt, settle, championId, mmss, kda, PLACE };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloCoach = api;
})(this);
