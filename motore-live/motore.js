// ============================================================
//  MOTORE AZIONE PER AZIONE — LA PARTITA
//
//  Uso:
//    const p = creaPartita(casa, ospite, { seme });
//    avanza(p);                    // tutta la partita
//    avanza(p, 1800);              // oppure fino al secondo 1800, poi di nuovo
//    ordina(p, 0, { tipo: 'tattica', mentalita: 1 });   // vale dall'azione successiva
//
//  La partita "p" e' un oggetto di soli dati (si puo' salvare in JSON e
//  riprendere): stesso seme e stessi ordini = stessa partita, azione per azione.
//
//  Ogni giro del ciclo e' UNA azione di UN giocatore in UN punto del campo:
//  un passaggio, un dribbling, una conduzione, un cross, un tiro, un calcio
//  piazzato. Ogni azione scrive uno o piu' eventi in p.eventi.
// ============================================================

import { rnd, tra, scegliPesato } from './rng.js';
import { CAMPO, REP, clamp, inCampo, basiDaSlot, schieramenti } from './campo.js';
import { CFG, PIANI, DIFESE, fattoreCondizione, infortunio, sostituzioniInfortunio, voto, duello, ev, xy, r1, tempo, segui, pressione, forzaPressione, cambiaPossesso, minuto } from './base.js';
import { tiro, crossInArea, fallo, calcioInizio, calcioAngolo, calcioPunizione, calcioRigore, preparaRinvio, preparaRimessa, iniziaRigori, tiroDiRigori } from './esiti.js';
import { giocoFermo } from './pilota.js';
import { assegna } from './ruoli.js';

export { CFG } from './base.js';
export { PILOTA } from './pilota.js';

// ------------------------------------------------------------
//  Preparazione
// ------------------------------------------------------------
const statSquadra = () => ({ tiri: 0, inPorta: 0, passT: 0, passR: 0, angoli: 0, falli: 0, gialli: 0, rossi: 0,
  fuorigioco: 0, parate: 0, dribT: 0, dribR: 0, contrasti: 0, intercetti: 0, cross: 0, rigori: 0 });
const statGiocatore = () => ({ gol: 0, assist: 0, tiri: 0, inPorta: 0, passT: 0, passR: 0, chiave: 0, dribT: 0, dribR: 0,
  contrasti: 0, intercetti: 0, falli: 0, parate: 0 });

// ruolo, compito, su e bonus li riempie "assegna" (ruoli.js); rateBase e' il consumo senza compiti
function giocatore(g, slot, base) {
  const repNaturale = REP[g.posizioni?.[0]] ?? 'MID';
  const rateBase = (clamp(1.25 - (g.a.stamina ?? 65) / 100, 0.3, 0.9) / 5400) * (repNaturale === 'GK' ? 0.25 : 1);
  return {
    id: g.id, ...(g.pid != null ? { pid: g.pid } : {}), nome: g.nome, ovr: g.ovr, posizioni: g.posizioni ?? [], repNaturale,   // pid: solo per la telecronaca, non entra nei conti
    slot: slot ?? null, rep: slot ? REP[slot] : null, base: base ?? null, a: g.a, alt: g.altezza ?? null, eta: g.eta ?? null, cond: g.condizione ?? 100,
    ruolo: null, compito: null, su: 0, bonus: 0,
    fatica: 0, gialli: 0, entrato: slot ? 0 : null,
    rateBase, rateFatica: rateBase, rateNeutro: rateBase, sforzo: 0,
    st: statGiocatore(),
  };
}

// squadra = { nome, sigla, slots: ['GK','LB',...], titolari: [{ id, nome, posizioni, ovr, a }], panchina: [...],
//             mentalita: -5..+5 e velocita: 0..10 (il piano partita, come li sceglie l'allenatore),
//             familiarita: 0..1 (indice FTSG: media modulo + piano; assente = 1, nessun malus),
//             tattica: { mentalita: -2..2, velocita: -1..1, pressing: -1..1, linea: -1..1 } (vince su quelli), pilota: true,
//             ruoli: ['terzino_offensivo', null, ...], compiti: ['attacco', null, ...] }
// ruoli e compiti sono facoltativi, uno per titolare nell'ordine degli slot, come nella tabella lineups:
// null = ruolo base, null o 'equilibrio' = nessun compito.
function preparaSquadra(s) {
  const basi = basiDaSlot(s.slots);
  const piano = PIANI[s.piano] ?? PIANI.equilibrato, difesa = DIFESE[s.difesa] ?? DIFESE.equilibrato;
  // la mentalita' e la velocita' di manovra del piano: nel motore la mentalita' va da -2 a +2 (i gradini di prima,
  // -1..2, restano validi) e la velocita' da -1 (lenta) a +1 (veloce); 5 = velocita' normale
  const mentalita = clamp(Number(s.mentalita) || 0, -5, 5) / 2.5;
  const velocita = (clamp(Number.isFinite(Number(s.velocita)) && s.velocita != null ? Number(s.velocita) : 5, 0, 10) - 5) / 5;
  const tattica = { mentalita, velocita, pressing: difesa.pressing, linea: difesa.linea, ...(s.tattica ?? {}) };
  // familiarita' col modulo e col piano (0..1, l'indice FTSG): senza il dato vale piena, nessun malus
  const familiarita = Number.isFinite(Number(s.familiarita)) && s.familiarita != null ? clamp(Number(s.familiarita), 0, 1) : 1;
  const malusFam = CFG.FAM_MALUS * (1 - familiarita);
  // la condizione d'ingresso conta solo dove la partita lo dice (condConta, dal 15/12/2026): le partite registrate prima
  // si rigiocano senza, come le hanno viste gli allenatori
  const condConta = !!s.condConta;
  const conFam = (x) => { x.fam = x.repNaturale === 'GK' ? 0 : malusFam; x.fc = condConta ? fattoreCondizione(x.cond) : 1; return x; };
  return {
    piano, difesa,
    nome: s.nome, sigla: s.sigla ?? s.nome.slice(0, 3).toUpperCase(),
    inCampo: s.titolari.map((g, i) => {
      const x = giocatore(g, s.slots[i], basi[i]);
      x.rateBase *= difesa.fatica; x.rateFatica *= difesa.fatica;
      if (s.ruoli?.[i] || s.compiti?.[i]) assegna(x, basi[i], s.ruoli?.[i], s.compiti?.[i]);
      return conFam(x);
    }),
    panchina: (s.panchina ?? []).map((g) => { const x = giocatore(g); x.rateBase *= difesa.fatica; x.rateFatica *= difesa.fatica; return conFam(x); }),
    familiarita,
    usciti: [], tattica, tatticaBase: { ...tattica },
    cambi: 0, finestre: 0, pilota: s.pilota !== false, scartoPilota: 0, ordini: [], stat: statSquadra(),
    // chi batte i calci piazzati, scelto dall'allenatore: { rigori, punizioni, angoli } con l'id del giocatore.
    // Vale finche' quel giocatore e' in campo; altrimenti (o senza scelta) batte il migliore, come prima.
    battitori: s.battitori ?? null,
    // il reparto medico (in %): riduce probabilita' e punti degli affaticamenti nel dopo-partita (ufficiale.js)
    medicoAff: s.medicoAff ?? 0,
    // il reparto medico (in %) sugli infortuni in partita, da sforzo e da contatto (20/12/2026, committente)
    medicoInf: s.medicoInf ?? 0,
  };
}

export function creaPartita(casa, ospite, opt = {}) {
  const p = {
    v: 1, seme: (opt.seme ?? 1) | 0, semeInf: ((opt.seme ?? 1) ^ 0x5bd1e995) | 0, infAttesa: null, semeVar: ((opt.seme ?? 1) ^ 0x27d4eb2f) | 0, campoNeutro: !!opt.campoNeutro,
    sq: [preparaSquadra(casa), preparaSquadra(ospite)],
    t: 0, tm: 1, s: 0, rec: [0, 0], primo: 0,
    liv: 0, poss: 0, port: 0, palla: [CAMPO.L / 2, CAMPO.W / 2], slancio: 0, fermo: null, ultimo: null,
    rif: [CAMPO.L / 2, CAMPO.W / 2], tRif: 0,
    gol: [0, 0], possSec: [0, 0], finita: false, eventi: [],
    // Partite che devono avere un vincitore (eliminatorie): se alla fine dei 90' il conto e' pari (contando lo
    // scarto dell'andata, visto dalla squadra di casa) si giocano due supplementari da 15' e poi, se serve, i rigori.
    suppl: !!opt.supplementari, scartoAndata: opt.scartoAndata | 0, gol90: null, rigori: null,
  };
  // livello della partita: i riferimenti assoluti (lo specchio della porta, la voglia di tirare) si spostano con la
  // forza media delle due squadre, altrimenti tra squadre forti piovono gol e tra squadre deboli non segna nessuno
  const tit = [...p.sq[0].inCampo, ...p.sq[1].inCampo];
  p.liv = r1(tit.reduce((n, g) => n + g.ovr, 0) / tit.length - CFG.LIVELLO_RIF);
  p.rec = [60 + Math.floor(rnd(p) * 150), 150 + Math.floor(rnd(p) * 240)];
  for (const sq of p.sq) sq.scartoPilota = Math.floor(rnd(p) * 7);
  p.primo = rnd(p) < 0.5 ? 0 : 1;
  ev(p, 'inizio', null, null, { tempo: 1 });
  calcioInizio(p, p.primo);
  return p;
}

// ------------------------------------------------------------
//  Il quadro dell'azione: chi ha palla, dove sono tutti, chi gli sta addosso
// ------------------------------------------------------------
function quadro(p) {
  const L = p.poss, A = p.sq[L], D = p.sq[1 - L];
  if (p.port >= A.inCampo.length) p.port = A.inCampo.length - 1;
  segui(p, p.t);
  const { pA, pD, linea, bu, bv } = schieramenti(p);
  const pr = pressione(D, pD, bu, bv, true);
  return { L, A, D, c: A.inCampo[p.port], bu, bv, pA, pD, linea, pr,
    forzaPr: forzaPressione(p, D, pr, bu, true), casa: L === 0 && !p.campoNeutro ? CFG.VANTAGGIO_CASA : 0 };
}

// ------------------------------------------------------------
//  Passaggio. o = { vicini, bonus, tipo }
// ------------------------------------------------------------
function passaggio(p, k, o = {}) {
  const { L, A, D, c, bu, bv, pA, pD } = k;
  const vel = A.tattica.velocita ?? 0;
  const spinta = Math.max(0.2, 1 + (A.tattica.mentalita < 0 ? 0.15 : CFG.MENT_SPINTA) * A.tattica.mentalita + CFG.VEL_SPINTA * vel + 1.5 * p.slancio + ((c.a.mentality_vision ?? 60) - 60) / 80);
  const pesi = pA.map((q, i) => {
    if (i === p.port) return 0;
    const g = A.inCampo[i];
    if (g.rep === 'GK') return bu < 38 && !o.vicini ? 0.12 : 0;
    const dx = q[0] - bu, dist = Math.hypot(dx, q[1] - bv);
    let dMin = 99;
    for (let j = 0; j < pD.length; j++) { const d = Math.hypot(pD[j][0] - q[0], pD[j][1] - q[1]); if (d < dMin) dMin = d; }
    const wDist = Math.exp(-(((dist - 14) / 13) ** 2)) + (o.vicini ? 0 : 0.05);
    const wAvanti = dx >= 0 ? 1 + (dx / 15) * spinta : 0.55;
    const wPiano = (q[1] < 16 || q[1] > 52 ? A.piano.fasce : 1) * (g.rep === 'ATT' && dx > 25 ? A.piano.lancio : 1);
    const wMarcato = (g.slot === 'ST' || g.slot === 'CF') && q[0] > CFG.MARCATURA_DA ? CFG.MARCATURA_PUNTA : 1;
    return wDist * wAvanti * wPiano * wMarcato * clamp(dMin / 7, 0.25, 1.4) + 1e-6;
  });
  const r = scegliPesato(p, pesi), t = A.inCampo[r];
  let tu = pA[r][0] + tra(p, -2.5, 2.5), tv = clamp(pA[r][1] + tra(p, -2.5, 2.5), 1, 67);
  if (tu > bu) tu = Math.min(tu, Math.max(k.linea - 0.3, bu));
  tu = clamp(tu, 1, 104);

  // filtrante: la palla va nello spazio dietro la linea, il compagno ci corre
  let filtrante = false;
  if (!o.vicini && (t.rep === 'ATT' || t.rep === 'MID') && pA[r][0] - bu > 3 && k.linea - pA[r][0] < 9 && k.linea < 92
      && rnd(p) < CFG.P_FILTRANTE * A.piano.filtrante * (1 + CFG.VEL_FILTRANTE * vel) * (1 + p.slancio) * (c.slot === 'CAM' ? CFG.FILTRANTE_CAM : 1)) {
    filtrante = true;
    tu = Math.min(99, k.linea + tra(p, 5, 12)); tv = tv + (34 - tv) * 0.25;
  }

  const dist = Math.hypot(tu - bu, tv - bv), lungo = dist > 30;
  const pm = pressione(D, pD, tu, tv);
  const iVicino = Math.max(0, pm.vicino);
  const malus = Math.max(0, dist - 12) * CFG.MALUS_LUNGO * A.piano.sconto + Math.max(0, tu - bu) * CFG.MALUS_AVANTI + (filtrante ? 10 : 0);
  // chi protegge bene il pallone (controllo, agilita', equilibrio, forza) gioca meglio anche con l'uomo addosso
  const vp = voto(c, lungo ? 'lancio' : 'passaggio') + CFG.BONUS_PASSAGGIO + (o.bonus ?? 0) + k.casa - malus - CFG.VEL_PRECISIONE * vel
    + CFG.PESO_PROTEZIONE * (voto(c, 'protezione') - CFG.PROTEZIONE_RIF);
  const riesce = rnd(p) < duello(vp, 0.5 * k.forzaPr + 0.5 * forzaPressione(p, D, pm, tu) + D.difesa.pressa);

  A.stat.passT++; c.st.passT++;
  const tocco = CFG.SEC_TOCCO * (1 - CFG.VEL_TOCCO * vel);
  const dur = tra(p, tocco * 0.5, tocco * 1.5) + dist / CFG.VEL_PALLA;
  const e = ev(p, o.tipo ?? (filtrante ? 'filtrante' : lungo ? 'lancio' : 'passaggio'), L, c,
    { da: xy(L, bu, bv), a: xy(L, tu, tv), g2: t.id, ok: riesce ? 1 : 0, dur: r1(dur) });
  segui(p, p.t + dur - dist / CFG.VEL_PALLA);   // finche' la tiene, il blocco gli si sistema davanti: poi resta il volo
  tempo(p, dur);

  if (filtrante && rnd(p) < CFG.P_FUORIGIOCO[D.tattica.linea + 1] * D.difesa.fg) {
    e.ok = 0; e.fg = 1;
    A.stat.fuorigioco++;
    ev(p, 'fuorigioco', L, t, { a: xy(L, tu, tv) });
    cambiaPossesso(p, iVicino, tu, tv);
    p.fermo = { tipo: 'punizione' };
    tempo(p, tra(p, 14, 20), true);
    return giocoFermo(p);
  }

  if (riesce) {
    A.stat.passR++; c.st.passR++;
    p.ultimo = { l: L, id: c.id };
    p.port = r; p.palla = inCampo(L, tu, tv);
    p.slancio *= CFG.CALO_SLANCIO;
    if (D.tattica.pressing > 0 && bu < 55) p.slancio = Math.min(1, p.slancio + 0.06 * D.tattica.pressing);
    if (filtrante) {
      const dif = D.inCampo[iVicino];
      if (rnd(p) < duello(voto(t, 'scatto') + 4 + D.difesa.buco + CFG.SCATTO_LINEA_ALTA * Math.max(0, D.tattica.linea), voto(dif, 'scatto'))) {
        // lanciato a rete: se dietro la linea c'e' campo, se lo prende tutto fino al limite dell'area.
        // E' il prezzo della linea alta: piu' campo si lascia alle spalle, piu' lontano arriva chi scappa.
        p.slancio = 1; c.st.chiave++;
        if (tu < 88) {
          const au = tra(p, 90, 94), av = tv + (34 - tv) * 0.55;
          ev(p, 'conduzione', L, t, { da: xy(L, tu, tv), a: xy(L, au, av), lanciato: 1, dur: r1((au - tu) / 7.5) });
          tempo(p, (au - tu) / 7.5);
          p.palla = inCampo(L, au, av);
          p.ultimo = { l: L, id: c.id };
          // solo davanti al portiere, a meno che un difensore non rientri in tempo
          if (rnd(p) < CFG.P_UNO_CONTRO_UNO) return tiro(p, t, { u: au, v: av, casa: k.casa, pr: null });
          p.slancio = 0.5;
        }
      } else if (rnd(p) < 0.5) {
        D.stat.intercetti++; dif.st.intercetti++;
        ev(p, 'intercetto', 1 - L, dif, { a: xy(L, tu, tv) });
        cambiaPossesso(p, iVicino, tu, tv);
      }
    }
    return;
  }

  const r2 = rnd(p);
  const pFallo = CFG.P_FALLO_SU_PASSAGGIO * D.difesa.fallo * (tu > CAMPO.AREA_U && tv > CAMPO.AREA_V0 && tv < CAMPO.AREA_V1 ? CFG.FALLO_IN_AREA : 1);
  if (r2 < pFallo) { e.ok = 1; p.port = r; return fallo(p, D.inCampo[iVicino], t, tu, tv); }
  if (r2 < pFallo + CFG.P_FUORI) {
    if (tu > 96 && rnd(p) < 0.5) { e.a = xy(L, CAMPO.L + 1, tv); return preparaRinvio(p, 1 - L); }
    e.a = xy(L, tu, tv < 34 ? 0 : CAMPO.W);
    return preparaRimessa(p, 1 - L, CAMPO.L - tu, CAMPO.W - tv);
  }
  // intercetto: di norma chi marca il destinatario, a volte chi sta sulla traiettoria
  let iInt = iVicino, f = 0.8;
  if (rnd(p) < 0.35) {
    const meta = pressione(D, pD, (bu + tu) / 2, (bv + tv) / 2);
    if (meta.vicino >= 0) { iInt = meta.vicino; f = 0.5; }
  }
  const iu = bu + (tu - bu) * f, iv = bv + (tv - bv) * f;
  const dif = D.inCampo[iInt];
  D.stat.intercetti++; dif.st.intercetti++;
  e.a = xy(L, iu, iv);
  ev(p, 'intercetto', 1 - L, dif, { a: xy(L, iu, iv) });
  cambiaPossesso(p, iInt, iu, iv);
}

// ------------------------------------------------------------
//  Il portiere rimette in gioco: corto sui difensori o lungo sulle punte
// ------------------------------------------------------------
function distribuzione(p, k, rinvio) {
  const { L, A, D, c, bu, bv, pA, pD } = k;
  if (rnd(p) < 0.55) return passaggio(p, k, { vicini: true, bonus: 12, tipo: rinvio ? 'rinvio' : undefined });
  const i = scegliPesato(p, A.inCampo.map((g) => (g.rep === 'ATT' ? 3 : g.rep === 'MID' ? 1.5 : 0)));
  const t = A.inCampo[i];
  const tu = clamp(pA[i][0] + tra(p, 5, 15), 40, 72), tv = clamp(pA[i][1] + tra(p, -4, 4), 3, 65);
  const pm = pressione(D, pD, tu, tv), iDif = Math.max(0, pm.vicino), dif = D.inCampo[iDif];
  const vince = rnd(p) < duello(voto(t, 'aereo') + (voto(c, 'rinvio') - 65) * 0.3 + k.casa, voto(dif, 'aereo') + 3);
  A.stat.passT++; c.st.passT++;
  const dur = 2 + Math.hypot(tu - bu, tv - bv) / 18;
  ev(p, rinvio ? 'rinvio' : 'lancio', L, c, { da: xy(L, bu, bv), a: xy(L, tu, tv), g2: t.id, ok: vince ? 1 : 0, lungo: 1, dur: r1(dur) });
  segui(p, p.t + 2);
  tempo(p, dur);
  if (vince) { A.stat.passR++; c.st.passR++; p.port = i; p.palla = inCampo(L, tu, tv); p.ultimo = null; return; }
  D.stat.intercetti++; dif.st.intercetti++;
  ev(p, 'intercetto', 1 - L, dif, { a: xy(L, tu, tv), aereo: 1 });
  cambiaPossesso(p, iDif, tu, tv);
}

// Un passo verso la porta: avanti, stringendo un po' verso il centro
function avanti(p, bu, bv, metri) {
  const dx = CAMPO.L - bu, dy = (34 - bv) * 0.5, n = Math.hypot(dx, dy) || 1;
  return [clamp(bu + (dx / n) * metri, 1, 103), clamp(bv + (dy / n) * metri + tra(p, -2, 2), 1, 67)];
}

const FATT_DRIBBLING = { GK: 0, DEF: 0.45, MID: 1, ATT: 1.5 };

// ------------------------------------------------------------
//  Una azione a palla in gioco
// ------------------------------------------------------------
function azione(p) {
  const k = quadro(p);
  const { L, A, D, c, bu, bv, pr } = k;
  if (c.rep === 'GK') return distribuzione(p, k, false);

  // ---- conclusione ----
  const dPorta = Math.hypot(CAMPO.L - bu, 34 - bv);
  if (dPorta < 34) {
    const ang = clamp(1 - (Math.abs(bv - 34) - 9) / 26, 0.2, 1);
    const pTiro = CFG.P_TIRO * Math.exp(-dPorta / CFG.DIST_TIRO) * ang
      * (0.55 + (voto(c, dPorta > 20 ? 'lungo' : 'conclusione') - p.liv) / 140)
      * (1 + (A.tattica.mentalita < 0 ? CFG.MENT_TIRO_DIF : CFG.MENT_TIRO) * A.tattica.mentalita) * (1 + 0.6 * p.slancio) * (dPorta > 20 ? A.piano.lungo : A.piano.vicino)
      * (c.slot === 'ST' || c.slot === 'CF' ? CFG.TIRO_PUNTA : 1);
    if (rnd(p) < pTiro) {
      // lo scarico (21/12/2026): il centravanti con l'uomo addosso la mette all'indietro per chi arriva a rimorchio
      // (trequartista, ala, mezzala), che calcia libero dal limite. L'occasione resta, il gol lo fa un altro e a lui
      // va l'assist: in Serie F le punte facevano due terzi dei gol.
      if (CFG.SCARICO_PUNTA > 0 && dPorta <= 20 && (c.slot === 'ST' || c.slot === 'CF') && rnd(p) < CFG.SCARICO_PUNTA) {
        const PESO_RIMORCHIO = { LW: 3, RW: 3, CAM: 3, LM: 2, RM: 2, CM: 1.5, CDM: 0.6, ST: 0.8, CF: 0.8 };
        const ir = scegliPesato(p, A.inCampo.map((g) => (g === c || g.espulso ? 0
          : (PESO_RIMORCHIO[g.slot] ?? 0.2) * Math.max(1, voto(g, 'conclusione') - 40))));
        const t = A.inCampo[ir];
        if (t && t !== c) {
          const au = clamp(bu - tra(p, 6, 11), 80, 94), av = clamp(34 + (bv - 34) * 0.3 + tra(p, -7, 7), 18, 50);
          A.stat.passT++; c.st.passT++; A.stat.passR++; c.st.passR++; c.st.chiave++;
          const dur = r1(0.6 + Math.hypot(au - bu, av - bv) / CFG.VEL_PALLA);
          ev(p, 'passaggio', L, c, { da: xy(L, bu, bv), a: xy(L, au, av), g2: t.id, ok: 1, dur, scarico: 1 });
          tempo(p, dur);
          p.port = ir; p.palla = inCampo(L, au, av); p.ultimo = { l: L, id: c.id };
          return tiro(p, t, { u: au, v: av, casa: k.casa, pr: null, bonus: A.piano.qualita });
        }
      }
      return tiro(p, c, { u: bu, v: bv, casa: k.casa, pr, bonus: dPorta > 20 ? 0 : A.piano.qualita });
    }
  }

  // ---- cross dal fondo ----
  if (bu > (c.slot === 'LM' || c.slot === 'RM' ? CFG.CROSS_ESTERNI_DA : 76) && (bv < 16 || bv > 52) && rnd(p) < CFG.P_CROSS * A.piano.cross) {
    tempo(p, tra(p, 1, 2.5));
    return crossInArea(p, c, bu, bv, { casa: k.casa });
  }

  // ---- la fuga sulla fascia: l'uomo di fascia punta il fondo di corsa ----
  // Conta la velocita': ci prova piu' spesso chi e' veloce, e riesce se e' piu' veloce di chi lo marca. Se arriva
  // sul fondo la mette in mezzo. E' quello che rende utile mettere uomini rapidi sulle fasce.
  if (CFG.P_FUGA > 0 && c.rep !== 'GK' && (bv < 16 || bv > 52) && bu > CFG.FUGA_DA && bu < CFG.FUGA_A) {
    const sc = voto(c, 'scatto');
    if (rnd(p) < CFG.P_FUGA * A.piano.cross * clamp(1 + (sc - CFG.FUGA_RIF) / 18, 0.15, 2.4)) {
      const dif = pr.vicino >= 0 ? D.inCampo[pr.vicino] : null;
      const metri = tra(p, 13, 20), au = Math.min(98, bu + metri), av = bv < 34 ? clamp(bv - tra(p, 0, 3), 2, 14) : clamp(bv + tra(p, 0, 3), 54, 66);
      const durata = metri / 7.5 + 0.4;
      const passa = !dif || rnd(p) < duello(sc + 3 + k.casa, voto(dif, 'scatto') + (pr.int - CFG.INT_RIF) * 4);
      const e = ev(p, 'conduzione', L, c, { da: xy(L, bu, bv), a: xy(L, passa ? au : bu + metri * 0.45, av), dur: r1(durata), fuga: 1 });
      tempo(p, durata);
      if (!passa) {
        e.a = xy(L, bu + metri * 0.45, av);
        D.stat.contrasti++; dif.st.contrasti++;
        ev(p, 'contrasto', 1 - L, dif, { a: xy(L, bu + metri * 0.45, av) });
        return cambiaPossesso(p, pr.vicino, bu + metri * 0.45, av);
      }
      p.palla = inCampo(L, au, av);
      p.slancio = Math.min(1, p.slancio + 0.2);
      if (au > 80 && rnd(p) < CFG.FUGA_CROSS) { tempo(p, tra(p, 0.8, 1.8)); return crossInArea(p, c, au, av, { casa: k.casa }); }
      return;
    }
  }

  // ---- conduzione: campo libero davanti ----
  if (pr.dMin > CFG.SPAZIO_LIBERO && bu < 92 && rnd(p) < CFG.P_CONDUZIONE * (1 + 2 * p.slancio)) {
    const m = tra(p, 6, 12), a = avanti(p, bu, bv, m);
    ev(p, 'conduzione', L, c, { da: xy(L, bu, bv), a: xy(L, a[0], a[1]), dur: r1(m / 6.5 + 0.5) });
    tempo(p, m / 6.5 + 0.5);
    p.palla = inCampo(L, a[0], a[1]);
    p.slancio *= 0.8;
    return;
  }

  // ---- dribbling ----
  const vDrib = voto(c, 'dribbling');
  if (pr.vicino >= 0 && rnd(p) < CFG.P_DRIBBLING * A.piano.drib * clamp((vDrib - CFG.DRIBBLING_DA) / (70 - CFG.DRIBBLING_DA), 0.2, 2.2) * FATT_DRIBBLING[c.rep] * (bu > 60 ? 1.3 : 0.8)) {
    const dif = D.inCampo[pr.vicino];
    const inArea = bu > CAMPO.AREA_U && bv > CAMPO.AREA_V0 && bv < CAMPO.AREA_V1;
    const salta = rnd(p) < duello(vDrib + A.piano.dribVoto + CFG.BONUS_DRIBBLING + k.casa,
      voto(dif, 'contrasto') + D.difesa.contrasto + (pr.int - CFG.INT_RIF) * 6 - p.slancio * 8);
    A.stat.dribT++; c.st.dribT++;
    const e = ev(p, 'dribbling', L, c, { da: xy(L, bu, bv), g2: dif.id, ok: salta ? 1 : 0 });
    const durata = tra(p, 2.5, 4.5);
    e.dur = r1(durata);
    tempo(p, durata);
    const pFallo = (salta ? CFG.FALLO_SU_DRIBBLING : CFG.FALLO_SU_CONTRASTO)
      * (0.6 + (dif.a.mentality_aggression ?? 60) / 160) * (inArea ? CFG.FALLO_IN_AREA : 1) * D.difesa.fallo;
    if (rnd(p) < pFallo) { e.a = xy(L, bu, bv); return fallo(p, dif, c, bu, bv); }
    if (salta) {
      A.stat.dribR++; c.st.dribR++;
      const a = avanti(p, bu, bv, tra(p, 6, 11));
      e.a = xy(L, a[0], a[1]);
      p.palla = inCampo(L, a[0], a[1]);
      p.slancio = Math.min(1, p.slancio + 0.25);
      // saltato l'uomo a ridosso dell'area: spesso si tira subito, e senza nessuno addosso. E' qui che il dribbling paga.
      if (Math.hypot(CAMPO.L - a[0], 34 - a[1]) < 24 && rnd(p) < CFG.TIRO_DOPO_DRIBBLING) return tiro(p, c, { u: a[0], v: a[1], casa: k.casa, pr: null });
      return;
    }
    e.a = xy(L, bu, bv);
    D.stat.contrasti++; dif.st.contrasti++;
    ev(p, 'contrasto', 1 - L, dif, { a: xy(L, bu, bv) });
    return cambiaPossesso(p, pr.vicino, bu, bv);
  }

  return passaggio(p, k);
}

// ------------------------------------------------------------
//  Ripresa a palla ferma
// ------------------------------------------------------------
function ripresa(p) {
  const tipo = p.fermo.tipo;
  const casa = p.poss === 0 && !p.campoNeutro ? CFG.VANTAGGIO_CASA : 0;
  if (tipo === 'angolo') return calcioAngolo(p, casa);
  if (tipo === 'rigore') return calcioRigore(p);
  if (tipo === 'punizione') { if (calcioPunizione(p, casa)) return; return passaggio(p, quadro(p), { bonus: 8 }); }
  p.fermo = null;
  if (tipo === 'rimessa') return passaggio(p, quadro(p), { vicini: true, bonus: 10, tipo: 'rimessa' });
  if (tipo === 'rinvio') return distribuzione(p, quadro(p), true);
}

// ------------------------------------------------------------
//  Ordini dell'allenatore (o del piano partita). Valgono dall'azione successiva:
//  le tattiche subito, i cambi alla prima palla ferma.
// ------------------------------------------------------------
// mentalita' e velocita' vanno a decimi (il piano le da' a gradini di 0,4 e 0,2), pressing e linea a gradini interi
const LIMITI = { mentalita: [-2, 2, 10], velocita: [-1, 1, 10], pressing: [-1, 1, 1], linea: [-1, 1, 1] };

export function ordina(p, lato, ordine) {
  if (p.finita) return false;
  // piu' cambi confermati insieme (18/11): diventano cambi singoli, che entrano tutti alla stessa palla ferma
  // dal 14/12 l'ordine «cambi» porta anche gli scambi di posto (scambi: [{ a, b }]), che entrano dopo i cambi
  if (ordine.tipo === 'cambi') {
    for (const x of ordine.lista ?? []) p.sq[lato].ordini.push({ tipo: 'cambio', esce: x.esce, entra: x.entra });
    for (const x of ordine.scambi ?? []) p.sq[lato].ordini.push({ tipo: 'scambio', a: x.a, b: x.b });
    return true;
  }
  p.sq[lato].ordini.push({ ...ordine });
  return true;
}

function applicaTattiche(p) {
  for (let lato = 0; lato < 2; lato++) {
    const sq = p.sq[lato];
    if (!sq.ordini.length) continue;
    let cambiata = false;
    for (const o of sq.ordini) {
      if (o.tipo !== 'tattica') continue;
      for (const k in LIMITI) {
        if (typeof o[k] !== 'number') continue;
        const v = clamp(Math.round(o[k] * LIMITI[k][2]) / LIMITI[k][2], LIMITI[k][0], LIMITI[k][1]);
        if (v !== sq.tattica[k]) { sq.tattica[k] = v; sq.tatticaBase[k] = v; cambiata = true; }
      }
    }
    sq.ordini = sq.ordini.filter((o) => o.tipo !== 'tattica');
    if (cambiata) ev(p, 'tattica', lato, null, { tattica: { ...sq.tattica } });
  }
}

// ------------------------------------------------------------
//  Il ciclo
// ------------------------------------------------------------
function fineTempo(p) {
  if (p.tm === 1) {
    ev(p, 'intervallo', null, null, { ris: [p.gol[0], p.gol[1]] });
    p.tm = 2; p.s = 0; p.fermo = null;
    for (const sq of p.sq) for (const g of sq.inCampo) g.fatica = Math.max(0, g.fatica - 0.04);
    giocoFermo(p, true);
    ev(p, 'inizio', null, null, { tempo: 2 });
    calcioInizio(p, 1 - p.primo);
    return;
  }
  const pari = () => p.suppl && p.scartoAndata + p.gol[0] - p.gol[1] === 0;
  if (p.tm === 2 && pari()) {
    // si va ai supplementari: breve pausa, un cambio in piu' per squadra, si sorteggia di nuovo chi batte
    p.gol90 = [p.gol[0], p.gol[1]];
    ev(p, 'intervallo', null, null, { ris: [p.gol[0], p.gol[1]], verso: 'supplementari' });
    p.tm = 3; p.s = 0; p.fermo = null;
    p.rec.push(30 + Math.floor(rnd(p) * 60), 30 + Math.floor(rnd(p) * 90));
    for (const sq of p.sq) { sq.cambiExtra = CFG.CAMBI_SUPPL; for (const g of sq.inCampo) g.fatica = Math.max(0, g.fatica - 0.03); }
    giocoFermo(p, true);
    p.primoSuppl = rnd(p) < 0.5 ? 0 : 1;
    ev(p, 'inizio', null, null, { tempo: 3 });
    calcioInizio(p, p.primoSuppl);
    return;
  }
  if (p.tm === 3) {
    // cambio di campo, senza vero intervallo
    ev(p, 'intervallo', null, null, { ris: [p.gol[0], p.gol[1]], verso: 'secondo_supplementare' });
    p.tm = 4; p.s = 0; p.fermo = null;
    giocoFermo(p, true);
    ev(p, 'inizio', null, null, { tempo: 4 });
    calcioInizio(p, 1 - p.primoSuppl);
    return;
  }
  p.fermo = null;
  if (p.tm === 4 && pari()) return iniziaRigori(p);   // i tiri arrivano uno per passo (vedi passo)
  p.finita = true;
  ev(p, 'fine', null, null, { ris: [p.gol[0], p.gol[1]], ...(p.gol90 ? { ris90: p.gol90 } : {}), ...(p.rigori ? { rigori: [p.rigori[0], p.rigori[1]] } : {}) });
}

function passo(p) {
  if (p.tm === 5) { if (tiroDiRigori(p)) fineTempo(p); return; }
  const limite = (p.tm <= 2 ? CFG.SEC_TEMPO : CFG.SEC_SUPPL) + p.rec[p.tm - 1];
  if (p.s >= limite) {
    // l'arbitro lascia finire l'azione pericolosa, ma non all'infinito
    const u = p.poss === 0 ? p.palla[0] : CAMPO.L - p.palla[0];
    if (p.fermo || u < 70 || p.s >= limite + 40) return fineTempo(p);
  }
  // l'infortunio e' un'azione a se': gioco fermo e basta. Il cambio entra all'inizio dell'azione dopo.
  sostituzioniInfortunio(p);
  if (p.infAttesa) { infortunio(p); return; }
  applicaTattiche(p);
  if (p.fermo) return ripresa(p);
  return azione(p);
}

// Una sola azione (per chi deve disegnarla: fra un'azione e l'altra legge lo stato). Ritorna i suoi eventi.
export function unaAzione(p) {
  const da = p.eventi.length;
  if (!p.finita) passo(p);
  return p.eventi.slice(da);
}

// Fa avanzare la partita fino al secondo "finoA" (continuo, recuperi compresi) o fino alla fine.
// Ritorna gli eventi nuovi.
export function avanza(p, finoA = Infinity) {
  const da = p.eventi.length;
  while (!p.finita && p.t < finoA) passo(p);
  return p.eventi.slice(da);
}

// ------------------------------------------------------------
//  Riepilogo a fine partita (o in corso)
// ------------------------------------------------------------
export function riepilogo(p) {
  const tot = p.possSec[0] + p.possSec[1] || 1;
  return {
    gol: [p.gol[0], p.gol[1]], minuto: minuto(p), finita: p.finita,
    // solo se ci sono stati: il risultato dei 90', e i rigori (segnati da casa e ospite, e la serie tiro per tiro)
    ...(p.gol90 ? { supplementari: true, gol90: p.gol90 } : {}), ...(p.rigori ? { rigori: [p.rigori[0], p.rigori[1]], serie: p.serieRigori } : {}),
    squadre: p.sq.map((sq, i) => ({
      nome: sq.nome, sigla: sq.sigla, ...sq.stat, possesso: p.possSec[i] / tot, cambi: sq.cambi,
      giocatori: [...sq.inCampo, ...sq.usciti].map((g) => ({
        id: g.id, nome: g.nome, slot: g.slot, minuti: Math.round(((g.uscito ?? p.t) - g.entrato) / 60),
        fatica: Math.round(g.fatica * 100), gialli: g.gialli, espulso: !!g.espulso, infortunato: !!g.infortunato, ...g.st,
      })),
    })),
  };
}
