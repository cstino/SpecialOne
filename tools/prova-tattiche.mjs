// "Nessun comando dominante", prima misura: ogni combinazione di tattica (mentalita' x pressing x linea) contro una
// squadra con la tattica neutra. Le due squadre di prova fanno a turno la parte di chi prova la tattica, in casa e
// fuori, cosi' la differenza di forza e il fattore campo si annullano. Si conta lo scarto di punti a partita rispetto
// alla tattica neutra, sugli stessi semi.
import { readFileSync } from 'node:fs';
const R = '/Users/cristianobraccili/SpecialOne-s4/';
const { creaPartita, avanza } = await import(R + 'motore-live/motore.js');
const { MODULI } = await import(R + 'engine/config.js');
if (process.env.CFG) Object.assign((await import(R + 'motore-live/base.js')).CFG, JSON.parse(process.env.CFG));   // per provare una taratura senza toccare il motore
const dati = JSON.parse(readFileSync(R + 'motore-live/dati/squadre-prova.json'));
const sq = dati.map((s) => ({ ...s, slots: s.disposizione ?? MODULI[s.modulo] }));
const N = Number(process.argv[2] ?? 60);
const punti = (gf, gs) => (gf > gs ? 3 : gf === gs ? 1 : 0);
function serie(tattica) {
  let pt = 0, gf = 0, gs = 0, n = 0;
  for (let seme = 1; seme <= N; seme++) for (const chi of [0, 1]) for (const casa of [true, false]) {
    const mia = { ...sq[chi], tattica }, altra = { ...sq[1 - chi], tattica: { mentalita: 0, pressing: 0, linea: 0 } };
    const p = casa ? creaPartita(mia, altra, { seme: seme * 7 + chi }) : creaPartita(altra, mia, { seme: seme * 7 + chi });
    avanza(p); const a = casa ? p.gol[0] : p.gol[1], b = casa ? p.gol[1] : p.gol[0];
    pt += punti(a, b); gf += a; gs += b; n++;
  }
  return { pt: pt / n, gf: gf / n, gs: gs / n, n };
}
const base = serie({ mentalita: 0, pressing: 0, linea: 0 });
console.log(`neutra contro neutra: ${base.pt.toFixed(3)} punti a partita, gol ${base.gf.toFixed(2)}-${base.gs.toFixed(2)} (${base.n} partite per combinazione)`);
const M = { '-1': 'difensiva', 0: 'equilibrata', 1: 'offensiva', 2: 'tutti avanti' }, P = { '-1': 'basso', 0: 'medio', 1: 'alto' }, L = { '-1': 'bassa', 0: 'media', 1: 'alta' };
const righe = [];
for (const m of [-1, 0, 1, 2]) for (const pr of [-1, 0, 1]) for (const l of [-1, 0, 1]) {
  if (!m && !pr && !l) continue;
  const r = serie({ mentalita: m, pressing: pr, linea: l });
  righe.push({ nome: `mentalita' ${M[m]}, pressing ${P[pr]}, linea ${L[l]}`, d: r.pt - base.pt, gf: r.gf - base.gf, gs: r.gs - base.gs });
}
righe.sort((a, b) => b.d - a.d);
const err = 1.3 / Math.sqrt(base.n) * Math.SQRT2;   // errore tipico della differenza (deviazione dei punti ~1,3)
console.log(`errore tipico di ogni scarto: circa ${err.toFixed(2)} punti`);
for (const r of righe) console.log(`${(r.d >= 0 ? '+' : '') + r.d.toFixed(3)}  gol fatti ${(r.gf >= 0 ? '+' : '') + r.gf.toFixed(2)}  subiti ${(r.gs >= 0 ? '+' : '') + r.gs.toFixed(2)}  ${r.nome}`);
