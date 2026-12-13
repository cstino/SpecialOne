// ============================================================
//  PROVA DEI COMANDI DEL MOTORE AZIONE PER AZIONE — solo test
//
//  Un comando tattico (o una combinazione) contro l'assetto neutro: squadre
//  pari, campo neutro, lati alternati. Stampa lo scarto in punti a partita con
//  il suo errore: nessun comando deve valere piu' di un decimo di punto.
//
//  La sezione 3 di prova-motore-live.mjs fa la stessa cosa con 3000 partite, e
//  li' il caso sposta ogni riga di 0,05-0,1: per decidere una taratura serve
//  questa, con piu' partite e l'errore scritto accanto.
//
//  node tools/validazione/prova-comandi-live.mjs
//    N=8000       partite per comando (errore sullo scarto: circa 0,03)
//    SEME=4       altre partite
//    PROVE='[["linea alta + difensiva",{"linea":1,"mentalita":-1}]]'   solo queste prove
//    CFG='{...}' GEO='{...}'   per provare tarature senza toccare i file
//
//  E' un processo solo ma lungo: sul Mac del server va lanciato in sottofondo
//  (taskpolicy -b node ...), mai insieme ad altre prove.
// ============================================================

import { creaPartita, unaAzione, CFG } from '../../motore-live/motore.js';
import { GEO } from '../../motore-live/campo.js';
import { squadra } from './prova-motore-live.mjs';
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
if (process.env.GEO) Object.assign(GEO, JSON.parse(process.env.GEO));
const N = Number(process.env.N || 8000), SEME = Number(process.env.SEME || 4);

const PROVE = process.env.PROVE ? JSON.parse(process.env.PROVE) : [
  ["mentalita' difensiva", { mentalita: -1 }],
  ["mentalita' offensiva", { mentalita: 1 }],
  ["tutti all'attacco", { mentalita: 2 }],
  ['pressing basso', { pressing: -1 }],
  ['pressing alto', { pressing: 1 }],
  ['linea bassa', { linea: -1 }],
  ['linea alta', { linea: 1 }],
  ['linea alta + difensiva', { linea: 1, mentalita: -1 }],
];

console.log(`\n  COMANDI CONTRO IL NEUTRO — 4-3-3 contro 4-3-3 a OVR 74, campo neutro, ${N} partite per comando (SEME=${SEME})\n`);
for (const [nome, tattica] of PROVE) {
  let pt = 0, pa = 0, gf = 0, gs = 0, d2 = 0;
  for (let i = 0; i < N; i++) {
    const a = squadra('A', '4-3-3', 74, tattica), b = squadra('B', '4-3-3', 74), inCasa = i % 2 === 0;
    const p = creaPartita(inCasa ? a : b, inCasa ? b : a, { seme: SEME * 1000003 + i * 7919, campoNeutro: true });
    while (!p.finita) unaAzione(p);
    const [f, s] = inCasa ? p.gol : [p.gol[1], p.gol[0]];
    gf += f; gs += s;
    const x = f > s ? 3 : f === s ? 0 : -3;
    pt += f > s ? 3 : f === s ? 1 : 0; pa += s > f ? 3 : f === s ? 1 : 0; d2 += x * x;
  }
  const m = (pt - pa) / N, err = Math.sqrt((d2 / N - m * m) / N);
  console.log(`  ${nome.padEnd(24)} punti ${(pt / N).toFixed(2)} contro ${(pa / N).toFixed(2)}   scarto ${m >= 0 ? '+' : ''}${m.toFixed(3)} ± ${err.toFixed(3)}   gol ${(gf / N).toFixed(2)}–${(gs / N).toFixed(2)}`);
}
console.log('');
