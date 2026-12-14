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
const CENTRALI_V = { 1: [34], 2: [25, 43], 3: [19, 34, 49], 4: [14, 27, 41, 54], 5: [8, 21, 34, 47, 60] };
// Gli uomini di fascia, per linea e per lato. Su ogni fascia di ogni linea ce ne sta uno solo: se uno schema
// personalizzato ne mette due (due terzini a sinistra, due ali a destra...), quello in piu' gioca dentro il campo,
// al posto del centrale che manca. Cosi' il campo resta coperto qualunque schema si scelga: il ruolo dice che tipo
// di giocatore serve, non lascia buchi.
const FASCIA = { LWB: ['D', 0], LB: ['D', 0], RWB: ['D', 1], RB: ['D', 1], LM: ['M', 0], RM: ['M', 1], LW: ['A', 0], RW: ['A', 1] };
const AL_CENTRO = { D: 'CB', M: 'CM', A: 'ST' };

// Dal modulo (elenco degli slot, da sinistra a destra come in engine/config.js) al posto di ognuno
export function basiDaSlot(slots) {
  // chi tiene la fascia: il piu' alto dei due (il quinto prima del terzino), poi il primo dell'elenco.
  // Una linea troppo corta per coprire tutto il campo gioca al centro e la fascia non la tiene nessuno: la difesa a
  // tre (i due di fianco sono braccetti, non terzini), il centrocampo e l'attacco con meno di tre uomini.
  const tiene = {};
  const quanti = { D: slots.filter((s) => REP[s] === 'DEF').length, M: slots.filter((s) => REP[s] === 'MID').length, A: slots.filter((s) => REP[s] === 'ATT').length };
  slots.forEach((s, i) => {
    const f = FASCIA[s]; if (!f) return;
    if (quanti[f[0]] < (f[0] === 'D' ? 4 : 3)) return;
    const k = f[0] + f[1], j = tiene[k];
    if (j === undefined || (BASE_U[s] ?? 0) > (BASE_U[slots[j]] ?? 0)) tiene[k] = i;
  });
  // un attacco a tre o a quattro tiene sempre le due fasce: se le ali non ci sono, si allargano le punte di fianco
  const adattato = {};
  if (quanti.A >= 3) for (const lato of [0, 1]) {
    if (tiene['A' + lato] !== undefined) continue;
    const punte = slots.map((s, i) => i).filter((i) => REP[slots[i]] === 'ATT' && !FASCIA[slots[i]] && adattato[i] === undefined);
    if (punte.length > 1) { const i = lato === 0 ? punte[0] : punte[punte.length - 1]; adattato[i] = lato === 0 ? 'LW' : 'RW'; }
  }
  // gli altri si mettono in fila al centro: da sinistra gli uomini di fascia sinistra in piu', i centrali, quelli di destra
  const gruppi = {};
  const posto = slots.map((s, i) => {
    const f = FASCIA[s];
    if ((f && tiene[f[0] + f[1]] === i) || adattato[i]) return null;
    const tipo = f ? AL_CENTRO[f[0]] : s;
    (gruppi[tipo] ??= []).push([f ? (f[1] === 0 ? -1 : 1) : 0, i]);
    return tipo;
  });
  const fila = {};
  for (const tipo in gruppi) gruppi[tipo].sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, i], n) => { fila[i] = n; });
  // Due ritocchi alla fila dei centrali. Una mezzala sola con un mediano solo o un trequartista solo non si mettono
  // in colonna: si sfalsano di lato (SFALSA), come le mezzali vere. E quattro o cinque centrali dello stesso tipo
  // restano stretti in mezzo (CENTRO4): i centrocampisti centrali non fanno gli esterni, le fasce restano scoperte.
  const basi = slots.map((s, i) => {
    if (adattato[i]) return [BASE_U.ST - (BASE_U.ST - BASE_U.LW) * GEO.PUNTE_LARGHE, 34 + (adattato[i] === 'LW' ? -1 : 1) * (15 + 9 * GEO.PUNTE_LARGHE)];
    if (posto[i] === null) return [BASE_U[s] ?? 43, LATO_V[s]];
    const n = gruppi[posto[i]].length;
    let v = (CENTRALI_V[n] ?? CENTRALI_V[1])[fila[i]] ?? 34;
    if (n === 1 && gruppi.CM?.length === 1 && (posto[i] === 'CM' || posto[i] === 'CAM') && (gruppi.CDM?.length === 1 || gruppi.CAM?.length === 1)) v += posto[i] === 'CM' ? -GEO.SFALSA : GEO.SFALSA;
    return [BASE_U[posto[i]] ?? 43, n >= 4 && posto[i] !== 'CB' ? 34 + (v - 34) * GEO.CENTRO4 / Math.abs(34 - CENTRALI_V[n][0]) : v];
  });
  // Le due facce dello schema. Con la palla servono tre uomini davanti: se le punte sono meno, salgono i
  // centrocampisti piu' avanzati (gli esterni del 4-5-1 fanno le ali, il trequartista la seconda punta). Senza palla
  // ne servono quattro a centrocampo: se sono meno, rientrano le ali (quelle del 4-3-3 e del 4-2-4, e le punte
  // allargate a fare le ali); le punte centrali no, restano davanti. E in mediana servono due centrali: se mancano,
  // scendono i trequartisti.
  const chi = (rep, filtro) => slots.map((s, i) => i).filter((i) => REP[slots[i]] === rep && (!filtro || filtro(i)));
  const uP = basi.map((b) => b[0]), uN = basi.map((b) => b[0]);
  const mid = chi('MID'), att = chi('ATT');
  spartisci(mid.sort((a, b) => basi[b][0] - basi[a][0]), GEO.DAVANTI - att.length, basi,
    (i, q) => { uP[i] += GEO.INSER * q * Math.max(0, 64 - basi[i][0]); });
  spartisci(att.filter((i) => FASCIA[slots[i]] || adattato[i]).sort((a, b) => basi[a][0] - basi[b][0]), GEO.IN_MEZZO - mid.length, basi,
    (i, q) => { uN[i] -= GEO.RIENTRO * q * (basi[i][0] - 47); });
  const centrale = (i) => Math.abs(basi[i][1] - 34) < 20;
  spartisci(chi('MID', (i) => centrale(i) && basi[i][0] > 43), 2 - chi('MID', (i) => centrale(i) && basi[i][0] <= 43).length, basi,
    (i, q) => { uN[i] -= GEO.COPRE * q * (basi[i][0] - 43); });
  return basi.map((b, i) => [b[0], b[1], uP[i], uN[i]]);
}

// Divide un compito fra i candidati (gia' in ordine): chi e' alla stessa altezza se lo spartisce in parti uguali
function spartisci(candidati, serve, basi, fai) {
  for (let i = 0; i < candidati.length && serve > 0.001;) {
    let j = i; while (j < candidati.length && basi[candidati[j]][0] === basi[candidati[i]][0]) j++;
    const q = Math.min(1, serve / (j - i));
    for (let k = i; k < j; k++) fai(candidati[k], q);
    serve -= q * (j - i); i = j;
  }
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
    // la mentalita' difensiva (sotto zero, 14/12/2026) abbassa tutto il blocco: punte e centrocampo rientrano davanti
    // alla propria area e la difesa si schiaccia un po'. Piu' uomini fra la palla e la porta, ma si riparte da lontano.
    if (tattica.mentalita < 0) { davanti += GEO.MENT_BLOCCO * tattica.mentalita; dietro += GEO.MENT_LINEA * tattica.mentalita; }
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
// E a mettere alla pari gli schemi personalizzati (vedi basiDaSlot): lo schema ha due facce, con e senza palla.
//   DAVANTI, INSER    uomini che servono davanti con la palla, e quanta strada fa verso l'attacco il centrocampista che sale
//   IN_MEZZO, RIENTRO uomini che servono a centrocampo senza palla, e quanta strada fa l'ala che rientra
//   COPRE             quanta strada fa il trequartista che scende quando in mediana non ci sono due centrali
//   CENTRO4           metri dal centro del piu' largo di quattro o cinque centrali dello stesso tipo (difensori esclusi)
//   PUNTE_LARGHE      quanto fa l'ala (0 = punta, 1 = ala vera) la punta che si allarga in un attacco senza ali
//   SFALSA            metri di cui si sfalsano mezzala e mediano (o trequartista) quando sarebbero in colonna
// E l'inerzia del blocco di chi difende (vedi "insegue"):
//   INSEGUE           metri al secondo a cui il riferimento del blocco corre dietro alla palla. La linea dei difensori
//                     si muove a 0,4 volte tanto, le punte a 0,6, di lato si scivola a 0,32: a 8 sono 3-5 metri al secondo
// E per ruoli e compiti (ruoli.js):
//   FUORI_BLOCCO      di quanto un uomo puo' stare oltre le punte o dietro i difensori, in parti della lunghezza della squadra
export const GEO = { STRINGE: 0.25, SOLO: 0.4, AMP_RIF: 1.3, AMP_DA: 15, AMP_SU: 30, LARGO_MIN: 0.45, LARGO_MAX: 0.92,
  DAVANTI: 3, IN_MEZZO: 4, INSER: 0.7, RIENTRO: 0.7, COPRE: 0.7, CENTRO4: 17, PUNTE_LARGHE: 0.8, SFALSA: 9, INSEGUE: 8,
  FUORI_BLOCCO: 0.15, MENT_BLOCCO: 3, MENT_LINEA: 1.5 };

// Ampiezza di una squadra quando attacca: quanti uomini tiene larghi su ogni fascia, contati per quanto stanno alti
// (un terzino vale poco, un esterno di centrocampo o un'ala valgono uno). Un uomo di fascia a cui e' stato detto di
// rientrare (ruoli.js) con la palla sta piu' dentro e la fascia la tiene meno: a 20 metri dal centro vale ancora
// tutto, a 12 non vale piu' niente.
export function ampiezza(sq) {
  const lati = [[0, 0], [0, 0]];
  for (const g of sq.inCampo) {
    if (g.rep === 'GK' || Math.abs(g.base[1] - 34) < 20) continue;
    const l = lati[g.base[1] < 34 ? 0 : 1];
    l[0] += clamp((g.base[0] - GEO.AMP_DA) / GEO.AMP_SU, 0, 1) * clamp((Math.abs((g.base[4] ?? g.base[1]) - 34) - 12) / 8, 0, 1); l[1]++;
  }
  // un uomo solo su una fascia si raddoppia senza allargare la difesa: vale meno di due
  return (lati[0][0] * (lati[0][1] === 1 ? GEO.SOLO : 1) + lati[1][0] * (lati[1][1] === 1 ? GEO.SOLO : 1)) / 2;
}

// Posto di un giocatore, in coordinate di squadra. "largo" = quanto resta largo il blocco di chi difende.
// Il posto del modulo sta fra la linea dei difensori e quella delle punte; ruoli e compiti (ruoli.js) possono portare
// un uomo un po' fuori: un centrale bloccato resta dietro i compagni quando si attacca, una punta sul filo sta oltre.
// Sempre da ruoli.js arrivano gli ultimi due numeri di g.base: dove sta di lato quando la squadra ha la palla, e
// quanto va addosso al portatore quando non ce l'ha (la punta che pressa).
export function posizione(g, tattica, inPossesso, bu, bv, largo = 0.72) {
  if (g.rep === 'GK') return [clamp(4 + bu * 0.07 + (inPossesso ? 2 : 0), 3, 16), 34 + (bv - 34) * 0.08];
  const [dietro, davanti] = forma(tattica, inPossesso, bu);
  const d = clamp(((g.base[inPossesso ? 2 : 3] ?? g.base[0]) - 20) / 52, inPossesso ? -GEO.FUORI_BLOCCO : 0, 1 + GEO.FUORI_BLOCCO);
  let u = clamp(dietro + d * (davanti - dietro), 4, 101);
  const larghezza = inPossesso ? 1 : largo, scivola = inPossesso ? 0.18 : 0.32;
  let v = clamp(34 + ((inPossesso ? g.base[4] ?? g.base[1] : g.base[1]) - 34) * larghezza + (bv - 34) * scivola, 2, 66);
  if (!inPossesso && g.base[5]) { u += g.base[5] * (bu - u); v += g.base[5] * (bv - v); }
  return [u, v];
}

// Di quanti metri la difesa resta indietro rispetto alla palla quando l'avversario riparte di slancio
export const RITARDO_SLANCIO = 22;

// Chi difende non segue la palla all'istante. Il suo blocco e' riferito a un punto del campo ("rif") che corre dietro
// alla palla: finche' la palla va piano (un uomo che la porta) le sta sopra, quando parte un passaggio resta indietro
// e ci arriva dopo. E' quello che fa pagare i cambi di gioco e i lanci: chi riceve trova il blocco ancora dall'altra
// parte. Questa funzione sposta il riferimento verso la palla di "metri" al massimo.
export function insegue(rif, palla, metri) {
  const dx = palla[0] - rif[0], dy = palla[1] - rif[1], d = Math.hypot(dx, dy);
  if (d <= metri) return [palla[0], palla[1]];
  return [rif[0] + (dx / d) * metri, rif[1] + (dy / d) * metri];
}

// Le due squadre in un istante, viste da chi attacca (coordinate di squadra di chi ha la palla).
//   s = { sq: [casa, ospite], poss, port, palla: [x, y], slancio, rif: [x, y] }
// "rif" e' il punto a cui e' riferito il blocco di chi difende (se manca, la palla).
// Ritorna { pA, pD, linea }: posti di chi attacca, posti di chi difende, linea del fuorigioco.
export function schieramenti(s) {
  const A = s.sq[s.poss], D = s.sq[1 - s.poss];
  const [bu, bv] = inSquadra(s.poss, s.palla);
  const [ru, rv] = s.rif ? inSquadra(s.poss, s.rif) : [bu, bv];
  const buD = clamp(CAMPO.L - ru + s.slancio * RITARDO_SLANCIO, 0, CAMPO.L);
  // chi difende si allarga quanto lo costringe l'avversario: contro una squadra senza uomini larghi si stringe al centro
  const largo = clamp(0.72 + GEO.STRINGE * (ampiezza(A) - GEO.AMP_RIF), GEO.LARGO_MIN, GEO.LARGO_MAX);
  const pD = D.inCampo.map((g) => {
    const q = posizione(g, D.tattica, false, buD, CAMPO.W - rv, largo);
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
