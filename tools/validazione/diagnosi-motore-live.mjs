// Diagnosi di un assetto contro quello neutro: cosa cambia nel gioco di chi lo usa (A) e di chi lo subisce (B).
//   T='{"linea":1}' N=400 node tools/validazione/diagnosi-motore-live.mjs
import { creaPartita, avanza } from '../../motore-live/motore.js';
import { squadra } from './prova-motore-live.mjs';

const N = Number(process.env.N || 400);
const T = JSON.parse(process.env.T || '{}');
const z = () => ({ gol: 0, tiri: 0, inPorta: 0, dTiro: 0, passT: 0, passR: 0, filt: 0, filtOk: 0, fg: 0, lanci: 0, lanciOk: 0, cross: 0, drib: 0, cond: 0, recAlti: 0, uMedia: 0, nU: 0, tiriSlancio: 0, falli: 0 });
const S = [z(), z()];
for (let i = 0; i < N; i++) {
  const a = squadra('A', '4-3-3', 74, T), b = squadra('B', '4-3-3', 74);
  const inCasa = i % 2 === 0;
  const p = inCasa ? creaPartita(a, b, { seme: 5000 + i, campoNeutro: true }) : creaPartita(b, a, { seme: 5000 + i, campoNeutro: true });
  avanza(p);
  for (const e of p.eventi) {
    if (e.l == null) continue;
    const s = S[inCasa ? e.l : 1 - e.l];
    const u = (q) => (e.l === 0 ? q[0] : 105 - q[0]);
    if (e.tipo === 'gol') s.gol++;
    if (e.tipo === 'tiro') { s.tiri++; s.dTiro += e.d; if (e.esito === 'gol' || e.esito === 'parata') s.inPorta++; }
    if (e.tipo === 'passaggio' || e.tipo === 'lancio' || e.tipo === 'filtrante') { s.passT++; s.passR += e.ok; s.uMedia += u(e.da); s.nU++; }
    if (e.tipo === 'filtrante') { s.filt++; s.filtOk += e.ok; if (e.fg) s.fg++; }
    if (e.tipo === 'lancio') { s.lanci++; s.lanciOk += e.ok; }
    if (e.tipo === 'cross') s.cross++;
    if (e.tipo === 'dribbling') s.drib++;
    if (e.tipo === 'conduzione') s.cond++;
    if (e.tipo === 'fallo') s.falli++;
    if ((e.tipo === 'intercetto' || e.tipo === 'contrasto') && u(e.a) > 55) s.recAlti++;
  }
}
const f = (x, c = 2) => (x / N).toFixed(c).padStart(7);
console.log(`\n  assetto ${JSON.stringify(T)} (A) contro neutro (B), ${N} partite, a partita\n`);
console.log('                           A        B');
for (const [nome, k] of [['gol', 'gol'], ['tiri', 'tiri'], ['tiri in porta', 'inPorta'], ['passaggi', 'passT'], ['filtranti', 'filt'], ['filtranti riusciti', 'filtOk'], ['fuorigioco', 'fg'],
  ['lanci', 'lanci'], ['cross', 'cross'], ['dribbling', 'drib'], ['conduzioni', 'cond'], ['recuperi alti', 'recAlti'], ['falli fatti', 'falli']])
  console.log(`  ${nome.padEnd(20)} ${f(S[0][k])}  ${f(S[1][k])}`);
console.log(`  ${'% passaggi'.padEnd(20)} ${(100 * S[0].passR / S[0].passT).toFixed(1).padStart(7)}  ${(100 * S[1].passR / S[1].passT).toFixed(1).padStart(7)}`);
console.log(`  ${'distanza media tiro'.padEnd(20)} ${(S[0].dTiro / S[0].tiri).toFixed(1).padStart(7)}  ${(S[1].dTiro / S[1].tiri).toFixed(1).padStart(7)}`);
console.log(`  ${'altezza media palla'.padEnd(20)} ${(S[0].uMedia / S[0].nU).toFixed(1).padStart(7)}  ${(S[1].uMedia / S[1].nU).toFixed(1).padStart(7)}`);
