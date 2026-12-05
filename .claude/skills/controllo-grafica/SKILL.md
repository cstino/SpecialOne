---
name: controllo-grafica
description: Controllo automatico della grafica di SpecialOne su tutti gli schermi (telefoni, iPhone Duo, tablet, PC) e in tutte le sezioni, menu, schede e finestre, con correzione dei difetti trovati. Usalo dopo ogni modifica all'interfaccia (componenti, styles.css), prima di proporre un push, e quando il committente segnala qualcosa che «non va bene» su un dispositivo.
---

# Controllo della grafica

Lo strumento è `tools/grafica/controlla.mjs`. Apre l'app in un browser senza finestra, entra con l'utente del
committente **in sola lettura** (ogni scrittura verso il database viene fermata nel browser), passa da tutte le
sezioni di tutte le sue leghe, apre le schede interne, il menu laterale, la scheda giocatore, il tabellino, la
partita animata e l'apertura di una bustina dell'album (acquisto annullato, strappo col dito vero), e **misura** i difetti. Niente screenshot: ogni difetto è un numero (il committente non
vuole screenshot).

## Quando

- Dopo ogni modifica che tocca l'interfaccia: sulle sezioni toccate, con `--sezioni=` e `--schermi=telefoni`.
- Prima di dire che un lavoro di grafica è finito: giro `rapido` completo.
- Quando il committente segnala un difetto su un dispositivo: prima si riproduce col controllo (lo schermo giusto
  in `tools/grafica/schermi.mjs`), poi si corregge, poi si riprova.
- Mai durante la simulazione delle 22:00 (pesa sul server del Mac).

## Come

```bash
node tools/grafica/controlla.mjs                                    # 5 schermi, tutto (circa mezz'ora)
node tools/grafica/controlla.mjs --schermi=tutti                    # 13 schermi (lento)
node tools/grafica/controlla.mjs --schermi=duo --sezioni=table,squad --leghe=63
node tools/grafica/controlla.mjs --cartella=../SpecialOne-s4         # il codice di un'altra worktree
```

Altre opzioni: `--ispeziona=<selettore css>` stampa posizione, misure, griglia e figli degli elementi (serve per
capire la causa prima di correggere); `--campioni-live=N` quanti campioni da 4 secondi prendere nella partita live;
`--senza-schede`, `--senza-extra` per giri veloci; `--porta=` se gira già un altro controllo.

Gruppi di schermi: `rapido`, `telefoni`, `duo`, `tutti`; oppure nomi separati da virgola. Il giro lungo va in
sottofondo. Il rapporto è in `tools/grafica/rapporto/rapporto.md` (più `rapporto.json` con tutte le misure).
Esce con codice 1 se ci sono difetti gravi.

## Il giro di correzione

1. Lancia il controllo e leggi il rapporto.
2. Correggi in quest'ordine: **gravi** (pagina che scorre di lato, elemento fuori schermo, finestra che esce,
   bottone coperto, video tagliato), poi **medi** (testo tagliato, testi sovrapposti, immagine deformata), poi gli
   errori dell'app. I **lievi** (bersagli piccoli, testo minuscolo) solo se il committente lo chiede o se
   costano poco: molte etichette piccole sono una scelta di stile.
3. Ogni correzione è CSS o markup mirato al caso: una `@media` sulla misura giusta, `min-width: 0`, `overflow`
   e `text-overflow`, `object-fit`. Non si cambia l'aspetto sugli schermi dove era già giusto: il rapporto dice su
   quali schermi c'è il difetto, la correzione vale solo lì.
4. Rilancia il controllo **sugli stessi schermi e sezioni** e verifica che il difetto sia sparito e che non ne
   siano nati altri. Poi un giro `rapido` completo prima di chiudere.
5. Se un difetto è voluto (es. un'animazione che esce dallo schermo apposta), aggiungilo a
   `tools/grafica/eccezioni.json` con il motivo, così non torna nel rapporto:
   `[{ "tipo": "testo-tagliato", "dove": "parte del nome dell'elemento", "scenario": "parte del nome della sezione", "motivo": "perché va bene così" }]`
6. Riferisci al committente: cosa c'era, cosa hai corretto, cosa resta e perché. Fagli guardare dal telefono le
   correzioni più visibili. Niente push senza il suo ok
   (push solo a fine giro).

## Cosa sapere

- Le sezioni si leggono da sole dal tipo `GameView` di `GameNav.tsx` della cartella provata: una sezione nuova entra
  nel controllo senza toccarlo.
- Misura anche dentro gli iframe grandi (la partita live gira in un iframe) e aspetta la fine delle animazioni
  finite prima di misurare; i testi che pulsano all'infinito sono esclusi dal controllo delle sovrapposizioni.
- Prima di correggere un difetto, verifica che non sia un effetto del momento (animazione, popup passeggero):
  rimisura con `--ispeziona` o con più campioni.

- **Sola lettura** (deciso col committente il 5/12/2026): le funzioni del database che possono scrivere si
  eseguono dentro una transazione annullata (l'app riceve la risposta vera, il database resta com'era);
  inserimenti diretti nelle tabelle, funzioni edge e caricamenti vengono fermati. Elenco in fondo al rapporto.
- La presentazione dell'ultima partita non vista si apre da sola: il controllo la chiude (la partita risulta vista
  solo nella memoria della pagina, non nel database).
- **Margini di sicurezza**: il browser automatico dà sempre 0 per `env(safe-area-inset-*)`, quindi il controllo li
  riscrive nei file serviti coi numeri di `schermi.mjs` (campo `margini`). Il controllo **zona-di-stato** segnala i
  bottoni nella striscia laterale dove il Duo tiene ora e batteria: a destra per 80 punti col telefono chiuso, a
  sinistra per 119 punti aperto in orizzontale. Regola per la grafica: ogni schermata a tutto schermo e ogni bottone
  in un angolo aggiungono `env(safe-area-inset-left/right)` **a tutte le larghezze**, non solo sotto i 900px: il Duo
  aperto in orizzontale è largo 951 e usa la disposizione da PC.
- Misure del Duo (5/12/2026, dalla sessione Rift Vault, ricavate dalle foto del committente): chiuso 466×678, chiuso
  girato 678×466, aperto 669×951, aperto girato 951×669.
- **Blocchi solo su iPhone** (Safari che si pianta): nessun browser automatico li riproduce, nemmeno `--motore=webkit`
  (WebKit per Mac), che serve solo a far emergere i difetti di WebKit. Regole imparate sul telefono vero:
  niente `backdrop-filter` su elementi fissi o sopra pagine pesanti; mai la pagina intera disegnata dietro a un
  effetto 3D a tutto schermo (nasconderla con `visibility: hidden`); niente animazioni infinite su elementi
  sfocati; un solo contesto audio riusato, creato dentro un tocco (crearne uno per suono bloccava la bustina).
  Per isolare la causa sul telefono si usano interruttori di prova nell'indirizzo (es. `?anteprima=bustina&prova=muto`).
- La partita live della Season 4 sta nella worktree `SpecialOne-s4`: per controllarla si usa `--cartella`.
- Se cambi `misure.js` per aggiungere un controllo, provalo prima su una sezione con `--schermi=iphone
  --sezioni=overview` e guarda che non dia falsi allarmi.
