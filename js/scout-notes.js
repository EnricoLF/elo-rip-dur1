/*
 * Quello che i testi ufficiali non dicono in numeri, curato a mano e confrontato con
 * cosa comprano i giocatori forti contro ogni campione (tests/counter.test.js).
 *
 *   ATTACKS  quanto del suo danno passa dagli attacchi base, da 0 a 3
 *   HEALS    quanto cura se' o i suoi, da 0 a 3
 *   SHIELDS  quanto contano i suoi scudi, da 0 a 3
 *   STASIS   abilita' che la stasi annulla, perche' il danno arriva dopo
 *   CLEANSE  controlli lunghi che vale la pena togliersi (le soppressioni si', i lanci in aria no)
 *   AIM      come si mira davvero, dove i file del gioco non bastano: t a bersaglio, s da
 *            schivare, a attorno a lui, m scatto
 *   TRICKS   la passiva, se cambia uno scontro
 * Chi non c'e' vale 0.
 */
(function (root) {
  const table = (levels) => Object.fromEntries(levels.flatMap((names, i) => names.split(" ").filter(Boolean).map((id) => [id, i + 1])));
  const ATTACKS = table([
    "Ambessa Azir Darius Diana DrMundo Ezreal Garen Illaoi Jayce KSante Kennen MonkeyKing Rengar Renekton Riven Shen Shyvana Skarner Smolder Vi",
    "Akshan Camille Corki Fiora Gnar Gwen Jhin Kaisa Kled Lucian MissFortune Nasus RekSai Samira Senna Sett Teemo Udyr Urgot Varus Volibear Warwick Yorick Zaahen Zeri",
    "Aphelios Ashe Belveth Briar Caitlyn Draven Graves Irelia Jax Jinx Kalista Kayle Kindred KogMaw MasterYi Nilah Nocturne Olaf Quinn Sivir Tristana Trundle Tryndamere Twitch Vayne Viego Xayah XinZhao Yasuo Yone Yunara",
  ]);
  const HEALS = table([
    "Alistar Bard Belveth Camille Cassiopeia Chogath Darius Evelynn Gangplank Gwen Janna Karma Kayle Khazix Lillia Locke Mordekaiser Morgana Naafiri Nidalee Nilah Rakan RekSai Renekton Samira Singed Tryndamere Udyr Yorick",
    "Ambessa Fiora Hecarim Illaoi Irelia Kayn Maokai MasterYi Milio Nami Nasus Olaf Senna Seraphine Sona Sylas TahmKench Taric Trundle Viego Volibear XinZhao Zaahen Zac",
    "Aatrox Briar DrMundo Fiddlesticks Soraka Swain Vladimir Warwick Yuumi",
  ]);
  const SHIELDS = table([
    "Annie Azir Ekko Garen Hwei JarvanIV KSante Kassadin LeeSin Malphite Morgana Nunu Poppy Rakan Renata Senna Shyvana Skarner Taric Thresh Vex Viktor",
    "Ambessa Camille Diana Lulu Lux Milio Nautilus Orianna Riven Rumble Seraphine Shen Sion Sona TahmKench Udyr Urgot Vi Volibear Yasuo Yone Yuumi",
    "Ivern Janna Karma Mordekaiser Sett",
  ]);
  const STASIS = { Zed: 4, Karthus: 4, Fizz: 4, Vladimir: 4, Caitlyn: 4 };
  const CLEANSE = { Malzahar: 4, Warwick: 4, Skarner: 4, Urgot: 4, Morgana: 1, Ashe: 4, Lissandra: 4, Leona: 4 };

  const AIM = {
    Akshan: { E: "m" }, Ambessa: { E: "a" }, Belveth: { R: "a" }, Hwei: { Q: "s", E: "s" }, Illaoi: { R: "a" }, Ivern: { E: "a" }, Kalista: { W: "a" }, Katarina: { E: "t" }, Kayle: { R: "a" }, Kindred: { E: "t" },
    Lulu: { R: "a" }, Mordekaiser: { R: "t" }, Morgana: { E: "a" }, Nami: { E: "a" }, Nocturne: { R: "t" }, Orianna: { E: "a" }, Rell: { E: "a" }, Shaco: { R: "a" }, TahmKench: { R: "t" }, TwistedFate: { W: "t" },
    Warwick: { Q: "t" }, XinZhao: { E: "t" }, Yasuo: { R: "t" }, Yorick: { R: "a" },
  };
  // Le passive che cambiano uno scontro, in poche parole, dai testi ufficiali.
  const TRICKS = {
    Aatrox: "ogni tanto un attacco lo cura in base alla tua vita", Amumu: "chi tocca prende danni veri in più da ogni danno magico", Anivia: "da morta diventa un uovo e può rinascere", Annie: "dopo quattro abilità la successiva stordisce",
    Ashe: "ogni attacco rallenta", Blitzcrank: "a poca vita ha uno scudo", Brand: "alla terza abilità esplode il fuoco addosso", Braum: "dopo quattro colpi suoi o dei suoi sei stordito", Briar: "più è ferita, più si cura",
    Caitlyn: "ogni pochi attacchi ne ha uno molto forte", Camille: "attaccando ottiene uno scudo contro il tuo tipo di danno", Darius: "a cinque sanguinamenti fa molti più danni", Diana: "ogni terzo attacco colpisce ad area", DrMundo: "il primo controllo non lo ferma",
    Ekko: "il terzo colpo fa danni in più", Evelynn: "dal livello 6 si avvicina senza farsi vedere", Fiora: "colpire il punto debole la cura", Garen: "se non lo colpisci si rigenera", Gnar: "a rabbia piena diventa grande e resistente",
    Irelia: "a cariche piene attacca molto più in fretta", Jax: "più attacca, più va veloce", Jhin: "il quarto colpo è il più forte", Karthus: "da morto lancia ancora abilità", Kassadin: "subisce meno danni magici", Kayle: "dal livello 11 cresce tanto",
    Khazix: "fa più danni a chi è da solo", Kled: "a terra è debole, ma può risalire in sella", KogMaw: "da morto esplode con danni veri", Malphite: "ha uno scudo che torna se non lo colpisci", Malzahar: "blocca il primo controllo: togligli prima lo scudo",
    MonkeyKing: "più combatte, più è resistente", Mordekaiser: "dopo tre colpi ha attorno danni continui", Nasus: "ha rubavita e più va avanti più è forte", Nautilus: "il primo attacco ti blocca", Olaf: "più è ferito, più attacca e si cura",
    Rammus: "più armatura ha, più danni fa", Rell: "ti ruba armatura e resistenza magica", Rengar: "salta addosso dall'erba alta", Sejuani: "all'inizio dello scontro è molto resistente", Sett: "più è ferito, più si rigenera", Shaco: "alle spalle fa più danni",
    Shen: "dopo ogni abilità ha uno scudo", Sion: "da morto torna a colpire per qualche secondo", Smolder: "più va avanti, più fa danni", Swain: "raccoglie anime che lo curano", Talon: "tre abilità e un attacco: tanti danni nel tempo", Teemo: "da fermo è invisibile",
    Tryndamere: "a furia piena colpisce quasi sempre con i critici", Twitch: "ogni attacco avvelena con danni veri", Vex: "ferma chi scatta verso di lei", Vi: "ha uno scudo che si ricarica", Viego: "prende il corpo di chi muore e si cura",
    Volibear: "più colpisce, più attacca in fretta", Warwick: "sotto metà vita si cura attaccando, sotto un quarto il triplo", Yasuo: "camminando carica uno scudo", Zac: "da morto si ricompone se non distruggi i pezzi", Zed: "fa più danni a chi ha poca vita",
  };

  const api = { AIM, TRICKS, ATTACKS, HEALS, SHIELDS, STASIS, CLEANSE };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloScoutNotes = api;
})(this);
