// ============================================================
//  CAMPO 2D — LA REGIA
//
//  45 minuti di partita devono stare in due minuti e mezzo veri. La regia decide
//  come: le occasioni da gol si vedono quasi a velocita' vera, i tiri innocui
//  scorrono veloci, il gioco a centrocampo vola e i tempi morti spariscono.
//
//  Non cambia niente di quello che succede: sposta solo l'orologio.
//  t = secondi di partita (motore), r = secondi veri dall'inizio del tempo.
// ============================================================

import { CFG } from '../motore-live/base.js';
const VAR_SOSTA = CFG.VAR_SOSTA;

export const REGIA = {
  SEC_TEMPO: 210,        // secondi veri per ogni tempo (150 fino al 19/11, 180 fino al 18/12: con la telecronaca a due voci
                         // le soste si sono allungate e senza mezzo minuto in piu' il gioco fra un'azione e l'altra correva)
  SEC_SUPPL: 60,         // ... e per ogni tempo supplementare (15 minuti invece di 45: un terzo)
  SEC_RIGORI_PRIMA: 4,   // secondi veri prima del primo rigore della serie
  SEC_RIGORE: 5.4,       // secondi veri per ogni rigore della serie: il tempo della sua scena
  VEL_AZIONE: 1.5,       // le occasioni: una volta e mezza la velocita' vera
  VEL_MEZZA: 4,          // i tiri fuori o murati
  SEC_FESTA: 14.5,       // secondi veri a gioco fermo dopo un gol. I primi 4,9 sono la festa a schermo e la canzone di chi
                         // ha segnato (4,85 s, CARD.gol in diretta.js); poi, a canzone finita, Giuseppe e Davìd commentano
                         // il gol mentre le squadre tornano a centrocampo, e solo dopo si riparte (committente, 18/12/2026).
                         // Era 4,6 fino al 18/12 mattina, poi 10.
  // le card degli esiti (19/11): parata, palo e tiro fuori restano a schermo quanto la loro card (CARD in diretta.js),
  // la scena del rigore quanto la sua animazione (RIG.fine, o RIG.fineGol prima della festa). Il gioco si ferma
  // sotto: prima la ribattuta andava avanti e il gol arrivava a card ancora aperta, senza vederlo.
  SEC_CARD: { parata: 3.5, palo: 3.5, fuori: 2.4, rigore: 4.8, rigoreGol: 3.5 },   // parata 2, palo 2, fuori 1,7 fino al 18/12:
                         // ci sta la battuta di Giuseppe e la risposta di Davìd (telecronaca)
  CARD_LARGA: 0.15,      // ... i secondi di partita che scorrono intanto (quasi fermo: il pallone si posa)
  SEC_ROSSO: 3.6,        // l'annuncio del cartellino rosso (18/11): fischio e scritta a tutto schermo, gioco fermo
  SEC_INFORTUNIO: 4.5,   // secondi veri a gioco fermo per un infortunio quando il cambio lo fa il secondo
  SEC_SCELTA: 10,        // ... quando guida l'allenatore: i secondi che ha per scegliere chi entra (conto alla rovescia,
                         // con tutta la panchina da scorrere: 17/11, prima 6)
  SEC_DOPO_SCELTA: 3,    // ... e quelli che seguono, in cui si vede chi entra e i telefoni ricevono il seguito
  SEC_VAR_RIGORE: 2.6,   // il rigore poi tolto dal VAR (18/11): la scritta «E' calcio di rigore» dopo il fischio
  SEC_VAR_POSA: 3.2,     // ... le squadre che si dispongono per il rigore
  SEC_VAR_RICHIAMO: 2.8, // ... il secondo fischio e «L'arbitro viene richiamato al VAR!»
  SEC_VAR_ESITO: 8.6,    // ... la scena del VAR col responso (dura 8,2 secondi col filmato)
  SEC_ESPULSIONE: 4.5,   // secondi veri a gioco fermo quando l'arbitro caccia un allenatore (campo-live/flusso.js)
  PESO_MORTO: 0.2,       // un secondo a palla ferma dura un quinto di uno giocato
  PRIMA: 13,             // di quanti secondi di partita al massimo si torna indietro prima del tiro
  EVENTI_PRIMA: 5,       // ... e di quanti tocchi
  DOPO: 1.1,             // secondi di partita dopo che la palla e' arrivata
  QUOTA_MAX: 0.6,        // le occasioni non possono mangiarsi piu' di questa parte del tempo
  SEC_POSA: 1.1,         // secondi veri in cui le squadre si dispongono su un angolo o una punizione
  SEC_POSA_RIGORE: 2.4,  // ... e su un rigore
  VEL_PIAZZATO: 3,       // la battuta di un angolo o di una punizione: tre volte la velocita' vera
  PUNIZIONE_ENTRO: 38,   // le punizioni messe in mezzo si guardano solo se battute entro questi metri dalla porta
  PIAZZATI: true,        // spento: i calci piazzati scorrono come il resto (serve alle prove)
};
function REGIA_VAR() {
  const R = REGIA, a = R.SEC_VAR_RIGORE, b = a + R.SEC_VAR_POSA, c = b + R.SEC_VAR_RICHIAMO;
  return { rigore: a, posa: b, richiamo: c, tot: c + R.SEC_VAR_ESITO };
}


const PRIO = { flusso: 0, morto: 1, posa: 2, posaLunga: 2, festa: 3, piazzato: 3, mezza: 4, azione: 5, card: 5.5, infortunio: 6, rosso: 6.5, var: 7 };
// la pausa del rigore tolto dal VAR, per intero (secondi veri), e dove finiscono i suoi momenti
export const SEC_VAR = REGIA_VAR();
const NOME_PIAZZATO = { angolo: 'CALCIO D\u2019ANGOLO', punizione_cross: 'PUNIZIONE', tiro: 'PUNIZIONE', rigore: 'RIGORE' };
const TOCCHI = new Set(['passaggio', 'filtrante', 'lancio', 'conduzione', 'dribbling', 'cross', 'angolo', 'punizione', 'punizione_cross', 'rimessa', 'rinvio']);

export function creaRegia(reg, iTempo, opt = {}) {
  const C = { ...REGIA, ...opt };
  // opt.daT / opt.daR: si pianifica solo il resto del tempo, da quel secondo di partita e da quel secondo vero.
  // Serve nella diretta vera, dove tutti guardano con lo stesso orologio: dopo un ordine il futuro cambia ma
  // quello che e' gia' andato in onda no, e il tempo deve finire comunque a SEC_TEMPO.
  const tempo = reg.tempi[iTempo], da = Math.max(tempo.da, opt.daT ?? tempo.da), a = tempo.a, daR = opt.daR ?? 0;
  const budget = Math.max(1, C.SEC_TEMPO - daR);
  const evs = reg.eventi.filter((e) => e.tm === iTempo + 1 && e.t >= da && e.t <= a);
  const finestre = [];

  // palla ferma: sta in fondo a ogni azione del motore
  for (let i = 1; i < reg.quadri.length; i++) {
    const q = reg.quadri[i], prec = reg.quadri[i - 1];
    if (q.t <= da || prec.t >= a || q.morto < 2) continue;
    const gol = q.gol[0] + q.gol[1] > prec.gol[0] + prec.gol[1];
    finestre.push({ tipo: gol ? 'festa' : 'morto', t0: Math.max(da, q.t - q.morto), t1: Math.min(a, q.t) });
  }

  // Gli infortuni: tutta la sosta del motore diventa una pausa a schermo. Se la squadra la guida l'allenatore
  // (scelta) dura di piu': ha SEC_SCELTA secondi per scegliere chi entra, poi si vede il cambio.
  for (const e of evs) {
    if (e.tipo !== 'infortunio') continue;
    const q = reg.quadri.find((x) => x.t > e.t + 0.05);
    if (!q || q.t <= da) continue;
    finestre.push({ tipo: 'infortunio', t0: Math.max(da, e.t), t1: Math.min(a, q.t), extra: { lato: e.l, g: e.g, ...(e.cons ? { cons: e.cons } : {}), ...(e.scelta ? { scelta: 1 } : {}) } });
  }

  // Il rigore fischiato e poi tolto dal VAR (18/11, richiesta del committente): tutta la revisione diventa una pausa a
  // schermo di durata fissa, uguale per tutti, con i suoi quattro momenti (scritta del rigore, squadre che si
  // dispongono, richiamo al VAR, responso). La disegna diretta.js (scenaRichiamo), le posizioni le mette registro.js.
  // Se si ripianifica a pausa gia' cominciata (un ordine dato durante la revisione) la pausa riprende da dove era: si
  // cerca anche fra gli eventi prima di «da», e la sua durata e il suo inizio (v0) si contano dal fischio (vt).
  for (const e of reg.eventi) {
    if (e.tipo !== 'var' || e.cosa !== 'rigore_revocato' || e.tm !== iTempo + 1 || e.t < tempo.da || e.t + VAR_SOSTA <= da || e.t > a) continue;
    finestre.push({ tipo: 'var', t0: Math.max(da, e.t), t1: Math.min(a, e.t + VAR_SOSTA), extra: { lato: e.l, g: e.g, cosa: e.cosa, motivo: e.motivo, vt: e.t } });
  }

  // Il cartellino rosso (18/11, richiesta del committente): la prima parte del gioco fermo dopo il fallo diventa una
  // pausa fissa con l'annuncio a tutto schermo («L'arbitro estrae il cartellino rosso!», o la seconda ammonizione).
  // Il resto della sosta resta alle squadre che si dispongono per la punizione. Il rosso arrivato dopo la revisione
  // non si annuncia di nuovo: la decisione l'ha gia' data la scena del VAR. vt/vw: dove comincia e quanto e' lunga la
  // finestra intera, cosi' una ripianificazione a meta' riprende dallo stesso punto (come il VAR).
  for (const e of reg.eventi) {
    if (e.tipo !== 'rosso' || e.tm !== iTempo + 1 || e.t < tempo.da || e.t > a) continue;
    if (reg.eventi.some((x) => x.tipo === 'var' && x.cosa === 'rosso' && x.g === e.g && x.t <= e.t && e.t - x.t <= VAR_SOSTA + 1)) continue;
    const q = reg.quadri.find((x) => x.t > e.t + 0.05);
    const vw = Math.max(0.5, ((q ? q.t : e.t + 6) - e.t) * 0.55);
    if (e.t + vw <= da) continue;
    finestre.push({ tipo: 'rosso', t0: Math.max(da, e.t), t1: Math.min(a, e.t + vw), extra: { lato: e.l, g: e.g, ...(e.doppio ? { doppio: 1 } : {}), vt: e.t, vw } });
  }

  // le card degli esiti: dal momento in cui il pallone arriva, il gioco resta quasi fermo finche' la card e' a schermo
  for (const f of reg.effetti ?? []) {
    if (f.tipo !== 'esito' || f.t0 < tempo.da || f.t0 > a) continue;
    const sec = f.rigore ? (f.esito === 'gol' ? C.SEC_CARD.rigoreGol : C.SEC_CARD.rigore) : C.SEC_CARD[f.esito];
    if (!sec) continue;
    const vw = C.CARD_LARGA;
    if (f.t0 + vw <= da) continue;
    finestre.push({ tipo: 'card', t0: Math.max(da, f.t0), t1: Math.min(a, f.t0 + vw), extra: { vt: f.t0, vw, cs: sec } });
  }

  // calci piazzati: prima le squadre si dispongono (campo-live/piazzati.js), poi la battuta si guarda. Senza queste
  // finestre il tempo morto spariva in un decimo di secondo e l'angolo passava in mezzo secondo: non si vedeva niente.
  // Le punizioni battute corte a centrocampo restano gioco normale.
  for (let i = 1; i < reg.quadri.length; i++) {
    const q = reg.quadri[i];
    if (q.t <= da || q.t >= a || q.morto < 2 || !(q.fermo === 'angolo' || q.fermo === 'punizione' || q.fermo === 'rigore')) continue;
    const e = evs.find((x) => x.t >= q.t - 0.05 && x.t < q.t + 0.5 && (x.tipo === 'angolo' || x.tipo === 'punizione_cross' || x.tipo === 'rigore' || x.tipo === 'tiro' || x.tipo === 'punizione'));
    if (!C.PIAZZATI || !e || e.tipo === 'punizione') continue;
    if (e.tipo === 'punizione_cross' && Math.hypot((e.l === 0 ? 105 : 0) - e.da[0], 34 - e.da[1]) > C.PUNIZIONE_ENTRO) continue;
    const nome = NOME_PIAZZATO[e.tipo];
    finestre.push({ tipo: e.tipo === 'rigore' ? 'posaLunga' : 'posa', t0: Math.max(da, q.t - q.morto * 0.4), t1: q.t, nome });
    if (e.tipo === 'angolo' || e.tipo === 'punizione_cross') finestre.push({ tipo: 'piazzato', t0: q.t, t1: Math.min(a, e.t + (e.dur ?? 2) + 0.8), nome });
  }

  // i tiri: si torna indietro di qualche tocco per vedere come nasce l'occasione
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    if (e.tipo !== 'tiro' && e.tipo !== 'rigore') continue;
    const grande = e.tipo === 'rigore' || e.esito === 'gol' || e.esito === 'parata' || e.esito === 'palo';
    let t0 = e.t - 0.4, tocchi = 0;
    const indietro = grande ? C.PRIMA : 5, quanti = grande ? C.EVENTI_PRIMA : 2;
    for (let j = i - 1; j >= 0 && tocchi < quanti; j--) {
      const x = evs[j];
      if (e.t - x.t > indietro) break;
      if (!TOCCHI.has(x.tipo)) continue;
      if (x.l !== e.l) break;
      t0 = x.t - 0.3; tocchi++;
    }
    if (e.tipo === 'rigore') t0 = e.t - 1.5;
    const volo = (e.tipo === 'rigore' ? 1.3 : 0.25) + 0.9;
    finestre.push({ tipo: grande ? 'azione' : 'mezza', t0: Math.max(da, t0), t1: Math.min(a, e.t + volo + C.DOPO), ev: e, ...(e.tipo === 'rigore' ? { nome: 'RIGORE' } : {}) });
  }

  // si taglia il tempo nei punti in cui cambia qualcosa e ogni pezzo prende il tipo piu' importante che lo copre
  const tagli = [...new Set([da, a, ...finestre.flatMap((f) => [f.t0, f.t1])])].filter((t) => t >= da && t <= a).sort((x, y) => x - y);
  const segmenti = [];
  for (let i = 0; i + 1 < tagli.length; i++) {
    const t0 = tagli[i], t1 = tagli[i + 1], m = (t0 + t1) / 2;
    if (t1 - t0 < 1e-6) continue;
    let tipo = 'flusso', nome, extra;
    for (const f of finestre) if (f.t0 <= m && m < f.t1 && PRIO[f.tipo] > PRIO[tipo]) { tipo = f.tipo; nome = f.nome; extra = f.extra; }
    const u = segmenti[segmenti.length - 1];
    if (u && u.tipo === tipo && u.nome === nome && u.g === extra?.g) u.t1 = t1; else segmenti.push({ tipo, t0, t1, ...(nome ? { nome } : {}), ...(extra ?? {}) });
  }

  // quanto dura davvero ogni pezzo
  // Le feste dei gol durano sempre quanto devono (la canzone non si taglia): se il tempo stringe si accorcia il
  // resto. Solo se i gol sono cosi' tanti che le feste da sole non ci stanno si accorciano anche loro.
  let fisso = 0, mobile = 0, feste = 0;
  for (const s of segmenti) {
    const d = s.t1 - s.t0;
    if (s.tipo === 'azione') s.sec = d / C.VEL_AZIONE;
    else if (s.tipo === 'mezza') s.sec = d / C.VEL_MEZZA;
    else if (s.tipo === 'festa') { s.sec = Math.min(C.SEC_FESTA, d); feste += s.sec; continue; }
    else if (s.tipo === 'var') { s.sec = SEC_VAR.tot * (s.t1 - s.t0) / VAR_SOSTA; s.intera = 1; feste += s.sec; continue; }
    else if (s.tipo === 'rosso') { s.sec = C.SEC_ROSSO * (s.t1 - s.t0) / s.vw; s.intera = 1; feste += s.sec; continue; }
    else if (s.tipo === 'card') { s.sec = s.cs * (s.t1 - s.t0) / s.vw; s.intera = 1; feste += s.sec; continue; }
    else if (s.tipo === 'infortunio') { s.sec = s.scelta ? C.SEC_SCELTA + C.SEC_DOPO_SCELTA : C.SEC_INFORTUNIO; s.intera = 1; feste += s.sec; continue; }
    else if (s.tipo === 'posa') s.sec = Math.min(C.SEC_POSA, d);
    else if (s.tipo === 'posaLunga') s.sec = Math.min(C.SEC_POSA_RIGORE, d);
    else if (s.tipo === 'piazzato') s.sec = d / C.VEL_PIAZZATO;
    else { s.peso = d * (s.tipo === 'morto' ? C.PESO_MORTO : 1); mobile += s.peso; continue; }
    fisso += s.sec;
  }
  const strettaFeste = feste > budget * C.QUOTA_MAX ? (budget * C.QUOTA_MAX) / feste : 1;
  const tetto = Math.max(budget * 0.25, budget * C.QUOTA_MAX - feste * strettaFeste);
  const stretta = fisso > tetto ? tetto / fisso : 1;
  const lambda = mobile > 0 ? Math.max(0, budget - feste * strettaFeste - fisso * stretta) / mobile : 0;
  let r = daR;
  for (const s of segmenti) {
    s.r0 = r;
    r += s.peso != null ? s.peso * lambda : s.sec * (s.tipo === 'festa' ? strettaFeste : s.intera ? 1 : stretta);
    if (s.tipo === 'infortunio' && s.scelta) s.scade = s.r0 + C.SEC_SCELTA;
    if (s.tipo === 'rosso') s.v0 = s.r0 - C.SEC_ROSSO * (s.t0 - s.vt) / s.vw;
    if (s.tipo === 'var') s.v0 = s.r0 - SEC_VAR.tot * (s.t0 - s.vt) / VAR_SOSTA;   // l'inizio vero della pausa: i momenti si contano da qui   // fino a quando l'allenatore puo' scegliere
    s.r1 = r;
  }

  const regia = { iTempo, da, a, durata: r, segmenti, i: 0 };
  return regia;
}

// Il pezzo di regia che contiene il secondo vero r
export function segmentoA(regia, r) {
  const S = regia.segmenti;
  let i = regia.i;
  if (i >= S.length || S[i].r0 > r) i = 0;
  while (i < S.length - 1 && S[i].r1 <= r) i++;
  regia.i = i;
  return S[i];
}

// Dal tempo vero al tempo di partita
// Quanto dura in secondi veri il tempo numero iTempo (0 e 1 i regolamentari, 2 e 3 i supplementari)
export const secondiDelTempo = (iTempo) => (iTempo < 2 ? REGIA.SEC_TEMPO : REGIA.SEC_SUPPL);

// La regia della serie dei rigori: niente da accorciare, ogni tiro ha i suoi secondi. Il motore mette la stessa sosta
// fra un tiro e l'altro, quindi basta far scorrere il tempo in modo uniforme.
export function creaRegiaRigori(reg, iTempo) {
  const tempo = reg.tempi[iTempo], tiri = reg.eventi.filter((e) => e.tipo === 'rigori_tiro').length;
  const durata = REGIA.SEC_RIGORI_PRIMA + tiri * REGIA.SEC_RIGORE;
  const primo = reg.eventi.find((e) => e.tipo === 'rigori_tiro')?.t ?? tempo.a;
  return { iTempo, da: tempo.da, a: tempo.a, durata, rigori: 1, i: 0,
    segmenti: [{ tipo: 'rigori', t0: tempo.da, t1: primo, r0: 0, r1: REGIA.SEC_RIGORI_PRIMA }, { tipo: 'rigori', t0: primo, t1: tempo.a, r0: REGIA.SEC_RIGORI_PRIMA, r1: durata }] };
}

export function tempoMotore(regia, r) {
  if (r <= 0) return regia.da;
  if (r >= regia.durata) return regia.a;
  const s = segmentoA(regia, r);
  return s.t0 + (s.t1 - s.t0) * ((r - s.r0) / Math.max(1e-9, s.r1 - s.r0));
}

// Quante volte piu' veloce del vero sta scorrendo la partita in quel momento
export function velocita(s) { return (s.t1 - s.t0) / Math.max(1e-9, s.r1 - s.r0); }

// Dove comincia la prossima occasione (per il tasto "prossima azione"); null se non ce ne sono piu'
export function prossimaAzione(regia, r) {
  for (const s of regia.segmenti) if (s.tipo === 'azione' && s.r0 > r + 0.05) return s.r0;
  return null;
}
