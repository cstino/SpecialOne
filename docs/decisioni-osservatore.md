# Osservatore — decisioni (16/12/2026)

Nuova sezione **Osservatore** nel menu Gestione. Specifica concordata col committente il 16/12/2026.
Si appoggia al potenziale per lega (`private.potenziale(lega, giocatore)`, migrazione
`20261216100000_potenziale_per_lega.sql`): l'osservatore non rivela mai il numero, solo un giudizio.

## 1. Ingaggio

- Facoltativo. Senza osservatore non si vedono giudizi e non si possono chiedere svincolati.
- Tre livelli, stipendio annuale fisso, non trattabile, che **pesa sul tetto ingaggi** come un giocatore:

  | Livello | Stipendio in Serie F (tetto 80 M€) | Altre leghe | Errore sul giudizio |
  |---|---|---|---|
  | Economico | 1 M€ | 1,25% del tetto | 5 su 10 |
  | Medio | 2,5 M€ | 3,125% del tetto | 3 su 10 |
  | Top | 5 M€ | 6,25% del tetto | 1 su 10 |

- Contratto di una stagione. Si cambia o si licenzia solo in off-season (altrimenti: top per un giorno,
  si guarda tutto, si licenzia). Il primo ingaggio si può fare in qualunque momento.
- Ingaggio e licenziamento vanno nel registro `transactions`.

## 2. Giudizio sul potenziale

| Giudizio | Potenziale |
|---|---|
| Nulla di eccezionale | < 75 |
| Nella media | 75–79 |
| Potenziale campione | 80–85 |
| Potenziale leggenda | ≥ 86 |
| Ha già raggiunto il suo potenziale | overall ≥ potenziale |

- Copre tutti i giocatori **non del vivaio**: prime squadre di tutti i club e svincolati. Il vivaio
  continua a dare il suo range in base ai punti spesi.
- Quando sbaglia, dà la categoria **accanto** (mai due salti).
- Il giudizio è **fisso** per coppia (osservatore della squadra, giocatore): riaprire la scheda non lo cambia.
  Cambiando osservatore in off-season i giudizi si rifanno.
- Visibile solo alla squadra che ha l'osservatore, nella scheda del giocatore. Il potenziale vero resta
  chiuso (RLS / grant di colonna).

## 3. Ricerca di uno svincolato

- Una richiesta ogni **4 giornate**.
- Si chiede: ruolo preciso + fascia d'età (giovane ≤ 23, nel pieno 24–28, esperto ≥ 29).
- Trova solo giocatori ammessi al mercato svincolati: overall 70–75, oppure under 21.
  Fuori dal limite di un giocatore per ruolo al giorno dell'estrazione.
- Più l'osservatore è bravo, più spesso rispetta ruolo ed età (l'errore sul ruolo è un ruolo vicino).
- **Prelazione di un giorno**: per un giorno lo vede e può prenderlo solo chi l'ha cercato; poi entra
  nell'asta normale degli svincolati, aperta a tutti.

## Punti chiusi il 16/12/2026

- **Firma in prelazione**: all'ingaggio teorico del giocatore (`private.ingaggio_teorico`), senza busta.
- **Durata della prelazione**: fino alla prima estrazione delle 21:30 che arrivi almeno 20 ore dopo la richiesta;
  «Lascialo andare» la chiude subito. Alla 21:30 successiva `estrai_svincolati_lega` lo mette all'asta per tutti.
- **Precisione della ricerca**: rispetta ruolo ed età 9 volte su 10 (top), 7 (medio), 5 (economico); quando sbaglia
  porta un altro ruolo dello stesso reparto o la fascia d'età accanto.
- **Il bravo trova anche giocatori migliori**: fra i candidati pesca con peso exp(k × margine), margine =
  potenziale − overall fino a 20; k = 0 economico, 0,07 medio, 0,15 top.
- **Dai 30 anni** il giudizio è sempre «ha già raggiunto il suo potenziale» (si cala soltanto).
- **Vivaio**: niente giudizio per chi è in cantera o all'asta UNDER; chi è promosso in prima squadra lo riceve.
- **Contratto**: si rinnova da solo di stagione in stagione finché non lo si licenzia (in off-season).
- **Leghe**: interruttore `leagues.osservatore_attivo`, acceso solo in Serie F (65).

## Dove sta

- Migrazione `supabase/migrations/20261216110000_osservatore.sql` (applicata il 16/12/2026): tabelle `osservatori` e
  `osservatore_richieste`, RPC `osservatore_stato/ingaggia/licenzia/giudizio/cerca/firma/lascia`, stipendio dentro
  `private.monte_ingaggi` e `capienza_squadra`, prelazioni dentro `estrai_svincolati_lega`.
- App: `src/components/Osservatore.tsx` (Gestione → Osservatore), `src/lib/osservatore.ts`, riga «Osservatore» nella
  scheda giocatore, riga dello stipendio in Finanza, voce nella guida.

## Seconda versione, 16/12/2026 pomeriggio (sostituisce la tabella dei tre livelli in §1)

Su richiesta del committente: nove profili invece di tre, ognuno con due voti da 1 a 10. **Valutazione** = giudizio
sul potenziale, **ricerca** = svincolati; voto 8 = sbaglia 2 volte su 10. Stessi profili per tutte le squadre, ma ogni
squadra li vede con nomi diversi: 161 ex giocatori ritirati e vivi, italiani e stranieri, **nomi veri, niente
storpiature** (decisione del committente; esclusi i giocatori scomparsi, per esempio Schillaci).

| Profilo | Valutazione | Ricerca | Stipendio (Serie F, tetto 80 M€) |
|---|---|---|---|
| 1 | 2 | 5 | 0,8 M€ |
| 2 | 5 | 2 | 0,8 M€ |
| 3 | 5 | 5 | 1,3 M€ |
| 4 | 7 | 4 | 1,9 M€ |
| 5 | 4 | 7 | 1,9 M€ |
| 6 | 6 | 6 | 2,5 M€ |
| 7 | 8 | 5 | 3,5 M€ |
| 8 | 5 | 8 | 3,5 M€ |
| 9 | 9 | 8 | 6,5 M€ |

Nelle altre leghe lo stipendio è in proporzione al tetto. Nella ricerca il voto decide anche quanto il bravo pesca chi
può crescere: k = 0,04 per punto di ricerca sopra 4. Migrazione `20261216120000_osservatore_profili.sql` (applicata).

## Terza versione, 16/12/2026 sera (sostituisce §1 contratto e §3 ricerca/prelazione)

Decisioni del committente:
- **Contratto**: una stagione, bloccato. In off-season si rinnova lo stesso o se ne sceglie un altro per la stagione che
  viene (modificabile fino a fine off-season, «annulla la conferma» per non averne); **se non si fa niente se ne va**.
  A stagione in corso se ne può prendere un altro: il contratto del vecchio resta e pesa fino a fine stagione
  (`public.osservatore_contratti`, una riga per stagione e osservatore, sommate in `private.monte_ingaggi`).
- **Ricerca**: si parte senza nome, ci mette **3 giornate** (giornata di partenza + 2), torna con l'estrazione delle
  21:30 (`private.osservatore_ritorni`, chiamata da `estrai_svincolati_lega`) con un nome scelto in quel momento.
  Si ingaggia all'ingaggio teorico fino alle 21:30 del giorno dopo, o si rifiuta / non si decide e va all'asta.
  Poi si riparte subito: una ricerca alla volta, nessun'altra attesa. Si parte solo se il ritorno cade almeno una
  giornata prima della fine del campionato (giornate senza tabellone). Cambiando osservatore la ricerca in corso si perde.
- Migrazione `20261216130000_osservatore_contratti_ricerca.sql` (applicata).


## Ritocchi del 17/12/2026

- Ricerca: i giovani (fino a 23 anni) al massimo 72 di overall, gli esperti (dai 29) fino a 76, chi è nel pieno resta
  fino a 75. Prima tutti fino a 75, e con il potenziale in più conveniva cercare sempre giovani. Solo la ricerca
  dell'osservatore: l'estrazione giornaliera degli svincolati non cambia.
- Quando la ricerca sbaglia (quanto dice il voto di ricerca) l'osservatore torna a mani vuote, «Questa volta non ha
  trovato nessuno», invece di portare un altro ruolo o un'altra età.
- Poi due fasce sole: giovani fino a 24 anni (massimo 72), esperti dai 25 (fino a 76); le richieste «nel pieno» già
  partite sono diventate «esperto». Pagina ridisegnata (nome in grande, voti ad anello, campo con le linee, viaggio
  a tappe, scala dei giudizi).
- Migrazioni 20261217010000, 20261217020000, 20261217030000, 20261217040000.
