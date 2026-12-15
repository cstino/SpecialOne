// ============================================================
//  PARTITA LIVE — IL FLUSSO
//
//  Nella diretta vera decide il server e il telefono disegna soltanto. Ma se il telefono ricevesse la partita
//  intera potrebbe leggersi il futuro (e dare l'ordine giusto sapendo gia' come va a finire). Quindi la partita
//  si taglia in PEZZI di pochi secondi veri e il telefono riceve solo quelli fino a poco oltre l'istante che
//  sta guardando (l'ORIZZONTE).
//
//  Tutti guardano con lo stesso orologio: ogni tempo dura REGIA.SEC_TEMPO secondi veri, contati dal calcio
//  d'inizio. Un ordine vale dal primo pezzo che nessuno ha ancora ricevuto: quello che e' gia' andato in onda
//  non cambia mai, il resto si rigioca e la regia ripianifica solo il resto del tempo.
//
//  Questo file gira uguale sul server (che taglia) e nel telefono (che ricuce). Non tocca il DOM.
//  t = secondi di partita, r = secondi veri dall'inizio di quel tempo.
// ============================================================

import { creaPartita, ordina, unaAzione } from '../motore-live/motore.js';
import { creaRegistro, registraAzione } from './registro.js';
import { creaRegia, creaRegiaRigori, secondiDelTempo, tempoMotore, REGIA } from './regia.js';
import { mappe } from './analisi.js';

export const FLUSSO = {
  PEZZO: 2,          // secondi veri di ogni pezzo
  ORIZZONTE: 4,      // di quanti secondi veri il telefono puo' ricevere in anticipo
  INTERVALLO: 20,    // secondi veri fra la fine del primo tempo e l'inizio del secondo
  PAUSA_SUPPL: 12,   // ... fra la fine dei 90' e i supplementari
  PAUSA_CAMBIO: 6,   // ... fra i due tempi supplementari
  PAUSA_RIGORI: 8,   // ... prima della serie dei rigori
};

// L'orario della partita: per ogni tempo, a che secondo vero dal calcio d'inizio comincia (da) e quanto dura (dur).
// I primi due ci sono sempre; i supplementari e la serie dei rigori solo se la partita ci arriva (regie = quelle
// tornate da giocaConOrdini). Lo usa il server per sapere a che punto si e', e lo manda al telefono un tempo alla
// volta, quando comincia: prima non deve sapere se la partita andra' oltre il novantesimo.
export function orarioDi(regie) {
  const pause = [0, FLUSSO.INTERVALLO, FLUSSO.PAUSA_SUPPL, FLUSSO.PAUSA_CAMBIO, FLUSSO.PAUSA_RIGORI];
  const out = []; let s = 0;
  regie.forEach((r, i) => { s += pause[i] ?? 0; const dur = r.rigori ? Math.round(r.durata * 1000) / 1000 : secondiDelTempo(i); out.push({ da: s, dur, ...(r.rigori ? { rigori: 1 } : {}) }); s += dur; });
  return out;
}
export const durataTotale = (orario) => { const u = orario[orario.length - 1]; return u.da + u.dur; };

// quanti pezzi ha un tempo: 75 i regolamentari, 25 i supplementari; per la serie dei rigori dipende da quanti tiri
// (durata = quella della sua regia)
export const pezziPerTempo = (iTempo = 0, durata = null) => Math.ceil((durata ?? secondiDelTempo(iTempo)) / FLUSSO.PEZZO);
// le opzioni della partita che il motore deve conoscere
const perIlMotore = (seme, opt) => ({ seme, campoNeutro: !!opt.campoNeutro, supplementari: !!opt.supplementari, scartoAndata: opt.scartoAndata | 0 });

// Da quale pezzo vale un ordine dato al secondo vero r del tempo tm: il primo che nessun telefono puo' avere gia'.
// (Chi guarda riceve i pezzi che cominciano entro r + ORIZZONTE.) Oltre la fine del tempo: null, vale dal tempo dopo.
export function pezzoDiUnOrdine(r) {
  const k = Math.floor((Math.max(0, r) + FLUSSO.ORIZZONTE) / FLUSSO.PEZZO) + 1;
  return k < pezziPerTempo() ? k : null;
}

const LISTE = ['quadri', 'eventi', 'palla', 'gesti', 'effetti'];

// Gioca la partita con gli ordini dati finora e prepara la regia dei due tempi.
//   ordini: [{ tm: 0 | 1, k: pezzo da cui vale (0 = dall'inizio di quel tempo), lato, ordine }], in ordine di arrivo
// Ritorna { reg, regie: [primo tempo, secondo tempo], ordini (con t = secondo di partita da cui valgono), finita }.
export function giocaConOrdini(squadre, seme, ordini = [], opt = {}) {
  const coda = ordini.map((o, i) => ({ ...o, i })).sort((a, b) => a.tm - b.tm || a.k - b.k || a.i - b.i);
  const fatti = [];   // ordini gia' piazzati sul tempo di partita
  let reg = null, p = null;
  const regie = [];

  // rigioca dall'inizio fino alla fine del tempo `fino`, con gli ordini piazzati; segna dove comincia il "dopo"
  // dell'ultimo ordine: quello che nasce da li' in poi appartiene ai pezzi nuovi anche se cade un attimo prima.
  function rigioca(fino) {
    p = creaPartita(squadre[0], squadre[1], perIlMotore(seme, opt));
    reg = creaRegistro(p);
    for (const L of LISTE) for (const x of reg[L]) x.tc = -1;   // quello che c'e' prima del calcio d'inizio
    let j = 0;
    const applica = () => {
      while (j < fatti.length && fatti[j].t <= p.t) {
        const o = fatti[j++];
        if (o.ordine.tipo === 'pilota') p.sq[o.lato].pilota = !!o.ordine.attivo; else ordina(p, o.lato, o.ordine);
      }
    };
    for (let tm = 0; tm <= fino; tm++) {
      const n = reg.tempi.length; let va = true;
      while (va && reg.tempi.length === n) {
        applica();
        // ogni cosa si porta dietro l'istante in cui e' COMINCIATA l'azione che l'ha prodotta (tc): e' quello che
        // decide in che pezzo sta. Un ordine vale dalla prima azione che comincia dopo di lui, quindi tutto cio'
        // che e' nato prima sta nei pezzi vecchi e tutto il resto nei nuovi, anche se «cade» un attimo prima
        // (la rincorsa di chi riceve, il percorso della palla).
        const inizio = p.t, quanti = LISTE.map((L) => reg[L].length);
        va = registraAzione(reg);
        // l'intervallo (coi cambi che ci entrano) appartiene al secondo tempo: e' li' che un ordine dato all'intervallo
        // puo' ancora cambiarlo, e i pezzi del primo tempo, gia' andati in onda, non si toccano
        // (lo stesso vale per la prima azione della ripresa, che per il motore comincia nello stesso istante: l'ora
        // dell'intervallo nel registro e' arrotondata al decimo e la farebbe cadere un filo prima, nel primo tempo)
        // (vale per ogni passaggio di tempo: secondo tempo, supplementari, serie dei rigori)
        const chiuso = reg.tempi.length !== n;
        const tc = chiuso ? reg.tempi[tm].a : tm > 0 ? Math.max(inizio, reg.tempi[tm - 1].a) : inizio;
        if (chiuso) (reg.fineVero ??= [])[tm] = inizio;
        LISTE.forEach((L, i) => { for (let x = quanti[i]; x < reg[L].length; x++) reg[L][x].tc = tc; });
      }
    }
    return reg;
  }

  // I tempi sono due, piu' i due supplementari e la serie dei rigori quando la partita ci arriva: lo si scopre
  // giocando, e un ordine dato in corsa puo' cambiarlo (un gol in piu' o in meno al novantesimo).
  for (let tm = 0; tm < 5; tm++) {
    rigioca(tm);
    if (!reg.tempi[tm] || reg.tempi[tm].a == null) break;   // partita finita prima (non dovrebbe succedere)
    if (reg.tempi[tm].rigori) { regie.push(creaRegiaRigori(reg, tm)); break; }   // durante i rigori non si danno ordini
    const sec = secondiDelTempo(tm);
    let regia = creaRegia(reg, tm, { SEC_TEMPO: sec });
    for (const o of coda.filter((x) => x.tm === tm)) {
      let r = Math.min(sec, o.k * FLUSSO.PEZZO);
      // un ordine che cade dentro una sosta per espulsione vale dalla fine della sosta: quella gia' annunciata non si accorcia
      // (lo stesso per la sosta di un infortunio). L'ordine «sostituto» e' fatto apposta per cadere dentro la sosta
      // dell'infortunio: per il motore vale da meta' del gioco fermo, cioe' prima dell'azione in cui entra il cambio,
      // mentre la regia si ripianifica dalla fine della sosta. I pezzi da li' in poi nessun telefono li ha ancora:
      // il server li trattiene finche' la scelta non e' chiusa (nonPrima, vedi taglia).
      let tFisso = null, tDopo = null;
      for (const s of regia.segmenti) if ((s.tipo === 'espulsione' || s.tipo === 'infortunio') && s.r0 <= r && r < s.r1) {
        if (s.tipo === 'infortunio' && o.ordine.tipo === 'sostituto' && s.lato === o.lato) { tFisso = (s.t0 + s.t1) / 2; tDopo = s.t1; }
        r = s.r1;
      }
      // Un ordine dato all'intervallo (o negli ultimi secondi del primo tempo) vale DALL'INTERVALLO: i cambi entrano
      // li', senza aspettare la prima palla ferma della ripresa. Si usa l'istante vero in cui il motore arriva
      // all'intervallo (fineVero): quello scritto nel registro e' arrotondato al decimo, e un attimo prima o dopo l'ordine
      // cadrebbe nell'ultima azione del primo tempo o nella prima del secondo.
      const t = tFisso ?? (o.k <= 0 ? (tm >= 1 ? reg.fineVero?.[tm - 1] ?? reg.tempi[tm].da : reg.tempi[tm].da) : tempoMotore(regia, r));
      fatti.push({ t, lato: o.lato, ordine: o.ordine, tm, k: o.k });
      rigioca(tm);
      // la regia gia' andata in onda resta; si ripianifica dal punto dell'ordine
      const prima = [];
      for (const s of regia.segmenti) {
        if (s.r1 <= r) prima.push(s);
        else if (s.r0 < r) prima.push({ ...s, t1: tDopo ?? t, r1: r });
      }
      // L'allenatore cacciato dall'arbitro (ordine di sistema con espulso: true): il gioco si ferma qualche secondo
      // per tutti, la pagina mostra il cartellino (segmento 'espulsione', con il lato), poi si riparte da dove si era.
      const sosta = o.ordine.espulso ? Math.min(REGIA.SEC_ESPULSIONE, sec - r - 2) : 0;
      if (sosta >= 1) { prima.push({ tipo: 'espulsione', lato: o.lato, t0: t, t1: t, r0: r, r1: r + sosta }); r += sosta; }
      // un ordine che vale dalla fine del tempo (una sosta che arriva fino al fischio) non ha niente da ripianificare
      // qui: si vedra' nel tempo dopo
      if (sec - r < 0.05) continue;
      const dopo = creaRegia(reg, tm, { SEC_TEMPO: sec, daT: tDopo ?? t, daR: r });
      regia = { ...dopo, da: reg.tempi[tm].da, segmenti: [...prima, ...dopo.segmenti], i: 0 };
    }
    regie.push(regia);
    if (reg.tempi.length <= tm + 1) break;   // non c'e' un tempo dopo: la partita e' finita qui
  }
  reg.effetti.sort((a, b) => a.t0 - b.t0);
  return { reg, regie, ordini: fatti, p, finita: p.finita };
}

// La partita com'e' in un certo istante vero (tm, r): chi e' in campo, la stanchezza, i cambi fatti, i numeri.
// Serve al pannello degli ordini e all'analisi. dove: 'gioco' | 'intervallo' | 'fine'.
// Si rigioca con gli ordini fino a quell'istante; non contiene niente che venga dopo.
export function fotografia(squadre, seme, ordini = [], tm = 0, r = 0, dove = 'gioco', opt = {}) {
  const g = giocaConOrdini(squadre, seme, ordini, opt);
  // tm puo' essere oltre i tempi che la partita ha davvero (si chiede lo stato a orologio finito): vale la fine
  const regiaTm = g.regie[tm] ?? null;
  const t = dove === 'fine' || !regiaTm ? Infinity : dove === 'intervallo' ? g.reg.tempi[tm].a - 0.001 : tempoMotore(regiaTm, Math.min(regiaTm.durata || secondiDelTempo(tm), Math.max(0, r)));
  const p = creaPartita(squadre[0], squadre[1], perIlMotore(seme, opt));
  let j = 0;
  const applica = () => { while (j < g.ordini.length && g.ordini[j].t <= p.t) { const o = g.ordini[j++]; if (o.ordine.tipo === 'pilota') p.sq[o.lato].pilota = !!o.ordine.attivo; else ordina(p, o.lato, o.ordine); } };
  while (!p.finita && p.t < t) { applica(); unaAzione(p); }
  if (dove === 'intervallo') applica();   // gli ordini dati all'intervallo sono gia' in coda
  const gio = (x) => ({ id: x.id, nome: x.nome, rep: x.rep ?? null, slot: x.slot ?? null, posizioni: x.posizioni, ovr: x.ovr, fatica: x.fatica ?? 0, gialli: x.gialli ?? 0, espulso: !!x.espulso, infortunato: !!x.infortunato, st: x.st });
  return copia({
    t: p.t, tm: p.tm, finita: p.finita, gol: p.gol, possSec: p.possSec,
    mappe: mappe(p.eventi),   // dove gioca ogni squadra e da che parte attacca (analisi.js)
    sq: p.sq.map((q) => ({
      pilota: q.pilota, cambi: q.cambi, finestre: q.finestre, tattica: q.tattica, tatticaBase: q.tatticaBase, stat: q.stat,
      ordini: q.ordini.filter((o) => o.tipo === 'cambio' || o.tipo === 'scambio'),
      inCampo: q.inCampo.map(gio), panchina: q.panchina.map(gio), usciti: q.usciti.map(gio),
    })),
  });
}

const arrotonda = (v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);
const copia = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'tc' ? undefined : arrotonda(v))));

// Taglia in pezzi. Ogni pezzo sta in piedi da solo: { tm, k, r0, r1, seg, ist, quadri, eventi, palla, gesti, effetti }.
//   da: { tm, k } = si vogliono solo i pezzi da li' in poi (dopo un ordine); quelli prima non si toccano.
export function taglia({ reg, regie }, da = null) {
  const pezzi = [];
  const noti = new Map();   // le formazioni in campo gia' mandate in un pezzo precedente: non si ripetono
  for (let tm = 0; tm < regie.length; tm++) {
    const regia = regie[tm], tempo = reg.tempi[tm], inizioTempo = orarioDi(regie)[tm].da;
    // la durata vera del tempo: fissa per i regolamentari e i supplementari, quella della regia per i rigori
    const durata = regia.rigori ? regia.durata : secondiDelTempo(tm), n = pezziPerTempo(tm, durata);
    const daT = tm === 0 ? -Infinity : reg.tempi[tm - 1].a, aT = tm === regie.length - 1 ? Infinity : tempo.a;
    const bordi = [];
    for (let k = 0; k <= n; k++) bordi.push(k === 0 ? -Infinity : k === n ? Infinity : tempoMotore(regia, k * FLUSSO.PEZZO));
    const cesti = Array.from({ length: n }, () => Object.fromEntries(LISTE.map((L) => [L, []])));
    for (const L of LISTE) {
      reg[L].forEach((x) => {
        const t = x.tc;
        if (t < daT || t >= aT) return;        // e' di un altro tempo
        let k = 0; while (k < n - 1 && t >= bordi[k + 1]) k++;
        cesti[k][L].push(x);
      });
    }
    for (let k = 0; k < n; k++) {
      const r0 = k * FLUSSO.PEZZO, r1 = Math.min(durata, r0 + FLUSSO.PEZZO), c = cesti[k];
      // ist: le formazioni in campo che compaiono qui per la prima volta, col loro numero; i quadri le citano per numero
      const ist = [];
      const quadri = c.quadri.map((q) => {
        const sq = q.sq.map((s) => { if (!noti.has(s.firma)) { noti.set(s.firma, noti.size); ist.push({ n: noti.get(s.firma), ...s }); } return noti.get(s.firma); });
        return { ...q, sq };
      });
      if (da && (tm < da.tm || (tm === da.tm && k < da.k))) continue;
      // la regia del pezzo, ritagliata sui suoi bordi: cosi' un pezzo non dice niente di quello che viene dopo
      // e non cambia se un ordine riscrive il seguito
      const seg = regia.segmenti.filter((s) => s.r0 < r1 && s.r1 > r0).map((s) => {
        const a = Math.max(s.r0, r0), b = Math.min(s.r1, r1), su = (r) => s.t0 + (s.t1 - s.t0) * ((r - s.r0) / Math.max(1e-9, s.r1 - s.r0));
        return { tipo: s.tipo, t0: su(a), t1: su(b), r0: a, r1: b, ...(s.nome ? { nome: s.nome } : {}), ...(s.lato != null ? { lato: s.lato } : {}), ...(s.g != null ? { g: s.g } : {}), ...(s.cons ? { cons: s.cons } : {}), ...(s.scelta ? { scelta: 1, scade: s.scade } : {}), ...(s.tipo === 'var' ? { cosa: s.cosa, motivo: s.motivo, v0: s.v0 } : {}), ...(s.tipo === 'rosso' ? { v0: s.v0, ...(s.doppio ? { doppio: 1 } : {}) } : {}) };
      });
      // Il cancello: dopo un infortunio con la scelta dell'allenatore, i pezzi in cui entra il cambio non si
      // consegnano prima che la scelta sia chiusa (secondi veri dal calcio d'inizio; lo applica partita_live_guarda)
      let nonPrima = null;
      for (const s of regia.segmenti) if (s.tipo === 'infortunio' && s.scelta && k >= Math.floor(s.r1 / FLUSSO.PEZZO) && r0 < s.r1 + FLUSSO.ORIZZONTE + FLUSSO.PEZZO) nonPrima = Math.max(nonPrima ?? 0, inizioTempo + s.scade + 0.3);

      // dai supplementari in poi il pezzo dice anche quanto dura il suo tempo e se e' la serie dei rigori: il telefono
      // non puo' saperlo prima (dipende da com'e' finita)
      const extra = tm >= 2 ? { dur: durata, ...(regia.rigori ? { rigori: 1 } : {}) } : {};
      pezzi.push(copia({ tm, k, r0, r1, a: k === n - 1 ? tempo.a : null, ...extra, ...(nonPrima != null ? { nonPrima } : {}), seg, ist, quadri, eventi: c.eventi, palla: c.palla, gesti: c.gesti, effetti: c.effetti }));
    }
  }
  return pezzi;
}

// Nel telefono: dai pezzi ricevuti (anche in disordine, anche doppi) a un registro e una regia che la scena sa
// disegnare. Vale l'ultimo pezzo arrivato per ogni (tm, k).
export function ricuci(pezzi, giocatori = new Map()) {
  const per = new Map();
  for (const z of pezzi) per.set(z.tm * 1000 + z.k, z);
  const ordinati = [...per.values()].sort((a, b) => a.tm - b.tm || a.k - b.k);
  const reg = { giocatori, quadri: [], eventi: [], palla: [], gesti: [], effetti: [], tempi: [{ tm: 1, da: 0, a: null }] };
  const regie = [{ iTempo: 0, da: 0, a: null, durata: 0, segmenti: [], i: 0 }, { iTempo: 1, da: null, a: null, durata: 0, segmenti: [], i: 0 }];
  const formazioni = new Map();
  for (const z of ordinati) {
    for (const f of z.ist) formazioni.set(f.n, f);
    for (const q of z.quadri) reg.quadri.push({ ...q, sq: q.sq.map((i) => formazioni.get(i)) });
    for (const L of ['eventi', 'palla', 'gesti']) for (const x of z[L]) reg[L].push(x);
    // gli effetti in ordine di tempo dentro il pezzo, e i pezzi uno dopo l'altro: cosi' le liste crescono solo in
    // coda e chi le sta scorrendo (la diretta) non perde il segno quando arriva un pezzo nuovo
    for (const x of [...z.effetti].sort((a, b) => a.t0 - b.t0)) reg.effetti.push(x);
    // i tempi oltre il secondo (supplementari, rigori) nascono quando arriva il loro primo pezzo
    const R = (regie[z.tm] ??= { iTempo: z.tm, da: null, a: null, durata: 0, segmenti: [], i: 0, ...(z.rigori ? { rigori: 1 } : {}) });
    if (z.dur != null) R.prevista = z.dur;
    if (!reg.tempi[z.tm]) reg.tempi[z.tm] = { tm: z.tm + 1, da: reg.tempi[z.tm - 1]?.a ?? null, a: null, ...(z.rigori ? { rigori: 1 } : {}) };
    for (const s of z.seg) R.segmenti.push({ ...s });
    if (z.a != null) { R.a = z.a; reg.tempi[z.tm].a = z.a; if (z.tm === 0 && !reg.tempi[1]) reg.tempi[1] = { tm: 2, da: z.a, a: null }; }
  }
  for (const R of regie) {
    R.segmenti.sort((a, b) => a.r0 - b.r0);
    // i ritagli vicini dello stesso tipo e con lo stesso passo tornano un pezzo solo (serve a "prossima azione")
    const uniti = [];
    for (const x of R.segmenti) {
      const u = uniti[uniti.length - 1], passo = (y) => (y.t1 - y.t0) / Math.max(1e-9, y.r1 - y.r0);
      if (u && u.tipo === x.tipo && u.nome === x.nome && Math.abs(u.r1 - x.r0) < 0.002 && Math.abs(passo(u) - passo(x)) < 0.02 * Math.max(1, passo(u))) { u.t1 = x.t1; u.r1 = x.r1; } else uniti.push(x);
    }
    R.segmenti = uniti;
    if (R.segmenti.length) { R.durata = R.segmenti[R.segmenti.length - 1].r1; if (R.da == null) R.da = R.segmenti[0].t0; if (R.a == null) R.a = R.segmenti[R.segmenti.length - 1].t1; }
  }
  return { reg, regie };
}
