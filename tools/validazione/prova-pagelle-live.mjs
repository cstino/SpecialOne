// ============================================================
//  PAGELLE DELLA LIVE — solo test
//  Distribuzione dei voti sulle partite vere di Serie F giocate con la live, da confrontare coi voti veri di oggi:
//  media 6,17, deviazione 0,78, 40% sotto il 6, 15% da 7 in su, 2,5% da 8 in su.
//    N=6 node tools/validazione/prova-pagelle-live.mjs
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza } from '../../motore-live/motore.js';
import { pagelleLive, VOTO } from '../../motore-live/pagelle.js';
import { MODULI } from '../../engine/config.js';
if (process.env.VOTO) { const o = JSON.parse(process.env.VOTO); for (const k in o) if (typeof o[k] === 'object') Object.assign(VOTO[k], o[k]); else VOTO[k] = o[k]; }
const N = Number(process.env.N || 6);
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const sq = (s) => ({ nome: s.nome, slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo], titolari: s.titolari, panchina: s.panchina, pilota: true });
const REP = { GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF', CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID', LW: 'ATT', RW: 'ATT', ST: 'ATT', CF: 'ATT' };
const G = { tutti: [], GK: [], DEF: [], MID: [], ATT: [], vince: [], perde: [], pari: [] }; const mig = { GK: 0, DEF: 0, MID: 0, ATT: 0 }; let nm = 0;
for (const x of d) for (let k = 1; k <= N; k++) {
  const p = creaPartita(sq(x.casa), sq(x.ospite), { seme: x.id * 41 + k }); avanza(p);
  const { voti, migliore } = pagelleLive(p); const slot = new Map();
  for (const s of p.sq) for (const g of [...s.inCampo, ...s.usciti]) slot.set(g.id, REP[g.slot] ?? 'MID');
  for (const [id, v] of voti) { if (v.voto == null) continue; G.tutti.push(v.voto); G[slot.get(id)].push(v.voto);
    const sc = p.gol[v.lato] - p.gol[1 - v.lato]; G[sc > 0 ? 'vince' : sc < 0 ? 'perde' : 'pari'].push(v.voto); }
  if (migliore != null) { mig[slot.get(migliore)]++; nm++; }
}
const riga = (k, a) => { const m = a.reduce((s, v) => s + v, 0) / a.length, sd = Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length), q = (f) => (100 * a.filter(f).length / a.length).toFixed(1).padStart(5);
  console.log(`  ${k.padEnd(7)} ${String(a.length).padStart(6)} voti   media ${m.toFixed(2)}   deviazione ${sd.toFixed(2)}   sotto il 6 ${q((v) => v < 6)}%   da 7 ${q((v) => v >= 7)}%   da 8 ${q((v) => v >= 8)}%`); };
console.log(''); for (const k in G) riga(k, G[k]);
console.log(`\n  migliore in campo: portieri ${(100 * mig.GK / nm).toFixed(0)}%, difensori ${(100 * mig.DEF / nm).toFixed(0)}%, centrocampisti ${(100 * mig.MID / nm).toFixed(0)}%, attaccanti ${(100 * mig.ATT / nm).toFixed(0)}%`);
