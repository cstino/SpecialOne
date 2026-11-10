// ============================================================
//  CENSIMENTO DEGLI SCHEMI PERSONALIZZATI — solo test
//
//  L'app lascia spostare ogni giocatore dentro la sua linea (private.spostamenti_slot): partendo dagli 11 moduli
//  escono 1230 schemi diversi. Chi cerca lo schema che vince sempre lo cerca li' dentro, quindi vanno misurati
//  tutti, non solo quelli che vengono in mente. Qui se ne pesca un campione, ogni schema gioca contro gli 11 moduli
//  a parita' di giocatori e in campo neutro, e si guarda quanto sono larghi i risultati.
//
//  node tools/validazione/prova-schemi-live.mjs
//    K=240        schemi del campione (240 di norma; K=1230 = tutti)
//    N=20         partite per avversario (20 di norma = 220 partite a schema)
//    CAMPIONE=777 un altro campione di schemi;  SEME=1 altre partite;  OVR=84 forza delle squadre
//    CFG='{...}' GEO='{...}'   per provare tarature senza toccare i file
//    VECCHIO=1    lo stesso campione col motore attuale (engine/): e' il termine di paragone
//    conta        (argomento) solo il numero degli schemi
//
//  Come si legge. Con 220 partite il caso da solo sposta ogni schema di circa 0,09 punti a partita: il primo e
//  l'ultimo della lista sono gonfiati dalla fortuna, e la larghezza vera e' la "dev. std senza il caso". Il motore
//  attuale, sullo stesso banco, ha larghezza vera 0,09 e il 18% degli schemi fuori da 1,15–1,55.
// ============================================================

import { fork } from 'child_process';
import { cpus } from 'os';
import { fileURLToPath } from 'url';
import { creaPartita, avanza, riepilogo, CFG } from '../../motore-live/motore.js';
import { GEO } from '../../motore-live/campo.js';
import { simulaPartita } from '../../engine/engine.js';
import { setSeed } from '../../engine/random.js';
import { MODULI, STILI } from '../../engine/config.js';
import { squadra } from './prova-motore-live.mjs';
if (process.env.GEO) Object.assign(GEO, JSON.parse(process.env.GEO));
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));

// gli spostamenti permessi, copiati da private.spostamenti_slot (la regola in uso nel database)
const SPOSTA = { GK: ['GK'], CB: ['CB', 'LB', 'RB'], LB: ['LB', 'LWB', 'CB'], RB: ['RB', 'RWB', 'CB'], LWB: ['LWB', 'LB'], RWB: ['RWB', 'RB'],
  CDM: ['CDM', 'CM'], CM: ['CM', 'CDM', 'CAM', 'LM', 'RM'], CAM: ['CAM', 'CM'], LM: ['LM', 'CM'], RM: ['RM', 'CM'],
  LW: ['LW', 'ST'], RW: ['RW', 'ST'], ST: ['ST', 'LW', 'RW'] };
const ORDINE = ['GK', 'LB', 'LWB', 'CB', 'RB', 'RWB', 'CDM', 'LM', 'CM', 'CAM', 'RM', 'LW', 'ST', 'RW'];
const conta = (a, ...s) => a.filter((x) => s.includes(x)).length;
// due schemi a specchio sono lo stesso schema: si tengono solo quelli simmetrici
const simmetrico = (a) => conta(a, 'LB', 'LWB') === conta(a, 'RB', 'RWB') && conta(a, 'LM') === conta(a, 'RM') && conta(a, 'LW') === conta(a, 'RW');
const chiave = (a) => [...a].sort((x, y) => ORDINE.indexOf(x) - ORDINE.indexOf(y)).join(' ');
const TUTTI = new Set();
for (const m in MODULI) {
  let combinazioni = [[]];
  for (const s of MODULI[m]) combinazioni = combinazioni.flatMap((c) => SPOSTA[s].map((x) => [...c, x]));
  for (const c of combinazioni) if (simmetrico(c)) TUTTI.add(chiave(c));
}
const STANDARD = new Set(Object.values(MODULI).map(chiave));
if (process.argv[2] === 'conta') { console.log(`schemi distinti ${TUTTI.size}, di cui moduli standard ${[...TUTTI].filter((k) => STANDARD.has(k)).length}`); process.exit(0); }

const K = Number(process.env.K || 240), N = Number(process.env.N || 20), OVR = Number(process.env.OVR || 76);
const VECCHIO = !!process.env.VECCHIO, nomi = Object.keys(MODULI);
// il campione non dipende dal seme delle partite: lo mescola un generatore tutto suo
let z = Number(process.env.CAMPIONE || 12345);
const caso = () => ((z = (z * 1664525 + 1013904223) >>> 0) / 4294967296);
const scelti = [...TUTTI].filter((k) => !STANDARD.has(k));
for (let i = scelti.length - 1; i > 0; i--) { const j = Math.floor(caso() * (i + 1)); [scelti[i], scelti[j]] = [scelti[j], scelti[i]]; }
scelti.length = Math.min(K, scelti.length);

// ------------------------------------------------------------
//  Una partita col motore attuale: stessi giocatori, tradotti nel formato di engine/
// ------------------------------------------------------------
const giocatore = (g) => ({ id: g.id, nome: g.nome, posizioni: g.posizioni, ovr: g.ovr, eta: 27, stamina: g.a.stamina ?? 70, finishing: g.a.finishing ?? 50,
  short_passing: g.a.short_passing ?? 50, tackle: g.a.standing_tackle ?? 50, dribbling: g.a.dribbling ?? 50, condizione: 100, infortunatoFinoA: 0,
  squalificatoFinoA: 0, morale: 70, composure: g.a.mentality_composure ?? 60, attributi: g.a });
function latoVecchio(s) {
  const tit = s.titolari.map(giocatore), pan = s.panchina.map(giocatore);
  const rosa = { nome: s.nome, giocatori: [...tit, ...pan], esperienzaModulo: Object.fromEntries(nomi.map((k) => [k, 20])),
    esperienzaStile: Object.fromEntries(Object.keys(STILI).map((k) => [k, 20])), familiarita: { disposizione: 1, indicazioni: 1 } };
  return { rosa, lineup: { modulo: '4-3-3', slots: s.slots, titolari: tit, panchina: pan, cambiFatti: 0 } };
}
function partita(casa, ospite, seme) {
  if (VECCHIO) {
    const c = latoVecchio(casa), o = latoVecchio(ospite);
    setSeed(seme);
    const r = simulaPartita(c.rosa, o.rosa, '4-3-3', '4-3-3', { usaCondizione: false, lineupCasa: c.lineup, lineupOspite: o.lineup, seedInfortuni: seme + 1 });
    return { gol: [r.golC, r.golO], tiri: [0, 0] };
  }
  const p = creaPartita(casa, ospite, { seme, campoNeutro: true }); avanza(p);
  const r = riepilogo(p);
  return { gol: p.gol, tiri: [r.squadre[0].tiri, r.squadre[1].tiri] };
}

// ------------------------------------------------------------
//  Un processo figlio gioca la sua parte degli schemi e la rimanda al padre
// ------------------------------------------------------------
if (process.env.PARTE) {
  const [parte, parti] = process.env.PARTE.split('/').map(Number);
  const seme = 3000000 + 1000000 * Number(process.env.SEME || 0);
  for (let q = parte; q < scelti.length; q += parti) {
    const slots = scelti[q].split(' ');
    let pt = 0, gf = 0, gs = 0, tiri = 0, ts = 0, n = 0, s = seme + q * 100000;
    for (const m of nomi) for (let i = 0; i < N; i++) {
      const a = squadra('S', slots, OVR), b = squadra('M', m, OVR), inCasa = i % 2 === 0, ia = inCasa ? 0 : 1;
      const r = partita(inCasa ? a : b, inCasa ? b : a, s++);
      const x = r.gol[ia], y = r.gol[1 - ia];
      pt += x > y ? 3 : x === y ? 1 : 0; gf += x; gs += y; tiri += r.tiri[ia]; ts += r.tiri[1 - ia]; n++;
    }
    process.send({ k: scelti[q], pt: pt / n, gf: gf / n, gs: gs / n, tiri: tiri / n, ts: ts / n });
  }
  process.exit(0);
}

const parti = Math.min(cpus().length, scelti.length), righe = [];
await Promise.all(Array.from({ length: parti }, (_, i) => new Promise((fatto) => {
  const figlio = fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, PARTE: `${i}/${parti}` } });
  figlio.on('message', (r) => righe.push(r)); figlio.on('exit', fatto);
})));
righe.sort((a, b) => b.pt - a.pt);

const media = (a, f) => a.reduce((s, r) => s + f(r), 0) / a.length;
const m = media(righe, (r) => r.pt), ds = Math.sqrt(media(righe, (r) => (r.pt - m) ** 2));
const rumore = 1.3 / Math.sqrt(N * nomi.length);   // 1,3 = dev. std dei punti di una partita sola
const fuori = righe.filter((r) => r.pt < 1.15 || r.pt > 1.55).length;
console.log(`${righe.length} schemi personalizzati su ${TUTTI.size - STANDARD.size}, contro gli 11 moduli: ${N} partite per avversario, OVR ${OVR}, campo neutro, ${VECCHIO ? 'MOTORE ATTUALE' : 'motore azione per azione'}\n`);
console.log(`  punti a partita: media ${m.toFixed(3)}   dal peggiore ${righe.at(-1).pt.toFixed(2)} al migliore ${righe[0].pt.toFixed(2)}`);
console.log(`  dev. std ${ds.toFixed(3)}   il caso da solo ne fa ${rumore.toFixed(3)}   senza il caso ${Math.sqrt(Math.max(0, ds * ds - rumore * rumore)).toFixed(3)}`);
console.log(`  fuori da 1,15–1,55: ${(100 * fuori / righe.length).toFixed(0)}%\n`);
const stampa = (r) => console.log(`  ${r.k.padEnd(42)} punti ${r.pt.toFixed(2)}   gol ${r.gf.toFixed(2)}–${r.gs.toFixed(2)}${VECCHIO ? '' : `   tiri ${r.tiri.toFixed(1)}–${r.ts.toFixed(1)}`}`);
console.log('i dieci migliori'); righe.slice(0, 10).forEach(stampa);
console.log('\ni dieci peggiori'); righe.slice(-10).forEach(stampa);

// che cosa conta: i punti (e i gol fatti–subiti; quanti schemi) a seconda di quanti uomini ha lo schema in ogni ruolo
const GRUPPI = { CB: ['CB'], 'terzini e quinti': ['LB', 'RB', 'LWB', 'RWB'], CDM: ['CDM'], CM: ['CM'], CAM: ['CAM'], 'CDM + CM': ['CDM', 'CM'],
  'LM + RM': ['LM', 'RM'], ali: ['LW', 'RW'], ST: ['ST'] };
console.log('\nper numero di uomini nel ruolo: punti (gol fatti–subiti; schemi)');
for (const g in GRUPPI) {
  const per = {};
  for (const r of righe) (per[conta(r.k.split(' '), ...GRUPPI[g])] ??= []).push(r);
  console.log('  ' + g.padEnd(18) + Object.keys(per).sort((a, b) => a - b).map((v) => { const a = per[v], f = (q) => media(a, (r) => r[q]).toFixed(2);
    return `${v}: ${f('pt')} (${f('gf')}–${f('gs')}; ${a.length})`; }).join('   '));
}
