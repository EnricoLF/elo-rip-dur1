/*
 * La scheda di campioni e oggetti, dai dati ufficiali della patch in corso.
 *
 *   node tools/sync-knowledge.mjs [CARTELLA]
 *
 * Da Data Dragon: statistiche per livello, testi di abilita' e oggetti. Dai file del
 * gioco (CommunityDragon): come si mira ogni abilita', che controlli ha, e quanto un
 * campione dipende dagli attacchi. CARTELLA tiene da parte quello che si scarica.
 * Scrive js/knowledge.js. Quello che i testi non dicono sta in js/scout-notes.js.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const keep = process.argv[2];
const DD = "https://ddragon.leagueoflegends.com";
const CD = "https://raw.communitydragon.org/latest";

async function get(url, name) {
  const file = keep && join(keep, name);
  if (file && existsSync(file)) return JSON.parse(await readFile(file, "utf8"));
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const data = await res.json();
      if (file) await writeFile(file, JSON.stringify(data));
      return data;
    } catch (e) {
      if (n === 4) throw e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** n));
    }
  }
}
if (keep) await mkdir(keep, { recursive: true });
const [version] = await get(`${DD}/api/versions.json`, "versions.json");
const [en, it, items] = await Promise.all([
  get(`${DD}/cdn/${version}/data/en_US/championFull.json`, `cf_en-${version}.json`), get(`${DD}/cdn/${version}/data/it_IT/championFull.json`, `cf_it-${version}.json`),
  get(`${DD}/cdn/${version}/data/en_US/item.json`, `it_en-${version}.json`)]);
const plain = (s) => s.replace(/<br ?\/?>/g, " ").replace(/<[^>]+>/g, "");

/* ---------- campioni ---------- */

// Come si mira: t a bersaglio, s da schivare, a attorno a se' o su di se', b tutti e due
// i modi, m uno scatto che non blocca, quindi non un colpo da schivare.
const AIM = { Target: "t", Self: "a", SelfAoe: "a", TargetOrLocation: "b" };
/*
 * Che cosa fa un'abilita', dai testi e dalle etichette del gioco:
 *   d danni   c blocca (stordisce, solleva, immobilizza...)   x sopprime   h cura
 *   s scudo   v danni veri   p danni in base alla vita   i sparisce   u non si puo'
 *   colpire, o e' immune ai controlli   k ferma i proiettili
 */
const WHAT = [
  ["d", (t, g) => g.includes("Trait_DamageAbility") || /<(magic|physical|true)Damage>[^<]*(damage|\}\})/i.test(t)],
  ["c", (t, g) => g.some((x) => /ImmobilizingCC(Spell|Ability)$/.test(x) && !/Swaps/.test(x)) || /<status>[^<]*(stun|root|knock(s|ing|ed)? ?(up|back|away)|airborne|charm|fear|flee|taunt|suppress|asleep|polymorph|berserk|immobiliz)/i.test(t)],
  ["x", (t) => /<status>suppress/i.test(t)],
  ["h", (t, g) => g.includes("Trait_ActiveHeal") || /<healing>/i.test(t)],
  ["s", (t, g) => g.includes("Trait_Shield") || /<shield>/i.test(t)],
  ["v", (t) => /<trueDamage>/i.test(t)],
  ["p", (t) => /<(magic|physical|true)Damage>[^<]*(max|maximum|current|missing) health/i.test(t) || /(magic|physical|true)?\s*damage[^.]{0,60}(based on|equal to)[^.]{0,30}(target|enem)[^.]{0,20}(max|current|missing) health/i.test(plain(t))],
  ["i", (t, g) => g.some((x) => /Invisibility|Camouflage/.test(x)) || /becomes? <keywordStealth>|<keywordStealth>(Invisible|Camouflage)/i.test(t)],
  ["u", (t, g) => g.some((x) => /Untargetable|CCImmune|Trait_Immune|Parry/.test(x)) || /untargetable|invulnerab|crowd control immun|immun\w+ to (crowd control|disabl)|unstoppable/i.test(plain(t))],
  ["k", (t, g) => g.includes("Trait_ProjectileDestruction")],
];
const champs = {};
const ids = Object.keys(en.data).sort();
const job = async (id) => {
  const [a, b] = [en.data[id], it.data[id]];
  const low = id.toLowerCase();
  const [bin, card] = await Promise.all([get(`${CD}/game/data/characters/${low}/${low}.bin.json`, `bin-${version}-${low}.json`), get(`${CD}/plugins/rcp-be-lol-game-data/global/default/v1/champions/${a.key}.json`, `ch-${version}-${low}.json`)]);
  const spells = new Map(Object.entries(bin).filter(([, o]) => o?.__type === "SpellObject").map(([p, o]) => [p.split("/").pop().toLowerCase(), o.mSpell || {}]));
  const s = a.stats;
  const kit = [[a.passive.description, [], "", b.passive.name], ...a.spells.map((x, i) => {
    const m = spells.get(x.id.toLowerCase());
    if (!m) console.warn(`${id}: manca ${x.id} nei file del gioco`);
    const text = `${x.tooltip} ${x.description}`;
    const tags = m?.mSpellTags || [];
    const aim = AIM[m?.mTargetingTypeData?.__type || "Target"] || "s";
    const dash = aim === "s" && tags.includes("Trait_PlayerSelectedDashDirection") && !WHAT[1][1](text, tags);
    return [text, tags, dash ? "m" : aim, b.spells[i].name];
  })];
  champs[id] = {
    // vita, armatura, resistenza magica, attacco: base e per livello; velocita' d'attacco, % per livello; gittata
    s: [s.hp, s.hpperlevel, s.armor, s.armorperlevel, s.spellblock, s.spellblockperlevel, s.attackdamage, s.attackdamageperlevel, s.attackspeed, s.attackspeedperlevel, s.attackrange],
    // da 1, vive di attacchi base, a 10, vive di abilita'; tipo di danno secondo Riot
    style: card.tacticalInfo.style, dmg: { kPhysical: "A", kMagic: "P", kMixed: "M" }[card.tacticalInfo.damageType] || "",
    // passiva, Q, W, E, R: [nome, come si mira, cosa fa]
    kit: kit.map(([text, tags, aim, name]) => [name, aim, WHAT.filter(([, f]) => f(text, tags)).map(([k]) => k).join("")]),
  };
};
for (let i = 0; i < ids.length; i += 12) await Promise.all(ids.slice(i, i + 12).map(job));

/* ---------- oggetti ---------- */

const STAT = { "Attack Damage": "ad", "Ability Power": "ap", Health: "hp", Armor: "ar", "Magic Resist": "mr", "Attack Speed": "as", "Critical Strike Chance": "crit", Lethality: "let", "Armor Penetration": "arpen", "Magic Penetration": "mpen",
  "Life Steal": "ls", Omnivamp: "omni", Tenacity: "ten", "Ability Haste": "haste", "Move Speed": "ms", "Heal and Shield Power": "heal" };
/*
 * Gli effetti che contano per scegliere contro qualcuno:
 *   wounds Ferita grave   carve toglie armatura   melt toglie resistenza magica   fang toglie scudi
 *   veil blocca un'abilita'   stasis stasi   cleanse toglie i controlli   rebirth fa rinascere
 *   nocrit meno danni critici   noattack meno danni o velocita' agli attacchi   thorns punisce chi attacca
 *   giant danni in base alla vita   life scudo quando si sta per morire   bleed danni presi poco alla volta
 *   magicwall scudo contro la magia   sturdy meno effetto dei rallentamenti
 */
const DOES = { wounds: /% Wounds|Grievous/i, carve: /reduces the target's Armor/i, melt: /reduc\w+ their Magic Resist|take \d+% more magic damage/i, fang: /reduces Shields/i, veil: /Spell Shield/i, stasis: /Enter Stasis/i,
  cleanse: /Remove(s)? all crowd control/i, rebirth: /Upon taking lethal damage/i, nocrit: /less damage from Critical/i, noattack: /incoming damage from Attacks|Reduce the Attack Speed/i, thorns: /When struck by an Attack/i,
  giant: /current Health as bonus|max Health magic damage|based on their bonus Health/i, life: /would reduce your Health below 30% grants/i, bleed: /dealt to you over 3 seconds/i, magicwall: /magic shield|magic damage Shield|after taking magic damage/i, sturdy: /effectiveness of Slows/i };
const goods = {};
for (const [id, x] of Object.entries(items.data)) {
  if (+id >= 10000 || !x.maps["11"] || !x.gold.total) continue;
  const s = {};
  // Una statistica per riga: <attention>40</attention> Attack Damage.
  for (const line of (x.description.match(/<stats>(.*?)<\/stats>/s)?.[1] || "").split(/<br ?\/?>/)) {
    const [, n, pct, name] = plain(line).trim().match(/^([\d.]+)(%?) (.+)$/) || [];
    const key = STAT[name];
    // Vita e risorse in percentuale sono rigenerazione, non vita.
    if (key && !(pct && ["hp", "ar", "mr", "ad", "ap"].includes(key))) s[key === "mpen" && !pct ? "mflat" : key === "ms" && pct ? "msp" : key] = +n;
  }
  const f = Object.keys(DOES).filter((k) => DOES[k].test(plain(x.description)));
  if (Object.keys(s).length || f.length) goods[id] = f.length ? { ...s, f } : s;
}
const out = { version, champs: Object.fromEntries(ids.map((id) => [id, champs[id]])), items: goods };
await writeFile(join(root, "js/knowledge.js"), `// Generato da tools/sync-knowledge.mjs: non modificare a mano.\n(function (root) {\n  const S = ${JSON.stringify(out)};\n  if (typeof module !== "undefined") module.exports = S;\n  else root.EloKnowledge = S;\n})(this);\n`);
console.log(`Patch ${version}: ${ids.length} campioni, ${Object.keys(goods).length} oggetti, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
