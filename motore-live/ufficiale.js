// ============================================================
//  DALLA LIVE AL RISULTATO UFFICIALE
//
//  Una partita live finita, tradotta nella forma che il motore di oggi (engine/engine.js, simulaPartita) restituisce
//  e che la simulazione ufficiale sa registrare: risultato, statistiche, marcatori, cambi, cartellini, infortuni.
//  E' il ponte che serve perche' la partita che si guarda sia anche quella che va in classifica (Season 4).
//
//  I «blocchi» sono quelli del motore di oggi: sei da quindici minuti.
//  Manca ancora, e va fatto a parte: il rendimento per le pagelle (engine/rendimento.js) e la durata degli infortuni.
// ============================================================
import { riepilogo } from './motore.js';
import { minutoDiTempo } from './base.js';

// sei blocchi da quindici minuti; con i supplementari diventano otto (91'-105' e 106'-120')
const BLOCCHI = 6, BLOCCHI_SUPPL = 8;
const LATO = ['casa', 'ospite'];
const minutoDi = (e) => minutoDiTempo(e.tm, e.s);
// il recupero resta nel blocco del suo tempo: il 45'+3 e' ancora il terzo blocco, il 90'+4 il sesto
const bloccoDi = (e) => (e.tm <= 2 ? Math.min(e.tm * 3, Math.floor((minutoDi(e) - 1) / 15) + 1) : e.tm === 3 ? 7 : 8);

export function risultatoUfficiale(p) {
  if (!p.finita) throw new Error('La partita non e\' finita.');
  const R = riepilogo(p);
  const nomi = new Map();
  for (const sq of p.sq) for (const g of [...sq.inCampo, ...sq.usciti, ...sq.panchina]) nomi.set(g.id, g.nome);

  const stat = (i) => { const s = R.squadre[i];
    return { gol: p.gol[i], tiri: s.tiri, inPorta: s.inPorta, passaggiT: s.passT, passaggiR: s.passR, passaggiPct: s.passT ? s.passR / s.passT : 0,
      contrasti: s.contrasti, dribbling: s.dribT, possesso: s.possesso,
      // in piu' rispetto al motore di oggi: la live le misura davvero
      angoli: s.angoli, falli: s.falli, fuorigioco: s.fuorigioco, parate: s.parate, cross: s.cross, intercetti: s.intercetti, dribblingRiusciti: s.dribR }; };

  const nBlocchi = p.gol90 ? BLOCCHI_SUPPL : BLOCCHI;
  const golPerBlocco = Array.from({ length: nBlocchi }, (_, b) => ({ blocco: b + 1, casa: 0, ospite: 0 }));
  const marcatoriPerBlocco = Array.from({ length: nBlocchi }, (_, b) => ({ blocco: b + 1, casa: [], ospite: [] }));
  const piazzatiInPartita = [], cartelliniInPartita = [], cambiInPartita = [], infortuniInPartita = [];
  const golMinuti = [];

  // l'ultima palla ferma battuta: se il gol arriva entro pochi secondi, e' un gol da piazzato
  let fermo = null, infortunato = null;
  for (const e of p.eventi) {
    if (e.tm >= 5) continue;   // la serie dei rigori non e' partita giocata: va a parte, qui sotto
    const lato = LATO[e.l], b = e.tm ? bloccoDi(e) : 1;
    if (e.tipo === 'rigore') fermo = { tipo: 'rigore', t: e.t, l: e.l, chi: e.g };
    else if (e.tipo === 'tiro' && e.pz) fermo = { tipo: 'punizione_corta', t: e.t, l: e.l, chi: e.g };
    else if (e.tipo === 'angolo') fermo = { tipo: (e.da?.[1] ?? 0) < 34 ? 'angolo_sx' : 'angolo_dx', t: e.t, l: e.l, chi: e.g };
    else if (e.tipo === 'punizione_cross') fermo = { tipo: 'punizione_lunga', t: e.t, l: e.l, chi: e.g };
    else if (e.tipo === 'gol') {
      golPerBlocco[b - 1][lato]++;
      golMinuti.push({ lato, minuto: minutoDi(e), marcatore: e.g, assist: e.assist ?? null });
      if (fermo && fermo.l === e.l && e.t - fermo.t < 8) {
        piazzatiInPartita.push({ lato, blocco: b, marcatore: e.g, tipo: fermo.tipo, battitore: fermo.tipo.startsWith('angolo') || fermo.tipo === 'punizione_lunga' ? fermo.chi ?? null : null });
      } else marcatoriPerBlocco[b - 1][lato].push({ marcatore: e.g, assist: e.assist ?? null });
      fermo = null;
    }
    else if (e.tipo === 'giallo') cartelliniInPartita.push({ lato, blocco: b, giocatore: e.g, tipo: 'giallo' });
    else if (e.tipo === 'rosso') {
      // il secondo giallo ha gia' scritto il suo «giallo»: lo si trasforma in doppio giallo, come fa il motore di oggi
      if (e.doppio) { const u = cartelliniInPartita.findLast((c) => c.giocatore === e.g && c.tipo === 'giallo'); if (u) u.tipo = 'doppio_giallo'; }
      else cartelliniInPartita.push({ lato, blocco: b, giocatore: e.g, tipo: 'rosso_diretto' });
    }
    else if (e.tipo === 'infortunio') { infortunato = { id: e.g, t: e.t }; infortuniInPartita.push({ lato, blocco: b, esce: e.g, entra: null, contatto: !!e.contatto }); }
    else if (e.tipo === 'cambio') {
      const perInfortunio = infortunato && infortunato.id === e.g2 && e.t - infortunato.t < 90;
      if (perInfortunio) infortuniInPartita[infortuniInPartita.length - 1].entra = e.g;
      // i cambi fatti in una pausa (intervallo, prima dei supplementari, fra i due) stanno nel blocco appena finito, a sosta 0
      const inPausa = e.tm >= 2 && e.tm <= 4 && e.s === 0;
      cambiInPartita.push({ lato, blocco: inPausa ? (e.tm === 2 ? 3 : e.tm === 3 ? 6 : 7) : b, esce: e.g2, entra: e.g, motivo: perInfortunio ? 'infortunio' : 'stanchezza', sosta: inPausa ? 0 : 1, tardiva: false, minuto: minutoDi(e) });
    }
  }

  // chi era in campo in ogni blocco: chi ha giocato almeno un secondo di quei quindici minuti
  // i supplementari cominciano quando li fa cominciare il motore (dopo il recupero del secondo tempo)
  const via = (tempo) => p.eventi.find((e) => e.tipo === 'inizio' && e.tempo === tempo)?.t ?? Infinity;
  const fineGioco = p.eventi.find((e) => e.tipo === 'rigori_inizio')?.t ?? p.t;
  const bordi = (b) => (b < BLOCCHI ? [b * 900, b === BLOCCHI - 1 && p.gol90 ? via(3) : (b + 1) * 900] : b === 6 ? [via(3), via(4)] : [via(4), fineGioco + 1]);
  const presenze = (i) => Array.from({ length: nBlocchi }, (_, b) => {
    const [da, a] = bordi(b), sq = p.sq[i];
    return [...sq.inCampo, ...sq.usciti].filter((g) => g.entrato != null && g.entrato < a && (g.uscito ?? Infinity) > da).map((g) => g.id);
  });

  const perGiocatore = Object.fromEntries([0, 1].map((i) => { const G = R.squadre[i].giocatori;
    const mappa = (k) => new Map(G.filter((g) => g[k] > 0).map((g) => [g.id, g[k]]));
    const chi = golMinuti.filter((x) => x.lato === LATO[i]);
    return [LATO[i], { tiri: mappa('tiri'), passaggi: mappa('passT'), contrasti: mappa('contrasti'), dribbling: mappa('dribT'), minuti: mappa('minuti'),
      marcatori: chi.map((x) => nomi.get(x.marcatore)), marcatoriIds: chi.map((x) => x.marcatore),
      slot: new Map(G.filter((g) => g.slot).map((g) => [g.id, g.slot])),
      // in piu': la live sa anche questo
      assist: mappa('assist'), inPorta: mappa('inPorta'), passaggiRiusciti: mappa('passR'), dribblingRiusciti: mappa('dribR'), intercetti: mappa('intercetti'), falli: mappa('falli'), parate: mappa('parate'), passaggiChiave: mappa('chiave') }];
  }));

  return { golC: p.gol[0], golO: p.gol[1], statsCasa: stat(0), statsOspite: stat(1), perGiocatore, golPerBlocco, marcatoriPerBlocco,
    presenzePerBlocco: { casa: presenze(0), ospite: presenze(1) }, infortuniInPartita, cartelliniInPartita, cambiInPartita,
    portieriDiMovimento: [], piazzatiInPartita, golMinuti,
    // come il motore di oggi: il parziale dei 90' solo se i supplementari si sono giocati, e i rigori nella forma di
    // engine/rigori.js (golA = casa, golB = ospite; ogni tiro col suo lato «casa»/«ospite» e il numero della serie, cioe' della coppia di tiri)
    supplementari: !!p.gol90, golRegolamentari: p.gol90 ? { casa: p.gol90[0], ospite: p.gol90[1] } : null,
    rigori: p.rigori ? (() => { const quanti = [0, 0];
      const serie = p.serieRigori.map((x) => ({ numero: ++quanti[x.l], lato: x.l === 0 ? 'casa' : 'ospite', tiratoreId: x.g, tiratore: nomi.get(x.g) ?? '', segnato: x.esito === 'gol' }));
      return { golA: p.rigori[0], golB: p.rigori[1], vincitore: p.rigori[0] > p.rigori[1] ? 'A' : 'B', primaSquadra: p.serieRigori[0]?.l === 1 ? 'B' : 'A', serie, sorteggio: false }; })() : null };
}

// ------------------------------------------------------------
//  Dopo la partita: quanta condizione ha speso ognuno e per quante giornate sta fuori chi si e' fatto male.
//  Il consumo usa la formula del motore di oggi (engine: CONSUMO_BASE 10,5 e CONSUMO_MOD_STAMINA 4 ogni 15 minuti,
//  niente per il portiere), ma sui minuti giocati davvero e pesati per come si e' giocato: pressing alto, difesa
//  aggressiva e compiti dispendiosi costano di piu'. Il recupero fino alla giornata dopo (giocato +36, panchina +40,
//  tribuna +45) lo applica chi registra la partita, come oggi. La durata degli infortuni ha la stessa distribuzione
//  di oggi: 60% una o due giornate, 30% da tre a sei, 10% da otto a quindici.
// ------------------------------------------------------------
// peso: quanta parte dello sforzo in piu' (o in meno) rispetto al gioco normale finisce sulla condizione. Con 1 una
// difesa aggressiva costava il 30% in piu' a partita, troppo per quello che rende; con 0,5 costa circa il 15%.
// 18/12/2026, committente: la stamina era «insostenibile» (dopo 4 giornate interi undici sotto 75). Base 7,3 e stamina 2
// invece di 10,5 e 4: con il recupero di +30 una partita intera costa, netti, circa 3 punti con stamina 90, 6 con 65,
// 9 con 40. Nessuno resta sempre al massimo, ma basta un turnover di 3-4 giocatori a giornata (simulazione sui
// titolari veri della Serie F: squadra in campo intorno a 95, contro 43 di prima senza turnover).
export const CONSUMO = { base: 7.3, stamina: 2.0, peso: 0.5 };

// Turnover (15/12/2026, deciso col committente): i giocatori sembravano sempre in forma e si poteva schierare sempre
// lo stesso undici. Chi ha giocato recupera +27 fino alla giornata dopo (era +36 come nel motore vecchio; panchina +40 e
// tribuna +45 restano): chi gioca sempre cala di circa 15 punti a partita, chi ne gioca due su tre resta in piedi.
// In piu' l'affaticamento: dopo la partita qualcuno esce piu' stanco del normale (10-20 punti in meno), piu' facile
// per chi ha giocato tutta la partita, ha poca stamina, e' arrivato gia' stanco o ha superato i 30 anni. Nessuna
// notifica (committente, 15/12/2026): si vede dalla condizione in formazione.
// 17/12/2026, committente: «dobbiamo ridurre un po'». +30: chi gioca una partita intera (consumo medio 43) cala di
// circa 13 punti invece di 16; tre partite intere di fila portano a circa 61 invece di 52.
export const RECUPERO_GIOCATO = 30;
export const AFFATICAMENTO = { base: 0.09, min: 10, max: 20 };
// Gli anziani (committente, 15/12/2026): dai 36 anni una partita consuma il 12% in piu' per ogni anno (36: +12%, 38: +36%).
export const ETA_FATICA = { da: 36, perAnno: 0.12 };
const caricoEta = (eta) => (eta != null && eta >= ETA_FATICA.da ? 1 + ETA_FATICA.perAnno * (eta - ETA_FATICA.da + 1) : 1);

export function dopoPartita(p) {
  let stato = (p.semeInf ^ 0x9e3779b9) >>> 0;
  const rng = () => { stato = (stato * 1664525 + 1013904223) >>> 0; return stato / 4294967296; };
  const durata = () => { const r = rng(); return r < 0.60 ? 1 + Math.floor(rng() * 2) : r < 0.90 ? 3 + Math.floor(rng() * 4) : 8 + Math.floor(rng() * 8); };
  // un generatore a parte per gli affaticamenti, cosi' le durate degli infortuni restano quelle di prima
  let statoAff = (p.semeInf ^ 0x85ebca6b) >>> 0;
  const rngAff = () => { statoAff = (statoAff * 1664525 + 1013904223) >>> 0; return statoAff / 4294967296; };
  const out = new Map();
  for (let i = 0; i < 2; i++) {
    const sq = p.sq[i];
    for (const g of [...sq.inCampo, ...sq.usciti]) {
      const portiere = g.repNaturale === 'GK' && g.rep === 'GK';
      // i minuti giocati, riportati su una partita da novanta (il recupero non costa di piu'), e l'intensita' con cui li ha giocati
      const fineGioco = p.eventi.find((e) => e.tipo === 'rigori_inizio')?.t ?? p.t;
      const secondi = Math.max(0, Math.min(g.uscito ?? fineGioco, fineGioco) - g.entrato), blocchi = secondi / fineGioco * (p.gol90 ? 8 : 6);
      const intensita = secondi > 0 ? 1 + CONSUMO.peso * (g.sforzo / secondi - 1) : 1;
      let consumo = portiere ? 0 : blocchi * intensita * (CONSUMO.base - CONSUMO.stamina * ((g.a.stamina ?? 65) / 100)) * caricoEta(g.eta);
      const giornateFuori = g.infortunato ? durata() : 0;
      let affaticato = false;
      if (!portiere && !giornateFuori && secondi > 0) {
        const stamina = g.a.stamina ?? 65, cond = g.cond ?? 100, eta = g.eta ?? 26;
        const pAff = AFFATICAMENTO.base * Math.min(1, secondi / (fineGioco * 0.95))
          * (1 + (70 - stamina) / 50) * (1 + Math.max(0, 85 - cond) / 40) * (eta >= 30 ? 1 + (eta - 29) * 0.08 : 1);
        // reparto medico (18/12/2026): riduce della stessa percentuale la probabilita' e i punti persi
        const med = 1 - Math.min(50, sq.medicoAff ?? 0) / 100;
        if (rngAff() < pAff * med) { affaticato = true; consumo += (AFFATICAMENTO.min + Math.floor(rngAff() * (AFFATICAMENTO.max - AFFATICAMENTO.min + 1))) * med; }
      }
      out.set(g.id, { lato: LATO[i], giocato: true, consumo: Math.round(consumo * 10) / 10, giornateFuori, recupero: RECUPERO_GIOCATO, affaticato });
    }
    for (const g of sq.panchina) out.set(g.id, { lato: LATO[i], giocato: false, consumo: 0, giornateFuori: 0 });
  }
  return out;
}

// ------------------------------------------------------------
//  La cronaca, nella forma in cui la partita ufficiale la salva (matches.blocchi): gol, tiri, cartellini, cambi e
//  infortuni, con i minuti veri della live. teamId = [id squadra di casa, id squadra ospite].
// ------------------------------------------------------------
export function cronacaUfficiale(p, teamId) {
  const out = [];
  const base = (e, tipo) => ({ tipo, minuto: minutoDi(e), blocco: bloccoDi(e), lato: LATO[e.l], team_id: teamId[e.l] });
  let fermo = null, infortunio = null;
  for (const e of p.eventi) {
    if (e.tipo === 'rigore') {
      fermo = { tipo: 'rigore', t: e.t, l: e.l, chi: e.g };
      // il rigore sbagliato e' un tiro come gli altri
      if (e.esito === 'parata') out.push({ ...base(e, 'tiro_parato'), giocatore: e.g, rigore: true });
      else if (e.esito === 'fuori') out.push({ ...base(e, 'tiro_fuori'), giocatore: e.g, rigore: true });
    }
    else if (e.tipo === 'tiro' && e.pz) fermo = { tipo: 'punizione_corta', t: e.t, l: e.l, chi: e.g };
    else if (e.tipo === 'angolo') fermo = { tipo: (e.da?.[1] ?? 0) < 34 ? 'angolo_sx' : 'angolo_dx', t: e.t, l: e.l, chi: e.g };
    else if (e.tipo === 'punizione_cross') fermo = { tipo: 'punizione_lunga', t: e.t, l: e.l, chi: e.g };
    if (e.tipo === 'tiro') {
      if (e.esito === 'parata') out.push({ ...base(e, 'tiro_parato'), giocatore: e.g });
      else if (e.esito !== 'gol') out.push({ ...base(e, 'tiro_fuori'), giocatore: e.g });
    }
    else if (e.tipo === 'gol') {
      const g = { ...base(e, 'gol'), marcatore: e.g, assist: e.assist ?? null };
      if (fermo && fermo.l === e.l && e.t - fermo.t < 8) {
        g.piazzato = fermo.tipo;
        if ((fermo.tipo.startsWith('angolo') || fermo.tipo === 'punizione_lunga') && fermo.chi != null && fermo.chi !== e.g) g.assist = fermo.chi;
      }
      out.push(g); fermo = null;
    }
    else if (e.tipo === 'giallo') out.push({ ...base(e, 'cartellino'), colore: 'giallo', giocatore: e.g });
    else if (e.tipo === 'rosso') {
      if (e.doppio) { const u = out.findLast((c) => c.tipo === 'cartellino' && c.giocatore === e.g && c.colore === 'giallo'); if (u) u.colore = 'doppio_giallo'; }
      else out.push({ ...base(e, 'cartellino'), colore: 'rosso_diretto', giocatore: e.g });
    }
    else if (e.tipo === 'infortunio') { infortunio = { ...base(e, 'infortunio'), esce: e.g, entra: null, t: e.t }; out.push(infortunio); }
    else if (e.tipo === 'cambio') {
      if (infortunio && infortunio.esce === e.g2 && e.t - infortunio.t < 90) infortunio.entra = e.g;
      else out.push({ ...base(e, 'sostituzione'), esce: e.g2, entra: e.g });
    }
  }
  for (const x of out) delete x.t;
  return out;
}
