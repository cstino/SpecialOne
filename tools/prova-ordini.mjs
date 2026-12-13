// Ricalcolo con gli ordini: la partita si rigioca da capo con lo stesso seme e gli stessi ordini. Controlla che
// (1) quello che e' successo prima dell'ordine resti identico, (2) il seguito cambi, (3) quanto tempo ci vuole.
import { readFileSync } from 'node:fs';
const R = '/Users/cristianobraccili/SpecialOne-s4/';
const { creaPartita, ordina } = await import(R + 'motore-live/motore.js');
const { MODULI } = await import(R + 'engine/config.js');
const { creaRegistro, registraAzione } = await import(R + 'campo-live/registro.js');
const dati = JSON.parse(readFileSync(R + 'motore-live/dati/squadre-prova.json'));
const sq = dati.map((s, i) => ({ ...s, slots: s.disposizione ?? MODULI[s.modulo], ...(i === 0 ? { pilota: false } : {}) }));
function gioca(seme, ordini, finoTempo = 1) {
  const p = creaPartita(sq[0], sq[1], { seme }), reg = creaRegistro(p); let k = 0;
  const coda = [...ordini].sort((a, b) => a.t - b.t), applica = () => { while (k < coda.length && coda[k].t <= p.t) { ordina(p, coda[k].lato, coda[k].ordine); k++; } };
  for (let tm = 0; tm <= finoTempo; tm++) { const n = reg.tempi.length; let va = true; while (va && reg.tempi.length === n) { applica(); va = registraAzione(reg); } }
  reg.effetti.sort((a, b) => a.t0 - b.t0);
  return { p, reg };
}
const firma = (e) => JSON.stringify(e);
let peggio = 0, cambiati = 0, prove = 0, cambiFatti = 0;
for (let seme = 1; seme <= 40; seme++) {
  const t0 = performance.now(); const base = gioca(seme, []); peggio = Math.max(peggio, performance.now() - t0);
  const tOrd = 900 + seme * 37;
  const esce = base.p.sq[0].inCampo.concat(base.p.sq[0].usciti).find((g) => g.rep !== 'GK').id, entra = sq[0].panchina.find((g) => g.posizioni[0] !== 'GK').id;
  for (const ordine of [{ tipo: 'tattica', mentalita: 2, pressing: 1, linea: 1 }, { tipo: 'cambio', esce: sq[0].titolari[9].id, entra }]) {
    const nuovo = gioca(seme, [{ t: tOrd, lato: 0, ordine }]); prove++;
    const prima = (r) => r.reg.eventi.filter((e) => e.t <= tOrd).map(firma), ef = (r) => r.reg.effetti.filter((e) => e.t0 <= tOrd).map(firma);
    const a = prima(base), b = prima(nuovo), c = ef(base), d = ef(nuovo);
    if (a.length !== b.length || a.some((x, i) => x !== b[i]) || c.length !== d.length || c.some((x, i) => x !== d[i])) console.log('PASSATO DIVERSO seme', seme, ordine.tipo, a.length, b.length, c.length, d.length);
    const dopo = (r) => r.reg.eventi.filter((e) => e.t > tOrd).map(firma).join('');
    if (dopo(base) !== dopo(nuovo)) cambiati++;
    if (ordine.tipo === 'cambio' && nuovo.reg.eventi.some((e) => e.tipo === 'cambio' && e.l === 0 && e.t > tOrd)) cambiFatti++;
  }
}
console.log(`prove ${prove}: passato identico in tutte (nessuna riga sopra = ok) | seguito cambiato in ${cambiati} | cambi entrati ${cambiFatti} su 40 | tempo peggiore per rigiocare una partita intera ${peggio.toFixed(0)} ms`);
