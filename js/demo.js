/*
 * Una partita finta, nello stesso formato che manda companion/server.mjs.
 * Serve a vedere la parte dal vivo senza il client, e a provarla nei test.
 */
(function (root) {
  const ROLES = ["top", "jungle", "mid", "adc", "support"];
  const POSITION = { top: "TOP", jungle: "JUNGLE", mid: "MIDDLE", adc: "BOTTOM", support: "UTILITY" };

  // Una riga per momento: minuto, statistiche per ruolo [uccisioni, morti, assist, minion, livello].
  const STORY = [
    { t: 252, us: [[0, 0, 0, 31, 4], [0, 0, 1, 32, 4], [1, 0, 0, 34, 5], [0, 1, 0, 28, 3], [0, 0, 0, 4, 3]],
      them: [[0, 0, 0, 30, 4], [0, 0, 1, 29, 4], [0, 1, 0, 33, 5], [1, 0, 0, 33, 4], [0, 0, 1, 3, 3]], gold: 640 },
    { t: 612, us: [[1, 2, 0, 74, 8], [1, 2, 2, 71, 7], [1, 3, 1, 70, 7], [1, 2, 0, 71, 7], [0, 2, 2, 12, 6]],
      them: [[2, 1, 1, 79, 9], [2, 1, 4, 74, 8], [6, 1, 0, 88, 9], [1, 1, 1, 80, 8], [0, 0, 5, 9, 7]], gold: 1720, dragons: ["them"], towers: ["them"] },
    { t: 1010, us: [[2, 3, 2, 121, 11], [2, 4, 5, 112, 10], [3, 4, 3, 128, 11], [4, 3, 1, 133, 10], [0, 4, 7, 21, 9]],
      them: [[3, 2, 3, 128, 12], [3, 3, 7, 117, 11], [9, 2, 2, 149, 13], [3, 3, 3, 139, 11], [0, 1, 11, 16, 10]], gold: 900, dragons: ["them", "them"], towers: ["them", "them", "us"], theirItems: true },
    { t: 1262, us: [[4, 3, 6, 158, 14], [4, 4, 10, 144, 13], [6, 4, 7, 171, 14], [9, 3, 5, 184, 13], [1, 5, 16, 28, 12]],
      them: [[3, 5, 4, 156, 14], [3, 5, 8, 140, 13], [9, 4, 3, 180, 14], [4, 5, 4, 169, 12], [0, 4, 13, 20, 11]],
      gold: 1100, dragons: ["them", "them", "us"], towers: ["them", "them", "us", "us"], down: { them: { jungle: 27, mid: 29, adc: 24 } }, theirItems: true, wounds: true },
    { t: 1395, us: [[4, 4, 7, 171, 15], [5, 4, 12, 151, 14], [7, 4, 9, 188, 15], [11, 3, 6, 203, 15], [1, 5, 20, 31, 13]],
      them: [[4, 6, 4, 170, 15], [3, 6, 9, 149, 14], [9, 6, 3, 192, 15], [4, 6, 4, 181, 13], [0, 5, 13, 22, 12]],
      gold: 700, dragons: ["them", "them", "us", "us"], baron: ["us", 1301], towers: ["them", "them", "us", "us", "us", "us"], theirItems: true, wounds: true },
    { t: 1868, us: [[6, 5, 10, 226, 17], [6, 5, 17, 193, 16], [9, 5, 14, 247, 17], [15, 4, 10, 268, 17], [1, 7, 29, 40, 15]],
      them: [[5, 8, 6, 221, 17], [4, 8, 12, 187, 15], [11, 8, 5, 243, 17], [6, 9, 6, 231, 15], [0, 7, 18, 27, 14]],
      gold: 1300, dragons: ["them", "them", "us", "us", "us"], baron: ["us", 1301], towers: ["them", "them", "them", "us", "us", "us", "us", "us", "us"], inhib: "them", theirItems: true, wounds: true },
    { t: 2014, us: [[7, 5, 13, 238, 18], [7, 5, 21, 203, 17], [11, 5, 17, 262, 18], [18, 4, 13, 287, 18], [2, 7, 36, 42, 16]],
      them: [[5, 10, 6, 230, 17], [4, 10, 12, 193, 16], [11, 10, 5, 252, 17], [6, 11, 6, 240, 16], [0, 8, 18, 28, 14]],
      gold: 400, dragons: ["them", "them", "us", "us", "us", "us"], towers: ["them", "them", "them", "us", "us", "us", "us", "us", "us"], baron: ["us", 1301], down: { them: { top: 41, jungle: 40, mid: 44, adc: 42 } }, inhib: "them", theirItems: true, wounds: true, end: "Win" },
  ];

  const SHOP = typeof module !== "undefined" ? require("./shop.js") : root.EloShop;

  // Quello che uno avrebbe comprato fin li', seguendo la strada consigliata.
  function kit(slot, foes, minute, champs) {
    const p = SHOP.path({ id: slot.id, role: slot.role, foes: foes.map((f) => ({ ...f, dmg: champs.get(f.id)?.dmg })) });
    if (!p) return [];
    const done = p.steps.filter((s) => s.minute + 1 <= minute).map((s) => s.id);
    return [...(p.start && minute < 14 ? [p.start.id] : []), ...(p.boots && minute > 13 ? [p.boots.id] : []), ...done].map((itemID) => ({ itemID }));
  }

  function gameFrame(m, us, them, champs) {
    const row = (side) => (slot, i) => {
      const [kills, deaths, assists, creepScore, level] = m[side][ROLES.indexOf(slot.role)];
      const back = m.down?.[side]?.[slot.role] || 0;
      const items = [...kit(slot, side === "us" ? them : us, m.t / 60, champs), ...(side === "them" && m.theirItems && i < 3 ? [{ itemID: 3143 }] : side === "us" && m.wounds && i === 0 ? [{ itemID: 3123 }] : [])];
      const name = `${side}-${slot.role}`;
      return {
        championName: champs.get(slot.id)?.name || slot.id, rawChampionName: `game_character_displayname_${slot.id}`,
        riotId: `${name}#EUW`, riotIdGameName: name, summonerName: `${name}#EUW`, team: side === "us" ? "ORDER" : "CHAOS",
        position: POSITION[slot.role], level, isDead: back > 0, respawnTimer: back, scores: { kills, deaths, assists, creepScore, wardScore: 0 }, items,
      };
    };
    const Events = [{ EventName: "GameStart", EventTime: 0 }];
    // Il loro jungler si fa vedere in top poco prima del primo momento.
    Events.push({ EventName: "ChampionKill", KillerName: "them-adc", VictimName: "us-adc", Assisters: [], EventTime: 214 });
    Events.push({ EventName: "ChampionKill", KillerName: "us-mid", VictimName: "them-mid", Assisters: [], EventTime: 236 });
    if (m.t > 600) Events.push({ EventName: "ChampionKill", KillerName: "them-jungle", VictimName: "us-top", Assisters: ["them-top"], EventTime: 596 });
    (m.dragons || []).forEach((s, i) => Events.push({ EventName: "DragonKill", DragonType: "Fire", KillerName: `${s}-jungle`, EventTime: 330 + i * 330 }));
    (m.towers || []).forEach((s, i) => Events.push({ EventName: "TurretKilled", TurretKilled: `Turret_T${s === "us" ? "Chaos" : "Order"}_L${i % 3}_P2_${100 + i}`, KillerName: `${s}-adc`, EventTime: 500 + i * 60 }));
    if (m.baron) Events.push({ EventName: "BaronKill", KillerName: `${m.baron[0]}-jungle`, EventTime: m.baron[1] });
    if (m.inhib) Events.push({ EventName: "InhibKilled", InhibKilled: `Barracks_T${m.inhib === "them" ? "Chaos" : "Order"}_L1`, KillerName: "us-adc", EventTime: m.t - 60 });
    if (m.end) Events.push({ EventName: "GameEnd", Result: m.end, EventTime: m.t });
    return {
      activePlayer: { riotId: "us-mid#EUW", riotIdGameName: "us-mid", summonerName: "us-mid#EUW", currentGold: m.gold, level: m.us[2][4] },
      allPlayers: [...us.map(row("us")), ...them.map(row("them"))],
      events: { Events: Events.sort((a, b) => a.EventTime - b.EventTime).map((e, i) => ({ EventID: i, ...e })) },
      gameData: { gameMode: "CLASSIC", gameTime: m.t, mapName: "Map11", mapNumber: 11, mapTerrain: "Default" },
    };
  }

  /*
   * us, them: cinque { role, id, name }. `keyOf` passa dall'id al numero.
   * Restituisce una lista di { ms, state }.
   */
  function script({ us, them, champs, keyOf, bans }) {
    const frames = [];
    const banned = { us: [], them: [] };
    const seat = (s, i, team) => ({ cell: i + (team === "them" ? 5 : 0), role: team === "us" ? s.role : "", champ: 0, locked: false, name: s.name || "" });
    const table = { us: us.map((s, i) => seat(s, i, "us")), them: them.map((s, i) => seat(s, i, "them")) };
    const shot = (ms, stage, turn = []) => frames.push({ ms, state: { client: true, phase: "ChampSelect", game: null,
      select: JSON.parse(JSON.stringify({ me: 2, stage, us: table.us, them: table.them, bans: banned, turn })) } });
    shot(1800, "BAN_PICK", [{ cell: 2, type: "ban", champ: 0 }]);
    bans.forEach((id, i) => { banned[i % 2 ? "them" : "us"].push(keyOf(id)); });
    shot(1500, "BAN_PICK");
    for (const [team, i] of [["us", 0], ["them", 0], ["them", 1], ["us", 1], ["us", 2], ["them", 2], ["them", 3], ["us", 3], ["us", 4], ["them", 4]]) {
      const cell = table[team][i].cell;
      if (team === "us") shot(1500, "BAN_PICK", [{ cell, type: "pick", champ: 0 }]);
      table[team][i].champ = keyOf((team === "us" ? us : them)[i].id);
      table[team][i].locked = true;
      shot(team === "us" ? 500 : 1100, "BAN_PICK");
    }
    shot(9000, "FINALIZATION");
    for (const m of STORY) frames.push({ ms: 9000, state: { client: true, phase: "InProgress", select: null, game: gameFrame(m, us, them, champs) } });
    return frames;
  }

  const api = { script };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloDemo = api;
})(this);
