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
// gli infortuni: con il secondo alla guida la sosta e' corta e il cambio e' il primo consigliato; con l'allenatore
// alla guida c'e' la scelta (sosta lunga, pezzi trattenuti), e l'ordine «sostituto» fa entrare chi vuole lui
{
  let visti = 0, conScelta = 0, scelti = 0, dieci = 0;
  for (let i = 0; i < 400 && conScelta < 12; i++) {
    const base = JSON.stringify([squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 77)]), sq = () => JSON.parse(base);
    const guido = [{ tm: 0, k: 0, lato: 0, ordine: { tipo: 'pilota', attivo: false } }];
    const g = giocaConOrdini(sq(), 3000 + i, guido);
    for (let tm = 0; tm < 2; tm++) for (const s of g.regie[tm].segmenti.filter((x) => x.tipo === 'infortunio')) {
      visti++;
      const durata = s.r1 - s.r0, R = g.regie[tm];
      ok(Math.abs(R.durata - secondiDelTempo(tm)) < 0.01, `infortunio ${i}: il tempo dura ${R.durata}`);
      const cambioDi = (gg, id) => gg.reg.eventi.find((e) => e.tipo === 'cambio' && e.g2 === id);
      if (!s.cons) { dieci++; ok(!cambioDi(g, s.g) && Math.abs(durata - REGIA.SEC_INFORTUNIO) < 0.01, `infortunio ${i}: senza riserve ${durata}`); continue; }
      if (!s.scelta) { ok(s.lato === 1 && Math.abs(durata - REGIA.SEC_INFORTUNIO) < 0.01 && cambioDi(g, s.g)?.g === s.cons[0], `infortunio ${i}: col secondo ${JSON.stringify(s)}`); continue; }
      conScelta++;
      ok(s.lato === 0 && Math.abs(durata - REGIA.SEC_SCELTA - REGIA.SEC_DOPO_SCELTA) < 0.01 && Math.abs(s.scade - s.r0 - REGIA.SEC_SCELTA) < 1e-6, `infortunio ${i}: sosta ${JSON.stringify(s)}`);
      ok(cambioDi(g, s.g)?.g === s.cons[0], `infortunio ${i}: senza scelta deve entrare il primo consigliato`);
      // il cambio sta in un pezzo trattenuto fino alla chiusura della scelta, e nessun pezzo consegnabile prima lo contiene
      const pezzi = taglia(g), inizio = tm === 0 ? 0 : 150 + FLUSSO.INTERVALLO;
      const conCambio = pezzi.filter((z) => z.tm === tm && z.eventi.some((e) => e.tipo === 'cambio' && e.g2 === s.g));
      const dopoIlTempo = !conCambio.length && pezzi.some((z) => z.tm === tm + 1 && z.eventi.some((e) => e.tipo === 'cambio' && e.g2 === s.g));   // infortunio a fine tempo: il cambio entra nell'intervallo
      ok(dopoIlTempo || conCambio.length === 1 && conCambio[0].nonPrima >= inizio + s.scade, `infortunio ${i}: pezzo del cambio ${JSON.stringify(conCambio.map((z) => [z.k, z.nonPrima]))}`);
      for (const z of pezzi.filter((x) => x.tm === tm && x.r0 >= s.r0 && x.k * FLUSSO.PEZZO < s.r1 + FLUSSO.ORIZZONTE)) {
        const consegnabileDa = Math.max(inizio + z.r0 - FLUSSO.ORIZZONTE, z.nonPrima ?? -1);
        if (consegnabileDa < inizio + s.scade) ok(!z.eventi.some((e) => e.t > s.t1 - 0.01) && !z.quadri.some((q) => q.t > s.t1 + 0.01), `infortunio ${i}: il pezzo ${z.k} svela il seguito prima della scelta`);
      }
      if (s.cons.length < 2) continue;
      // l'allenatore sceglie il secondo dei consigliati, a meta' del conto alla rovescia
      const k = Math.ceil((s.r0 + 3) / FLUSSO.PEZZO);
      const con = giocaConOrdini(sq(), 3000 + i, [...guido, { tm, k, lato: 0, ordine: { tipo: 'sostituto', entra: s.cons[1] } }]);
      scelti++;
      ok(cambioDi(con, s.g)?.g === s.cons[1], `infortunio ${i}: doveva entrare ${s.cons[1]}, e' entrato ${cambioDi(con, s.g)?.g}`);
      const s2 = con.regie[tm].segmenti.filter((x) => x.tipo === 'infortunio' && x.g === s.g);
      ok(s2.length === 1 && Math.abs(s2[0].r0 - s.r0) < 1e-6 && Math.abs(s2[0].r1 - s.r1) < 1e-6, `infortunio ${i}: la sosta e' cambiata dopo la scelta ${JSON.stringify(s2)}`);
      ok(Math.abs(con.regie[tm].durata - secondiDelTempo(tm)) < 0.01, `infortunio ${i}: dopo la scelta il tempo dura ${con.regie[tm].durata}`);
      // quello che e' andato in onda prima della sosta non cambia
      const prima = (gg) => JSON.stringify(taglia(gg).filter((z) => z.tm < tm || (z.tm === tm && z.r1 <= s.r0)));
      ok(prima(g) === prima(con), `infortunio ${i}: la scelta ha cambiato il passato`);
      // una scelta non valida (uno che non e' in panchina) non rompe niente: entra il primo consigliato
      const male = giocaConOrdini(sq(), 3000 + i, [...guido, { tm, k, lato: 0, ordine: { tipo: 'sostituto', entra: 999999 } }]);
      ok(cambioDi(male, s.g)?.g === s.cons[0], `infortunio ${i}: scelta non valida`);
      const cucita = ricuci(taglia(con));
      ok(cucita.reg.eventi.length === con.reg.eventi.length && cucita.regie[tm].segmenti.some((x) => x.tipo === 'infortunio' && x.scelta && x.cons?.length && Math.abs(x.scade - s.scade) < 0.01), `infortunio ${i}: ricucita`);
    }
  }
  console.log(`infortuni visti ${visti}: con la scelta dell'allenatore ${conScelta}, scelte provate ${scelti}, senza riserve ${dieci}`);
  ok(conScelta >= 5 && scelti >= 5, 'troppo pochi infortuni per provare');
}
console.log(errori ? `${errori} errori` : 'tutto a posto');
process.exit(errori ? 1 : 0);
