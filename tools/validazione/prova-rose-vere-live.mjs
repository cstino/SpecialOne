// ============================================================
//  IL MOTORE DELLA LIVE SULLE ROSE VERE — solo test
//
//  Il banco che fa fede per i gol (deciso il 13/11/2026): le squadre finte di prova-motore-live.mjs sono piu'
//  equilibrate di quelle che gli allenatori schierano davvero (in Serie F i centrocampisti hanno 5-6 punti in meno
//  di pressione e contrasto, gli attaccanti sono piu' forti), e su quelle vere si segnava un gol in piu' a partita.
//  Qui si rigiocano le partite gia' giocate, con le formazioni salvate, e si confronta col motore di oggi.
//
//    rose-serie-f.json   84 partite della Season 3 di Serie F (giornate 1-6), estratte in sola lettura il 13/11/2026
//    rose-legabot.json   56 partite di LegaBot (rose deboli e disuguali): gol veri 3,75, casa 46%
//
//  node tools/validazione/prova-rose-vere-live.mjs            N=30 ripetizioni per partita
//  FILE=rose-legabot.json N=20 CFG='{"P_TIRO":1.3}' node ...
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza, riepilogo, CFG } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';

if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
const N = Number(process.env.N || 30);
const d = JSON.parse(readFileSync(new URL('./' + (process.env.FILE || 'rose-serie-f.json'), import.meta.url)));
const LINEA = { bassa: -1, media: 0, alta: 1 };
const sq = (s) => ({ nome: s.nome, sigla: s.sigla ?? 'XXX', slots: s.disposizione?.length === 11 ? s.disposizione : MODULI[s.modulo], titolari: s.titolari, panchina: s.panchina,
  tattica: { linea: LINEA[s.linea ?? 'media'] ?? 0 }, ruoli: s.ruoli?.length === 11 ? s.ruoli : null, compiti: s.compiti?.length === 11 ? s.compiti : null, pilota: true });
const para = (g) => (g.a.gk_diving + g.a.gk_handling + g.a.gk_reflexes + g.a.gk_positioning) / 4;

const v = { g: 0, c: 0, p: 0 }, l = { g: 0, c: 0, p: 0, n: 0, tiri: 0, ip: 0, zero: 0, otto: 0, g2: 0 }, B = {};
for (const x of d) {
  const a = sq(x.casa), b = sq(x.ospite);
  v.g += x.vero[0] + x.vero[1]; v.c += x.vero[0] > x.vero[1]; v.p += x.vero[0] === x.vero[1];
  for (let seme = 1; seme <= N; seme++) {
    const p = creaPartita(a, b, { seme: x.id * 31 + seme }); avanza(p);
    const r = riepilogo(p), tot = r.gol[0] + r.gol[1];
    l.n++; l.g += tot; l.g2 += tot * tot; l.c += r.gol[0] > r.gol[1]; l.p += r.gol[0] === r.gol[1]; l.zero += tot === 0; l.otto += tot >= 8;
    l.tiri += r.squadre[0].tiri + r.squadre[1].tiri; l.ip += r.squadre[0].inPorta + r.squadre[1].inPorta;
    for (const [dif, i] of [[a, 1], [b, 0]]) { const k = Math.floor(para(dif.titolari[dif.slots.indexOf('GK')]) / 5) * 5; const y = B[k] ??= { n: 0, sub: 0, ip: 0 }; y.n++; y.sub += r.gol[i]; y.ip += r.squadre[i].inPorta; }
  }
}
const pc = (a, b) => (100 * a / b).toFixed(1) + '%';
console.log(`\n  ${d.length} partite vere, ${N} ripetizioni l'una\n`);
console.log(`  motore di oggi   gol ${(v.g / d.length).toFixed(2)}   casa ${pc(v.c, d.length)}   pari ${pc(v.p, d.length)}`);
console.log(`  motore live      gol ${(l.g / l.n).toFixed(2)}   casa ${pc(l.c, l.n)}   pari ${pc(l.p, l.n)}   tiri ${(l.tiri / l.n / 2).toFixed(1)} e in porta ${(l.ip / l.n / 2).toFixed(1)} per squadra   0-0 ${pc(l.zero, l.n)}   8+ gol ${pc(l.otto, l.n)}   varianza ${(l.g2 / l.n - (l.g / l.n) ** 2).toFixed(2)}`);
console.log('\n  gol per tiro in porta, per bravura del portiere (media delle doti di parata)');
for (const k of Object.keys(B).sort((a, b) => a - b)) console.log(`    ${k}-${+k + 4}   ${(B[k].sub / B[k].ip).toFixed(3)}   (${B[k].n / N} squadre-partita)`);
console.log();
