// Mette il motore azione per azione (motore-live/) davanti ai bersagli.
//   node tools/validazione/prova-motore-live.mjs            tutto
//   N=4000 node tools/validazione/prova-motore-live.mjs     piu' partite
//   SOLO=insieme|curva|tattiche|ripresa node ...            una prova sola
import { readFileSync } from 'fs';
import { creaPartita, avanza, ordina, riepilogo, CFG } from '../../motore-live/motore.js';
import { REP, GEO } from '../../motore-live/campo.js';
import { MODULI } from '../../engine/config.js';

const pool = JSON.parse(readFileSync(new URL('./pool-reale.json', import.meta.url)));
const N = Number(process.env.N || 2000);
const SOLO = process.env.SOLO || '';
// per provare una taratura senza toccare il motore: CFG='{"P_TIRO":1.5}' GEO='{"RIENTRO":0}' node ...
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
if (process.env.GEO) Object.assign(GEO, JSON.parse(process.env.GEO));

// generatore a parte per comporre le rose (non tocca quello delle partite)
let _s = 20261110;
const caso = () => { _s = (_s * 1664525 + 1013904223) % 4294967296; return _s / 4294967296; };

const perSlot = new Map();
function candidati(slot, ovr) {
  const k = slot + ovr;
  if (!perSlot.has(k)) {
    let c = pool.filter((g) => g.posizioni[0] === slot && Math.abs(g.overall - ovr) <= 3);
    if (c.length < 4) c = pool.filter((g) => REP[g.posizioni[0]] === REP[slot] && Math.abs(g.overall - ovr) <= 4);
    perSlot.set(k, c);
  }
  return perSlot.get(k);
}
const pesca = (slot, ovr) => { const c = candidati(slot, ovr); const g = c[Math.floor(caso() * c.length)]; return { id: 0, nome: g.nome, posizioni: g.posizioni, ovr: g.overall, a: g.attributi }; };

const PANCA = ['GK', 'CB', 'LB', 'CM', 'CDM', 'RM', 'ST', 'LW', 'CB'];
let _id = 1;
export function squadra(nome, modulo, ovr, tattica) {
  const slots = Array.isArray(modulo) ? modulo : MODULI[modulo];   // un modulo per nome, o uno schema personalizzato
  const titolari = slots.map((s) => ({ ...pesca(s, ovr), id: _id++ }));
  const panchina = PANCA.map((s) => ({ ...pesca(s, ovr - 3), id: _id++ }));
  return { nome, slots, titolari, panchina, tattica };
}

function gioca(casa, ospite, opt) {
  const p = creaPartita(casa, ospite, { seme: Math.floor(caso() * 2 ** 31), ...opt });
  avanza(p);
  return p;
}

const riga = (nome, v, lo, hi, cifre = 2) => {
  const ok = lo === undefined ? '' : v >= lo && v <= hi ? 'OK' : 'FUORI';
  console.log(`  ${nome.padEnd(28)} ${v.toFixed(cifre).padStart(7)}   ${lo === undefined ? '' : `bersaglio ${lo}–${hi}`.padEnd(22)} ${ok}`);
  return ok === 'FUORI' ? 1 : 0;
};

// ------------------------------------------------------------
//  1. Metriche d'insieme
// ------------------------------------------------------------
function insieme() {
  const s = { n: 0, gol: 0, vc: 0, vo: 0, pa: 0, poss: 0, az: 0, ult15: 0, g0: 0, sec: 0 };
  const T = { tiri: 0, inPorta: 0, passT: 0, passR: 0, angoli: 0, falli: 0, gialli: 0, rossi: 0, fuorigioco: 0, dribT: 0, dribR: 0, cross: 0, rigori: 0, cambi: 0 };
  const scarti = new Map(), tipi = new Map();
  let var2 = 0;
  for (let i = 0; i < N; i++) {
    const p = gioca(squadra('Casa', '4-3-3', 74), squadra('Ospite', '4-3-3', 74));
    const r = riepilogo(p);
    s.n++; s.gol += r.gol[0] + r.gol[1]; var2 += (r.gol[0] + r.gol[1]) ** 2;
    if (r.gol[0] > r.gol[1]) s.vc++; else if (r.gol[0] < r.gol[1]) s.vo++; else s.pa++;
    if (r.gol[0] + r.gol[1] === 0) s.g0++;
    s.poss += r.squadre[0].possesso; s.sec += p.t;
    for (const q of r.squadre) for (const k in T) T[k] += q[k];
    const d = Math.abs(r.gol[0] - r.gol[1]); scarti.set(d, (scarti.get(d) ?? 0) + 1);
    for (const e of p.eventi) {
      tipi.set(e.tipo, (tipi.get(e.tipo) ?? 0) + 1);
      if (e.tipo === 'gol' && e.tm === 2 && e.s >= 30 * 60) s.ult15++;
    }
    s.az += p.eventi.length;
  }
  const m = (k) => T[k] / (2 * s.n);
  console.log(`\n  1. METRICHE D'INSIEME — ${N} partite, rose reali a OVR 74, 4-3-3 contro 4-3-3\n`);
  let fuori = 0;
  fuori += riga('Gol per partita', s.gol / s.n, 2.5, 2.9);
  fuori += riga('Vittorie casa %', 100 * s.vc / s.n, 43, 47, 1);
  fuori += riga('Pareggi %', 100 * s.pa / s.n, 23, 27, 1);
  fuori += riga('Vittorie ospite %', 100 * s.vo / s.n, 28, 33, 1);
  fuori += riga('Tiri per squadra', m('tiri'), 11, 14);
  fuori += riga('Tiri in porta per squadra', m('inPorta'), 4, 5);
  fuori += riga('% passaggi riusciti', 100 * T.passR / T.passT, 76, 88, 1);
  fuori += riga('Possesso casa %', 100 * s.poss / s.n, 49, 54, 1);
  fuori += riga('Passaggi per squadra', m('passT'), 380, 550, 0);
  fuori += riga('Angoli per squadra', m('angoli'), 4, 6);
  fuori += riga('Falli per squadra', m('falli'), 10, 14);
  fuori += riga('Gialli per squadra', m('gialli'), 1.5, 2.4);
  fuori += riga('Rossi per partita', T.rossi / s.n, 0.1, 0.3);
  fuori += riga('Fuorigioco per squadra', m('fuorigioco'), 1.5, 3);
  fuori += riga('Rigori per partita', T.rigori / s.n, 0.2, 0.35);
  fuori += riga('0-0 %', 100 * s.g0 / s.n, 6, 10, 1);
  riga('Dribbling tentati / squadra', m('dribT'));
  riga('Cross per squadra', m('cross'));
  riga('Cambi per squadra', m('cambi'));
  riga('Varianza gol totali', var2 / s.n - (s.gol / s.n) ** 2);
  riga('Gol negli ultimi 15\' %', 100 * s.ult15 / s.gol, undefined, undefined, 1);
  riga('Eventi per partita', s.az / s.n, undefined, undefined, 0);
  riga('Durata media (minuti)', s.sec / s.n / 60, undefined, undefined, 1);
  console.log('  scarto finale:', [...scarti.entries()].sort((a, b) => a[0] - b[0]).map(([d, n]) => `${d}: ${(100 * n / s.n).toFixed(1)}%`).join('  '));
  if (process.env.TIPI) console.log('  eventi:', [...tipi.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / s.n).toFixed(1)}`).join(', '));
  console.log(`\n  fuori bersaglio: ${fuori}\n`);
}

// ------------------------------------------------------------
//  2. Curva di competitivita': quanto vince la squadra piu' forte (campo neutro)
// ------------------------------------------------------------
function curva() {
  console.log(`  2. CURVA DI COMPETITIVITA' — campo neutro, ${N} partite per gradino\n`);
  const RIF = { 0: 36, 2: 48, 4: 62, 6: 76, 8: 84 };
  for (const d of [0, 2, 4, 6, 8]) {
    let v = 0, x = 0;
    for (let i = 0; i < N; i++) {
      const p = gioca(squadra('Forte', '4-3-3', 72 + d), squadra('Debole', '4-3-3', 72), { campoNeutro: true });
      if (p.gol[0] > p.gol[1]) v++; else if (p.gol[0] === p.gol[1]) x++;
    }
    console.log(`  divario +${d}   vince il favorito ${(100 * v / N).toFixed(1).padStart(5)}%   pareggi ${(100 * x / N).toFixed(1).padStart(5)}%   (motore attuale ${RIF[d]}%)`);
  }
  console.log('');
}

// ------------------------------------------------------------
//  3. Nessun comando dominante: ogni assetto contro quello neutro, squadre pari, campo neutro.
//     Punti a partita di chi usa l'assetto: 1,37 circa = alla pari.
// ------------------------------------------------------------
function tattiche() {
  console.log(`  3. NESSUN COMANDO DOMINANTE — assetto contro neutro, squadre pari, campo neutro, ${N} partite\n`);
  const prove = [
    ['neutro', {}],
    ['mentalita\' difensiva', { mentalita: -1 }], ['mentalita\' offensiva', { mentalita: 1 }], ['tutti all\'attacco', { mentalita: 2 }],
    ['pressing basso', { pressing: -1 }], ['pressing alto', { pressing: 1 }],
    ['linea bassa', { linea: -1 }], ['linea alta', { linea: 1 }],
  ];
  for (const [nome, t] of prove) {
    let pt = 0, pa = 0, gf = 0, gs = 0;
    for (let i = 0; i < N; i++) {
      const a = squadra('A', '4-3-3', 74, t), b = squadra('B', '4-3-3', 74);
      const inCasa = i % 2 === 0;
      const p = inCasa ? gioca(a, b, { campoNeutro: true }) : gioca(b, a, { campoNeutro: true });
      const [f, s] = inCasa ? p.gol : [p.gol[1], p.gol[0]];
      gf += f; gs += s; pt += f > s ? 3 : f === s ? 1 : 0; pa += s > f ? 3 : f === s ? 1 : 0;
    }
    console.log(`  ${nome.padEnd(22)} punti ${(pt / N).toFixed(2)} contro ${(pa / N).toFixed(2)}   gol ${(gf / N).toFixed(2)}–${(gs / N).toFixed(2)}`);
  }
  console.log('');
}

// ------------------------------------------------------------
//  4. Partita riprendibile: fermata, salvata in JSON e ripresa deve dare le stesse azioni
// ------------------------------------------------------------
function ripresaProva() {
  let uguali = 0;
  const M = 50;
  for (let i = 0; i < M; i++) {
    const a = squadra('A', '4-4-2', 76), b = squadra('B', '3-5-2', 73);
    const seme = 1000 + i;
    const intera = creaPartita(a, b, { seme }); avanza(intera);
    let p = creaPartita(a, b, { seme });
    for (let t = 400; !p.finita; t += 400) { avanza(p, t); p = JSON.parse(JSON.stringify(p)); }
    if (JSON.stringify(p.eventi) === JSON.stringify(intera.eventi)) uguali++;
  }
  // un ordine a meta' non deve toccare il passato
  const a = squadra('A', '4-3-3', 74), b = squadra('B', '4-3-3', 74);
  const liscia = creaPartita(a, b, { seme: 7 }); avanza(liscia);
  const conOrdine = creaPartita(a, b, { seme: 7 }); avanza(conOrdine, 3000);
  const prima = conOrdine.eventi.length;
  ordina(conOrdine, 0, { tipo: 'tattica', mentalita: 2 }); avanza(conOrdine);
  const passato = JSON.stringify(conOrdine.eventi.slice(0, prima)) === JSON.stringify(liscia.eventi.slice(0, prima));
  console.log(`  4. PARTITA RIPRENDIBILE — ${uguali}/${M} partite identiche dopo fermate e salvataggi; ordine al 50': passato ${passato ? 'intatto' : 'CAMBIATO'}, futuro ${JSON.stringify(conOrdine.eventi) === JSON.stringify(liscia.eventi) ? 'uguale (strano)' : 'diverso'}\n`);
}

const diretto = process.argv[1]?.endsWith("prova-motore-live.mjs");
const t0 = Date.now();
if (diretto && (!SOLO || SOLO === 'insieme')) insieme();
if (diretto && (!SOLO || SOLO === 'curva')) curva();
if (diretto && (!SOLO || SOLO === 'tattiche')) tattiche();
if (diretto && (!SOLO || SOLO === 'ripresa')) ripresaProva();
if (diretto) console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
