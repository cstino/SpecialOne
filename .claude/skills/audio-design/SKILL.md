---
name: audio-design
description: Audio di SpecialOne: mix di tifo, boato, fischietto, inni, sigle e suoni dell'app; volumi, abbassare la musica sotto un suono importante, varietà dei suoni ripetuti, sblocco dell'audio sul telefono. Usala quando si aggiunge o si cambia un suono (diretta, bustine, LootOne, inni), quando un suono si sente troppo, troppo poco, si ripete uguale o non parte sul telefono.
---

# Audio

Un buon mix è un piccolo albero di canali (musica, effetti, tifo, interfaccia) su cui agiscono i volumi e gli
abbassamenti, più musica che reagisce al gioco invece di un solo giro uguale.

## Dove sta il codice

- Diretta: `campo-live/diretta.js` (tifo in sottofondo su due lettori, boato a ogni gol, fischietto, inno della
  squadra di casa, sigla della competizione nell'intro, con lo sblocco dei suoni passato dall'app tramite
  `window.parent.__s1Suoni`), `src/live/avvio.js` (quali file).
- App: suoni delle bustine e di LootOne nei componenti; i file in `public/suoni-effetti/` e su media.specialonegame.com.

## Regole

1. **Inventario prima di cambiare**: ogni lettore, che file suona e a che volume. Niente volumi sparsi a mano su
   ogni suono: un volume per canale.
2. **Canali**: musica (inni, sigle), tifo (sottofondo), effetti (boato, fischietto, palla), interfaccia (tocchi,
   bustine). Se c'è un cursore del volume, va in decibel: il valore 0-1 al quadrato, e a 0 muto vero.
3. **Il telefono è il caso principale.**
   - **Su iPhone `audio.volume` non ha effetto** (Safari lo tiene a 1): le sfumature e i volumi ridotti fatti con
     `volume` (per esempio il boato piu' lontano per gli ospiti, la sigla che sfuma) su iPhone non si sentono.
     Per un volume vero su iPhone serve Web Audio (`AudioContext` + `GainNode`), oppure file gia' mixati al volume giusto.
   - L'audio parte solo dopo un tocco: lo sblocco va fatto su un gesto dell'utente e riusato (vedi `__s1Suoni`),
     un lettore nuovo creato dopo non suona.
   - Dopo un cambio di scheda o lo schermo spento l'`AudioContext` puo' restare sospeso: si riprende al primo tocco.
4. **Abbassare sotto i momenti importanti**: tifo e musica scendono (circa -12 dB, in 0,25 s) durante il boato o
   l'inno e risalgono dopo (300-500 ms), senza toccare il volume scelto dall'utente: si abbassa un canale a parte.
5. **Suoni ripetuti**: piu' versioni dello stesso suono e piccole variazioni di altezza (±1 semitono) e volume
   (±2 dB), mai lo stesso file uguale dieci volte di fila; un numero massimo di suoni sovrapposti.
6. **Margine**: la somma dei suoni non deve saturare. Picco reale sotto -1 dBTP, volume medio intorno a -18 LUFS
   per il telefono. Si misura con `ffmpeg -i file -af ebur128=peak=true -f null -`.
7. **Verifica**: nella pagina di prova (o in diretta) il primo suono parte dal tocco vero; dopo muto e riattiva
   torna; dopo una ricarica non suonano due copie; cambio di scheda e ritorno. Ascoltare non si può da qui: si
   chiede al committente il momento piu' affollato (gol con inno) e un passaggio tranquillo, dal telefono.

## Trappole

- Un lettore nuovo per ogni suono sul telefono non suona e accumula memoria: si riusa sempre lo stesso.
- Una sfumatura che riporta il volume a 1 cancella la scelta dell'utente.
- Musica a strati partita da lettori separati si sfasa nel tempo: un solo flusso o Web Audio con un orologio unico.
- Un'esultanza che riparte su ogni ricarica o replay.

## Riferimenti

- `references/originale-adaptive-music.md`: musica a strati e a segmenti, intensita' con isteresi (originale,
  esempi Godot: prendere l'idea). `game-feel`: quando un suono accompagna un effetto visivo.
