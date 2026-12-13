// ============================================================
//  RUOLI E COMPITI DEI GIOCATORI
//
//  Le regole sono quelle del gioco (docs/decisioni-tattiche.md, punti 13, 15,
//  16, 22, 23, 28): «i ruoli dicono dove, i compiti dicono quanto». Nel motore
//  in uso sono punti spostati fra le linee; qui, dove ogni giocatore ha un
//  posto sul campo, sono METRI:
//
//    ruolo     dentro = quanto rientra verso il centro (o si allarga) quando la
//              squadra ha la palla; avanti = quanto gioca piu' su (o piu' giu')
//    compito   quanto si sbilancia, e vuol dire una cosa diversa per reparto:
//              un difensore si blocca o si sgancia, un centrocampista copre o
//              si inserisce, una punta pressa o resta sul filo del fuorigioco
//
//  Quello che compra e quello che costa lo decide poi il campo, non una tabella
//  di punti: chi sale e' un uomo in piu' vicino all'area e uno in meno dietro
//  la palla quando la si perde; chi rientra dalla fascia riempie il centro ma
//  toglie ampiezza, e il blocco avversario si stringe.
//
//  L'elenco dei ruoli, chi li sa fare e quanto vale saperli fare restano quelli
//  di engine/ruoli.js, e i consumi dei compiti quelli di engine/config.js: una
//  fonte sola, cosi' i segnalini ++/−− che il giocatore vede sulle magliette
//  dicono la stessa cosa nei due motori.
//
//  Ruolo base e compito «equilibrio» non toccano niente: la partita e' la
//  stessa, cifra per cifra (lo controlla tools/validazione/prova-ruoli-live.mjs).
// ============================================================

import { RUOLI, idoneitaRuolo, VALORE_IDONEITA } from '../engine/ruoli.js';
import { COMPITI_REPARTO } from '../engine/config.js';
import { REP, clamp } from './campo.js';

// Costanti da tarare.
//   AVANTI_PALLA, AVANTI_SENZA   metri di cui sale un ruolo che spinge del tutto (avanti = 1), con e senza palla.
//                                Senza palla vale solo per centrocampisti e punte: la linea dei difensori e' della squadra
//   DENTRO_FASCIA, DENTRO_CENTRO metri verso il centro di chi rientra del tutto (dentro = 1): un uomo di fascia, un centrale
//   COMPITI                      per reparto e compito: [metri con la palla, metri senza palla, quanto va addosso al portatore]
//   IDONEITA                     punti su ogni gesto per chi sa fare del tutto il suo ruolo: il valore e' quello del gioco
export const RC = {
  AVANTI_PALLA: 5, AVANTI_SENZA: 2, DENTRO_FASCIA: 8, DENTRO_CENTRO: 5, IDONEITA: VALORE_IDONEITA,
  ARRETRA_ATT: 0.2, // quanta parte del suo arretramento fa davvero una punta che viene incontro (punta di manovra). A 1 era una scelta morta: -4,6 punti su 38 (nessuno prende il suo posto in area)
  COMPITI: {
    DEF: { difesa: [-3, 0, 0], attacco: [6, 0, 0] },       // Bloccato, Si sgancia
    MID: { difesa: [-4, -2, 0], attacco: [6, 0, 0] },      // In copertura, Si inserisce
    ATT: { difesa: [-1.5, 0, 0.3], attacco: [3, 3, 0] },   // Pressing alto, Sul filo
  },
};

// Un ruolo vale solo nella posizione per cui esiste (un «regista» messo su un terzino non e' niente)
export const ruoloValido = (slot, ruolo) => (ruolo && RUOLI[ruolo]?.per.includes(slot) ? ruolo : null);
export const compitoValido = (slot, compito) => (RC.COMPITI[REP[slot]]?.[compito] ? compito : null);

// Il posto di un giocatore dopo ruolo e compito. "base" e' quello del modulo: [u, v, u con la palla, u senza palla]
// (basiDaSlot in campo.js). Ritorna il posto nuovo, con in coda il "v" con la palla e la quota di pressing sul
// portatore, e di quanti metri il giocatore gioca piu' su del normale ("su": serve alla ripartenza avversaria).
// Se non c'e' niente da spostare ritorna la base cosi' com'e'.
export function postoConRuolo(base, slot, ruolo, compito) {
  const rep = REP[slot];
  const r = RUOLI[ruoloValido(slot, ruolo)] ?? null;
  const c = RC.COMPITI[rep]?.[compito] ?? null;
  const grezzo = r?.avanti ?? 0, avanti = rep === 'ATT' && grezzo < 0 ? grezzo * RC.ARRETRA_ATT : grezzo, dentro = r?.dentro ?? 0;
  if (!avanti && !dentro && !c) return { base, su: 0 };
  const su = avanti * RC.AVANTI_PALLA + (c?.[0] ?? 0);
  const senza = (rep === 'DEF' ? 0 : avanti * RC.AVANTI_SENZA) + (c?.[1] ?? 0);
  // di lato: verso il centro senza attraversarlo, verso la fascia senza uscire dal campo. Chi sta in mezzo resta li'
  const lato = base[1] - 34;
  let vP = base[1];
  if (dentro && lato) {
    const metri = dentro * (Math.abs(lato) >= 20 ? RC.DENTRO_FASCIA : RC.DENTRO_CENTRO);
    vP = 34 + Math.sign(lato) * clamp(Math.abs(lato) - metri, 0, 31);
  }
  return { base: [base[0] + su, base[1], base[2] + su, base[3] + senza, vP, c?.[2] ?? 0], su };
}

// Quanto vale, in punti su ogni gesto, saper fare il ruolo assegnato (in meno per chi non lo sa fare).
// Il confronto e' col collega tipico dello stesso livello: vedi idoneitaRuolo in engine/ruoli.js.
export const bonusRuolo = (g, ruolo) => (ruolo ? RC.IDONEITA * idoneitaRuolo({ ovr: g.ovr, attributi: g.a }, ruolo) : 0);

// Quanto consuma in piu' (o in meno) chi ha quel compito: 1 = normale
export const energiaCompito = (slot, compito) => COMPITI_REPARTO[REP[slot]]?.[compito]?.energia ?? 1;

// Assegna ruolo e compito a un giocatore in campo. "base" e' il posto del modulo per il suo slot.
export function assegna(g, base, ruolo, compito) {
  g.ruolo = ruoloValido(g.slot, ruolo); g.compito = compitoValido(g.slot, compito);
  const posto = postoConRuolo(base, g.slot, g.ruolo, g.compito);
  g.base = posto.base; g.su = posto.su;
  g.bonus = bonusRuolo(g, g.ruolo);
  g.rateFatica = g.rateBase * energiaCompito(g.slot, g.compito);
}
