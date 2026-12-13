// ============================================================
//  OGNI CARATTERISTICA, UNA ALLA VOLTA — solo test
//
//  Per ciascuna delle caratteristiche dei giocatori: la squadra di casa la ha 20 punti piu' alta in tutti gli undici,
//  poi 20 punti piu' bassa, sulle stesse partite vere. Se la differenza reti e i punti non si muovono, quella
//  caratteristica nel motore della live non conta niente. Serve a rispondere a «conta tutto o solo qualcosa?».
//
//    node tools/validazione/prova-ogni-caratteristica-live.mjs      N=10 ripetizioni per partita (lunga: 25 minuti)
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, CFG } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';

if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
const N = Number(process.env.N || 10), DELTA = Number(process.env.DELTA || 20);
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const LINEA = { bassa: -1, media: 0, alta: 1 };
const clamp = (v) => Math.max(1, Math.min(99, v));
const sq = (s, chiave, delta) => { const slots = s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo];
  return { nome: s.nome, sigla: 'XXX', slots, titolari: s.titolari.map((g) => (chiave ? { ...g, a: { ...g.a, [chiave]: clamp((g.a[chiave] ?? 40) + delta) } } : g)), panchina: s.panchina, tattica: { linea: LINEA[s.linea ?? 'media'] ?? 0 }, ruoli: s.ruoli?.length === 11 ? s.ruoli : null, compiti: s.compiti?.length === 11 ? s.compiti : null, pilota: true }; };
// i riassunti (ritmo, fisico, tiro...) non sono caratteristiche a se': si saltano
const SALTA = new Set(['gk', 'pace', 'physic', 'passing', 'shooting', 'defending', 'dribbling_generale']);
const chiavi = Object.keys(d[0].casa.titolari[5].a).filter((k) => !SALTA.has(k)).sort();
function gira(chiave, delta) { let pt = 0, dr = 0, n = 0;
  for (const x of d) for (let k = 1; k <= N; k++) { const p = creaPartita(sq(x.casa, chiave, delta), sq(x.ospite), { seme: x.id * 41 + k }); avanza(p); n++; dr += p.gol[0] - p.gol[1]; pt += p.gol[0] > p.gol[1] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0; }
  return [pt / n, dr / n]; }
const righe = [];
for (const k of chiavi) { const [pa, da] = gira(k, DELTA), [pb, db] = gira(k, -DELTA); righe.push([k, (da - db) * 38, (pa - pb) * 38]); console.error(k, ((da - db) * 38).toFixed(1)); }
righe.sort((a, b) => b[1] - a[1]);
console.log(`\n  ${d.length} partite vere x ${N}: +${DELTA} contro -${DELTA} su tutti gli undici di casa. Per stagione di 38 partite:\n`);
for (const [k, dr, pt] of righe) console.log(`  ${k.padEnd(30)} differenza reti ${dr >= 0 ? '+' : ''}${dr.toFixed(1).padStart(5)}   punti ${pt >= 0 ? '+' : ''}${pt.toFixed(1).padStart(5)}`);
console.log(`\n  (l'errore di misura e' circa ${(1.9 * Math.sqrt(2 / (d.length * N)) * 38).toFixed(1)} sulla differenza reti e ${(1.3 * Math.sqrt(2 / (d.length * N)) * 38).toFixed(1)} sui punti: sotto quei valori e' rumore)`);
