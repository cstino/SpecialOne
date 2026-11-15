// Il traduttore verso la partita ufficiale: impronta sulle partite normali (non deve cambiare) e controllo dei campi
// di supplementari e rigori.   node tools/validazione/prova-ufficiale-supplementari.mjs
import { createHash } from 'node:crypto';
import { creaPartita, avanza } from '../../motore-live/motore.js';
import { risultatoUfficiale, cronacaUfficiale, dopoPartita } from '../../motore-live/ufficiale.js';
import { squadra } from './prova-motore-live.mjs';
const piatto = (k, v) => (k === 'rigori' && v == null ? undefined : v instanceof Map ? [...v] : v);
const h = createHash('sha1');
for (let i = 0; i < 8; i++) { const p = creaPartita(squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 77), { seme: 800 + i }); avanza(p, Infinity);
  h.update(JSON.stringify(risultatoUfficiale(p), piatto)); h.update(JSON.stringify(cronacaUfficiale(p, [1, 2]))); h.update(JSON.stringify([...dopoPartita(p)])); }
console.log('impronta partite normali', h.digest('hex'));
let visti = 0; const errori = [];
for (let i = 0; i < 80 && visti < 4; i++) {
  const p = creaPartita(squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 78), { seme: 3000 + i, supplementari: true }); avanza(p, Infinity);
  if (!p.rigori) continue; visti++;
  const r = risultatoUfficiale(p), c = cronacaUfficiale(p, [1, 2]), er = (m) => errori.push(`seme ${3000 + i}: ${m}`);
  if (!r.supplementari || r.golRegolamentari.casa !== r.golRegolamentari.ospite) er('parziale dei 90');
  if (r.golPerBlocco.length !== 8 || r.presenzePerBlocco.casa.length !== 8) er('blocchi');
  if (r.golPerBlocco.reduce((n, b) => n + b.casa, 0) !== r.golC || r.golPerBlocco.reduce((n, b) => n + b.ospite, 0) !== r.golO) er('gol per blocco');
  if (r.rigori.golA === r.rigori.golB || r.rigori.serie.filter((x) => x.lato === 'casa' && x.segnato).length !== r.rigori.golA) er('rigori');
  if (r.presenzePerBlocco.casa[7].length < 7) er(`presenze nell'ultimo blocco: ${r.presenzePerBlocco.casa[7].length}`);
  if (c.some((x) => x.minuto > 120 || x.blocco > 8)) er('cronaca oltre il 120');
  if (visti === 1) console.log(`  esempio: ${r.golC}-${r.golO} (90': ${r.golRegolamentari.casa}-${r.golRegolamentari.ospite}), rigori ${r.rigori.golA}-${r.rigori.golB}, serie ${r.rigori.serie.length} tiri, primo ${JSON.stringify(r.rigori.serie[0])}, eventi di cronaca dopo il 90': ${c.filter((x) => x.minuto > 90).length}`);
}
console.log('partite coi rigori controllate', visti, '| errori', errori.length, errori.slice(0, 6));
