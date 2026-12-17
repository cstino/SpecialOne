---
name: game-feel
description: Sensazione di gioco («juice») per SpecialOne: tremolio dello schermo che si spegne da solo, micro-pause, rimbalzi con overshoot, schiacciamento, lampi, numeri che saltano. Usala quando un momento della diretta (gol, parata, palo, cartellino, VAR, fischio finale) o dell'app (bustina, ricompensa, firma, promozione) funziona ma «non si sente», o quando il committente dice che un'animazione è piatta o scadente. Non per la logica del motore (engine/, motore-live/), non per l'impaginazione (controllo-grafica).
---

# Sensazione di gioco (juice)

Rendere un'azione che già funziona piacevole da vedere: lo stile è quello di EA FC (memoria «Grafica da videogioco»).
Si tocca solo la **scena**: mai il motore, mai i risultati, mai il tempo della partita sul server.

## Dove sta il codice

- Diretta: `campo-live/diretta.js` (disegno, scene di gol, cartellini, VAR, card degli esiti), `campo-live/regia.js`
  (quanto dura ogni momento), `src/live/` (avvio, figure). Il tempo della diretta lo decide la regia: un effetto
  non deve fermarlo né accelerarlo.
- App: componenti React in `src/components/` e animazioni in `src/styles.css` (CSS prima di JS quando basta).
- Esiste gia' un riconoscimento di `prefers-reduced-motion` in diretta.js e in styles.css: ogni effetto nuovo lo rispetta.

## Come si lavora

1. **Trova l'evento vero.** Si aggancia a un cambio di stato che esiste già (evento `gol`, `esito` di un tiro,
   `rosso`, bustina aperta, firma riuscita), mai a un controllo fatto a ogni fotogramma. Se il momento si può
   rivedere (replay, ricarica della pagina), l'effetto non deve ripartire due volte.
2. **Dai un livello a ogni evento** e usa sempre lo stesso pacchetto per livello, così il gioco resta proporzionato:

   | Livello | Tremolio («trauma») | Micro-pausa | Particelle | Esempi |
   |---|---|---|---|---|
   | piccolo | 0,10-0,20 | nessuna | 0-4 | passaggio chiave, parata facile, tocco su un bottone |
   | medio | 0,30-0,50 | 40-60 ms | 6-12 | palo, parata difficile, cartellino giallo, figurina rara |
   | grande | 0,70-1,00 | 100-150 ms | 20-40 | gol, rosso, rigore parato, fischio finale, figurina ultimate |

   Si parte con 2-3 canali e se ne aggiunge uno alla volta finché il momento si legge. Un piccolo cambio di posa
   spesso fa più di un tremolio. Micro-pause e tremolio forte solo dal livello medio in su.
3. **Ogni cosa che si muove ha la sua curva**: overshoot per le comparse (`cubic-bezier(.34,1.56,.64,1)`),
   ease-out per fermarsi, ease-in solo per la rincorsa. Il controllo diretto (tocchi, cambi) resta immediato.
4. **Tremolio a «trauma»**: un valore 0-1 che gli eventi alzano e che scende da solo (1-1,5 al secondo, misurato
   con `performance.now()`, non con i fotogrammi). Lo spostamento è trauma² per somme di seni a frequenze diverse,
   mai un `Math.random()` a ogni fotogramma (vibra come una radio). Si scuote il contenitore della scena, mai le
   coordinate dei giocatori o della palla.
5. **Accessibilità**: con `prefers-reduced-motion` niente tremolio né zoom (resta il colore); lampi grandi al massimo
   3 al secondo (WCAG 2.3.1). Senza effetti e senza audio il momento deve capirsi lo stesso.
6. **Verifica**: due eventi a 30 ms l'uno dall'altro non devono lasciare la scena spostata o ingrandita; a fine
   effetto ogni valore torna a riposo; cambiando pagina a metà effetto niente resta appeso (timer e
   `requestAnimationFrame` cancellati). Poi `controllo-grafica` sulla sezione, e il committente guarda sul telefono:
   le animazioni brutte si tolgono invece di rattoppare (memoria «Grafica da videogioco»).

## Trappole

- **Tremolio che non si spegne**: decade col tempo vero e alla fine si azzera esatto.
- **Effetto su ogni evento**: i momenti di routine (passaggi, rimesse) restano senza o al livello piccolo, se no
  stanca e nasconde i momenti veri.
- **Pausa che sembra lag**: sotto i 150 ms, e i tocchi dell'allenatore durante la pausa non si perdono.
- **Audio durante la micro-pausa**: il suono non si ferma; pause corte, o il boato parte a fine pausa.
- **Effetti costosi sul telefono**: niente `filter`/`box-shadow` animati su molti elementi; si anima `transform` e
  `opacity`. Le particelle si riusano.
- **Niente riquadri** (memoria «Niente card»): l'effetto sta sull'immagine, non in un box che compare.

## Riferimenti

- `references/originale-feedback-recipes.md`: curve, lampo, spinta, numeri che salgono, particelle (originale, esempi
  Godot/Unity: prendere l'idea, non il codice).
- `audio-design`: il suono di ogni pacchetto. `web-game-playtest`: provare l'effetto con tocchi veri.
