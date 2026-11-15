// L'impronta del flusso a pezzi su alcune partite normali: serve a controllare che una modifica non le cambi.
//   node tools/validazione/impronta-flusso.mjs
import { createHash } from 'node:crypto';
import { giocaConOrdini, taglia } from '../../campo-live/flusso.js';
import { squadra } from './prova-motore-live.mjs';
const h = createHash('sha1');
for (let i = 0; i < 6; i++) {
  const sq = [squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 77)];
  const ordini = i % 2 ? [{ tm: 0, k: 20, lato: 0, ordine: { tipo: 'tattica', mentalita: 'offensiva' } }, { tm: 1, k: 0, lato: 1, ordine: { tipo: 'tattica', mentalita: 'difensiva' } }] : [];
  const g = giocaConOrdini(sq, 700 + i, ordini);
  h.update(JSON.stringify(taglia(g)));
}
console.log('impronta', h.digest('hex'));
