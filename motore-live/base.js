// ============================================================
//  MOTORE AZIONE PER AZIONE — LE FONDAMENTA
//  Costanti, valutazioni dei gesti, tempo, eventi, cambi di possesso, sostituzioni.
//
//  Nasce dal prototipo tools/validazione/motore-azioni.mjs (16/9/2026), di cui
//  tiene il cuore: ogni azione e' un duello logistico fra due valutazioni
//  fatte di attributi veri. In piu' qui ogni azione ha un punto del campo, un
//  giocatore che la fa e uno che la subisce.
//
//  NON E' IL MOTORE DEL GIOCO: quello resta engine/, validato e in uso.
//  Questo diventa il motore solo dopo aver passato la sua validazione
//  (tools/validazione/prova-motore-live.mjs) e con l'ok del committente.
// ============================================================

import { rnd, rndInf } from './rng.js';
import { CAMPO, GEO, clamp, inSquadra, inCampo, posizione, forma, insegue } from './campo.js';
import { bonusRuolo, energiaCompito } from './ruoli.js';
import { REPARTO, penalitaRuolo } from '../engine/config.js';
export { fattoreCondizione } from '../engine/engine.js';

// ------------------------------------------------------------
//  Costanti da tarare. Stanno tutte qui: sono l'unica cosa che si tocca
//  quando i numeri non tornano.
// ------------------------------------------------------------
export const CFG = {
  SEC_TEMPO: 45 * 60,
  // --- supplementari e rigori (solo nelle partite che devono avere un vincitore: opt.supplementari) ---
  SEC_SUPPL: 15 * 60,        // ogni tempo supplementare
  CAMBI_SUPPL: 1,            // un cambio in piu' ai supplementari, come nel motore ufficiale
  RIG_SERIE: 5,              // i rigori della serie, poi a oltranza
  RIG_MAX: 50,               // oltre, decide il sorteggio (mai raggiunto nelle prove)
  RIG_SOSTA: 45,             // secondi fra un rigore e l'altro
  // Ripidita' del duello: la costante piu' delicata (vedi il prototipo). Piu' e' bassa, piu' ogni duello premia il
  // migliore, e i duelli sono centinaia.
  SCALA_DUELLO: 15,
  VANTAGGIO_CASA: 1.0,
  LIVELLO_RIF: 74,            // forza media (OVR) a cui sono tarati i riferimenti assoluti: vedi p.liv

  // --- tempo ---
  SEC_TOCCO: 3.0,            // quanto si tiene palla prima di giocarla (in media)

  // --- la velocita' di manovra (14/12/2026): una scelta del piano partita, da 0 (lenta) a 10 (veloce) ---
  // Nel motore vale da -1 a +1 (tattica.velocita). Veloce: si tiene meno palla (la difesa ha meno tempo per
  // risistemarsi), si cerca di piu' la giocata in avanti e il filtrante, ma i passaggi sono piu' rischiosi e ci si
  // stanca di piu'. Lenta: il contrario, piu' possesso sicuro e azioni piu' lunghe.
  VEL_TOCCO: 0.3,            // quanto cambia il tempo di un tocco agli estremi (+-30%)
  VEL_SPINTA: 0.35,          // quanto si cerca il compagno piu' avanti
  VEL_PRECISIONE: 3,         // punti tolti (veloce) o dati (lenta) a ogni passaggio (a 4 la manovra verticale non rendeva mai)
  VEL_FILTRANTE: 0.4,        // quanto si cerca la palla dietro la linea
  VEL_PALLA: 15,             // metri al secondo di un passaggio

  // --- pressione ---
  RAGGIO_PRESSIONE: 8,       // metri: quanto conta un avversario in base alla distanza
  INT_RIF: 1.0,              // affollamento "normale" intorno alla palla
  PESO_INT: 9,               // punti in piu' per chi difende quando la zona e' affollata
  BONUS_PRESSING: 4.5,         // punti del pressing alto nella meta' campo avversaria
  PESO_SLANCIO: 12,          // punti in meno per chi difende mentre l'avversario riparte
  CORSA: 0.5,                // chi porta palla e' disturbato per meta' dal mestiere di chi difende e per meta' dalla sua corsa (vedi PESI.corsa)

  // --- passaggio ---
  BONUS_PASSAGGIO: 20,       // passare e' piu' facile che intercettare
  MALUS_LUNGO: 0.45,         // punti per metro oltre i 12
  MALUS_AVANTI: 0.28,        // punti per metro guadagnato
  P_FUORI: 0.18,             // passaggi sbagliati che escono dal campo
  P_FALLO_SU_PASSAGGIO: 0.10,
  P_FILTRANTE: 0.13,
  FILTRANTE_CAM: 1.5,        // il trequartista cerca il filtrante piu' spesso degli altri (e' il suo mestiere, e il modulo con lui ne ha bisogno)
  P_FUORIGIOCO: [0.10, 0.18, 0.28],   // linea avversaria bassa, media, alta
  P_UNO_CONTRO_UNO: 0.7,     // chi scappa dietro la linea arriva a tirare da solo davanti al portiere
  SCATTO_LINEA_ALTA: 10,     // contro la linea alta chi scappa ha piu' campo davanti: vince piu' spesso la corsa col difensore (dal 57% al 72%)

  // --- dribbling e conduzione ---
  P_DRIBBLING: 0.045,
  BONUS_DRIBBLING: 3,
  P_CONDUZIONE: 0.25,
  SPAZIO_LIBERO: 8,
  FALLO_SU_DRIBBLING: 0.20,  // chi e' saltato stende l'uomo
  FALLO_SU_CONTRASTO: 0.28,  // il contrasto e' irregolare
  FALLO_IN_AREA: 0.32,       // in area si entra molto meno

  // --- conclusione ---
  P_TIRO: 1.05,               // era 1,6: sulle rose vere di Serie F si tirava 34 volte a partita (motore di oggi 25)
  DIST_TIRO: 9,
  MALUS_PRESSIONE_TIRO: 0.165,
  MALUS_DISTANZA: 0.9,       // punti per metro oltre gli 11
  MALUS_ANGOLO: 10,
  MALUS_TESTA: 8,
  MALUS_BARRIERA: 0,
  P_RESPINTO: 0.16,
  QUOTA_SPECCHIO: 0.48,
  VANTAGGIO_PORTIERE: 11,   // era -0,5: gol per tiro in porta da 0,32 a 0,27, come il motore di oggi; 11 dal 21/12/2026 (tiene i gol totali con lo scarico)
  PORTIERE_RIF: 75,          // voto di parata del portiere tipico in una partita di livello LIVELLO_RIF
  // --- i bomber (21/12/2026): in Serie F le punte facevano il 66% dei gol e un fuoriclasse quasi 2 a partita ---
  MARCATURA_PUNTA: 1,        // il centravanti in zona gol riceve meno palloni (la difesa lo stringe): 1 = come prima (provato, sposta poco)
  MARCATURA_DA: 78,          // da quanti metri (verso la porta avversaria) vale la marcatura stretta
  TIRO_PUNTA: 0.7,           // quanto spesso il centravanti calcia quando potrebbe: 1 = com'era
  SCARICO_PUNTA: 0.65,       // quante volte il centravanti in zona gol la scarica a chi arriva a rimorchio, che tira lui: 0 = mai (com'era)
  TIRATORE_RIF: 80,          // voto di conclusione di un buon attaccante in una partita di livello LIVELLO_RIF
  PESO_TIRATORE: 0.75,       // quanto conta lo scarto del tiratore da quel riferimento sulla precisione: 1 = com'era (0,5 il 21/12 mattina: i campioni non si distinguevano abbastanza)
  PESO_PORTIERE: 0.5,        // quanto conta lo scarto del portiere da quel riferimento (1 = tutto, com'era fino al 13/11)

  // --- cross e palle inattive ---
  P_CROSS: 0.38,
  CROSS_ESTERNI_DA: 68,      // gli esterni di centrocampo crossano gia' dalla trequarti (gli altri dal fondo, oltre i 76 metri)
  BONUS_CROSS: 6,
  VANTAGGIO_DIF_AEREO: 6,
  P_TIRO_SU_CROSS: 0.62,

  // --- cartellini ---
  P_GIALLO: 0.128,
  P_ROSSO: 0.003,
  ROSSO_CHIARA: 0.013,       // in piu' se il fallo ferma una ripartenza lanciata verso la porta
  GIALLO_AMMONITO: 0.42,       // chi e' gia' ammonito sta piu' attento (e l'arbitro ci pensa): quanta parte del rischio di giallo gli resta

  // --- ripartenza ---
  SLANCIO_UOMINI: 0.8,
  SLANCIO_SPAZIO: 0.6,
  MENT_SPINTA: 0.5,          // quanto la mentalita' offensiva spinge in avanti la giocata (per ogni gradino)
  MENT_TIRO: 0.10,           // e quanto fa tirare di piu' (era 0,16: con la scala da -5 a +5 l'offensiva rendeva sempre un po' di piu', 14/12)
  MENT_TIRO_DIF: 0.10,       // la mentalita' difensiva fa tirare di meno (per ogni gradino sotto zero)
  SLANCIO_MENTALITA: 0.13,// chi attacca con tanti uomini, quando perde palla ne ha meno dietro (era 0,08, ritarato il 14/12)
  SLANCIO_SGANCIATI: 0.002,  // lo stesso per i singoli, per ogni metro di cui giocano piu' su del loro posto (ruoli.js). E' poco perche' chi
                             // sale si conta gia' fra gli uomini tagliati fuori: a 0,006 lo si pagava due volte
  CALO_SLANCIO: 0.7,

  // --- la fuga sulla fascia (14/11/2026): l'uomo di fascia veloce punta il fondo ---
  P_FUGA: 0.08,              // quanto spesso ci prova un uomo di fascia di velocita' media (0 = meccanica spenta)
  FUGA_DA: 48, FUGA_A: 82,   // in che tratto di campo (metri dalla propria porta)
  FUGA_RIF: 68,              // lo scatto di un uomo di fascia qualunque: sopra ci prova di piu', sotto di meno
  FUGA_CROSS: 0.65,          // arrivato sul fondo, quante volte la mette subito in mezzo
  // --- le punizioni tirate: quanto conta chi le batte ---
  PUNIZIONE_RIF: 70,         // il voto di un battitore qualunque
  PESO_PUNIZIONE: 0.5,       // 1 = conta tutta la differenza dal battitore qualunque; meno = lo specialista stacca di meno

  // --- il riequilibrio delle caratteristiche (14/11/2026) ---
  // I riferimenti sono le medie vere degli undici di Serie F (misura del 14/11): chi sta sopra guadagna, chi sta sotto perde
  PROTEZIONE_RIF: 74, CROSS_RIF: 67,
  PESO_PROTEZIONE: 0.7,      // quanto chi protegge bene il pallone passa meglio sotto pressione, e chi lo protegge male peggio
  DRIBBLING_DA: 35,          // sotto questo voto quasi non ci si prova; a 70 ci si prova quanto prima, a 90 molto di piu'
  CROSS_SUL_TIRO: 0.6,       // un cross fatto bene rende piu' facile il colpo di testa che ne nasce
  TIRO_DOPO_DRIBBLING: 0.3,  // saltato l'uomo vicino alla porta, quante volte si tira subito, senza nessuno addosso
  TIRO_SU_RIBATTUTA: 0.3,    // il pallone respinto dal portiere che finisce a un attaccante: quante volte lo calcia al volo
  PRESA_RIF: 78,             // la presa di un portiere qualunque: sopra blocca piu' palloni, sotto ne lascia piu' a meta'
  ALTEZZA_RIF: 182,          // l'altezza di un giocatore qualunque, in centimetri
  PESO_ALTEZZA: 0.3,         // punti in piu' nei colpi di testa e nei duelli aerei per ogni centimetro sopra (o sotto)

  // --- infortuni (14/11/2026): dentro la partita, e dipendono da come si gioca ---
  INFORTUNI: true,
  INF_BASE: 0.0235,          // probabilita' per giocatore in una partita intera, fresco e riposato (il motore di oggi ha 0,025: il resto arriva dai falli)
  INF_FATICA: 3.2,           // chi e' stanco rischia di piu': 0,4 volte da fresco, 1 volta alla stanchezza media di una partita (0,19), 2,6 volte da sfinito
  INF_FALLO: 0.004,          // a ogni fallo subito, la probabilita' che chi lo subisce si faccia male
  INF_SOSTA: 45,             // secondi di gioco fermo per soccorrerlo e cambiarlo

  // --- il VAR (15/11/2026): ogni tanto la decisione cambia dopo la revisione ---
  VAR: true,
  VAR_GOL: 0.035,            // quota di gol annullati dopo la revisione (fuorigioco, fallo in attacco, tocco di mano)
  VAR_RIGORE_DATO: 0.3,      // quota di rigori che l'arbitro non aveva visto e arrivano dal VAR (non cambia quanti rigori ci sono)
  VAR_RIGORE_TOLTO: 0.06,    // quota di falli in area che la revisione cancella (fuori area, o non era fallo)
  VAR_ROSSO: 0.4,            // quota di rossi diretti che arrivano dopo la revisione (non cambia quante espulsioni ci sono)
  VAR_SOSTA: 70,             // secondi di gioco fermo per la revisione

  // --- stanchezza ---
  PESO_FATICA: 7,            // punti persi a fatica piena
  FATICA_PRESSING: 0.22,     // il pressing alto stanca di piu', quello basso di meno
  FATICA_VELOCITA: 0.08,     // la manovra veloce stanca di piu', quella lenta di meno
  FATICA_MENTALITA: 0.03,    // chi attacca con tanti uomini corre di piu' (solo la mentalita' offensiva)
  // familiarita' (indice FTSG, 14/12/2026): media tra modulo e piano (attacco + difesa), da 0 a 1. A 0 ogni giocatore
  // di movimento perde questi punti in ogni giocata. Piu' basso dei 3,5 del motore vecchio (engine/config.js
  // FAM_MALUS_MAX) perche' qui tocca ogni gesto, in attacco e in difesa: a 3,5 un indice al 50% costava 12 punti a
  // stagione e nessuna contromossa conveniva piu'. A 1,5: 50% circa -5, 0% circa -10 (prova-familiarita-live.mjs)
  FAM_MALUS: 1.5,
};

// I pesi dicono quanto ciascun attributo conta in quel gesto. Sommano a 1:
// cosi' il risultato resta sulla scala 1-99 degli attributi e si legge.
export const PESI = {
  passaggio: { short_passing: 0.40, mentality_vision: 0.25, mentality_composure: 0.20, skill_long_passing: 0.15 },
  lancio: { skill_long_passing: 0.55, mentality_vision: 0.25, short_passing: 0.20 },
  pressione: { mentality_interceptions: 0.35, defending_marking_awareness: 0.30, standing_tackle: 0.25, mentality_aggression: 0.10 },
  corsa: { movement_reactions: 0.30, mentality_aggression: 0.25, stamina: 0.25, movement_acceleration: 0.10, movement_sprint_speed: 0.10 },
  contrasto: { standing_tackle: 0.40, defending_sliding_tackle: 0.15, defending_marking_awareness: 0.20, power_strength: 0.15, mentality_aggression: 0.10 },
  dribbling: { dribbling: 0.40, skill_ball_control: 0.25, movement_agility: 0.15, movement_acceleration: 0.20 },
  // la conclusione non e' solo «finalizzazione»: contano anche freddezza e controllo (riequilibrio del 14/11: da sola
  // la finalizzazione valeva una volta e mezza qualunque altra dote)
  conclusione: { finishing: 0.40, mentality_positioning: 0.22, power_shot_power: 0.15, mentality_composure: 0.13, skill_ball_control: 0.10 },
  // il tiro al volo: il pallone che arriva dal cross e non si colpisce di testa
  volo: { attacking_volleys: 0.50, finishing: 0.25, mentality_positioning: 0.15, movement_balance: 0.10 },
  // proteggere il pallone sotto pressione: controllo, agilita', equilibrio e forza
  protezione: { skill_ball_control: 0.30, movement_agility: 0.25, movement_balance: 0.25, power_strength: 0.20 },
  lungo: { power_long_shots: 0.55, power_shot_power: 0.25, mentality_composure: 0.20 },
  testa: { attacking_heading_accuracy: 0.50, power_jumping: 0.25, mentality_positioning: 0.15, power_strength: 0.10 },
  aereo: { attacking_heading_accuracy: 0.30, power_jumping: 0.30, power_strength: 0.20, defending_marking_awareness: 0.20 },
  cross: { attacking_crossing: 0.60, skill_curve: 0.15, mentality_vision: 0.25 },
  punizione: { skill_fk_accuracy: 0.55, skill_curve: 0.25, power_shot_power: 0.20 },
  rigore: { mentality_penalties: 0.70, mentality_composure: 0.30 },
  parata: { gk_reflexes: 0.40, gk_diving: 0.35, gk_positioning: 0.25 },
  rinvio: { gk_kicking: 0.70, skill_long_passing: 0.30 },
  scatto: { movement_sprint_speed: 0.60, movement_acceleration: 0.40 },
};

export function voto(g, gesto) {
  let somma = 0;
  const P = PESI[gesto];
  for (const k in P) somma += (g.a[k] ?? 40) * P[k];
  // chi e' alto salta piu' su: conta nei colpi di testa e nei duelli aerei (se l'altezza si conosce)
  if (g.alt && (gesto === 'testa' || gesto === 'aereo')) somma += (g.alt - CFG.ALTEZZA_RIF) * CFG.PESO_ALTEZZA;
  // g.bonus: quanto il giocatore sa fare il ruolo che gli e' stato dato (ruoli.js), zero col ruolo base
  // g.fam: il malus di familiarita' della squadra (preparaSquadra), zero per il portiere e a indice pieno
  // g.fc: la condizione con cui e' arrivato alla partita (15/12/2026), con la scala del motore validato: pieno da 85 in su,
  // 0,975 a 70, 0,94 a 55. Vale 1 nelle partite registrate prima, che si rigiocano identiche.
  return somma * (g.fc ?? 1) - CFG.PESO_FATICA * g.fatica * g.fatica + g.bonus - (g.fam ?? 0);
}

// Duello logistico: quanto spesso A la spunta su B.
// ------------------------------------------------------------
//  Il piano d'attacco e lo stile di difesa (14/11/2026): due scelte dell'allenatore, una per fase.
//  Sono moltiplicatori di cose che il motore fa gia': nessun piano e' il migliore in assoluto, ognuno paga con i
//  giocatori giusti. Misura: tools/validazione/prova-piani-live.mjs.
//    cross      quanto si va al cross e alla fuga sulla fascia      fasce     quanto si cerca il compagno largo
//    lungo      quanto si tira da fuori (oltre i 20 metri)          filtrante quanto si cerca la palla dietro la linea
//    qualita    punti in piu' sul tiro da dentro                    drib      quanto si punta l'uomo
//    lancio     quanto si cerca la punta lontana                    sconto    quanta parte del malus dei passaggi lunghi resta
// ------------------------------------------------------------
//    vicino     quanto si tira da dentro (chi aspetta l'occasione pulita tira meno)
//    dribVoto   punti tolti a chi punta l'uomo: se lo fai sempre, il difensore se lo aspetta
const PIANO_BASE = { cross: 1, fasce: 1, lungo: 1, vicino: 1, filtrante: 1, qualita: 0, drib: 1, dribVoto: 0, lancio: 1, sconto: 1 };
export const PIANI = {
  equilibrato: { ...PIANO_BASE },
  cross: { ...PIANO_BASE, cross: 1.5, fasce: 1.5, lungo: 0.7 },
  tiri: { ...PIANO_BASE, lungo: 2.0, filtrante: 0.8 },
  area: { ...PIANO_BASE, lungo: 0.5, vicino: 0.62, filtrante: 1.2, qualita: 1 },
  uno: { ...PIANO_BASE, drib: 1.5, dribVoto: -16, cross: 0.6 },
  lanci: { ...PIANO_BASE, lancio: 1.8, sconto: 1.1 },
};
//    linea, pressing  da dove parte la squadra (poi valgono gli ordini in partita)
//    fallo            quanti falli in piu' o in meno      contrasto  punti in piu' nel contrasto
//    fatica           quanto ci si stanca                 fg         quanti fuorigioco in piu'
//    buco             punti di scatto regalati alla punta quando la trappola non scatta
//    pressa           punti in piu' contro i passaggi avversari
//    duro             quanto fanno male i falli a chi li subisce
const DIFESA_BASE = { linea: 0, pressing: 0, fallo: 1, contrasto: 0, pressa: 0, fatica: 1, fg: 1, buco: 0, duro: 1 };
export const DIFESE = {
  equilibrato: { ...DIFESA_BASE },
  attendista: { ...DIFESA_BASE, linea: -1, pressing: -1, fallo: 0.75, duro: 0.8 },
  aggressivo: { ...DIFESA_BASE, pressing: 1, fallo: 1.35, contrasto: 6, pressa: 2, fatica: 1.06, duro: 1.5 },
  fuorigioco: { ...DIFESA_BASE, linea: 1, fg: 1.3, buco: 26 },
};

export const duello = (a, b) => 1 / (1 + Math.exp(-(a - b) / CFG.SCALA_DUELLO));

export const r1 = (n) => Math.round(n * 10) / 10;

// ------------------------------------------------------------
//  Eventi e tempo
// ------------------------------------------------------------

// Un evento della partita. t = secondi dall'inizio (continui, recuperi compresi), tm/s = tempo e secondi nel tempo.
// Le coordinate "da" e "a" sono del campo. dur = quanto dura il gesto (per la grafica).
export function ev(p, tipo, lato, g, extra) {
  const e = { t: r1(p.t), tm: p.tm, s: Math.floor(p.s), tipo, l: lato };
  if (g) e.g = g.id;
  if (extra) Object.assign(e, extra);
  p.eventi.push(e);
  return e;
}

export const xy = (lato, u, v) => { const q = inCampo(lato, u, v); return [r1(q[0]), r1(q[1])]; };

// Fa passare il tempo. fermo = palla non in gioco (non conta per il possesso).
// Il blocco di chi difende insegue la palla (vedi "insegue" in campo.js): fino all'istante "finoA" corre verso il
// punto dov'e' la palla adesso. Si chiama all'inizio di ogni azione e, nei passaggi, quando la palla lascia il piede:
// cosi' al blocco resta solo il tempo del volo per arrivare dove la palla atterra.
export function segui(p, finoA) {
  if (finoA <= p.tRif) return;
  p.rif = insegue(p.rif, p.palla, GEO.INSEGUE * (finoA - p.tRif));
  p.tRif = finoA;
}

export function tempo(p, dt, fermo) {
  p.s += dt; p.t += dt;
  if (!fermo) p.possSec[p.poss] += dt;
  for (const sq of p.sq) {
    const k = dt * (1 + CFG.FATICA_PRESSING * sq.tattica.pressing + CFG.FATICA_VELOCITA * (sq.tattica.velocita ?? 0)
      + CFG.FATICA_MENTALITA * Math.max(0, sq.tattica.mentalita));
    // lo sforzo: i secondi giocati, pesati per pressing, stile di difesa e compito. Serve a fine partita per la condizione.
    for (const g of sq.inCampo) { g.fatica = Math.min(1, g.fatica + g.rateFatica * k); g.sforzo += k * g.rateFatica / g.rateNeutro; }
  }
  // Infortuni da sforzo: piu' si e' stanchi piu' si rischia, quindi contano il pressing, lo stile di difesa, il compito
  // e i minuti nelle gambe. Un sorteggio per squadra a ogni passo; chi si fa male lo decide il rischio di ciascuno.
  if (!fermo && CFG.INFORTUNI && !p.infAttesa) {
    for (let lato = 0; lato < 2; lato++) {
      const sq = p.sq[lato];
      let tot = 0;
      for (const g of sq.inCampo) tot += rischioInfortunio(g);
      const r = rndInf(p);
      // reparto medico (20/12/2026): riduce della sua percentuale il rischio della squadra (stessi sorteggi, meno infortuni)
      if (r >= tot * (1 - Math.min(30, sq.medicoInf ?? 0) / 100) * dt / CFG.SEC_TEMPO / 2) continue;
      let x = rndInf(p) * tot;
      for (const g of sq.inCampo) { x -= rischioInfortunio(g); if (x <= 0) { p.infAttesa = { lato, id: g.id }; break; } }
      break;
    }
  }
}

// Il rischio di un giocatore su una partita intera: eta', condizione con cui e' arrivato, ruolo e stanchezza di adesso
export function rischioInfortunio(g) {
  const eta = g.eta == null ? 1 : g.eta >= 33 ? 1.5 : g.eta >= 30 ? 1.25 : g.eta <= 21 ? 0.9 : 1;
  return CFG.INF_BASE * (0.4 + CFG.INF_FATICA * g.fatica) * (g.rep === 'GK' ? 0.5 : 1) * eta * (1 + (100 - (g.cond ?? 100)) / 50);
}

// L'overall che un giocatore avrebbe in quel posto: la stessa regola della pagina Formazione e di ovrEfficace() in
// engine/engine.js (penalitaRuolo, e il portiere fuori dalla porta o il giocatore di movimento in porta), senza la
// condizione. Serve a dire all'allenatore quanto vale ogni sostituto nel posto dell'infortunato (17/11).
export function ovrNelPosto(r, slot) {
  const repSlot = REPARTO[slot], repNat = REPARTO[r.posizioni?.[0]];
  if (!repSlot || !repNat) return r.ovr;
  if (repSlot === 'GK' && repNat !== 'GK') return Math.min(45, r.ovr * 0.45);
  if (repSlot !== 'GK' && repNat === 'GK') return Math.min(48, r.ovr * 0.50);
  if (repSlot === 'GK') return r.ovr;
  return r.ovr * penalitaRuolo(r.posizioni, slot);
}

// Chi puo' sostituire un infortunato, dal piu' adatto: chi avrebbe l'overall piu' alto nel suo posto (a pari
// overall nel posto, il piu' forte in assoluto). Il portiere si cambia solo con un portiere; se in panchina non ce
// n'e', va in porta un giocatore di movimento (il migliore). Un portiere non entra mai al posto di uno di movimento.
export function sostitutiPer(sq, g) {
  const lista = [];
  for (const r of sq.panchina) {
    if ((g.rep === 'GK') !== (r.repNaturale === 'GK')) continue;
    lista.push([ovrNelPosto(r, g.slot), r]);
  }
  if (!lista.length && g.rep === 'GK') for (const r of sq.panchina) lista.push([r.ovr, r]);
  return lista.sort((a, b) => b[0] - a[0] || b[1].ovr - a[1].ovr || a[1].id - b[1].id).map((x) => x[1]);
}

// Un giocatore si e' fatto male: gioco fermo. Il cambio NON si fa qui ma all'inizio dell'azione dopo
// (sostituzioniInfortunio): nel mezzo c'e' la sosta, e se la squadra la guida l'allenatore e' li' che sceglie chi
// entra (ordine «sostituto»). L'evento porta i consigliati (cons: tutta la panchina utile, dal piu' adatto, come la
// mostra la finestra dell'infortunio) e dice se c'e' una scelta da fare (scelta).
// Senza cambi o senza riserve la squadra resta con un uomo in meno. Non conta come finestra.
export function infortunio(p) {
  const { lato, id, contatto } = p.infAttesa; p.infAttesa = null;
  const sq = p.sq[lato], g = sq.inCampo.find((x) => x.id === id);
  if (!g) return null;
  g.infortunato = true;
  const cons = sq.cambi < MAX_CAMBI + (sq.cambiExtra ?? 0) ? sostitutiPer(sq, g).map((r) => r.id) : [];
  ev(p, 'infortunio', lato, g, { ...(contatto ? { contatto: 1 } : {}), ...(cons.length ? { cons, ...(sq.pilota ? {} : { scelta: 1 }) } : {}) });
  tempo(p, CFG.INF_SOSTA, true);
  sq.infSost = g.id;
  return g;
}

// All'inizio dell'azione dopo l'infortunio: entra chi ha scelto l'allenatore (se guida lui e la scelta e' valida),
// altrimenti il primo dei consigliati. Gli ordini «sostituto» valgono solo per l'infortunio in corso.
export function sostituzioniInfortunio(p) {
  for (let lato = 0; lato < 2; lato++) {
    const sq = p.sq[lato], scelta = sq.ordini.filter((o) => o.tipo === 'sostituto').pop();
    if (scelta) sq.ordini = sq.ordini.filter((o) => o.tipo !== 'sostituto');
    if (sq.infSost == null) continue;
    const g = sq.inCampo.find((x) => x.id === sq.infSost); sq.infSost = null;
    if (!g) continue;
    const lista = sostitutiPer(sq, g);
    const entra = (scelta && !sq.pilota ? lista.find((r) => r.id === scelta.entra) : null) ?? lista[0] ?? null;
    if (entra && cambio(p, lato, g.id, entra.id)) continue;
    const i = sq.inCampo.indexOf(g);
    g.uscito = p.t;
    sq.inCampo.splice(i, 1); sq.usciti.push(g);
    if (p.poss === lato && p.port >= i && p.port > 0) p.port--;
  }
}

// ------------------------------------------------------------
//  Pressione: chi sta addosso a un punto del campo
// ------------------------------------------------------------
export function pressione(D, pD, u, v, conCorsa) {
  let sw = 0, sv = 0, sc = 0, dMin = 99, vicino = -1;
  for (let i = 0; i < pD.length; i++) {
    const g = D.inCampo[i];
    if (g.rep === 'GK') continue;
    const d = Math.hypot(pD[i][0] - u, pD[i][1] - v);
    if (d < dMin) { dMin = d; vicino = i; }
    const w = Math.exp(-d / CFG.RAGGIO_PRESSIONE);
    sw += w; sv += w * voto(g, 'pressione');
    if (conCorsa) sc += w * voto(g, 'corsa');
  }
  return { voto: sw ? sv / sw : 45, corsa: sw ? sc / sw : 45, int: Math.min(2.2, sw), dMin, vicino };
}

// Quanto vale quella pressione in un duello
export function forzaPressione(p, D, pr, u, sulPortatore) {
  return pr.voto + (sulPortatore ? CFG.CORSA * (pr.corsa - pr.voto) : 0) + (pr.int - CFG.INT_RIF) * CFG.PESO_INT
    + (u < 55 ? D.tattica.pressing * CFG.BONUS_PRESSING : 0)
    - p.slancio * CFG.PESO_SLANCIO;
}

// ------------------------------------------------------------
//  Possesso
// ------------------------------------------------------------

// La palla passa all'altra squadra: la prende il giocatore idx (indice nell'undici di chi difendeva), nel punto
// [u, v] espresso nelle coordinate di chi la perde. Qui nasce la ripartenza: quanti avversari restano tagliati
// fuori (oltre la palla) e quanto campo c'e' alle spalle della loro difesa.
export function cambiaPossesso(p, idx, u, v) {
  const exL = p.poss, D = p.sq[exL];
  const campo = inCampo(exL, clamp(u, 0.5, 104.5), clamp(v, 0.5, 67.5));
  let tagliati = 0, sganciati = 0;
  for (const g of D.inCampo) {
    if (g.rep === 'GK') continue;
    if (posizione(g, D.tattica, true, u, v)[0] > u - 3) tagliati++;
    sganciati += g.su;
  }
  const dietro = forma(D.tattica, true, u)[0];
  p.poss = 1 - exL; p.port = idx; p.palla = campo; p.ultimo = null;
  p.slancio = clamp(CFG.SLANCIO_UOMINI * (tagliati - 3) / 5 + CFG.SLANCIO_SPAZIO * (dietro - 30) / 25
    + CFG.SLANCIO_MENTALITA * D.tattica.mentalita + CFG.SLANCIO_SGANCIATI * sganciati, 0, 1);
}

export const portiere = (sq) => sq.inCampo.findIndex((g) => g.rep === 'GK');

// Il compagno piu' vicino a un punto (coordinate di squadra), escluso eventualmente uno
export function piuVicino(sq, tattica, inPoss, u, v, escluso = -1, senzaPortiere = true) {
  let best = -1, dBest = 1e9;
  for (let i = 0; i < sq.inCampo.length; i++) {
    const g = sq.inCampo[i];
    if (i === escluso || (senzaPortiere && g.rep === 'GK')) continue;
    const q = posizione(g, tattica, inPoss, u, v);
    const d = Math.hypot(q[0] - u, q[1] - v);
    if (d < dBest) { dBest = d; best = i; }
  }
  return best < 0 ? 0 : best;
}

// ------------------------------------------------------------
//  Minuto di gioco, per la cronaca e per le regole a tempo
// ------------------------------------------------------------
// nei supplementari (tempi 3 e 4) si va da 91' a 120'
export const minutoDiTempo = (tm, s) => (tm <= 2 ? (tm - 1) * 45 + Math.min(45, Math.floor(s / 60) + 1) : tm <= 4 ? 90 + (tm - 3) * 15 + Math.min(15, Math.floor(s / 60) + 1) : 120);
export const minuto = (p) => minutoDiTempo(p.tm, p.s);

// ------------------------------------------------------------
//  Sostituzioni ed espulsioni
// ------------------------------------------------------------
export const MAX_CAMBI = 5, MAX_FINESTRE = 3;

// Chi entra prende il posto (slot) di chi esce, con il suo ruolo e il suo compito: sono della posizione, non della
// persona. Ritorna false se il cambio non si puo' fare.
export function cambio(p, lato, esceId, entraId) {
  const sq = p.sq[lato];
  const i = sq.inCampo.findIndex((g) => g.id === esceId);
  const j = sq.panchina.findIndex((g) => g.id === entraId);
  if (i < 0 || j < 0 || sq.cambi >= MAX_CAMBI + (sq.cambiExtra ?? 0)) return false;
  const esce = sq.inCampo[i], entra = sq.panchina[j];
  entra.slot = esce.slot; entra.rep = esce.rep; entra.base = esce.base;
  entra.ruolo = esce.ruolo; entra.compito = esce.compito; entra.su = esce.su;
  entra.bonus = bonusRuolo(entra, entra.ruolo); entra.rateFatica = entra.rateBase * energiaCompito(entra.slot, entra.compito);
  entra.entrato = p.t; esce.uscito = p.t;
  sq.inCampo[i] = entra;
  sq.panchina.splice(j, 1);
  sq.usciti.push(esce);
  sq.cambi++;
  ev(p, 'cambio', lato, entra, { g2: esce.id });
  return true;
}

// Due giocatori in campo si scambiano il posto (14/12/2026, richiesta degli allenatori: dopo un cambio senza un
// sostituto dello stesso ruolo, si adatta la squadra). Come nel cambio il ruolo e il compito sono della posizione: chi
// si sposta prende quelli del posto nuovo. Non consuma cambi. Il portiere non si scambia (si cambia e basta).
export function scambio(p, lato, aId, bId) {
  const sq = p.sq[lato];
  const a = sq.inCampo.find((g) => g.id === aId), b = sq.inCampo.find((g) => g.id === bId);
  if (!a || !b || a === b || a.rep === 'GK' || b.rep === 'GK') return false;
  for (const k of ['slot', 'rep', 'base', 'ruolo', 'compito', 'su']) { const t = a[k]; a[k] = b[k]; b[k] = t; }
  for (const g of [a, b]) { g.bonus = bonusRuolo(g, g.ruolo); g.rateFatica = g.rateBase * energiaCompito(g.slot, g.compito); }
  ev(p, 'scambio', lato, a, { g2: b.id });
  return true;
}

export function espelli(p, lato, g) {
  const sq = p.sq[lato];
  const i = sq.inCampo.indexOf(g);
  if (i < 0) return;
  g.uscito = p.t; g.espulso = true;
  sq.inCampo.splice(i, 1);
  sq.usciti.push(g);
  sq.stat.rossi++;
  if (p.poss === lato && p.port >= i && p.port > 0) p.port--;
}
