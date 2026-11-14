// ============================================================
//  LE CARATTERISTICHE DEI GIOCATORI CONTANO? — solo test
//
//  Sulle partite vere di Serie F si cambia UNA cosa alla squadra di casa (lo specialista delle punizioni, la velocita'
//  delle ali, la testa delle punte, il piede dei crossatori...) e si guarda che cosa si muove: le stesse partite, gli
//  stessi semi, una volta con la dote alta e una con la dote bassa. Tutto il resto resta com'e'.
//
//    node tools/validazione/prova-caratteristiche-live.mjs        N=8 ripetizioni per partita
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, CFG } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';

//    CFG='{"P_FUGA":0.08}' SOLO=1,3 node ...        con altre costanti del motore, e solo alcune prove (contate da 0)
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
const N = Number(process.env.N || 8);
const SOLO = process.env.SOLO ? new Set(process.env.SOLO.split(',').map(Number)) : null;
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const LINEA = { bassa: -1, media: 0, alta: 1 };
const sq = (s, cambia) => { const slots = s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo];
  return { nome: s.nome, sigla: 'XXX', slots, titolari: s.titolari.map((g, i) => (cambia ? cambia(g, slots[i], s.titolari, slots) : g)), panchina: s.panchina, tattica: { linea: LINEA[s.linea ?? 'media'] ?? 0 }, ruoli: s.ruoli?.length === 11 ? s.ruoli : null, compiti: s.compiti?.length === 11 ? s.compiti : null, pilota: true }; };
const con = (g, a) => ({ ...g, a: { ...g.a, ...a } });
const FASCIA = new Set(['LW', 'RW', 'LM', 'RM', 'LB', 'RB', 'LWB', 'RWB']), PUNTA = new Set(['ST', 'CF']);
const tutti = (v, chiavi) => Object.fromEntries(chiavi.map((k) => [k, v]));
// solo le doti proprie di ogni gesto: la potenza di tiro e la freddezza servono anche ad altro e falserebbero il confronto
const PZ = ['skill_fk_accuracy', 'skill_curve'], VEL = ['movement_sprint_speed', 'movement_acceleration'], TESTA = ['attacking_heading_accuracy', 'power_jumping', 'power_strength'], CROSS = ['attacking_crossing', 'skill_curve'], PASS = ['short_passing', 'mentality_vision', 'mentality_composure', 'skill_long_passing'], RIG = ['mentality_penalties'];
// chi batte le punizioni: il migliore di movimento per quel gesto (come fa il motore)
const battitore = (tit, slots) => { let best = null, v = -1; tit.forEach((g, i) => { if (slots[i] === 'GK') return; const x = 0.55 * g.a.skill_fk_accuracy + 0.25 * g.a.skill_curve + 0.2 * g.a.power_shot_power; if (x > v) { v = x; best = g.id; } }); return best; };

const PROVE = [
  ['Lo specialista delle punizioni', 'uno che le batte da 95', 'nessuno sopra 50',
    (g, s, T, S) => (g.id === battitore(T, S) ? con(g, tutti(95, PZ)) : g), (g, s) => (s === 'GK' ? g : con(g, Object.fromEntries(PZ.map((k) => [k, Math.min(50, g.a[k] ?? 50)]))))],
  ['La velocita\' degli uomini di fascia', 'ali e terzini a 95', 'ali e terzini a 55', (g, s) => (FASCIA.has(s) ? con(g, tutti(95, VEL)) : g), (g, s) => (FASCIA.has(s) ? con(g, tutti(55, VEL)) : g)],
  ['Il piede dei crossatori', 'cross a 95 sulle fasce', 'cross a 50 sulle fasce', (g, s) => (FASCIA.has(s) ? con(g, tutti(95, CROSS)) : g), (g, s) => (FASCIA.has(s) ? con(g, tutti(50, CROSS)) : g)],
  ['Le punte forti di testa', 'punte a 95 di testa', 'punte a 50 di testa', (g, s) => (PUNTA.has(s) ? con(g, tutti(95, TESTA)) : g), (g, s) => (PUNTA.has(s) ? con(g, tutti(50, TESTA)) : g)],
  ['Uno specialista medio delle punizioni', 'uno che le batte da 75', 'nessuno sopra 50',
    (g, s, T, S) => (g.id === battitore(T, S) ? con(g, tutti(75, PZ)) : g), (g, s) => (s === 'GK' ? g : con(g, Object.fromEntries(PZ.map((k) => [k, Math.min(50, g.a[k] ?? 50)]))))],
  ['Il rigorista', 'rigori a 95 per tutti', 'rigori a 50 per tutti', (g) => con(g, tutti(95, RIG)), (g) => con(g, tutti(50, RIG))],
  ['I piedi del centrocampo', 'passaggio a 92 in mezzo', 'passaggio a 58 in mezzo', (g, s) => (['CM', 'CDM', 'CAM'].includes(s) ? con(g, tutti(92, PASS)) : g), (g, s) => (['CM', 'CDM', 'CAM'].includes(s) ? con(g, tutti(58, PASS)) : g)],
];
function gira(cambia) {
  const r = { n: 0, gol: 0, sub: 0, punti: 0, cross: 0, crossOk: 0, golTesta: 0, tiriTesta: 0, pzTiri: 0, pzGol: 0, rig: 0, rigGol: 0, tiri: 0, passOk: 0, pass: 0, poss: 0 };
  for (const x of d) for (let k = 1; k <= N; k++) {
    const p = creaPartita(sq(x.casa, cambia), sq(x.ospite), { seme: x.id * 37 + k }); avanza(p);
    r.n++; r.gol += p.gol[0]; r.sub += p.gol[1]; r.punti += p.gol[0] > p.gol[1] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0;
    r.tiri += p.sq[0].stat.tiri; r.pass += p.sq[0].stat.passT; r.passOk += p.sq[0].stat.passR; r.poss += p.possSec[0] / (p.possSec[0] + p.possSec[1]);
    for (const e of p.eventi) { if (e.l !== 0) continue;
      if (e.tipo === 'cross' || e.tipo === 'angolo' || e.tipo === 'punizione_cross') { r.cross++; if (e.ok) r.crossOk++; }
      else if (e.tipo === 'tiro') { if (e.testa) { r.tiriTesta++; if (e.esito === 'gol') r.golTesta++; } if (e.pz) { r.pzTiri++; if (e.esito === 'gol') r.pzGol++; } }
      else if (e.tipo === 'rigore') { r.rig++; if (e.esito === 'gol') r.rigGol++; } }
  }
  return r;
}
const m = (r, k) => r[k] / r.n, f = (x, c = 2) => x.toFixed(c);
console.log(`\n  ${d.length} partite vere di Serie F, ${N} ripetizioni: si cambia solo la squadra di casa\n`);
for (const [n, [titolo, su, giu, A, B]] of PROVE.entries()) {
  if (SOLO && !SOLO.has(n)) continue;
  const a = gira(A), b = gira(B);
  console.log(`  ${titolo}  (${su}  contro  ${giu})`);
  console.log(`    gol fatti ${f(m(a, 'gol'))} contro ${f(m(b, 'gol'))}   punti a partita ${f(m(a, 'punti'))} contro ${f(m(b, 'punti'))}  (su 38 partite: ${f((m(a, 'punti') - m(b, 'punti')) * 38, 1)} punti)`);
  console.log(`    cross e piazzati messi in mezzo ${f(m(a, 'cross'), 1)} contro ${f(m(b, 'cross'), 1)} a partita, riusciti ${f(100 * a.crossOk / a.cross, 0)}% contro ${f(100 * b.crossOk / b.cross, 0)}%   gol di testa ${f(m(a, 'golTesta'), 3)} contro ${f(m(b, 'golTesta'), 3)} (${f(100 * a.golTesta / Math.max(1, a.tiriTesta), 0)}% contro ${f(100 * b.golTesta / Math.max(1, b.tiriTesta), 0)}% dei colpi di testa)`);
  console.log(`    punizioni tirate ${f(m(a, 'pzTiri'), 2)} a partita: gol ${f(100 * a.pzGol / Math.max(1, a.pzTiri), 1)}% contro ${f(100 * b.pzGol / Math.max(1, b.pzTiri), 1)}%   rigori segnati ${f(100 * a.rigGol / Math.max(1, a.rig), 0)}% contro ${f(100 * b.rigGol / Math.max(1, b.rig), 0)}% (${a.rig} e ${b.rig} rigori)   passaggi riusciti ${f(100 * a.passOk / a.pass, 1)}% contro ${f(100 * b.passOk / b.pass, 1)}%   possesso ${f(100 * m(a, 'poss'), 1)}% contro ${f(100 * m(b, 'poss'), 1)}%\n`);
}
