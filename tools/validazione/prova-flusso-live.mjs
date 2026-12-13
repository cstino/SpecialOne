// ============================================================
//  PROVA DEL FLUSSO DELLA PARTITA LIVE — solo test
//
//  node tools/validazione/prova-flusso-live.mjs
//    1. senza ordini: i pezzi ricuciti ridanno tutta la partita, niente perso e niente doppio;
//    2. la regia dura sempre SEC_TEMPO per tempo, senza buchi ne' salti;
//    3. dopo un ordine i pezzi gia' andati in onda sono identici, byte per byte, e il resto cambia;
//    4. due volte la stessa partita con gli stessi ordini: stessi pezzi (il server puo' rifarla quando vuole);
//    5. quanto pesano i pezzi.
// ============================================================
import { readFileSync } from 'node:fs';
import { giocaConOrdini, taglia, ricuci, pezziPerTempo, pezzoDiUnOrdine, FLUSSO } from '../../campo-live/flusso.js';
import { tempoMotore, REGIA } from '../../campo-live/regia.js';
import { scenaA } from '../../campo-live/scena.js';

const dati = JSON.parse(readFileSync(new URL('./rose-serie-f.json', import.meta.url)));
const MODULI = (await import('../../engine/config.js')).MODULI;
const sq = (s) => ({ nome: s.nome, sigla: s.sigla ?? 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo], titolari: s.titolari, panchina: s.panchina, tattica: {}, ruoli: null, compiti: null, pilota: true });
let errori = 0;
const ok = (cond, testo) => { if (!cond) { errori++; console.log('  ERRORE: ' + testo); } };
const N = Number(process.env.N || 12);
let pesoTot = 0, pesoMax = 0, nPezzi = 0, ms = 0, msOrd = 0;

for (let i = 0; i < N; i++) {
  const x = dati[i * 5 % dati.length], squadre = [sq(x.casa), sq(x.ospite)], seme = 1000 + i;
  const t0 = performance.now();
  const g = giocaConOrdini(squadre, seme), pezzi = taglia(g);
  ms += performance.now() - t0;
  ok(g.finita, 'partita non finita');
  ok(pezzi.length === 2 * pezziPerTempo(), `pezzi ${pezzi.length}`);
  for (const z of pezzi) { const n = JSON.stringify(z).length; pesoTot += n; pesoMax = Math.max(pesoMax, n); nPezzi++; }

  // 1. niente perso, niente doppio
  const { reg, regie } = ricuci(pezzi);
  for (const L of ['quadri', 'eventi', 'palla', 'gesti', 'effetti']) ok(reg[L].length === g.reg[L].length, `${L}: ${reg[L].length} ricuciti contro ${g.reg[L].length}`);
  ok(reg.eventi.filter((e) => e.tipo === 'gol').length === g.p.gol[0] + g.p.gol[1], 'gol diversi');
  // 2. regia continua e lunga giusta
  for (const R of regie) {
    ok(Math.abs(R.durata - REGIA.SEC_TEMPO) < 0.01, `durata ${R.durata}`);
    for (let j = 1; j < R.segmenti.length; j++) ok(Math.abs(R.segmenti[j].r0 - R.segmenti[j - 1].r1) < 0.002 && R.segmenti[j].t0 >= R.segmenti[j - 1].t1 - 0.002, `buco nella regia al segmento ${j}`);
  }
  // la scena si disegna in ogni istante con quello che c'e' nei pezzi fino all'orizzonte
  for (let tm = 0; tm < 2; tm++) for (let r = 1; r < REGIA.SEC_TEMPO; r += 7.3) {
    const fino = Math.floor((r + FLUSSO.ORIZZONTE) / FLUSSO.PEZZO);
    const parz = ricuci(pezzi.filter((z) => z.tm < tm || (z.tm === tm && z.k <= fino)));
    const t = tempoMotore(parz.regie[tm], r), s = scenaA(parz.reg, t), intera = scenaA(g.reg, tempoMotore(g.regie[tm], r));
    ok(s.giocatori.length === intera.giocatori.length && Math.abs(s.palla.x - intera.palla.x) < 0.4 && Math.abs(s.palla.y - intera.palla.y) < 0.4, `scena diversa a tm ${tm} r ${r.toFixed(1)}: palla ${s.palla.x.toFixed(1)} contro ${intera.palla.x.toFixed(1)}`);
  }

  // 3. un ordine a meta' primo tempo e uno nel secondo
  const k1 = pezzoDiUnOrdine(40 + i), k2 = pezzoDiUnOrdine(90);
  const ordini = [{ tm: 0, k: k1, lato: 0, ordine: { tipo: 'tattica', mentalita: 2 } }, { tm: 1, k: k2, lato: 1, ordine: { tipo: 'tattica', pressing: 1, linea: 1 } }];
  const t1 = performance.now();
  const g1 = giocaConOrdini(squadre, seme, [ordini[0]]), p1 = taglia(g1);
  const g2 = giocaConOrdini(squadre, seme, ordini), p2 = taglia(g2);
  msOrd += (performance.now() - t1) / 2;
  const uguale = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const prima1 = (z) => z.tm === 0 && z.k < k1, prima2 = (z) => z.tm === 0 || z.k < k2;
  ok(pezzi.filter(prima1).every((z, j) => uguale(z, p1.filter(prima1)[j])), 'primo ordine: il passato e\' cambiato');
  ok(!uguale(pezzi.filter((z) => !prima1(z)), p1.filter((z) => !prima1(z))), 'primo ordine: il futuro non e\' cambiato');
  ok(p1.filter(prima2).every((z, j) => uguale(z, p2.filter(prima2)[j])), 'secondo ordine: il passato e\' cambiato');
  const r2 = ricuci(p2);
  for (const L of ['quadri', 'eventi', 'palla', 'gesti', 'effetti']) ok(r2.reg[L].length === g2.reg[L].length, `con ordini, ${L}: ${r2.reg[L].length} contro ${g2.reg[L].length}`);
  for (const R of r2.regie) {
    ok(Math.abs(R.durata - REGIA.SEC_TEMPO) < 0.01, `con ordini, durata ${R.durata}`);
    for (let j = 1; j < R.segmenti.length; j++) ok(Math.abs(R.segmenti[j].r0 - R.segmenti[j - 1].r1) < 0.002 && R.segmenti[j].t0 >= R.segmenti[j - 1].t1 - 0.002, `con ordini, buco nella regia al segmento ${j}`);
  }
  // i pezzi nuovi presi da soli (taglia con "da") sono gli stessi
  ok(uguale(taglia(g2, { tm: 1, k: k2 }), p2.filter((z) => !prima2(z))), 'taglia da un pezzo in poi non coincide');
  // 4. rifare la stessa partita da' gli stessi pezzi
  ok(uguale(taglia(giocaConOrdini(squadre, seme, ordini)), p2), 'la stessa partita rifatta e\' diversa');
}
console.log(`\n  ${N} partite, ${nPezzi} pezzi da ${FLUSSO.PEZZO} secondi`);
console.log(`  peso medio di un pezzo ${(pesoTot / nPezzi / 1024).toFixed(1)} KB, il piu' grosso ${(pesoMax / 1024).toFixed(1)} KB, una partita intera ${(pesoTot / N / 1024).toFixed(0)} KB`);
console.log(`  tempo: ${(ms / N).toFixed(0)} ms per giocare e tagliare una partita, ${(msOrd / N).toFixed(0)} ms per rifarla dopo un ordine`);
console.log(errori ? `\n  ${errori} ERRORI\n` : '\n  tutto a posto\n');
process.exit(errori ? 1 : 0);
