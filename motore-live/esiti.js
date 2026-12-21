// ============================================================
//  MOTORE AZIONE PER AZIONE — COME FINISCONO LE AZIONI
//  Tiri, gol, cross, falli e cartellini, calci piazzati, riprese del gioco.
// ============================================================

import { rnd, rndInf, rndVar, tra, scegliPesato } from './rng.js';
import { CAMPO, clamp, inCampo, inSquadra } from './campo.js';
import { CFG, voto, duello, ev, xy, r1, tempo, cambiaPossesso, portiere, piuVicino, espelli } from './base.js';
import { giocoFermo } from './pilota.js';

// ------------------------------------------------------------
//  Riprese del gioco
// ------------------------------------------------------------
export function calcioInizio(p, lato) {
  const sq = p.sq[lato];
  let best = 0, dBest = 1e9;
  sq.inCampo.forEach((g, i) => {
    if (g.rep === 'GK') return;
    const d = Math.hypot(g.base[0] - 48, g.base[1] - 34);
    if (d < dBest) { dBest = d; best = i; }
  });
  p.poss = lato; p.port = best; p.palla = [CAMPO.L / 2, CAMPO.W / 2];
  p.fermo = null; p.slancio = 0; p.ultimo = null;
  ev(p, 'calcio_inizio', lato, sq.inCampo[best], { a: [52.5, 34] });
}

export function preparaRinvio(p, lato) {
  const sq = p.sq[lato];
  p.poss = lato; p.port = Math.max(0, portiere(sq)); p.ultimo = null;
  p.palla = inCampo(lato, 5.5, rnd(p) < 0.5 ? 29 : 39);
  p.fermo = { tipo: 'rinvio' };
  tempo(p, tra(p, 18, 28), true);
  giocoFermo(p);
}

export function preparaAngolo(p, lato, v) {
  p.poss = lato; p.ultimo = null;
  p.palla = inCampo(lato, CAMPO.L, v < 34 ? 0 : CAMPO.W);
  p.fermo = { tipo: 'angolo' };
  p.sq[lato].stat.angoli++;
  tempo(p, tra(p, 20, 30), true);
  giocoFermo(p);
}

// u, v nelle coordinate della squadra che batte
export function preparaRimessa(p, lato, u, v) {
  const sq = p.sq[lato];
  u = clamp(u, 2, 103);
  p.poss = lato; p.ultimo = null;
  p.port = piuVicino(sq, sq.tattica, true, u, v);
  p.palla = inCampo(lato, u, v < 34 ? 0 : CAMPO.W);
  p.fermo = { tipo: 'rimessa' };
  tempo(p, tra(p, 8, 14), true);
  giocoFermo(p);
}

// ------------------------------------------------------------
//  Gol
// ------------------------------------------------------------
// Il VAR ferma il gioco e la decisione cambia. cosa: 'gol_annullato' | 'rigore' | 'rigore_revocato' | 'rosso';
// motivo: perche'. Chi guarda vede prima la chiamata, poi l'arbitro che comunica («A seguito di revisione...»).
function chiamaVar(p, lato, g, cosa, motivo, altro) {
  ev(p, 'var', lato, g, { cosa, motivo, ...(altro ?? {}) });
  tempo(p, CFG.VAR_SOSTA, true);
}

// Gol annullato dopo la revisione: fuorigioco (di chi segna), fallo in attacco su un difensore, o tocco di mano.
// Si riparte con una punizione per chi difendeva.
function golAnnullato(p, c, lato, tiroEv) {
  const D = p.sq[1 - lato], r = rndVar(p);
  const motivo = r < 0.6 ? 'fuorigioco' : r < 0.85 ? 'fallo_in_attacco' : 'mano';
  tiroEv.esito = 'annullato';
  if (motivo === 'fuorigioco') p.sq[lato].stat.fuorigioco++; else p.sq[lato].stat.falli++;
  const difensori = D.inCampo.filter((g) => g.rep === 'DEF'), su = difensori.length ? difensori[Math.floor(rndVar(p) * difensori.length)] : null;
  chiamaVar(p, lato, c, 'gol_annullato', motivo, motivo === 'fallo_in_attacco' && su ? { g2: su.id } : null);
  cambiaPossesso(p, Math.max(0, portiere(D)), 96, 34);
  p.slancio = 0; p.fermo = { tipo: 'punizione' };
}

function segna(p, c, lato, tiroEv) {
  if (CFG.VAR && tiroEv && rndVar(p) < CFG.VAR_GOL) return golAnnullato(p, c, lato, tiroEv);
  p.gol[lato]++; c.st.gol++;
  const e = ev(p, 'gol', lato, c, { ris: [p.gol[0], p.gol[1]] });
  if (p.ultimo && p.ultimo.l === lato && p.ultimo.id !== c.id) {
    e.assist = p.ultimo.id;
    const a = p.sq[lato].inCampo.find((g) => g.id === p.ultimo.id);
    if (a) a.st.assist++;
  }
  tempo(p, tra(p, 45, 60), true);
  giocoFermo(p);
  calcioInizio(p, 1 - lato);
}

// ------------------------------------------------------------
//  Tiro. o = { u, v, casa, pr, testa, punizione }: da dove (coordinate di chi attacca), il vantaggio di casa,
//  la pressione addosso (null se non c'e') e il tipo di conclusione.
//  Due passaggi come nel prototipo: prima se il tiro e' nello specchio, poi se il portiere ci arriva.
// ------------------------------------------------------------
export function tiro(p, c, o) {
  const L = p.poss, A = p.sq[L], D = p.sq[1 - L];
  const iGk = portiere(D), gk = iGk >= 0 ? D.inCampo[iGk] : null;
  const d = Math.hypot(CAMPO.L - o.u, 34 - o.v);
  const ang = clamp(1 - (Math.abs(o.v - 34) - 9) / 26, 0.2, 1);
  A.stat.tiri++; c.st.tiri++;

  const gesto = o.testa ? 'testa' : o.volo ? 'volo' : o.punizione ? 'punizione' : d > 20 ? 'lungo' : 'conclusione';
  let v = voto(c, gesto);
  // sulle punizioni il voto si schiaccia verso quello di un battitore qualunque: lo specialista resta piu' pericoloso,
  // ma senza segnarne una su sei (misura del 14/11: a 95 entrava il 17,6%)
  if (o.punizione) v = CFG.PUNIZIONE_RIF + (v - CFG.PUNIZIONE_RIF) * CFG.PESO_PUNIZIONE;
  // anche il bomber si schiaccia un po' verso il tiratore tipico del livello della partita (21/12/2026): resta piu' preciso, ma meno
  else if (CFG.PESO_TIRATORE !== 1) { const rif = CFG.TIRATORE_RIF + p.liv; v = rif + (v - rif) * CFG.PESO_TIRATORE; }
  let q = v + o.casa + (o.bonus ?? 0) - Math.max(0, d - 11) * CFG.MALUS_DISTANZA - (1 - ang) * CFG.MALUS_ANGOLO;
  if (o.testa) q -= CFG.MALUS_TESTA;
  if (o.punizione) q -= CFG.MALUS_BARRIERA;
  if (o.pr) q -= o.pr.voto * CFG.MALUS_PRESSIONE_TIRO * Math.min(1.6, o.pr.int / CFG.INT_RIF) * (1 - 0.6 * p.slancio);

  const e = ev(p, 'tiro', L, c, { da: xy(L, o.u, o.v), d: r1(d), dur: 1.5 });
  if (o.testa) e.testa = 1;
  if (o.punizione) e.pz = 1;
  tempo(p, 1.5);

  // murato da un difensore prima di arrivare in porta
  if (o.pr && !o.testa && !o.punizione && rnd(p) < CFG.P_RESPINTO * Math.min(1.6, o.pr.int) * (1 - 0.7 * p.slancio)) {
    const mu = Math.min(103, o.u + 4), mv = o.v + (34 - o.v) * 0.2;
    e.esito = 'respinto'; e.a = xy(L, mu, mv);
    const r = rnd(p);
    if (r < 0.32) return preparaAngolo(p, L, o.v);
    if (r < 0.57) { p.palla = inCampo(L, mu - 6, mv); p.slancio = 0; return; }   // la palla resta a chi attacca
    return cambiaPossesso(p, Math.max(0, o.pr.vicino), mu, mv);
  }

  if (rnd(p) >= duello(q, 62 + p.liv) * 2 * CFG.QUOTA_SPECCHIO) {
    const fuoriV = 34 + (rnd(p) < 0.5 ? -1 : 1) * tra(p, 4.4, 11);
    e.a = xy(L, CAMPO.L + 1.5, fuoriV);
    if (rnd(p) < 0.06) {
      e.esito = 'palo'; e.a = xy(L, CAMPO.L, fuoriV < 34 ? CAMPO.PORTA_V0 : CAMPO.PORTA_V1);
      if (rnd(p) < 0.5) return cambiaPossesso(p, Math.max(0, o.pr ? o.pr.vicino : iGk), 97, 34);
    } else e.esito = 'fuori';
    return preparaRinvio(p, 1 - L);
  }

  A.stat.inPorta++; c.st.inPorta++;
  e.a = xy(L, CAMPO.L, tra(p, CAMPO.PORTA_V0 + 0.5, CAMPO.PORTA_V1 - 0.5));
  // Il voto del portiere conta, ma schiacciato intorno al portiere tipico di quel livello: fra uno scarso e uno ottimo
  // devono ballare pochi punti di gol per tiro, non il doppio (misura del 13/11 sulle rose di Serie F). Chi non e' un
  // portiere (voto sotto 50) non viene schiacciato: in porta resta un disastro.
  let parata = gk ? voto(gk, 'parata') : 30;
  if (parata >= 50) { const rif = CFG.PORTIERE_RIF + p.liv; parata = rif + (parata - rif) * CFG.PESO_PORTIERE; }
  if (rnd(p) < duello(q, parata + CFG.VANTAGGIO_PORTIERE)) {
    e.esito = 'gol';
    return segna(p, c, L, e);
  }

  e.esito = 'parata';
  if (gk) { e.g2 = gk.id; gk.st.parate++; D.stat.parate++; }
  const r = rnd(p);
  // quanto spesso il portiere la blocca invece di respingerla dipende dalla sua presa
  if (gk && r < clamp(0.45 + ((gk.a.gk_handling ?? CFG.PRESA_RIF) - CFG.PRESA_RIF) / 160, 0.2, 0.7)) { e.presa = 1; cambiaPossesso(p, iGk, 99, 34); p.slancio = 0; tempo(p, tra(p, 5, 9), true); return; }
  if (r < 0.80) return preparaAngolo(p, L, o.v);
  // ribattuta: palla vagante in area
  if (rnd(p) < 0.4) {
    const pesi = A.inCampo.map((g) => (g === c || g.rep === 'GK' ? 0 : g.rep === 'ATT' ? 3 : g.rep === 'MID' ? 1.5 : 0.3));
    p.port = scegliPesato(p, pesi);
    const ru = tra(p, 92, 98), rv = tra(p, 26, 42);
    p.palla = inCampo(L, ru, rv);
    // la ribattuta: chi ci arriva per primo spesso la calcia al volo
    if (!o.ribattuta && rnd(p) < CFG.TIRO_SU_RIBATTUTA) return tiro(p, A.inCampo[p.port], { u: ru, v: rv, casa: o.casa, pr: o.pr ?? null, volo: true, ribattuta: true });
    return;
  }
  return cambiaPossesso(p, Math.max(0, o.pr ? o.pr.vicino : iGk), 96, 34);
}

// ------------------------------------------------------------
//  Palla respinta dalla difesa dentro l'area
// ------------------------------------------------------------
function respinta(p, iDif, u, v) {
  const L = p.poss, r = rnd(p);
  if (r < 0.27) return preparaAngolo(p, L, v);
  if (r < 0.38) return preparaRimessa(p, L, u - 10, v);
  const m = p.sq[1 - L].inCampo[iDif];
  ev(p, 'respinta', 1 - L, m, { a: xy(L, u, v) });
  cambiaPossesso(p, iDif, u, v);
}

// ------------------------------------------------------------
//  Cross in area: da azione, da calcio d'angolo o da punizione.
//  o = { casa, piazzato, tipo }
// ------------------------------------------------------------
export function crossInArea(p, c, u, v, o) {
  const L = p.poss, A = p.sq[L], D = p.sq[1 - L];
  A.stat.cross++;
  const it = scegliPesato(p, A.inCampo.map((g) => (g === c || g.rep === 'GK' ? 0
    : Math.max(0, voto(g, 'testa') - 35) * (g.rep === 'ATT' ? 2 : g.rep === 'MID' ? 1 : o.piazzato ? 1.4 : 0.15))));
  const im = scegliPesato(p, D.inCampo.map((g) => (g.rep === 'GK' ? 0 : g.rep === 'DEF' ? 3 : g.rep === 'MID' ? 1 : 0.3)));
  const t = A.inCampo[it], m = D.inCampo[im];
  const au = tra(p, 93, 99), av = tra(p, 27, 41);
  const riesce = rnd(p) < duello(voto(c, 'cross') + CFG.BONUS_CROSS + (o.piazzato ? 5 : 0) + o.casa, voto(m, 'aereo'));
  // m = chi marca: la scena lo porta sul punto di caduta insieme a chi riceve, cosi' il duello aereo si vede
  ev(p, o.tipo ?? 'cross', L, c, { da: xy(L, u, v), a: xy(L, au, av), g2: t.id, m: m.id, ok: riesce ? 1 : 0, dur: 2.5 });
  tempo(p, 2.5);
  p.palla = inCampo(L, au, av);
  if (!riesce) return respinta(p, im, au, av);
  if (rnd(p) < duello(voto(t, 'testa') + o.casa, voto(m, 'aereo') + CFG.VANTAGGIO_DIF_AEREO)) {
    p.port = it; p.ultimo = { l: L, id: c.id };
    if (rnd(p) < CFG.P_TIRO_SU_CROSS) {
      // tre volte su quattro e' un colpo di testa, altrimenti si colpisce al volo; un cross fatto bene aiuta chi conclude
      const diTesta = rnd(p) < 0.75;
      return tiro(p, t, { u: au, v: av, casa: o.casa, pr: { voto: voto(m, 'pressione'), int: 1.3, vicino: im }, testa: diTesta, volo: !diTesta, bonus: (voto(c, 'cross') - CFG.CROSS_RIF) * CFG.CROSS_SUL_TIRO });
    }
    return;   // controllo o sponda: l'azione continua dentro l'area
  }
  return respinta(p, im, au, av);
}

// ------------------------------------------------------------
//  Fallo di un difendente (autore) su chi ha la palla (vittima), nel punto [u, v] di chi attacca
// ------------------------------------------------------------
export function fallo(p, autore, vittima, u, v) {
  const L = p.poss, A = p.sq[L], D = p.sq[1 - L];
  D.stat.falli++; autore.st.falli++;
  const inArea = u > CAMPO.AREA_U && v > CAMPO.AREA_V0 && v < CAMPO.AREA_V1;
  ev(p, 'fallo', 1 - L, autore, { g2: vittima.id, a: xy(L, u, v) });

  // Il VAR sui falli in area. A volte la revisione toglie il rigore: il contatto era fuori area (punizione dal limite)
  // oppure il difensore ha preso il pallone (niente fallo, palla a chi difendeva). Altre volte e' il VAR ad assegnarlo.
  let rigoreDalVar = false;
  if (CFG.VAR && inArea) {
    const r0 = rndVar(p);
    if (r0 < CFG.VAR_RIGORE_TOLTO) {
      if (rndVar(p) < 0.5) {
        chiamaVar(p, 1 - L, autore, 'rigore_revocato', 'nessun_fallo');
        D.stat.falli--; autore.st.falli--;
        cambiaPossesso(p, Math.max(0, D.inCampo.indexOf(autore)), u, v); p.slancio = 0;
        return;
      }
      chiamaVar(p, 1 - L, autore, 'rigore_revocato', 'fuori_area');
      p.palla = inCampo(L, CAMPO.AREA_U - 1, v);
      p.port = Math.max(0, A.inCampo.indexOf(vittima));
      p.fermo = { tipo: 'punizione' };
      tempo(p, tra(p, 18, 30), true);
      return;
    }
    rigoreDalVar = r0 < CFG.VAR_RIGORE_TOLTO + CFG.VAR_RIGORE_DATO;
  }

  const pRosso = CFG.P_ROSSO + (p.slancio > 0.7 && u > 70 ? CFG.ROSSO_CHIARA : 0);
  const pGiallo = (CFG.P_GIALLO * (1 + 1.5 * p.slancio) + (inArea ? 0.2 : 0)) * (autore.gialli ? CFG.GIALLO_AMMONITO : 1);
  const r = rnd(p);
  if (r < pRosso) {
    // il rosso diretto a volte arriva dopo la revisione: in campo era stato un giallo, o niente
    if (CFG.VAR && rndVar(p) < CFG.VAR_ROSSO) chiamaVar(p, 1 - L, autore, 'rosso', p.slancio > 0.7 && u > 70 ? 'chiara_occasione' : 'grave_fallo');
    ev(p, 'rosso', 1 - L, autore);
    espelli(p, 1 - L, autore);
  } else if (r < pRosso + pGiallo) {
    autore.gialli++; D.stat.gialli++;
    ev(p, 'giallo', 1 - L, autore);
    if (autore.gialli >= 2) { ev(p, 'rosso', 1 - L, autore, { doppio: 1 }); espelli(p, 1 - L, autore); }
  }

  if (rigoreDalVar) { const m = rndVar(p); chiamaVar(p, 1 - L, autore, 'rigore', m < 0.55 ? 'fallo' : m < 0.8 ? 'trattenuta' : 'mano'); }

  // infortunio da contatto: i falli fanno male, e quelli di chi difende duro di piu'
  if (CFG.INFORTUNI && !p.infAttesa && rndInf(p) < CFG.INF_FALLO * D.difesa.duro * (0.6 + (autore.a.mentality_aggression ?? 60) / 160) * (1 - Math.min(30, p.sq[L].medicoInf ?? 0) / 100)) p.infAttesa = { lato: L, id: vittima.id, contatto: 1 };

  p.palla = inCampo(L, u, v);
  p.port = Math.max(0, A.inCampo.indexOf(vittima));
  p.fermo = { tipo: inArea ? 'rigore' : 'punizione' };
  if (inArea) A.stat.rigori++;
  tempo(p, tra(p, 18, 30) + (inArea ? 40 : 0), true);
  giocoFermo(p);
}

// ------------------------------------------------------------
//  I calci di rigore dopo i supplementari. Cinque a testa, poi a oltranza; si ferma appena una squadra non puo'
//  piu' essere raggiunta. Tirano i giocatori di movimento in campo, dal migliore dal dischetto in giu', e si
//  ricomincia il giro se servono piu' tiri di quanti sono. La probabilita' e' quella dei rigori in partita.
//  Non contano come gol ne' come tiri nelle statistiche: scrivono p.rigori = [casa, ospite] e p.serieRigori.
// ------------------------------------------------------------
// Si gioca un tiro per passo del motore (tempo 5), cosi' chi guarda li riceve uno alla volta come il resto.
export function iniziaRigori(p) {
  const ordine = (sq) => sq.inCampo.filter((g) => g.rep !== 'GK').sort((x, y) => voto(y, 'rigore') - voto(x, 'rigore') || x.id - y.id);
  const primo = rnd(p) < 0.5 ? 0 : 1;
  p.rig = { chi: [ordine(p.sq[0]), ordine(p.sq[1])], gk: [0, 1].map((l) => { const i = portiere(p.sq[l]); return i >= 0 ? p.sq[l].inCampo[i] : null; }), primo, segnati: [0, 0], tirati: [0, 0], serie: [], n: 0 };
  ev(p, 'rigori_inizio', primo, null, { ris: [p.gol[0], p.gol[1]] });
  p.tm = 5; p.s = 0; p.fermo = null;
  tempo(p, 90, true);
}
function rigoriDecisi(R) {
  const { tirati, segnati } = R, restano = [0, 1].map((l) => Math.max(0, CFG.RIG_SERIE - tirati[l]));
  if (tirati[0] <= CFG.RIG_SERIE && tirati[1] <= CFG.RIG_SERIE && (tirati[0] < CFG.RIG_SERIE || tirati[1] < CFG.RIG_SERIE)) return segnati[0] > segnati[1] + restano[1] || segnati[1] > segnati[0] + restano[0];
  return tirati[0] === tirati[1] && segnati[0] !== segnati[1];   // serie finita o oltranza: si decide a parita' di tiri
}
// Un tiro della serie. Ritorna true quando la serie e' decisa (p.rigori e p.serieRigori sono scritti).
export function tiroDiRigori(p) {
  const R = p.rig, L = R.n % 2 === 0 ? R.primo : 1 - R.primo, lista = R.chi[L];
  R.n++;
  if (lista.length) {
    const c = lista[R.tirati[L] % lista.length], por = R.gk[1 - L];
    const pGol = clamp(0.76 + (voto(c, 'rigore') - (por ? voto(por, 'parata') : 30)) / 250, 0.6, 0.9);
    const r = rnd(p), esito = r < pGol ? 'gol' : r < pGol + (1 - pGol) * 0.6 && por ? 'parata' : 'fuori';
    R.tirati[L]++; if (esito === 'gol') R.segnati[L]++;
    const e = ev(p, 'rigori_tiro', L, c, { esito, n: R.tirati[L], oltranza: R.tirati[L] > CFG.RIG_SERIE ? 1 : 0, rig: [R.segnati[0], R.segnati[1]] });
    if (por) e.g2 = por.id;
    // dove va il pallone, come per i rigori in partita: serve a chi lo disegna
    e.da = xy(L, 94, 34); e.a = xy(L, CAMPO.L + (esito === 'fuori' ? 1.5 : 0), esito === 'gol' ? (rnd(p) < 0.5 ? 31.2 : 36.8) : esito === 'parata' ? (rnd(p) < 0.5 ? 32 : 36) : (rnd(p) < 0.5 ? 28.5 : 39.5));
    R.serie.push({ l: L, g: c.id, esito });
  } else R.tirati[L]++;   // nessuno puo' tirare (non dovrebbe succedere): tiro perso
  tempo(p, CFG.RIG_SOSTA, true);
  if (!rigoriDecisi(R) && R.n < CFG.RIG_MAX * 2) return false;
  if (R.segnati[0] === R.segnati[1]) R.segnati[rnd(p) < 0.5 ? 0 : 1]++;   // la monetina, oltre RIG_MAX
  p.rigori = R.segnati; p.serieRigori = R.serie;
  ev(p, 'rigori_fine', R.segnati[0] > R.segnati[1] ? 0 : 1, null, { rig: [R.segnati[0], R.segnati[1]] });
  return true;
}

function migliore(sq, gesto) {
  let best = 0, vBest = -1;
  sq.inCampo.forEach((g, i) => { if (g.rep === 'GK') return; const x = voto(g, gesto); if (x > vBest) { vBest = x; best = i; } });
  return best;
}

// Chi batte: quello scelto dall'allenatore (sq.battitori) se e' in campo, altrimenti il migliore in quel gesto.
function battitore(sq, gesto, cosa) {
  const id = sq.battitori?.[cosa];
  if (id != null) { const i = sq.inCampo.findIndex((g) => g.id === id); if (i >= 0) return i; }
  return migliore(sq, gesto);
}

// ------------------------------------------------------------
//  Calci piazzati. Ritornano true se hanno risolto loro l'azione, false se il gioco riprende normalmente.
// ------------------------------------------------------------
export function calcioAngolo(p, casa) {
  const L = p.poss, A = p.sq[L];
  const [u, v] = inSquadra(L, p.palla);
  p.fermo = null;
  p.port = battitore(A, 'cross', 'angoli');
  crossInArea(p, A.inCampo[p.port], u, v, { casa, piazzato: true, tipo: 'angolo' });
  return true;
}

export function calcioPunizione(p, casa) {
  const L = p.poss, A = p.sq[L];
  const [u, v] = inSquadra(L, p.palla);
  const d = Math.hypot(CAMPO.L - u, 34 - v);
  p.fermo = null;
  if (d <= 30 && Math.abs(v - 34) < 18 && rnd(p) < 0.55) {
    p.port = battitore(A, 'punizione', 'punizioni');
    tiro(p, A.inCampo[p.port], { u, v, casa, pr: null, punizione: true });
    return true;
  }
  if (u > 62) {
    p.port = battitore(A, 'cross', 'punizioni');
    crossInArea(p, A.inCampo[p.port], u, v, { casa, piazzato: true, tipo: 'punizione_cross' });
    return true;
  }
  ev(p, 'punizione', L, A.inCampo[p.port], { a: xy(L, u, v) });
  return false;
}

export function calcioRigore(p) {
  const L = p.poss, A = p.sq[L], D = p.sq[1 - L];
  p.fermo = null;
  p.port = battitore(A, 'rigore', 'rigori');
  const c = A.inCampo[p.port];
  const iGk = portiere(D), gk = iGk >= 0 ? D.inCampo[iGk] : null;
  A.stat.tiri++; c.st.tiri++;
  p.palla = inCampo(L, 94, 34);
  const pGol = clamp(0.76 + (voto(c, 'rigore') - (gk ? voto(gk, 'parata') : 30)) / 250, 0.6, 0.9);
  const e = ev(p, 'rigore', L, c, { da: xy(L, 94, 34), dur: 2 });
  tempo(p, 2);
  const r = rnd(p);
  if (r < pGol) {
    A.stat.inPorta++; c.st.inPorta++;
    e.esito = 'gol'; e.a = xy(L, CAMPO.L, rnd(p) < 0.5 ? 31.2 : 36.8);
    p.ultimo = null;
    return segna(p, c, L);
  }
  if (r < pGol + (1 - pGol) * 0.6 && gk) {
    A.stat.inPorta++; c.st.inPorta++;
    e.esito = 'parata'; e.g2 = gk.id; e.a = xy(L, CAMPO.L, rnd(p) < 0.5 ? 32 : 36);
    gk.st.parate++; D.stat.parate++;
    if (rnd(p) < 0.5) return preparaAngolo(p, L, rnd(p) < 0.5 ? 0 : 68);
    cambiaPossesso(p, iGk, 99, 34); p.slancio = 0;
    return;
  }
  e.esito = 'fuori'; e.a = xy(L, CAMPO.L + 1.5, rnd(p) < 0.5 ? 28.5 : 39.5);
  preparaRinvio(p, 1 - L);
}
