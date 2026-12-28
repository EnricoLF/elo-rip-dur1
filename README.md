# Elo Rip Dur1

Due app in una per la stessa squadra di cinque su League of Legends:

- **Per trollare**: a ognuno tocca un ruolo a caso e poi un campione a caso, adatto a quel ruolo. Si ispira al Team Randomizer di [elo.rip](https://elo.rip).
- **Sul serio**: segue la draft vera dal client e dice chi bannare e chi scegliere, con numeri presi da partite vere.

In tutte e due ci sono la stima di vittoria, il piano di squadra, rune e oggetti da mettere nel client con un tasto, chi avete davanti, i consigli durante la partita sopra il gioco, un coach a cui fare domande e il riepilogo alla fine. I due registri delle partite restano separati.

## Come si usa

Apri `index.html` nel browser: non c'è niente da installare o compilare. In alternativa `npm start` lo serve su http://localhost:8080.

### Per trollare

1. **Estrai la squadra**: le colonne sono sempre Top, Jungle, Mid, ADC e Support, e i nomi si mescolano finché ognuno trova il suo posto. Poi si apre un portale alla volta, dal top al support, e il rullo rallenta fino al campione. La barra spaziatrice fa partire l'estrazione, Esc la salta.
2. Se un pick non piace, **Rilancia** lo cambia (un rilancio a testa, regolabile).
3. Il **lucchetto** blocca un campione: **Rifai i campioni** cambia solo gli altri, **Scambia i giocatori** rimescola solo i nomi, a campioni fermi.
4. A fine partita segna **Vittoria** o **Sconfitta**: il conto si tiene da solo, anche per giocatore.

Altre regolazioni:

- **Suspense**: Rapida, Normale o Infarto. Nelle ultime due il rullo ogni tanto finge di fermarsi.
- **Squadra**: chi c'è stasera, i nomi, e un ruolo fisso per chi lo vuole.
- **Regole**: pick alternativi, campioni senza ripetizioni, mai lo stesso ruolo di fila, sfida della partita.
- **Campioni**: il pool di ogni ruolo, modificabile con un tocco.

### Sul serio

Con il client collegato (vedi sotto) la draft si riempie da sola: ban, scelte dichiarate e confermate, di chi è il turno. Senza client si compila a mano.

- **Ban**: in cima chi vi toglierebbe più punti, contando anche quanto spesso lo prendono.
- **Scelta**: ogni campione con la percentuale di vittoria della vostra squadra se lo prendete, e i motivi in punti.
- **I vostri campioni**: chi usa spesso un campione vince 3,6 punti in più di chi lo prova quasi da zero. Segnando almeno tre campioni a testa, i consigli ne tengono conto.
- I nemici vengono messi nel ruolo dove si giocano di solito. Se è sbagliato si correggono con un tocco.

Tutto resta salvato nel browser di chi lo usa.

### Prima di giocare

In tutte e due le modalità, appena hai un campione:

- **Preparati**: rune, incantesimi, ordine delle abilità e oggetti, dalle partite vere di quel campione in quel ruolo. **Importa nel client** scrive una pagina di rune e un set di oggetti che cominciano con "Elo Rip:". Le tue pagine non si toccano; incantesimi e abilità li scegli tu.
- **Contro chi**: quanto vince il tuo campione in quella corsia, chi è più forte all'inizio e a cosa stare attenti.
- **Le squadre a confronto**: ingaggio, prima linea, controllo, distanza, protezione e fine partita, su un grafico.
- **Dalle ultime partite**: grado, vittorie, KDA, campioni preferiti e cosa sapere di ognuno ("non gioca questo campione da almeno 18 partite", "4 perse di fila"). Nella selezione solo i vostri, dal caricamento tutti e dieci. Chi ha nascosto il nome non si cerca, e alla pagina non arrivano nomi.

**Giocatori** cerca chiunque sul tuo server con il nome completo (Nome#EUW): grado, stile rispetto alla media del ruolo, campioni e ultime partite. **Il mio profilo** aggiunge la linea dei punti lega, un punto per ogni giorno in cui lo apri. Serve il client aperto.

## Come giocarla

Per ogni formazione, in tutte e due le modalità: come si vince, come si affronta uno scontro, le sinergie, le tre fasi della partita, un compito a testa, **cosa comprare** e i punti deboli. Con i campioni nemici si aggiungono il confronto corsia per corsia e la stima di vittoria con le voci che la compongono.

## Dal vivo, dal client di LoL

Una pagina web da sola non può leggere il client: serve un piccolo programma sul PC di chi gioca.

1. Scarica il progetto (Code, Download ZIP) e scompattalo.
2. Doppio clic su `Avvia.bat`. Se Node.js non c'è ne scarica una copia da nodejs.org, circa 90 MB, solo la prima volta e senza installarla. Windows può chiedere conferma perché il file arriva da internet.
3. Si apre l'app su http://127.0.0.1:4321 e da lì si collega da sola a ogni partita.

Su Mac, o se Node.js c'è già: `npm run live`. Se il gioco è in una cartella insolita: `Avvia.bat --lol "D:\Giochi\League of Legends"`.

- **Selezione, per trollare**: chi ha già preso il campione estratto e chi no. Se è bannato o preso, **Estrai un altro** lo sostituisce senza spendere rilanci.
- **Selezione, sul serio**: vedi sopra. Quando tocca a voi, le scelte migliori si possono anche sentire a voce.
- **Partita**: probabilità di vincere da quella situazione, cosa conviene fare adesso e quanto vale ogni obiettivo, il tuo prossimo acquisto con l'oro che manca e il perché contro quell'avversario, cosa comprano gli altri, minion rispetto al solito, dove si è visto il jungler nemico. Il pannello sale in cima alla pagina e sta in una schermata: basta un alt-tab. Il consiglio principale si legge anche nel titolo della scheda. **Leggi ad alta voce** legge i consigli importanti. A fine partita il risultato si segna da solo; se la squadra ne ha già uno diventa una partita nuova, e sotto i 5 minuti l'app chiede prima.

L'etichetta accanto al titolo dice a che punto è il collegamento: **Non collegato al gioco** vuol dire che la pagina non è quella di `Avvia.bat`, **Aspetto il client di LoL** che il client è chiuso, **In partita** che sta leggendo.

### Sopra il gioco

Il bottone **Mostra sopra il gioco** apre otto riquadri, su due colonne: a sinistra la risposta del coach, i due consigli più importanti, cosa comprare con il perché, il piano della partita (fino a 1:40); a destra il jungler nemico, il vantaggio in oro con il grafico, chi avete davanti e cosa comprano gli altri. All'inizio si vedono mentre tieni premuto Tab, tranne la risposta del coach che resta finché serve. Sul tabellone c'è l'oro speso in oggetti: quello di ogni giocatore, la differenza con l'avversario dello stesso ruolo e il totale delle squadre in alto. La scelta resta salvata: dalla partita dopo parte da solo.

- **Ctrl+Maiusc+H** in partita sblocca i riquadri: si trascinano, si allargano dall'angolo, e il bottone in alto sceglie Spento, Con Tab o Sempre. Lo stesso si fa dalla pagina, in **Riquadri, avvisi, voce e clip**.
- Seguono la finestra del gioco su qualsiasi schermo.
- Solo Windows, con l'app aperta da `Avvia.bat`, la pagina aperta e, nelle impostazioni video del gioco, **Senza bordi** (il gioco riempie comunque lo schermo).
- **Con Schermo intero può funzionare, ma non è garantito.** Di norma Windows fa girare lo schermo intero come una finestra senza bordi e [lascia che altre finestre ci stiano sopra](https://devblogs.microsoft.com/directx/demystifying-full-screen-optimizations/): i riquadri provano a restare davanti. Per capire se sul tuo PC è così, in partita premi Win+G: se la barra di Windows compare sopra il gioco, è un buon segno. Se nelle proprietà di `League of Legends.exe`, scheda Compatibilità, sono disattivate le ottimizzazioni a schermo intero, il gioco copre tutto: l'app lo legge e lo scrive accanto al bottone. Nessuna prova ancora sul gioco vero.
- I bottoni ci sono anche prima di giocare, in **Dal vivo, dal client di LoL**. **Prova il riquadro** lo fa comparire per quattro secondi sullo schermo, senza partita: se lì si vede e in gioco no, quasi sempre il gioco è a Schermo intero e lo copre. L'app lo legge nel file delle impostazioni del gioco (`Config\game.cfg`, senza modificarlo) e lo scrive accanto al bottone. Dopo che hai premuto Tab in partita, lì c'è scritto anche com'è andata.
- Se premi Tab e non si vede niente, la pagina e la finestra nera dicono perché: gioco a schermo intero, un'altra finestra davanti, niente da mostrare, oppure Tab che non arriva perché il gioco è aperto come amministratore.
- I clic passano attraverso, tranne mentre sposti i riquadri, e il gioco non perde mai il fuoco. Con Alt+Tab, o fuori dalla partita, non compare niente.
- L'oro è una stima dal prezzo degli oggetti sul tabellone, perché il gioco dice alle app solo l'oro in tasca di chi gioca.
- Le posizioni sul tabellone sono prese da uno screenshot a 1920×1080 e crescono con l'altezza dello schermo. Se da te cadono fuori posto, **Allinea i numeri** li sposta e li ingrandisce sopra un tuo screenshot, che resta nella pagina. La misura resta salvata.
- Le righe seguono l'ordine in cui il gioco elenca i giocatori. Accanto a ogni numero c'è la faccia del campione: se non è quella della riga, vale la faccia. Quando in quella riga davanti c'è un altro ruolo, accanto alla differenza c'è la faccia dell'avversario giusto.
- È una finestra di Windows separata: non entra nel processo del gioco, non ne legge la memoria e non preme tasti. Dei tasti guarda solo Tab, Alt, Ctrl+Maiusc+H e quello del coach, uno a scelta in una lista corta: mai le lettere che scrivi. La compila al momento PowerShell da `companion/Overlay.cs`, senza scaricare niente. Se l'antivirus la blocca, il resto dell'app funziona lo stesso.

**Il rischio.** Riot scrive agli sviluppatori che le [sovrapposizioni basate sulle sue API](https://www.riotgames.com/en/DevRel/vanguard-faq) dovrebbero continuare a funzionare, ma non garantisce niente e non pubblica una lista di app ammesse. Chiede anche di registrare le app come questa sul suo [portale](https://developer.riotgames.com). Una finestra trasparente ai clic sopra il gioco è anche il modo in cui lavorano alcuni programmi vietati: non ci risultano punizioni per riquadri come questo, ma non possiamo escluderle.

Per vedere tutto il resto senza il client c'è **Guarda una partita finta**.

### Il coach

In partita un **tocco su Canc** dice a voce la mossa di adesso. **Tenendolo premuto** si fa una domanda, al massimo dieci secondi: "cosa compro?", "dov'è il jungler?", "come gioco contro Zed?". La risposta si sente e resta nel suo riquadro. Le stesse cose si possono scrivere nella pagina. Il tasto si cambia nelle impostazioni, dove si scelgono anche voce e velocità.

- Le risposte vengono dalle regole dell'app, senza internet. Quando non sa rispondere lo dice.
- Il microfono si accende dalla pagina, e si ascolta solo mentre tieni premuto il tasto. Chrome ed Edge, se non sanno trascrivere sul computer, mandano la voce al loro servizio (Google o Microsoft).
- **Con Claude**, se vuoi domande libere: apri anche `Avvia-coach.bat`, sullo stesso PC. La prima volta scarica la libreria e chiede una chiave, che si crea su [platform.claude.com](https://platform.claude.com) e resta in `coach/chiave.txt`. Chi ha già un accesso lo usa senza chiave: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`.
  - **Costa**: si paga ad Anthropic, stimiamo uno o due centesimi di dollaro a domanda. Al massimo 40 domande all'ora.
  - **Cosa esce dal PC**: la domanda scritta e quello che si vede sul tabellone, cioè campioni, oggetti, punteggi e tempi. Nessun nome di giocatore. Anthropic conserva le richieste a questo modello per 30 giorni.
  - Se Claude tarda più di sei secondi risponde l'app. Se il modello non può rispondere, prova da solo quello di riserva scelto da Anthropic.
  - Provato con un Claude finto (`npm run prova` nella cartella `coach`), non ancora con quello vero.

### Le clip

Spente all'inizio. Accese da **Riquadri, avvisi, voce e clip**, salvano da sole penta, quadruple, obiettivi rubati e uccisioni in solitaria: da cinque secondi prima della prima uccisione a due dopo l'ultima, con l'audio del gioco se nella finestra di condivisione lo lasci passare, e mai il microfono. Usano lo stesso schermo condiviso della minimappa, quindi vanno accese prima di **Condividi tutto lo schermo**: con **Guarda la minimappa**, che non condivide niente, le clip non partono. Restano le ultime trenta, solo in questo browser: **Scarica** quelle da tenere.

### Quando tornare in base

Dal 2:30 al 14' i consigli dicono se è il momento del recall e, per chi gioca in corsia, cosa fare prima con l'ondata: pusharla, spingerla piano per farne arrivare una doppia, o freezarla. Contano la vita, l'oro e cosa ci si compra, livelli, oggetti e minion rispetto all'avversario, chi è a terra, dove si è visto il loro jungler, il drago e l'ondata col cannone.

Al jungler si dice di tornare quando ha almeno 1.300 di oro da spendere o un oggetto intero, prima del drago, quando il loro jungler è a terra (a meno che il drago sia già vivo: allora prima quello) o sotto il 25% di vita.

- **La spesa.** Se l'oggetto intero non ci sta, si scelgono i pezzi che usano più oro. Quello che avanza va su stivali, oggetto dopo o un lume di controllo.
- **Dove si trova l'ondata.** Il gioco non lo dice alle app, ma sulla minimappa si vede: con **Guarda la minimappa** acceso il consiglio parte da lì. Sotto la loro torre: parti adesso. Viene verso di te: prima puliscila. Se non si legge resta l'alternativa con il "se". Quanta vita ha la torre non si sa mai.
- **Da dove vengono le regole sull'ondata.** Dalle guide di [MetaBot](https://metabot.gg/en/league/guides/when-to-recall-back-timing-economy), [Dignitas](https://dignitas.gg/articles/blogs/League-of-Legends/14101/surfs-up-a-definitive-guide-to-wave-management-in-league-of-legends), [Mobalytics](https://mobalytics.gg/lol/guides/5-best-recall-timers) e [mid.gg](https://mid.gg/guides/wave-management), lette negli estratti di un motore di ricerca e non per intero. Ogni consiglio nella pagina porta il link alle sue. Quanto vantaggio serve per freezare o spingere piano, e il 35% di vita, sono scelte nostre.
- **Che cosa abbiamo misurato.** 115.657 partite in archivio, confrontando chi torna in un certo momento con chi resta ancora un po', a parità di ruolo, minuto, oro, vita e vantaggio:
  - **Il momento esatto del recall conta poco.** Tornare subito costa di solito 40-90 di oro ed esperienza dopo cinque minuti, e in corsia sposta le vittorie di circa un punto al massimo. Chi promette di più da un "recall perfetto" sta esagerando.
  - **Oro.** Tra 300 e 500 chi torna in corsia vince un po' meno (0,8 punti, ±0,6), da 900 in su no. In giungla serve più oro: sotto i 1.300 costa circa 2 punti.
  - **Avversario a terra.** Tornare costa circa la metà: 34 invece di 60.
  - **Drago.** Chi compra tra 90 e 30 secondi prima che nasca lo prende con la squadra 3-4 volte in più su 100. Prima o dopo il vantaggio cala, tranne per il jungler.
  - **Torre.** Rischia di più chi è indietro e più il tempo passa: in media si passa dal 6-12% al 3' al 32-36% al 12'. Tornare o restare cambia poco, e la posizione del loro jungler quasi niente.
  - **Vita.** Il rischio di morire nel minuto dopo sale piano, senza un gradino: 16-20% da sani, 26-28% intorno al 30% di vita, un terzo sotto il 15%.

  Sono scelte fatte da persone, non un esperimento: chi torna può avere un motivo che nei dati non si vede, per esempio dove si trova l'ondata.

### Com'è andata a te

A fine partita, per chi ha l'app aperta: quando sei tornato in base e con quanto oro, per quanto tempo ne hai tenuto fermo in tasca, i minion al 10' rispetto al solito e le morti dopo cui loro hanno preso un obiettivo. Accanto ci sono il grafico dell'oro e i momenti che hanno deciso la partita ("Scontro vinto 3 a 1, poi un drago"). Sotto c'è la lista dei consigli che hai visto, da segnare **Utile** o **Sbagliato**: quelli segnati più volte come sbagliati scendono in lista.

Restano le ultime cinquanta partite, in fondo a **Partite**, con **Scarica** e **Cancella tutto**. Lì si vede anche cosa si ripete nelle ultime dieci, per esempio l'oro tenuto fermo o le morti prima degli obiettivi: in partita i consigli su quelle cose salgono, finché non passano. Stanno solo in questo browser e senza nomi di giocatori. Le partite sotto i 5 minuti non si tengono, e se l'app ha perso un pezzo di partita lo dice. "Loro hanno preso un obiettivo mentre eri a terra" è un fatto: che sia stato per quella morte, no.

### A voce su Discord

Un bot entra nel canale vocale della squadra e legge a tutti i consigli importanti: draghi e Barone, chi è a terra, il loro jungler quando lo annuncia il gioco, chi è troppo avanti. Le cose di uno solo (recall, spesa, minion) restano nella sua pagina.

Lo accende una persona sola, sullo stesso PC dove è aperto `Avvia.bat`. La prima volta servono cinque minuti:

1. Sul [portale di Discord](https://discord.com/developers/applications) premi **New Application** e dagli un nome.
2. Nella pagina **Bot** premi **Reset Token** e copia il codice. È la chiave del bot: chi ce l'ha lo comanda, quindi non va mandato a nessuno, nemmeno in chat.
3. Apri `Avvia-discord.bat` con un doppio clic e incolla il codice quando lo chiede. Resta solo su quel PC, in `bot/token.txt`. Il primo avvio scarica le librerie, e Node.js se manca.
4. Apri il link che compare nella finestra e scegli il vostro server. Serve il permesso di gestirlo.
5. Entra in un canale vocale e scrivi `/entra`.

`/prova` fa dire una frase, `/esci` lo manda via, e se resta solo esce da sé. Nella pagina, **Voce su Discord** lo zittisce senza mandarlo via. Il volume si regola con il tasto destro sul bot, ognuno per sé.

- **Non vede lo schermo condiviso.** Non risulta un modo ufficiale per farlo: quelli che si trovano vanno contro le regole di Discord. Non serve: i consigli arrivano dalla partita di chi ha l'app aperta.
- **Niente minimappa.** Quello che l'app legge dalla minimappa resta a chi l'ha accesa e non arriva mai al bot.
- **Non ascolta e non legge.** Entra con l'audio in ingresso spento e chiede solo i permessi per entrare e parlare.
- **La voce** è quella italiana di Windows. Se manca, il bot scrive come aggiungerla.
- **Il rischio.** Una voce che dice a tutta la squadra cosa fare è ancora più vicina di una pagina a quello che Riot chiama dettare le azioni (vedi sotto). Prima di usarlo in classificata è meglio sentire Riot.

Provato con un Discord finto (`npm run prova` nella cartella `bot`), non ancora con quello vero.

### Regole di Riot

Il programma parla solo con due indirizzi di questo PC: il client di League of Legends e la [Live Client Data API](https://developer.riotgames.com/docs/lol) della partita. Dal client legge la selezione, chi è in partita, i gradi e le ultime partite. Ci scrive solo due cose, e solo quando premi **Importa nel client**: la sua pagina di rune e il suo set di oggetti. Non accetta partite, non sceglie campioni e non tocca la memoria del gioco.

Fuori dal PC non manda niente, con tre eccezioni che accendi tu: il bot Discord manda la sua voce nel canale, il coach con Claude manda le domande ad Anthropic, e il microfono può passare dal servizio del browser.

I consigli in partita usano solo ciò che i giocatori vedono già (tabellone, annunci, timer degli obiettivi) e propongono più strade. È comunque una zona grigia: Riot non approva le app che [dettano le azioni](https://x.com/RiotGamesDevRel/status/1961628936665964578) e tra i vantaggi scorretti cita quelle che [traggono conclusioni al posto di chi gioca](https://support-leagueoflegends.riotgames.com/hc/en-us/articles/225266848-Third-Party-Applications). Non ci sono i tempi di ultimate e incantesimi nemici, che le [regole per le app esterne](https://support-developer.riotgames.com/hc/en-us/articles/22698698001939-League-of-Legends) vietano: meglio non aggiungerli. Riot chiede anche di registrare sul suo [portale](https://developer.riotgames.com) le app che usano l'API del client, che non è supportata ufficialmente e può cambiare senza preavviso.

**Il jungler nemico.** I dati che il gioco dà alle app non dicono dove sono i giocatori. La memoria del gioco non si legge: Riot la blocca alle app sconosciute dal 6 ottobre 2026. L'app lo segnala quando partecipa a un'uccisione o prende un obiettivo, cose che annuncia già il gioco, oppure quando qualcuno preme **Visto in Top, Mid o Bot**. Da lì mostra dove si trova di solito un jungler dopo quei secondi. In più, se la si accende, c'è la lettura della minimappa.

### Leggere la minimappa

Spenta all'inizio di ogni sessione. Nel riquadro **Il loro jungler** si preme **Guarda la minimappa**: il programma aperto da `Avvia.bat` legge solo quel quadrato della finestra del gioco, e solo mentre il gioco è davanti. Niente schermo condiviso, quindi niente bordo di Windows attorno. Da lì l'app segue le icone dei cinque nemici, e segnala:

- **Il loro jungler**: appena compare dice dove, "Lee Sin, fossa del drago", e gli mette un anello viola attorno. Poi tace finché resta visibile, anche se cambia zona, e lo ridice solo dopo 30 secondi in cui non si è visto da nessuna parte.
- **Pericolo in corsia**: un nemico che non è il tuo avversario arriva vicino alla tua corsia. Anello rosso, cornice della minimappa che pulsa e un lampo ai bordi dello schermo. Si può aggiungere un suono, che per lo stesso nemico non torna prima di 30 secondi.
- **Nemici in giro**: un nemico di corsia si vede lontano dalla sua, nei primi quindici minuti. Anello arancione.
- **Ultimo avvistamento**: chi sparisce resta sulla minimappa, in grigio, nel punto in cui si è visto l'ultima volta, con i secondi passati. Con il bordo azzurro è nella sua base: si sa perché è appena rinato, o perché sul tabellone ha un oggetto nuovo. Il recall in corso non si riconosce. La stessa lista, con tutti e cinque, è nella pagina.
- **Le ondate**: in corsia una riga dice dov'è la tua e da che parte va, e se corre tra quanti secondi arriva alla torre. Chi gioca in giungla le vede tutte e tre, e dal 3' al 14' ha il consiglio di gank dove l'ondata è dalla vostra parte. Lo dice anche il coach, se gli chiedi "dov'è l'ondata?".
- **Dove può essere il jungler**, spenta all'inizio: quando sparisce, colora la minimappa dove è più probabile che sia, da 50% a 400% di intensità.

Ogni avviso si spegne da solo nelle impostazioni. Gli avvisi segnalano quello che si vede già sullo schermo, senza dire cosa fare; il posto del jungler e le ondate entrano invece nei consigli. Gli anelli si vedono con **Mostra sopra il gioco** acceso.

- Servono Chrome o Edge su PC, l'app aperta da `Avvia.bat` e il gioco su **Senza bordi**.
- **Condividi tutto lo schermo** è l'altra strada, dal browser: serve per le clip, o se la prima non funziona. Lì Windows può disegnare un bordo attorno allo schermo, e la pagina non può toglierlo.
- La minimappa si trova da sola, se sta in basso a destra. Se l'hai spostata, o se non ci riesce, **Indica dov'è la minimappa** la fa segnare a mano.
- **Cerca** cambia il campione da seguire. Per provarla basta anche un solo bot, in personalizzata o nello strumento di allenamento.
- Se lo stesso campione è in tutte e due le squadre, conta solo l'icona con l'anello chiaramente rosso. Nel dubbio l'app tace.
- Finché l'app guarda, in basso a destra nella pagina c'è **Smetti di guardare**, anche a partita finita. Dopo cinque minuti senza partita smette da sola.
- Le immagini restano su questo PC, tra il programma e la pagina: non si salvano e non si mandano a nessuno. **Salva quello che vede** scarica l'ultimo ritaglio solo se lo si preme.
- Quello che è nella nebbia non c'è sullo schermo, quindi non si vede nemmeno qui.

**Il rischio.** Riot non ha approvato questa funzione, e nessuno può garantire che l'account non corra pericoli.

- **Cosa vieta Riot.** Tra le [app non ammesse](https://support-leagueoflegends.riotgames.com/hc/en-us/articles/225266848-Third-Party-Applications) ci sono quelle che mostrano informazioni nascoste dal gioco o che prevedono dove sono i nemici, con pene fino alla sospensione permanente. Leggere quello che è già sulla minimappa non è nominato. **La mappa di calore invece è una previsione della posizione**: è la parte che più assomiglia a quello che è vietato, e per questo parte spenta. Consigliamo di lasciarla così.
- **Cosa può vedere Vanguard.** Riot scrive che [non c'è una lista di app ammesse](https://www.riotgames.com/en/DevRel/vanguard-faq) e non pubblica l'elenco dei controlli. Il programma che legge la minimappa è una finestra di Windows aperta sullo stesso PC, e l'app non fa niente per nascondersi: va dato per scontato che si possa vedere. Leggere senza condividere lo schermo toglie il bordo, non il rischio.
- **Cosa dicono altri.** Chi ha pubblicato un [modello simile](https://huggingface.co/boboyes/leagueoflegends-minimap-detection) avverte che usarlo in partita viola i termini di Riot e porta al ban permanente.

La scelta è di chi gioca: meglio chiedere prima a Riot dal suo [portale](https://developer.riotgames.com) e provarla in una partita personalizzata, dove però Vanguard è attivo lo stesso.

**Quanto ci prende.** Provata solo su [minimappe ricostruite](https://huggingface.co/datasets/boboyes/leagueoflegends-minimap), mai su una partita vera. Su 97 immagini mai usate per regolarla trova in un solo sguardo il 73% dei nemici (il 79% se nessuno li copre), sempre nel posto giusto, e segnala per sbaglio 3 campioni assenti su 776. Guarda quattro volte al secondo, e un riconoscimento incerto deve ripetersi. Con uno schermo finto, dall'icona alla voce passano 0,1-0,7 secondi. Anelli, lampo rosso e calore finiscono anche nello schermo condiviso, ma non lo confondono: su 120 facce disegnate da noi ne riconosce 119 con tutto acceso, e 114 con il calore al massimo. Con i colori per daltonici riconosce meno, perché usa anche l'anello rosso dei nemici.

**Le ondate.** I minion sono puntini azzurri e rossi: si prende il più avanti di ogni squadra in ogni corsia, e l'ondata è dove si toccano. Di solito però due campioni li coprono, e allora vale il punto in mezzo a loro. Se le due ondate non si sono ancora incontrate si sa che lo faranno a metà corsia, perché [escono insieme](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends)). Provata su **una sola minimappa vera**, a 0:55 nello strumento di allenamento: tre corsie su tre giuste. Il resto è simulato su quella mappa, con ondate e campioni che si muovono: su otto partite finte di dieci minuti la zona della corsia era giusta nel 73% dei momenti, giusta o quella accanto nel 92%. Quando dice da che parte va, è vero 79 volte su 100 e l'opposto quasi mai; "è sotto la loro torre" era vero 78 volte su 100, quasi vero 88. Non si vedono i minion nella nebbia, né quanti sono con precisione. Con i colori per daltonici non è stata provata.

## Da dove vengono i numeri

Dall'archivio pubblico [pocketcookies/leagueoflegends](https://huggingface.co/datasets/pocketcookies/leagueoflegends): classificate in singolo, Nord America, livello alto, patch 16.1-16.17 (gennaio-agosto 2026). L'archivio non dichiara una licenza: qui ci sono solo medie, nessuna partita e nessun nome di giocatore.

Ogni modello è stato costruito sulle partite più vecchie e provato su quelle successive, mai viste prima.

| Cosa | Come | Prova |
| --- | --- | --- |
| Stima della draft (`js/stats.js`, `js/odds.js`) | Regressione con pesi per campione e ruolo, corsie, coppie, ruoli incrociati, equilibrio dei danni e oro al 15', corretta per chi ha poche partite. 223.513 partite | Su 33.527 partite indovina il 54,1%. Quando dice 56% si vince il 56%, quando dice 40,5% si vince il 39,6% |
| Probabilità in partita (`js/board.js`) | Uccisioni, torri, draghi, livelli, minion, anima, Barone e inibitori, con pesi che cambiano nel tempo | Indovina il 72% (66% tra il 5' e il 10', 79% tra il 20' e il 30') |
| Valore degli obiettivi (`js/board.js`) | Quanto va meglio del previsto chi lo prende, nelle partite ancora aperte | Drago 9 punti, Barone 18, inibitore 23. Comprende anche lo scontro appena vinto, quindi è gonfiato: serve solo a ordinare i consigli e non si mostra |
| Oggetti, minion, jungler (`js/builds.js`, `js/shop.js`) | Ogni acquisto è confrontato con le probabilità che la squadra aveva già in quel minuto, a parità di campione, ruolo e momento, e corretto per il tipo di squadra nemica. 35 milioni di acquisti in 223.523 partite | Da soli, senza guardare il matchup: chi compra il consigliato va meglio di 0,5 punti (±0,08) |
| Oggetti nel matchup (`js/matchups.js`) | Per ogni oggetto, quanto lo si compra in più o in meno e quanto rende contro quell'avversario di corsia e contro ognuno degli altri quattro. Con poche partite l'effetto è tirato verso zero | Nel 20% di partite più recenti, a parità di campione e di avversario: 0,76 punti (±0,08). Su una finestra precedente il miglioramento era più piccolo, da 0,39 a 0,51 |
| Oggetti di partenza (`js/starts.js`) | Chi è avanti al 15' e chi vince, con lo stesso campione contro lo stesso avversario, partendo con l'uno o con l'altro. 212.014 partite | Chi parte con il consigliato è avanti al 15' 2,0 volte in più su 100 (±0,3); con quello più scelto 0,6. Sulla vittoria l'effetto non si distingue da zero (+0,2 ±0,3) |
| Oggetti situazionali (`js/choice.js`) | Quanto deve rendere in più un oggetto poco comprato per passare davanti a quello di base, e quanto vale ogni motivo che l'app sa dire (danni tutti fisici, un assassino, tanta armatura...). 6 milioni di acquisti per scegliere, 1,5 milioni più recenti per la conferma | Passa davanti nel 5% degli acquisti, e lì fa vincere 1,2 partite in più su 100 (±0,5) ed essere avanti in corsia 0,9 (±0,7). In tutto, contro comprare sempre il più comune: +0,28 (±0,06), di cui +0,22 già con i soli oggetti di base |
| Rune, incantesimi e abilità (`js/runes.js`) | Le pagine più usate per campione e ruolo, con quanto si vince. 223.523 partite | Sono conteggi: chi sceglie una pagina rara può essere semplicemente più esperto |
| Dove va il jungler (`js/prowl.js`) | Da dove si è visto a dove si trova un minuto dopo, per lato della mappa e fase | Su partite mai viste indovina il terzo di mappa nel 49,7% dei casi. Dire "è ancora lì vicino" arriva al 47,8%: il guadagno è piccolo |
| Stile di un giocatore (`js/style.js`) | Media e scarto per ruolo di combattimenti, minion, visione, obiettivi, danni e morti. 11.685 partite | Un confronto con la media, non un voto |
| Rischio per la torre (`js/recall.js`) | Regressione su vantaggio, minuto e avversario a terra, una per corsia. 651.800 recall in 115.657 partite | Costruita su metà delle partite e provata sull'altra metà: tra previsto e vero ci sono al massimo 4 punti |

Cosa aspettarsi davvero:

- **La draft decide poco.** Tra giocatori dello stesso livello quasi tutte le partite partono tra il 44% e il 55%. Chi promette di più da una draft sta esagerando.
- **Un oggetto giusto vale meno di un punto**, a parità di partita: le percentuali grezze che si vedono in giro sono gonfiate, perché chi è già avanti compra prima. Contano di più il tipo di danni che avete contro e non restare indietro con l'oro.
- **I situazionali servono poche volte.** Allargando la soglia fino al 12% degli acquisti il guadagno totale quasi non cresce, perché quelli in più rendono circa zero; stringendola al 2% se ne perdono due terzi. Quasi mai sono il primo oggetto (meno dell'1%), più spesso il terzo o il quarto (6-8%).
- **Alcuni motivi famosi, in media, non pagano.** Un oggetto intero con la Ferita grave contro chi si cura, o uno contro gli scudi, non fa vincere più degli altri; la Clessidra "per la stasi" nemmeno. L'app li dice, ma non bastano a far passare davanti un oggetto.
- I numeri vengono da giocatori forti in coda singola e da patch un po' più vecchie di quella attuale. Nelle prove invecchiano piano, ma un campione appena cambiato può essere fuori posto.

### Rifare i numeri con partite nuove

**Scaricare partite recenti.** Doppio clic su `Scarica-partite.bat` (altrove `npm run partite`). Serve una chiave di Riot, gratis: si entra su [developer.riotgames.com](https://developer.riotgames.com), si preme **Regenerate API Key**, si copia e si incolla quando il programma la chiede. Vale 24 ore, e resta in `tools/stats/chiave-riot.txt`, che non finisce su GitHub.

- **Cosa prende.** Le classificate in singolo dell'ultima patch, dai giocatori di livello alto di EUW, Nord America e Corea. Si ferma a 30.000, in `nuove.jsonl.gz` nella cartella dell'app.
- **Quanto ci mette.** Con una chiave da sviluppatore circa 4.000 partite all'ora: i limiti di Riot [valgono per regione](https://developer.riotgames.com/rate-limiting.html), quindi i tre server vanno insieme. 30.000 partite sono una notte e circa 500 MB. Si può chiudere quando si vuole: riaprendolo continua da dov'era. Il PC non deve andare in sospensione.
- **Cosa c'è nel file.** Solo i dati che servono ai conti, senza nomi né identificativi dei giocatori. C'è però il numero della partita, da cui con una chiave si risale a chi giocava: meglio non pubblicarlo. Git lo ignora già.
- **Altre scelte.** `Scarica-partite.bat --quante 10000 --server euw1 --patch 16.23`.

Quando si scaricano altre partite, o esce una patch, si rifà tutto con un comando. Servono Python con numpy e msgspec, Node.js e almeno un archivio di partite (quello qui sopra è di 16,5 GB):

```
npm run statistiche -- matches.jsonl.gz
```

- **Archivi nuovi insieme ai vecchi**: `npm run statistiche -- vecchio.jsonl.gz nuovo.jsonl.gz`. Le partite doppie si contano una volta.
- **Solo certe patch**: `--da 16.10` parte da quella, `--a 16.17` si ferma lì. Serve quando una patch cambia molto; con meno partite però i consigli per i campioni rari diventano più incerti.
- **Cosa rifà**: stima della draft, probabilità in partita, oggetti, matchup, oggetti di partenza, quando conviene un situazionale, rischio per la torre, rune, giri del jungler, stile di gioco. Prima scarica da Data Dragon oggetti, rune e campioni della patch in corso.
- **Se si ferma**, lo stesso comando riparte dal passo in cui era. `--solo choice` rifà quel passo e quelli dopo.
- **Alla fine** partono i test. Ogni passo scrive quanto va bene sul 20% di partite più recenti, che non ha usato per imparare: se un numero peggiora, i file vecchi sono in git.

A mano restano poche soglie, scelte da noi: quelle dell'ondata e del recall in `js/recall.js` (tranne la torre), cosa conta come oggetto di base, e i voti dei campioni in `js/traits.js`.

I singoli passi sono in `tools/stats/tutto.mjs`, e ogni programma spiega in cima cosa fa.

## Metterlo online

È un sito statico: basta GitHub Pages (Settings, Pages, "Deploy from a branch", cartella `/`).

## Struttura

| File | Contenuto |
| --- | --- |
| `js/champions.js` | Ruoli classici e alternativi di ogni campione, curati a mano |
| `js/traits.js` | Voti, tratti e consiglio per ogni campione, curati a mano |
| `js/draft.js` | Regole di estrazione, senza interfaccia |
| `js/comp.js` | Lettura di una composizione: piano, sinergie, danni |
| `js/odds.js`, `js/advisor.js` | Stima di vittoria; scelte e ban consigliati |
| `js/shop.js` | Oggetti, spesa con l'oro che si ha, ritmo dei minion |
| `js/counter.js`, `js/knowledge.js`, `js/scout-notes.js` | Cosa sanno fare campioni e oggetti, e perché un oggetto serve contro di loro. `knowledge.js` è generato da `node tools/sync-knowledge.mjs`, le note sono a mano |
| `js/recall.js` | Quando tornare in base e cosa fare prima con l'ondata |
| `js/coach.js` | Lettura di una partita in corso, jungler avvistato e consigli |
| `js/stats.js`, `js/board.js`, `js/damage.js`, `js/builds.js`, `js/matchups.js`, `js/starts.js`, `js/choice.js` | I numeri, generati da `tools/stats/` |
| `js/app.js` | Interfaccia e animazioni |
| `js/serious.js` | La draft della modalità seria |
| `js/plan.js`, `js/live.js` | Sezioni "Come giocarla" e "Dal vivo" |
| `js/eye.js`, `js/eye-worker.js`, `js/sight.js` | Lettura della minimappa: riconoscimento, lavoro in disparte, pannello |
| `js/wave.js` | Dove sono le ondate, dai minion sulla minimappa |
| `js/alarm.js`, `js/trace.js`, `js/heat.js`, `js/prowl.js` | Pericoli e nemici in giro; ultimo avvistamento di ognuno; dove può essere il jungler, con i suoi numeri |
| `js/overlay.js`, `js/panels.js`, `js/align.js` | Cosa scrivere sopra il gioco e sul tabellone; riquadri e avvisi; come allineare i numeri |
| `js/setup.js`, `js/intel.js`, `js/prep.js`, `js/runes.js` | Rune e oggetti da importare, chi si ha davanti, il pannello prima della partita |
| `js/scout.js`, `js/people.js`, `js/style.js` | I dieci in campo e la ricerca di un giocatore |
| `js/ask.js`, `js/voice.js` | Risposte alle domande; voce, microfono e tasto del coach |
| `js/gold.js`, `js/charts.js` | Il vantaggio in oro, i momenti della partita e i grafici |
| `js/moments.js`, `js/clips.js` | Quali giocate salvare, e la registrazione |
| `js/diary.js`, `js/habits.js`, `js/review.js` | Riepilogo a fine partita, cosa si ripete, ultime partite viste |
| `js/demo.js` | La partita finta |
| `companion/server.mjs`, `Avvia.bat` | Il programma che si collega al client |
| `Scarica-partite.bat`, `tools/stats/scarica.mjs` | Scarica partite recenti per rifare i numeri |
| `companion/client.mjs` | Cosa si scrive nel client e cosa si legge di chi gioca |
| `companion/overlay.mjs`, `companion/overlay.ps1`, `companion/Overlay.cs` | Le finestre sopra il gioco, solo per Windows |
| `companion/feed.mjs` | Come i programmi a parte trovano l'app aperta |
| `coach/`, `Avvia-coach.bat` | Il coach con Claude, con la sua libreria a parte |
| `bot/`, `Avvia-discord.bat` | Il bot Discord, con le sue librerie a parte |
| `js/team.js` | Cosa si dice a voce a tutta la squadra |
| `js/audio.js` | Effetti sonori sintetizzati |
| `js/ddragon.js`, `assets/` | Titoli e immagini, generati da `npm run sync` |
| `js/mapicons.js`, `assets/minimap.webp`, `assets/map11.webp` | Icone della minimappa e mappa vuota, generate da `node tools/sync-map.mjs` |
| `AUDIT.md` | Richiesta di audit, prova in personalizzata e monitoraggio, da dare a un altro agente |
| `tests/` | Test delle regole (`npm test`) |

## Quando esce un campione nuovo

Online compare da solo: l'app chiede a Data Dragon la patch corrente e ne deduce il ruolo dalla classe. Per averlo anche offline e con il ruolo giusto, aggiungi una riga in `js/champions.js` e una in `js/traits.js`, poi lancia `npm run sync` e `node tools/sync-map.mjs` (serve ffmpeg).

---

Elo Rip Dur1 was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
