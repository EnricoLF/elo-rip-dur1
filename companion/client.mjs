/*
 * Quello che si chiede al client di League of Legends oltre alla selezione:
 * mettere una pagina di rune e un set di oggetti, solo quando chi gioca preme il
 * bottone, e leggere le ultime partite di chi e' in campo.
 *
 * Tocca solo le pagine e i set che ha creato lui, riconosciuti dal nome che
 * comincia con MINE. Chi ha scelto di nascondere il proprio nome non si cerca.
 */
import { randomUUID } from "node:crypto";
import https from "node:https";

export const MINE = "Elo Rip:";
// Client e gioco usano un certificato fatto in casa da Riot, che i browser e
// Node non riconoscono: si accetta solo perche' la richiesta resta su 127.0.0.1.
const agent = new https.Agent({ keepAlive: true, rejectUnauthorized: false });

export function call(port, path, password, { method = "GET", body, timeout = 2500 } = {}) {
  return new Promise((resolve, reject) => {
    const text = body === undefined ? null : JSON.stringify(body);
    const req = https.request({
      host: "127.0.0.1", port, path, method, agent, timeout,
      headers: { accept: "application/json", ...(text === null ? {} : { "content-type": "application/json", "content-length": Buffer.byteLength(text) }),
        ...(password ? { authorization: "Basic " + Buffer.from("riot:" + password).toString("base64") } : {}) },
    }, (res) => {
      let out = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { out += d; });
      res.on("end", () => {
        if (res.statusCode < 200 || res.statusCode > 299) return reject(Object.assign(new Error(String(res.statusCode)), { status: res.statusCode, text: out.slice(0, 500) }));
        try { resolve(out ? JSON.parse(out) : null); } catch (e) { if (method === "GET") reject(e); else resolve(null); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end(text ?? undefined);
  });
}

/* ---------- quello che arriva dalla pagina si controlla sempre ---------- */

const clean = (v, max) => String(v ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, max);
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const bad = () => { throw Object.assign(new Error("richiesta non valida"), { bad: true }); };

export function runePage({ title, primary, sub, perks } = {}) {
  if (![primary, sub].every((n) => whole(n, 8000, 8900)) || primary === sub || !Array.isArray(perks) || perks.length !== 9 || !perks.every((n) => whole(n, 5000, 9999))) bad();
  return { name: `${MINE} ${clean(title, 24)}`, primaryStyleId: primary, subStyleId: sub, selectedPerkIds: perks, current: true };
}
export function itemSet({ title, champ, blocks } = {}) {
  const list = (Array.isArray(blocks) ? blocks : []).slice(0, 12).map((b) => ({ type: clean(b?.type, 60), items: (Array.isArray(b?.items) ? b.items : []).filter((n) => whole(n, 1000, 999999)).slice(0, 12) })).filter((b) => b.type && b.items.length);
  if (!whole(champ, 1, 9999) || !list.length) bad();
  return {
    title: `${MINE} ${clean(title, 40)}`, type: "custom", map: "any", mode: "any", uid: randomUUID(), startedFrom: "blank", sortrank: 0,
    associatedChampions: [champ], associatedMaps: [11], preferredItemSlots: [],
    blocks: list.map((b) => ({ type: b.type, hideIfSummonerSpell: "", showIfSummonerSpell: "", items: b.items.map((n) => ({ id: String(n), count: 1 })) })),
  };
}

/* ---------- le ultime partite, senza nomi ---------- */

const LANE = { TOP: "top", JUNGLE: "jungle", MIDDLE: "mid", MID: "mid", BOTTOM: "adc" };
export function trimMatch(m, puuid) {
  // Di solito c'e' solo chi si e' chiesto; se ci sono tutti si cerca il suo posto.
  const id = (m.participantIdentities || []).find((x) => x.player?.puuid === puuid)?.participantId;
  const p = (m.participants || []).find((x) => x.participantId === id) || (m.participants?.length === 1 ? m.participants[0] : null);
  const s = p?.stats;
  if (!s || m.mapId !== 11 || !(m.gameDuration >= 300) || s.gameEndedInEarlySurrender) return null;
  const lane = p.timeline || {};
  const role = [p.spell1Id, p.spell2Id].includes(11) ? "jungle" : /SUPPORT/.test(lane.role) ? "support" : LANE[lane.lane] || "";
  return { champ: p.championId, win: !!s.win, k: s.kills || 0, d: s.deaths || 0, a: s.assists || 0, cs: (s.totalMinionsKilled || 0) + (s.neutralMinionsKilled || 0), min: Math.round(m.gameDuration / 6) / 10,
    role, vision: s.visionScore || 0, objectives: s.damageDealtToObjectives || 0, damage: s.totalDamageDealtToChampions || 0, at: m.gameCreation || 0, queue: m.queueId || 0 };
}
export function trimRank(r) {
  const q = (type) => {
    const x = r?.queueMap?.[type] || (r?.queues || []).find((y) => y.queueType === type);
    return x?.tier && !/^(NONE|UNRANKED)?$/.test(x.tier) ? { tier: x.tier, division: /^(I|II|III|IV)$/.test(x.division) ? x.division : "", lp: x.leaguePoints || 0, wins: x.wins || 0, losses: x.losses || 0 } : null;
  };
  return { solo: q("RANKED_SOLO_5x5"), flex: q("RANKED_FLEX_SR") };
}

/* ---------- il client ---------- */

// login(): { port, password } del client aperto, oppure null.
export function desk(login) {
  let seen = { key: "", players: new Map() };
  const lcu = async (path, options) => {
    const l = await login();
    if (!l) throw Object.assign(new Error("client chiuso"), { shut: true });
    return call(l.port, path, l.password, options);
  };
  const me = () => lcu("/lol-summoner/v1/current-summoner");

  async function runes(ask) {
    const page = runePage(ask);
    for (const p of (await lcu("/lol-perks/v1/pages")) || []) {
      if (String(p.name).startsWith(MINE) && p.isDeletable !== false && Number.isInteger(p.id)) await lcu(`/lol-perks/v1/pages/${p.id}`, { method: "DELETE" });
    }
    try { await lcu("/lol-perks/v1/pages", { method: "POST", body: page }); } catch (e) {
      if (e.status >= 400 && e.status < 500) return { ok: false, why: /max/i.test(e.text) ? "piene" : "rifiutata" };
      throw e;
    }
    return { ok: true };
  }
  async function items(ask) {
    const set = itemSet(ask);
    const { summonerId, accountId } = await me();
    const path = `/lol-item-sets/v1/item-sets/${encodeURIComponent(summonerId)}/sets`;
    const now = await lcu(path);
    // Senza la lista di adesso non si scrive: si cancellerebbero i set di chi gioca.
    if (!Array.isArray(now?.itemSets)) return { ok: false, why: "rifiutata" };
    const mine = (s) => String(s.title).startsWith(MINE);
    const others = now.itemSets.filter((s) => !mine(s));
    const old = now.itemSets.filter((s) => mine(s) && !s.associatedChampions?.includes(set.associatedChampions[0])).slice(-9);
    await lcu(path, { method: "PUT", body: { accountId: now.accountId ?? accountId, timestamp: Date.now(), itemSets: [...others, ...old, set] } });
    return { ok: true };
  }

  // Grado e ultime partite di uno. Se una delle due letture non riesce resta vuota.
  async function card(puuid, last = 20) {
    const id = encodeURIComponent(puuid);
    const [rank, list] = await Promise.all([
      lcu(`/lol-ranked/v1/ranked-stats/${id}`, { timeout: 8000 }).then(trimRank, () => null),
      lcu(`/lol-match-history/v1/products/lol/${id}/matches?begIndex=0&endIndex=${last - 1}`, { timeout: 8000 }).then((m) => m?.games?.games || [], () => null),
    ]);
    return { rank, games: list && list.map((m) => trimMatch(m, puuid)).filter(Boolean).sort((a, b) => b.at - a.at) };
  }

  // Chi c'e' in campo: nella selezione solo i vostri, dal caricamento tutti e dieci.
  async function people() {
    const phase = await lcu("/lol-gameflow/v1/gameflow-phase");
    const shown = (p) => p?.puuid && !/^[0-]+$/.test(p.puuid) && !/^HIDDEN$/i.test(p.nameVisibilityType || "");
    const row = (side) => (p) => ({ side, puuid: p.puuid, champ: p.championId || 0, cell: p.cellId ?? -1 });
    if (phase === "ChampSelect") {
      const s = await lcu("/lol-champ-select/v1/session");
      return { key: "selezione", list: (s.myTeam || []).filter(shown).map(row("us")) };
    }
    if (!/^(GameStart|InProgress|Reconnect)$/.test(phase)) return { key: "", list: [] };
    const { gameData: g } = await lcu("/lol-gameflow/v1/session");
    const { puuid } = await me();
    const [one, two] = [g?.teamOne || [], g?.teamTwo || []];
    const ours = two.some((p) => p.puuid === puuid) ? [two, one] : [one, two];
    return { key: `partita ${g?.gameId}`, list: [...ours[0].filter(shown).map(row("us")), ...ours[1].filter(shown).map(row("them"))] };
  }
  /*
   * Uno alla volta e una volta sola per partita: il client gira ogni domanda ai
   * server di Riot. Alla pagina non arrivano ne' nomi ne' identificativi.
   */
  async function roster() {
    const { key, list } = await people();
    if (key !== seen.key) seen = { key, players: new Map() };
    const mine = seen;
    for (const p of list) if (!mine.players.has(p.puuid)) {
      mine.players.set(p.puuid, await card(p.puuid));
      break;
    }
    const known = list.filter((p) => mine.players.has(p.puuid));
    return { key, all: list.length, done: known.length === list.length, players: known.map((p) => ({ side: p.side, champ: p.champ, cell: p.cell, ...mine.players.get(p.puuid) })) };
  }

  async function find({ name } = {}) {
    const text = clean(name, 40);
    const [game, tag] = text.split("#").map((t) => t?.trim());
    if (!game || !tag) return { ok: false, why: "nome" };
    let id = "";
    try { id = (await lcu(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(game)}&tagLine=${encodeURIComponent(tag)}`, { timeout: 8000 }))?.puuid || ""; } catch (e) { if (e.shut) throw e; }
    if (!id) try { id = (await lcu(`/lol-summoner/v1/summoners?name=${encodeURIComponent(`${game}#${tag}`)}`, { timeout: 8000 }))?.puuid || ""; } catch (e) { if (e.shut) throw e; }
    if (!id) return { ok: false, why: "nessuno" };
    return { ok: true, name: `${game}#${tag}`, ...(await card(id, 40)) };
  }
  // Il proprio grado, per la linea dei punti lega.
  const mine = async () => ({ ok: true, ...(await card((await me()).puuid, 40)) });

  const can = { runes, items, roster, find, me: mine };
  return async function ask(body) {
    if (!Object.hasOwn(can, body?.do)) bad();
    try { return await can[body.do](body); } catch (e) {
      if (e.bad) throw e;
      return { ok: false, why: e.shut || e.code === "ECONNREFUSED" ? "chiuso" : "errore" };
    }
  };
}
