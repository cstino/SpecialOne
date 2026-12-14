// ============================================================
//  INCROCI DEL PIANO PARTITA — solo test (14/12/2026)
//  Una scelta non deve essere la migliore in assoluto: deve dipendere dai giocatori e dall'avversario.
//    1. rosa adatta: le doti giuste +15 a tutti gli undici; quanto rende la scelta rispetto al neutro CON LA STESSA
//       rosa migliorata (positivo = la scelta premia chi ha i giocatori giusti)
//    2. contro chi: la stessa scelta contro avversari che giocano in modi diversi (punti per stagione)
//    N=4 node tools/validazione/prova-incroci-piano-live.mjs
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';
const N = Number(process.env.N || 4), SOLO = process.env.SOLO || '';
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const clamp = (v) => Math.max(1, Math.min(99, v));
const sq = (s, o = {}) => ({ nome: s.nome, sigla: 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo],
  titolari: s.titolari.map((g) => (o.doti ? { ...g, a: { ...g.a, ...Object.fromEntries(o.doti.map((k) => [k, clamp((g.a[k] ?? 40) + 15)])) } } : g)),
  panchina: s.panchina, ruoli: s.ruoli?.length === 11 ? s.ruoli : null, compiti: s.compiti?.length === 11 ? s.compiti : null, pilota: true,
  mentalita: o.mentalita, velocita: o.velocita, piano: o.piano, difesa: o.difesa });
function gira(casa, ospite = {}) { let pt = 0, n = 0;
  for (const x of d) for (let k = 1; k <= N; k++) { const p = creaPartita(sq(x.casa, casa), sq(x.ospite, ospite), { seme: x.id * 41 + k }); avanza(p); n++;
    pt += p.gol[0] > p.gol[1] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0; }
  return pt / n; }
const f = (x) => (x >= 0 ? '+' : '') + (x * 38).toFixed(1);
console.log(`\n  ${d.length} partite vere x ${N} (errore circa ${(1.3 * Math.sqrt(2 / (d.length * N)) * 38).toFixed(1)} punti)`);
if (SOLO !== 'avversario') {
  console.log('\n  1. Rosa adatta: punti in piu\' della scelta rispetto al neutro, con la rosa com\'e\' e con la rosa adatta');
  const DOTI = {
    'mentalita +5': [{ mentalita: 5 }, ['finishing', 'attacking_positioning', 'stamina']],
    'mentalita -5': [{ mentalita: -5 }, ['defending_marking_awareness', 'standing_tackle', 'mentality_interceptions']],
    'velocita 10': [{ velocita: 10 }, ['movement_sprint_speed', 'movement_acceleration', 'skill_long_passing', 'mentality_vision']],
    'velocita 0': [{ velocita: 0 }, ['short_passing', 'skill_ball_control', 'mentality_composure']],
  };
  for (const [nome, [o, doti]] of Object.entries(DOTI)) {
    const b = gira({}), x = gira(o), bd = gira({ doti }), xd = gira({ ...o, doti });
    console.log(`  ${nome.padEnd(14)} rosa com'e' ${f(x - b).padStart(6)}   rosa adatta ${f(xd - bd).padStart(6)}`);
  }
}
if (SOLO !== 'rosa') {
  console.log('\n  2. Contro chi: punti per stagione della scelta (righe) contro l\'avversario (colonne), rispetto al neutro contro lo stesso avversario');
  const AVV = { 'neutro': {}, 'ment. -5': { mentalita: -5 }, 'ment. +5': { mentalita: 5 }, 'vel. 0': { velocita: 0 }, 'vel. 10': { velocita: 10 }, 'aggressivo': { difesa: 'aggressivo' }, 'fuorigioco': { difesa: 'fuorigioco' } };
  const SCELTE = { 'mentalita -5': { mentalita: -5 }, 'mentalita +5': { mentalita: 5 }, 'velocita 0': { velocita: 0 }, 'velocita 10': { velocita: 10 } };
  console.log('  ' + ''.padEnd(14) + Object.keys(AVV).map((k) => k.padStart(11)).join(''));
  const base = Object.fromEntries(Object.entries(AVV).map(([k, a]) => [k, gira({}, a)]));
  for (const [nome, o] of Object.entries(SCELTE)) console.log('  ' + nome.padEnd(14) + Object.entries(AVV).map(([k, a]) => f(gira(o, a) - base[k]).padStart(11)).join(''));
}
