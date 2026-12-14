# Decisioni — Playoff a doppio tabellone e mercato a scelte scambiabili

Deciso il 27 agosto 2026, in conversazione con l'utente, come evoluzione dei playoff
economici di `design.md` §10.7 (26 agosto) — che questo file **sostituisce nella parte
relativa alla composizione dei gruppi, al seeding e ai premi**, lasciando invariato tutto
il resto (formato andata/ritorno, supplementari, rigori: vedi §1 sotto).

Questo file è **vincolante** quanto `docs/decisioni-economia.md`. Dove contraddice
`docs/design.md` §10.7, vince questo file: è più recente.

**Stato: approvato, non ancora implementato. Restano punti aperti — vedi §6.**

---

## 0. Perché

Il playout economico (§10.7) risolveva il problema delle squadre di bassa classifica senza
cassa, ma restava un premio in denaro in un'economia che sta migrando a tetto salariale
(`decisioni-economia.md`), dove il denaro non è più la posta in gioco. L'utente ha deciso di
sostituire il premio economico con qualcosa che ha senso sotto un tetto fisso: **l'ordine di
scelta nel nuovo mercato a scelte**, sul modello NBA (chi va peggio in campionato ha più
chance di scegliere bene, ma non per sorteggio: se lo gioca in un torneo vero).

Nello stesso momento, l'utente ha deciso di sostituire l'intero mercato giornaliero a buste
chiuse con un sistema di scelte periodiche scambiabili, sempre sul modello NBA.

---

## 1. Playoff a doppio tabellone

Sostituisce interamente §10.7 "Composizione dei gruppi" e "Premio di partecipazione /
premio economico". **Non tocca** il formato dei match (andata/ritorno, finale secca in
campo neutro, supplementari, rigori, risoluzione della parità): quella parte di §10.7 resta
valida parola per parola.

### 1.1 Composizione dei gruppi

Con **Real Fampionato a 14 squadre**:

- **Title Playoff** — prime **8** in classifica, sempre, indipendentemente da N (vedi §6).
  Si gioca per il titolo. Nessun premio economico: il vantaggio è il trofeo e l'albo d'oro
  (invariato da §10.7).
- **Draft Playoff** — tutte le altre N−8. Si gioca per l'ordine di scelta nel mercato della
  stagione successiva (vedi §3).

### 1.2 Seeding — diverso da §10.7

§10.7 usava lo stesso algoritmo di seeding incrociato (`private.ordine_tabellone`) per
entrambi i gruppi. Qui i due gruppi usano regole **diverse**:

**Title Playoff (8 squadre, nessun bye)**: seeding incrociato classico, invariato da §10.7 —
1ª-8ª, 2ª-7ª, 3ª-6ª, 4ª-5ª.

**Draft Playoff**: **seeding incrociato, identico al Title Playoff**, con la numerazione
invertita: il seed 1 e' l'ULTIMA in classifica assoluta (vantaggio maggiore, coerente con lo
spirito del vecchio playout). *Rivisto il 28 settembre 2026: la versione precedente
accoppiava per posizioni adiacenti (9a-10a, 11a-12a) ed era sbagliata.*

```
16 squadre (Draft Playoff a 8, nessun bye):
Quarti:  16a-9a   15a-10a   14a-11a   13a-12a   (1-8, 2-7, 3-6, 4-5)

14 squadre (Draft Playoff a 6, 2 bye):
Primo turno:  12a-9a   11a-10a
Semifinali:   14a vs vinc.(11a-10a)   13a vs vinc.(12a-9a)
```

Implementazione: `private.ordine_draft_playoff` restituisce `private.ordine_tabellone`
(migrazione `20260928010000_draft_playoff_incrociato.sql`), che ha anche riaccoppiato il
tabellone gia' generato di Serie F, non ancora giocato.

---

## 2. Ordine di scelta nel mercato — determinato dai playoff

Il piazzamento nei due tabelloni della stagione N determina l'ordine di scelta nei due
mercati (ON-Season e OFF-Season, vedi §3) della stagione **N+1**. Le prime scelte (le
migliori) vengono dal Draft Playoff; le ultime (le peggiori) dal Title Playoff — il
campione assoluto della lega sceglie per ultimo.

| Scelta | Chi la ottiene |
|---|---|
| 1ª | Campione Draft Playoff |
| 2ª | Finalista Draft Playoff (perso la finale) |
| 3ª | Perdente di semifinale, lato del campione |
| 4ª | Perdente di semifinale, lato del finalista |
| 5ª-6ª | Eliminati al 1° turno del Draft Playoff (9-10 e 11-12) |
| 7ª-10ª | Eliminati ai quarti del Title Playoff |
| 11ª-12ª | Perdenti di semifinale del Title Playoff |
| 13ª | Finalista Title Playoff |
| 14ª | Campione Title Playoff (ultima scelta) |

**Parità fra squadre eliminate nello stesso turno — rivisto il 24 settembre 2026.** Non si
spezza più con la classifica di stagione regolare: conta **il percorso di chi ti ha battuto**.
Ogni eliminato si mette subito dietro alla squadra che l'ha eliminato, nell'ordine in cui
quelle squadre sono già classificate. Con un Draft Playoff a 8:

| Scelta | Chi |
|---|---|
| 1ª | campione |
| 2ª | finalista |
| 3ª | semifinalista battuto dal campione |
| 4ª | semifinalista battuto dal finalista |
| 5ª | eliminato ai quarti dal campione |
| 6ª | eliminato ai quarti dal finalista |
| 7ª | eliminato ai quarti dalla 3ª |
| 8ª | eliminato ai quarti dalla 4ª |

Il **Title Playoff** è lo specchio esatto: campione ultima scelta, finalista penultima,
semifinalista battuto dal campione terzultima, e così via.

Deciso dal committente col tabellone disegnato. Chiude anche una contraddizione: il codice
usava la classifica perfino sulle scelte 3ª/4ª, mentre la tabella qui sopra diceva già «lato
del campione» prima di «lato del finalista». Verificato sul tabellone reale di LegaBot:
16 posizioni su 16 come previsto dalla regola.

**Il campione del Draft Playoff della stagione N ottiene la 1ª scelta di *entrambi* i
mercati (ON-Season e OFF-Season) della stagione N+1** — non solo di uno dei due.

### 2.1 Transizione dalla stagione 1 (nessun playoff pregresso)

Real Fampionato entra nella stagione 2 senza playoff a monte: l'ordine di scelta per i primi
due mercati (ON-Season 2 e OFF-Season 2) si stabilisce così, una tantum:

1. **Prime 6 scelte**: alle 6 squadre entrate in stagione 2, ordinate per **spesa crescente**
   nel loro draft iniziale (chi ha speso meno sceglie prima).
2. **Scelte 7-14**: alle 8 squadre originali, in **ordine inverso di classifica** — l'8ª
   (peggiore delle originali) sceglie 7ª assoluta, la 1ª (Regginho FC) sceglie 14ª (ultima).

Verificato sui dati reali di Real Fampionato al momento della decisione: 6 squadre entrate
(Giampiero, Fonald Fump, Futuro Nazionale, Es. Atletico Bar Sport, FC Rocazz, Cocciaspigola)
+ 8 originali (Regginho FC 1ª, McDon's 2ª, Fel Lazio 3ª, Team AS Turbo 4ª, Lou Po FC 5ª,
Coccialand 6ª, God damn spring 7ª, Ciuf Ciuf Diouf 8ª) = 14.

---

## 3. Mercato a scelte scambiabili (stile NBA)

Sostituisce il mercato giornaliero a buste chiuse per i giocatori di fascia alta. Il
mercato a buste chiuse **non sparisce**: resta come mercato di emergenza per la fascia
bassa (vedi §3.3).

### 3.1 Due finestre per stagione

- **ON-Season X** — l'estrazione avviene a metà della stagione X, dopo la giornata
  `⌊giornate_totali / 2⌋` (vedi §6).
- **OFF-Season X** — l'estrazione avviene **allo scadere dell'off-season che segue la
  stagione X**, cioè quella che porta alla stagione X+1. L'istante è esattamente
  `leagues.offseason_fine`.

> **Correzione del 28 agosto 2026.** La prima stesura diceva «l'off-season che porta
> *alla* stagione X», cioè prima della stagione X. È sbagliato, e si vede da due lati:
> una lega nuova comincia dalla stagione 1 con il draft iniziale, **non da un'off-season**,
> quindi un "OFF-Season 1" precedente alla stagione 1 non esisterebbe mai; e l'elenco di
> §3.2 (ON-Season 2, OFF-Season 2, ON-Season 3, …) è in ordine cronologico solo se OFF-X
> viene *dopo* ON-X.
>
> Le due finestre di una stagione stanno quindi entrambe dentro il ciclo di quella
> stagione: `ON-X` a metà del campionato, `OFF-X` alla fine, appena prima della X+1.

### 3.1 bis Quando si vede il pool e fino a quando si modificano le preferenze

*Precisato dall'utente il 28 agosto 2026.*

Il pool **non** si svela poco prima dell'estrazione: si svela **appena si chiude lo
stadio precedente**, e da quel momento le preferenze si possono già indicare. Il
tempo di riflessione è quindi lungo, non una finestra stretta a ridosso del sorteggio.

| Momento | Cosa succede |
|---|---|
| L'off-season finisce e comincia la stagione X | Si svela il pool di **ON-Season X**, preferenze aperte |
| Si risolve il draft ON-Season X | Si svela il pool di **OFF-Season X**, preferenze aperte |
| Si risolve il draft OFF-Season X | Il ciclo riprende con la stagione successiva |

**Le preferenze restano modificabili fino a un'ora prima dell'estrazione.**
Nell'ultima ora la lista è congelata: è la stessa logica delle buste chiuse, evita
il ritocco dell'ultimo secondo e dà alla risoluzione un input stabile.

Ne segue che ogni finestra ha bisogno di un **istante di estrazione noto in
anticipo**, non ricavato al volo quando il cron gira: serve sia per calcolare il
congelamento a −1h, sia per mostrare un conto alla rovescia onesto in interfaccia.
È registrato in `public.finestre_scelte`.

> Il pool resta **immobile** dal momento in cui si svela fino alla risoluzione
> (§6 bis). È proprio perché le preferenze si compilano con largo anticipo che il
> pool non può cambiare sotto ai piedi: è la ragione per cui il mercato di
> emergenza è stato limitato a overall ≤ 75.

### 3.2 Le scelte come asset scambiabile

Ogni squadra possiede una scelta per ciascuna delle due finestre, per le **4 stagioni
successive** a quella in corso — esattamente come i diritti di scelta al draft in NBA.

Per Real Fampionato, che sta per entrare in stagione 2: ogni squadra parte con le scelte
ON-Season 2, OFF-Season 2, ON-Season 3, OFF-Season 3, ON-Season 4, OFF-Season 4,
ON-Season 5, OFF-Season 5 — otto scelte totali.

Le scelte si scambiano fra squadre come qualsiasi altro asset di mercato (giocatori,
conguagli). Una scelta scambiata **conserva la propria identità di origine**: la squadra
che l'ha "guadagnata" con il proprio piazzamento resta quella che la determina (la sua
posizione nell'ordine dipende dal SUO risultato in campionato, non da quello di chi la
possiede ora). Vedi §5 per come questo si traduce in UI.

**Il pool di ogni finestra è limitato ai giocatori con overall > 75** (esattamente 75 esclude,
va nel mercato di emergenza — deciso il 27 agosto 2026).

### 3.3 Mercato di emergenza (quello di oggi)

Il mercato giornaliero a buste chiuse esistente resta attivo, ma **solo per i giocatori con
overall ≤ 75**. Nessun'altra modifica alle sue regole (orari, soglie, risoluzione): quelle
di `design.md` §9.4 restano valide.

---

## 4. Risoluzione asincrona di ogni finestra di mercato

Non è un draft dal vivo: ogni squadra sottomette in anticipo una lista di preferenze
ordinate, e il sistema risolve tutte le scelte in sequenza.

- La squadra con la scelta **N** (dove N va da 1 a 14, 1 = prima a scegliere) sottomette una
  lista di **al massimo N** giocatori preferiti, in ordine. Non è obbligata a riempirla
  tutta: può indicarne anche solo una, o nessuna.
- La risoluzione scorre le scelte **in ordine, dalla 1ª alla 14ª**: a ogni squadra si
  assegna la prima preferenza della sua lista **non ancora presa** da chi ha scelto prima.
- **Non esiste un ripiego automatico.** Se una squadra esaurisce tutta la lista senza che
  nessuna preferenza sia più disponibile quando tocca a lei, resta senza giocatore per
  quella finestra. È un rischio che la squadra si assume esplicitamente non allungando la
  lista: per essere sicura di ottenere qualcosa deve indicare tante preferenze quanto la
  propria posizione di scelta.

> **Punto aperto**: se una scelta viene scambiata, chi sottomette la lista di preferenze
> per quella scelta — la squadra che la possiede ora, ovviamente — ma la sua **posizione**
> nell'ordine (1-14) resta quella determinata dal piazzamento della squadra di origine.
> Questo è già implicito in §2/§3.2, lo esplicito qui per chiarezza in fase di
> implementazione.

---

## 5. UI — menu Draft

Nuova sezione "Draft" nell'app. Ogni scelta è visualizzata come un **ticket**, con:

- **Stemma della squadra di origine** — sempre quella, non cambia mai per uno scambio.
  Serve a ricordare da dove viene quel ticket anche dopo che ha cambiato proprietario più
  volte.
- **Etichetta stagione e finestra** (es. "OFF-Season 3").
- Implicitamente, la squadra **proprietaria attuale** — la sezione va mostrata dal punto di
  vista di "le scelte che possiedo ora", non "le scelte che ho generato".

Nel modello dati, ogni riga di "scelta" ha quindi **due riferimenti a squadra distinti e
indipendenti**: origine (fissa, determina la posizione 1-14) e proprietario (cambia con gli
scambi). Nessuno dei due deriva dall'altro.

---

## 6. Punti risolti il 27 agosto 2026

- **Soglia 8/6**: **8 è fisso**, indipendente da N. Il Title Playoff prende sempre le prime
  8 in classifica; il Draft Playoff prende tutte le altre (N−8), qualunque sia N. Non è più
  una frazione della lega come il vecchio playout: con N=20 il Draft Playoff avrebbe 12
  squadre, con N=10 solo 2. Sotto una certa N il Draft Playoff diventa troppo piccolo per
  avere senso (2 squadre = una partita secca, non un torneo) — soglia minima da fissare in
  implementazione con un criterio ragionevole (es. nessun Draft Playoff sotto le 4 squadre
  rimanenti, quelle picks assegnate direttamente per classifica), non è un nuovo punto
  aperto da chiedere: è una scelta di implementazione, non di design.
- **Timing ON-Season**: `⌊giornate_totali / 2⌋` — metà esatta arrotondata per difetto.
- **Confine 75 overall**: **>75 = mercato a scelte, ≤75 = mercato di emergenza**. Aggiornato
  anche il testo di §3.2 e §3.3 sopra.
- **Contratto da scelta**: ingaggio teorico fisso (`private.ingaggio_teorico` su overall ed
  età, la stessa formula già usata per aste e rinnovi), contratto di **1 stagione** come
  qualunque altro sotto `decisioni-economia.md` — nessuna trattativa, nessuna asta.

## 6 bis. Punti risolti il 28 agosto 2026

- **Leghe sotto soglia per il Draft Playoff** (es. LegaBot, 8 squadre: Title
  Playoff gioca comunque il tabellone completo su tutte e 8, il Draft Playoff
  resta vuoto — §6, "sotto una certa N"). L'ordine delle scelte segue comunque
  l'eliminazione nel **Title Playoff**, stessa logica di §2 estesa a tutte le
  posizioni: il campione sceglie per ultimo, chi esce prima nel tabellone
  sceglie prima. Non la classifica pura di fine campionato: il piazzamento nel
  tabellone resta quello che conta, anche quando non c'e' un Draft Playoff a
  fargli da contrappeso.

- **Composizione del pool**: non "tutti gli svincolati overall > 75", ma un'**estrazione
  dedicata** alla finestra — **5 portieri e 6 per ciascuno degli altri tre ruoli
  (DEF/MID/ATT) = 23 totali** (ridotto da 40 il 30 agosto 2026, deciso con l'utente), stesso
  meccanismo dell'estrazione del mercato di emergenza (`private.estrai_svincolati_lega`) ma
  filtrato a overall > 75 e senza tornate giornaliere: un'estrazione sola per finestra, che
  resta la stessa finché la finestra non si risolve (altrimenti la lista di preferenze
  sottomessa non avrebbe senso: cambierebbe sotto ai piedi delle squadre).

## 7. Punti risolti il 28 agosto 2026 (seconda tornata)

- **Squadre PC**: partecipano con una logica automatica, non raffinata — stesso spirito
  delle altre decisioni prese per il bot. Per ogni scelta propria pronta in una finestra
  aperta, prendono i migliori overall disponibili nel pool fino alla propria posizione
  (`private.preferenze_squadre_pc`, richiamata dal cron ad ogni giro).
- **Scelta non ancora nata di una squadra rimossa**: si annulla. Se la squadra di origine
  viene rimossa dalla lega (`prepara_offseason`) e la sua scelta per una stagione futura è
  ancora `'futura'` (posizione non assegnata), la riga viene cancellata — non ha più senso
  senza una squadra che l'abbia guadagnata. Una scelta già `'determinata'` non viene
  toccata: è già un impegno reale della transizione in corso.
- **Regola Stepien in stile NBA**: non si può cedere la propria scelta d'origine (quella
  guadagnata col proprio piazzamento, non una acquisita per scambio) per due stagioni
  consecutive nella stessa finestra (ON o OFF). Controllata sia alla proposta
  (`proponi_scambio`) sia all'accettazione (`rispondi_a_proposta`, nel caso lo stato sia
  cambiato nel frattempo) — `private.viola_regola_stepien`. Riguarda solo le scelte ancora
  vive (`futura`/`determinata`): una già esercitata o andata a vuoto è storia.

## 8. Punti risolti il 29 agosto 2026 — bootstrap della stagione 1 e correzione OFF-Season

Emerso creando una nuova lega da zero: **ON-Season 1 e OFF-Season 1 non sono mai esistite**
per nessuna lega. `private.genera_scelte_draft` genera solo `stagione_corrente+1..+4`, quindi
la primissima stagione di una lega non riceve mai le proprie scelte — verificato sui dati
reali (LegaBot non ha nessuna riga `scelte_draft` con stagione=1). §2.1 copriva solo il caso
di una lega già esistente che migra al sistema (Real Fampionato, con un vero draft e una vera
classifica di stagione 1 alle spalle): non il caso di una lega che nasce già con questo
sistema attivo.

- **ON-Season 1**: nessun playoff precedente esiste. Si assegna dalla **spesa nel draft di
  creazione squadra, crescente** (chi ha speso meno sceglie prima), pareggio spezzato **a
  caso** — la stessa formula già usata da `private.assegna_posizioni_transizione` per le
  squadre "nuove" di una transizione, qui applicata a tutte le squadre della lega perché sono
  tutte nuove alla stagione 1. Assegnata subito, alla conclusione del draft di creazione,
  perché la spesa è già interamente nota a quel punto.
- **OFF-Season 1**: aspetta il playoff della stagione 1 stessa (Title/Draft Playoff), come
  qualunque altra OFF-Season a regime — vedi il punto successivo.

**Correzione alla regola a regime (§2)**: `private.assegna_posizioni_playoff` abbinava
finora ON-Season e OFF-Season della stessa stagione N+1, assegnandole **insieme** dal
piazzamento della stagione N. Ma OFF-Season N si risolve alla fine dell'off-season che segue
la stagione N — cioè quando il playoff di N è già concluso da un pezzo, e quindi è
un'informazione più recente di quella di N−1 che si stava usando. **Quando i playoff della
stagione N si concludono, si assegnano invece OFF-Season N (che aspettava proprio questo) e
ON-Season N+1** (che non ha ancora un playoff più recente a disposizione). Il calcolo del
piazzamento (vittorie nel tabellone, spareggio di classifica) non cambia: cambia solo quali
due righe riceve.

Sequenza completa per una lega nuova: ON-Season 1 = spesa draft · OFF-Season 1 = playoff
stagione 1 · ON-Season 2 = playoff stagione 1 · OFF-Season 2 = playoff stagione 2 · ON-Season
3 = playoff stagione 2 · e così via — ogni finestra usa il playoff più recente disponibile
nel momento in cui si risolve.

Vedi `supabase/migrations/20260829050000_bootstrap_scelte_stagione_1.sql`. Compatibilità con
le leghe in corso: dove una finestra è già stata assegnata dalla vecchia regola (es. OFF-Season
2 di LegaBot, già `determinata` dalla transizione di §2.1), la nuova `assegna_posizioni_playoff`
la lascia stare e assegna solo ciò che è ancora `futura` — nessun doppio assegnamento, nessun
errore.


## 12. ON-Season: l'ordine dipende dal monte ingaggi — 6 ottobre 2026

**Sostituisce la regola dei playoff per le sole ON-Season** (§2, §8). Detto dal committente il
6 ottobre 2026. Le **OFF-Season restano dai tornei** (§2): campione dell'ultimo tabellone in fondo,
con i tre tabelloni delle conference (Draft Playoffs per primi, poi Europa League, poi Champions
League: `docs/decisioni-conferenze.md`).

- **Regola.** L'ordine delle scelte di una ON-Season si assegna **alla chiusura dell'off-season**
  che la precede, dal **monte ingaggi minore al maggiore**: chi ha il monte ingaggi più basso
  sceglie prima. Il monte ingaggi è quello di `private.monte_ingaggi(squadra, stagione)` (rosa, prospetti
  del vivaio e giocatori con peso), misurato **dopo** il draft OFF-Season e il completamento
  automatico delle rose.
- **Parità.** Sorteggio casuale al momento dell'assegnazione (scelta mia, non era stata discussa:
  si cambia in una riga). Ex aequo reali già visti: due squadre a 54,8 M€ e due a 53,4 M€.
- **Chi ha una scelta.** Tutte le squadre attive. Le **nuove squadre non hanno scelte** nel draft
  OFF-Season 1, ma dall'**ON-Season 2** ce n'è una per squadra: con 24 squadre, 24 scelte.
  `private.assegna_posizioni_on_per_monte_ingaggi` crea anche le scelte mancanti (finestre da quella
  stagione a +4) per le squadre arrivate dopo la generazione.
- **Playoff.** `assegna_posizioni_playoff` assegna ora **solo la OFF-Season della stagione giocata**:
  la ON della successiva non nasce più alla fine dei playoff.
- **Scambi.** Una scelta ON resta `futura` fino alla chiusura dell'off-season, quindi si può scambiare
  più a lungo; la posizione dipende dal monte ingaggi della squadra di **origine**, come prima
  dipendeva dal suo percorso. Lo stemma resta quello della squadra di origine.
- **Una finestra ON già svelata non si tocca.** L'ON-Season 2 non lo è ancora: le 16 posizioni assegnate
  dai tornei della stagione 1 vengono rifatte alla chiusura, per tutte le 24 squadre (provato in
  transazione annullata con 18 squadre: posizioni 1..18 in ordine di monte ingaggi, scelte presenti per
  tutte le finestre dalla 2 alla 6).
- Migrazione `20261006110000` (insieme al draft in diretta).


## 13. Il pool di una finestra aperta e' riservato — 6 ottobre 2026

Segnalato dal committente: Aubameyang, nel pool dell'OFF-Season 1, e' stato scelto da una nuova squadra (Juventu'
Nazionale) nel suo mini-draft. Il motivo: le estrazioni da catalogo escludevano solo chi stava gia' in una rosa
(`player_instances`), non chi stava in un pool di scelte non ancora risolto.

**Regola.** Un giocatore in `scelte_pool` di una finestra non ancora risolta (`finestre_scelte.risolta_il` nullo) non
puo' uscire da nessuna estrazione: `private.giocatore_in_pool_aperto(lega, giocatore)`, usata da `draft_by_role_spin`,
`draft_by_role_reroll`, `pesca_carta_ruolo` (draft a pacchetti), `completa_draft_squadra_pc` (squadre PC) ed
`estrai_svincolati_lega` (svincolati del mercato). A finestra risolta i non scelti tornano normali svincolati.
Migrazione `20261006150000`. Misura (transazione annullata, 1.600 pescate dal catalogo): 7 dal pool aperto prima,
0 dopo.

**Caso Aubameyang.** Unico giocatore dei 23 del pool OFF-Season 1 finito in una rosa; nessuno lo aveva nella lista
delle preferenze (0). Alla risoluzione le scelte saltano chi e' gia' in una rosa, quindi non rompe niente: il pool
si riduce a 22 finche' non si decide se rimpiazzarlo.

**Deciso dal committente:** Aubameyang resta a Juventu' Nazionale e il pool OFF-Season 1 torna a 23 con un attaccante
libero simile: A. Lacazette (ST, overall 79, 35 anni, 1,3 M EUR come Aubameyang), migrazione `20261006160000`.
Anche `estrai_pool_scelte` salta chi e' gia' in un pool aperto.

**Perche' la pagina mostrava 81 e non 79.** Il pool legge l'overall vero da (1) la progressione degli svincolati,
(2) le istanze senza squadra, (3) il catalogo. Aubameyang, preso da una squadra, non era piu' in nessuna delle prime
due (la sua riga di progressione si cancella alla firma): cadeva sul catalogo, 81, mentre in rosa vale 79 e 37 anni.
Con il pool riservato un giocatore del pool non puo' piu' stare in una rosa, quindi non succede piu'.

## Regola Stepien: versione severa (16 ottobre 2026)

Dopo lo scambio 583 (Pro secco / ASD Cola Zero, che ha ceduto ON-Season 2 e OFF-Season 2) la regola e' stata resa piu'
rigida: **non si possono cedere due proprie scelte consecutive nel tempo**. L'ordine e' ON n, OFF n, ON n+1, OFF n+1...
quindi ON 2 + OFF 2 no, e nemmeno OFF 2 + ON 3. Prima valeva solo per due stagioni consecutive nella stessa finestra.
Non e' retroattiva (chi ha gia' due scelte consecutive cedute non viene toccato) e scatta solo se lo scambio che si
propone o si accetta cede una delle due scelte della coppia. Migrazione `20261016000000`.

## 14. I non scelti restano in vetrina — 18 ottobre 2026

Segnalato dal committente: i giocatori del pool non scelti in un draft devono finire nel mercato degli svincolati e restarci finché qualcuno non li prende. **Il §13 («a finestra risolta i non scelti tornano normali svincolati») era incompleto:** il pool è fatto di giocatori sopra 75 di overall, e l'estrazione giornaliera degli svincolati arriva solo a 75 (§3.3), quindi i non scelti restavano in un limbo fuori da ogni mercato (Serie F ON-Season 2: 9 giocatori fra 76 e 81).

**Regola.** Alla chiusura della finestra i non scelti entrano in `private.vetrina_fissa` (trigger su `finestre_scelte.risolta_il`). `estrai_svincolati_lega` li mette in asta **ogni giorno**, in aggiunta all'estrazione normale, con l'ingaggio teorico di sempre, finché non entrano in una rosa (a quel punto escono dalla vetrina). Il pool aperto di una finestra resta riservato come prima (§13). Migrazione `20261018190000`; recuperate le ultime finestre già chiuse (Serie F ON-Season 2 e LegaBot ON-Season 5). I casi più vecchi non si recuperano.

**Esteso agli svincolati sopra 75 (18/10/2026).** Anche chi viene svincolato da un club e ha più di 75 di overall resta in vetrina ogni giorno finché qualcuno non lo prende. Prima restava in limbo se nessun club lo pagava più (il blocco «a carico del vecchio club» copre solo chi ha ancora un peso, l'estrazione normale arriva a 75): Real Fampionato 16 giocatori (De Bruyne, Rúben Dias, Acerbi…), Serie F 11, LegaBot 292. `estrai_svincolati_lega`, migrazione `20261018200000`. Resta valida la regola del 7 ottobre: gli svincolati dell'off-season stanno nella coda sospesa (`private.rilasci_in_coda.sospeso`) finché il committente non li libera.

## 15. Leghe da 20 squadre: 10 e 10 col play-in — 14 dicembre 2026

Deciso col committente per la nuova Serie F (lega 65, 20 squadre, nessuna conference). Vale per **tutte le leghe
da 20 squadre senza conference**; con altri numeri di squadre resta §1.1 (prime 8 al Title, il resto al Draft).

- **Title Playoff**: le prime **10**. Dalla 1ª alla 6ª entrano dirette come teste di serie 1-6. La 7ª, l'8ª, la 9ª
  e la 10ª giocano il **play-in**: 7ª-10ª e 8ª-9ª, **gara secca in casa della meglio classificata** (non in campo
  neutro; in parità supplementari e rigori). Poi quarti 1ª contro chi vince 8ª-9ª, 2ª contro chi vince 7ª-10ª,
  3ª-6ª, 4ª-5ª; la testa di serie migliore gioca l'andata fuori e il ritorno in casa (come già prima); finale secca
  in campo neutro.
- **Draft Playoff**: le ultime **10**, lo specchio. La 20ª è la testa di serie 1, la 15ª la 6; dalla 14ª all'11ª
  (seed 7-10) il play-in, in casa della testa di serie migliore (la 14ª e la 13ª).
- **Ordine di scelta**: non cambia la regola (§2, il percorso di chi ti ha battuto). Ne segue che chi perde il
  play-in del Draft sceglie 9° e 10°, chi perde quello del Title 11° e 12°; campione del Draft 1°, del Title 20°.
- **Calendario**: play-in il giorno dopo l'ultima giornata, un giorno di riposo, poi quarti (2 giorni), semifinali
  (2) e finale.

Implementazione: migrazione `20261214200000_playoff_play_in_20.sql` (`private.squadre_title`, colonna
`bracket_ties.play_in`). Il gruppo da 10 entra nello schema da 16 posti di `private.ordine_tabellone`: le teste di
serie 1-6 hanno il bye al primo turno, che è il play-in. Provato sulla classifica della Serie F in una transazione
annullata: accoppiamenti, partite e ordine di scelta 1-20 come sopra.
