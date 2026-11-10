// ============================================================
//  IL CAMPO E DOVE STANNO I GIOCATORI
//
//  Misure in metri: 105 x 68. Due sistemi di coordinate:
//    - del campo  [x, y]: la squadra di casa attacca verso x = 105;
//    - di squadra [u, v]: u = quanto sei avanti (0 la tua porta, 105 quella
//      avversaria), v = da sinistra (0) a destra (68) guardando avanti.
//  Per la squadra di casa coincidono, per l'ospite il campo e' ruotato di 180°.
//
//  Le posizioni NON sono simulate giocatore per giocatore: ognuno ha un posto
//  nel modulo e il blocco della squadra sale, scende e scivola seguendo la
//  palla. Questo file lo usano sia il motore (chi e' vicino alla palla, chi e'
//  libero, dov'e' la linea del fuorigioco) sia la grafica del campo 2D: cosi'
//  quello che si vede e' quello su cui il motore ha deciso.
// ============================================================

export const CAMPO = { L: 105, W: 68, AREA_U: 88.5, AREA_V0: 13.84, AREA_V1: 54.16, PORTA_V0: 30.34, PORTA_V1: 37.66 };

export const REP = { GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF',
  CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID', LW: 'ATT', RW: 'ATT', ST: 'ATT', CF: 'ATT' };

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Quanto e' avanti ciascun ruolo con la palla a centrocampo
const BASE_U = { GK: 5, CB: 20, LB: 24, RB: 24, LWB: 30, RWB: 30, CDM: 33, CM: 43, LM: 47, RM: 47, CAM: 56, LW: 64, RW: 64, CF: 66, ST: 72 };
const LATO_V = { LB: 8, LWB: 6, LM: 8, LW: 10, RB: 60, RWB: 62, RM: 60, RW: 58 };
const CENTRALI_V = { 1: [34], 2: [25, 43], 3: [19, 34, 49], 4: [14, 27, 41, 54] };

// Dal modulo (elenco degli slot, da sinistra a destra come in engine/config.js) al posto di ognuno
export function basiDaSlot(slots) {
  const conta = {}, visto = {};
  for (const s of slots) conta[s] = (conta[s] ?? 0) + 1;
  return slots.map((s) => {
    const u = BASE_U[s] ?? 43;
    if (LATO_V[s] !== undefined) return [u, LATO_V[s]];
    const i = (visto[s] = (visto[s] ?? -1) + 1);
    return [u, (CENTRALI_V[conta[s]] ?? CENTRALI_V[1])[i] ?? 34];
  });
}

export const inCampo = (lato, u, v) => (lato === 0 ? [u, v] : [CAMPO.L - u, CAMPO.W - v]);
export const inSquadra = (lato, xy) => (lato === 0 ? [xy[0], xy[1]] : [CAMPO.L - xy[0], CAMPO.W - xy[1]]);

// Il blocco della squadra: dove sta la linea dei difensori (dietro) e dove le punte (davanti), in metri dalla
// propria porta, con la palla a "bu". Le tattiche spostano questi due numeri, non danno punti:
//   linea      alta = la difesa sale quando non si ha palla (si recupera piu' avanti, si lascia spazio dietro)
//   pressing   alto = punte e centrocampisti vanno a prendere l'avversario piu' su
//   mentalita' offensiva = con la palla si sale tutti di piu' (piu' uomini vicino all'area, meno dietro)
export function forma(tattica, inPossesso, bu) {
  const k = bu / CAMPO.L;
  let dietro = 8 + 42 * k, davanti = 40 + 60 * k;
  // con la palla: chi gioca offensivo sale con tutti, chi gioca difensivo tiene bassi i difensori ma non le punte
  if (inPossesso) { dietro += 3 + 2.5 * tattica.mentalita; davanti += 3 + 2 * Math.max(0, tattica.mentalita); }
  else {
    // la linea alta si tiene finche' la palla e' lontana: sotto la propria area non si puo' piu' salire.
    // Quella bassa invece resta bassa fino in fondo (si difende dentro l'area).
    const alto = tattica.linea > 0 ? clamp((bu - 22) / 35, 0, 1) : 1;
    dietro += -4 + 5 * tattica.linea * alto;
    // centrocampo e punte seguono la linea sempre: con la linea bassa la squadra si stringe davanti alla propria area
    // (piu' uomini addosso a chi tira), con quella alta resta piu' su (meno protezione, ma si riparte da piu' avanti).
    // Chi gioca offensivo lascia le punte alte anche senza palla: squadra piu' lunga, meno uomini dietro la palla.
    davanti += -8 + 5 * tattica.pressing + 4 * tattica.linea + 3 * Math.max(0, tattica.mentalita);
  }
  return [dietro, davanti];
}

// Quanto si stringe chi difende, a seconda di quanta ampiezza ha l'avversario. Serve a mettere i moduli alla pari:
// senza, gli uomini larghi non valevano niente e vinceva chi li toglieva tutti per riempire il centro.
//   STRINGE   quanto si stringe (o si allarga) il blocco per ogni uomo largo in meno (o in piu') del riferimento
//   AMP_RIF   ampiezza di riferimento: quella di una difesa a quattro con le ali o con gli esterni. Contro di loro
//             il blocco resta largo 0,72, cioe' com'era prima: il 4-3-3 contro il 4-3-3 cambia solo quando un'ala
//             o un terzino vengono espulsi (chi resta senza un uomo largo si trova davanti una difesa piu' stretta)
//   SOLO      quanto vale un uomo che sulla sua fascia e' da solo (3-5-2, 5-3-2)
//   AMP_DA, AMP_SU   quanto conta un uomo largo a seconda di quanto sta alto: un terzino poco, un esterno o un'ala uno
//   LARGO_MIN, LARGO_MAX   i limiti entro cui il blocco puo' stringersi e allargarsi
export const GEO = { STRINGE: 0.25, SOLO: 0.4, AMP_RIF: 1.3, AMP_DA: 15, AMP_SU: 30, LARGO_MIN: 0.45, LARGO_MAX: 0.92 };

// Ampiezza di una squadra quando attacca: quanti uomini tiene larghi su ogni fascia, contati per quanto stanno alti
// (un terzino vale poco, un esterno di centrocampo o un'ala valgono uno).
export function ampiezza(sq) {
  const lati = [[0, 0], [0, 0]];
  for (const g of sq.inCampo) {
    if (g.rep === 'GK' || Math.abs(g.base[1] - 34) < 20) continue;
    const l = lati[g.base[1] < 34 ? 0 : 1];
    l[0] += clamp((g.base[0] - GEO.AMP_DA) / GEO.AMP_SU, 0, 1); l[1]++;
  }
  // un uomo solo su una fascia si raddoppia senza allargare la difesa: vale meno di due
  return (lati[0][0] * (lati[0][1] === 1 ? GEO.SOLO : 1) + lati[1][0] * (lati[1][1] === 1 ? GEO.SOLO : 1)) / 2;
}

// Posto di un giocatore, in coordinate di squadra. "largo" = quanto resta largo il blocco di chi difende.
export function posizione(g, tattica, inPossesso, bu, bv, largo = 0.72) {
  if (g.rep === 'GK') return [clamp(4 + bu * 0.07 + (inPossesso ? 2 : 0), 3, 16), 34 + (bv - 34) * 0.08];
  const [dietro, davanti] = forma(tattica, inPossesso, bu);
  const d = clamp((g.base[0] - 20) / 52, 0, 1);
  const u = clamp(dietro + d * (davanti - dietro), 4, 101);
  const larghezza = inPossesso ? 1 : largo, scivola = inPossesso ? 0.18 : 0.32;
  const v = clamp(34 + (g.base[1] - 34) * larghezza + (bv - 34) * scivola, 2, 66);
  return [u, v];
}

// Di quanti metri la difesa resta indietro rispetto alla palla quando l'avversario riparte di slancio
export const RITARDO_SLANCIO = 22;

// Le due squadre in un istante, viste da chi attacca (coordinate di squadra di chi ha la palla).
//   s = { sq: [casa, ospite], poss, port, palla: [x, y], slancio }
// Ritorna { pA, pD, linea }: posti di chi attacca, posti di chi difende, linea del fuorigioco.
export function schieramenti(s) {
  const A = s.sq[s.poss], D = s.sq[1 - s.poss];
  const [bu, bv] = inSquadra(s.poss, s.palla);
  const buD = clamp(CAMPO.L - bu + s.slancio * RITARDO_SLANCIO, 0, CAMPO.L);
  // chi difende si allarga quanto lo costringe l'avversario: contro una squadra senza uomini larghi si stringe al centro
  const largo = clamp(0.72 + GEO.STRINGE * (ampiezza(A) - GEO.AMP_RIF), GEO.LARGO_MIN, GEO.LARGO_MAX);
  const pD = D.inCampo.map((g) => {
    const q = posizione(g, D.tattica, false, buD, CAMPO.W - bv, largo);
    return [CAMPO.L - q[0], CAMPO.W - q[1]];
  });
  // linea del fuorigioco: il penultimo difendente (il portiere di norma e' l'ultimo), mai dietro la meta' campo
  const us = pD.map((q) => q[0]).sort((a, b) => b - a);
  const linea = Math.max(52.5, us[1] ?? us[0] ?? 52.5);
  // chi attacca resta in gioco: nessuno oltre la linea, a meno che la palla non sia gia' oltre
  const limite = Math.max(linea - 0.8, bu);
  const pA = A.inCampo.map((g, i) => {
    if (i === s.port) return [bu, bv];
    const q = posizione(g, A.tattica, true, bu, bv);
    if (q[0] > limite) q[0] = limite;
    return q;
  });
  return { pA, pD, linea, bu, bv };
}
