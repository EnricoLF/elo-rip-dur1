/*
 * Lettura di una composizione: piano di gioco, sinergie, punti deboli e stima
 * contro un'altra squadra. Niente DOM: gira nel browser e nei test con Node.
 *
 * Una squadra e' una lista di posti { role, id }. I nomi arrivano da `champs`,
 * una Map id -> { name, dmg, main, flex }.
 */
(function (root) {
  const { traitsOf } = typeof module !== "undefined" ? require("./traits.js") : root.EloTraits;

  const ROLES = ["top", "jungle", "mid", "adc", "support"];
  const LANE = { top: "top", jungle: "giungla", mid: "mid", adc: "bot", support: "bot" };
  const sum = (list, key) => list.reduce((s, x) => s + x[key], 0);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const by = (key) => (a, b) => b[key] - a[key];

  // "Ahri", "Ahri ed Ekko", "Ahri, Jinx e Lulu"
  function names(list) {
    const n = list.map((x) => x.name);
    if (n.length < 2) return n[0] || "";
    const last = n[n.length - 1];
    return `${n.slice(0, -1).join(", ")} ${/^e/i.test(last) ? "ed" : "e"} ${last}`;
  }
  const verb = (list, one, many) => (list.length > 1 ? many : one);

  // "Nunu e Willump entra" suona male: nelle frasi basta Nunu.
  const short = (id, name) => (id === "Nunu" ? "Nunu" : name);

  function expand(slots, champs) {
    return slots.filter((s) => s && s.id).map((s) => {
      const c = champs.get(s.id) || { name: s.id, dmg: "H" };
      const t = traitsOf(s.id, s.role);
      return { ...t, id: s.id, role: s.role, name: short(s.id, c.name), type: c.dmg, has: (tag) => t.tags.includes(tag) };
    });
  }

  /*
   * Quota di danni fisici, da 0 a 1. Ognuno pesa per quanto fa male secondo
   * Riot e per l'oro che riceve nel suo ruolo: un support tank conta poco.
   */
  function damageSplit(slots, champs) {
    const team = expand(slots, champs);
    const gold = { top: 1, jungle: 0.9, mid: 1.1, adc: 1.2, support: 0.55 };
    let all = 0;
    let phys = 0;
    for (const c of team) {
      const w = c.dmg * (gold[c.role] || 1);
      all += w;
      phys += w * ({ A: 1, P: 0 }[c.type] ?? 0.5);
    }
    return all ? phys / all : 0.5;
  }

  /* ---------- chi fa cosa ---------- */

  function cast(team) {
    const engagers = team.filter((c) => c.engage >= 2).sort((a, b) => b.engage - a.engage || b.front - a.front || b.cc - a.cc);
    const carries = team.slice().sort((a, b) => weightOfCarry(b) - weightOfCarry(a));
    const carry = carries[0] || null;
    return {
      engagers,
      starter: engagers[0] || null,
      carry,
      peelers: team.filter((c) => c.peel >= 2 && c !== carry).sort(by("peel")),
      wall: team.filter((c) => c.front >= 2).sort(by("front")),
      tanks: team.filter((c) => c.front === 3),
      pokers: team.filter((c) => c.poke >= 2).sort(by("poke")),
      catchers: team.filter((c) => c.has("H") && c.cc >= 1).sort((a, b) => b.cc + b.engage - a.cc - a.engage),
      killers: team.filter((c) => c.has("S")).sort(by("dmg")),
      divers: team.filter((c) => c.has("D")).sort((a, b) => b.engage - a.engage || b.front - a.front),
      area: team.filter((c) => c.has("A")).sort(by("dmg")),
      splitters: team.filter((c) => c.split >= 2).sort(by("split")),
      clearers: team.filter((c) => c.has("W")),
      shredders: team.filter((c) => c.has("P")),
      healers: team.filter((c) => c.has("N")),
      travellers: team.filter((c) => c.has("G")),
      jungle: team.find((c) => c.role === "jungle") || null,
    };
  }
  function weightOfCarry(c) {
    return (c.has("X") ? 4 : 0) + (c.role === "adc" ? 2.5 : c.role === "mid" ? 1 : 0) + c.dmg + c.late * 0.6 - c.front;
  }

  /* ---------- sinergie ---------- */

  // Coppie che si conoscono per nome. L'ordine non conta.
  const PAIRS = [
    ["Xayah", "Rakan", "Rakan li ferma, le piume di Xayah li tengono fermi. E la E di Rakan torna su Xayah da più lontano che su chiunque altro."],
    ["Lucian", "Nami", "La E di Nami su Lucian si applica a ogni colpo doppio: scambi brevi, e la corsia è vostra."],
    ["Lucian", "Braum", "I colpi doppi di Lucian caricano il passivo di Braum in un attimo: stordimento quasi garantito."],
    ["Taric", "MasterYi", "Maestro Yi salta dentro legato a Taric: stordimento sul bersaglio e poi invulnerabili insieme."],
    ["JarvanIV", "Rumble", "La R di Rumble dentro l'arena di Jarvan IV: o si brucia, o si spende il Flash."],
    ["JarvanIV", "MissFortune", "Jarvan IV chiude l'arena, Miss Fortune apre la R: non c'è dove andare."],
    ["Amumu", "MissFortune", "La R di Amumu li ferma tutti, quella di Miss Fortune li prende tutti."],
    ["Amumu", "Fiddlesticks", "Amumu li tiene fermi in gruppo mentre i corvi di Fiddlesticks girano sopra."],
    ["Caitlyn", "Lux", "Radice di Lux, trappola di Caitlyn sotto i piedi: ogni presa diventa due colpi alla testa."],
    ["Caitlyn", "Morgana", "Radice di Morgana, trappola di Caitlyn sotto i piedi: ogni presa diventa due colpi alla testa."],
    ["Caitlyn", "Zyra", "Radice di Zyra, trappola di Caitlyn sotto i piedi, e la corsia non respira."],
    ["Senna", "TahmKench", "Tahm Kench sta davanti e inghiotte Senna quando la prendono. Lei colpisce e cura da dietro."],
    ["Seraphine", "Sona", "Due aure che si sommano: cure e scudi su tutta la squadra, a patto di restare vicini."],
    ["Nocturne", "TwistedFate", "Dal 6, buio di Nocturne e destino di Twisted Fate: due arrivi insieme in qualunque corsia."],
    ["Orianna", "JarvanIV", "Palla su Jarvan IV: arena e onda d'urto nello stesso istante."],
    ["Vayne", "Lulu", "Lulu tiene in piedi Vayne il tempo che serve: più velocità, più attacchi, e una seconda vita."],
    ["KogMaw", "Lulu", "Kog'Maw spara, Lulu lo tiene vivo. Semplice e molto difficile da fermare."],
    ["Twitch", "Yuumi", "Twitch esce dall'invisibilità con Yuumi già addosso: arrivano in due e se ne vede uno."],
    ["Zilean", "Hecarim", "Hecarim parte con la velocità di Zilean addosso, e con la R pronta a rimetterlo in piedi."],
    ["Kayle", "MasterYi", "Kayle rende intoccabile Master Yi proprio quando tutti si girano su di lui."],
    ["Diana", "Yasuo", "La R di Diana li tira e li solleva: Yasuo la segue con la sua."],
    ["Malphite", "Yasuo", "R di Malphite, R di Yasuo: tutti in aria due volte di fila."],
    ["Galio", "Camille", "Camille blocca uno con la R, Galio atterra sopra a tutti e due."],
    ["Shen", "Nocturne", "Nocturne vola sul carry, Shen gli arriva accanto con lo scudo."],
  ];

  // Regole generali: ogni ordinata (a, b) puo' produrre una frase con un peso.
  function ruleFor(a, b) {
    const out = [];
    const add = (w, text, kind = "") => out.push({ w, text, kind });
    if (a.id === "Yasuo" && b.has("K")) add(5 + b.engage * 0.3, `Ogni volta che ${b.name} solleva qualcuno, la R di Yasuo è pronta.`);
    if (a.id === "Orianna" && b.engage >= 2) add(4.5, `Palla su ${b.name}: quando entra, la R di Orianna parte già in mezzo a loro.`);
    if (a.id === "Kalista" && b.role === "support" && b.engage >= 2) add(5, `Con la R di Kalista ${b.name} vola in mezzo a loro: un ingaggio in più, gratis.`);
    if (a.id === "MissFortune" && b.engage >= 3 && b.cc >= 3) add(4.6, `${b.name} li ferma in gruppo e la R di Miss Fortune li prende tutti.`);
    if (a.id === "Samira" && b.cc >= 3) add(4.2, `Chi viene bloccato da ${b.name} è un bersaglio per il passivo di Samira: ci arriva da sola.`);
    if (a.id === "Galio" && b.has("D") && b.engage >= 1) add(4.4, `${b.name} entra, e Galio atterra nello stesso punto con la R.`);
    if (a.id === "Shen" && b.has("D")) add(4.1, `${b.name} si tuffa e Shen gli arriva accanto con lo scudo della R.`);
    if (a.id === "Morgana" && b.has("D")) add(4.1, `Scudo nero su ${b.name} mentre entra: i loro controlli non servono.`);
    if (a.id === "Zilean" && b.has("D")) add(4, `Velocità e R di Zilean su ${b.name}: chi entra per primo ha due vite.`);
    if (a.id === "Jhin" && b.cc >= 2) add(3.4, `Chi viene toccato da ${b.name} può essere bloccato dalla W di Jhin da molto lontano.`);
    if (a.id === "Ashe" && b.engage >= 2 && b.has("D")) add(3.6, `Freccia di Ashe da lontano, e ${b.name} arriva mentre il bersaglio è stordito.`);
    if (a.id === "Draven" && b.role === "support" && b.engage >= 2) add(3.9, `Con ${b.name} la corsia si combatte dal livello 2: Draven trasforma ogni uccisione in oro.`);
    if (a.has("X") && b.has("B")) add(3.7 + a.late * 0.1, `${b.name} fa rendere ${a.name}: cure, scudi e potenziamenti vanno dove c'è più danno.`);
    else if (a.has("X") && b.peel >= 3) add(3.1, `${b.name} tiene lontano chi salta su ${a.name}.`);
    if (a.engage >= 3 && a.cc >= 3 && b.has("A") && !b.has("X") && b.dmg >= 2) add(3.5 + b.dmg * 0.1, `${a.name} li ferma in gruppo, ${b.name} li colpisce tutti insieme.`);
    if (a.has("H") && a.cc >= 2 && b.has("S")) add(3.3 + a.cc * 0.1, `${a.name} ne prende uno, ${b.name} lo elimina prima che possa rispondere.`);
    if (a.has("G") && b.has("G") && a.id < b.id) add(3.2, `${a.name} e ${b.name} arrivano da lontano: dal 6, insieme, ogni corsia è un due contro uno.`, "global");
    if (a.split >= 3 && b.has("W") && b.late >= 2 && b !== a) add(2.6, `Mentre ${a.name} spinge in laterale, ${b.name} pulisce le ondate e tiene mid.`, "split");
    if (a.poke >= 3 && b.poke >= 3 && a.id < b.id) add(3, `${a.name} e ${b.name} colpiscono tutti e due da lontano: chi difende perde vita senza poter rispondere.`, "poke");
    if (a.has("D") && a.engage >= 1 && b.has("D") && b.has("S") && a !== b) add(2.8, `${a.name} e ${b.name} saltano sullo stesso bersaglio: in due il carry non fa in tempo a reagire.`);
    if (a.front >= 3 && b.has("X")) add(2.3, `${a.name} occupa lo spazio davanti, ${b.name} spara da dietro.`);
    return out;
  }

  function synergies(team, max = 4) {
    const found = [];
    for (let i = 0; i < team.length; i++) for (let j = 0; j < team.length; j++) {
      if (i === j) continue;
      const [a, b] = [team[i], team[j]];
      if (i < j) for (const [x, y, text] of PAIRS) {
        if ((a.id === x && b.id === y) || (a.id === y && b.id === x)) found.push({ ids: [x, y], w: 6, text });
      }
      for (const r of ruleFor(a, b)) found.push({ ids: [a.id, b.id], ...r });
    }
    found.sort((a, b) => b.w - a.w);
    // Una frase per coppia, nessun campione in piu' di due sinergie, e le regole
    // piu' generiche (quelle con un `kind`) una volta sola.
    const out = [];
    const count = {};
    for (const s of found) {
      const key = s.ids.slice().sort().join();
      if (out.some((o) => o.key === key || (s.kind && o.kind === s.kind)) || s.ids.some((id) => (count[id] || 0) >= 2)) continue;
      s.ids.forEach((id) => { count[id] = (count[id] || 0) + 1; });
      out.push({ key, kind: s.kind, ids: s.ids, text: s.text, w: s.w });
      if (out.length === max) break;
    }
    return out;
  }

  /* ---------- stile di gioco ---------- */

  function styleScores(team, who) {
    const best = team.slice().sort(by("split"))[0];
    return {
      engage: (who.engagers[0]?.engage || 0) * 1.05 + (who.engagers[1]?.engage || 0) * 0.6 + Math.min(3, who.area.length) * 0.6,
      poke: sum(who.pokers, "poke") * 0.85 + (who.starter ? 0 : 0.8),
      pick: who.catchers.length * 1.45 + who.killers.length * 0.95,
      protect: who.carry?.has("X") ? 2 + sum(who.peelers.slice(0, 2), "peel") * 0.75 + who.carry.late * 0.3 : 0,
      split: best && best.split >= 3 ? 3.9 + who.clearers.length * 0.45 + who.travellers.length * 0.4 + (who.splitters.length - 1) * 0.3 : 0,
      dive: who.divers.length * 1.65,
      brawl: 2.8 + Math.max(0, sum(team, "early") - 10) * 0.9,
    };
  }

  const STYLES = {
    engage: (w) => ({
      title: "Ingaggio frontale",
      line: `Si vince quando ${w.starter.name} entra su due o più nemici con tutti gli altri già a portata.`,
      steps: [
        `Arrivate per primi sull'obiettivo e tenete la visione: il momento lo deve scegliere ${w.starter.name}, non loro.`,
        w.engagers[1]
          ? `${w.starter.name} parte sui carry, non sul tank. ${w.engagers[1].name} aspetta un secondo e allunga il blocco.`
          : `${w.starter.name} parte sui carry, non sul tank, e lo dice prima di partire.`,
        w.area.filter((c) => c !== w.starter).length
          ? `${names(w.area.filter((c) => c !== w.starter).slice(0, 2))} ${verb(w.area.filter((c) => c !== w.starter).slice(0, 2), "scarica", "scaricano")} tutto su chi è bloccato, nello stesso istante.`
          : "Tutti sullo stesso bersaglio, quello che è rimasto bloccato.",
        `Se ${w.starter.name} non ha l'ultimate, niente scontro: pulite le ondate e aspettate.`,
      ],
      mid: `Raggruppatevi mezzo minuto prima di ogni drago. Spingete mid, poi sparite tutti in giungla: è da lì che ${w.starter.name} trova l'angolo.`,
      late: "Basta un ingaggio buono per chiudere. Giocate attorno a Barone e drago, e non fatevi mai vedere tutti e cinque in mid.",
    }),
    poke: (w) => ({
      title: "Assedio da lontano",
      line: `Si vince logorando: ${names(w.pokers.slice(0, 2))} ${verb(w.pokers.slice(0, 2), "deve portarli", "devono portarli")} a metà vita prima che lo scontro cominci.`,
      steps: [
        "Prendete posto davanti all'obiettivo prima di loro e tenete la distanza: ogni colpo a segno è gratis.",
        `${names(w.pokers.slice(0, 3))} ${verb(w.pokers.slice(0, 3), "colpisce", "colpiscono")}, gli altri restano in mezzo a coprire.`,
        "Quando due di loro sono sotto metà vita, prendete la torre o il drago. Ucciderli non serve.",
        w.peelers.length
          ? `Se vi saltano addosso, si arretra insieme e ${w.peelers[0].name} ferma il primo che arriva.`
          : "Se vi saltano addosso, si arretra insieme: chi resta indietro è perso.",
      ],
      mid: "Spingete mid in quattro o cinque e colpite chi pulisce l'ondata. Una torre alla volta, senza tuffarvi.",
      late: "Non concedete lo scontro pulito: se sono a vita piena, aspettate. Se tornano in base, prendete l'obiettivo.",
    }),
    pick: (w) => ({
      title: "Caccia all'uomo",
      line: `Si vince trovandone uno da solo: ${w.catchers[0].name} lo prende, ${killerOf(w)} lo elimina, e poi siete in superiorità.`,
      steps: [
        "Togliete le ward attorno all'obiettivo e state fermi nei cespugli: senza visione devono venire loro a guardare.",
        `${w.catchers[0].name} colpisce il primo che passa, purché non sia il tank.`,
        "Tutti sullo stesso bersaglio, subito. Se si salva, si torna nel buio e si ricomincia.",
        "Appena ne cade uno, obiettivo: drago, Barone o torre. La seconda uccisione è un di più.",
      ],
      mid: "Una ward di controllo a testa, sempre. Giocate nella metà di mappa dove c'è l'obiettivo e fatevi vedere il meno possibile.",
      late: "Uno di loro fuori posto vale la partita. Muovetevi in gruppo e lasciate a loro il compito di camminare al buio.",
    }),
    protect: (w) => ({
      title: "Tutti per il carry",
      line: `Si vince tenendo in vita ${w.carry.name}: più dura lo scontro, più pesa.`,
      steps: [
        `Fate venire loro da voi. ${w.carry.name} colpisce il bersaglio più vicino, anche se è il tank.`,
        w.peelers.length
          ? `${names(w.peelers.slice(0, 2))} ${verb(w.peelers.slice(0, 2), "tiene", "tengono")} scudi e controlli per chi salta su ${w.carry.name}, non per iniziare.`
          : `Chi ha un controllo lo tiene per chi salta su ${w.carry.name}, non per iniziare.`,
        w.wall.length ? `${w.wall[0].name} sta davanti e non insegue: se si allontana, il carry resta scoperto.` : "Nessuno insegue: chi si allontana lascia il carry scoperto.",
        `Se ${w.carry.name} cade per primo, si lascia l'obiettivo e si torna a difendere.`,
      ],
      mid: `${w.carry.name} prende le ondate sicure e i campi vicini. Combattete solo per gli obiettivi, tutti e cinque.`,
      late: "Ora siete voi a volere lo scontro lungo. Arrivate insieme, state vicini e lasciate che siano loro a dover entrare.",
    }),
    split: (w) => ({
      title: "Pressione laterale",
      line: `Si vince costringendoli a scegliere: ${w.splitters[0].name} spinge da una parte, gli altri minacciano dall'altra.`,
      steps: [
        `${w.splitters[0].name} spinge la corsia opposta all'obiettivo successivo, e parte un minuto prima che nasca.`,
        w.clearers.filter((c) => c !== w.splitters[0]).length
          ? `Gli altri quattro tengono mid senza cercare lo scontro: ${w.clearers.find((c) => c !== w.splitters[0]).name} pulisce le ondate.`
          : "Gli altri quattro tengono mid senza cercare lo scontro.",
        `Se mandano due persone su ${w.splitters[0].name}, i quattro prendono subito drago, Barone o torre.`,
        "Se ne mandano una sola, si continua a spingere. Chi sparisce dalla mappa si pinga, sempre.",
      ],
      mid: `Teletrasporto a ${w.splitters[0].name}, e corsia laterale fissa. Nessun cinque contro cinque se non è per un obiettivo.`,
      late: `Una torre laterale vale più di un'uccisione. ${w.splitters[0].name} si unisce solo se può arrivare dal fianco.`,
    }),
    dive: (w) => ({
      title: "Tuffo sul carry",
      line: `Si vince arrivando in ${w.divers.length > 2 ? "tre" : "due"} sul loro carry nello stesso momento.`,
      steps: [
        "Il bersaglio si decide prima dello scontro, ad alta voce: uno solo.",
        `${w.divers[0].name} entra per primo e si prende addosso i controlli.`,
        `${names(w.divers.slice(1, 3))} ${verb(w.divers.slice(1, 3), "arriva", "arrivano")} un secondo dopo, da un altro lato.`,
        w.divers.includes(w.carry) ? "Chi resta dietro colpisce chi si gira a difendere. Finito il carry, si esce."
          : `${w.carry.name} resta lontano e colpisce chi si gira a difendere. Finito il carry, si esce.`,
      ],
      mid: "Cercate scontri piccoli, tre contro tre o quattro contro quattro, dove il loro carry ha meno gente attorno.",
      late: "Entrate dai fianchi, mai da davanti. Se il loro carry ha ancora Flash e protezione, aspettate il giro dopo.",
    }),
    brawl: (w) => ({
      title: "Rissa continua",
      line: "Si vince combattendo spesso, prima che loro siano pronti.",
      steps: [
        "Muovetevi in due o tre: ogni volta che uno di loro è isolato, si parte.",
        `Tutti sullo stesso bersaglio, cominciando da chi è più vicino a ${w.carry.name}.`,
        "Scontro vinto, obiettivo subito: torre, drago, larve. Le uccisioni da sole non bastano.",
        "Scontro alla pari, si va via. Vi serve essere sempre uno in più.",
      ],
      mid: "Non lasciate respirare la mappa: spingete una corsia, sparite, ricomparite da un'altra parte.",
      late: "Più passa il tempo, più conta chi inizia bene. Riducete i rischi e cercate la superiorità numerica.",
    }),
  };
  function killerOf(w) {
    const k = w.killers.find((c) => c !== w.catchers[0]);
    return k ? k.name : "la squadra";
  }

  /* ---------- corsie e tempo ---------- */

  function early(team, who) {
    const lanes = ["top", "mid", "bot"].map((lane) => {
      const list = team.filter((c) => LANE[c.role] === lane);
      return { lane, list, power: list.length ? sum(list, "early") / list.length : 0, cc: list.length ? Math.max(...list.map((c) => c.cc)) : 0 };
    }).filter((l) => l.list.length);
    const out = [];
    if (lanes.length) {
      const top = lanes.slice().sort((a, b) => b.power - a.power)[0];
      const low = lanes.slice().sort((a, b) => a.power - b.power)[0];
      if (top.power >= 2.5) out.push(`La corsia forte è ${top.lane}: con ${names(top.list)} si gioca per comandare da subito.`);
      else if (lanes.length > 1) out.push("Nessuna corsia domina da sola nei primi minuti: scambi corti e nessun rischio inutile.");
      if (low !== top && low.power <= 1.5) out.push(`${names(low.list)} ${verb(low.list, "cresce", "crescono")} con calma: minion sotto torre e niente risse.`);
      if (who.jungle) {
        const gank = lanes.slice().sort((a, b) => b.cc - a.cc || b.power - a.power)[0];
        const target = gank.list.slice().sort(by("cc"))[0];
        out.push(who.jungle.early >= 3
          ? `${who.jungle.name} deve farsi vedere nei primi cinque minuti. Il gank migliore è ${gank.lane}, dove ${target.name} può bloccarli.`
          : who.jungle.early <= 1
            ? `${who.jungle.name} ha bisogno dei campi: gank solo dove è sicuro, prima di tutto ${gank.lane} con ${target.name}.`
            : `Per ${who.jungle.name} il gank più facile è ${gank.lane}, dove ${target.name} può bloccarli.`);
      }
    }
    if (who.travellers.length) out.push(`Dal 6 ${names(who.travellers.slice(0, 2))} ${verb(who.travellers.slice(0, 2), "può", "possono")} aiutare da lontano: pingate quando l'ultimate è pronta.`);
    return out;
  }

  /* ---------- punti deboli ---------- */

  function risks(team, who, phys) {
    const out = [];
    const add = (what, fix) => out.push({ what, fix });
    if (team.length < 4) return out;
    if (!who.starter) add("Nessuno può iniziare uno scontro.", "Occupate l'obiettivo per primi e puniteli quando entrano loro.");
    if (!who.wall.length) {
      const tough = team.filter((c) => c.role !== "adc").sort((a, b) => b.front - a.front || b.cc - a.cc)[0];
      add("Manca una prima linea.", `Niente passaggi stretti al buio. ${tough.name} può comprare presto un oggetto difensivo.`);
    }
    if (phys >= 0.8) add("Danni quasi tutti fisici: compreranno armatura.", "Penetrazione dal terzo oggetto, e colpite prima chi non si è ancora difeso.");
    if (phys <= 0.2) add("Danni quasi tutti magici: compreranno resistenza magica.", "Penetrazione magica dal terzo oggetto, e scontri presto, prima che la completino.");
    if (sum(team, "cc") <= 5) add("Pochi controlli: chi vuole scappare ci riesce.", "Cercate i due contro uno invece dei cinque contro cinque.");
    if (who.carry.has("X") && sum(who.peelers, "peel") <= 1) add(`${who.carry.name} resta senza protezione.`, `Flash solo in difesa, e ${(who.wall[0] || team.filter((c) => c !== who.carry).sort(by("cc"))[0]).name} non si allontana mai troppo.`);
    if (!who.clearers.length) add("Fate fatica a pulire le ondate.", "Non fatevi chiudere sotto torre: uscite a contestare prima che arrivino in cinque.");
    if (sum(team, "early") / team.length <= 1.7) add("I primi dieci minuti sono i vostri peggiori.", "Meglio cedere il primo drago che morire in tre per contenderlo.");
    if (sum(team, "late") / team.length <= 1.9) add("Con il passare del tempo pesate meno.", "Ogni scontro vinto deve diventare subito una torre o un drago.");
    return out.slice(0, 3);
  }

  /* ---------- analisi completa ---------- */

  function analyze(slots, champs) {
    const team = expand(slots, champs);
    if (!team.length) return null;
    const who = cast(team);
    const phys = damageSplit(slots, champs);
    const scores = styleScores(team, who);
    const possible = Object.keys(STYLES).filter((k) =>
      (k !== "engage" || who.starter) && (k !== "poke" || who.pokers.length) && (k !== "split" || who.splitters.length) && (k !== "dive" || who.divers.length > 1) && (k !== "pick" || who.catchers.length));
    const order = possible.sort((a, b) => scores[b] - scores[a]);
    const style = team.length < 3 ? null : { id: order[0], ...STYLES[order[0]](who) };
    const n = team.length;
    const avg = (key) => sum(team, key) / n;
    return {
      size: n,
      phys,
      style,
      // Il piano di riserva vale la pena di dirlo solo se e' davvero praticabile.
      second: style && scores[order[1]] >= scores[order[0]] * 0.75 ? STYLES[order[1]](who) : null,
      bars: {
        engage: clamp(((who.engagers[0]?.engage || 0) * 1.4 + (who.engagers[1]?.engage || 0) * 0.6) / 6, 0, 1),
        front: clamp(sum(team, "front") / 8, 0, 1),
        cc: clamp(sum(team, "cc") / 12, 0, 1),
        poke: clamp(sum(team, "poke") / 8, 0, 1),
        peel: clamp(sum(team, "peel") / 7, 0, 1),
      },
      curve: [avg("early"), avg("mid"), avg("late")],
      synergies: synergies(team),
      early: team.length < 3 ? [] : early(team, who),
      risks: risks(team, who, phys),
      jobs: team.map((c) => ({ role: c.role, id: c.id, name: c.name, tip: c.tip })),
      who,
      team,
    };
  }

  /* ---------- contro un'altra squadra ---------- */

  // Chi gioca dove, quando il client non lo dice: la disposizione piu' plausibile.
  function guessRoles(ids, champs) {
    const list = ids.filter(Boolean);
    let best = null;
    const fit = (id, role) => { const c = champs.get(id); return !c ? 0.5 : c.main.includes(role) ? 3 - c.main.indexOf(role) * 0.4 : c.flex.includes(role) ? 1 : 0; };
    const walk = (i, free, score, out) => {
      if (i === list.length) { if (!best || score > best.score) best = { score, out }; return; }
      for (const r of free) walk(i + 1, free.filter((x) => x !== r), score + fit(list[i], r), [...out, { role: r, id: list[i] }]);
    };
    walk(0, ROLES, 0, []);
    return best.out.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  }

  // Come rispondere a quello che hanno loro.
  function answers(us, them) {
    const o = us.who;
    const t = them.who;
    const out = [];
    const guard = o.peelers[0] || us.team.slice().sort(by("cc"))[0];
    if (t.starter?.engage >= 3) out.push({ ids: [t.starter.id], text: `${t.starter.name} cerca l'ingaggio: state larghi, e ${guard.name} tiene un controllo pronto per quel momento.` });
    if (t.divers.length >= 2) out.push({ ids: t.divers.slice(0, 2).map((c) => c.id), text: `${names(t.divers.slice(0, 2))} salteranno su ${o.carry.name}: niente giri in solitaria, e qualcuno sempre accanto.` });
    if (t.healers.length) out.push({ ids: t.healers.slice(0, 2).map((c) => c.id), text: `${names(t.healers.slice(0, 2))} ${verb(t.healers.slice(0, 2), "si basa", "si basano")} sulle cure: un oggetto con Ferita grave entro il minuto 15. Bastano 800 di oro.` });
    if (them.phys >= 0.72) out.push({ ids: [], text: "Sono quasi tutti danni fisici: armatura presto per chi sta davanti, stivali compresi." });
    if (them.phys <= 0.28) out.push({ ids: [], text: "Sono quasi tutti danni magici: resistenza magica presto per chi sta davanti, stivali compresi." });
    if (t.carry.has("X") && t.carry.late === 3 && t.carry.early <= 2) out.push({ ids: [t.carry.id], text: `${t.carry.name} cresce fino a decidere la partita: pressione in corsia da subito, e provate a chiudere presto.` });
    if (t.pokers.length >= 3) out.push({ ids: t.pokers.slice(0, 2).map((c) => c.id), text: "Vi colpiscono da lontano: non restate fermi davanti a loro. O si entra subito, o si va altrove." });
    if (t.splitters[0]?.split >= 3) out.push({ ids: [t.splitters[0].id], text: `${t.splitters[0].name} andrà in laterale: decidete prima chi ci va, uno solo, e gli altri quattro prendono qualcosa.` });
    if (t.killers.length >= 2) out.push({ ids: t.killers.slice(0, 2).map((c) => c.id), text: `Contro ${names(t.killers.slice(0, 2))} chi gira in solitaria non torna: ward e spostamenti in coppia.` });
    if (t.travellers.length >= 2) out.push({ ids: t.travellers.slice(0, 2).map((c) => c.id), text: `Dal 6 ${names(t.travellers.slice(0, 2))} possono comparire ovunque: chi non li vede in corsia lo pinga.` });
    if (t.tanks.length >= 2 && !o.shredders.length) out.push({ ids: t.tanks.slice(0, 2).map((c) => c.id), text: "Hanno due tank e pochi dei vostri li sciolgono: aggirateli e colpite chi sta dietro." });
    return out.slice(0, 4);
  }

  /*
   * Stima del vantaggio di draft. Guarda solo le due composizioni: non usa
   * partite vere, e per questo resta vicina al 50%. Ogni voce dice quanto pesa.
   */
  function estimate(us, them) {
    const factors = [];
    const add = (pts, text) => { if (Math.abs(pts) >= 0.5) factors.push({ pts: Math.round(pts * 10) / 10, text }); };
    const kind = (p) => (p > 0.5 ? "fisici" : "magici");
    const mono = (p) => { const m = Math.max(p, 1 - p); return m >= 0.88 ? 3 : m >= 0.76 ? 1.5 : 0; };
    add(-mono(us.phys), `I vostri danni sono quasi tutti ${kind(us.phys)}`);
    add(mono(them.phys), `I loro danni sono quasi tutti ${kind(them.phys)}`);
    if (us.size >= 4) { if (!us.who.wall.length) add(-2.5, "Non avete una prima linea"); if (!us.who.starter) add(-2, "Non avete chi inizia"); }
    if (them.size >= 4) { if (!them.who.wall.length) add(2.5, "Non hanno una prima linea"); if (!them.who.starter) add(2, "Non hanno chi inizia"); }
    // Con pochi campioni scelti il confronto dice poco: pesa in proporzione.
    const known = (us.size * them.size) / 25;
    const cc = (sum(us.team, "cc") / us.size - sum(them.team, "cc") / them.size) * 2.2 * known;
    add(clamp(cc, -2.5, 2.5), cc > 0 ? "Avete più controlli" : "Hanno più controlli");
    const combo = (sum(us.synergies, "w") / us.size - sum(them.synergies, "w") / them.size) * 0.9 * known;
    add(clamp(combo, -3, 3), combo > 0 ? "Le vostre abilità si combinano meglio" : "Le loro abilità si combinano meglio");
    const alone = (a, b) => a.who.carry.has("X") && sum(a.who.peelers, "peel") <= 2 && b.who.divers.length >= 2;
    if (alone(us, them)) add(-2, `${us.who.carry.name} ha poca protezione contro chi salta`);
    if (alone(them, us)) add(2, `${them.who.carry.name} ha poca protezione contro chi salta`);
    if (them.who.tanks.length >= 2 && !us.who.shredders.length) add(-1.5, "Pochi danni contro i loro tank");
    if (us.who.tanks.length >= 2 && them.size >= 4 && !them.who.shredders.length) add(1.5, "Hanno pochi danni contro i vostri tank");
    factors.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
    return {
      pct: Math.round(clamp(50 + sum(factors, "pts"), 38, 62)),
      factors,
      partial: us.size < 5 || them.size < 5,
    };
  }

  const api = { ROLES, analyze, estimate, answers, guessRoles, damageSplit, names };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloComp = api;
})(this);
