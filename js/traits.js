/*
 * Che cosa porta ogni campione a una squadra, curato a mano.
 * Formato: id | voti | curva | tratti | consiglio
 *   voti, da 0 a 3: ingaggio, prima linea, controllo, protezione dei compagni,
 *     danni da lontano, corsia laterale, danni (quest'ultimo e' di Riot)
 *   curva, da 1 a 3: forza a inizio, meta' e fine partita
 *   tratti:
 *     K solleva i nemici        A forte quando sono in gruppo   H ne prende uno solo
 *     S elimina un bersaglio    D salta sulle retrovie          X tiratore da proteggere
 *     B potenzia i compagni     P scioglie i tank               N si cura, o cura, molto
 *     G arriva da lontano       W pulisce le ondate
 */
(function (root) {
  const TABLE = `
Aatrox|1220023|232|KN|Centra il bordo delle Q e resta in mezzo: più colpisci, più ti curi.
Ahri|1010103|232|HS|Con lo Charme prendi chi è fuori posto: il primo che colpisci è il bersaglio di tutti.
Akali|0000013|132|DS|Entra dopo che hanno usato i controlli, sparisci nel fumo e finisci con la R.
Akshan|0010113|232|S|Gira tra le corsie da invisibile: se elimini chi ha ucciso i tuoi, li riporti in vita.
Alistar|3332001|221|K|W più Q insieme per entrare. Se siete indietro, tienile per spingere via chi salta sul carry.
Ambessa|1210023|232|DH|La R prende il più lontano sulla linea: è la tua strada per il loro carry.
Amumu|3330002|222|A|Q per arrivare, R appena ne prendi due. La seconda Q tienila per chi scappa.
Anivia|0121103|123|AW|Il muro divide chi è entrato da tutti gli altri. Tempesta sui passaggi stretti.
Annie|2021003|222|AS|Stordimento pronto e Flash: Tibbers su più bersagli apre lo scontro da solo.
Aphelios|0010103|123|XA|Resta dietro e spara al più vicino. La R rende di più quando sono raggruppati.
Ashe|2020202|222|HG|La freccia attraversa la mappa: lanciala quando un compagno è già pronto a seguirla.
AurelionSol|0020203|113|AW|Accumula polvere di stelle e tieni la distanza: gli scontri lunghi li vinci col soffio.
Aurora|0010203|232|S|Apri la R quando sono già impegnati con i tuoi: nella zona li rallenti e scegli tu dove riapparire.
Azir|1011203|113|XAWK|Soldati davanti, tu dietro. La R stacca chi ti salta addosso, o ne porta uno ai tuoi.
Bard|1031101|222|H|La R ferma tutti, alleati compresi: avvisa sempre prima di lanciarla.
Belveth|0110033|123|PK|Cresci con campi e obiettivi, poi cerca scontri lunghi: quelli corti li perdi.
Blitzcrank|2231001|221|HK|Una presa buona vale lo scontro. Minacciala dal cespuglio e non sprecarla sul tank.
Brand|0010203|222|AP|Il fuoco esplode in cerchio: aspetta che siano vicini tra loro, poi R.
Braum|1323001|222|K|Scudo davanti al carry e passivo sul primo che entra. Iniziare non tocca a te.
Briar|2110012|231|DN|La R porta dentro solo te: parti quando i tuoi sono abbastanza vicini per seguirti.
Caitlyn|0010303|213|XW|Trappole sui passaggi e colpi da lontano: tu assedi le torri, non insegui.
Camille|1120033|223|DHSK|Isola il loro carry con la R. Se non ci arrivi, resta di lato e spingi.
Cassiopeia|0020103|123|XA|Ti serve uno scontro lungo: veleno sempre attivo, e la R quando ti guardano in faccia.
Chogath|0331102|122|PWK|Q e silenzio su chi inizia. Il morso della R finisce i tank e ruba gli obiettivi.
Corki|0000303|123|W|Missili da lontano prima di ogni obiettivo: arrivate allo scontro con loro già feriti.
Darius|0210023|321|H|Aggancia chi è fuori posto e allunga lo scontro: a cinque cariche la R finisce e riparte.
Diana|2110013|132|DASK|Entra quando sono in gruppo: la R tira dentro tutti e fa più male se sono tanti.
Draven|0010003|321||Devi andare avanti presto: chiedi aiuto in corsia e trasforma ogni uccisione in torri.
DrMundo|0300122|123|N|Cammina verso di loro e fatti colpire: ogni abilità su di te non arriva al carry.
Ekko|1120023|132|DAS|Metti la cupola dove finirà lo scontro, non dove è adesso. La R ti riporta indietro: osa.
Elise|0020102|321|HS|Vinci presto: bozzolo e tuffo sotto torre nei primi minuti. Dopo, cerca chi è solo.
Evelynn|0010002|132|HSD|Dal 6 non ti vedono arrivare: passa alle spalle, incanta il carry e riparti.
Ezreal|0000301|132||Colpisci da lontano e tieni lo scatto per difenderti. Con te si logora, non si corre dentro.
Fiddlesticks|3120003|132|AN|La R da fuori visione vince lo scontro: togli le ward, sparisci qualche secondo, poi entra.
Fiora|0110033|233|P|Stai in corsia laterale: uno contro uno vinci tu. Agli scontri arriva solo dal fianco.
Fizz|1010013|132|DSK|Squalo sul carry, poi entra. Se usi l'asta per arrivare, non ce l'hai per uscire.
Galio|3232002|132|AGK|La R atterra su chi entra per primo: guarda sempre dove sta per tuffarsi il compagno.
Gangplank|0100223|123|GAW|La R aiuta ogni corsia senza muoverti. Barili pronti prima dello scontro, non durante.
Garen|0210022|222||Corri sul bersaglio, silenzio, gira la E. La R è per chi ha già perso metà vita.
Gnar|2231122|222|KA|Gestisci la rabbia: arriva allo scontro quasi Mega e sbattili contro il muro con la R.
Gragas|2222102|222|KA|La R ne porta uno da voi, oppure li allontana dal carry. Decidi quale prima di lanciarla.
Graves|0100113|232|SW|Da vicino e con pazienza: entra dopo il primo controllo, la R finisce chi scappa.
Gwen|0100033|123|P|Nella nebbia da fuori non ti colpiscono: attiva la W e resta lì a tagliare i tank.
Hecarim|3210012|232|DAK|Arriva dal fianco in corsa, R sui carry. Se parti da davanti ti fermano subito.
Heimerdinger|0021223|222|W|Torrette già piazzate prima dell'obiettivo: chi vi viene a prendere lì, perde.
Hwei|0021303|123|AW|Logora da lontano. Quando partono i tuoi, la E che li raggruppa e la R sopra.
Illaoi|0200033|222|N|Combatti solo dove hai i tentacoli. Se ti vengono addosso in due, R e li tieni entrambi.
Irelia|1120022|132|D|Cariche piene prima di entrare: la R marca più bersagli e ti fa rimbalzare tra loro.
Ivern|0123001|222|B|Scudi sul carry e cespugli dove serve nascondersi. Daisy davanti fa il lavoro del tank.
Janna|0023101|222|BK|Tieni tornado e R per chi salta sul carry: il tuo lavoro è annullare il loro ingaggio.
JarvanIV|3220002|232|KDA|E più Q per entrare, R per chiudere i carry nell'arena. Prima controlla che i tuoi siano a portata.
Jax|1110033|123|D|Pressione in laterale, poi salto sul carry con la E già attiva.
Jayce|0011313|232|W|Colpo potenziato dal portale prima di ogni obiettivo: lo scontro lo vinci da fuori.
Jhin|0020303|222|H|La W blocca chi è stato appena colpito dai tuoi. La R è per chi scappa.
Jinx|0010203|123|XAW|Resta dietro finché non cade il primo: da lì il passivo ti porta addosso agli altri.
KSante|2332012|122|KH|Con la R porta via il bersaglio giusto, il loro tank o il loro carry, lontano dagli altri.
Kaisa|0000103|123|XD|La R ti porta su chi hanno marcato i compagni: usala dopo i loro controlli, non prima.
Kalista|0001003|321|K|Lega il compagno che ingaggia: la tua R lo lancia in mezzo a loro, e all'occorrenza lo salva.
Karma|0013202|321|B|Mantra e Q per logorare, mantra ed E quando partite tutti o vi partono addosso.
Karthus|0000203|123|AGW|Anche da morto continui a colpire, quindi stai in mezzo. La R quando sono tutti a metà vita.
Kassadin|0000013|123|DS|Sopravvivi fino all'11, poi cerca il loro mago. Non bruciare le R per spostarti.
Katarina|0000013|132|DA|Aspetta che usino i controlli, poi salta sui pugnali: il primo che cade ti ridà tutto.
Kayle|0002123|113|XW|Fino all'11 il tuo lavoro è non morire. Dal 16 il carry sei tu, e la R salva chi serve.
Kayn|0110013|132|DS|Scegli la forma guardando loro: rossa contro i tank, blu contro i carry fragili.
Kennen|3030113|232|A|Arriva dal fianco con la E e apri la R in mezzo ai carry: da davanti ti vedono.
Khazix|0000103|232|S|Cerca chi cammina da solo: isolato muore in due secondi, in mezzo agli altri no.
Kindred|0002113|223||La R salva i tuoi ma anche i loro: mettila quando a cadere sono solo i vostri.
Kled|3210023|321|DKG|La R fa correre tutta la squadra dietro di te: chiamala, e partite insieme.
KogMaw|0000203|123|XP|Fatti proteggere e spara: sciogli i tank che gli altri non scalfiscono.
Leblanc|0010203|231|HS|Togli metà vita a uno prima dello scontro e riparti. Negli scontri lunghi pesi poco.
LeeSin|2111003|321|HDK|Il calcio che porta il carry dai tuoi vale la partita. I primi quindici minuti la mappa è tua.
Leona|3331001|321|HA|E sul carry, Q, poi R sopra: tre controlli in fila. Parti solo se il tuo ADC è a portata.
Lillia|2120203|123|AP|Colpiscine tanti, poi R: si addormentano insieme e scegliete voi da chi partire.
Lissandra|3131103|222|AH|R sul carry per fermarlo, o su di te se ti saltano addosso in tanti.
Locke|0000013|132|DS|Marca con i chiodi, entra con la E e chiudi con la R chi ha già perso vita.
Lucian|0000103|321||Fai pesare i primi due oggetti: scambio corto e torni fuori. Più avanti ti manca la portata.
Lulu|0023202|222|BK|Scegli un carry e giocagli incollato: la R è per quando gli saltano addosso.
Lux|0021303|222|HAW|Radice, poi tutto il resto in un colpo solo. Da lontano, e mai per prima.
Malphite|3321111|122|KA|La R sui carry decide lo scontro. Se è in ricarica, non si inizia.
Malzahar|1021113|222|HW|R su chi non deve giocare: il loro carry, o chi si tuffa. Lanciala vicino ai tuoi, da solo non reggi.
Maokai|3332101|222|KA|W sul primo bersaglio, R da lontano per tagliare la ritirata. Gli alberelli nei cespugli fanno da ward.
MasterYi|0000023|123|D|Entra per ultimo: finiti i loro controlli non ti ferma più nessuno.
Mel|0011303|222|AW|Logora da lontano e tieni la W per l'abilità che decide lo scontro: la rimandi indietro.
Milio|0013101|222|BN|Con la W il carry spara più lontano. La R toglie i controlli a tutti: aspetta quello grosso.
MissFortune|0010203|232|A|R da ferma su chi è già bloccato: prima aspetta il controllo dei tuoi.
MonkeyKing|3220012|232|KAD|Invisibile, E, poi R che gira. Puoi rilanciarla: la seconda è per chi è rimasto in piedi.
Mordekaiser|0210033|232|H|Con la R togli dallo scontro il loro più forte: i tuoi giocano quattro contro quattro senza di lui.
Morgana|1033102|222|HA|Scudo nero su chi entra per primo, o sul carry. Radice da lontano sul primo che sbaglia.
Naafiri|0000013|232|SD|Prendi chi è solo e lontano. Negli scontri arriva dal lato, dritta sul carry.
Nami|1033101|222|BKN|L'onda ferma chi vi viene addosso o segue i tuoi che entrano. Bolla su chi è già rallentato.
Nasus|0211032|113||Accumula cariche e tira gente su di te in laterale. Negli scontri la W va sul loro ADC.
Nautilus|3332001|222|HK|Gancio, radice, R: non esce nessuno. La R solleva anche chi incontra per strada.
Neeko|3030103|222|AK|Travestiti, arriva vicino e apri la R addosso a tutti: il trucco funziona se non lo rifai uguale.
Nidalee|0001303|321|H|Lance prima di ogni obiettivo. Devi andare avanti presto: invadi e cura le corsie.
Nilah|1111003|123|AD|Entra insieme a chi ingaggia: la R li tira tutti lì. Cure e scudi su di te rendono di più.
Nocturne|2110013|232|DGS|Dal 6 ogni corsia è a portata. Parti quando il bersaglio è solo e il compagno è pronto.
Nunu|3231001|222|KA|Palla di neve dal fianco e R sopra. Gli obiettivi sono tuoi: la Q toglie più vita di chiunque.
Olaf|0200022|321|ND|Con la R non ti fermano: corri sul carry e costringili a girarsi.
Orianna|1022202|223|KAW|Palla su chi entra per primo: la R parte quando è in mezzo a loro, non prima.
Ornn|3331101|123|KAP|R da lontano, testata per rilanciarla, poi tutti dentro. I tuoi oggetti migliorati pesano sul finale.
Pantheon|2120003|321|GSHD|Nei primi venti minuti la R va usata in altre corsie, ogni volta che c'è. Poi pesi meno.
Poppy|1233012|222|K|La W ferma chi salta: mettiti sul carry. Con la R carica ne spedisci via uno prima di un obiettivo.
Pyke|2020002|231|HS|Gancio, stordimento, R su chi è basso: ogni esecuzione dà oro anche a chi ti ha aiutato.
Qiyana|2020003|132|ASK|La R vuole un muro o il fiume: portateli a combattere dove il terreno è stretto.
Quinn|0011123|321||Ti muovi più in fretta di tutti: spingi una corsia e arriva nell'altra prima di loro.
Rakan|3132001|222|AKB|R, W e ne fermi tre. Subito dopo torna dal carry con la E.
Rammus|2331002|222|HK|Provocazione su chi vive di attacchi base. Rotola dal fianco, non da davanti.
RekSai|1110012|321|DK|I tunnel ti portano dove non guardano. Fai pesare i primi quindici minuti.
Rell|3331001|222|KA|Salto da cavallo, poi la R che li tiene raggruppati: prima chiama chi deve colpire.
Renata|1033102|222|ABH|R su chi si ammassa: si picchiano tra loro. W sul carry un attimo prima che cada.
Renekton|1210012|321|D|Domina la corsia e spendi subito il vantaggio: dopo i venticinque minuti pesi meno.
Rengar|0010013|232|SDH|Con la R sbuchi sul carry: un bersaglio solo, poi pensa a uscire.
Riven|1120023|232|KD|Entra dal lato con scudo e scatti, stordiscine due, R per finire.
Rumble|1110213|232|A|La R a terra taglia la strada: sulla loro ritirata, o dentro un passaggio stretto.
Ryze|0110113|123|W|Blocca e scarica su chi è vicino. La R porta tutta la squadra dove non se l'aspettano.
Samira|0010003|132|AD|Entra quando i tuoi hanno già fermato qualcuno, arriva a S e gira la R. Mai per prima.
Sejuani|3331002|222|KA|R da lontano sul carry per iniziare, oppure tienila per chi vi salta addosso.
Senna|0022202|123|GB|Raccogli anime, radice su chi arriva. La R cura e colpisce in tutta la mappa.
Seraphine|2022203|123|AB|La R si allunga passando su compagni e nemici: lanciala lungo la fila. E stai dietro.
Sett|1221012|321|A|Prendi il loro tank con la R e sbattilo sui carry. Poi la W, con la vita già persa.
Shaco|0010023|321|S|Disturba: laterali, bosco nemico, trappole attorno agli obiettivi. Gli scontri frontali non sono tuoi.
Shen|1212022|232|G|Guarda la mappa prima della tua corsia: la R salva chi entra e ti porta allo scontro.
Shyvana|1210212|123|A|Draghi, sempre. Negli scontri entra dal lato, già in forma di drago.
Singed|1221022|222|K|Fatti inseguire e lancia indietro chi si stacca: chi ti corre dietro non è allo scontro.
Sion|2331132|122|KW|Spingi una laterale, poi arrivi con la R. Anche da morto continui a colpire.
Sivir|0000103|123|WA|Pulisci ogni ondata. La R fa correre tutti: per partire insieme o per scappare insieme.
Skarner|3330002|222|HK|Impala chi puoi e trascinalo verso i tuoi: il resto lo fanno loro.
Smolder|0000203|113|XAW|Finché non hai le cariche si difende. Dopo bruci tutti da lontano.
Sona|1013102|123|ABN|Stai vicino a tutti, aura sempre attiva. La R è per chi vi corre incontro.
Soraka|0023101|222|BN|Cura da dietro e silenzio su chi si tuffa. La R si usa prima che muoiano, non dopo.
Swain|1220102|222|NAH|Prendi con la E, poi R in mezzo: più gente hai intorno, più resti vivo.
Sylas|1110002|132|NDSK|Prima di entrare scegli quale ultimate rubare: quella giusta vale lo scontro.
Syndra|0021203|123|SAW|Stordimento a ventaglio con la E, R su chi puoi eliminare subito.
TahmKench|0323012|222|K|Divora il carry quando lo prendono. Per il resto fai da muro tra lui e loro.
Taliyah|0020203|222|GWKH|Muro per arrivare prima, o per chiudere la fuga. Lanciali sopra la tua E.
Talon|0000013|232|SD|Spingi e passa dai muri: le altre corsie sono tue. Negli scontri, solo sul carry.
Taric|1323001|222|B|Lega chi entra per primo: il tuo stordimento parte anche da lì. R prima dello scontro, non a metà.
Teemo|0010123|222||Funghi su drago, Barone e passaggi: lo scontro comincia con loro già feriti.
Thresh|2133001|222|HK|Gancio per prendere, lanterna per salvare o per portare dentro un compagno.
Tristana|0011023|213|X|Dopo ogni uccisione, torre. Il salto tienilo per uscire o per finire, non per cominciare.
Trundle|0210032|222|P|Spingi in laterale. Negli scontri la R va sul loro tank e il pilastro chiude la strada.
Tryndamere|0000033|213||Spingi la corsia più lontana dallo scontro: costringili a mandare due persone.
TwistedFate|0020113|222|HGW|Dal 6 ogni ondata spinta è un viaggio in un'altra corsia. Carta gialla su chi è solo.
Twitch|0000003|123|XA|Arriva invisibile dal lato e apri la R quando sono in fila. Avvisa prima di sparare.
Udyr|1220032|222||Spingi e corri: arrivi agli obiettivi prima di loro. Stordisci passando da un bersaglio all'altro.
Urgot|1220122|222|H|Con la E ne lanci uno alle tue spalle. La R finisce chi scende sotto un quarto di vita.
Varus|2020303|222|AH|Frecce cariche prima dell'obiettivo. La R è un ingaggio: parte quando siete pronti tutti.
Vayne|0011023|113|XP|Fino al secondo oggetto giochi in difesa. Poi i tank li sciogli tu.
Veigar|0031103|113|ASW|Gabbia sul passaggio o sulla fossa: chi è dentro non si muove, e la R chiude il carry.
Velkoz|0011303|222|AK|Da lontano, sempre. La R va su chi è già bloccato: fermarli da solo è difficile.
Vex|2022103|222|AS|Paura pronta prima di entrare. La R ti porta sul carry e, se muore, puoi ripartire.
Vi|3220002|232|HDK|R sul loro carry, non può evitarla. Avvisa prima, perché dopo ti trovi in mezzo a loro.
Viego|0110013|123|DA|Aspetta il primo caduto: ne prendi il corpo e giochi due scontri in uno.
Viktor|0021203|123|AW|Campo gravitazionale dove devono passare. Col raggio sulle ondate le vostre torri non cadono.
Vladimir|0100013|113|AND|Arriva dal lato quando hanno speso i controlli: R su tutti, poi pozza per uscirne.
Volibear|1320022|321|DN|Salta con la R sotto torre: per un po' la spegne. Nei primi minuti cerca la rissa.
Warwick|2220012|321|HND|Senti chi ha poca vita: vai lì. R sul carry quando i tuoi sono abbastanza vicini.
Xayah|0021103|223|X|Fatti inseguire e richiama le piume: restano bloccati. La R ti salva dal loro ingaggio.
Xerath|0010303|123|W|Più lontano di tutti. Ogni ondata spinta è tempo per logorarli prima dell'obiettivo.
XinZhao|2221002|321|KD|All'inizio pochi ti reggono. In mezzo allo scontro, con la R, da lontano non ti colpiscono.
Yasuo|0022023|123|A|Il muro ferma i proiettili che contano. La R parte dai sollevamenti dei compagni: chiamali.
Yone|2020023|123|AKD|R in linea sui carry, e la E ti riporta indietro: puoi entrare senza restarci.
Yorick|0100032|222|W|Assedia la laterale con la Fanciulla: se ti ignorano prendi la torre, se arrivano in due va bene così.
Yunara|0000103|123|XAW|La R è il tuo momento: prima resta dietro, poi colpisci tutto il gruppo.
Yuumi|0023201|123|BN|Scegli chi porta la partita e restaci attaccata. Cambia solo per salvare qualcun altro.
Zaahen|1220022|123|KND|Scontri lunghi: più colpisci, più cresci. A cariche piene puoi rinascere, quindi osa.
Zac|3331002|222|KAD|Parti da lontanissimo e fuori visione. Raccogli i pezzi: ti rimettono in piedi.
Zed|0000113|232|DS|R sul carry appena ha usato la difesa, poi torna nell'ombra. Gli scontri lunghi non sono tuoi.
Zeri|0000102|113|XA|Muoviti sempre, spara sempre: la R resta viva finché colpisci. Vuoi scontri lunghi.
Ziggs|0011303|222|AW|Ondate, torri, ondate. La W fa crollare le torri già basse, la R arriva da lontano.
Zilean|1033102|222|B|Due bombe fermano chiunque. R su chi entra per primo: muore, torna, e loro hanno speso tutto.
Zoe|0020303|222|HS|Bolla e un colpo da lontano: lo scontro comincia che sono già in quattro.
Zyra|1031203|222|AKW|Piante sui passaggi, radice, R che li solleva: combatti dove devono venire loro.`;

  const SCORES = ["engage", "front", "cc", "peel", "poke", "split", "dmg"];
  const TRAITS = Object.fromEntries(TABLE.trim().split("\n").map((line) => {
    const [id, scores, curve, tags, tip] = line.split("|");
    const t = { tags, tip };
    SCORES.forEach((k, i) => { t[k] = +scores[i]; });
    [t.early, t.mid, t.late] = [...curve].map(Number);
    return [id, t];
  }));

  // Un campione appena uscito non e' in tabella: si parte da un profilo medio
  // per il suo ruolo, senza un consiglio inventato.
  function traitsOf(id, role) {
    if (TRAITS[id]) return TRAITS[id];
    const base = { engage: 0, front: 0, cc: 1, peel: 0, poke: 1, split: 0, dmg: 2, early: 2, mid: 2, late: 2, tags: "", tip: "" };
    if (role === "support") return { ...base, peel: 1, dmg: 1 };
    if (role === "top") return { ...base, front: 1, poke: 0, split: 1 };
    return base;
  }

  const api = { TRAITS, traitsOf };
  if (typeof module !== "undefined") module.exports = api;
  else root.EloTraits = api;
})(this);
