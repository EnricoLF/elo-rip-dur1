# Richiesta di audit e piano di prova: Elo Rip Dur1

Testo da dare così com'è a un altro agente.

---

Sei un revisore indipendente, con esperienza in sicurezza web, statistica applicata e interfacce. Lavori su un'app per League of Legends usata da una squadra di cinque amici. Non l'hai scritta tu: tratta ogni affermazione qui sotto, nel README e nei commenti come **da verificare**, non come vera.

L'obiettivo è portarla pronta alla prima prova in una **partita personalizzata**, osservarla mentre gira e migliorarla con quello che si impara. Il lavoro ha tre parti:

- **A. Audit**: trovare cosa non va, con le prove.
- **B. Prova in personalizzata**: dire se si può fare e scrivere il copione da seguire.
- **C. Monitoraggio**: decidere cosa registrare e come trasformarlo in miglioramenti.

## Cosa esaminare

- Repository pubblico: `https://github.com/EnricoLF/elo-rip-dur1`, branch `claude/quirky-pasteur-xjdd6b`, ultimo commit. Il branch `main` è vuoto o quasi: non guardare quello.
- Scrivi all'inizio del rapporto il commit che hai esaminato.
- **Prima il rapporto, in sola lettura**: niente modifiche, commit, issue o pull request. Le correzioni si fanno dopo, solo quando te lo chiedo, su un branch separato e con un test per ognuna.
- Non collegarti a un client di League of Legends vero, non usare account Riot e non aggirare Vanguard. Per il client c'è un sostituto finto nei test.

## Come avviarla

- L'app non ha dipendenze npm e non si compila. Serve Node.js 20 o più recente. Solo `bot/` e `coach/`, facoltativi, hanno le loro librerie.
- `npm test`: test delle regole, senza browser. Dovrebbero essere 166.
- `npm run live -- --no-open`: programma locale su `http://127.0.0.1:4321`. Senza client l'app funziona comunque; **Guarda una partita finta** mostra draft e partita.
- `tests/fake-client.js` simula client e partita: con `serve` e `watch` di `companion/server.mjs` si prova tutto il percorso.
- Aprire `index.html` da file deve bastare per tutto, tranne il collegamento al client.

## Cosa fa l'app

Sito statico in italiano, JavaScript senza librerie, più un piccolo programma locale. Cinque giocatori, cinque ruoli in colonne fisse: Top, Jungle, Mid, ADC, Support. Due modalità con registri delle partite separati.

1. **Per trollare.** Assegna i giocatori ai ruoli a caso, poi un campione a caso adatto al ruolo, con rullo animato, portali, suoni e tre livelli di suspense. Rilanci limitati, lucchetti, scambio dei soli giocatori, ruolo fisso, niente ripetizioni di campione o di ruolo, sfida della partita, pool modificabile, vittorie e sconfitte. Se un campione è bannato o preso nella draft vera, ne propone un altro.
2. **Sul serio.** Legge la draft dal client mentre avviene (ban, scelte dichiarate e confermate, turno) e consiglia ban e scelte con la variazione stimata della probabilità di vittoria e i motivi. Si può compilare a mano. Tiene conto dei campioni che ognuno sa giocare e deduce i ruoli dei nemici.
3. **Come giocarla**, in entrambe: come si vince, scontri, sinergie, fasi, compiti, oggetti, punti deboli, corsie, stima di vittoria scomposta.
4. **In partita**, in entrambe: probabilità di vittoria dalla situazione, valore degli obiettivi, consigli, il proprio prossimo acquisto con l'oro mancante e il motivo contro quell'avversario di corsia, acquisti degli altri, minion rispetto al solito, jungler nemico, lettura a voce, esito registrato a fine partita. Durante la partita il pannello sta in cima alla pagina e deve bastare un alt-tab per leggerlo. L'etichetta `#linkChip` dice lo stato del collegamento.
5. **Lettura della minimappa** (spenta all'inizio). Il programma per Windows legge solo la zona della minimappa nella finestra del gioco, oppure il giocatore condivide lo schermo dal browser; un worker trova la minimappa e riconosce le icone dei cinque nemici. Dice a voce dove si vede il jungler, segnala chi arriva vicino alla corsia e chi gira lontano dalla sua. A parte, e spenta all'inizio, una mappa di calore stima dove può essere il jungler quando sparisce.
6. **Prima della partita**: rune, incantesimi, abilità e oggetti da scrivere nel client con un bottone; il matchup; il confronto tra squadre; grado e ultime partite di chi è in campo, senza nomi. Ricerca di un giocatore.
7. **Sopra il gioco** (solo Windows): otto riquadri spostabili, numeri sul tabellone, anelli e cornice sulla minimappa, ultimo avvistamento di ogni nemico con i secondi, lampo rosso ai bordi.
8. **Coach a richiesta**: un tasto per la mossa di adesso o per una domanda a voce. Risponde con regole locali, oppure con Claude se si avvia il programma a parte con la propria chiave.
9. **Dopo la partita**: grafico dell'oro, momenti decisivi, cose che si ripetono nelle ultime dieci, clip delle giocate migliori (spente all'inizio).

## Mappa del codice

| Parte | File |
| --- | --- |
| Programma locale: client, partita, server HTTP ed eventi | `companion/server.mjs`, `companion/client.mjs`, `Avvia.bat` |
| Finestre sopra il gioco | `companion/overlay.mjs`, `companion/overlay.ps1`, `companion/Overlay.cs`, `js/overlay.js`, `js/panels.js`, `js/align.js` |
| Programmi facoltativi: Discord e Claude | `bot/`, `coach/`, `companion/feed.mjs`, `Avvia-discord.bat`, `Avvia-coach.bat` |
| Estrazione casuale | `js/draft.js`, `js/champions.js` |
| Composizione, sinergie, danni | `js/comp.js`, `js/traits.js`, `js/damage.js` |
| Stima della draft, scelte e ban | `js/odds.js`, `js/advisor.js`, `js/stats.js` |
| Partita in corso | `js/coach.js`, `js/board.js` |
| Oggetti e minion | `js/shop.js`, `js/counter.js` (perché un oggetto serve contro di loro), `js/scout-notes.js`, `js/knowledge.js`, `js/builds.js`, `js/matchups.js`, `js/starts.js`, `js/choice.js` |
| Minimappa | `js/eye.js` (riconoscimento), `js/eye-worker.js` (cattura), `js/sight.js` (pannello), `js/wave.js` (ondate), `js/alarm.js` (avvisi), `js/trace.js` (ultimo avvistamento), `js/heat.js` e `js/prowl.js` (mappa di calore) |
| Preparazione e scouting | `js/setup.js`, `js/intel.js`, `js/prep.js`, `js/scout.js`, `js/people.js` |
| Coach a richiesta | `js/ask.js`, `js/voice.js` |
| Oro, riepilogo, clip | `js/gold.js`, `js/charts.js`, `js/diary.js`, `js/habits.js`, `js/review.js`, `js/moments.js`, `js/clips.js` |
| Interfaccia | `index.html`, `css/style.css`, `js/app.js`, `js/plan.js`, `js/serious.js`, `js/live.js`, `js/demo.js`, `js/audio.js` |
| Dati e addestramento | `tools/stats/`, `tools/sync-ddragon.mjs`, `tools/sync-map.mjs` |

`js/stats.js`, `js/board.js`, `js/damage.js`, `js/builds.js`, `js/matchups.js`, `js/starts.js`, `js/choice.js`, `js/knowledge.js`, `js/runes.js`, `js/prowl.js`, `js/style.js`, `js/ddragon.js` e `js/mapicons.js` sono generati: valuta chi li genera e la coerenza dei valori, non lo stile.

## Affermazioni da mettere alla prova

**Statistiche**
- Draft: regressione su 223.513 partite, provata su 33.527 successive; accuratezza 54,1% e buona calibrazione.
- Partita: 72% di accuratezza complessiva. Drago 9 punti, Barone 18, inibitore 23.
- Oggetti: a parità di campione e avversario, seguire il primo consiglio vale 0,76 punti (±0,08) con i matchup e 0,5 (±0,08) senza, sul 20% di partite più recenti. Su una finestra precedente la differenza era più piccola (0,51 contro 0,39): valuta se il miglioramento è solido. La soglia del 10% è stata scelta su partite diverse da quelle della prova.
- Oggetti di partenza: sul 20% di partite più recenti, chi parte con il consigliato è avanti al 15' 1,97 volte in più su 100 (±0,26); sulla vittoria +0,19 (±0,26), cioè niente di misurabile.
- Situazionali: `tools/stats/choice.py` sceglie la soglia su 6 milioni di acquisti e la conferma su 1,5 milioni più recenti: 4,8% degli acquisti, +1,23 vittorie su 100 ognuno (±0,52), +0,90 in corsia (±0,66). Il criterio (la soglia più prudente che conserva l'80% del guadagno massimo) è nostro, ed è stato fissato dopo avere guardato le curve e altre versioni della regola anche sulle partite di conferma: quanto pesa? Contro la regola precedente, con le soglie decise a occhio, il miglioramento sulle partite recenti è +0,02 (±0,03): non dimostrato.
- L'errore conta una volta sola gli acquisti della stessa partita. Il guadagno si stima pesando di più le scelte rare: regge se le probabilità di scelta sono stimate male?
- Il confronto è tra chi ha comprato il consigliato e chi ha comprato altro, non un esperimento: quanto può pesare che i due gruppi siano diversi?
- "Chi usa spesso un campione vince 3,6 punti in più."
- I dati vengono da classificate singole nordamericane di livello alto, patch 16.1-16.17: quanto si possono trasferire a cinque amici che giocano insieme?

**Minimappa**
- 73% dei nemici trovati in uno sguardo, nessun posto sbagliato, 3 falsi su 776, su 97 immagini **ricostruite** mai usate per la taratura.
- Da 0,1 a 0,7 secondi dall'icona alla voce, con uno schermo finto.
- Mappa di calore: su partite mai viste indovina il terzo di mappa nel 49,7% dei casi, contro il 47,8% di "è ancora lì vicino". Il guadagno basta per mostrarla?

**Sicurezza e privacy**
- Il programma locale ascolta solo su `127.0.0.1` e non manda niente fuori dal PC. Nel client scrive solo la sua pagina di rune e il suo set di oggetti, su richiesta, senza toccare quelli di chi gioca.
- Fuori dal PC esce qualcosa solo con le parti accese apposta: la voce del bot Discord, le domande a Claude (senza nomi di giocatori), la voce mandata dal browser al suo servizio di trascrizione.
- Dei tasti si guardano solo Tab, Alt, Ctrl+Maiusc+H e quello del coach. Il microfono ascolta solo con il tasto premuto e non finisce nelle clip.
- La chiave di Claude resta in `coach/chiave.txt` e non arriva mai alla pagina.
- La password del client non arriva mai alla pagina.
- Le immagini dello schermo non escono dal browser.

## A. Audit: cosa controllare

1. **Correttezza.** Regole di estrazione (uniformità, vincoli in conflitto, pool vuoti), draft con ordine e formati diversi, scambi, remake, riconnessioni, modalità diverse dalla Landa, squadra rossa, partita già iniziata, nomi duplicati o mancanti, campioni con forme o nomi interni particolari.
2. **Sicurezza.** Controllo dell'host e DNS rebinding, percorsi dei file, altri siti o programmi che leggono `/live`, uso di `rejectUnauthorized: false`, lockfile, inserimento di nomi dei giocatori nella pagina, dati salvati alterati, download verificato in `Avvia.bat`, percorsi con spazi o caratteri speciali.
3. **Statistica.** Fughe di informazione tra addestramento e prova, confusione tra causa ed effetto (chi è avanti compra prima), campioni con pochi dati, somma di voci correlate, calibrazione agli estremi, valori assurdi in casi rari. Cerca frasi dell'interfaccia più sicure dei numeri che hanno dietro.
4. **Consigli di gioco.** Prova almeno dieci situazioni diverse e segnala consigli sbagliati, contraddittori, ripetitivi, impossibili o arrivati tardi. Controlla che gli acquisti cambino con l'avversario di corsia e che il motivo scritto sia vero, poi oggetti incompatibili, stivali doppi, inventario pieno, oro insufficiente.
5. **Minimappa.** Falsi allarmi, icone sovrapposte, ping, scale e lati diversi, più monitor, HDR, colori per daltonici, minimappa girata per la squadra rossa se il gioco lo consente, alt-tab, perdita della condivisione, avvisi ripetuti, consumo di CPU e memoria in una partita di 40 minuti.
6. **Regole di Riot.** Cerca le regole ufficiali aggiornate e citale con il link e la data. Classifica ogni funzione come consentita, incerta o vietata: lettura della draft, consigli su scelte e ban, import di rune e oggetti, scouting, consigli in partita, valore degli obiettivi, jungler, minimappa, avvisi di pericolo, mappa di calore, coach con Claude, voce. Verifica che README e interfaccia descrivano il rischio in modo onesto. Se una fonte non è raggiungibile, scrivilo.
7. **Interfaccia.** Telefono e computer, tastiera, lettore di schermo, contrasto, movimento ridotto, testi italiani, stati vuoti e di errore, chiarezza per chi non conosce il progetto.
8. **Qualità.** Doppioni, codice morto, funzioni fragili, prestazioni, test che non dimostrano quello che dichiarano, parti senza test, differenze tra README e codice.

## B. Prova in partita personalizzata

Situazione di partenza, verificata solo con dati finti:

- In personalizzata il gioco può non indicare i ruoli: l'app li deduce dai campioni. Contro i bot il "jungler" può quindi essere sbagliato, e con pochi bot può non esserci.
- La minimappa si può usare su tutta la Landa, anche nello Strumento di allenamento e con un solo bot; il menu **Cerca** sceglie chi seguire. I tempi di drago e Barone compaiono solo nella modalità classica.
- Le probabilità di vittoria vengono da classificate tra giocatori forti: contro i bot non significano niente.
- Se nella personalizzata ci sono almeno tre dei campioni estratti o scelti, a fine partita il risultato finisce nel registro vero.
- La personalizzata non azzera il rischio per l'account: Vanguard è attivo anche lì.

Cosa devi produrre:

1. **Via libera o no**, separato per l'app senza minimappa e per la minimappa. Elenca solo i problemi che bloccano la prova.
2. **Controlli prima di iniziare**, al massimo dieci: PC, browser, schermo senza bordi, voce, seconda finestra, cosa fare se qualcosa non parte.
3. **Copione** da circa 30 minuti in tre passaggi: da solo nello Strumento di allenamento, da solo contro cinque bot, poi in cinque contro bot o altri amici. Per ogni passo: cosa fare, cosa deve succedere, come capire se è fallito. Deve provocare apposta i casi difficili: jungler che entra ed esce dalla nebbia, icone sovrapposte, ping, morte e ritorno in base, alt-tab, client chiuso e riaperto, squadra blu e rossa, minimappa piccola e grande.
4. **Soglie per dire "funziona"**. Parti da queste, che sono una mia proposta, e correggile motivando:
   - avviso entro 1 secondo in almeno 8 apparizioni su 10 tra quelle che durano più di 2 secondi;
   - al massimo un falso allarme ogni 30 minuti;
   - posto annunciato giusto in almeno 9 casi su 10;
   - nessun blocco della pagina e nessun calo di FPS che si noti giocando;
   - nessun consiglio che chi gioca giudichi dannoso.
5. **Quando fermarsi**: i segnali per cui si spegne subito tutto.

## C. Monitoraggio e miglioramenti

Oggi, a fine partita, restano nel browser il risultato, i recall, i minion, le morti, l'oro, i momenti decisivi e i consigli mostrati con il voto di chi gioca (ultime cinquanta partite). **Non resta niente** di quello che si legge dalla minimappa. Progetta un registro di sessione che copra quello che manca, senza costruirlo:

1. **Cosa salvare**: ora di gioco, consigli mostrati e letti, avvistamenti con posto e punteggio, minimappa trovata o persa, tempo di ogni lettura, errori, collegamento perso, probabilità stimata nel tempo, oggetti consigliati e comprati. Per ogni voce spiega a quale domanda risponde; togli quelle che non servono.
2. **Privacy**: solo sul PC di chi gioca, esportabile con un gesto, senza nomi dei giocatori. Le immagini della minimappa solo se chi gioca lo chiede.
3. **Verità di confronto**: come sapere se un avviso era giusto o mancato, per esempio con un video della partita e un modo rapido per segnare gli errori. Indica quante apparizioni servono perché le percentuali abbiano senso.
4. **Voto di chi gioca**: tre o quattro domande a fine partita, e un modo per segnare un consiglio come utile, inutile o sbagliato senza distrarsi.
5. **Ciclo di miglioramento**: come passare dai dati a una modifica, come verificare che non peggiori altro, e come evitare di regolare le soglie sulle stesse partite usate per giudicarle.

## Limiti già noti

Non riportarli come scoperte, ma dicci se sono più gravi di come li descriviamo.

- Sul gioco vero c'è una sola prova: strumento di allenamento, un giocatore contro un bot, 1920×1080, Senza bordi. Riquadri e numeri del tabellone si vedevano al posto giusto. Tutto il resto (partita da dieci, import nel client, minimappa, clip, coach) è stato provato solo con client, partite e schermi finti.
- Nel repository non ci sono test automatici del browser. Le prove con Chromium sono state fatte durante lo sviluppo e non sono incluse.
- `Avvia-discord.bat` e `Avvia-coach.bat` non risultano mai provati su Windows. Con Schermo intero le finestre sopra il gioco sono state provate solo con Wine, su una finestra finta.
- Il coach è stato provato con un Claude finto, il bot con un Discord finto.
- L'API del client non è supportata ufficialmente da Riot e può cambiare.
- La lettura della minimappa non è approvata da Riot.
- Le ondate (`js/wave.js`) sono state provate su una sola minimappa vera e su partite simulate, mai dal vivo.
- `Scarica-partite.bat` è stato provato solo con un Riot finto, e su Windows solo con Wine.
- `npm run statistiche` è stato provato per intero solo su un pezzo di archivio (11.000 partite, dove alcuni test non passano per i pochi dati). Con l'archivio completo sono stati lanciati i singoli programmi.
- Ultimo avvistamento e lettura senza condivisione sono stati provati solo con Wine e una finestra finta, mai sul gioco vero.
- L'archivio di partite usato per le statistiche non dichiara una licenza; nel repository ci sono solo medie.
- Voti e tratti dei campioni in `js/traits.js` sono curati a mano.
- Per rifare le statistiche servono 16,5 GB di dati: se non li scarichi, limita il giudizio al metodo e ai valori presenti.

## Come rispondere

In italiano, chiaro anche per chi non programma, in quest'ordine:

1. **Giudizio in cinque righe**: si può usare così? Quali sono i tre problemi principali?
2. **Problemi**, dal più grave. Per ognuno: gravità (critica, alta, media, bassa), file e riga, come riprodurlo, effetto per chi gioca, correzione proposta, e se è **confermato** (l'hai riprodotto) o **sospetto**.
3. **Affermazioni verificate**: tabella con vera, falsa o non verificabile, e con quale prova.
4. **Regole di Riot**: tabella per funzione, con fonte.
5. **Prova in personalizzata**: via libera, controlli, copione e soglie, su una pagina da tenere aperta mentre si gioca.
6. **Monitoraggio**: tabella delle voci da registrare, poi il ciclo di miglioramento.
7. **Cosa non hai controllato** e perché.
8. **Prossimi passi**: al massimo dieci, in ordine di utilità rispetto alla fatica, divisi tra "prima della personalizzata" e "dopo".

Preferisci pochi problemi dimostrati a molti ipotetici. Se una parte è fatta bene, basta una riga.
