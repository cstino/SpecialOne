---
name: web-game-playtest
description: Prova di gioco nel browser per SpecialOne con input veri (tocchi, clic, tasti, trascinamenti) e controllo del risultato: stato prima → azione → stato dopo, errori del browser, catture. Usala per provare la diretta (pagina di prova del campo 2D), l'apertura di una bustina, un flusso di gioco con tocchi su telefono, o per riprodurre un difetto segnalato. Non per misurare l'impaginazione su tutti gli schermi (quello è controllo-grafica).
---

# Prova di gioco nel browser

Dimostrare un breve percorso del giocatore nella versione che gira: prima → input → dopo, con le prove del
browser. Complementare a `controllo-grafica` (che misura le schermate ma non gioca).

## Strumenti

- `scripts/playtest.mjs` (copia dell'originale): esegue un piano JSON di passi (`visible`, `expectText`,
  `expectState`, `tap`, `click`, `press`, `hold`, `holdTouch`, `drag`, `capture`), scrive `report.json` e le catture.
  I piani sono dati, mai codice. Apre solo un file HTML locale (`--file`) o un indirizzo locale
  (`http://127.0.0.1:…`). Si lancia dalla cartella del progetto (qui c'è playwright).
- **Pagina di prova della diretta, senza accesso**: `node campo-live/prova/costruisci.mjs <uscita>.html` crea un
  unico file HTML con motore, campo e due squadre di prova. È il caso ideale per `--file` (prova offline: segnala
  anche richieste verso altri file).
- **Pagine dell'app con l'accesso** (live.html di una partita vera, album, mercato): il runner non sa entrare.
  Si usa `tools/grafica/controlla.mjs`, che entra in sola lettura con l'utente del committente, con `--valuta=`
  per le azioni, oppure si aggiunge al controllo un passo di prova. Mai una sessione con scrittura sul database vero.

```bash
node campo-live/prova/costruisci.mjs /tmp/.../campo.html
node .claude/skills/web-game-playtest/scripts/playtest.mjs /tmp/.../campo.html --file \
  --plan /tmp/.../piano.json --out /tmp/.../giro-01            # cartella nuova ogni volta
```

## Come si lavora

1. Stabilisci da dove si parte, i comandi veri e il risultato atteso. Cartelle di uscita e piani nella scratchpad,
   mai nel progetto.
2. Scegli un **prima → input → dopo** osservabile, piu' una strada alternativa e la ripartenza (ricarica): un'azione
   deve contare una volta sola. Tenere premuto un tasto o un tocco non deve ripetere l'azione.
3. Aspetta uno stato interattivo (il canvas compare prima che la scena sia pronta), poi tocchi veri. Mai cambiare lo
   stato a mano per far passare la prova.
4. Telefono (`"viewport": [390, 844], "touch": true`) e PC (`[1440, 900]`); per i tocchi sul canvas si usano
   frazioni del rettangolo (es. `["canvas", 0.5, 0.75]`), non pixel.
5. Leggi `report.json`: eccezioni, errori in console, richieste fallite. **Le catture non le guardo io** (memoria
   «Niente screenshot»): verifica con stato e misure; le catture utili si mandano al committente con
   SendUserFile solo se le chiede o servono a decidere.
6. Se si corregge qualcosa: rigiocare lo stesso piano sulla versione nuova, in una cartella nuova.

## Trappole

- Una prova che passa senza che sia successo niente: controllava un valore già vero. Prima fissa lo stato di
  partenza, poi produci un risultato diverso.
- Tocchi che mancano il bersaglio su schermi ad alta densità: frazioni del rettangolo, non coordinate fisse.
- Un tasto tenuto non fa niente: fuoco, sovrapposizioni o pausa. Usa `down`/`up` attorno al cambio di stato.
- Il runner non è una sandbox: solo pagine nostre.
- Mai durante la partita delle 21:00 sul Mac.

## Riferimenti

- `references/originale-browser-plans.md`: tutti i passi, tocchi sul canvas, `render_game_to_text`
  (un aggancio di sola lettura per la pagina di prova, mai nella versione pubblicata), video.
