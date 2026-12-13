// ============================================================
//  CAMPO 2D — LE DISPOSIZIONI SUI CALCI PIAZZATI
//
//  Su angoli, punizioni e rigori le due squadre si mettono come nel calcio vero: l'area piena sull'angolo, la
//  barriera a 9,15 metri sulla punizione, tutti fuori dall'area e dalla lunetta sul rigore. E' solo scena: il motore
//  ha gia' deciso com'e' andata e qui non si tira nessun dado, quindi la partita non cambia di una virgola e rigiocando
//  si rivede identica.
//
//    disposizione(tipo, lato, palla, squadre, chi, riceve) -> [{ id, x, y }]   (coordinate del campo, 105 x 68)
//      tipo     'angolo' | 'punizione_tiro' | 'punizione_cross' | 'rigore'
//      lato     chi batte (0 casa, 1 ospite);  palla = dov'e' la palla, coordinate del campo
//      squadre  [{ inCampo: [{ id, rep, slot, base }] }, ...] come nei quadri del registro
//      chi      chi batte (resta fuori: ci pensa il registro a portarlo sulla palla)
//      riceve   chi ricevera' il pallone e arrivo = dove: si mette coi compagni, nel posto piu' vicino a dove andra'
//               a prenderlo, e parte quando la palla lascia il piede (lo muove il registro)
//
//  Dentro si ragiona nelle coordinate di chi attacca: u verso la porta avversaria (0-105), v da 0 a 68.
// ============================================================
import { CAMPO, inCampo, inSquadra } from '../motore-live/campo.js';

const DISCHETTO = [94, 34], RAGGIO = 9.15, CENTRO = 34;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const largo = (g) => g.base?.[1] ?? CENTRO;   // dove sta di solito, da sinistra a destra

// quanto serve in area quando si attacca un pallone alto: i centrali e le punte salgono, i terzini restano dietro
const IN_AREA = { ST: 0, CF: 0, CB: 1, LW: 2, RW: 2, CAM: 3, CM: 4, LM: 5, RM: 5, CDM: 6, LB: 7, RB: 7, LWB: 7, RWB: 7 };
// chi marca in area quando si difende: i centrali e il mediano per primi, le punte per ultime
const MARCA = { CB: 0, CDM: 1, LB: 2, RB: 2, LWB: 2, RWB: 2, CM: 3, LM: 4, RM: 4, CAM: 5, LW: 6, RW: 6, CF: 7, ST: 8 };
const perOrdine = (lista, tabella) => [...lista].sort((a, b) => (tabella[a.slot] ?? 5) - (tabella[b.slot] ?? 5) || a.id - b.id);

// Assegna i posti a chi sta piu' vicino di lato, cosi' nessuno attraversa il campo incrociando un compagno
function siedi(giocatori, posti) {
  const g = [...giocatori].sort((a, b) => largo(a) - largo(b) || a.id - b.id), p = [...posti];
  // se i posti previsti non bastano (una squadra senza portiere di ruolo ha un uomo di movimento in piu') gli altri
  // restano a meta' campo
  while (p.length < g.length) p.push([54 - 2 * p.length, 16 + 9 * (p.length % 5)]);
  p.length = g.length; p.sort((a, b) => a[1] - b[1]);
  return g.map((x, i) => ({ id: x.id, u: p[i][0], v: p[i][1] }));
}

export function disposizione(tipo, lato, palla, squadre, chi = null, riceve = null, arrivo = null) {
  const A = squadre[lato].inCampo, D = squadre[1 - lato].inCampo;
  const [bu, bv] = inSquadra(lato, palla);
  const dx = bv < CENTRO ? -1 : 1;                 // da che parte del campo e' la palla (-1 v bassa, 1 v alta)
  const vicino = CENTRO + dx * 3.66;               // il palo dalla parte della palla
  const att = A.filter((g) => g.rep !== 'GK' && g.id !== chi), dif = D.filter((g) => g.rep !== 'GK');
  const gkD = D.find((g) => g.rep === 'GK'), fuori = [];   // fuori = [{ id, u, v }] nelle coordinate di chi attacca
  const metti = (g, u, v) => { if (g) fuori.push({ id: g.id, u, v }); };
  const piu = (lista) => fuori.push(...lista);

  if (tipo === 'rigore') {
    // solo chi tira e il portiere in area; gli altri sul limite e attorno alla lunetta, a 9,15 dal dischetto
    metti(gkD, 104.6, CENTRO);
    const sulLimite = (v) => { const dv = Math.abs(v - DISCHETTO[1]); return [dv < RAGGIO ? Math.min(87.6, DISCHETTO[0] - Math.sqrt(RAGGIO * RAGGIO - dv * dv) - 0.5) : 87.6, v]; };
    const posti = [16, 19.5, 23, 26, 28.6, 31, 33, 35, 37, 39.4, 42, 45, 48.5, 52].map(sulLimite);
    const dentroD = perOrdine(dif, MARCA).slice(0, 8), dentroA = perOrdine(att, IN_AREA).slice(0, 6);
    // si alternano lungo il limite, un difensore e un attaccante: i difensori tengono i posti piu' vicini al centro
    const centro = [...posti].sort((a, b) => Math.abs(a[1] - CENTRO) - Math.abs(b[1] - CENTRO));
    const pD = [], pA = [];
    centro.forEach((p, i) => ((i % 2 === 0 && pD.length < dentroD.length) || pA.length >= dentroA.length ? pD : pA).push(p));
    piu(siedi(dentroD, pD)); piu(siedi(dentroA, pA));
    const restoA = att.filter((g) => !dentroA.includes(g)), restoD = dif.filter((g) => !dentroD.includes(g));
    piu(siedi(restoA, [[80, 34], [58, 24], [58, 44]].slice(0, restoA.length)));
    piu(siedi(restoD, [[82, 30], [64, 34]].slice(0, restoD.length)));
  } else if (tipo === 'angolo') {
    const lontano = CENTRO - dx * 3.66;
    // chi attacca: cinque in area, due al limite per la respinta, due restano a meta' campo
    const sali = perOrdine(att, IN_AREA).sort((a, b) => (b.id === riceve) - (a.id === riceve));
    const inArea = [[100.2, vicino + dx * 1.2], [98.2, CENTRO + dx * 0.6], [99.4, lontano - dx * 1.6], [95.2, CENTRO - dx * 2.6], [96.4, lontano - dx * 5.2]];
    const n = Math.min(sali.length, 5);
    const area = sali.slice(0, n), limite = sali.slice(n, n + 2), dietro = sali.slice(n + 2);
    area.forEach((g, i) => metti(g, inArea[i][0], inArea[i][1]));
    piu(siedi(limite, [[86.5, CENTRO + dx * 7], [85, CENTRO - dx * 6]].slice(0, limite.length)));
    piu(siedi(dietro, [[57, 26], [58, 42], [50, 34]].slice(0, dietro.length)));
    // chi difende: portiere sulla riga, uno per palo, uno a uomo su ogni avversario in area, uno sul primo palo,
    // uno al limite, il piu' avanzato resta su per ripartire
    metti(gkD, 104.2, CENTRO + dx * 0.9);
    const m = perOrdine(dif, MARCA), marcatori = m.slice(0, n);
    const zone = inArea.slice(0, n).map(([u, v]) => [Math.min(104, u + 1.1), v + (CENTRO - v) * 0.12]);
    marcatori.forEach((g, i) => metti(g, zone[i][0], zone[i][1]));
    const resto = m.slice(marcatori.length), su = resto.pop();
    const altri = [[104.3, vicino + dx * 0.3], [104.3, lontano - dx * 0.3], [101, vicino + dx * 4.6], [88, CENTRO + dx * 2]];
    resto.forEach((g, i) => { const p = altri[i] ?? [90, CENTRO - dx * 8]; metti(g, p[0], p[1]); });
    metti(su, 62, CENTRO);
  } else {
    // punizione. La barriera sta a 9,15 metri sulla linea fra la palla e il primo palo
    const tiro = tipo === 'punizione_tiro', d = Math.hypot(CAMPO.L - bu, CENTRO - bv);
    const mira = [CAMPO.L, CENTRO + dx * (Math.abs(bv - CENTRO) < 4 ? 0 : 2.2)];
    const k = Math.hypot(mira[0] - bu, mira[1] - bv) || 1, ux = (mira[0] - bu) / k, uy = (mira[1] - bv) / k;
    const quanti = tiro ? (d < 22 ? 5 : d < 27 ? 4 : 3) : (d < 34 ? 2 : 1);
    const cu = Math.min(103.2, bu + ux * RAGGIO), cv = bv + uy * RAGGIO;
    const m = perOrdine(dif, MARCA), barriera = [...m].reverse().slice(0, quanti);   // in barriera ci vanno gli uomini d'attacco e di centrocampo
    barriera.sort((a, b) => largo(a) - largo(b) || a.id - b.id).forEach((g, i) => { const s = (i - (quanti - 1) / 2) * 1.05; metti(g, cu - uy * s, cv + ux * s); });
    metti(gkD, 104.1, CENTRO - dx * (tiro ? 1.3 : 0.4));
    // la linea dei difensori: al limite dell'area sulle punizioni lontane, piu' bassa su quelle dal fondo
    const linea = clamp(bu + 12, 88, 99);
    const sali = perOrdine(att, IN_AREA).sort((a, b) => (b.id === riceve) - (a.id === riceve));
    const nArea = Math.min(sali.length, tiro ? 4 : 5), area = sali.slice(0, nArea);
    const posti = [-10, -5, 0, 5, 10, 14].slice(0, nArea).map((s) => [linea - 0.6, clamp(CENTRO + s - dx * 2, 15, 53)]);
    const seduti = siedi(area, posti);
    // chi ricevera' prende il posto piu' vicino a dove cadra' la palla (scambiandolo col compagno che c'era)
    const io = seduti.find((s) => s.id === riceve);
    if (io && arrivo) { const av = inSquadra(lato, arrivo)[1], meglio = seduti.reduce((a, b) => (Math.abs(b.v - av) < Math.abs(a.v - av) ? b : a)); const id = meglio.id; meglio.id = io.id; io.id = id; }
    piu(seduti);
    const resto = sali.slice(nArea);
    if (tiro && resto.length) metti(resto.shift(), bu - 1.2, bv - dx * 1.6);   // il compagno accanto alla palla, per la finta
    piu(siedi(resto, [[clamp(bu - 6, 40, 84), CENTRO + dx * 9], [56, 26], [57, 42], [50, 34]].slice(0, resto.length)));
    // chi difende e non e' in barriera: a uomo sulla linea, uno al limite, il piu' avanzato resta su
    const liberi = m.filter((g) => !barriera.includes(g)), marcature = seduti.map((s) => [Math.min(103.5, s.u + 1), s.v + (CENTRO - s.v) * 0.1]);
    const a = siedi(liberi.slice(0, Math.min(liberi.length, marcature.length)), marcature.slice(0, liberi.length)); piu(a);
    const avanzano = liberi.slice(a.length);
    piu(siedi(avanzano, [[linea - 7, CENTRO - dx * 6], [linea - 9, CENTRO + dx * 10], [66, CENTRO]].slice(0, avanzano.length)));
  }
  // nessuno fuori dal campo, e due pedine non stanno mai una sull'altra
  const presi = [{ u: bu, v: bv }], fatti = [];
  const difensori = new Set(D.map((g) => g.id));
  for (const f of fuori) {
    let u = clamp(f.u, 1, 104.8), v = clamp(f.v, 1.5, 66.5);
    // sulla punizione nessun avversario sta a meno di 9,15 metri dalla palla: chi ci finirebbe arretra lungo il raggio
    if (tipo !== 'angolo' && tipo !== 'rigore' && difensori.has(f.id)) {
      const dd = Math.hypot(u - bu, v - bv);
      if (dd < RAGGIO) { const k = (RAGGIO + 0.1) / Math.max(0.1, dd); u = clamp(bu + (u - bu) * k, 1, 104.8); v = clamp(bv + (v - bv) * k, 1.5, 66.5); }
    }
    // chi capita sopra un altro si sposta di lato: sulle punizioni allontanandosi dalla palla, altrimenti verso la fascia
    const verso = tipo === 'angolo' || tipo === 'rigore' ? (v < CENTRO ? -1 : 1) : (v >= bv ? 1 : -1);
    for (let giro = 0; giro < 8 && [...presi, ...fatti].some((o) => Math.hypot(o.u - u, o.v - v) < 1); giro++) v = clamp(v + verso, 1.5, 66.5);
    fatti.push({ id: f.id, u, v });
  }
  return fatti.map((f) => { const [x, y] = inCampo(lato, f.u, f.v); return { id: f.id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }; });
}
