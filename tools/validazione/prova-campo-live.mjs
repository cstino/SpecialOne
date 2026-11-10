// ============================================================
//  PROVA DEL REGISTRO E DELLA REGIA DEL CAMPO 2D — solo test
//
//  Controlla con i numeri (niente immagini) che quello che il campo disegnera'
//  stia in piedi: la palla non torna indietro nel tempo, non esce dal campo,
//  non fa salti impossibili, e la regia fa stare ogni tempo in 150 secondi.
//
//  N=200 node tools/validazione/prova-campo-live.mjs
// ============================================================

import { readFileSync } from 'node:fs';
import { creaPartita } from '../../motore-live/motore.js';
import { MODULI } from '../../engine/config.js';
import { creaRegistro, registraTempo } from '../../campo-live/registro.js';
import { creaRegia, tempoMotore, segmentoA } from '../../campo-live/regia.js';
import { scenaA } from '../../campo-live/scena.js';
import { creaCampo } from '../../campo-live/campo2d.js';

// Un canvas finto: accetta qualunque comando di disegno e segnala i numeri non validi
let nonValidi = 0, comandi = 0;
function tela(W, H) {
  const sfumatura = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get: (o, k) => {
      if (k === 'measureText') return () => ({ width: 40 });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return (...a) => { conta(a); return sfumatura; };
      if (k in o) return o[k];
      return (...a) => { conta(a); };
    },
    set: (o, k, v) => { o[k] = v; return true; },
  });
  const conta = (a) => { comandi++; for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) nonValidi++; };
  return { clientWidth: W, clientHeight: H, width: 0, height: 0, getContext: () => ctx };
}

const N = Number(process.env.N || 100);
const dati = JSON.parse(readFileSync(new URL('../../motore-live/dati/squadre-prova.json', import.meta.url)));
const squadra = (s) => ({ ...s, slots: s.disposizione ?? MODULI[s.modulo] });
const [casa, ospite] = dati.map(squadra);

let quadri = 0, punti = 0, indietro = 0, fuori = 0, salti = 0, veloci = 0, gesti = 0, effetti = 0;
let durate = [], azioni = 0, secAzione = 0, velMinAzione = 99, velMaxFlusso = 0, golVisti = 0, golVeri = 0;
const tipiSalto = {};

for (let i = 0; i < N; i++) {
  const p = creaPartita(casa, ospite, { seme: 1000 + i });
  const reg = creaRegistro(p);
  for (let tm = 0; tm < 2; tm++) {
    const daQuadro = reg.quadri.length - 1;
    registraTempo(reg);
    const regia = creaRegia(reg, tm);
    durate.push(regia.durata);
    for (const s of regia.segmenti) {
      const v = (s.t1 - s.t0) / Math.max(0.001, s.r1 - s.r0);
      if (s.tipo === 'azione') { azioni++; secAzione += s.r1 - s.r0; if (v < velMinAzione) velMinAzione = v; }
      if (s.tipo === 'flusso' && v > velMaxFlusso) velMaxFlusso = v;
    }
    void daQuadro;
  }
  quadri += reg.quadri.length; punti += reg.palla.length; gesti += reg.gesti.length; effetti += reg.effetti.length;
  golVeri += p.gol[0] + p.gol[1];
  golVisti += reg.effetti.filter((f) => f.tipo === 'gol').length;
  const K = reg.palla;
  for (let j = 1; j < K.length; j++) {
    const a = K[j - 1], b = K[j], dt = b.t - a.t, d = Math.hypot(b.x - a.x, b.y - a.y);
    if (dt <= 0) indietro++;
    if (b.x < -3 || b.x > 108 || b.y < -1 || b.y > 69) fuori++;
    // un tratto in cui la palla e' "tenuta" da un giocatore non puo' correre piu' di un uomo
    if (a.chi != null && !a.ferma && d / dt > 11 && d > 3) { salti++; }
    if (a.chi == null && !a.ferma && d / dt > 45 && d > 3) veloci++;
  }
}

// ---- il disegno, fotogramma per fotogramma, su un canvas finto (telefono in verticale e schermo largo) ----
let fotogrammi = 0, fuoriPosto = 0, corsaMax = 0, senzaPalla = 0, errori = 0;
let visti = new Map();
const corse = [];
for (const [W, H] of [[390, 560], [1100, 620]]) {
  for (let i = 0; i < Math.min(N, 6); i++) {
    const p = creaPartita(casa, ospite, { seme: 77 + i });
    const reg = creaRegistro(p);
    const campo = creaCampo(tela(W, H), { tela: () => tela(W, H), giocatori: reg.giocatori });
    campo.ridimensiona();
    for (let tm = 0; tm < 2; tm++) {
      registraTempo(reg);
      reg.effetti.sort((a, b) => a.t0 - b.t0);
      const regia = creaRegia(reg, tm);
      let iF = reg.effetti.findIndex((f) => f.t0 > regia.da), prima = null;
      if (iF < 0) iF = reg.effetti.length;
      for (let r = 0; r <= regia.durata; r += 1 / 30) {
        const t = tempoMotore(regia, r), seg = segmentoA(regia, r), sc = scenaA(reg, t);
        try {
          while (iF < reg.effetti.length && reg.effetti[iF].t0 <= t) campo.effetto(reg.effetti[iF++]);
          campo.disegna(sc, 1 / 30, { azione: seg.tipo === 'azione' || seg.tipo === 'festa', salto: r === 0, vel: (seg.t1 - seg.t0) / (seg.r1 - seg.r0) });
        } catch (e) { if (!errori++) console.log('ERRORE nel disegno:', e.stack); }
        fotogrammi++;
        // quanto corrono davvero i dischi sullo schermo, nelle occasioni: metri per secondo di partita
        if (seg.tipo === 'azione' && r > 0) {
          const v = (seg.t1 - seg.t0) / (seg.r1 - seg.r0);
          for (const [id, q] of campo.posti()) {
            const era = visti.get(id);
            if (era && !q.g.haPalla) corse.push(Math.hypot(q.x - era[0], q.y - era[1]) * 30 / v);
          }
        }
        visti = new Map([...campo.posti()].map(([id, q]) => [id, [q.x, q.y]]));
        if (sc.giocatori.length < 14 || sc.giocatori.length > 22) fuoriPosto++;
        for (const g of sc.giocatori) if (!(g.x > -4 && g.x < 109 && g.y > -3 && g.y < 71)) fuoriPosto++;
        if (!Number.isFinite(sc.palla.x + sc.palla.y + sc.palla.h)) senzaPalla++;
        // quanto corre un giocatore tra un fotogramma e l'altro, nelle occasioni (metri al secondo di partita)
        if (prima && seg.tipo === 'azione' && prima.tipo === 'azione' && t > prima.t) {
          for (const g of sc.giocatori) { const q = prima.dove.get(g.id); if (q && !g.haPalla && !g.gesto) corsaMax = Math.max(corsaMax, Math.hypot(g.x - q[0], g.y - q[1]) / (t - prima.t)); }
        }
        prima = { t, tipo: seg.tipo, dove: new Map(sc.giocatori.map((g) => [g.id, [g.x, g.y]])) };
      }
    }
  }
}
console.log(`fotogrammi disegnati    ${fotogrammi}  (comandi di disegno ${comandi})`);
console.log(`errori nel disegno      ${errori}`);
console.log(`numeri non validi       ${nonValidi}`);
console.log(`giocatori fuori posto   ${fuoriPosto}`);
console.log(`palla senza posizione   ${senzaPalla}`);
corse.sort((x, y) => x - y);
const pc = (q) => corse[Math.floor(q * (corse.length - 1))].toFixed(1);
console.log(`corsa dei dischi nelle occasioni (m/s di partita): mediana ${pc(0.5)}, 90% ${pc(0.9)}, 99% ${pc(0.99)}, 99,9% ${pc(0.999)}, massimo ${pc(1)}`);
console.log(`  oltre 12 m/s: ${(100 * corse.filter((x) => x > 12).length / corse.length).toFixed(2)}% dei movimenti`);

const media = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`partite ${N}`);
console.log(`quadri a partita        ${(quadri / N).toFixed(0)}`);
console.log(`punti palla a partita   ${(punti / N).toFixed(0)}`);
console.log(`gesti / effetti         ${(gesti / N).toFixed(0)} / ${(effetti / N).toFixed(0)}`);
console.log(`gol disegnati / veri    ${golVisti} / ${golVeri}`);
console.log(`tempi all'indietro      ${indietro}`);
console.log(`palla fuori dal campo   ${fuori}`);
console.log(`palla al piede > 11 m/s ${salti}  (a partita ${(salti / N).toFixed(1)})`);
console.log(`palla in volo > 45 m/s  ${veloci}  (a partita ${(veloci / N).toFixed(1)})`);
console.log(`durata reale di un tempo: media ${media(durate).toFixed(1)} s, min ${Math.min(...durate).toFixed(1)}, max ${Math.max(...durate).toFixed(1)}`);
console.log(`azioni salienti a partita ${(azioni / N).toFixed(1)}, secondi reali in azione ${(secAzione / N).toFixed(0)} su 300`);
console.log(`velocita' minima in azione ${velMinAzione.toFixed(2)}x, massima nel flusso ${velMaxFlusso.toFixed(0)}x`);
void tipiSalto;
