// ============================================================
//  LE DISPOSIZIONI SUI CALCI PIAZZATI — solo test
//
//  Rigioca partite vere e controlla, per ogni angolo, punizione e rigore, che la scena al momento della battuta sia
//  quella giusta: nessuno in area o nella lunetta sul rigore, barriera a 9,15 metri fra la palla e la porta, area
//  piena sull'angolo, nessuna pedina sopra un'altra, tutti in campo. E che la regia dia a ogni piazzato il suo tempo.
//
//    node tools/validazione/prova-piazzati-live.mjs        N=30 partite
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';
import { creaRegistro, registraTempo } from '../../campo-live/registro.js';
import { creaRegia, tempoMotore, REGIA } from '../../campo-live/regia.js';
import { scenaA } from '../../campo-live/scena.js';

const N = Number(process.env.N || 30);
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const sq = (s) => ({ nome: s.nome, sigla: 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo], titolari: s.titolari, panchina: s.panchina, tattica: { linea: 0 }, pilota: true });
const reale = (regia, t) => { let a = 0, b = REGIA.SEC_TEMPO; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (tempoMotore(regia, m) < t) a = m; else b = m; } return a; };
const T = {}, errori = [];
const conta = (k) => (T[k] ??= { n: 0, posa: 0, batt: 0, inArea: 0, barriera: 0, dBarr: 0 });
let flusso0 = 0, nReg = 0, flussoPrima = 0, spesi = 0;
for (let i = 0; i < N; i++) {
  const p = creaPartita(sq(d[i % d.length].casa), sq(d[i % d.length].ospite), { seme: 100 + i }), reg = creaRegistro(p);
  for (let tm = 0; tm < 2; tm++) {
    registraTempo(reg); const regia = creaRegia(reg, tm);
    { const senza = creaRegia(reg, tm, { PIAZZATI: false }).segmenti.filter((x) => x.tipo === 'flusso'); flussoPrima += senza.reduce((a, x) => a + (x.t1 - x.t0), 0) / Math.max(1e-9, senza.reduce((a, x) => a + (x.r1 - x.r0), 0)); spesi += regia.segmenti.filter((x) => x.tipo === 'posa' || x.tipo === 'posaLunga' || x.tipo === 'piazzato').reduce((a, x) => a + (x.r1 - x.r0), 0); }
    const fl = regia.segmenti.filter((s) => s.tipo === 'flusso'); flusso0 += fl.reduce((a, s) => a + (s.t1 - s.t0), 0) / Math.max(1e-9, fl.reduce((a, s) => a + (s.r1 - s.r0), 0)); nReg++;
    for (let k = 1; k < reg.quadri.length - 1; k++) {
      const q = reg.quadri[k]; if (q.tm !== tm + 1 || q.morto < 2 || !['angolo', 'punizione', 'rigore'].includes(q.fermo)) continue;
      const e = reg.eventi.find((x) => x.tm === tm + 1 && x.t >= q.t - 0.05 && x.t < q.t + 0.5 && ['angolo', 'punizione_cross', 'rigore', 'tiro'].includes(x.tipo));
      if (!e) continue;
      const tipo = e.tipo === 'tiro' ? 'punizione_tiro' : e.tipo, c = conta(tipo); c.n++;
      c.posa += reale(regia, q.t) - reale(regia, q.t - q.morto * 0.4);
      c.batt += reale(regia, e.t + (e.dur ?? 2)) - reale(regia, q.t);
      const sc = scenaA(reg, q.t - 0.05), L = e.l, palla = e.da;
      const u = (g) => (L === 0 ? g.x : 105 - g.x), v = (g) => (L === 0 ? g.y : 68 - g.y), bu = L === 0 ? palla[0] : 105 - palla[0], bv = L === 0 ? palla[1] : 68 - palla[1];
      const dove = `partita ${i} ${tipo} al ${Math.round(q.t / 60)}'`;
      for (const g of sc.giocatori) if (g.x < -0.01 || g.x > 105.01 || g.y < -0.01 || g.y > 68.01) errori.push(`${dove}: uno fuori dal campo`);
      for (let a = 0; a < sc.giocatori.length; a++) for (let b = a + 1; b < sc.giocatori.length; b++) {
        const A = sc.giocatori[a], B = sc.giocatori[b]; if (Math.hypot(A.x - B.x, A.y - B.y) < 0.7) errori.push(`${dove}: due pedine sovrapposte`);
      }
      const inArea = sc.giocatori.filter((g) => u(g) > 88.5 && v(g) > 13.84 && v(g) < 54.16);
      c.inArea += inArea.length;
      if (tipo === 'rigore') {
        const dentro = sc.giocatori.filter((g) => !g.gk && g.id !== e.g && ((u(g) > 88.5 && v(g) > 13.84 && v(g) < 54.16) || Math.hypot(u(g) - 94, v(g) - 34) < 9.1));
        if (dentro.length) errori.push(`${dove}: ${dentro.length} in area o nella lunetta`);
        const gk = sc.giocatori.find((g) => g.gk && g.lato !== L); if (!gk || u(gk) < 103.5) errori.push(`${dove}: portiere non sulla riga`);
      } else if (tipo === 'angolo') {
        if (inArea.filter((g) => g.lato === L).length < 4) errori.push(`${dove}: solo ${inArea.filter((g) => g.lato === L).length} attaccanti in area`);
        if (inArea.filter((g) => g.lato !== L).length < 7) errori.push(`${dove}: solo ${inArea.filter((g) => g.lato !== L).length} difensori in area`);
      } else {
        // la barriera: i difensori a 9,15 dalla palla (mezzo metro di margine), fra la palla e la porta
        const barr = sc.giocatori.filter((g) => g.lato !== L && !g.gk && Math.abs(Math.hypot(u(g) - bu, v(g) - bv) - 9.15) < 0.9 && u(g) > bu);
        c.barriera += barr.length; c.dBarr += Math.hypot(105 - bu, 34 - bv);
        if (barr.length < (tipo === 'punizione_tiro' ? 3 : 1) && bu < 94) errori.push(`${dove}: barriera di ${barr.length}`);
        // (il portiere sta sulla sua riga comunque, e a ridosso del fondo non c'e' spazio per arretrare)
        const vicini = sc.giocatori.filter((g) => g.lato !== L && !g.gk && Math.hypot(u(g) - bu, v(g) - bv) < 8.2);
        if (vicini.length && bu < 92) errori.push(`${dove}: ${vicini.length} avversari a meno di 9,15 metri`);
      }
    }
  }
}
console.log(`\n  ${N} partite\n`);
for (const [k, c] of Object.entries(T)) console.log(`  ${k.padEnd(16)} ${String(c.n).padStart(4)} casi (${(c.n / N).toFixed(1)} a partita) | si dispongono in ${(c.posa / c.n).toFixed(2)} s veri | battuta ${(c.batt / c.n).toFixed(2)} s | in area ${(c.inArea / c.n).toFixed(1)} uomini${c.barriera ? ` | barriera ${(c.barriera / c.n).toFixed(1)} uomini da ${(c.dBarr / c.n).toFixed(0)} m` : ''}`);
console.log(`\n  ai calci piazzati vanno ${(spesi / N).toFixed(0)} secondi veri su ${2 * REGIA.SEC_TEMPO} a partita; il gioco normale scorre a ×${(flusso0 / nReg).toFixed(1)} (senza: ×${(flussoPrima / nReg).toFixed(1)})`);
const raggr = {}; for (const e of errori) { const k = e.split(': ')[1].replace(/\d+/g, 'N'); raggr[k] = (raggr[k] ?? 0) + 1; }
console.log(errori.length ? `\n  ERRORI ${errori.length}:\n` + Object.entries(raggr).map(([k, n]) => `    ${n} x ${k}`).join('\n') + '\n    es. ' + errori.slice(0, 4).join(' | ') : '\n  tutto a posto');
