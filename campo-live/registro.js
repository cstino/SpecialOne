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
import { CAMPO } from '../motore-live/campo.js';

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
    sq.inCampo.forEach((g, i) => giocatori.set(g.id, { id: g.id, nome: g.nome, lato, numero: i + 1, slot: g.slot }));
    sq.panchina.forEach((g, i) => giocatori.set(g.id, { id: g.id, nome: g.nome, lato, numero: 12 + i, slot: null }));
  });
  const vivo = p.possSec[0] + p.possSec[1];
  const q0 = quadro(p, null, vivo);
  const reg = { p, giocatori, quadri: [q0], eventi: [...p.eventi], palla: [], gesti: [], effetti: [], tempi: [{ tm: 1, da: 0, a: null }] };
  punto(reg, 0, CAMPO.L / 2, CAMPO.W / 2, q0.chi, 0);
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

function traccia(reg, q1, evs) {
  const G = reg.gesti, F = reg.effetti, prec = reg.quadri[reg.quadri.length - 1];
  for (const e of evs) {
    const da = e.da, a = e.a;
    if (e.tipo === 'calcio_inizio') { punto(reg, e.t, 52.5, 34, e.g); continue; }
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
      G.push({ t0: e.t - prima, t1: e.t + e.dur + 0.2, id: e.g2, x: a[0], y: a[1], inGioco: e.fg ? parte - 1 : parte, fg: e.fg ? 1 : 0 });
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
      const dentro = e.esito === 'gol' ? (e.l === 0 ? 1.7 : -1.7) : 0;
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
        const rincorsa = prec.morto > 2 && e.t - prec.t < 0.1 ? Math.max(2.2, prec.morto * 0.4) : 2.2;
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
    if (e.tipo === 'gol') F.push({ tipo: 'gol', t0: e.t, l: e.l, g: e.g, assist: e.assist, ris: e.ris });
    else if (e.tipo === 'fallo') F.push({ tipo: 'fallo', t0: e.t, a, l: e.l, g: e.g });
    else if (e.tipo === 'giallo' || e.tipo === 'rosso') F.push({ tipo: e.tipo, t0: e.t, l: e.l, g: e.g });
    else if (e.tipo === 'fuorigioco') F.push({ tipo: 'fuorigioco', t0: e.t, a, l: e.l, g: e.g });
  }
  // fine dell'azione: la palla arriva dove il motore la lascia. Se c'e' stato gioco fermo, resta li' per un po'
  // e poi ricompare al punto della ripresa.
  const u = ultimo(reg);
  if (q1.morto > 0.5) {
    punto(reg, Math.max(u.t + 0.02, q1.t - q1.morto * 0.4), u.x, u.y, null, 0, true);
    punto(reg, q1.t, q1.palla[0], q1.palla[1], q1.chi);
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
    if (e.tipo === 'intervallo') { reg.tempi[0].a = e.t; reg.tempi.push({ tm: 2, da: e.t, a: null }); q.intervallo = true; }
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
