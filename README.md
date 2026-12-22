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

## Metterlo online

È un sito statico: basta GitHub Pages (Settings, Pages, "Deploy from a branch", cartella `/`).

## Struttura

| File | Contenuto |
| --- | --- |
| `js/champions.js` | Ruoli classici e alternativi di ogni campione, curati a mano |
| `js/draft.js` | Regole di estrazione, senza interfaccia |
| `js/app.js` | Interfaccia e animazioni |
| `js/audio.js` | Effetti sonori sintetizzati |
| `js/ddragon.js`, `assets/` | Titoli e immagini, generati da `npm run sync` |
| `tests/` | Test delle regole (`npm test`) |

## Quando esce un campione nuovo

Online compare da solo: l'app chiede a Data Dragon la patch corrente e ne deduce il ruolo dalla classe. Per averlo anche offline e con il ruolo giusto, aggiungi una riga in `js/champions.js` e lancia `npm run sync` (serve ffmpeg).

---

Elo Rip Dur1 was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
