// ============================================================
//  DALLA LIVE AL RISULTATO UFFICIALE — solo test
//  Gioca le partite vere di Serie F con la live, le traduce con risultatoUfficiale() e controlla che i conti tornino:
//  gol per blocco, marcatori, minuti, presenze, cambi, cartellini, infortuni.
//    N=10 node tools/validazione/prova-ufficiale-live.mjs
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, CFG } from '../../motore-live/motore.js';
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
import { risultatoUfficiale, cronacaUfficiale, dopoPartita } from '../../motore-live/ufficiale.js';
import { MODULI } from '../../engine/config.js';
const N = Number(process.env.N || 10);
const d = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const sq = (s) => ({ nome: s.nome, slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo], titolari: s.titolari, panchina: s.panchina, pilota: true });
const errori = new Map(); const err = (k) => errori.set(k, (errori.get(k) ?? 0) + 1);
let doppi = 0, n = 0, gol = 0, piaz = 0, assist = 0, inf = 0, gialli = 0, rossi = 0, cambi = 0;
const tipi = {};
for (const x of d) for (let k = 1; k <= N; k++) {
  const p = creaPartita(sq(x.casa), sq(x.ospite), { seme: x.id * 41 + k }); avanza(p); n++;
  const r = risultatoUfficiale(p);
  for (const [lato, g] of [['casa', r.golC], ['ospite', r.golO]]) {
    if (r.golPerBlocco.reduce((s, b) => s + b[lato], 0) !== g) err('gol per blocco diversi dal risultato');
    const az = r.marcatoriPerBlocco.reduce((s, b) => s + b[lato].length, 0), pz = r.piazzatiInPartita.filter((q) => q.lato === lato).length;
    if (az + pz !== g) err('marcatori diversi dal risultato');
    if (r.perGiocatore[lato].marcatoriIds.length !== g) err('elenco marcatori diverso dal risultato');
    const P = r.presenzePerBlocco[lato];
    if (P.length !== 6) err('blocchi diversi da sei');
    if (P[0].length < 11 || P[0].length > 13) err('nel primo blocco non sono fra undici e tredici');
    for (const b of P) if (b.length < 7 || b.length > 16) err('presenze di un blocco fuori misura');
    for (const [, m] of r.perGiocatore[lato].minuti) if (m > 100) err('minuti oltre 100');
    if (r.cambiInPartita.filter((c) => c.lato === lato).length > 5) err('piu\' di cinque cambi');
    const tiri = [...r.perGiocatore[lato].tiri.values()].reduce((a, b) => a + b, 0);
    if (tiri !== (lato === 'casa' ? r.statsCasa : r.statsOspite).tiri) err('tiri dei giocatori diversi da quelli di squadra');
  }
  // la cronaca con i minuti veri: stessi gol, stessi tiri, minuti e blocchi dentro i novanta
  const C = cronacaUfficiale(p, [1, 2]);
  if (C.filter((e) => e.tipo === 'gol' && e.lato === 'casa').length !== r.golC || C.filter((e) => e.tipo === 'gol' && e.lato === 'ospite').length !== r.golO) err('gol della cronaca diversi dal risultato');
  if (C.some((e) => e.minuto < 1 || e.minuto > 90 || e.blocco < 1 || e.blocco > 6)) err('minuto o blocco della cronaca fuori dai novanta');
  if (C.filter((e) => e.tipo.startsWith('tiro') || e.tipo === 'gol').length !== r.statsCasa.tiri + r.statsOspite.tiri) err('tiri della cronaca diversi dalle statistiche');
  if (C.filter((e) => e.tipo === 'infortunio').length !== r.infortuniInPartita.length) err('infortuni della cronaca diversi');
  const D = dopoPartita(p);
  for (const [, x] of D) if (x.consumo < 0 || x.consumo > 75 || (x.giornateFuori && (x.giornateFuori < 1 || x.giornateFuori > 15))) err('dopo partita fuori misura');
  if ([...D.values()].filter((x) => x.giornateFuori > 0).length !== r.infortuniInPartita.length) err('infortunati del dopo partita diversi');
  gol += r.golC + r.golO; piaz += r.piazzatiInPartita.length; inf += r.infortuniInPartita.length; cambi += r.cambiInPartita.length;
  assist += r.golMinuti.filter((g) => g.assist).length;
  for (const q of r.piazzatiInPartita) tipi[q.tipo] = (tipi[q.tipo] ?? 0) + 1;
  for (const c of r.cartelliniInPartita) { if (c.tipo === 'giallo') gialli++; else { rossi++; gialli += c.tipo === 'doppio_giallo' ? 2 : 0; if (c.tipo === 'doppio_giallo') doppi++; } }
  for (const i of r.infortuniInPartita) if (!i.entra && p.sq[i.lato === 'casa' ? 0 : 1].cambi < 5 && p.sq[i.lato === 'casa' ? 0 : 1].panchina.length > 2) err('infortunio senza cambio pur avendo cambi e riserve');
}
console.log(`\n  ${n} partite tradotte. A partita: gol ${(gol / n).toFixed(2)} (da piazzato ${(piaz / n).toFixed(2)}: ${JSON.stringify(tipi)}), con assist ${(100 * assist / gol).toFixed(0)}%,`);
console.log(`  gialli ${(gialli / n).toFixed(2)}, espulsioni ${(rossi / n).toFixed(3)} (per doppio giallo ${(doppi / n).toFixed(3)}), cambi ${(cambi / n).toFixed(1)}, infortuni ${(inf / n).toFixed(2)}`);
console.log(errori.size ? '\n  ERRORI:\n' + [...errori].map(([k, v]) => `   ${v} volte: ${k}`).join('\n') : '\n  tutto a posto: i conti tornano in ogni partita');
