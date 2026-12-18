// ============================================================
//  CAMPO 2D — IL REGISTRO
//
//  Fa avanzare il motore un'azione alla volta e tiene quello che serve a
//  disegnarla: lo stato dopo ogni azione (i "quadri"), il percorso della palla
//  (punti con un tempo), chi deve correre dove (i "gesti") e gli effetti da
//  mostrare (tiri, gol, cartellini...).
//
//  Tutti i tempi sono quelli del motore: secondi di partita, continui.
// ============================================================

import { unaAzione } from '../motore-live/motore.js';
import { CAMPO, inCampo } from '../motore-live/campo.js';
import { disposizione } from './piazzati.js';
import { SEC_VAR } from './regia.js';
import { CFG } from '../motore-live/base.js';
const VAR_SOSTA = CFG.VAR_SOSTA;

const VOLO = new Set(['passaggio', 'filtrante', 'lancio', 'rinvio', 'rimessa', 'cross', 'angolo', 'punizione_cross']);
const PER_ARIA = new Set(['cross', 'angolo', 'punizione_cross']);

function istantanea(sq, prec) {
  const firma = sq.inCampo.map((g) => g.id).join(',') + '|' + sq.tattica.mentalita + '/' + sq.tattica.pressing + '/' + sq.tattica.linea;
  if (prec && prec.firma === firma) return prec;
  return { firma, tattica: { ...sq.tattica }, inCampo: sq.inCampo.map((g) => ({ id: g.id, rep: g.rep, base: g.base, slot: g.slot })) };
}

function quadro(p, prec, vivo) {
  const A = p.sq[p.poss];
  const port = Math.min(p.port, A.inCampo.length - 1);
  return {
    t: p.t, tm: p.tm, s: p.s, poss: p.poss, port, chi: A.inCampo[port]?.id ?? null, slancio: p.slancio,
    palla: [p.palla[0], p.palla[1]], rif: [p.rif[0], p.rif[1]], tRif: p.tRif, fermo: p.fermo ? p.fermo.tipo : null, gol: [p.gol[0], p.gol[1]],
    sq: [istantanea(p.sq[0], prec?.sq[0]), istantanea(p.sq[1], prec?.sq[1])],
    morto: 0, vivo, pos: [p.possSec[0], p.possSec[1]], finita: p.finita,
  };
}

export function creaRegistro(p) {
  const giocatori = new Map();
  p.sq.forEach((sq, lato) => {
    // pid: l'id anagrafico (players.id), per il nome detto dalla telecronaca (telecronaca.js); le partite preparate prima
    // del 18/12/2026 non ce l'hanno e la telecronaca salta le battute col nome
    sq.inCampo.forEach((g, i) => giocatori.set(g.id, { id: g.id, nome: g.nome, lato, numero: i + 1, slot: g.slot, ...(g.pid != null ? { pid: g.pid } : {}) }));
    sq.panchina.forEach((g, i) => giocatori.set(g.id, { id: g.id, nome: g.nome, lato, numero: 12 + i, slot: null, ...(g.pid != null ? { pid: g.pid } : {}) }));
  });
  const vivo = p.possSec[0] + p.possSec[1];
  const q0 = quadro(p, null, vivo);
  const reg = { p, giocatori, quadri: [q0], eventi: [...p.eventi], palla: [], gesti: [], effetti: [], tempi: [{ tm: 1, da: 0, a: null }] };
  punto(reg, 0, CAMPO.L / 2, CAMPO.W / 2, q0.chi, 0);
  const via = p.eventi.find((e) => e.tipo === 'calcio_inizio');
  if (via) dispostiAlVia(reg.gesti, q0.sq, via, via.t - 120);   // prima del fischio d'inizio, gia' schierati
  return reg;
}

// Un punto del percorso della palla. chi = chi la tiene nel tratto che parte da qui (null = palla in viaggio),
// alto = quanto si alza nel tratto che parte da qui (0 rasoterra, 1 lancio lungo).
function punto(reg, t, x, y, chi = null, alto = 0, ferma = false) {
  const K = reg.palla, u = K[K.length - 1];
  if (u && t <= u.t) t = u.t + 0.02;
  K.push({ t, x, y, chi, alto, ferma });
}

const ultimo = (reg) => reg.palla[reg.palla.length - 1];

// Al calcio d'inizio (inizio dei tempi e dopo ogni gol) ognuno sta nella sua meta' campo, come da regolamento
// (18/11, segnalato dal committente: prima restavano sparsi per tutto il campo). Il modulo si schiaccia fino a
// meta' campo; chi non batte resta fuori dal cerchio; chi batte e' sulla palla e un compagno gli sta accanto.
// Ci si mette durante il tempo morto prima della ripresa (da t0) e si parte quando la palla si muove. Solo scena.
function dispostiAlVia(G, squadre, e, t0) {
  const t1 = e.t + 0.45;
  G.push({ t0, t1: e.t + 0.05, id: e.g, x: 52.5 + (e.l === 0 ? -0.6 : 0.6), y: 34 });   // chi batte, sulla palla
  for (let l = 0; l < 2; l++) {
    const sq = squadre[l].inCampo, batte = l === e.l;
    let vicino = null;
    if (batte) { let dMin = Infinity; for (const g of sq) { if (g.id === e.g || g.rep === 'GK' || !g.base) continue; const d = Math.hypot(g.base[0] - 72, g.base[1] - 34); if (d < dMin) { dMin = d; vicino = g; } } }
    for (const g of sq) {
      if (g.id === e.g || !g.base) continue;
      let u = g.rep === 'GK' ? g.base[0] : Math.min(49.5, 4 + g.base[0] * 0.62), v = g.base[1];
      if (vicino && g.id === vicino.id) { u = 51.8; v = 34 + (v < 34 ? -2.4 : 2.4); }
      else if (!batte) { const dv = Math.abs(v - 34); if (dv < 10.2) u = Math.min(u, 52.5 - Math.sqrt(10.2 * 10.2 - dv * dv)); }
      const [x, y] = inCampo(l, u, v);
      G.push({ t0, t1, id: g.id, x, y });
    }
  }
}

function traccia(reg, q1, evs) {
  const G = reg.gesti, F = reg.effetti, prec = reg.quadri[reg.quadri.length - 1];
  // Calcio piazzato: mentre il gioco e' fermo le due squadre vanno a mettersi (piazzati.js) e ci restano finche' la
  // palla non arriva. Questi movimenti vanno per primi: quelli di chi batte e di chi riceve, scritti piu' sotto, li
  // scavalcano. Solo scena: il motore ha gia' deciso.
  let disposti = false;
  if (prec.fermo && prec.morto > 2) {
    const e0 = evs.find((e) => e.tipo === 'angolo' || e.tipo === 'punizione_cross' || e.tipo === 'rigore' || e.tipo === 'tiro' || e.tipo === 'punizione');
    const tipo = !e0 || e0.t - prec.t > 0.2 ? null : e0.tipo === 'angolo' ? 'angolo' : e0.tipo === 'rigore' ? 'rigore'
      : e0.tipo === 'punizione_cross' ? 'punizione_cross' : e0.tipo === 'tiro' && prec.fermo === 'punizione' ? 'punizione_tiro' : null;
    if (tipo) {
      disposti = true;
      const t0 = prec.t - prec.morto * 0.4, av = e0.l === 0 ? 1 : -1;
      const fine = tipo === 'rigore' ? e0.t + 1.3 + 0.45 : tipo === 'punizione_tiro' ? e0.t + 0.25 + 0.6 : e0.t + e0.dur - 0.1;
      for (const d of disposizione(tipo, e0.l, e0.da, prec.sq, e0.g, e0.g2 ?? null, e0.a ?? null)) G.push({ t0, t1: fine, id: d.id, x: d.x, y: d.y });
      // chi batte: sul rigore aspetta qualche passo dietro la palla e prende la rincorsa, negli altri casi sta sulla palla
      if (tipo === 'rigore') {
        G.push({ t0, t1: e0.t + 0.4, id: e0.g, x: e0.da[0] - av * 4.2, y: e0.da[1] + 1.1 });
        // il portiere si butta: sul gol di solito dalla parte sbagliata, sul tiro fuori dalla parte della palla
        const gk = prec.sq[1 - e0.l].inCampo.find((g) => g.rep === 'GK');
        if (gk && e0.esito !== 'parata' && e0.a) {
          const giusto = e0.esito !== 'gol' || (e0.g + gk.id) % 3 === 0, lato = e0.a[1] < 34 ? -1 : 1;
          G.push({ t0: e0.t + 1.3, t1: e0.t + 1.3 + 1.4, id: gk.id, x: e0.l === 0 ? 104.4 : 0.6, y: 34 + (giusto ? lato : -lato) * 2.6 });
        }
      } else if (tipo !== 'punizione_tiro') G.push({ t0, t1: e0.t + 0.05, id: e0.g, x: e0.da[0], y: e0.da[1] });
    }
  }
  for (const e of evs) {
    const da = e.da, a = e.a;
    if (e.tipo === 'calcio_inizio') {
      punto(reg, e.t, 52.5, 34, e.g);
      // all'inizio di un tempo ci si trova gia' schierati (il tempo prima e' finito con la palla in gioco); dopo un gol
      // ci si va a mettere durante la festa
      const nuovoTempo = evs.some((x) => x.tipo === 'intervallo' || x.tipo === 'inizio');
      // Mai prima del gol: su un gol diretto da calcio piazzato (punizione, angolo) il tempo morto di prec e' quello
      // prima della battuta, e il «tornate a meta' campo» copriva la barriera e chi batteva (ACL Found-Jeffrey's
      // Eleven, 16/12/2026: punizione vista con le squadre schierate come al calcio d'inizio).
      const gol = evs.filter((x) => x.tipo === 'gol' && x.t <= e.t).pop();
      const t0Via = nuovoTempo ? e.t - 0.01 : prec.morto > 2 ? prec.t - prec.morto * 0.4 : e.t - 2.5;
      dispostiAlVia(G, q1.sq, e, gol ? Math.max(t0Via, gol.t + 0.5) : t0Via);
      continue;
    }
    if (VOLO.has(e.tipo)) {
      const d = Math.hypot(a[0] - da[0], a[1] - da[1]);
      const aria = PER_ARIA.has(e.tipo) || e.lungo || d > 30;
      const volo = Math.min(Math.max(0.25, e.dur - 0.15), Math.max(0.25, d / (aria ? 17 : 15)));
      punto(reg, e.t, da[0], da[1], e.g);
      punto(reg, e.t + e.dur - volo, da[0], da[1], null, aria ? Math.min(1, d / 42) : 0);   // qui la palla lascia il piede
      punto(reg, e.t + e.dur, a[0], a[1], e.ok ? e.g2 : null);
      // chi riceve va incontro alla palla, ma il motore lo considera in gioco quando il compagno calcia: fino a
      // quell'istante (inGioco) la scena lo tiene al di qua della linea, poi scatta sul punto d'arrivo. Nel
      // fuorigioco fischiato e' partito un secondo troppo presto, e si vede.
      const parte = e.t + e.dur - volo;
      // a palla ferma (punizione, angolo, rimessa, rinvio) chi riceve ha avuto tutto il tempo morto per andarsi a
      // mettere: si muove da quando la scena si rimette in posizione per la ripresa, non da quando si batte
      const prima = prec.morto > 2 && e.t - prec.t < 0.1 ? prec.morto * 0.4 : 0;
      // su un calcio piazzato chi riceve e' coi compagni (piazzati.js) e parte quando la palla lascia il piede
      const fermoCoiCompagni = (disposti && e.t - prec.t < 0.2) || evs[evs.findIndex((x) => x.tipo === 'calcio_inizio') + 1] === e;
      G.push({ t0: fermoCoiCompagni ? parte : e.t - prima, t1: e.t + e.dur + 0.2, id: e.g2, x: a[0], y: a[1], inGioco: e.fg ? parte - 1 : parte, fg: e.fg ? 1 : 0 });
      // Sui palloni messi in mezzo chi marca salta insieme a chi riceve: va sul punto di caduta, un passo dalla parte
      // della sua porta. Senza, quando il cross non riusciva la palla scendeva su un attaccante solo e un istante dopo
      // era degli avversari, senza che si vedesse chi gliel'aveva tolta.
      if (e.m != null && PER_ARIA.has(e.tipo)) G.push({ t0: fermoCoiCompagni ? parte : e.t - prima, t1: e.t + e.dur + 0.5, id: e.m, x: a[0] + (e.l === 0 ? 1.1 : -1.1), y: a[1] + (a[1] < 34 ? 0.7 : -0.7) });
      F.push({ tipo: 'passaggio', t0: parte, t1: e.t + e.dur, da, a, l: e.l, ok: e.ok, filtrante: e.tipo === 'filtrante', come: e.tipo, fg: e.fg ? 1 : 0, g: e.g, g2: e.g2 });
      continue;
    }
    if (e.tipo === 'conduzione' || e.tipo === 'dribbling') {
      const fine = a ?? da;
      punto(reg, e.t, da[0], da[1], e.g);
      punto(reg, e.t + e.dur, fine[0], fine[1], e.g);
      if (e.tipo === 'dribbling') {
        G.push({ t0: e.t - 0.5, t1: e.t + e.dur, id: e.g2, x: da[0] + (e.l === 0 ? 1.4 : -1.4), y: da[1] });
        F.push({ tipo: 'dribbling', t0: e.t, t1: e.t + e.dur, a: da, l: e.l, ok: e.ok });
      }
      continue;
    }
    if (e.tipo === 'tiro' || e.tipo === 'rigore') {
      const attesa = e.tipo === 'rigore' ? 1.3 : 0.25;
      const d = Math.hypot(a[0] - da[0], a[1] - da[1]);
      const volo = Math.min(0.9, Math.max(0.22, d / 27));
      const dentro = e.esito === 'gol' || e.esito === 'annullato' ? (e.l === 0 ? 1.7 : -1.7) : 0;   // anche il gol poi annullato entra in rete
      punto(reg, e.t, da[0], da[1], e.g);
      punto(reg, e.t + attesa, da[0], da[1], null, e.testa ? 0.25 : 0.08);
      punto(reg, e.t + attesa + volo, a[0] + dentro, a[1], null);
      F.push({ tipo: 'tiro', t0: e.t + attesa, l: e.l, g: e.g, rigore: e.tipo === 'rigore' });
      F.push({ tipo: 'esito', t0: e.t + attesa + volo, a: [a[0] + dentro, a[1]], l: e.l, g: e.g, g2: e.g2, esito: e.esito, rigore: e.tipo === 'rigore' });
      if (e.g2) G.push({ t0: e.t, t1: e.t + attesa + volo + 0.8, id: e.g2, x: a[0], y: a[1] });
      // chi tira deve arrivare sulla palla prima di calciare: senza questo gesto la scena lo teneva al suo posto nel
      // modulo fino all'ultimo quarto di secondo, e sulle punizioni e sulle ribattute la palla partiva da sola verso la
      // porta con il tiratore a venti metri. Serve solo se la palla non era gia' sua li' vicino (chi riceve un passaggio e tira ha
      // gia' il suo gesto, con la regola del fuorigioco); a palla ferma ci va durante il tempo morto.
      const ultima = reg.palla[reg.palla.length - 4];   // l'ultimo punto della palla prima dei tre appena aggiunti dal tiro
      if (!ultima || ultima.chi !== e.g || Math.hypot(ultima.x - da[0], ultima.y - da[1]) > 4) {
        // sul rigore la rincorsa parte da dove aspettava (vedi sopra): un secondo scarso prima del tiro
        const rincorsa = e.tipo === 'rigore' ? 0.9 - attesa : prec.morto > 2 && e.t - prec.t < 0.1 ? Math.max(2.2, prec.morto * 0.4) : 2.2;
        let da0 = e.t - rincorsa;
        for (let k = G.length - 1; k >= 0 && k > G.length - 12; k--) if (G[k].id === e.g && G[k].t1 > da0) da0 = Math.min(e.t - 0.3, G[k].t1);
        G.push({ t0: da0, t1: e.t + attesa + 0.15, id: e.g, x: da[0], y: da[1] });
      }
      continue;
    }
    if (e.tipo === 'intercetto' || e.tipo === 'contrasto' || e.tipo === 'respinta') {
      G.push({ t0: e.t - 1.6, t1: e.t + 0.4, id: e.g, x: a[0], y: a[1] });
      F.push({ tipo: 'recupero', t0: e.t, a, l: e.l, g: e.g });
      continue;
    }
    if (e.tipo === 'var' && e.cosa === 'rigore_revocato') {
      // Il rigore poi tolto dal VAR: durante la pausa (regia 'var', SEC_VAR) la palla va sul dischetto e le squadre si
      // dispongono per il rigore, come se si dovesse battere; poi arriva il richiamo al VAR e il responso, e si riparte
      // da dove dice il motore. Le frazioni della pausa sono quelle della regia, che la scorre a velocita' costante.
      const D = VAR_SOSTA, att = 1 - e.l, sp = inCampo(att, 94, 34), av = att === 0 ? 1 : -1;
      const fallo = [...evs].reverse().find((x) => x.tipo === 'fallo' && x.t <= e.t + 0.01);
      const batte = fallo?.g2 ?? null, f = (sec) => e.t + D * (sec / SEC_VAR.tot);
      const u0 = ultimo(reg);
      punto(reg, f(SEC_VAR.rigore * 0.8), u0.x, u0.y, null, 0, true);
      punto(reg, f(SEC_VAR.rigore), sp[0], sp[1], null, 0, true);
      punto(reg, e.t + D * 0.985, sp[0], sp[1], null, 0, true);
      const t0 = f(SEC_VAR.rigore * 0.6), t1 = e.t + D * 0.985;
      for (const d of disposizione('rigore', att, sp, prec.sq, batte, null, null)) G.push({ t0, t1, id: d.id, x: d.x, y: d.y });
      if (batte != null) G.push({ t0, t1, id: batte, x: sp[0] - av * 4.2, y: sp[1] + 1.1 });
      continue;
    }
    if (e.tipo === 'gol') {
      F.push({ tipo: 'gol', t0: e.t, l: e.l, g: e.g, assist: e.assist, ris: e.ris });
      // l'assist serve anche alla festa del gol, che parte dall'esito del tiro
      if (e.assist != null) for (let k = F.length - 2; k >= 0 && k > F.length - 6; k--) if (F[k].tipo === 'esito' && F[k].esito === 'gol' && F[k].g === e.g) { F[k].assist = e.assist; break; }
    }
    else if (e.tipo === 'fallo') F.push({ tipo: 'fallo', t0: e.t, a, l: e.l, g: e.g });
    else if (e.tipo === 'giallo' || e.tipo === 'rosso') F.push({ tipo: e.tipo, t0: e.t, l: e.l, g: e.g });
    else if (e.tipo === 'fuorigioco') F.push({ tipo: 'fuorigioco', t0: e.t, a, l: e.l, g: e.g });
  }
  // Il cross respinto in calcio d'angolo o in rimessa (18/11): il motore non scrive la respinta (decide solo che si
  // riparte da li'), e la palla restava ferma sull'attaccante per tutto il tempo morto, poi ricompariva alla bandierina.
  // Qui chi marca la colpisce e la manda oltre la linea, dalla parte della ripresa. Solo scena: niente dadi.
  const ult = evs[evs.length - 1];
  if (q1.morto > 2 && (q1.fermo === 'angolo' || q1.fermo === 'rimessa') && ult && PER_ARIA.has(ult.tipo) && ult.a && ult.m != null) {
    const t0 = ult.t + ult.dur + 0.12, sx = q1.palla[0] > CAMPO.L / 2, alto = q1.palla[1] < CAMPO.W / 2, scarto = (ult.m % 7) * 0.9;
    const fuori = q1.fermo === 'angolo' ? [sx ? CAMPO.L + 1.6 : -1.6, alto ? 5 + scarto : CAMPO.W - 5 - scarto]
      : [q1.palla[0], alto ? -1.6 : CAMPO.W + 1.6];
    punto(reg, t0, ult.a[0], ult.a[1], null, 0.55);
    punto(reg, t0 + 0.8, fuori[0], fuori[1], null);
    F.push({ tipo: 'recupero', t0, a: ult.a, l: 1 - ult.l, g: ult.m });
  }
  // fine dell'azione: la palla arriva dove il motore la lascia. Se c'e' stato gioco fermo, resta li' per un po'
  // e poi ricompare al punto della ripresa.
  const u = ultimo(reg);
  if (q1.morto > 0.5) {
    const tPosa = Math.max(u.t + 0.02, q1.t - q1.morto * 0.4);
    punto(reg, tPosa, u.x, u.y, null, 0, true);
    // su angolo, punizione e rigore la palla va subito sul punto di battuta e ci resta ferma mentre ci si dispone
    const sp = q1.fermo === 'rigore' ? inCampo(q1.poss, 94, 34) : q1.fermo === 'angolo' || q1.fermo === 'punizione' ? q1.palla : null;
    if (sp && q1.morto > 2) { punto(reg, tPosa + q1.morto * 0.05, sp[0], sp[1], null, 0, true); punto(reg, q1.t, sp[0], sp[1], null, 0, true); }
    else punto(reg, q1.t, q1.palla[0], q1.palla[1], q1.chi);
  } else if (Math.abs(u.x - q1.palla[0]) > 0.3 || Math.abs(u.y - q1.palla[1]) > 0.3 || u.chi !== q1.chi) {
    punto(reg, q1.t, q1.palla[0], q1.palla[1], q1.chi);
  }
}

// Una azione in piu'. Ritorna false a partita finita.
export function registraAzione(reg) {
  const p = reg.p;
  if (p.finita) return false;
  const prec = reg.quadri[reg.quadri.length - 1];
  const evs = unaAzione(p);
  const vivo = p.possSec[0] + p.possSec[1];
  const q = quadro(p, prec, vivo);
  q.morto = Math.max(0, (q.t - prec.t) - (vivo - prec.vivo));
  for (const e of evs) {
    // ogni intervallo chiude un tempo e apre il successivo: il secondo, i due supplementari, e la serie dei rigori
    if (e.tipo === 'intervallo' || e.tipo === 'rigori_inizio') { const u = reg.tempi[reg.tempi.length - 1]; u.a = e.t; reg.tempi.push({ tm: u.tm + 1, da: e.t, a: null, ...(e.tipo === 'rigori_inizio' ? { rigori: 1 } : {}) }); q.intervallo = true; }
    if (e.tipo === 'fine') reg.tempi[reg.tempi.length - 1].a = e.t;
  }
  traccia(reg, q, evs);
  reg.quadri.push(q);
  for (const e of evs) reg.eventi.push(e);
  return !p.finita;
}

// Avanti finche' non finisce il tempo in corso (o la partita)
export function registraTempo(reg) {
  const n = reg.tempi.length;
  while (registraAzione(reg) && reg.tempi.length === n);
  return reg;
}
