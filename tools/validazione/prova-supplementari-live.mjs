// Supplementari e rigori del motore live: quante partite ci arrivano, come finiscono, e che ci sia sempre un vincitore.
//   N=600 node tools/validazione/prova-supplementari-live.mjs
import { creaPartita, avanza, riepilogo } from '../../motore-live/motore.js';
import { squadra } from './prova-motore-live.mjs';
const N = Number(process.env.N || 600);
let suppl = 0, rig = 0, senzaVincitore = 0, golSuppl = 0, tiri = 0, segnati = 0, oltranza = 0, maxTiri = 0, minutoMax = 0, cambi6 = 0;
const finali = {};
for (let i = 0; i < N; i++) {
  const p = creaPartita(squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 78), { seme: 5000 + i, supplementari: true });
  avanza(p, Infinity);
  const r = riepilogo(p);
  if (r.supplementari) { suppl++; golSuppl += r.gol[0] + r.gol[1] - r.gol90[0] - r.gol90[1]; }
  if (r.rigori) { rig++; tiri += r.serie.length; segnati += r.serie.filter((x) => x.esito === 'gol').length; if (r.serie.length > 10) oltranza++; maxTiri = Math.max(maxTiri, r.serie.length); const k = `${Math.max(...r.rigori)}-${Math.min(...r.rigori)}`; finali[k] = (finali[k] ?? 0) + 1; }
  if (r.gol[0] === r.gol[1] && !(r.rigori && r.rigori[0] !== r.rigori[1])) senzaVincitore++;
  minutoMax = Math.max(minutoMax, ...p.eventi.filter((e) => e.tm >= 3 && e.tipo !== 'rigori_tiro').map((e) => 90 + (e.tm - 3) * 15 + Math.floor(e.s / 60) + 1), 0);
  if (r.squadre.some((s) => s.cambi > 5)) cambi6++;
}
// la stessa partita senza l'opzione deve restare identica a prima: stessi gol ai 90'
let uguali = 0;
for (let i = 0; i < 100; i++) { const a = creaPartita(squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 78), { seme: 9000 + i }); avanza(a, Infinity); if (a.eventi.every((e) => e.tm <= 2) && !a.rigori) uguali++; }
console.log(`partite ${N} | ai supplementari ${(100 * suppl / N).toFixed(1)}% | ai rigori ${(100 * rig / N).toFixed(1)}% (${suppl ? (100 * rig / suppl).toFixed(0) : 0}% dei supplementari)`);
console.log(`gol nei supplementari: ${(golSuppl / Math.max(1, suppl)).toFixed(2)} a partita | minuto piu' alto visto ${minutoMax}' | partite con un sesto cambio ${cambi6}`);
console.log(`rigori: ${(tiri / Math.max(1, rig)).toFixed(1)} tiri a serie, ${(100 * segnati / Math.max(1, tiri)).toFixed(0)}% segnati, a oltranza ${rig ? (100 * oltranza / rig).toFixed(0) : 0}%, serie piu' lunga ${maxTiri} tiri`);
console.log('finali piu\' frequenti:', Object.entries(finali).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} (${n})`).join(', '));
console.log(`senza vincitore: ${senzaVincitore} | senza opzione nessun supplementare: ${uguali}/100`);
