/*
 * Ruoli dei campioni, curati a mano.
 * Formato: id Data Dragon | nome | danno | ruoli classici | ruoli alternativi
 *   danno: A = fisico, P = magico, H = misto
 *   ruoli: T = top, J = jungle, M = mid, B = adc, S = support
 * Se esce un campione che qui manca, l'app lo prende da Data Dragon e ne
 * deduce il ruolo dalla classe: aggiungere la riga serve solo a essere precisi.
 */
(function (root) {
  const TABLE = `
Aatrox|Aatrox|A|T|J
Ahri|Ahri|P|M|
Akali|Akali|P|MT|
Akshan|Akshan|A|M|TB
Alistar|Alistar|P|S|
Ambessa|Ambessa|A|T|JM
Amumu|Amumu|P|J|S
Anivia|Anivia|P|M|S
Annie|Annie|P|M|S
Aphelios|Aphelios|A|B|
Ashe|Ashe|A|BS|
AurelionSol|Aurelion Sol|P|M|T
Aurora|Aurora|P|MT|
Azir|Azir|P|M|T
Bard|Bard|P|S|
Belveth|Bel'Veth|A|J|T
Blitzcrank|Blitzcrank|P|S|
Brand|Brand|P|SJ|MB
Braum|Braum|P|S|
Briar|Briar|A|J|T
Caitlyn|Caitlyn|A|B|
Camille|Camille|A|T|JS
Cassiopeia|Cassiopeia|P|M|TB
Chogath|Cho'Gath|P|T|MJS
Corki|Corki|H|M|B
Darius|Darius|A|T|J
Diana|Diana|P|JM|
DrMundo|Dr. Mundo|H|T|J
Draven|Draven|A|B|
Ekko|Ekko|P|JM|
Elise|Elise|P|J|S
Evelynn|Evelynn|P|J|
Ezreal|Ezreal|H|B|M
Fiddlesticks|Fiddlesticks|P|J|S
Fiora|Fiora|A|T|
Fizz|Fizz|P|M|
Galio|Galio|P|M|ST
Gangplank|Gangplank|A|T|M
Garen|Garen|A|T|M
Gnar|Gnar|A|T|
Gragas|Gragas|P|TJ|MS
Graves|Graves|A|J|TM
Gwen|Gwen|P|T|J
Hecarim|Hecarim|A|J|T
Heimerdinger|Heimerdinger|P|TM|SB
Hwei|Hwei|P|M|S
Illaoi|Illaoi|A|T|
Irelia|Irelia|A|TM|
Ivern|Ivern|P|J|S
Janna|Janna|P|S|
JarvanIV|Jarvan IV|A|J|TS
Jax|Jax|A|TJ|
Jayce|Jayce|A|TM|J
Jhin|Jhin|A|B|S
Jinx|Jinx|A|B|
KSante|K'Sante|A|T|
Kaisa|Kai'Sa|H|B|
Kalista|Kalista|A|B|T
Karma|Karma|P|S|MT
Karthus|Karthus|P|J|BM
Kassadin|Kassadin|P|M|T
Katarina|Katarina|P|M|
Kayle|Kayle|P|T|M
Kayn|Kayn|A|J|
Kennen|Kennen|P|T|S
Khazix|Kha'Zix|A|J|
Kindred|Kindred|A|J|
Kled|Kled|A|T|M
KogMaw|Kog'Maw|H|B|M
Leblanc|LeBlanc|P|M|S
LeeSin|Lee Sin|A|J|TS
Leona|Leona|P|S|
Lillia|Lillia|P|J|T
Lissandra|Lissandra|P|M|T
Locke|Locke|P|TM|J
Lucian|Lucian|A|B|MT
Lulu|Lulu|P|S|
Lux|Lux|P|SM|
Malphite|Malphite|P|T|MSJ
Malzahar|Malzahar|P|M|S
Maokai|Maokai|P|ST|J
MasterYi|Master Yi|A|J|
Mel|Mel|P|M|SB
Milio|Milio|P|S|
MissFortune|Miss Fortune|A|B|S
MonkeyKing|Wukong|A|JT|
Mordekaiser|Mordekaiser|P|T|J
Morgana|Morgana|P|S|JM
Naafiri|Naafiri|A|MJ|
Nami|Nami|P|S|
Nasus|Nasus|A|T|MJ
Nautilus|Nautilus|P|S|JT
Neeko|Neeko|P|MS|T
Nidalee|Nidalee|P|J|
Nilah|Nilah|A|B|
Nocturne|Nocturne|A|J|TM
Nunu|Nunu e Willump|P|J|
Olaf|Olaf|A|T|J
Orianna|Orianna|P|M|
Ornn|Ornn|P|T|S
Pantheon|Pantheon|A|STJ|M
Poppy|Poppy|A|TJS|
Pyke|Pyke|A|S|M
Qiyana|Qiyana|A|MJ|
Quinn|Quinn|A|T|MB
Rakan|Rakan|P|S|
Rammus|Rammus|P|J|T
RekSai|Rek'Sai|A|J|T
Rell|Rell|P|S|J
Renata|Renata Glasc|P|S|
Renekton|Renekton|A|T|M
Rengar|Rengar|A|J|T
Riven|Riven|A|T|
Rumble|Rumble|P|T|MJS
Ryze|Ryze|P|M|T
Samira|Samira|A|B|
Sejuani|Sejuani|P|J|T
Senna|Senna|A|SB|
Seraphine|Seraphine|P|S|BM
Sett|Sett|A|T|SJ
Shaco|Shaco|H|J|S
Shen|Shen|H|T|SJ
Shyvana|Shyvana|P|J|T
Singed|Singed|P|T|MS
Sion|Sion|A|T|MJS
Sivir|Sivir|A|B|
Skarner|Skarner|H|J|T
Smolder|Smolder|H|B|MT
Sona|Sona|P|S|
Soraka|Soraka|P|S|
Swain|Swain|P|SM|BT
Sylas|Sylas|P|MJ|T
Syndra|Syndra|P|M|B
TahmKench|Tahm Kench|P|TS|
Taliyah|Taliyah|P|MJ|
Talon|Talon|A|MJ|
Taric|Taric|P|S|
Teemo|Teemo|P|T|JSM
Thresh|Thresh|P|S|
Tristana|Tristana|A|B|M
Trundle|Trundle|A|JT|S
Tryndamere|Tryndamere|A|T|MJ
TwistedFate|Twisted Fate|P|M|TB
Twitch|Twitch|A|B|SJ
Udyr|Udyr|H|JT|
Urgot|Urgot|A|T|
Varus|Varus|A|B|MT
Vayne|Vayne|A|B|T
Veigar|Veigar|P|M|BS
Velkoz|Vel'Koz|P|SM|
Vex|Vex|P|M|
Vi|Vi|A|J|T
Viego|Viego|A|J|TM
Viktor|Viktor|P|M|
Vladimir|Vladimir|P|MT|
Volibear|Volibear|P|TJ|
Warwick|Warwick|H|JT|
Xayah|Xayah|A|B|
Xerath|Xerath|P|SM|
XinZhao|Xin Zhao|A|J|TS
Yasuo|Yasuo|A|M|TB
Yone|Yone|A|MT|
Yorick|Yorick|A|T|J
Yunara|Yunara|A|B|
Yuumi|Yuumi|P|S|
Zaahen|Zaahen|A|T|J
Zac|Zac|P|J|TS
Zed|Zed|A|M|J
Zeri|Zeri|A|B|
Ziggs|Ziggs|P|BM|
Zilean|Zilean|P|S|M
Zoe|Zoe|P|M|S
Zyra|Zyra|P|S|J`;

  const LETTER = { T: "top", J: "jungle", M: "mid", B: "adc", S: "support" };
  const decode = (s) => [...s].map((c) => LETTER[c]);

  const CHAMPIONS = TABLE.trim().split("\n").map((line) => {
    const [id, name, dmg, main, flex] = line.split("|");
    return { id, name, dmg, main: decode(main), flex: decode(flex || "") };
  });

  // Ruolo plausibile per un campione nuovo, a partire dalle classi di Riot.
  function inferRoles(tags) {
    const byTag = { Marksman: "adc", Support: "support", Mage: "mid", Assassin: "mid", Fighter: "top", Tank: "top" };
    const roles = [...new Set((tags || []).map((t) => byTag[t]).filter(Boolean))];
    return { main: roles.slice(0, 1), flex: roles.slice(1) };
  }

  const api = { CHAMPIONS, inferRoles };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloChampions = api;
})(this);
