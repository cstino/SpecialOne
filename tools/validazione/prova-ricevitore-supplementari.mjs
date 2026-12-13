// Il telefono davanti a una partita che va ai supplementari e ai rigori: un server finto consegna i pezzi secondo
// l'orario (come fara' quello vero) e un orologio finto corre; si controlla che le fasi passino nell'ordine giusto,
// che il telefono non sappia dei supplementari prima che comincino e che alla fine abbia tutta la partita.
//   node tools/validazione/prova-ricevitore-supplementari.mjs
import { giocaConOrdini, taglia, orarioDi, durataTotale, FLUSSO } from '../../campo-live/flusso.js';
import { creaRicevitore } from '../../campo-live/ricevitore.js';
import { squadra } from './prova-motore-live.mjs';
const TEMPI = { pezzo: FLUSSO.PEZZO, orizzonte: FLUSSO.ORIZZONTE, tempo: 150, intervallo: FLUSSO.INTERVALLO };
async function guarda(sq, seme, opt) {
  const g = giocaConOrdini(sq, seme, [], opt), pezzi = taglia(g), orario = orarioDi(g.regie), totale = durataTotale(orario);
  let ora = -5000; const inizio = 0;
  // il server finto: stessa regola di quello vero
  const chiedi = async (daTm, daK) => { const s = (ora - inizio) / 1000;
    const noti = orario.filter((t, i) => i < 2 || s >= orario[i - 1].da + orario[i - 1].dur);
    return { stato: s >= totale ? 'finita' : 'in_corso', inizio: new Date(inizio).toISOString(), ora: new Date(ora).toISOString(), tempi: TEMPI, orario: noti, prolungabile: !!opt.supplementari,
      giocatori: [], squadre: [{ nome: 'A' }, { nome: 'B' }], pezzi: pezzi.filter((z) => (z.tm > daTm || (z.tm === daTm && z.k >= daK)) && orario[z.tm].da + z.k * FLUSSO.PEZZO <= s + FLUSSO.ORIZZONTE) }; };
  const ric = creaRicevitore(chiedi, () => ora);
  const fasi = []; let spia = null, buchi = 0, ultimo = null;
  for (; ora < (totale + 6) * 1000; ora += 100) {
    const st = ric.stato(); await null; await null;
    const k = `${st.fase}${st.fase === 'gioco' ? st.iTempo : ''}`;
    if (fasi[fasi.length - 1] !== k) fasi.push(k);
    // prima della fine del secondo tempo il telefono non deve conoscere un terzo tempo
    if (ora / 1000 < orario[1].da + orario[1].dur - 0.2 && st.nTempi > 2) spia = ora / 1000;
    if (st.fase === 'gioco' && st.coperto + 0.4 < st.r) buchi++;
    ultimo = st;
  }
  const eventiVisti = ultimo.reg.eventi.length;
  return { tempi: orario.length, totale: +totale.toFixed(1), fasi: fasi.join(' > '), spia, buchi, eventi: `${eventiVisti}/${g.reg.eventi.length}`, regie: ultimo.regie.length };
}
let fatti = { 2: 0, 4: 0, 5: 0 };
for (let i = 0; i < 40 && (fatti[2] < 1 || fatti[4] < 1 || fatti[5] < 1); i++) {
  const sq = [squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 78)];
  const n = giocaConOrdini(sq, 3000 + i, [], { supplementari: true }).regie.length;
  if (fatti[n]) continue; fatti[n]++;
  console.log(n === 2 ? 'finisce al 90' : n === 4 ? 'supplementari' : 'rigori', JSON.stringify(await guarda(sq, 3000 + i, { supplementari: true })));
}
console.log('campionato (non prolungabile)', JSON.stringify(await guarda([squadra('A', '4-3-3', 78), squadra('B', '4-4-2', 78)], 3001, {})));
