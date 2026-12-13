// ============================================================
//  LE PAGELLE DELLA LIVE
//
//  Il voto di ogni giocatore a fine partita, da quello che ha fatto davvero in campo: ogni passaggio, contrasto,
//  dribbling, tiro e parata e' un'azione giocata, non un numero estratto. La scala e' quella da giornale delle
//  pagelle di oggi (engine/pagelle.js): 6 una partita normale, chi perde va piu' spesso sotto. Riferimento, i voti
//  veri di Serie F: media 6,17, 40% sotto il 6, 15% da 7 in su, 2,5% da 8 in su.
//
//  La parte «in corsa» e' la stessa del voto che si vede durante la partita (campo-live/analisi.js, votoLive): qui
//  si aggiunge solo quello che si sa alla fine (risultato, porta inviolata) e chi ha giocato poco resta vicino al 6.
//  Niente sorteggi: stessa partita, stesse pagelle.
// ============================================================

export const VOTO = {
  base: { GK: 6.1, DEF: 6.15, MID: 5.65, ATT: 5.38 },
  gol: { ATT: 0.9, MID: 1.1, DEF: 1.2, GK: 1.5 }, assist: 0.6,
  tiroInPorta: 0.15, tiroFuori: -0.06, chiave: 0.12,
  dribOk: 0.08, dribNo: -0.05,
  recupero: 0.12, recuperiAttesi: { DEF: 4.5, MID: 3, ATT: 0.8, GK: 0 },   // contrasti vinti e intercetti: contano quelli oltre il normale per il reparto
  parata: 0.26, parateAttese: 2.5,
  fallo: -0.06, giallo: -0.3, rosso: -1.5,
  passaggi: 2, passAttesi: 0.8, passPieni: 25,
  golSubito: { GK: -0.3, DEF: -0.12, MID: -0.04, ATT: 0 },
  portaInviolata: { GK: 0.5, DEF: 0.5, MID: 0.1, ATT: 0 },
  vittoria: 0.3, sconfitta: -0.3, perGolDiScarto: 0.1,
  minutiMinimi: 15,
};
const REP = { GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF', CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID', LW: 'ATT', RW: 'ATT', ST: 'ATT', CF: 'ATT' };

// p = partita live finita. Ritorna Map(id -> { voto | null, lato, dettaglio }) e il migliore in campo.
export function pagelleLive(p) {
  const out = new Map();
  const gol = p.eventi.filter((e) => e.tipo === 'gol');
  for (let i = 0; i < 2; i++) {
    const sq = p.sq[i], fatti = p.gol[i], subitiSquadra = p.gol[1 - i];
    const scarto = fatti - subitiSquadra;
    const risultato = scarto === 0 ? 0 : (scarto > 0 ? VOTO.vittoria : VOTO.sconfitta) + Math.sign(scarto) * VOTO.perGolDiScarto * Math.min(3, Math.abs(scarto) - 1);
    for (const g of [...sq.inCampo, ...sq.usciti]) {
      if (g.entrato == null) continue;
      const fine = g.uscito ?? p.t, minuti = Math.round((fine - g.entrato) / 60), s = g.st;
      const decisivo = s.gol > 0 || s.assist > 0;
      if (minuti < VOTO.minutiMinimi && !decisivo) { out.set(g.id, { voto: null, lato: i }); continue; }
      const rep = REP[g.slot] ?? g.rep ?? 'MID', quota = Math.min(1, minuti / 90);
      const subiti = gol.filter((e) => e.l !== i && e.t >= g.entrato && e.t <= fine).length;
      let v = VOTO.base[rep]
        + VOTO.tiroInPorta * Math.max(0, s.inPorta - s.gol) + VOTO.tiroFuori * Math.max(0, s.tiri - s.inPorta)
        + VOTO.chiave * s.chiave + VOTO.dribOk * s.dribR + VOTO.dribNo * Math.max(0, s.dribT - s.dribR)
        + VOTO.recupero * (s.contrasti + s.intercetti - VOTO.recuperiAttesi[rep] * quota)
        + VOTO.fallo * s.falli + (g.espulso ? VOTO.rosso : g.gialli ? VOTO.giallo : 0)
        + subiti * VOTO.golSubito[rep] + risultato * quota;
      if (rep === 'GK') v += VOTO.parata * (s.parate - VOTO.parateAttese * quota);
      if (s.passT >= 4) v += (s.passR / s.passT - VOTO.passAttesi) * VOTO.passaggi * Math.min(1, s.passT / VOTO.passPieni);
      if (minuti >= 60 && subitiSquadra === 0) v += VOTO.portaInviolata[rep];
      // chi gioca poco resta vicino al 6; gol e assist contano per intero comunque
      v = 6 + (v - 6) * (0.45 + 0.55 * quota) + s.gol * VOTO.gol[rep] + s.assist * VOTO.assist;
      out.set(g.id, { voto: Math.round(Math.min(10, Math.max(3, v)) * 10) / 10, lato: i,
        dettaglio: { minuti, gol: s.gol, assist: s.assist, tiri: s.tiri, tiriInPorta: s.inPorta, passaggi: s.passT, passaggiRiusciti: s.passR, passaggiChiave: s.chiave,
          dribbling: s.dribT, dribblingRiusciti: s.dribR, contrastiVinti: s.contrasti, intercetti: s.intercetti, falli: s.falli, parate: s.parate, golSubiti: subiti } });
    }
  }
  let migliore = null, max = -1;
  for (const [id, x] of out) if (x.voto != null && x.voto > max) { max = x.voto; migliore = id; }
  return { voti: out, migliore };
}
