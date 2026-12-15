// ============================================================
//  FAMILIARITA' (INDICE FTSG) NEL MOTORE LIVE — solo test
//
//  Sulle partite vere di Serie F la squadra di casa gioca con un indice FTSG (media modulo + piano, 0..1), l'ospite
//  a indice pieno. Punti per stagione di 38 partite rispetto all'indice pieno: il malus deve pesare (0% chiaramente
//  peggio) senza schiacciare la partita (un cambio di piano non deve costare piu' di un giocatore forte in meno).
//    N=6 node tools/validazione/prova-familiarita-live.mjs      CFG='{"FAM_MALUS":3}'
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, CFG } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
const N = Number(process.env.N || 6);
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const LINEA = { bassa: -1, media: 0, alta: 1 };
const sq = (s, o = {}) => ({ nome: s.nome, sigla: 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo],
  titolari: s.titolari, panchina: s.panchina, tattica: { linea: LINEA[s.linea ?? 'media'] ?? 0 },
  ruoli: s.ruoli?.length === 11 ? s.ruoli : null, compiti: s.compiti?.length === 11 ? s.compiti : null, pilota: true, ...o });
function gira(o) {
  let pt = 0, n = 0, gf = 0, gs = 0;
  for (const x of d) for (let k = 1; k <= N; k++) {
    const p = creaPartita(sq(x.casa, o), sq(x.ospite), { seme: x.id * 41 + k }); avanza(p); n++;
    pt += p.gol[0] > p.gol[1] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0; gf += p.gol[0]; gs += p.gol[1];
  }
  return [pt / n, gf / n, gs / n];
}
console.log(`\n  ${d.length} partite vere x ${N}. Punti per stagione rispetto all'indice pieno (errore circa ${(1.3 * Math.sqrt(2 / (d.length * N)) * 38).toFixed(1)})`);
const b = gira({});
for (const f of [1, 0.8, 0.6, 0.5, 0.3, 0]) {
  const x = f === 1 ? gira({ familiarita: 1 }) : gira({ familiarita: f });
  console.log(`  indice ${String(Math.round(f * 100)).padStart(3)}%  ${((x[0] - b[0]) * 38 >= 0 ? '+' : '') + ((x[0] - b[0]) * 38).toFixed(1).padStart(5)} pt   gol ${x[1].toFixed(2)}-${x[2].toFixed(2)}`);
}
