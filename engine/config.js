// ============================================================
//  COSTANTI DI BILANCIAMENTO
//  Tutto quello che si tara sta qui. Nessun numero magico altrove.
// ============================================================

export const CFG = {
  // --- Motore ---
  BLOCCHI_PARTITA: 6,
  // 30 minuti di supplementari = 2 blocchi da 15'. Costante NUOVA: si applica
  // solo alle eliminatorie di playoff/playout (design §10.7) quando chi chiama
  // passa opt.supplementariSeParita. Nessuna partita di campionato la usa.
  BLOCCHI_SUPPLEMENTARI: 2,
  // 9 settembre 2026: da 0.252 a 0.1865, insieme al dimezzamento degli STILI
  // qui sotto. Non e' un ritocco "per realismo": la taratura originale era
  // stata fatta con il malus di familiarita' al massimo (-3.5 su ATT e MID)
  // sempre attivo, perche' le rose di tools/validazione nascono con
  // esperienzaModulo vuoto e non lo accumulano mai. Una squadra vera esce da
  // quello stato dopo 5 partite: in Serie F il malus medio della lega era
  // -0.31 su 3.5. A regime il motore produceva 4.08 gol a partita contro un
  // target di 2.50-2.90, ed era anche piu' spietato sul divario di forza di
  // quanto validato (a +4 di overall il piu' forte vinceva il 70% invece del
  // 63%). Con questo valore torna a 2.81 gol e la curva di competitivita' si
  // risovrappone a quella della Fase 0. Dettagli e misure in
  // docs/risultati-produzione.txt.
  XG_BASE_BLOCCO: 0.1299,
  // xG = BASE * (ctrl/0.5) * exp(SENSIBILITA_FORZA * (ATT - DEF))
  // forma esponenziale sulla DIFFERENZA di overall, non sul rapporto:
  // 1 punto di overall di vantaggio = +SENS% circa di occasioni. Interpretabile.
  SENSIBILITA_FORZA: 0.090, // <-- parametro piu sensibile del sistema
  DIFF_CLAMP: 10,          // tetto al divario ATT-DEF: l'esponenziale e' illimitato,
                           // senza questo un mismatch estremo produce 4+ gol a partita
  AMPLIFICA_CONTROLLO: 1.4, // ctrl = 0.5 + AMPL * (MID_A - MID_B)/100
  CTRL_MIN: 0.22,
  CTRL_MAX: 0.78,
  BONUS_CASA_ATT: 2.0,      // in PUNTI di overall, non in %
  BONUS_CASA_MID: 2.0,
  DIVISORE_PORTIERE: 180,
  // Giocatore di movimento in porta (deciso col committente il 12/11/2026): para 2 tiri
  // in porta su 10. La formula qui sopra distingue portieri veri fra loro e non basta:
  // con uno di movimento vale come un portiere medio e i GOL (non i tiri) si
  // moltiplicano per questo numero. Vale su azione e sui calci piazzati.
  // Taratura (tools/validazione/prova-portiere.mjs): in questo motore un portiere vero
  // para 7,6 tiri in porta su 10; con 3.0 sugli stessi tiri ne entrano 8 su 10
  // (gol subiti x3,3 contando i piazzati). Con 8/3 ne parava ancora 3,1.
  PORTIERE_DI_MOVIMENTO_GOL: 3.0,

  // --- Tattica ---
  // Il counter non e' piu una matrice: emerge dalla STRUTTURA del modulo.
  // La linea e' una media pesata, quindi 5 difensori non danno piu solidita di 4.
  // K_STRUTTURA converte il monte-pesi del modulo in punti di overall:
  // piu uomini impegnati in un reparto = quel reparto e' piu forte, e gli altri meno.
  K_STRUTTURA: 2.2,
  STRUTT_CLAMP: 3.5,
  COUNTER_BASE_ATT: 3, // attaccanti del modulo di riferimento
  COUNTER_BASE_DIF: 4, // difensori del modulo di riferimento
  FAM_MALUS_MAX: 3.5,       // punti di overall persi al primo utilizzo del modulo
  DAMPING_MARCATORE: 0.45,  // peso residuo di chi ha gia segnato in questa partita
  FAM_PARTITE_PIENA: 5,     // partite con lo stesso modulo/stile per azzerare il malus (deciso con l'utente, 3 settembre 2026: prima 15)

  // --- Statistiche ---
  CONVERSIONE_MEDIA: 0.105,
  CONVERSIONE_SIGMA: 0.011,  // 11 settembre 2026: era 0.015, vedi XG_RIFERIMENTO_TIRI
  // La qualita' media del tiro non e' costante: una squadra che domina crea
  // occasioni migliori, non solo piu' numerose, quindi converte di piu' per
  // ogni tiro. Prima di questa correzione i tiri erano proporzionali all'xG, e
  // nelle partite sbilanciate la squadra forte arrivava a 40-60 tiri: un numero
  // che nel calcio vero non esiste (il record e' intorno a 35). I due valori
  // qui sotto rendono la relazione tiri/xG concava. Non toccano i gol: le
  // statistiche sono calcolate a fine partita, quando il risultato e' gia' fatto.
  // xG per squadra a cui la conversione vale CONVERSIONE_MEDIA. DEVE seguire
  // l'xG medio reale: quando i piazzati hanno preso la loro quota e la manovra
  // e' scesa, lasciarlo a 1.35 faceva finire ogni squadra sotto il riferimento,
  // e la formula concava le assegnava piu' tiri del dovuto (15.0 invece di 13).
  XG_RIFERIMENTO_TIRI: 1.06,
  // xG di manovra a cui corrisponde una pressione "media", cioe' il numero
  // base di angoli e punizioni. Vedi engine/piazzati.js.
  XG_RIFERIMENTO_PIAZZATI: 0.696,
  ESPONENTE_QUALITA_TIRO: 0.55,   // quanto la conversione sale col dominio (0 = vecchio comportamento lineare)
  TIRI_PORTA_MEDIA: 0.36,
  TIRI_PORTA_SIGMA: 0.07,
  PASSAGGI_BASE: 480,
  CONTRASTI_BASE: 18,
  DRIBBLING_BASE: 12,

  // --- Condizione ---
  // Modello "da partita" e non "da stagione": si consuma molto in campo e si
  // recupera quasi tutto dopo. Un titolare con stamina 80 finisce i 90 minuti
  // sotto 60, quindi nell'ultimo terzo il cambio conviene per davvero e le
  // sostituzioni avvengono in ogni giornata, non solo a stagione inoltrata.
  CONSUMO_BASE: 10.5,
  CONSUMO_MOD_STAMINA: 4.0, // la stamina ora pesa: 95 consuma il 15% meno di 60
  REC_TRIBUNA: 45,
  REC_PANCHINA: 40,
  REC_GIOCATO: 36,

  // --- Infortuni ---
  INFORTUNIO_BASE: 0.025,
  INFORTUNIO_DIV_COND: 50,

  // --- Cartellini ---
  // Media per squadra per blocco. Con 6 blocchi: ~1,8 gialli e ~0,08 rossi
  // diretti a partita per squadra (~3,6 gialli e ~0,16 rossi diretti in
  // totale, in linea con le medie dei campionati reali). Il doppio giallo
  // (seconda ammonizione nella stessa gara) non ha una propria costante:
  // e' un giallo normale che diventa espulsione perche' il giocatore ne ha
  // gia' uno.
  CARTELLINO_GIALLO_LAMBDA_BLOCCO: 0.30,
  CARTELLINO_ROSSO_DIRETTO_LAMBDA_BLOCCO: 0.009,
  // Chi ha gia' un giallo in questa partita gioca piu' attento: stesso
  // principio di DAMPING_MARCATORE, qui riduce il rischio di un secondo
  // cartellino (giallo o rosso) invece del peso di segnare ancora. Senza
  // questo smorzamento il peso per ruolo si concentra troppo su pochi slot
  // (CB/CDM) e il doppio giallo diventa implausibile: verificato che senza
  // smorzamento un'espulsione capitava nel 33% delle partite, contro il
  // 10-15% reale.
  DAMPING_AMMONITO: 0.18,

  // --- Sostituzioni ---
  FINESTRE_CAMBI: [3, 4, 5], // fine di questi blocchi
  MAX_CAMBI: 5,
  // Nessun tetto per sosta (7 ottobre 2026, richiesta del committente): in una
  // sosta se ne possono fare quanti se ne vuole, valgono solo i 5 cambi totali
  // e le 3 soste. Era 2.
  MAX_CAMBI_FINESTRA: 5,
  // Alzata da 55: col consumo nuovo un titolare arriva a ~78 alla prima
  // finestra e ~63 all'ultima. A 55 nessuna finestra si sarebbe mai aperta.
  SOGLIA_CAMBIO_COND: 75,
  // Regola vera dei cambi (IFAB, cinque cambi): al massimo 3 interruzioni di
  // gioco per sostituire, l'intervallo non conta. Prima il motore cambiava
  // sempre e solo al 45', 60' e 75' e l'intervallo valeva come una delle tre
  // finestre: nelle partite vere i cambi si spalmano su tutto il secondo
  // tempo. Deciso col committente il 2 ottobre 2026.
  BLOCCO_INTERVALLO: 3,
  MAX_SOSTE: 3,
  // All'intervallo si cambia meno che a gara in corso: esce solo chi e' gia'
  // stanco davvero, e al massimo MAX_CAMBI_INTERVALLO. Valori tarati sulla
  // distribuzione dei minuti dei cambi (vedi docs/decisioni-tattiche.md).
  SOGLIA_CAMBIO_INTERVALLO: 65,
  MAX_CAMBI_INTERVALLO: 1,
  // A gara in corso dopo il 75' una squadra con piu' cambi e stop ancora
  // liberi a volte li divide in due momenti (un cambio subito, l'ultimo
  // verso la fine). Conta come una sosta in piu'. Probabilita' della divisione.
  QUOTA_SOSTA_DIVISA: 0.5,
  // Cambi per scarso rendimento (engine/rendimento.js): il mister toglie chi sta
  // giocando male, anche se e' fresco. Mai il portiere. Il voto e' quello in
  // pagella, costruito dalle azioni vere del giocatore: sotto questa soglia, e
  // dopo almeno MIN_BLOCCHI_RENDIMENTO blocchi giocati, e' candidato al cambio.
  // 6,2 sulla scala SofaScore; 5,5 da quando i voti seguono la scala da
  // giornale (9/11/2026): stessi cambi per rendimento di prima, 0,9 a squadra
  // per partita (tools/validazione/prova-pagelle.mjs).
  SOGLIA_RENDIMENTO_CAMBIO: 5.5,
  MIN_BLOCCHI_RENDIMENTO: 2,
  // Chi entra deve essere almeno cosi' vicino, in overall nello slot, a chi esce:
  // non si toglie un 80 che gioca male per un 60.
  MARGINE_CAMBIO_RENDIMENTO: 8,
  // All'intervallo, oltre al cambio per stanchezza, al massimo uno per rendimento.
  MAX_CAMBI_RENDIMENTO_INTERVALLO: 1,
  // Nel calcio vero quasi tutte le squadre usano tutti i cinque cambi: chi arriva
  // alla finestra con meno cambi del previsto li completa dando il cambio ai piu'
  // affaticati (rotazione, gambe fresche). Chiave: blocco al cui termine si apre
  // la finestra; valore: quanti cambi totali la squadra ha fatto, almeno, dopo di
  // essa. Il cambio entra solo se l'alternativa non e' piu' debole di
  // MARGINE_CAMBIO_ROTAZIONE punti di overall nello slot.
  OBIETTIVO_CAMBI: { 4: 3, 5: 5 },
  MARGINE_CAMBIO_ROTAZIONE: 12,
};

// ============================================================
//  REPARTI E COMPATIBILITA RUOLI
// ============================================================

export const REPARTO = {
  GK: 'GK',
  CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF',
  CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID',
  LW: 'ATT', RW: 'ATT', ST: 'ATT', CF: 'ATT',
};

const ADIACENTI = { DEF: ['MID'], MID: ['DEF', 'ATT'], ATT: ['MID'] };

// Eccezione mirata (decisa con l'utente, 30 agosto 2026): pochissimi
// giocatori del dataset hanno LWB/RWB come posizione elencata, quindi il
// 3-5-2 era quasi ingiocabile a piena efficacia. Un terzino o un esterno di
// centrocampo che gioca da quinto e' una scelta ragionevole nel calcio vero
// quanto una posizione secondaria elencata in scheda: stessa penalita' (0.98),
// non quella di reparto/adiacenza. Non tocca nessun'altra combinazione slot/ruolo.
const QUASI_NATURALI = { LWB: ['LB', 'LM'], RWB: ['RB', 'RM'] };

export function penalitaRuolo(posizioni, slot) {
  const repSlot = REPARTO[slot];
  const repNat = REPARTO[posizioni[0]];

  // portiere fuori ruolo / movimento in porta: gestiti dal chiamante
  if (repSlot === 'GK' || repNat === 'GK') return null;

  if (posizioni[0] === slot) return 1.00;
  if (posizioni.includes(slot)) return 0.98;
  if (QUASI_NATURALI[slot] && QUASI_NATURALI[slot].includes(posizioni[0])) return 0.98;
  if (repNat === repSlot) return 0.91;
  if (ADIACENTI[repNat] && ADIACENTI[repNat].includes(repSlot)) return 0.80;
  return 0.65;
}

// ============================================================
//  PESI SLOT -> LINEE (DEF / MID / ATT)
// ============================================================

// ============================================================
//  COMPITI — quello che in Football Manager sono le duties
//
//  Ogni titolare ha un compito: difendere, tenere l'equilibrio, o attaccare.
//  Non e' un bonus: SPOSTA il peso di quel giocatore da una linea all'altra.
//  Un terzino che si sovrappone toglie peso alla difesa e lo porta a
//  centrocampo e in attacco — e quel peso alla difesa manca davvero.
//
//  IL COSTO E' AUTOMATICO, ed e' la ragione per cui il modello e' questo e non
//  un elenco di bonus. Mettere tutti in attacco non da' una squadra fortissima
//  davanti: da' una squadra fortissima davanti e scoperta dietro, perche' i
//  pesi sono gli stessi che forzeLinee usa per calcolare DEF, MID e ATT. La
//  distribuzione dei compiti E' la forma della squadra, come in FM.
//
//  LO SPOSTAMENTO E' DI UNA LINEA, non un salto. Un compito d'attacco porta
//  una quota di peso da DEF a MID e da MID ad ATT. Cosi' funziona per ogni
//  ruolo senza casi speciali: un centrale che spinge entra a centrocampo, un
//  terzino arriva sulla trequarti, e una punta — che davanti non ha piu' nulla
//  — non guadagna quasi niente, perche' non c'e' dove avanzare.
// ============================================================
export const COMPITI = ['difesa', 'equilibrio', 'attacco'];

// ============================================================
//  I COMPITI DIPENDONO DAL REPARTO
//
//  "Difensivo" non vuol dire la stessa cosa per un centrale e per una punta, e
//  trattarli uguale produceva un'assurdita' che l'utente ha segnalato: a un
//  attaccante veniva detto "resta dietro la linea della palla", che nel calcio
//  non significa niente. Per una punta il compito difensivo e' un'altra cosa —
//  rientrare e dare una mano nel pressing — e soprattutto ha un altro PREZZO.
//
//  Ogni compito ha quindi due cose sue:
//
//    punti     quanto aggiunge o toglie alle tre linee, in punti di overall.
//              Stessa forma additiva della familiarita' e dello stile.
//    energia   moltiplicatore del consumo di condizione (1 = normale).
//
//  NIENTE SPOSTAMENTO DI PESO, e il perche' vale piu' della tavola. Il primo
//  disegno spostava peso fra le linee (un difensore che accompagna "conta" di
//  piu' in attacco). Non funziona in nessuno dei due versi, perche' forzeLinee
//  calcola una MEDIA pesata: spostare un centrocampista verso l'attacco non
//  rinforza l'attacco, ne DILUISCE la media con qualcuno che li' vale meno.
//  Misurato su stagione, "Si inserisce" segnava 0,99 gol contro gli 0,99 di chi
//  non lo usava — comprava esattamente niente — e intanto subiva 1,56 contro
//  1,43. Lo spostamento di peso resta solo ai RUOLI, dove descrive dove un
//  giocatore si mette e non quanto vale.
//
//  Il caso che ha fatto nascere la tavola: una punta che pressa aiuta POCO la
//  difesa (-0,10, meno della meta' di un centrocampista che scala) ma consuma
//  MOLTO (1,35, il valore piu' alto). E' una scelta che si paga nel finale di
//  partita, non un interruttore gratuito. Il contrario vale per il difensore
//  bloccato: aiuta parecchio e consuma meno, perche' corre di meno.
//
//  Chi ha stamina alta paga meno il conto: il consumo per blocco e' gia'
//  modulato dalla stamina (CONSUMO_MOD_STAMINA), quindi una punta che pressa e
//  ha fiato regge, una che non ce l'ha si spegne. Non serve altro codice.
//
//  A SOMMA ZERO. Ogni vettore di punti somma a zero fra le tre linee: un
//  compito SPOSTA l'enfasi, non crea forza. E' la stessa regola che lo stile di
//  gioco segue gia' nel motore ("redistribuzione a somma zero in PUNTI di
//  overall tra DEF/MID/ATT").
//
//  Non e' pignoleria contabile: prima il pressing alto sommava +1,27 netti, e
//  quasi tutti gli altri erano positivi. Il risultato misurato era che TOCCARE
//  QUALUNQUE COSA conveniva — chi smanettava a caso batteva di 1,7 punti chi
//  lasciava il predefinito. Le tattiche devono poter essere ignorate senza
//  essere puniti: il guadagno deve venire dall'azzeccare la situazione, non
//  dall'aver aperto la schermata.
//
//  versoDifesa  quanta parte del peso che lascia l'attacco arriva DIRETTAMENTE
//               in difesa, invece di fermarsi a centrocampo.
//
//  Serve perche' senza non funzionava, ed e' istruttivo. La formula sposta il
//  peso di una linea alla volta, ma una punta ha DEF 0 e MID 0,05: tutto quello
//  che lasciava l'attacco si fermava a centrocampo e alla difesa non arrivava
//  niente. Misurato: la punta che pressa faceva subire DI PIU' (1,06 gol contro
//  1,02) pagando otto punti di condizione — uno svantaggio puro.
//  Il pressing pero' non e' un arretramento, e' lavoro difensivo fatto in
//  avanti: e' giusto che arrivi in difesa senza passare dal centrocampo. Per un
//  difensore che si blocca vale il contrario, e infatti la quota e' bassa.
// ============================================================
export const COMPITI_REPARTO = {
  DEF: {
    difesa:  { nome: 'Bloccato',      energia: 0.96, punti: { DEF: 0.30, MID: -0.10, ATT: -0.20 } },
    attacco: { nome: 'Si sgancia',    energia: 1.07, daFiato: true, punti: { DEF: -0.55, MID: 0.15, ATT: 0.40 } },
  },
  MID: {
    difesa:  { nome: 'In copertura',  energia: 1.02, punti: { DEF: 0.45, MID: 0.05, ATT: -0.50 } },
    attacco: { nome: 'Si inserisce',  energia: 1.08, daFiato: true, punti: { DEF: -0.50, MID: -0.15, ATT: 0.65 } },
  },
  ATT: {
    difesa:  { nome: 'Pressing alto', energia: 1.06, idoneita: 'fiato', daFiato: true, punti: { DEF: 0.25, MID: 1.10, ATT: -1.35 } },
    attacco: { nome: 'Sul filo',      energia: 0.95, punti: { DEF: -0.30, MID: -0.25, ATT: 0.55 } },
  },
};

// ------------------------------------------------------------
//  QUELLO CHE UN COMPITO COMPRA, IN PUNTI DI LINEA
//
//  Lo spostamento di peso da solo non bastava, ed e' un limite strutturale che
//  vale la pena avere scritto: forzeLinee() calcola una MEDIA pesata. Dare peso
//  difensivo a una punta non aggiunge un difensore in piu', diluisce la media
//  con qualcuno che li' vale meno — quindi il pressing alto, per quanto lo si
//  tarasse, non poteva aiutare. Misurato in ogni scenario: sempre in perdita.
//
//  Ma pressare non vuol dire "mettere un corpo in area": vuol dire togliere il
//  pallone all'avversario. Quel canale nel motore c'e' gia' ed e' il CONTROLLO,
//  che dipende dallo scarto fra i due centrocampi e moltiplica gli xG di
//  entrambe le squadre. Un compito puo' quindi aggiungere punti alle linee,
//  nella stessa forma additiva della familiarita' e dello stile di gioco.
//
//  Il pressing compra soprattutto CONTROLLO (+1,4 a giocatore): con due punte
//  fresche sono +2,8 punti di centrocampo, cioe' la palla la tieni tu. Quando
//  il fiato finisce il beneficio svanisce e resta solo il costo.
//
//  TARATO SU UNA STAGIONE, NON SU UNA PARTITA, ed e' la cosa piu' importante
//  imparata qui. Dentro i novanta minuti la condizione scende di otto punti: il
//  "si spegne col fiato" e' quasi inerte. Il conto del pressing si paga FRA una
//  partita e l'altra, perche' la condizione si porta dietro e il recupero non
//  tiene il passo. Misurare una partita sola non poteva vedere niente.
//
//  Su trenta giornate, punti normalizzati su 38:
//
//      punte neutre                40,2
//      pressing, stamina media     40,3
//      pressing, stamina 90        42,1
//      pressing, stamina 55        37,9
//
//  Il pressing conviene se hai le gambe, e' indifferente con punte normali e ti
//  punisce se le gambe non ci sono. E' una scelta viva in tutti e due i versi,
//  che e' il requisito: un'opzione che non conviene mai non e' una scelta.
//  E' anche come funziona in Football Manager, dove aggredire alto e' fra gli
//  approcci piu' forti e chiede rosa profonda e rotazione.
// ------------------------------------------------------------
export function puntiCompiti(lineup) {
  const out = { DEF: 0, MID: 0, ATT: 0 };
  const compiti = lineup?.compiti;
  if (!compiti) return out;
  for (let i = 0; i < compiti.length; i++) {
    const c = compiti[i];
    if (!c || c === 'equilibrio') continue;
    const slot = lineup.slots?.[i];
    const r = repartoDi(slot);
    const def = COMPITI_REPARTO[r]?.[c];
    if (!def?.punti) continue;
    const g = lineup.titolari?.[i];
    // I compiti di corsa rendono in proporzione al fiato residuo, come lo
    // spostamento di peso: forzeLinee() gira a ogni blocco, quindi il pressing
    // si spegne da solo nel finale.
    const q = def.daFiato ? resaFiato(g?.condizione) : 1;
    // Chi non ha il profilo per quel compito ne ricava meno, mai di piu'.
    const resa = 0.35 + 0.65 * ((idoneitaCompito(g, c, slot) + 1) / 2);
    out.DEF += def.punti.DEF * q * resa;
    out.MID += def.punti.MID * q * resa;
    out.ATT += def.punti.ATT * q * resa;
  }
  return out;
}

// Quanto un compito "di corsa" rende, data la condizione di chi lo esegue.
// A pieno fiato tutto, sotto il 35% niente: e' una corsa a vuoto.
const resaFiato = (cond) => Math.max(0, Math.min(1, ((cond ?? 100) - 35) / 55));

const repartoDi = (slot) => (REPARTO[slot] === 'GK' ? null : REPARTO[slot] ?? 'MID');

/**
 * Quanto peso sposta un COMPITO fra le linee: sempre zero.
 *
 * Restava dal primo disegno. I compiti non spostano piu' peso — forzeLinee
 * calcola una media pesata, quindi spostare peso diluisce invece di rinforzare
 * (vedi COMPITI_REPARTO). La funzione resta perche' pesiConCompito ne ha
 * bisogno per il canale dei RUOLI, dove lo spostamento ha senso: descrive dove
 * un giocatore si mette, non quanto vale.
 */
export function spostamentoCompito(slot, compito, giocatore = null) {
  const r = repartoDi(slot);
  if (!r || !compito || compito === 'equilibrio') return 0;
  const c = COMPITI_REPARTO[r]?.[compito];
  if (!c || typeof c.spostamento !== 'number') return 0;
  return c.daFiato ? c.spostamento * resaFiato(giocatore?.condizione) : c.spostamento;
}

/** Quanto consuma in piu' (o in meno) chi ha quel compito. 1 = normale. */
export function costoEnergiaCompito(slot, compito) {
  const r = repartoDi(slot);
  if (!r || !compito || compito === 'equilibrio') return 1;
  return COMPITI_REPARTO[r]?.[compito]?.energia ?? 1;
}

export function idoneitaCompito(g, compito, slot = null) {
  if (!g || compito === 'equilibrio' || !compito) return 0;
  const r = repartoDi(slot);
  // Alcuni compiti non si giudicano sul profilo offensivo/difensivo.
  // "Pressa e rientra" e' il caso che ha fatto nascere la deroga: una punta
  // che pressa non lo fa perche' sa contrastare — su quel metro qualunque
  // attaccante e' negato, e il compito rendeva zero a chiunque lo si desse.
  // Lo fa perche' ha il fiato per farlo, e la misura giusta e' la stamina.
  if (COMPITI_REPARTO[r]?.[compito]?.idoneita === 'fiato') {
    return Math.max(-1, Math.min(1, ((g.stamina ?? 70) - 68) / 22));
  }
  const off = ((g.finishing ?? 50) + (g.dribbling ?? 50)) / 2;
  const dif = g.tackle ?? 50;
  const tilt = Math.max(-1, Math.min(1, (off - dif) / 25));
  return compito === 'attacco' ? tilt : -tilt;
}

export function pesiConCompito(w, compito, giocatore, extra = 0, slot = null) {
  // extra e' lo spostamento che aggiunge il RUOLO (engine/ruoli.js): un
  // incursore avanza anche a compito equilibrio, uno schermo arretra. Ruolo e
  // compito sono due assi indipendenti che si sommano su questo stesso canale.
  const netto = spostamentoCompito(slot, compito, giocatore) + extra;
  if (!w || Math.abs(netto) < 0.001) return w;
  const compitoEff = netto > 0 ? 'attacco' : 'difesa';
  const k = Math.min(0.5, Math.abs(netto));
  const r = repartoDi(slot);
  const resa = 0.15 + 0.85 * ((idoneitaCompito(giocatore, compitoEff, slot) + 1) / 2);
  const q = compitoEff === 'difesa' ? (COMPITI_REPARTO[r]?.difesa?.versoDifesa ?? 0) : 0;
  if (compitoEff === 'attacco') {
    return {
      DEF: w.DEF * (1 - k),
      MID: w.MID * (1 - k) + w.DEF * k * resa,
      ATT: w.ATT + w.MID * k * resa,
    };
  }
  return {
    DEF: w.DEF + w.MID * k * resa + w.ATT * k * resa * q,
    MID: w.MID * (1 - k) + w.ATT * k * resa * (1 - q),
    ATT: w.ATT * (1 - k),
  };
}

export const CORSIE = ['SX', 'CEN', 'DX'];

export const PESI_CORSIA = {
  GK:  { SX: 0.15, CEN: 0.70, DX: 0.15 },
  CB:  { SX: 0.20, CEN: 0.60, DX: 0.20 },
  LB:  { SX: 0.85, CEN: 0.15, DX: 0.00 },
  RB:  { SX: 0.00, CEN: 0.15, DX: 0.85 },
  LWB: { SX: 0.90, CEN: 0.10, DX: 0.00 },
  RWB: { SX: 0.00, CEN: 0.10, DX: 0.90 },
  CDM: { SX: 0.15, CEN: 0.70, DX: 0.15 },
  CM:  { SX: 0.20, CEN: 0.60, DX: 0.20 },
  CAM: { SX: 0.20, CEN: 0.60, DX: 0.20 },
  LM:  { SX: 0.80, CEN: 0.20, DX: 0.00 },
  RM:  { SX: 0.00, CEN: 0.20, DX: 0.80 },
  LW:  { SX: 0.80, CEN: 0.20, DX: 0.00 },
  RW:  { SX: 0.00, CEN: 0.20, DX: 0.80 },
  ST:  { SX: 0.15, CEN: 0.70, DX: 0.15 },
  CF:  { SX: 0.15, CEN: 0.70, DX: 0.15 },
};

// ============================================================
//  SPOSTAMENTI CONSENTITI DI UNA POSIZIONE
//
//  Gli schemi personalizzati: scelto un modulo, una posizione puo' cambiare
//  DENTRO LA PROPRIA LINEA — stringersi al centro, allargarsi, alzarsi o
//  abbassarsi — ma non cambiare linea.
//
//  PERCHE' NON PUO' CAMBIARE LINEA. Perche' cambierebbe il modulo, e il modulo
//  l'utente l'ha gia' scelto. In un 4-4-2 i due CM possono diventare CDM: i
//  centrocampisti restano quattro. Se invece una punta scendesse a CAM non
//  sarebbe piu' un 4-4-2 ma un 4-4-1-1, cioe' un modulo diverso con una
//  familiarita' diversa e un nome che non corrisponde piu' a niente.
//  (Segnalato dall'utente: la prima versione consentiva ST -> CAM ed era un
//  errore mio.)
//
//  Dentro la linea vale anche la corsia: si passa a una corsia adiacente, mai
//  da sinistra a destra. Le linee sono quelle di REPARTO, qui sopra, cosi'
//  "stessa linea" vuol dire la stessa cosa nel motore e nell'interfaccia.
//
//  Il portiere non si sposta. Il CF non compare: nessun modulo lo schiera, e
//  offrirlo come bersaglio e' un errore gia' corretto una volta (migrazione
//  20260914100000).
//
//  Prima voce di ogni lista = la posizione stessa, cosi' l'elenco nell'ordine
//  in cui viene mostrato parte sempre da "lascia com'e'".
// ============================================================
export const SPOSTAMENTI_SLOT = {
  // difesa
  CB:  ['CB', 'LB', 'RB'],
  LB:  ['LB', 'LWB', 'CB'],
  RB:  ['RB', 'RWB', 'CB'],
  LWB: ['LWB', 'LB'],
  RWB: ['RWB', 'RB'],
  // centrocampo
  CDM: ['CDM', 'CM'],
  CM:  ['CM', 'CDM', 'CAM', 'LM', 'RM'],
  CAM: ['CAM', 'CM'],
  LM:  ['LM', 'CM'],
  RM:  ['RM', 'CM'],
  // attacco
  LW:  ['LW', 'ST'],
  RW:  ['RW', 'ST'],
  ST:  ['ST', 'LW', 'RW'],
  // il portiere non si sposta
  GK:  ['GK'],
};

export const PESI_SLOT = {
  CB:  { DEF: 1.00, MID: 0.10, ATT: 0.00 },
  LB:  { DEF: 0.75, MID: 0.25, ATT: 0.10 },
  RB:  { DEF: 0.75, MID: 0.25, ATT: 0.10 },
  LWB: { DEF: 0.60, MID: 0.40, ATT: 0.20 },
  RWB: { DEF: 0.60, MID: 0.40, ATT: 0.20 },
  CDM: { DEF: 0.55, MID: 0.75, ATT: 0.05 },
  CM:  { DEF: 0.30, MID: 1.00, ATT: 0.25 },
  CAM: { DEF: 0.10, MID: 0.65, ATT: 0.60 },
  LM:  { DEF: 0.25, MID: 0.75, ATT: 0.35 },
  RM:  { DEF: 0.25, MID: 0.75, ATT: 0.35 },
  LW:  { DEF: 0.05, MID: 0.30, ATT: 0.85 },
  RW:  { DEF: 0.05, MID: 0.30, ATT: 0.85 },
  ST:  { DEF: 0.00, MID: 0.05, ATT: 1.00 },
  CF:  { DEF: 0.00, MID: 0.05, ATT: 1.00 },
};

// ============================================================
//  MODULI
// ============================================================

export const MODULI = {
  '4-3-3':            ['GK','LB','CB','CB','RB','CM','CM','CM','LW','ST','RW'],
  '4-3-3 offensivo':  ['GK','LB','CB','CB','RB','CM','CM','CAM','LW','ST','RW'],
  '4-3-3 difensivo':  ['GK','LB','CB','CB','RB','CM','CM','CDM','LW','ST','RW'],
  '4-4-2':   ['GK','LB','CB','CB','RB','LM','CM','CM','RM','ST','ST'],
  '4-2-3-1': ['GK','LB','CB','CB','RB','CDM','CDM','CAM','LW','RW','ST'],
  // 4 ottobre 2026 (committente): esterni di centrocampo e un mediano davanti
  // alla difesa, non piu' due quinti LWB/RWB. Lo slot 6 (il CM centrale)
  // diventa CDM: i titolari gia' schierati restano allo stesso indice.
  '3-5-2':   ['GK','CB','CB','CB','LM','CM','CDM','CM','RM','ST','ST'],
  '3-4-3':   ['GK','CB','CB','CB','LM','CM','CM','RM','LW','ST','RW'],
  '5-3-2':   ['GK','LB','CB','CB','CB','RB','CM','CM','CM','ST','ST'],
  '4-2-4':   ['GK','LB','CB','CB','RB','CM','CM','LW','ST','ST','RW'],
  // 8 novembre 2026 (committente): 4-5-1 con due esterni, due mezzali e un mediano;
  // il 4-4-1-1 e' lo stesso schieramento col mediano alzato a trequartista (slot 7).
  '4-5-1':   ['GK','LB','CB','CB','RB','LM','CM','CDM','CM','RM','ST'],
  '4-4-1-1': ['GK','LB','CB','CB','RB','LM','CM','CAM','CM','RM','ST'],
  // 15 dicembre 2026 (committente): il 3-4-2-1 e' il 3-4-3 con le ali (slot 8 e 10) trequartisti; il 4-2-3-1
  // con esterni e' il 4-2-3-1 con le ali (slot 8 e 9) esterni di centrocampo. Le posizioni si spostano solo
  // dentro la loro linea, quindi senza moduli propri queste due forme non si potevano schierare.
  '3-4-2-1': ['GK','CB','CB','CB','LM','CM','CM','RM','CAM','ST','CAM'],
  '4-2-3-1 con esterni': ['GK','LB','CB','CB','RB','CDM','CDM','CAM','LM','RM','ST'],
};

// conteggi nominali per la formula di counter
export const CONTEGGI = {};
for (const [nome, slots] of Object.entries(MODULI)) {
  const c = { DEF: 0, MID: 0, ATT: 0 };
  for (const s of slots) if (s !== 'GK') c[REPARTO[s]]++;
  // wing-back: nominalmente contano come centrocampisti nel nome del modulo
  if (nome === '3-5-2') { c.DEF = 3; c.MID = 5; c.ATT = 2; }
  if (nome === '5-3-2') { c.DEF = 5; c.MID = 3; c.ATT = 2; }
  CONTEGGI[nome] = c;
}

// ============================================================
//  STILI DI GIOCO
//  Leva tattica indipendente dal modulo: redistribuzione a somma zero tra
//  DEF/MID/ATT, in punti di overall, stessa unita' del profilo strutturale
//  e del bonus casa. Nessuno stile e' un buff netto, solo uno spostamento
//  di enfasi. Chiavi tenute in sync a mano con private.stili_validi() lato
//  DB e con STILE_LABEL/STILE_DESCRIZIONI nel frontend (design.md §6.8) —
//  stesso pattern gia' in uso per MODULI/moduli_validi().
// ============================================================

// 9 settembre 2026: tutte le ampiezze dimezzate. La redistribuzione e' a
// somma zero in PUNTI di overall, ma non sui GOL: l'xG e' esponenziale nel
// differenziale ATT-DEF, quindi spostare peso sull'attacco ne aggiunge piu'
// di quanti la difesa ne tolga. Misurato a familiarita' piena, l'escursione
// fra l'accoppiamento piu' prolifico e il piu' avaro era di 3.20 gol
// (2.01-5.21): lo stile pesava piu' del divario di forza fra le squadre, e i
// partecipanti sceglievano di conseguenza (53% di stili offensivi in Serie F,
// blocco_basso usato 1 volta su 160). Dimezzate, l'escursione scende a 1.24:
// lo stile resta una leva che si sente, senza essere la piu' importante.
// La matrice completa e' il TEST B di tools/validazione/simulate-reale.js.
export const STILI = {
  equilibrato:     { DEF: 0,     MID: 0,     ATT: 0 },
  contropiede:     { DEF: 1.5,   MID: -1.5,  ATT: 0 },
  possesso_palla:  { DEF: -0.75, MID: 1.5,   ATT: -0.75 },
  fasce:           { DEF: -0.75, MID: -0.5,  ATT: 1.25 },
  recupero_veloce: { DEF: -1.5,  MID: 0.75,  ATT: 0.75 },
  // Era {0, -1.5, 1.5}: il piu' forte di tutti (+2,9 punti su 38 contro
  // equilibrato). Un punto d'attacco vale ~3 di centrocampo (xG +9% contro
  // ctrl ~2,8% per parte): la somma zero in PUNTI non e' neutra. Bilanciato
  // sull'effetto il 2 ottobre 2026 (registro, punto 34).
  diretto:         { DEF: 0,     MID: -1.5,  ATT: 0.9 },
  blocco_basso:    { DEF: 2.0,   MID: -1.0,  ATT: -1.0 },
  // Personalizzato (6 ottobre 2026): lo stile e' neutro, come equilibrato; a
  // contare sono le indicazioni di squadra (linea, ampiezza, velocita',
  // dove si attacca), che sotto uno stile preimpostato restano bloccate.
  personalizzato:  { DEF: 0,     MID: 0,     ATT: 0 },
};

// ============================================================
//  IDENTITA' DEGLI STILI IN PARTITA (docs/decisioni-tattiche.md, punto 34)
//  Oltre allo spostamento di forza qui sopra, lo stile decide COME si gioca:
//  ritmo    quanto la partita e' aperta, per ENTRAMBE le squadre: il motore
//           usa la media dei due stili e moltiplica gli xG di tutti e due.
//           Simmetrico, quindi non regala niente in media: cambia la varianza
//           (una partita chiusa aiuta chi e' piu' debole).
//  possesso quanta palla si tiene in piu' o in meno (statistica, passaggi).
//  volumeTiri quanti tiri a parita' di xG: tanti e da lontano o pochi e buoni.
//             Cambia solo il conteggio dei tiri, mai i gol.
//  RITMO_NORMA e TIRI_NORMA riportano a 1 la media sul mix di stili misurato
//  nelle leghe (fasce 28%, equilibrato 27%, diretto 19%, contropiede 13%,
//  recupero veloce 6%, possesso 6%, blocco basso 1%), cosi' i totali del gioco
//  restano nei target. Senza stile (suite storica) nessun effetto.
// ============================================================
export const STILI_PARTITA = {
  equilibrato:     { ritmo: 1.00, possesso: 0,     volumeTiri: 1.00 },
  contropiede:     { ritmo: 0.95, possesso: -0.08, volumeTiri: 0.85 },
  possesso_palla:  { ritmo: 0.90, possesso: 0.09,  volumeTiri: 0.85 },
  fasce:           { ritmo: 1.04, possesso: 0,     volumeTiri: 1.10 },
  recupero_veloce: { ritmo: 1.10, possesso: 0.03,  volumeTiri: 1.08 },
  diretto:         { ritmo: 1.06, possesso: -0.05, volumeTiri: 1.25 },
  blocco_basso:    { ritmo: 0.80, possesso: -0.10, volumeTiri: 0.70 },
  personalizzato:  { ritmo: 1.00, possesso: 0,     volumeTiri: 1.00 },
};
// Le indicazioni di squadra (linea, ampiezza) aggiungono la loro impronta a
// quella dello stile (registro, punto 35). Solo con le tattiche accese: senza,
// il chiamante non le passa e non hanno effetto.
//   tiriConcessi  moltiplica i tiri dell'AVVERSARIO (linea alta: pochi ma
//                 buoni alle spalle; bassa: tanti, da lontano). Mai i gol.
//   contrasti, dribbling  moltiplicano le relative statistiche.
export const INDICAZIONI_PARTITA = {
  linea: {
    alta:  { ritmo: 1.04, possesso: 0.03,  tiriConcessi: 0.90, contrasti: 1.15 },
    bassa: { ritmo: 0.95, possesso: -0.03, tiriConcessi: 1.12, contrasti: 1.10 },
  },
  ampiezza: {
    larga:   { ritmo: 1.02, volumeTiri: 1.05, dribbling: 1.15 },
    stretta: { ritmo: 0.98, volumeTiri: 0.95, possesso: 0.01 },
  },
  // Velocita' di manovra (6 ottobre 2026): ragionata tiene palla e tira meno
  // ma meglio; veloce verticalizza subito e tira di piu'.
  velocita: {
    ragionata: { ritmo: 0.97, possesso: 0.04,  volumeTiri: 0.92 },
    veloce:    { ritmo: 1.04, possesso: -0.03, volumeTiri: 1.08 },
  },
};
export const RITMO_NORMA = 1 / 1.0184;
export const TIRI_NORMA = 1 / 1.0514;

// ============================================================
//  PESI STATISTICHE PER RUOLO
// ============================================================

export const PESI_STAT = {
  tiri:      { ATT: 3.0, CAM: 1.8, LW: 2.2, RW: 2.2, LM: 1.0, RM: 1.0, CM: 0.8, CDM: 0.4, DEF: 0.25, GK: 0 },
  passaggi:  { CM: 1.6, CDM: 1.5, CAM: 1.4, CB: 1.3, LB: 1.2, RB: 1.2, LWB: 1.2, RWB: 1.2, LM: 1.1, RM: 1.1, LW: 0.7, RW: 0.7, ATT: 0.6, GK: 0.35 },
  contrasti: { CB: 1.7, CDM: 1.6, LB: 1.4, RB: 1.4, LWB: 1.4, RWB: 1.4, CM: 1.1, LM: 0.9, RM: 0.9, CAM: 0.6, LW: 0.5, RW: 0.5, ATT: 0.4, GK: 0 },
  dribbling: { LW: 2.0, RW: 2.0, CAM: 1.6, ATT: 1.2, LM: 1.3, RM: 1.3, CM: 0.7, LWB: 0.6, RWB: 0.6, CDM: 0.35, DEF: 0.15, GK: 0 },
};

export function pesoStat(tipo, slot) {
  const t = PESI_STAT[tipo];
  if (t[slot] !== undefined) return t[slot];
  const rep = REPARTO[slot];
  if (t[rep] !== undefined) return t[rep];
  return 0.5;
}
