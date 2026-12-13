// Quante volte interviene il VAR in una partita del motore live, e per cosa.
//   N=400 node tools/validazione/conta-var-live.mjs
import { creaPartita, avanza } from '../../motore-live/motore.js';
import { squadra } from './prova-motore-live.mjs';
const N = Number(process.env.N || 400);
const per = {}, distr = {}; let tot = 0, primo = 0;
for (let i = 0; i < N; i++) {
  const p = creaPartita(squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 78), { seme: 1000 + i });
  avanza(p, Infinity);
  const v = p.eventi.filter((e) => e.tipo === 'var');
  tot += v.length; primo += v.filter((e) => e.tm === 1).length; distr[v.length] = (distr[v.length] ?? 0) + 1;
  for (const e of v) per[e.cosa] = (per[e.cosa] ?? 0) + 1;
}
console.log('partite', N, '| interventi a partita', (tot / N).toFixed(2), '| nel primo tempo', (primo / N).toFixed(2));
console.log('per tipo, a partita:', Object.fromEntries(Object.entries(per).map(([k, n]) => [k, +(n / N).toFixed(3)])));
console.log('partite con 0,1,2,3+ interventi:', distr);
