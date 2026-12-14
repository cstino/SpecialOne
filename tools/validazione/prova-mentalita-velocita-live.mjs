// ============================================================
//  MENTALITA' E VELOCITA' DI MANOVRA DEL PIANO PARTITA — solo test
//
//  Sulle partite vere di Serie F la squadra di casa sceglie una mentalita' (-5..+5) o una velocita' di manovra
//  (0..10), l'ospite resta neutra (0 e 5). Punti per stagione di 38 partite rispetto al valore neutro: nessun valore
//  deve essere il migliore in assoluto (vicino a zero), ma i numeri della partita devono cambiare davvero.
//    N=6 node tools/validazione/prova-mentalita-velocita-live.mjs
//    SOLO=mentalita|velocita   CFG='{"VEL_PRECISIONE":2}'   GEO='{"MENT_BLOCCO":4}'
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, CFG } from '../../motore-live/motore.js';
import { GEO } from '../../motore-live/campo.js';
import { MODULI } from '../../engine/config.js';
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
if (process.env.GEO) Object.assign(GEO, JSON.parse(process.env.GEO));
const N = Number(process.env.N || 6), SOLO = process.env.SOLO || '';
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const LINEA = { bassa: -1, media: 0, alta: 1 };
const sq = (s, o = {}) => ({ nome: s.nome, sigla: 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo],
  titolari: s.titolari, panchina: s.panchina, tattica: { linea: LINEA[s.linea ?? 'media'] ?? 0 },
  ruoli: s.ruoli?.length === 11 ? s.ruoli : null, compiti: s.compiti?.length === 11 ? s.compiti : null, pilota: true, ...o });
function gira(o) {
  let pt = 0, n = 0; const st = { gf: 0, gs: 0, tiri: 0, tiriS: 0, pass: 0, passR: 0, poss: 0, fatica: 0 };
  for (const x of d) for (let k = 1; k <= N; k++) {
    const p = creaPartita(sq(x.casa, o), sq(x.ospite), { seme: x.id * 41 + k }); avanza(p); n++;
    pt += p.gol[0] > p.gol[1] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0; const a = p.sq[0].stat, b = p.sq[1].stat;
    st.gf += p.gol[0]; st.gs += p.gol[1]; st.tiri += a.tiri ?? 0; st.tiriS += b.tiri ?? 0; st.pass += a.passT; st.passR += a.passR;
    st.poss += p.possSec[0] / (p.possSec[0] + p.possSec[1]);
    const tutti = [...p.sq[0].inCampo, ...p.sq[0].usciti].filter((g) => g.rep !== 'GK'); st.fatica += tutti.reduce((m, g) => m + g.sforzo, 0) / tutti.length;
  }
  for (const k in st) st[k] /= n; return [pt / n, st];
}
const riga = (nome, base, x) => console.log(`  ${nome.padEnd(6)} ${((x[0] - base[0]) * 38 >= 0 ? '+' : '') + ((x[0] - base[0]) * 38).toFixed(1).padStart(5)} pt   gol ${x[1].gf.toFixed(2)}-${x[1].gs.toFixed(2)}  tiri ${x[1].tiri.toFixed(1)}-${x[1].tiriS.toFixed(1)}  passaggi ${x[1].pass.toFixed(0)} (${(100 * x[1].passR / x[1].pass).toFixed(0)}%)  possesso ${(100 * x[1].poss).toFixed(0)}%  sforzo ${(x[1].fatica / (base[1].fatica || 1)).toFixed(2)}`);
console.log(`\n  ${d.length} partite vere x ${N}. Punti per stagione rispetto al neutro (errore circa ${(1.3 * Math.sqrt(2 / (d.length * N)) * 38).toFixed(1)})`);
const b0 = gira({});
if (SOLO !== 'velocita') { console.log('\n  Mentalita\''); for (const m of [-5, -3, -1, 0, 1, 3, 5]) riga((m > 0 ? '+' : '') + m, b0, m === 0 ? b0 : gira({ mentalita: m })); }
if (SOLO !== 'mentalita') { console.log('\n  Velocita\' di manovra'); for (const v of [0, 2, 5, 8, 10]) riga(String(v), b0, v === 5 ? b0 : gira({ velocita: v })); }
