// ============================================================
//  PARTITA LIVE — IL RICEVITORE (nel telefono)
//
//  Chiede al server i pezzi della partita man mano che l'orologio avanza (public.partita_live_guarda) e tiene
//  pronto quello che serve a disegnare: il registro ricucito, la regia, e a che punto siamo.
//  L'orologio e' quello del server: a ogni risposta si misura di quanto sbaglia quello del telefono.
//
//    chiedi(daTm, daK) -> Promise della risposta di partita_live_guarda
//    orologio()        -> millisecondi (Date.now, o un orologio finto nelle prove)
// ============================================================

import { ricuci } from './flusso.js';

export function creaRicevitore(chiedi, orologio = () => Date.now()) {
  const pezzi = new Map();          // tm * 1000 + k -> pezzo
  let prossimo = [0, 0];            // il primo pezzo che manca
  let inizio = null, scarto = 0, tempi = null, giocatori = new Map(), squadre = null, statoServer = 'attesa';
  let frasi = [], arbitro = null, lato = null, presentazione = null;   // le frasi veloci dette da tutti e l'arbitro di chi guarda
  // orario: quando comincia e quanto dura ogni tempo, in secondi veri dal calcio d'inizio. Il server manda i due
  // tempi regolamentari e, solo quando ci si arriva, i supplementari e la serie dei rigori (prolungabile = la partita
  // puo' averli: eliminatorie). Senza orario (server di prima) valgono i due tempi di sempre.
  let orario = null, prolungabile = false;
  let cucito = null, sporco = true, inVolo = false, ultimaChiesta = -1e12, errore = null, spento = false;

  const ora = () => orologio() + scarto;

  async function chiama() {
    if (inVolo || spento) return;
    inVolo = true; ultimaChiesta = orologio();
    try {
      const prima = orologio();
      const x = await chiedi(prossimo[0], prossimo[1]);
      const dopo = orologio();
      errore = null;
      if (!x) return;
      statoServer = x.stato ?? statoServer;
      if (x.ora) scarto = Date.parse(x.ora) - (prima + dopo) / 2;
      if (x.inizio) inizio = Date.parse(x.inizio);
      if (x.tempi) tempi = x.tempi;
      if (Array.isArray(x.orario) && (!orario || x.orario.length >= orario.length)) orario = x.orario;
      if (x.prolungabile !== undefined) prolungabile = !!x.prolungabile;
      if (x.squadre) squadre = x.squadre;
      if (x.presentazione) presentazione = x.presentazione;
      if (x.frasi) frasi = x.frasi;
      if (x.arbitro !== undefined && (!arbitro || !x.arbitro || x.arbitro.il >= arbitro.il)) arbitro = x.arbitro;
      if (x.lato !== undefined) lato = x.lato;
      if (x.giocatori && !giocatori.size) giocatori = new Map(x.giocatori.map((g) => [g.id, g]));
      for (const z of x.pezzi ?? []) {
        pezzi.set(z.tm * 1000 + z.k, z); sporco = true;
        const dopoZ = [z.tm, z.k + 1];
        if (dopoZ[0] > prossimo[0] || (dopoZ[0] === prossimo[0] && dopoZ[1] > prossimo[1])) prossimo = dopoZ;
      }
      if (tempi) { const perTempo = Math.ceil(durata(prossimo[0]) / tempi.pezzo); if (prossimo[1] >= perTempo) prossimo = [prossimo[0] + 1, 0]; }
    } catch (e) { errore = e; } finally { inVolo = false; }
  }

  // i tempi conosciuti finora: [{ da, dur }]
  const tabella = () => orario ?? (tempi ? [{ da: 0, dur: tempi.tempo }, { da: tempi.tempo + tempi.intervallo, dur: tempi.tempo }] : []);
  const durata = (iTempo) => tabella()[iTempo]?.dur ?? tempi?.tempo ?? 150;

  // Dove siamo adesso, secondo l'orologio del server
  function quando() {
    if (inizio == null || !tempi) return { fase: statoServer === 'assente' ? 'assente' : 'attesa', iTempo: 0, r: 0, mancano: null };
    const s = (ora() - inizio) / 1000, T = tabella();
    if (s < 0) return { fase: 'attesa', iTempo: 0, r: 0, mancano: -s };
    for (let i = 0; i < T.length; i++) {
      if (s < T[i].da) return { fase: 'intervallo', iTempo: i - 1, r: T[i - 1].dur, mancano: T[i].da - s, verso: i };   // la pausa prima del tempo i
      if (s < T[i].da + T[i].dur) return { fase: 'gioco', iTempo: i, r: s - T[i].da };
    }
    const u = T.length - 1;
    // Finiti i tempi che si conoscono. Nelle eliminatorie puo' essercene un altro (supplementari, rigori): lo dice il
    // server appena questo finisce; nell'attesa, un attimo, non si dichiara finita la partita.
    if (prolungabile && statoServer !== 'finita') return { fase: 'verdetto', iTempo: u, r: T[u].dur, mancano: 0 };
    return { fase: 'fine', iTempo: u, r: T[u].dur };
  }

  // Da chiamare a ogni fotogramma: decide se e' ora di chiedere altri pezzi e ritorna lo stato da disegnare
  function stato() {
    const q = quando();
    // ogni quanto si chiede: spesso mentre si gioca (poco meno di un pezzo), di rado mentre si aspetta
    const passo = q.fase === 'gioco' ? (tempi ? tempi.pezzo * 750 : 1500) : q.fase === 'fine' && prossimo[0] >= tabella().length ? 1e12 : q.fase === 'verdetto' ? 500 : q.mancano != null && q.mancano < 8 ? 1000 : q.mancano != null && q.mancano < 50 && !presentazione ? 1500 : 3000;
    if (orologio() - ultimaChiesta >= passo) chiama();
    if (sporco) { cucito = ricuci([...pezzi.values()], giocatori); sporco = false; }
    // fin dove arrivano i pezzi del tempo in corso (in secondi veri): oltre non si puo' disegnare
    let coperto = 0;
    if (tempi) { let k = 0; while (pezzi.has(q.iTempo * 1000 + k)) k++; coperto = Math.min(durata(q.iTempo), k * tempi.pezzo); }
    return { ...q, durTempo: durata(q.iTempo), nTempi: tabella().length, reg: cucito?.reg ?? null, regie: cucito?.regie ?? null, coperto, squadre, giocatori, tempi, errore, inizio, frasi, arbitro, lato, presentazione, oraServer: ora() };
  }

  // dopo una frase il server risponde con l'arbitro aggiornato: lo si tiene subito, senza aspettare il giro dopo
  const usaArbitro = (a) => { if (a && (!arbitro || a.il >= arbitro.il)) arbitro = a; };
  return { stato, chiama, usaArbitro, spegni: () => { spento = true; } };
}
