// Pagina di prova della DIRETTA VERA: stesso campo, ma la partita arriva a pezzi da un "server" finto che gira
// dentro la pagina e fa esattamente quello che fa public.partita_live_guarda (stessi tempi, stesso orizzonte).
// Serve a provare ricevitore e diretta senza database.  ?fra=4 secondi al calcio d'inizio, oppure ?da=200 per
// entrare a partita cominciata da 200 secondi.
import { avviaDiretta } from '../diretta.js';
import { creaRicevitore } from '../ricevitore.js';
import { giocaConOrdini, taglia, fotografia, pezziPerTempo, FLUSSO } from '../flusso.js';
import { REGIA } from '../regia.js';
import { FRASI_PROVA, carattereDi, nuovoStato, avanza as avanzaArbitro, diFrase } from '../arbitro.js';

const dati = JSON.parse(document.getElementById('dati').textContent);
const par = new URLSearchParams(location.search);
// ?tele=1: la telecronaca a due voci (telecronaca.js) coi file veri del bucket: le squadre di prova si fingono
// Pro Secco e Detroit Pigeons e i giocatori prendono i nomi di giocatori veri della Serie F (solo per sentirli)
const TELE = par.get('tele') === '1';
const PID_PROVA = [17, 175, 5462, 4871, 713, 5532, 1137, 1192, 1426, 2082, 2477, 2114, 2919, 6347, 2825, 6299, 2874, 3218, 6282, 3950, 2741, 4195, 5288, 3406, 4353, 13, 2702, 4648, 109, 1611, 5752, 5556, 750, 1104, 5463, 1986, 1799, 2996, 3314, 1202];
if (TELE) { let k = 0; for (const s of dati.squadre) for (const t of [...s.titolari, ...(s.panchina ?? [])]) t.pid = PID_PROVA[k++ % PID_PROVA.length]; }
const squadreMotore = dati.squadre.map((s) => ({ ...s, pilota: true })), seme = Number(par.get('seme')) || 7;
let g = giocaConOrdini(squadreMotore, seme), pezzi = taglia(g);
const ordini = [];
const tempi = { pezzo: FLUSSO.PEZZO, orizzonte: FLUSSO.ORIZZONTE, tempo: REGIA.SEC_TEMPO, intervallo: FLUSSO.INTERVALLO };
const inizio = Date.now() + (par.has('da') ? -Number(par.get('da')) : Number(par.get('fra')) || 4) * 1000;
const iso = (ms) => new Date(ms).toISOString();
let chiamate = 0;
// l'intro (?fra=45 per vederla tutta): la presentazione come la manda il server, i dati come li prepara l'app
const presentazione = { squadre: dati.squadre.map((s) => ({ modulo: s.modulo ?? null, undici: s.titolari.map((t, k) => ({ id: t.id, pid: t.pid ?? null, nome: t.nome, slot: s.slots[k], ovr: t.ovr, numero: k + 1, foto: null })) })) };
const finta = (i) => [0, 1, 2, 3, 4, 5, 6].map((k) => ({ id: k === 2 ? i : 100 + k + i * 10, nome: k === 2 ? dati.squadre[i].nome : `Squadra ${k + 1}`, sigla: k === 2 ? dati.squadre[i].sigla : `SQ${k + 1}`, stemma: k === 2 ? dati.stemmi[i] : null, posizione: k + 3 + i * 4, punti: 30 - k * 3 - i * 5, giocate: 12 }));
const intro = { marchio: dati.stemmi[0], conferenze: par.get('conf') ? [{ nome: 'Eastern Conference', logo: dati.stemmi[0] }, { nome: 'Western Conference', logo: dati.stemmi[1] }] : [null, null], squadre: dati.squadre.map((s, i) => ({ nome: s.nome, sigla: s.sigla, stemma: dati.stemmi[i] })), titolo: 'Giornata 13', sotto: 'Serie F', stadio: { nome: 'Stadio delle prove' },
  classifiche: [finta(0), finta(1)], idSquadre: TELE ? [330, 316] : [0, 1], foto: () => '' };
// frasi e arbitro, come sul server (partita-live, azione 'frase'); ?avversario=N: l'altro allenatore dice una frase ogni N secondi
const frasiDette = [], arbitro = [null, null];
if (par.get('avversario')) setInterval(() => { frasiDette.push({ lato: 1, ...FRASI_PROVA[1], il: Date.now() }); }, Number(par.get('avversario')) * 1000);
async function chiedi(daTm, daK) {
  chiamate++;
  await new Promise((r) => setTimeout(r, 120));   // la rete
  const passati = (Date.now() - inizio) / 1000;
  if (passati < -tempi.orizzonte) return { stato: 'attesa', inizio: iso(inizio), ora: iso(Date.now()), tempi, intro: 60, presentazione: passati >= -45 ? presentazione : null };
  return {
    stato: passati >= 2 * tempi.tempo + tempi.intervallo ? 'finita' : 'in_corso', inizio: iso(inizio), ora: iso(Date.now()), tempi,
    giocatori: [...g.reg.giocatori.values()], squadre: dati.squadre.map((s) => ({ nome: s.nome, sigla: s.sigla })),
    lato: 0, frasi: frasiDette.slice(-6), arbitro: arbitro[0],
    pezzi: pezzi.filter((z) => (z.tm > daTm || (z.tm === daTm && z.k >= daK)) && z.tm * (tempi.tempo + tempi.intervallo) + z.k * tempi.pezzo <= passati + tempi.orizzonte),
  };
}
// il "server" degli ordini: le stesse regole della funzione partita-live (vale dal primo pezzo non ancora consegnato)
function adesso() {
  const s = (Date.now() - inizio) / 1000, T = tempi.tempo, I = tempi.intervallo;
  if (s < 0) return { s, dove: 'attesa', tm: 0, r: 0 };
  if (s < T) return { s, dove: 'gioco', tm: 0, r: s };
  if (s < T + I) return { s, dove: 'intervallo', tm: 0, r: T };
  if (s < 2 * T + I) return { s, dove: 'gioco', tm: 1, r: s - T - I };
  return { s, dove: 'fine', tm: 1, r: T };
}
const comandi = {
  lato: 0,
  async frase(indice) {
    await new Promise((r) => setTimeout(r, 150));
    const ms = Date.now(), carattere = carattereDi(seme), prima = arbitro[0] ?? nuovoStato(ms), era = !!prima.espulso;
    let stato = avanzaArbitro(prima, ms), detta = null, giallo = false;
    if (indice != null && !stato.espulso) {
      const r = diFrase(prima, FRASI_PROVA[indice], carattere, ms);
      if (r.rifiuto) return { ok: false, errore: r.rifiuto };
      stato = r.stato; giallo = !!r.giallo; detta = { lato: 0, ...FRASI_PROVA[indice], il: ms }; frasiDette.push(detta);
    }
    arbitro[0] = { ...stato, carattere };
    if (stato.espulso && !era) { await comandi.ordina({ tipo: 'pilota', attivo: true }); window.__espulsi = (window.__espulsi ?? 0) + 1; }
    return { ok: true, arbitro: arbitro[0], frase: detta, giallo, espulso: stato.espulso };
  },
  async stato() { await new Promise((r) => setTimeout(r, 150)); const o = adesso(); const f = fotografia(squadreMotore, seme, ordini, o.tm, o.r, o.dove); const u = ordini.filter((x) => x.ordine.tipo === 'pilota').pop(); if (u) f.sq[0].pilota = !!u.ordine.attivo; return { ...f, lato: 0, dove: o.dove }; },
  async ordina(ordine) {
    await new Promise((r) => setTimeout(r, 200));
    const o = adesso(), n = pezziPerTempo();
    if (o.dove === 'attesa' || o.dove === 'fine') return { ok: false, errore: 'Non si puo\' adesso.' };
    const k0 = Math.floor((o.s + tempi.orizzonte) / tempi.pezzo) + 1, r2 = o.s - tempi.tempo - tempi.intervallo;
    const da = k0 < n ? { tm: 0, k: k0 } : { tm: 1, k: r2 + tempi.orizzonte < 0 ? 0 : Math.floor((r2 + tempi.orizzonte) / tempi.pezzo) + 1 };
    if (da.k >= n) return { ok: false, errore: 'Troppo tardi.' };
    const guidaIlSecondo = !(ordini.filter((x) => x.ordine.tipo === 'pilota').pop()?.ordine.attivo === false);
    if (ordine.tipo !== 'pilota' && guidaIlSecondo) ordini.push({ ...da, lato: 0, ordine: { tipo: 'pilota', attivo: false } });
    ordini.push({ ...da, lato: 0, ordine });
    g = giocaConOrdini(squadreMotore, seme, ordini);
    const prima = (z) => z.tm < da.tm || (z.tm === da.tm && z.k < da.k);
    pezzi = [...pezzi.filter(prima), ...taglia(g, da)];
    window.__ordini = (window.__ordini ?? 0) + 1;
    return { ok: true, vale_da: da, fra_secondi: da.tm * (tempi.tempo + tempi.intervallo) + da.k * tempi.pezzo - o.s };
  },
};
const diretta = avviaDiretta(document.getElementById('diretta'), dati.squadre, dati.stemmi, dati.foto, dati.sfondi ?? [], dati.suoni ?? {}, dati.loghi ?? [], [], FRASI_PROVA, { intro, ricevitore: creaRicevitore(chiedi), comandi,
  ...(TELE ? { audioAcceso: true, telecronaca: { base: 'https://db.specialonegame.com/storage/v1/object/public/telecronaca/' } } : {}) });
// per le prove automatiche
window.__diretta = diretta; window.__vero = { get gol() { return g.p.gol; }, get cambiCasa() { return g.p.sq[0].cambi; }, get mentalita() { return g.p.sq[0].tattica.mentalita; },  chiamate: () => chiamate, pezzi: pezzi.length };
