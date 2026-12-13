// ============================================================
//  PROVA DEI MODULI DEL MOTORE AZIONE PER AZIONE — solo test
//
//  Girone all'italiana fra tutti i moduli: squadre di pari forza, campo neutro,
//  lati alternati. A parita' di giocatori nessun modulo deve dominare: lo scarto
//  fra il primo e l'ultimo deve restare intorno a 0,2 punti a partita.
//
//  node tools/validazione/prova-moduli-live.mjs
//    N=200        partite per ogni coppia di moduli (300 di norma: sotto, il rumore copre le differenze)
//    OVR=84       forza delle squadre (76 di norma)
//    SEME=1       altre partite
//    CONTRO='4-3-3'   solo le partite contro un modulo
//    CFG='{...}' GEO='{...}'   per provare tarature senza toccare i file
//
//  SCHEMI=1 node tools/validazione/prova-moduli-live.mjs
//    al posto del girone: gli schemi personalizzati (quelli che l'app permette spostando i giocatori dentro la
//    linea, vedi private.spostamenti_slot) contro gli 11 moduli. Sono il banco piu' severo: chi cerca lo schema
//    che vince sempre lo cerca qui. N di norma 100 per avversario. Questi sono 24 scelti a mano, con un nome;
//    il censimento di tutti quelli possibili e' in prova-schemi-live.mjs.
// ============================================================

import { creaPartita, avanza, riepilogo, CFG } from '../../motore-live/motore.js';
import { squadra } from './prova-motore-live.mjs';
import { MODULI } from '../../engine/config.js';
import { GEO } from '../../motore-live/campo.js';
if (process.env.GEO) Object.assign(GEO, JSON.parse(process.env.GEO));
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
const N = Number(process.env.N || (process.env.SCHEMI ? 100 : 300)), OVR = Number(process.env.OVR || 76);
const nomi = Object.keys(MODULI);

// ------------------------------------------------------------
//  Schemi personalizzati contro gli 11 moduli
// ------------------------------------------------------------
const D4 = ['GK', 'LB', 'CB', 'CB', 'RB'], D5 = ['GK', 'LB', 'CB', 'CB', 'CB', 'RB'], D3 = ['GK', 'CB', 'CB', 'CB'];
const SCHEMI = {
  // quelli che in Serie F si usano davvero (letti dalle formazioni il 10/11/2026)
  'Serie F: 4-4-2 CAM e CDM': [...D4, 'LM', 'CAM', 'CDM', 'RM', 'ST', 'ST'],
  'Serie F: 4-4-2 CAM e CM': [...D4, 'LM', 'CAM', 'CM', 'RM', 'ST', 'ST'],
  'Serie F: 3-4-3 CDM e CAM': [...D3, 'LM', 'CDM', 'CAM', 'RM', 'LW', 'ST', 'RW'],
  'Serie F: 3-4-3 stretto col CAM': [...D3, 'CM', 'CAM', 'CDM', 'CM', 'LW', 'ST', 'RW'],
  'Serie F: 3-5-2 col CAM': [...D3, 'LM', 'CAM', 'CM', 'CM', 'RM', 'ST', 'ST'],
  'Serie F: 3-4-3 con i terzini': ['GK', 'LB', 'CB', 'RB', 'LM', 'CM', 'CAM', 'RM', 'LW', 'ST', 'RW'],
  // quelli che proverebbe chi cerca lo schema che vince sempre: tutto al centro, piu' punte, piu' trequartisti
  '4-4-2 rombo': [...D4, 'CM', 'CDM', 'CAM', 'CM', 'ST', 'ST'],
  '4-4-2 quattro CM': [...D4, 'CM', 'CM', 'CM', 'CM', 'ST', 'ST'],
  '4-4-2 stretto 2CM 2CAM': [...D4, 'CM', 'CAM', 'CAM', 'CM', 'ST', 'ST'],
  '4-4-2 due trequartisti': [...D4, 'LM', 'CAM', 'CAM', 'RM', 'ST', 'ST'],
  '4-3-3 tre punte': [...D4, 'CM', 'CM', 'CM', 'ST', 'ST', 'ST'],
  '4-2-3-1 tre punte': [...D4, 'CDM', 'CDM', 'CAM', 'ST', 'ST', 'ST'],
  '4-3-3 CDM 2CAM tre punte': [...D4, 'CDM', 'CAM', 'CAM', 'ST', 'ST', 'ST'],
  '4-3-3 CDM 2CAM ali': [...D4, 'CDM', 'CAM', 'CAM', 'LW', 'ST', 'RW'],
  '4-3-3 tre CAM': [...D4, 'CAM', 'CAM', 'CAM', 'LW', 'ST', 'RW'],
  '4-3-3 tre CDM': [...D4, 'CDM', 'CDM', 'CDM', 'LW', 'ST', 'RW'],
  '5-3-2 CDM 2CAM': [...D5, 'CDM', 'CAM', 'CAM', 'ST', 'ST'],
  '5-3-2 CDM CM CAM': [...D5, 'CDM', 'CM', 'CAM', 'ST', 'ST'],
  '5-3-2 tre CDM': [...D5, 'CDM', 'CDM', 'CDM', 'ST', 'ST'],
  '3-5-2 due trequartisti': [...D3, 'LM', 'CAM', 'CDM', 'CAM', 'RM', 'ST', 'ST'],
  '3-4-3 2CAM tre punte': [...D3, 'LM', 'CAM', 'CAM', 'RM', 'ST', 'ST', 'ST'],
  '4-5-1 col CAM': [...D4, 'LM', 'CM', 'CAM', 'CM', 'RM', 'ST'],
  '4-2-4 due CAM': [...D4, 'CAM', 'CAM', 'LW', 'ST', 'ST', 'RW'],
  '4-2-4 due CDM': [...D4, 'CDM', 'CDM', 'LW', 'ST', 'ST', 'RW'],
};
if (process.env.SCHEMI) {
  let seme = 800000 + 1000000 * Number(process.env.SEME || 0);
  const righe = [];
  for (const nome in SCHEMI) {
    let pt = 0, gf = 0, gs = 0, n = 0;
    for (const m of nomi) for (let i = 0; i < N; i++) {
      const a = squadra('S', SCHEMI[nome], OVR), b = squadra('M', m, OVR), inCasa = i % 2 === 0;
      const p = creaPartita(inCasa ? a : b, inCasa ? b : a, { seme: seme++, campoNeutro: true }); avanza(p);
      const x = p.gol[inCasa ? 0 : 1], y = p.gol[inCasa ? 1 : 0];
      pt += x > y ? 3 : x === y ? 1 : 0; gf += x; gs += y; n++;
    }
    righe.push([nome, pt / n, gf / n, gs / n]);
  }
  console.log(`schemi personalizzati contro gli 11 moduli: ${N} partite per avversario, OVR ${OVR}, campo neutro\n`);
  for (const [nome, pt, gf, gs] of righe.sort((a, b) => b[1] - a[1])) console.log(`  ${nome.padEnd(32)} punti ${pt.toFixed(2)}   gol ${gf.toFixed(2)}–${gs.toFixed(2)}`);
  process.exit(0);
}

// ------------------------------------------------------------
//  Girone fra gli 11 moduli
// ------------------------------------------------------------
const K = ['tiri', 'inPorta', 'passT', 'passR', 'cross', 'angoli', 'dribT', 'fuorigioco'];
const T = Object.fromEntries(nomi.map((m) => [m, { n: 0, pt: 0, gf: 0, gs: 0, poss: 0, murati: 0, ts: 0, ...Object.fromEntries(K.map((k) => [k, 0])) }]));
const M = Object.fromEntries(nomi.map((m) => [m, {}]));
let seme = 5000 + 1000000 * Number(process.env.SEME || 0);
for (let i = 0; i < nomi.length; i++) for (let j = i + 1; j < nomi.length; j++) {
  const a = nomi[i], b = nomi[j];
  if (process.env.CONTRO && a !== process.env.CONTRO && b !== process.env.CONTRO) continue;
  let pa = 0, pb = 0;
  for (let n = 0; n < N; n++) {
    const sa = squadra('A', a, OVR), sb = squadra('B', b, OVR), inCasa = n % 2 === 0;
    const p = creaPartita(inCasa ? sa : sb, inCasa ? sb : sa, { seme: seme++, campoNeutro: true }); avanza(p);
    const r = riepilogo(p), ia = inCasa ? 0 : 1, ib = 1 - ia;
    const ga = p.gol[ia], gb = p.gol[ib];
    for (const [m, k, gf, gs] of [[a, ia, ga, gb], [b, ib, gb, ga]]) {
      const t = T[m]; t.n++; t.gf += gf; t.gs += gs; t.pt += gf > gs ? 3 : gf === gs ? 1 : 0; t.poss += r.squadre[k].possesso;
      for (const q of K) t[q] += r.squadre[k][q];
      t.ts += r.squadre[1 - k].tiri;
    }
    for (const e of p.eventi) if (e.tipo === 'tiro' && e.esito === 'respinto') T[e.l === ia ? a : b].murati++;
    pa += ga > gb ? 3 : ga === gb ? 1 : 0; pb += gb > ga ? 3 : ga === gb ? 1 : 0;
  }
  M[a][b] = pa / N; M[b][a] = pb / N;
}
console.log(`girone: ${N} partite per coppia, OVR ${OVR}, campo neutro\n`);
console.log('modulo'.padEnd(18) + ' punti   GF    GS   tiri  subiti porta  poss  pass%  cross angoli drib  fg');
const f = (x, c = 2, w = 6) => x.toFixed(c).padStart(w);
const ord = nomi.filter((m) => T[m].n).sort((x, y) => T[y].pt / T[y].n - T[x].pt / T[x].n);
for (const m of ord) { const t = T[m], n = t.n;
  console.log(m.padEnd(18) + f(t.pt / n) + f(t.gf / n) + f(t.gs / n) + f(t.tiri / n, 1) + f(t.ts / n, 1, 7) + f(t.inPorta / n, 1) + f(100 * t.poss / n, 0) + f(100 * t.passR / t.passT, 1, 7) + f(t.cross / n, 1) + f(t.angoli / n, 1) + f(t.dribT / n, 1) + f(t.fuorigioco / n, 1, 5)); }
const pp = ord.map((m) => T[m].pt / T[m].n);
console.log(`\nscarto max-min ${(Math.max(...pp) - Math.min(...pp)).toFixed(3)} punti a partita;  gol totali da ${Math.min(...ord.map((m) => (T[m].gf + T[m].gs) / T[m].n)).toFixed(2)} a ${Math.max(...ord.map((m) => (T[m].gf + T[m].gs) / T[m].n)).toFixed(2)}`);
if (!process.env.CONTRO) { console.log('\npunti di riga contro colonna');
  console.log(''.padEnd(18) + ord.map((m) => m.slice(0, 7).padStart(8)).join(''));
  for (const a of ord) console.log(a.padEnd(18) + ord.map((b) => (a === b ? '   —' : M[a][b].toFixed(2)).padStart(8)).join('')); }
