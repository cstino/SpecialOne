// Le soste della live (16/11): dopo ogni gol il gioco resta fermo quanto la festa e la canzone, e l'espulsione di un
// allenatore ferma il gioco per tutti senza cambiare la partita ne' la durata del tempo.
//   node tools/validazione/prova-soste-live.mjs
import { giocaConOrdini, taglia, ricuci, FLUSSO } from '../../campo-live/flusso.js';
import { REGIA, tempoMotore, secondiDelTempo } from '../../campo-live/regia.js';
import { squadra } from './prova-motore-live.mjs';

let errori = 0; const ok = (c, m) => { if (!c) { errori++; console.log('  ERRORE:', m); } };
let feste = 0, corte = 0, minima = 99, gol = 0;
for (let i = 0; i < 40; i++) {
  const sq = [squadra('A', '4-3-3', 80), squadra('B', '4-4-2', 74)];
  const g = giocaConOrdini(sq, 900 + i, []);
  g.regie.forEach((R, tm) => {
    if (R.rigori) return;
    ok(Math.abs(R.durata - secondiDelTempo(tm)) < 0.01, `partita ${i} tempo ${tm}: dura ${R.durata}`);
    let r = 0; for (const s of R.segmenti) { ok(Math.abs(s.r0 - r) < 1e-6 && s.r1 >= s.r0 - 1e-9, `partita ${i}: segmenti non in fila`); r = s.r1; }
    for (const s of R.segmenti) if (s.tipo === 'festa') { feste++; const d = s.r1 - s.r0; minima = Math.min(minima, d); if (d < REGIA.SEC_FESTA - 0.05) corte++; }
  });
  gol += g.p.gol[0] + g.p.gol[1];
}
console.log(`gol ${gol}, soste di festa ${feste}, piu' corta ${minima.toFixed(2)} s, sotto i ${REGIA.SEC_FESTA} s: ${corte}`);

// l'espulsione: ordine di sistema «pilota» con espulso
for (let i = 0; i < 12; i++) {
  const base = JSON.stringify([squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 77)]), sq = () => JSON.parse(base);   // le stesse due rose ogni volta
  const k = 10 + i * 5, tm = i % 2;
  const senza = giocaConOrdini(sq(), 500 + i, [{ tm, k, lato: 1, ordine: { tipo: 'pilota', attivo: true } }]);
  const con = giocaConOrdini(sq(), 500 + i, [{ tm, k, lato: 1, ordine: { tipo: 'pilota', attivo: true, espulso: true } }]);
  ok(JSON.stringify(senza.p.gol) === JSON.stringify(con.p.gol) && senza.reg.eventi.length === con.reg.eventi.length, `espulsione ${i}: la partita e' cambiata`);
  const R = con.regie[tm], S = R.segmenti.filter((s) => s.tipo === 'espulsione');
  ok(S.length === 1, `espulsione ${i}: soste ${S.length}`);
  if (S.length) {
    const s = S[0];
    ok(Math.abs(s.r0 - k * FLUSSO.PEZZO) < 1e-6 && Math.abs(s.r1 - s.r0 - REGIA.SEC_ESPULSIONE) < 1e-6 && s.t0 === s.t1 && s.lato === 1, `espulsione ${i}: sosta ${JSON.stringify(s)}`);
    ok(tempoMotore(R, s.r0 + 0.1) === tempoMotore(R, s.r1 - 0.1), `espulsione ${i}: il gioco non e' fermo`);
  }
  ok(Math.abs(R.durata - secondiDelTempo(tm)) < 0.01, `espulsione ${i}: il tempo dura ${R.durata}`);
  // un ordine dell'avversario dentro la sosta non la accorcia
  const due = giocaConOrdini(sq(), 500 + i, [{ tm, k, lato: 1, ordine: { tipo: 'pilota', attivo: true, espulso: true } }, { tm, k: k + 1, lato: 0, ordine: { tipo: 'tattica', mentalita: 'offensiva' } }]);
  const s2 = due.regie[tm].segmenti.filter((s) => s.tipo === 'espulsione');
  ok(s2.length === 1 && Math.abs(s2[0].r1 - s2[0].r0 - REGIA.SEC_ESPULSIONE) < 1e-6, `espulsione ${i}: sosta accorciata da un ordine ${JSON.stringify(s2)}`);
  ok(Math.abs(due.regie[tm].durata - secondiDelTempo(tm)) < 0.01, `espulsione ${i}: con due ordini il tempo dura ${due.regie[tm].durata}`);
  // a pezzi e ricucita: la sosta arriva al telefono intera, col lato, e tutti gli eventi ci sono
  const cucita = ricuci(taglia(con));
  const s3 = cucita.regie[tm].segmenti.filter((s) => s.tipo === 'espulsione');
  ok(s3.length === 1 && Math.abs(s3[0].r1 - s3[0].r0 - REGIA.SEC_ESPULSIONE) < 0.01 && s3[0].lato === 1, `espulsione ${i}: ricucita ${JSON.stringify(s3)}`);
  ok(cucita.reg.eventi.length === con.reg.eventi.length, `espulsione ${i}: eventi ricuciti ${cucita.reg.eventi.length} su ${con.reg.eventi.length}`);
}
console.log(errori ? `${errori} errori` : 'tutto a posto');
process.exit(errori ? 1 : 0);
