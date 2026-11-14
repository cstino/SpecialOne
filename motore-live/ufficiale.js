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

const BLOCCHI = 6;
const LATO = ['casa', 'ospite'];
const minutoDi = (e) => (e.tm - 1) * 45 + Math.min(45, Math.floor(e.s / 60) + 1);
const bloccoDi = (e) => Math.min(BLOCCHI, Math.floor((minutoDi(e) - 1) / 15) + 1);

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

  const golPerBlocco = Array.from({ length: BLOCCHI }, (_, b) => ({ blocco: b + 1, casa: 0, ospite: 0 }));
  const marcatoriPerBlocco = Array.from({ length: BLOCCHI }, (_, b) => ({ blocco: b + 1, casa: [], ospite: [] }));
  const piazzatiInPartita = [], cartelliniInPartita = [], cambiInPartita = [], infortuniInPartita = [];
  const golMinuti = [];

  // l'ultima palla ferma battuta: se il gol arriva entro pochi secondi, e' un gol da piazzato
  let fermo = null, infortunato = null;
  for (const e of p.eventi) {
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
      cambiInPartita.push({ lato, blocco: e.tm === 2 && e.s === 0 ? 3 : b, esce: e.g2, entra: e.g, motivo: perInfortunio ? 'infortunio' : 'stanchezza', sosta: e.tm === 2 && e.s === 0 ? 0 : 1, tardiva: false, minuto: minutoDi(e) });
    }
  }

  // chi era in campo in ogni blocco: chi ha giocato almeno un secondo di quei quindici minuti
  const presenze = (i) => Array.from({ length: BLOCCHI }, (_, b) => {
    const da = b * 900, a = (b + 1) * 900, sq = p.sq[i];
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
    portieriDiMovimento: [], piazzatiInPartita, golMinuti, supplementari: false, golRegolamentari: null };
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
export const CONSUMO = { base: 10.5, stamina: 4.0, peso: 0.5 };

export function dopoPartita(p) {
  let stato = (p.semeInf ^ 0x9e3779b9) >>> 0;
  const rng = () => { stato = (stato * 1664525 + 1013904223) >>> 0; return stato / 4294967296; };
  const durata = () => { const r = rng(); return r < 0.60 ? 1 + Math.floor(rng() * 2) : r < 0.90 ? 3 + Math.floor(rng() * 4) : 8 + Math.floor(rng() * 8); };
  const out = new Map();
  for (let i = 0; i < 2; i++) {
    const sq = p.sq[i];
    for (const g of [...sq.inCampo, ...sq.usciti]) {
      const portiere = g.repNaturale === 'GK' && g.rep === 'GK';
      // i minuti giocati, riportati su una partita da novanta (il recupero non costa di piu'), e l'intensita' con cui li ha giocati
      const secondi = (g.uscito ?? p.t) - g.entrato, blocchi = secondi / p.t * 6;
      const intensita = secondi > 0 ? 1 + CONSUMO.peso * (g.sforzo / secondi - 1) : 1;
      const consumo = portiere ? 0 : blocchi * intensita * (CONSUMO.base - CONSUMO.stamina * ((g.a.stamina ?? 65) / 100));
      out.set(g.id, { lato: LATO[i], giocato: true, consumo: Math.round(consumo * 10) / 10, giornateFuori: g.infortunato ? durata() : 0 });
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
