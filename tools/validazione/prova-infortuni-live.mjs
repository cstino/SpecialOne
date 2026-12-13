// ============================================================
//  INFORTUNI NELLA LIVE — solo test
//  Quanti infortuni a squadra per partita sulle partite vere di Serie F, e quanto cambiano con il modo di giocare:
//  stile di difesa proprio e dell'avversario, pressing, condizione con cui si arriva, eta'.
//    N=20 node tools/validazione/prova-infortuni-live.mjs
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, CFG } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
const N = Number(process.env.N || 20);
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const sq = (s, o = {}) => ({ nome: s.nome, sigla: 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo],
  titolari: s.titolari.map((g) => ({ ...g, ...(o.gioc ?? {}) })), panchina: s.panchina.map((g) => ({ ...g, ...(o.gioc ?? {}) })),
  tattica: o.tattica ?? {}, pilota: true, piano: o.piano, difesa: o.difesa });
function gira(nome, casa, ospite = {}) { let a = 0, b = 0, cont = 0, n = 0, dieci = 0;
  for (const x of d) for (let k = 1; k <= N; k++) { const p = creaPartita(sq(x.casa, casa), sq(x.ospite, ospite), { seme: x.id * 41 + k }); avanza(p); n++;
    for (const e of p.eventi) if (e.tipo === 'infortunio') { if (e.l === 0) a++; else b++; if (e.contatto) cont++; }
    if (p.sq[0].inCampo.length + p.sq[0].stat.rossi < 11) dieci++; }
  console.log(`  ${nome.padEnd(46)} suoi ${(a / n).toFixed(3)}   dell'avversario ${(b / n).toFixed(3)}   da contatto ${Math.round(100 * cont / Math.max(1, a + b))}%   resta in dieci ${(100 * dieci / n).toFixed(1)}%`); }
console.log(`\n  ${d.length} partite vere x ${N}. Infortuni a squadra per partita (il motore di oggi ne fa circa 0,30)\n`);
gira('tutto equilibrato', {});
gira('difesa aggressiva', { difesa: 'aggressivo' });
gira('difesa attendista', { difesa: 'attendista' });
gira('pressing alto e tutti avanti', { tattica: { pressing: 1, mentalita: 2 } });
gira('arriva stanca (condizione 60)', { gioc: { condizione: 60 } });
gira('squadra vecchia (34 anni)', { gioc: { eta: 34 } });
gira('squadra giovane (20 anni)', { gioc: { eta: 20 } });
