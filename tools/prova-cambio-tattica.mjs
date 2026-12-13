// Cambiare tattica a partita in corso: quanto rende? Si gioca neutra contro neutra fino al minuto del cambio, poi la
// partita si sdoppia (stessa identica situazione, stessi numeri casuali): in un ramo non cambia niente, negli altri
// la squadra A da' un ordine. Si confrontano i punti finali di A, divisi per com'era il risultato al momento del cambio.
import { readFileSync } from 'node:fs';
const R = '/Users/cristianobraccili/SpecialOne-s4/';
const { creaPartita, avanza, ordina, unaAzione } = await import(R + 'motore-live/motore.js');
const { minuto } = await import(R + 'motore-live/base.js');
const { MODULI } = await import(R + 'engine/config.js');
if (process.env.CFG) Object.assign((await import(R + 'motore-live/base.js')).CFG, JSON.parse(process.env.CFG));   // per provare una taratura senza toccare il motore
const dati = JSON.parse(readFileSync(R + 'motore-live/dati/squadre-prova.json'));
const sq = dati.map((s) => ({ ...s, slots: s.disposizione ?? MODULI[s.modulo] }));
const N = Number(process.argv[2] ?? 200);
const punti = (a, b) => (a > b ? 3 : a === b ? 1 : 0);
const ORDINI = { 'offensiva': { mentalita: 1 }, 'tutti avanti': { mentalita: 2 }, 'tutti avanti + pressing alto + linea alta': { mentalita: 2, pressing: 1, linea: 1 }, 'difensiva': { mentalita: -1 }, 'difensiva + linea bassa': { mentalita: -1, linea: -1 } };
const STATI = ['sotto di 2 o piu\'', 'sotto di 1', 'pari', 'sopra di 1', 'sopra di 2 o piu\''];
const stato = (d) => (d <= -2 ? 0 : d === -1 ? 1 : d === 0 ? 2 : d === 1 ? 3 : 4);
for (const quando of [60, 75]) {
  const T = STATI.map(() => ({ n: 0, base: 0, gfb: 0, gsb: 0, o: Object.fromEntries(Object.keys(ORDINI).map((k) => [k, { pt: 0, gf: 0, gs: 0 }])) }));
  for (let seme = 1; seme <= N; seme++) for (const chi of [0, 1]) for (const casa of [true, false]) {
    const A = casa ? 0 : 1, p = casa ? creaPartita(sq[chi], sq[1 - chi], { seme: seme * 11 + chi }) : creaPartita(sq[1 - chi], sq[chi], { seme: seme * 11 + chi });
    while (!p.finita && minuto(p) < quando) unaAzione(p);
    if (p.finita) continue;
    const s = T[stato(p.gol[A] - p.gol[1 - A])];
    const fine = (q) => { avanza(q); return [q.gol[A], q.gol[1 - A]]; };
    const [a, b] = fine(structuredClone(p)); s.n++; s.base += punti(a, b); s.gfb += a; s.gsb += b;
    for (const [nome, o] of Object.entries(ORDINI)) { const q = structuredClone(p); ordina(q, A, { tipo: 'tattica', ...o }); const [x, y] = fine(q); s.o[nome].pt += punti(x, y); s.o[nome].gf += x; s.o[nome].gs += y; }
  }
  console.log(`\n=== ordine dato al minuto ${quando} (fra parentesi: gol fatti e subiti in piu' da li' alla fine) ===`);
  for (const [i, s] of T.entries()) {
    if (s.n < 40) { console.log(`${STATI[i]}: solo ${s.n} casi, troppo pochi`); continue; }
    const err = 1.3 * Math.SQRT2 / Math.sqrt(s.n) * 0.75;   // i due rami partono dalla stessa situazione: l'errore e' piu' piccolo di due campioni separati
    console.log(`${STATI[i]} (${s.n} casi, senza cambiare ${(s.base / s.n).toFixed(2)} punti; errore circa ${err.toFixed(2)}):`);
    for (const [nome, r] of Object.entries(s.o)) console.log(`   ${((r.pt - s.base) / s.n >= 0 ? '+' : '') + ((r.pt - s.base) / s.n).toFixed(3)} punti  (${((r.gf - s.gfb) / s.n >= 0 ? '+' : '') + ((r.gf - s.gfb) / s.n).toFixed(2)} / ${((r.gs - s.gsb) / s.n >= 0 ? '+' : '') + ((r.gs - s.gsb) / s.n).toFixed(2)})  ${nome}`);
  }
}
