# Elo Rip Dur1

Randomizer per le partite di League of Legends della squadra: a ognuno dei cinque tocca un ruolo a caso e poi un campione a caso, adatto a quel ruolo. Si ispira al Team Randomizer di [elo.rip](https://elo.rip).

## Come si usa

Apri `index.html` nel browser: non c'è niente da installare o compilare. In alternativa `npm start` lo serve su http://localhost:8080.

1. **Estrai la squadra**: le colonne sono sempre Top, Jungle, Mid, ADC e Support, e i nomi si mescolano finché ognuno trova il suo posto. Poi si apre un portale alla volta, dal top al support, e il rullo rallenta fino al campione. La barra spaziatrice fa partire l'estrazione, Esc la salta.
2. Se un pick non piace, **Rilancia** lo cambia (un rilancio a testa, regolabile).
3. Il **lucchetto** blocca un campione: **Rifai i campioni** cambia solo gli altri, **Scambia i giocatori** rimescola solo i nomi, a campioni fermi.
4. A fine partita segna **Vittoria** o **Sconfitta**: il conto si tiene da solo, anche per giocatore.

Altre regolazioni:

- **Suspense**: Rapida, Normale o Infarto. Nelle ultime due il rullo ogni tanto finge di fermarsi.
- **Squadra**: chi c'è stasera, i nomi, e un ruolo fisso per chi lo vuole.
- **Regole**: pick alternativi, campioni senza ripetizioni, mai lo stesso ruolo di fila, sfida della partita.
- **Campioni**: il pool di ogni ruolo, modificabile con un tocco.

Tutto resta salvato nel browser di chi lo usa.

## Come giocarla

Sotto la formazione c'è il piano per quella composizione: come si vince, come si affronta uno scontro passo per passo, le sinergie tra i campioni, cosa fare nelle tre fasi della partita, un compito a testa e i punti deboli.

Se scrivi i campioni nemici, la pagina confronta le due squadre e dà una **stima di vittoria** con le voci che la compongono. Nasce solo dalle composizioni (danni, controlli, prima linea, sinergie), non da statistiche di partite vere, e per questo resta tra il 38% e il 62%.

## Dal vivo, dal client di LoL

Una pagina web da sola non può leggere il client: serve un piccolo programma sul PC di chi gioca.

1. Scarica il progetto (Code, Download ZIP) e scompattalo.
2. Doppio clic su `Avvia.bat`. Se Node.js non c'è ne scarica una copia da nodejs.org, circa 90 MB, solo la prima volta e senza installarla. Windows può chiedere conferma perché il file arriva da internet.
3. Si apre l'app su http://127.0.0.1:4321 e da lì si collega da sola a ogni partita.

Su Mac, o se Node.js c'è già: `npm run live`. Se il gioco è in una cartella insolita: `Avvia.bat --lol "D:\Giochi\League of Legends"`.

- **Selezione**: chi ha già preso il campione estratto e chi no, ban, danni fisici e magici delle due squadre, stima, contromisure. Se un campione è bannato o preso, **Estrai un altro** lo sostituisce senza spendere rilanci.
- **Partita**: come sta andando e che strade avete, con la possibilità di farsele leggere ad alta voce. A fine partita il risultato si segna da solo.

Per vedere tutto senza il client c'è **Guarda una partita finta**.

### Regole di Riot

Il programma legge soltanto, da due indirizzi locali: il client (`/lol-gameflow/v1/gameflow-phase` e `/lol-champ-select/v1/session`) e la [Live Client Data API](https://developer.riotgames.com/docs/lol) della partita. Non accetta partite, non sceglie campioni, non tocca la memoria del gioco e non manda niente fuori dal PC.

I consigli in partita usano solo ciò che i giocatori vedono già (tabellone, annunci, timer degli obiettivi) e propongono più strade. Non ci sono i tempi di ultimate e incantesimi nemici, che le [regole per le app esterne](https://support-developer.riotgames.com/hc/en-us/articles/22698698001939-League-of-Legends) vietano: meglio non aggiungerli. Riot chiede anche di registrare sul suo [portale](https://developer.riotgames.com) le app che usano l'API del client, che non è supportata ufficialmente e può cambiare senza preavviso.

## Metterlo online

È un sito statico: basta GitHub Pages (Settings, Pages, "Deploy from a branch", cartella `/`).

## Struttura

| File | Contenuto |
| --- | --- |
| `js/champions.js` | Ruoli classici e alternativi di ogni campione, curati a mano |
| `js/traits.js` | Voti, tratti e consiglio per ogni campione, curati a mano |
| `js/draft.js` | Regole di estrazione, senza interfaccia |
| `js/comp.js` | Lettura di una composizione: piano, sinergie, stima |
| `js/coach.js` | Lettura di una partita in corso e consigli |
| `js/app.js` | Interfaccia e animazioni |
| `js/plan.js`, `js/live.js` | Sezioni "Come giocarla" e "Dal vivo" |
| `js/demo.js` | La partita finta |
| `companion/server.mjs`, `Avvia.bat` | Il programma che si collega al client |
| `js/audio.js` | Effetti sonori sintetizzati |
| `js/ddragon.js`, `assets/` | Titoli e immagini, generati da `npm run sync` |
| `tests/` | Test delle regole (`npm test`) |

## Quando esce un campione nuovo

Online compare da solo: l'app chiede a Data Dragon la patch corrente e ne deduce il ruolo dalla classe. Per averlo anche offline e con il ruolo giusto, aggiungi una riga in `js/champions.js` e una in `js/traits.js`, poi lancia `npm run sync` (serve ffmpeg).

---

Elo Rip Dur1 was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
