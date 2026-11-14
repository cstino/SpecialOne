// Pagina di prova della DIRETTA VERA: stesso campo, ma la partita arriva a pezzi da un "server" finto che gira
// dentro la pagina e fa esattamente quello che fa public.partita_live_guarda (stessi tempi, stesso orizzonte).
// Serve a provare ricevitore e diretta senza database.  ?fra=4 secondi al calcio d'inizio, oppure ?da=200 per
// entrare a partita cominciata da 200 secondi.
import { avviaDiretta } from '../diretta.js';
import { creaRicevitore } from '../ricevitore.js';
import { giocaConOrdini, taglia, FLUSSO } from '../flusso.js';
import { REGIA } from '../regia.js';

const dati = JSON.parse(document.getElementById('dati').textContent);
const par = new URLSearchParams(location.search);
const g = giocaConOrdini(dati.squadre.map((s) => ({ ...s, pilota: true })), Number(par.get('seme')) || 7), pezzi = taglia(g);
const tempi = { pezzo: FLUSSO.PEZZO, orizzonte: FLUSSO.ORIZZONTE, tempo: REGIA.SEC_TEMPO, intervallo: FLUSSO.INTERVALLO };
const inizio = Date.now() + (par.has('da') ? -Number(par.get('da')) : Number(par.get('fra')) || 4) * 1000;
const iso = (ms) => new Date(ms).toISOString();
let chiamate = 0;
async function chiedi(daTm, daK) {
  chiamate++;
  await new Promise((r) => setTimeout(r, 120));   // la rete
  const passati = (Date.now() - inizio) / 1000;
  if (passati < -tempi.orizzonte) return { stato: 'attesa', inizio: iso(inizio), ora: iso(Date.now()), tempi };
  return {
    stato: passati >= 2 * tempi.tempo + tempi.intervallo ? 'finita' : 'in_corso', inizio: iso(inizio), ora: iso(Date.now()), tempi,
    giocatori: [...g.reg.giocatori.values()], squadre: dati.squadre.map((s) => ({ nome: s.nome, sigla: s.sigla })),
    pezzi: pezzi.filter((z) => (z.tm > daTm || (z.tm === daTm && z.k >= daK)) && z.tm * (tempi.tempo + tempi.intervallo) + z.k * tempi.pezzo <= passati + tempi.orizzonte),
  };
}
const diretta = avviaDiretta(document.getElementById('diretta'), dati.squadre, dati.stemmi, dati.foto, dati.sfondi ?? [], dati.suoni ?? {}, dati.loghi ?? [], [], [], { ricevitore: creaRicevitore(chiedi) });
// per le prove automatiche
window.__diretta = diretta; window.__vero = { gol: g.p.gol, golPrimoTempo: g.reg.quadri.filter((q) => q.t <= g.reg.tempi[0].a).pop().gol, chiamate: () => chiamate, pezzi: pezzi.length };
