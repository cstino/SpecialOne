// ============================================================
//  PROVA DI RUOLI E COMPITI NEL MOTORE AZIONE PER AZIONE — solo test
//
//  Le regole da rispettare sono quelle del gioco (docs/decisioni-tattiche.md,
//  punti 13, 15, 23, 36):
//    - ruolo base e compito «equilibrio» non cambiano la partita, cifra per cifra;
//    - chi tocca a caso non batte chi non tocca niente;
//    - chi sa leggere la sua rosa guadagna, chi sbaglia apposta perde;
//    - nessuno dei sei compiti e' sempre in perdita o sempre in guadagno.
//
//  Ogni riga: la squadra A fa una scelta, la B non tocca niente. Stesso modulo,
//  stesso livello, campo neutro, lati alternati. Stampa lo scarto in punti a
//  partita (A meno B) con il suo errore, e quanto varrebbe su 38 giornate per
//  la squadra che sceglie (meta' dello scarto per 38).
//
//  node tools/validazione/prova-ruoli-live.mjs
//    N=1200          partite per riga (errore sullo scarto: circa 0,08 = 1,5 punti su 38)
//    SEME=4          altre partite
//    MODULO=4-4-2    il modulo delle due squadre (4-3-3 se manca)
//    RIGHE=caso,legge   solo le righe il cui nome contiene una di queste parole
//    RC='{...}' CFG='{...}' GEO='{...}'   per provare tarature senza toccare i file
//
//  E' un processo solo ma lungo: sul Mac del server va lanciato in sottofondo
//  (taskpolicy -b node ...), mai insieme ad altre prove.
// ============================================================

import { creaPartita, unaAzione, CFG } from '../../motore-live/motore.js';
import { GEO, REP } from '../../motore-live/campo.js';
import { RC } from '../../motore-live/ruoli.js';
import { RUOLI, ruoliPerSlot, ruoloNaturale, idoneitaRuolo } from '../../engine/ruoli.js';
import { squadra } from './prova-motore-live.mjs';
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
if (process.env.GEO) Object.assign(GEO, JSON.parse(process.env.GEO));
if (process.env.RC) Object.assign(RC, JSON.parse(process.env.RC));
const N = Number(process.env.N || 1200), SEME = Number(process.env.SEME || 4), MODULO = process.env.MODULO || '4-3-3';
const RIGHE = process.env.RIGHE ? process.env.RIGHE.split(',') : null;

// il caso delle scelte, separato da quello delle partite e delle rose
let _s = (SEME * 2654435761) >>> 0;
const caso = () => { _s = (_s + 0x6D2B79F5) >>> 0; let t = _s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const aCaso = (l) => l[Math.floor(caso() * l.length)];
const ido = (g, ruolo) => idoneitaRuolo({ ovr: g.ovr, attributi: g.a }, ruolo);

// ---- le scelte: da una squadra ai suoi ruoli e compiti ----
const ruoliA = (sq, scegli) => sq.slots.map((s, i) => (ruoliPerSlot(s).length ? scegli(s, sq.titolari[i]) : null));
const compitiA = (sq, scegli) => sq.slots.map((s) => (REP[s] === 'GK' ? null : scegli(s) ?? null));
const migliore = (verso) => (s, g) => {
  let best = null, v = 0.25;   // sotto un quarto di idoneita' non vale la pena di spostarlo dal ruolo base
  for (const r of ruoliPerSlot(s)) { const x = verso * ido(g, r); if (RUOLI[r].profilo && x > v) { v = x; best = r; } }
  return best;
};
const perReparto = (rep, compito, solo) => (sq) => ({ compiti: compitiA(sq, (s) => (REP[s] === rep && (!solo || solo.includes(s)) ? compito : null)) });
const unRuolo = (ruolo) => (sq) => ({ ruoli: ruoliA(sq, (s) => (RUOLI[ruolo].per.includes(s) ? ruolo : null)) });

const PROVE = [
  ['ruoli a caso', (sq) => ({ ruoli: ruoliA(sq, (s) => aCaso(ruoliPerSlot(s))) })],
  ['compiti a caso', (sq) => ({ compiti: compitiA(sq, () => aCaso(['difesa', 'equilibrio', 'attacco'])) })],
  ['tocca tutto a caso', (sq) => ({ ruoli: ruoliA(sq, (s) => aCaso(ruoliPerSlot(s))), compiti: compitiA(sq, () => aCaso(['difesa', 'equilibrio', 'attacco'])) })],
  ['legge la rosa (ruoli)', (sq) => ({ ruoli: ruoliA(sq, migliore(1)) })],
  ['sbaglia apposta (ruoli)', (sq) => ({ ruoli: ruoliA(sq, migliore(-1)) })],
  ['compito: difensori bloccati', perReparto('DEF', 'difesa')],
  ['compito: centrali bloccati', perReparto('DEF', 'difesa', ['CB'])],
  ['compito: terzini si sganciano', perReparto('DEF', 'attacco', ['LB', 'RB', 'LWB', 'RWB'])],
  ['compito: centrocamp. in copertura', perReparto('MID', 'difesa')],
  ['compito: centrocamp. si inseriscono', perReparto('MID', 'attacco')],
  ['compito: punte in pressing', perReparto('ATT', 'difesa')],
  ['compito: punte sul filo', perReparto('ATT', 'attacco')],
  ['compiti: tutti in attacco', (sq) => ({ compiti: compitiA(sq, () => 'attacco') })],
  ['compiti: tutti in difesa', (sq) => ({ compiti: compitiA(sq, () => 'difesa') })],
  ...Object.keys(RUOLI).filter((r) => RUOLI[r].profilo).map((r) => [`ruolo: ${r}`, unRuolo(r)]),
].filter(([nome]) => !RIGHE || RIGHE.some((r) => nome.includes(r)));

function gioca(a, b, i) {
  const inCasa = i % 2 === 0;
  const p = creaPartita(inCasa ? a : b, inCasa ? b : a, { seme: SEME * 1000003 + i * 7919, campoNeutro: true });
  while (!p.finita) unaAzione(p);
  return inCasa ? [p.gol[0], p.gol[1], p] : [p.gol[1], p.gol[0], p];
}

// ---- 0. il neutro e' davvero neutro ----
{
  let uguali = 0, diversi = 0;
  const T = 12;
  for (let i = 0; i < T; i++) {
    const a = squadra('A', MODULO, 74), b = squadra('B', MODULO, 74);
    const liscia = JSON.stringify(gioca(a, b, i)[2].eventi);
    const base = { ...a, ruoli: a.slots.map((s) => ruoloNaturale(s)), compiti: a.slots.map(() => 'equilibrio') };
    if (JSON.stringify(gioca(base, b, i)[2].eventi) === liscia) uguali++;
    const mossa = { ...a, compiti: a.slots.map(() => 'attacco') };
    if (JSON.stringify(gioca(mossa, b, i)[2].eventi) !== liscia) diversi++;
  }
  console.log(`\n  0. RUOLO BASE ED «EQUILIBRIO» — ${uguali}/${T} partite identiche a quelle senza ruoli né compiti ${uguali === T ? 'OK' : 'FUORI'}; con tutti in attacco ${diversi}/${T} diverse ${diversi === T ? 'OK' : 'FUORI'}`);
}

// ---- 1. una scelta contro chi non tocca niente ----
console.log(`\n  1. UNA SCELTA CONTRO CHI NON TOCCA NIENTE — ${MODULO} contro ${MODULO} a OVR 74, campo neutro, ${N} partite per riga (SEME=${SEME})\n`);
const t0 = Date.now();
for (const [nome, scelta] of PROVE) {
  let pt = 0, pa = 0, gf = 0, gs = 0, d2 = 0, toccati = 0;
  for (let i = 0; i < N; i++) {
    const a = squadra('A', MODULO, 74), b = squadra('B', MODULO, 74);
    Object.assign(a, scelta(a));
    toccati += (a.ruoli ?? []).filter((r, j) => r && r !== ruoloNaturale(a.slots[j])).length + (a.compiti ?? []).filter((c) => c && c !== 'equilibrio').length;
    const [f, s] = gioca(a, b, i);
    gf += f; gs += s;
    const x = f > s ? 3 : f === s ? 0 : -3;
    pt += f > s ? 3 : f === s ? 1 : 0; pa += s > f ? 3 : f === s ? 1 : 0; d2 += x * x;
  }
  const m = (pt - pa) / N, err = Math.sqrt((d2 / N - m * m) / N), su38 = m * 19;
  console.log(`  ${nome.padEnd(36)} scarto ${m >= 0 ? '+' : ''}${m.toFixed(3)} ± ${err.toFixed(3)}   su 38: ${su38 >= 0 ? '+' : ''}${su38.toFixed(1)} ± ${(err * 19).toFixed(1)}   gol ${(gf / N).toFixed(2)}–${(gs / N).toFixed(2)}   scelte ${(toccati / N).toFixed(1)}`);
}
console.log(`\n  (${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
