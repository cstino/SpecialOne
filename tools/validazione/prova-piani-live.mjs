// ============================================================
//  PIANI D'ATTACCO E STILI DI DIFESA — solo test
//
//  Sulle partite vere di Serie F la squadra di casa usa un piano (o uno stile), l'ospite resta equilibrata.
//  Due misure per ognuno, in punti per stagione di 38 partite rispetto a «equilibrato»:
//    rosa com'e'      deve stare vicino a zero: nessun piano dev'essere il migliore in assoluto
//    rosa adatta      con le doti giuste +15 a tutti gli undici: quanto rende in piu' il piano rispetto a
//                     tenere «equilibrato» con la stessa rosa migliorata. Deve essere positivo.
//    N=10 node tools/validazione/prova-piani-live.mjs
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, CFG } from '../../motore-live/motore.js';
import { PIANI, DIFESE } from '../../motore-live/base.js';
for (const [T, v] of [[PIANI, process.env.PIANI], [DIFESE, process.env.DIFESE]]) if (v) for (const [k, o] of Object.entries(JSON.parse(v))) Object.assign(T[k], o);
const SOLO = process.env.SOLO ? process.env.SOLO.split(',') : null;
import { MODULI } from '../../engine/config.js';
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
const N = Number(process.env.N || 10);
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const LINEA = { bassa: -1, media: 0, alta: 1 };
const clamp = (v) => Math.max(1, Math.min(99, v));
const sq = (s, o = {}) => ({ nome: s.nome, sigla: 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo],
  titolari: s.titolari.map((g) => (o.doti ? { ...g, a: { ...g.a, ...Object.fromEntries(o.doti.map((k) => [k, clamp((g.a[k] ?? 40) + 15)])) } } : g)),
  panchina: s.panchina, tattica: o.difesa ? {} : { linea: LINEA[s.linea ?? 'media'] ?? 0 }, ruoli: s.ruoli?.length === 11 ? s.ruoli : null, compiti: s.compiti?.length === 11 ? s.compiti : null,
  pilota: true, piano: o.piano, difesa: o.difesa });
function gira(o) { let pt = 0, n = 0; const st = { gf: 0, gs: 0, cross: 0, tiri: 0, drib: 0, falli: 0, fg: 0 };
  for (const x of d) for (let k = 1; k <= N; k++) { const p = creaPartita(sq(x.casa, o), sq(x.ospite, o.difesa ? { difesa: 'equilibrato' } : {}), { seme: x.id * 41 + k }); avanza(p); n++;
    pt += p.gol[0] > p.gol[1] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0; const a = p.sq[0].stat, b = p.sq[1].stat;
    st.gf += p.gol[0]; st.gs += p.gol[1]; st.cross += a.cross; st.tiri += a.tiri ?? 0; st.drib += a.dribT; st.falli += a.falli ?? 0; st.fg += b.fuorigioco; }
  for (const k in st) st[k] /= n; return [pt / n, st]; }
const riga = (nome, base, x, baseD, xD) => console.log(`  ${nome.padEnd(13)} rosa com'e' ${((x[0] - base[0]) * 38 >= 0 ? '+' : '') + ((x[0] - base[0]) * 38).toFixed(1).padStart(5)}   rosa adatta ${xD ? ((xD[0] - baseD[0]) * 38 >= 0 ? '+' : '') + ((xD[0] - baseD[0]) * 38).toFixed(1).padStart(5) : '    -'}   gol ${x[1].gf.toFixed(2)}-${x[1].gs.toFixed(2)}  cross ${x[1].cross.toFixed(1)}  tiri ${x[1].tiri.toFixed(1)}  dribbling ${x[1].drib.toFixed(1)}  falli ${x[1].falli.toFixed(1)}  fuorigioco avv. ${x[1].fg.toFixed(1)}`);
const DOTI = { cross: ['attacking_crossing', 'attacking_heading_accuracy', 'power_jumping'], tiri: ['power_long_shots', 'power_shot_power'], area: ['short_passing', 'mentality_vision', 'finishing'],
  uno: ['dribbling', 'movement_agility', 'skill_ball_control'], lanci: ['skill_long_passing', 'power_strength', 'movement_sprint_speed'],
  attendista: ['defending_marking_awareness', 'mentality_positioning'], aggressivo: ['stamina', 'standing_tackle', 'mentality_aggression'], fuorigioco: ['movement_sprint_speed', 'movement_acceleration', 'mentality_interceptions'] };
console.log(`\n  ${d.length} partite vere x ${N}. Punti per stagione rispetto a «equilibrato» (errore circa ${(1.3 * Math.sqrt(2 / (d.length * N)) * 38).toFixed(1)})\n\n  Piani d'attacco`);
const b0 = gira({}); riga('equilibrato', b0, b0);
for (const pn of ['cross', 'tiri', 'area', 'uno', 'lanci']) if (!SOLO || SOLO.includes(pn)) riga(pn, b0, gira({ piano: pn }), gira({ doti: DOTI[pn] }), gira({ piano: pn, doti: DOTI[pn] }));
console.log('\n  Stili di difesa');
const d0 = gira({ difesa: 'equilibrato' }); riga('equilibrato', d0, d0);
for (const df of ['attendista', 'aggressivo', 'fuorigioco']) if (!SOLO || SOLO.includes(df)) riga(df, d0, gira({ difesa: df }), gira({ difesa: 'equilibrato', doti: DOTI[df] }), gira({ difesa: df, doti: DOTI[df] }));
