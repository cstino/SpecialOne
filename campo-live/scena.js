// ============================================================
//  CAMPO 2D — LA SCENA
//
//  Dato un istante della partita dice dov'e' la palla e dove deve stare ognuno
//  dei 22. I posti vengono dalla stessa funzione che usa il motore
//  (schieramenti): quello che si vede e' quello su cui il motore ha deciso.
//  Niente disegno qui: solo numeri, cosi' si puo' provare da riga di comando.
// ============================================================

import { CAMPO, GEO, schieramenti, inCampo, insegue } from '../motore-live/campo.js';

// ultimo indice con arr[i].t <= t
export function cerca(arr, t) {
  let a = 0, b = arr.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (arr[m].t <= t) a = m; else b = m - 1; }
  return a;
}

export function pallaA(reg, t) {
  const K = reg.palla, j = cerca(K, t), a = K[j], b = K[j + 1] ?? a;
  const f = b === a ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  return {
    x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f,
    h: a.alto ? a.alto * Math.sin(Math.PI * f) : 0,
    chi: a.chi, inVolo: a.chi == null && !a.ferma && b !== a, ferma: !!a.ferma,
    da: a, verso: b,
  };
}

const sulCampo = (pl) => [Math.min(CAMPO.L, Math.max(0, pl.x)), Math.min(CAMPO.W, Math.max(0, pl.y))];

// Il punto a cui e' riferito il blocco di chi difende (vedi "insegue" nel motore). Il quadro dice dov'era quando il
// motore l'ha mosso l'ultima volta (rif, tRif): da li' gli si fa rincorrere la palla lungo il suo percorso, a piccoli
// passi, fino all'istante che si disegna. Dopo PASSO_RIF * 80 secondi l'ha raggiunta comunque: piu' indietro non serve.
const PASSO_RIF = 0.2;
export function rifA(reg, st, t) {
  let r = st.rif;
  for (let a = Math.max(st.tRif, t - PASSO_RIF * 80); a < t;) {
    const b = Math.min(t, a + PASSO_RIF);
    r = insegue(r, sulCampo(pallaA(reg, b)), GEO.INSEGUE * (b - a));
    a = b;
  }
  return r;
}

export function scenaA(reg, t) {
  const Q = reg.quadri, iq = cerca(Q, t), q0 = Q[iq], q1 = Q[iq + 1];
  // negli ultimi istanti di un tempo morto ci si rimette gia' in posizione per la ripresa
  const st = q1 && q1.morto > 0.5 && t > q1.t - q1.morto * 0.4 ? q1 : q0;
  const palla = pallaA(reg, t);
  const A = st.sq[st.poss];
  let port = palla.chi == null ? -1 : A.inCampo.findIndex((g) => g.id === palla.chi);
  const { pA, pD, linea, bu } = schieramenti({ sq: st.sq, poss: st.poss, port, palla: sulCampo(palla), slancio: st.slancio, rif: rifA(reg, st, t) });
  const limite = Math.max(linea - 0.8, bu);   // fin dove puo' stare chi attacca senza essere in fuorigioco

  const giocatori = [];
  for (let lato = 0; lato < 2; lato++) {
    const sq = st.sq[lato], posti = lato === st.poss ? pA : pD;
    for (let i = 0; i < sq.inCampo.length; i++) {
      const g = sq.inCampo[i], [x, y] = inCampo(st.poss, posti[i][0], posti[i][1]);
      giocatori.push({ id: g.id, lato, gk: g.rep === 'GK', x, y, haPalla: g.id === palla.chi });
    }
  }
  // chi la palla ce l'ha (anche se il motore ha gia' girato il possesso) le sta sopra
  for (const g of giocatori) if (g.haPalla) { g.x = palla.x; g.y = palla.y; }
  // i gesti: chi riceve va incontro alla palla, chi contrasta va sull'uomo, il portiere sul tiro
  for (const s of reg.gesti) {
    if (s.t0 > t || s.t1 < t || s.id == null) continue;
    const g = giocatori.find((x) => x.id === s.id);
    if (!g || g.haPalla) continue;
    let x = s.x;
    // chi aspetta un passaggio resta in gioco finche' la palla non lascia il piede del compagno: detta il passaggio
    // sulla linea e scatta solo dopo (il motore non fischia, quindi in fuorigioco non lo si deve vedere)
    if (s.inGioco != null && t < s.inGioco && g.lato === st.poss) {
      if (st.poss === 0) x = Math.min(x, limite); else x = Math.max(x, CAMPO.L - limite);
    } else if (s.fg && g.lato === st.poss) {
      // fuorigioco fischiato: il motore ha deciso sulla linea di qualche secondo prima, qui si deve vedere su quella di adesso
      if (st.poss === 0) x = Math.max(x, linea + 2.5); else x = Math.min(x, CAMPO.L - linea - 2.5);
    }
    g.x = x; g.y = s.y; g.gesto = true;
  }
  return {
    t, tm: st.tm, poss: st.poss, slancio: st.slancio, gol: q0.gol, pos: q0.pos, palla, giocatori,
    linea: st.poss === 0 ? linea : CAMPO.L - linea, fermo: palla.ferma,
  };
}
