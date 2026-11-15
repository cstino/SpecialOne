// Il flusso a pezzi con supplementari e rigori: i pezzi contengono tutto, una volta sola, nel tempo giusto,
// e il telefono (ricuci) ricostruisce gli stessi tempi.
//   node tools/validazione/prova-flusso-supplementari.mjs
import { giocaConOrdini, taglia, ricuci, fotografia } from '../../campo-live/flusso.js';
import { tempoMotore } from '../../campo-live/regia.js';
import { squadra } from './prova-motore-live.mjs';
let viste = { due: 0, quattro: 0, rigori: 0 }, errori = [];
for (let i = 0; i < 60 && (viste.quattro < 3 || viste.rigori < 3 || viste.due < 3); i++) {
  const sq = [squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 78)], seme = 3000 + i;
  const ordini = i % 3 === 0 ? [{ tm: 1, k: 30, lato: 0, ordine: { tipo: 'tattica', mentalita: 'offensiva' } }, { tm: 2, k: 5, lato: 1, ordine: { tipo: 'tattica', mentalita: 'difensiva' } }] : [];
  const g = giocaConOrdini(sq, seme, ordini, { supplementari: true });
  const nT = g.reg.tempi.length, conRigori = !!g.reg.tempi[nT - 1].rigori;
  const tipo = nT === 2 ? 'due' : conRigori ? 'rigori' : 'quattro';
  viste[tipo]++;
  const er = (m) => errori.push(`seme ${seme} (${tipo}): ${m}`);
  if (![2, 4, 5].includes(nT)) er(`tempi ${nT}`);
  if (g.regie.length !== nT) er(`regie ${g.regie.length} per ${nT} tempi`);
  const durate = g.regie.map((r) => +r.durata.toFixed(1));
  if (durate[0] !== 150 || durate[1] !== 150 || (nT >= 4 && (durate[2] !== 50 || durate[3] !== 50))) er(`durate ${durate}`);
  const pezzi = taglia(g);
  // ogni evento sta in un pezzo solo, e nel tempo giusto
  const contati = pezzi.reduce((n, z) => n + z.eventi.length, 0);
  if (contati !== g.reg.eventi.length) er(`eventi nei pezzi ${contati}, nel registro ${g.reg.eventi.length}`);
  for (const z of pezzi) for (const e of z.eventi) if (e.tipo === 'rigori_tiro' && z.tm !== 4) er(`rigore nel tempo ${z.tm}`);
  for (const z of pezzi) for (const e of z.eventi) if (e.tm >= 3 && e.tm <= 4 && !['intervallo', 'inizio', 'cambio', 'rigori_inizio'].includes(e.tipo) && z.tm !== e.tm - 1) er(`evento ${e.tipo} del tempo ${e.tm} nel pezzo del tempo ${z.tm + 1}`);
  // il telefono ricostruisce gli stessi tempi
  const tel = ricuci(pezzi);
  if (tel.reg.tempi.length !== nT || tel.regie.length !== nT) er(`ricucito: tempi ${tel.reg.tempi.length}, regie ${tel.regie.length}`);
  tel.regie.forEach((r, k) => { if (Math.abs(r.durata - g.regie[k].durata) > 0.01) er(`ricucito: durata tempo ${k} ${r.durata} invece di ${g.regie[k].durata}`); });
  if (conRigori) {
    const R = g.regie[4], tiri = g.reg.eventi.filter((e) => e.tipo === 'rigori_tiro');
    // a che secondo vero cade ogni tiro: devono essere a 5,4 s l'uno dall'altro, il primo dopo 4 s
    const quando = tiri.map((e) => R.segmenti.reduce((r, s) => (e.t >= s.t0 && e.t <= s.t1 ? s.r0 + (s.r1 - s.r0) * (e.t - s.t0) / (s.t1 - s.t0) : r), null));
    if (Math.abs(quando[0] - 4) > 0.05) er(`primo rigore a ${quando[0]}`);
    for (let k = 1; k < quando.length; k++) if (Math.abs(quando[k] - quando[k - 1] - 5.4) > 0.05) er(`rigore ${k} dopo ${(quando[k] - quando[k - 1]).toFixed(2)} s`);
    if (viste.rigori === 1) console.log(`  esempio (seme ${seme}): durate ${durate}, pezzi per tempo ${[0, 1, 2, 3, 4].map((t) => pezzi.filter((z) => z.tm === t).length)}, tiri ${tiri.length}, rigori ${g.p.rigori}`);
  }
  // la fotografia a meta' del primo supplementare esiste e ha il cambio in piu'
  if (nT >= 4) { const f = fotografia(sq, seme, ordini, 2, 25, 'gioco', { supplementari: true }); if (f.tm !== 3) er(`fotografia nel primo supplementare: tm ${f.tm}`); }
}
console.log('partite viste', JSON.stringify(viste), '| errori', errori.length);
for (const e of errori.slice(0, 12)) console.log('  ', e);
