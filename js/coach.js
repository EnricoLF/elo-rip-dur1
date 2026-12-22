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
  const C = typeof module !== "undefined" ? require("./comp.js") : root.EloComp;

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
      const rows = list.filter((p) => p.team === team).map((p) => ({
        raw: p, id: championId(p, champs), role: POSITION[String(p.position).toUpperCase()] || "",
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
      Object.assign(s, { towers: 0, dragons: 0, baron: -1, open: new Map() });
      s.kills = s.players.reduce((n, p) => n + p.k, 0);
      s.cs = s.players.reduce((n, p) => n + p.cs, 0);
      s.level = s.players.length ? s.players.reduce((n, p) => n + p.level, 0) / s.players.length : 0;
      s.dead = s.players.filter((p) => p.dead);
    }
    let lastDragon = -1;
    let lastBaron = -1;
    let result = "";
    for (const e of raw.events?.Events || []) {
      const by = owner.get(bare(e.KillerName)) || (e.Assisters || []).map((n) => owner.get(bare(n))).find(Boolean) || null;
      if (e.EventName === "TurretKilled") {
        const lost = sideOf(e.TurretKilled);
        const won = lost ? other(lost) : by;
        if (won) won.towers++;
      } else if (e.EventName === "InhibKilled") {
        const lost = sideOf(e.InhibKilled) || (by && other(by));
        if (lost) lost.open.set(e.InhibKilled, e.EventTime);
      } else if (e.EventName === "InhibRespawned") {
        for (const s of [us, them]) s.open.delete(e.InhibRespawned);
      } else if (e.EventName === "DragonKill") {
        lastDragon = e.EventTime;
        if (by && !/elder/i.test(e.DragonType)) by.dragons++;
      } else if (e.EventName === "BaronKill") {
        lastBaron = e.EventTime;
        if (by) by.baron = e.EventTime;
      } else if (e.EventName === "GameEnd") {
        result = e.Result === "Win" ? "W" : "L";
      }
    }
    for (const s of [us, them]) s.inhibs = [...s.open.values()].filter((t) => time - t < 300).length;

    // I tempi valgono solo per la mappa e la modalita' normali.
    const classic = raw.gameData?.gameMode === "CLASSIC" && (raw.gameData?.mapNumber ?? 11) === 11;
    const soul = us.dragons >= 4 || them.dragons >= 4;
    const next = classic ? {
      dragon: lastDragon < 0 ? 300 : lastDragon + (soul ? 360 : 300),
      baron: lastBaron < 0 ? 1200 : lastBaron + 360,
    } : null;
    const me = meRaw ? { ...us.players.find((p) => p.raw === meRaw), gold: Math.floor(raw.activePlayer?.currentGold || 0) } : null;
    return { time, us, them, me, classic, soul, next, result };
  }

  // Quanto e' largo il vantaggio, tenendo conto di quanto e' avanti la partita.
  function lead(g) {
    const d = (k) => g.us[k] - g.them[k];
    const points = d("kills") + d("towers") * 2.2 + d("dragons") * 1.5 + d("level") * 3 + d("cs") / 20
      + (g.time - g.us.baron < 200 && g.us.baron >= 0 ? 4 : 0) - (g.time - g.them.baron < 200 && g.them.baron >= 0 ? 4 : 0);
    const r = points / (3 + g.time / 60 * 0.22);
    if (r > 2.6) return { step: 2, text: "Siete molto avanti" };
    if (r > 0.8) return { step: 1, text: "Siete avanti" };
    if (r >= -0.8) return { step: 0, text: "Partita in equilibrio" };
    if (r >= -2.6) return { step: -1, text: "Siete indietro" };
    return { step: -2, text: "Siete molto indietro" };
  }

  /* ---------- consigli ---------- */

  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const kda = (p) => `${p.k}/${p.d}/${p.a}`;
  const COUNT = ["zero", "uno", "due", "tre", "quattro", "cinque"];

  /*
   * g: partita letta da read(); us, them: analisi delle due squadre.
   * Ogni consiglio ha un `id` stabile, cosi' non lampeggia a ogni lettura,
   * e piu' opzioni tra cui scegliere.
   */
  function advise(g, us, them) {
    const min = g.time / 60;
    const state = lead(g);
    const tips = [];
    const add = (weight, id, title, options) => tips.push({ weight, id, title, options: options.filter(Boolean) });
    const ago = (t) => (t < 0 ? Infinity : g.time - t);
    const alive = g.us.players.length - g.us.dead.length;
    const w = us?.who;

    // Superiorita' numerica: e' il momento che vale di piu'.
    const gone = g.them.dead.filter((p) => p.back >= 8);
    const window = gone.length ? Math.round(gone.map((p) => p.back).sort((a, b) => b - a)[Math.min(1, gone.length - 1)]) : 0;
    if (gone.length >= 2 && alive > g.them.players.length - gone.length) {
      add(100 + gone.length, `down-${gone.length}`, `${gone.length === 5 ? "Sono tutti" : `Sono in ${COUNT[gone.length]}`} a terra, per circa ${window} secondi`, [
        g.them.inhibs || (min > 28 && gone.length >= 4) ? "Nexus, se le vostre ondate sono già avanti." : "",
        g.next && g.time >= g.next.baron && window >= 20 && alive >= 4 ? "Barone, se avete vita e Punizione pronta." : "",
        g.next && g.time >= g.next.dragon ? "Drago: è vivo adesso." : "",
        "Torre nella corsia dove l'ondata è già dalla vostra parte.",
        "Se siete a poca vita: spingete e tornate in base tutti insieme.",
      ].slice(0, 4));
    }
    if (g.us.dead.length >= 2 && g.us.dead.length > g.them.dead.length) {
      add(92, `short-${g.us.dead.length}`, `Siete in ${COUNT[alive] || alive}: prendete tempo`, [
        "Pulite l'ondata sotto torre e basta.",
        "Se loro vanno su un obiettivo, prendete qualcosa dalla parte opposta della mappa.",
      ]);
    }

    // Obiettivi
    if (g.next) {
      const wait = g.next.dragon - g.time;
      const near = wait <= 75;
      const label = g.soul ? "Drago Maggiore" : "Drago";
      const when = wait > 0 ? `tra ${Math.max(5, Math.round(wait / 5) * 5)} secondi` : "già vivo";
      if (near && !g.soul && g.us.dragons === 3) {
        add(88, "soul-us", `${label} ${when}: è la vostra Anima`, [
          "Arrivate prima di loro, con visione e ultimate pronte.",
          "Usatelo come esca: chi deve fermarvi è costretto a entrare.",
        ]);
      } else if (near && !g.soul && g.them.dragons === 3) {
        add(90, "soul-them", `${label} ${when}: a loro manca solo questo per l'Anima`, [
          "Contestatelo con tutte le ultimate: è lo scontro da non saltare.",
          "Se non siete pronti, spingete due corsie adesso e costringeteli a dividersi.",
        ]);
      } else if (near && wait > -60) {
        add(g.soul ? 86 : 62, g.soul ? "elder" : "dragon", `${label} ${when}`, [
          state.step >= 0 ? "Spingete mid e bot, poi occupate la fossa per primi." : "Mettete visione e guardate quanti si presentano prima di decidere.",
          state.step < 0 || min < 14 ? "Se non è il momento, scambiatelo con una torre in top." : "",
          us?.style ? firstSentence(us.style.steps[0]) : "",
        ]);
      }
      const nash = g.next.baron - g.time;
      if (nash > 0 && nash <= 60) add(66, "baron-soon", `Barone tra ${Math.max(5, Math.round(nash / 5) * 5)} secondi`, [
        "Una ward di controllo nella fossa e le corsie spinte prima che nasca.",
        "Se siete voi in vantaggio, basta minacciarlo: dovranno venire a guardare.",
      ]);
    }
    if (ago(g.us.baron) < 180) add(84, "nash-us", `Avete il Barone ancora per ${mmss(180 - ago(g.us.baron))}`, [
      "Due corsie spinte insieme: non possono difenderle tutte e due.",
      "Restate vicini alle ondate potenziate, le torri cadono da sole.",
      "Non serve inseguire nessuno finché dura.",
    ]);
    if (ago(g.them.baron) < 180) add(84, "nash-them", `Hanno il Barone ancora per ${mmss(180 - ago(g.them.baron))}`, [
      "Difendete dentro le torri e pulite le ondate da lontano.",
      "Una persona per ogni corsia laterale, le altre in mezzo.",
    ]);
    if (g.them.inhibs) add(70, "inhib-them", "Il loro inibitore è a terra", [
      "Quella corsia spinge da sola: giocate dalla parte opposta.",
      g.next && g.time > g.next.baron ? "Barone: qualcuno di loro deve restare in base." : "Visione nel loro bosco, poi il secondo inibitore.",
    ]);
    if (g.us.inhibs) add(68, "inhib-us", "Il vostro inibitore è a terra", [
      `Uno solo pulisce i superminion${w?.clearers.length ? `: meglio ${w.clearers[0].name}` : ""}.`,
      "Gli altri restano a portata: non fatevi trovare divisi.",
    ]);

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
      ]);
    }
    const star = g.us.players.filter(hot).sort((a, b) => (b.k - b.d) - (a.k - a.d))[0];
    if (star) add(58, `star-${star.id}`, `${star.name} è ${kda(star)}: giocateci attorno`, [
      `Visione e ondate vicino a ${star.name}, e ci si muove in coppia.`,
      "Alzate il ritmo adesso, prima che completino gli oggetti di difesa.",
    ]);

    // Corsia in difficolta'
    const gaps = g.us.players.map((p) => ({ p, foe: g.them.players.find((q) => q.role === p.role) })).filter((x) => x.foe)
      .map((x) => ({ ...x, gap: x.p.level - x.foe.level })).sort((a, b) => a.gap - b.gap);
    if (gaps[0]?.gap <= -2 && min < 28) add(48, `gap-${gaps[0].p.id}`, `${gaps[0].p.name} è sotto di ${COUNT[-gaps[0].gap] || -gaps[0].gap} livelli`, [
      "Minion sotto torre e niente duelli, finché non recupera.",
      `A ${gaps[0].p.name} l'ondata laterale più sicura, mentre gli altri stanno insieme.`,
    ]);

    // Oggetti
    if (g.me && g.me.gold >= (min > 25 ? 2200 : 1500) && min > 4 && !g.me.dead) add(54, "gold", `Hai ${Math.floor(g.me.gold / 100) * 100} di oro in tasca`, [
      "Spingi questa ondata e torna in base.",
      "Se nasce un obiettivo entro un minuto, compra prima di andarci.",
    ]);
    const heals = them?.who.healers || [];
    if (heals.length && min > 11 && !g.us.players.some((p) => p.items.some((i) => WOUNDS.has(i)))) add(52, "wounds", `${C.names(heals.slice(0, 2))} si cura${heals.length > 1 ? "no" : ""} molto, e nessuno di voi ha Ferita grave`, [
      "Chi fa danni fisici: Chiamata del carnefice, 800 di oro.",
      "Chi fa danni magici: Sfera dell'oblio, 800 di oro.",
    ]);
    const stack = (set) => g.them.players.filter((p) => p.items.some((i) => set.has(i))).length;
    if (us && us.phys >= 0.6 && stack(ARMOR) >= 3) add(46, "armor", "Stanno comprando armatura", [
      "Penetrazione dell'armatura al prossimo oggetto per chi fa più danni fisici.",
      magic(us) ? `Più ondate e uccisioni a ${magic(us)}: i danni magici passano ancora.` : "Colpite prima chi non si è ancora difeso.",
    ]);
    if (us && us.phys <= 0.4 && stack(RESIST) >= 3) add(46, "resist", "Stanno comprando resistenza magica", [
      "Penetrazione magica al prossimo oggetto per chi fa più danni.",
      physical(us) ? `Più ondate e uccisioni a ${physical(us)}: i danni fisici passano ancora.` : "Colpite prima chi non si è ancora difeso.",
    ]);
    if (min >= 32 && state.step >= -1) add(40, "late", "Da qui in poi una morte può costare la partita", [
      "Nessuno vada a mettere visione in solitaria.",
      "Se non vedete dove sono, aspettate che si muovano loro.",
    ]);

    add(30, `plan-${min < 14 ? "early" : min < 25 ? "mid" : "late"}-${Math.sign(state.step)}`, ...plan(min, state.step, us));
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
      if (step > 0) return ["Allargate il vantaggio", ["Chi ha appena vinto uno scambio spinge l'ondata e colpisce la torre.", "Il jungler entra nel loro bosco dalla parte della corsia che vince."]];
      if (step < 0) return ["Fermate le perdite", ["Minion sotto torre e nessun duello: per ora pareggiare va bene.", "Il jungler gioca solo dove la corsia è ancora in partita."]];
      return ["Fase di corsia", us?.early?.length ? us.early.slice(0, 2) : ["Scambi corti e visione sul fiume.", "Muovetevi quando la vostra ondata è già spinta."]];
    }
    if (min < 25) {
      if (step > 0) return ["Stringete la mappa", ["Visione nel loro bosco e poi la torre esterna rimasta.", s?.mid]];
      if (step < 0) return ["Giocate vicino a casa", ["Combattete solo attorno alle vostre torri.", "Cercate chi si allunga troppo: una presa sola rimette tutto in gioco."]];
      return [s?.title || "Metà partita", [s?.mid || "Raggruppatevi per gli obiettivi.", s && firstSentence(s.steps[3])]];
    }
    if (step > 0) return ["Chiudete senza regalare niente", ["Barone con la visione attorno, poi assedio tutti insieme.", "Un inibitore alla volta: poi base, oggetti, e si riparte."]];
    if (step < 0) return ["Vi basta uno scontro", ["Pulite le ondate e aspettate il loro errore sotto le torri.", s?.line]];
    return [s?.title || "Finale", [s?.late || "Restate uniti attorno agli obiettivi.", s && s.steps[1]]];
  }

  const api = { read, lead, advise, championId, mmss, kda };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloCoach = api;
})(this);
