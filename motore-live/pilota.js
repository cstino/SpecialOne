// ============================================================
//  IL PILOTA AUTOMATICO E LA PALLA FERMA
//
//  Il pilota guida ogni squadra il cui allenatore non e' collegato (e in
//  questa prima versione tutte). Regola del progetto: deve essere bravo
//  quanto un allenatore attento, perche' assistere alla partita non deve
//  dare vantaggi. Per ora fa i cambi; la mentalita' in base al risultato
//  si accende solo dopo che la validazione ne ha misurato l'effetto.
// ============================================================

import { cambio, scambio, minuto, ev, MAX_CAMBI, MAX_FINESTRE } from './base.js';

export const PILOTA = {
  MINUTI_FINESTRE: [58, 68, 78],   // da che minuto si apre ciascuna finestra (piu' lo scarto della squadra)
  SCARTO_OVR: 7,                   // chi entra puo' valere al massimo tanti punti in meno di chi esce
  FATICA_MINIMA: 0.30,             // sotto questa stanchezza non si cambia nessuno
  MENTALITA: true,                 // si sbilancia se perde nel finale, si copre se vince (acceso il 14/11/2026, dopo la ritaratura)
};

// Chi ha piu' bisogno di uscire: i piu' stanchi, e fra pari chi e' ammonito
function bisogno(g) { return g.fatica + (g.gialli ? 0.12 : 0); }

function cambiDelPilota(p, lato, intervallo) {
  const sq = p.sq[lato];
  const tetto = MAX_CAMBI + (sq.cambiExtra ?? 0);
  if (sq.cambi >= tetto || (!intervallo && sq.finestre >= MAX_FINESTRE)) return 0;
  const m = minuto(p);
  const soglia = PILOTA.MINUTI_FINESTRE[Math.min(sq.finestre, 2)] + sq.scartoPilota;
  if (p.tm < 2 || m < soglia) return 0;
  const quanti = Math.min(sq.finestre >= 2 ? 2 : 2, tetto - sq.cambi);
  const candidati = sq.inCampo.filter((g) => g.rep !== 'GK' && g.fatica >= PILOTA.FATICA_MINIMA)
    .sort((a, b) => bisogno(b) - bisogno(a));
  let fatti = 0;
  for (const esce of candidati) {
    if (fatti >= quanti) break;
    // il migliore in panchina dello stesso reparto; chi ha proprio quel ruolo passa davanti
    let entra = null, vBest = -1;
    for (const r of sq.panchina) {
      if (r.repNaturale !== esce.rep) continue;
      const v = r.ovr + (r.posizioni?.includes(esce.slot) ? 3 : 0);
      if (v > vBest) { vBest = v; entra = r; }
    }
    if (!entra || entra.ovr < esce.ovr - PILOTA.SCARTO_OVR) continue;
    if (cambio(p, lato, esce.id, entra.id)) fatti++;
  }
  return fatti;
}

function mentalitaDelPilota(p, lato) {
  if (!PILOTA.MENTALITA) return;
  const sq = p.sq[lato], m = minuto(p), diff = p.gol[lato] - p.gol[1 - lato];
  // parte dalla mentalita' scelta dall'allenatore e la ritocca di poco (14/12/2026): al massimo 2 punti della scala
  // da -5 a +5 (0,8 nel motore). Sotto nel finale si spinge, avanti si copre.
  const base = sq.tatticaBase.mentalita;
  let voluta = base;
  if (diff < 0 && m >= 82) voluta = base + 0.8;
  else if (diff < 0 && m >= 70) voluta = base + 0.4;
  else if (diff > 0 && m >= 80) voluta = base - 0.8;
  voluta = Math.max(-2, Math.min(2, Math.round(voluta * 10) / 10));
  if (voluta !== sq.tattica.mentalita) {
    sq.tattica.mentalita = voluta;
    ev(p, 'tattica', lato, null, { tattica: { ...sq.tattica } });
  }
}

// Palla ferma: e' il momento in cui entrano i cambi (ordinati o decisi dal pilota).
// Per l'allenatore non ci sono piu' finestre (deciso il 14/11): fino a cinque cambi, quando vuole. Le finestre restano
// solo come passo del secondo, che i suoi cambi li fa a gruppi ("intervallo" = quelli fatti qui non contano come gruppo).
export function giocoFermo(p, intervallo) {
  p.slancio = 0;
  for (let lato = 0; lato < 2; lato++) {
    const sq = p.sq[lato];
    let fatti = 0;
    const attesa = sq.ordini.filter((o) => o.tipo === 'cambio');
    sq.ordini = sq.ordini.filter((o) => o.tipo !== 'cambio');
    for (const o of attesa) {
      if (cambio(p, lato, o.esce, o.entra)) fatti++;
    }
    // gli scambi di posto dopo i cambi: cosi' chi e' appena entrato si puo' gia' spostare
    const scambi = sq.ordini.filter((o) => o.tipo === 'scambio');
    sq.ordini = sq.ordini.filter((o) => o.tipo !== 'scambio');
    for (const o of scambi) scambio(p, lato, o.a, o.b);
    if (sq.pilota) { fatti += cambiDelPilota(p, lato, intervallo); mentalitaDelPilota(p, lato); }
    if (fatti && !intervallo) sq.finestre++;
  }
}
