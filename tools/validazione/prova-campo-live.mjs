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
import { creaPartita, CFG } from '../../motore-live/motore.js';
import { GEO } from '../../motore-live/campo.js';
import { MODULI } from '../../engine/config.js';
import { creaRegistro, registraTempo } from '../../campo-live/registro.js';
import { creaRegia, tempoMotore, segmentoA } from '../../campo-live/regia.js';
import { scenaA, rifA } from '../../campo-live/scena.js';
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
if (process.env.CFG) Object.assign(CFG, JSON.parse(process.env.CFG));
if (process.env.GEO) Object.assign(GEO, JSON.parse(process.env.GEO));
const dati = JSON.parse(readFileSync(new URL('../../motore-live/dati/squadre-prova.json', import.meta.url)));
const squadra = (s) => ({ ...s, slots: s.disposizione ?? MODULI[s.modulo] });
const [casa, ospite] = dati.map(squadra);

// Il fuorigioco che si vede. Di quanti metri un attaccante e' oltre il penultimo difendente, oltre la palla e
// nella meta' campo avversaria (sopra zero = in fuorigioco). lato = chi attacca, le x sono quelle del campo.
function oltreLaLinea(lato, x, xPalla, xAvversari) {
  const u = (v) => (lato === 0 ? v : 105 - v);
  const us = xAvversari.map(u).sort((a, b) => b - a);
  return u(x) - Math.max(52.5, us[1] ?? 105, u(xPalla));
}
const SENZA_FUORIGIOCO = new Set(['rimessa', 'rinvio', 'angolo']);   // da qui il fuorigioco non esiste
let passaggi = 0, fgScena = 0, fgScenaMax = 0, fischiati = 0, fischiatiOltre = 0;
const fgPerTipo = {};
// L'inerzia del blocco di chi difende: sul filtrante riuscito chi riceve deve trovarsi oltre la linea (prima la linea
// arretrava veloce quanto la palla e lui riceveva coi difensori gia' alle spalle), e il riferimento del blocco che
// la scena ricostruisce deve essere quello che il motore ha usato.
const oltreFiltrante = [], corsaLinea = [], scartoRif = [];
const quantile = (a, f) => { const o = [...a].sort((x, y) => x - y); return o.length ? o[Math.floor(f * (o.length - 1))] : NaN; };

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
  // nell'istante in cui la palla lascia il piede, chi la ricevera' deve stare in gioco (a meno che il motore fischi)
  for (const f of reg.effetti) {
    if (f.tipo !== 'passaggio' || SENZA_FUORIGIOCO.has(f.come)) continue;
    const sc = scenaA(reg, f.t0 - 0.02), chi = sc.giocatori.find((g) => g.id === f.g2);
    if (!chi) continue;
    const m = oltreLaLinea(f.l, chi.x, sc.palla.x, sc.giocatori.filter((g) => g.lato !== f.l).map((g) => g.x));
    if (f.fg) { fischiati++; if (m > 1.5) fischiatiOltre++; continue; }
    passaggi++;
    if (m > 0.3) { fgScena++; fgPerTipo[f.come] = (fgPerTipo[f.come] ?? 0) + 1; if (m > fgScenaMax) fgScenaMax = m; }
    if (f.come === 'filtrante' && f.ok) {
      const poi = scenaA(reg, f.t1 - 0.02), u = (x) => (f.l === 0 ? x : 105 - x);
      if (sc.poss !== f.l || poi.poss !== f.l) continue;
      oltreFiltrante.push(u(poi.giocatori.find((g) => g.id === f.g2).x) - u(poi.linea));
      corsaLinea.push((u(poi.linea) - u(sc.linea)) / (f.t1 - f.t0));
    }
  }
  for (let k = 1; k < reg.quadri.length; k++) {
    const q0 = reg.quadri[k - 1], q1 = reg.quadri[k];
    if (q1.tRif < q0.t || q1.tRif > q1.t || q1.morto > 0.5 || q0.fermo) continue;   // a gioco fermo il blocco si rimette a posto comunque
    const r = rifA(reg, q0, q1.tRif);
    scartoRif.push(Math.hypot(r[0] - q1.rif[0], r[1] - q1.rif[1]));
  }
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
let passVisti = 0, fgVisti = 0, fgVistiMax = 0, compagniOltre = 0;
const inVolo = [], ritardi = [], ritardiPerTipo = {};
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
      inVolo.length = 0;
      reg.effetti.sort((a, b) => a.t0 - b.t0);
      const regia = creaRegia(reg, tm);
      let iF = reg.effetti.findIndex((f) => f.t0 > regia.da), prima = null;
      if (iF < 0) iF = reg.effetti.length;
      for (let r = 0; r <= regia.durata; r += 1 / 30) {
        const t = tempoMotore(regia, r), seg = segmentoA(regia, r), sc = scenaA(reg, t);
        const partiti = [];
        // chi riceve arriva sul pallone? quanto e' lontano il suo disco dal punto d'arrivo quando la palla ci arriva
        // (i passaggi arrivati si tolgono sempre, anche quando la regia corre: se restano in lista finiscono misurati
        // sui dischi di un'altra partita)
        for (let j = inVolo.length - 1; j >= 0; j--) {
          const f = inVolo[j];
          if (f.t1 > t) continue;
          inVolo.splice(j, 1);
          const chi = campo.posti().get(f.g2);
          if (seg.tipo === 'azione' && chi && f.ok && t - f.t1 < 0.2) {
            const d = Math.hypot(chi.x - f.a[0], chi.y - f.a[1]);
            ritardi.push(d);
            if (d > 5) ritardiPerTipo[f.come] = (ritardiPerTipo[f.come] ?? 0) + 1;
          }
        }
        try {
          while (iF < reg.effetti.length && reg.effetti[iF].t0 <= t) { const f = reg.effetti[iF++]; campo.effetto(f); if (f.tipo === 'passaggio') { partiti.push(f); inVolo.push(f); } }
          campo.disegna(sc, 1 / 30, { azione: seg.tipo === 'azione' || seg.tipo === 'festa', salto: r === 0, vel: (seg.t1 - seg.t0) / (seg.r1 - seg.r0) });
        } catch (e) { if (!errori++) console.log('ERRORE nel disegno:', e.stack); }
        fotogrammi++;
        // il fuorigioco sui dischi come si vedono, nel fotogramma in cui la palla parte (nelle occasioni, dove si guarda)
        if (seg.tipo === 'azione') for (const f of partiti) {
          if (f.fg || SENZA_FUORIGIOCO.has(f.come)) continue;
          const dischi = [...campo.posti().values()], xAvv = dischi.filter((q) => q.g.lato !== f.l).map((q) => q.x);
          const chi = campo.posti().get(f.g2);
          if (!chi) continue;
          passVisti++;
          const m = oltreLaLinea(f.l, chi.x, sc.palla.x, xAvv);
          if (m > 1.5) { fgVisti++; if (m > fgVistiMax) fgVistiMax = m; }
          for (const q of dischi) if (q.g.lato === f.l && q.g.id !== f.g2 && q.g.id !== f.g && oltreLaLinea(f.l, q.x, sc.palla.x, xAvv) > 1.5) compagniOltre++;
        }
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
console.log(`fuorigioco non fischiati, quando parte il passaggio (deve dare 0):`);
console.log(`  nei posti della scena   ${fgScena} su ${passaggi} passaggi${fgScena ? `  (fino a ${fgScenaMax.toFixed(1)} m oltre la linea; ${Object.entries(fgPerTipo).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`);
console.log(`  nei dischi disegnati    ${fgVisti} su ${passVisti} passaggi nelle occasioni${fgVisti ? `  (fino a ${fgVistiMax.toFixed(1)} m)` : ''};  altri compagni oltre la linea: ${compagniOltre}`);
ritardi.sort((x, y) => x - y);
console.log(`  chi riceve, all'arrivo della palla nelle occasioni, e' a ${ritardi.length ? `${ritardi[ritardi.length >> 1].toFixed(1)} m dal punto (mediana), 90% ${ritardi[Math.floor(0.9 * (ritardi.length - 1))].toFixed(1)}, 99% ${ritardi[Math.floor(0.99 * (ritardi.length - 1))].toFixed(1)}, oltre 5 m ${ritardi.filter((x) => x > 5).length} su ${ritardi.length}, massimo ${ritardi[ritardi.length - 1].toFixed(1)}` : '—'}${Object.keys(ritardiPerTipo).length ? `  (${Object.entries(ritardiPerTipo).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`);
console.log(`fuorigioco fischiati     ${fischiati}, di cui col giocatore visibilmente oltre la linea ${fischiatiOltre}`);
console.log(`inerzia del blocco: sul filtrante riuscito chi riceve e' oltre la linea di ${quantile(oltreFiltrante, 0.5).toFixed(1)} m (mediana; sotto zero = difensori gia' alle spalle), 10% ${quantile(oltreFiltrante, 0.1).toFixed(1)}, 90% ${quantile(oltreFiltrante, 0.9).toFixed(1)}  [${oltreFiltrante.length} filtranti]`);
console.log(`  la linea arretra durante il volo a ${quantile(corsaLinea, 0.5).toFixed(1)} m/s (mediana), massimo ${quantile(corsaLinea, 1).toFixed(1)}`);
console.log(`  riferimento del blocco, scena contro motore: scarto mediano ${quantile(scartoRif, 0.5).toFixed(1)} m, 90% ${quantile(scartoRif, 0.9).toFixed(1)}, 99% ${quantile(scartoRif, 0.99).toFixed(1)}, oltre 5 m ${(100 * scartoRif.filter((x) => x > 5).length / scartoRif.length).toFixed(1)}%`);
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
