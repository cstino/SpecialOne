// ============================================================
//  CAMPO 2D — IL DISEGNO
//
//  Disegna su un canvas la scena che gli viene passata a ogni fotogramma.
//  Sul telefono il campo e' in verticale (la squadra di casa attacca verso
//  l'alto), sugli schermi larghi in orizzontale.
//
//  Qui dentro non si decide niente della partita: si addolciscono i movimenti
//  e si aggiungono luci, scie ed esplosioni. Tutti i tempi sono secondi veri.
// ============================================================

import { CAMPO } from '../motore-live/campo.js';

export const COLORI = {
  fondo: '#0a0812',
  squadre: [
    { base: '#b78bff', chiaro: '#eadcff', testo: '#1a0b38', gk: '#35e0c2', gkChiaro: '#c9fff3' },
    { base: '#ffbe55', chiaro: '#fff0cf', testo: '#2e1900', gk: '#ff6b93', gkChiaro: '#ffd9e3' },
  ],
};
const CARATTERE = '"Barlow Condensed", "Aptos Narrow", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const GIRO = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// "Lautaro Martinez" -> "Martinez"
export const cognome = (nome) => { const p = String(nome).trim().split(/\s+/); return p[p.length - 1]; };

export function creaCampo(canvas, info = {}) {
  const ctx = canvas.getContext('2d');
  const nuovaTela = info.tela ?? (() => document.createElement('canvas'));
  const calmo = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const C = { W: 0, H: 0, dpr: 1, vert: true, s: 5, ox: 0, oy: 0, prato: null };
  const cam = { z: 1, x: 0, y: 0 };
  let pos = new Map(), scia = [], part = [], onde = [], carte = new Map();
  let largo = 0;   // secondi di panoramica sullo stadio che restano (inizio, gol)
  let lampo = 0, lampoCol = '#fff', scossa = 0, caldo = 0, orologio = 0, fuorigioco = null, vista = null;
  let giocatori = info.giocatori ?? new Map();
  // prato da immagine, al posto di quello disegnato: { img, box: [x0, y0, x1, y1], linee }. "box" e' il rettangolo
  // di gioco dentro l'immagine (in punti dell'immagine, porte in alto e in basso); "linee" ridisegna sopra le righe
  let arredi = null;   // { sponsor: [immagini], stemma: immagine } oppure niente
  let sfondo = null, giro = 0;   // giro: quale dei due filmati delle tribune e' in primo piano

  // dal campo (metri) allo schermo (punti). girato: nel secondo tempo (e nel secondo supplementare) le squadre cambiano
  // campo, come nel calcio vero (14/12/2026). Il motore gioca sempre con la casa verso x = L: si gira solo il disegno,
  // qui, cosi' tutto quello che passa da P (giocatori, palla, scie, linee, inquadratura) cambia lato insieme e la partita
  // calcolata resta identica. Il prato e lo stadio sono simmetrici e non si toccano.
  let girato = () => false;
  const P = (x0, y0) => {
    const g = girato(), x = g ? CAMPO.L - x0 : x0, y = g ? CAMPO.W - y0 : y0;
    return C.vert ? [C.ox + y * C.s, C.oy + (CAMPO.L - x) * C.s] : [C.ox + x * C.s, C.oy + y * C.s];
  };

  function ridimensiona() {
    const W = canvas.clientWidth || 360, H = canvas.clientHeight || 560;
    C.dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    // Sul telefono il campo e' sempre in verticale (deciso dal committente il 15/11/2026): prima dipendeva dallo spazio
    // rimasto, e bastava un bottone in piu' sotto il campo per girarlo. Sugli schermi larghi decide la forma del riquadro.
    // Eccezione (14/12/2026): se il riquadro e' nettamente piu' largo che alto (iPhone Duo chiuso: 386 x 230 punti) il
    // campo va in orizzontale, dove viene grande il 45% in piu'. Soglia larga e con un margine per tornare indietro
    // (1,4 per girarlo, sotto 1,2 per rimetterlo dritto): i telefoni normali (al massimo 1,2) restano sempre in verticale.
    const forma = W / Math.max(1, H), telefono = (globalThis.innerWidth ?? 9999) <= 560;
    C.W = W; C.H = H; C.vert = telefono ? !(forma >= 1.4 || (C.orizTelefono && forma >= 1.2)) : H >= W;
    C.orizTelefono = telefono && !C.vert;
    // metri di margine dietro le porte e ai lati: con uno stadio da immagine se ne lascia di piu', perche' attorno
    // al campo si devono vedere le tribune (e' li' che gli stadi Ultimate e Special si animano)
    // Con lo stadio le inquadrature sono due: la PANORAMICA (margini larghi: e' la misura con cui si disegna tutto) e
    // quella DI GIOCO, che e' la panoramica ingrandita di C.zBase. Senza stadio coincidono.
    const scala = (mL, mW) => Math.min(W / (C.vert ? CAMPO.W + 2 * mW : CAMPO.L + 2 * mL), H / (C.vert ? CAMPO.L + 2 * mL : CAMPO.W + 2 * mW));
    C.s = sfondo ? scala(32, 24) : scala(4.5, 2.5);
    C.zBase = sfondo ? scala(25, 18) / C.s : 1;      // gioco normale: largo, con le tribune in vista
    C.zStretta = sfondo ? scala(11, 8) / C.s : 0;    // occasione: si stringe sul campo (0 = regola di prima)
    C.ox = (W - (C.vert ? CAMPO.W : CAMPO.L) * C.s) / 2;
    C.oy = (H - (C.vert ? CAMPO.L : CAMPO.W) * C.s) / 2;
    canvas.width = Math.round(W * C.dpr); canvas.height = Math.round(H * C.dpr);
    C.prato = prato();
    cam.x = W / 2; cam.y = H / 2; cam.z = calmo ? C.zBase : 1;
  }

  // I cartelloni a led: un nastro con gli sponsor uno dopo l'altro, disegnato una volta (uno per i tratti orizzontali
  // sullo schermo, uno per quelli verticali, cosi' i loghi restano dritti) e poi fatto scorrere dentro le strisce.
  const PROF_LED = 5.5;
  function nastri() {
    const sp = (arredi?.sponsor ?? []).filter((s) => s.img && (s.img.complete ?? true) && (s.img.naturalWidth || s.img.width));
    if (!sp.length) return null;
    const q = C.dpr * Math.max(1, C.zStretta || 1.3), prof = PROF_LED * C.s;
    const chiaro = (c) => { const n = parseInt((c || '#888888').slice(1), 16); return (0.3 * (n >> 16 & 255) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255)) / 255; };
    const fai = (vert, passoM) => {
      const passo = passoM * C.s, lung = passo * sp.length, t = nuovaTela();
      t.width = Math.ceil((vert ? prof : lung) * q); t.height = Math.ceil((vert ? lung : prof) * q);
      const g = t.getContext('2d'); g.scale(q, q);
      sp.forEach((s, i) => {
        const x = vert ? 0 : i * passo, y = vert ? i * passo : 0, w = vert ? prof : passo, h = vert ? passo : prof, lum = chiaro(s.col);
        g.fillStyle = '#0a0812'; g.fillRect(x, y, w + 0.5, h + 0.5);
        g.globalAlpha = lum > 0.62 || lum < 0.12 ? 0.16 : 0.62; g.fillStyle = lum < 0.12 ? '#8f86b8' : s.col; g.fillRect(x, y, w + 0.5, h + 0.5); g.globalAlpha = 1;
        const iw = s.img.naturalWidth || s.img.width, ih = s.img.naturalHeight || s.img.height, k = prof * 0.8 / Math.max(iw, ih);
        g.drawImage(s.img, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k);
      });
      return { t, lung, prof };
    };
    return { o: fai(false, 13), v: fai(true, 8.5) };
  }
  // le strisce (in metri di campo) e il loro scorrimento: i quattro lati interi
  function cartelloni() {
    const N = C.nastri, L = CAMPO.L, W = CAMPO.W, a = 2.5, b = 2.5 + PROF_LED;
    const strisce = [[0, -b, L, -a, 1], [0, W + a, L, W + b, -1], [-b, 0, -a, W, 1], [L + a, 0, L + b, W, -1]];
    const passo = calmo ? 0 : orologio * 2.2 * C.s;   // 2,2 metri al secondo
    for (const [xa, ya, xb, yb, verso] of strisce) {
      const [px, py] = P(xa, ya), [qx, qy] = P(xb, yb);
      const x = Math.min(px, qx), y = Math.min(py, qy), w = Math.abs(qx - px), h = Math.abs(qy - py), oriz = w >= h, n = oriz ? N.o : N.v;
      const via = ((passo * verso) % n.lung + n.lung) % n.lung;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      for (let p = -via; p < (oriz ? w : h); p += n.lung) { if (oriz) ctx.drawImage(n.t, x + p, y, n.lung, h); else ctx.drawImage(n.t, x, y + p, w, n.lung); }
      // il bagliore dei led: una riga chiara sul bordo verso il campo
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(0.6, C.s * 0.12); ctx.strokeRect(x, y, w, h);
    }
  }

  // Sponsor e stemma del club: li disegna il gioco sopra lo stadio (cosi' ogni allenatore ha i suoi), una volta sola
  // su una tela trasparente. Tutto in metri di campo: tabelloni lungo i due lati lunghi, tappeti ai fianchi delle porte,
  // telone con lo stemma dietro ogni porta.
  function telaArredi() {
    C.nastri = null;
    if (!arredi) return null;
    const tela = nuovaTela(); tela.width = canvas.width; tela.height = canvas.height;
    const g = tela.getContext('2d'); g.setTransform(C.dpr, 0, 0, C.dpr, 0, 0);
    const pronta = (i) => i && (i.complete ?? true) && (i.naturalWidth || i.width);
    const L = CAMPO.L, W = CAMPO.W;
    C.nastri = sfondo ? nastri() : null;
    // lo stemma del club di casa dipinto sull'erba dentro il cerchio di centrocampo, come sui parquet del basket:
    // mezzo trasparente, cosi' le fasce del prato si vedono sotto, e con la riga di meta' campo ripassata sopra
    if (pronta(arredi.stemma)) {
      const img = arredi.stemma, [cx, cy] = P(L / 2, W / 2), lato = 14.5 * C.s, iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = lato / Math.max(iw, ih);
      g.globalAlpha = 0.5; g.drawImage(img, cx - iw * k / 2, cy - ih * k / 2, iw * k, ih * k);
      g.globalAlpha = 0.6; g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = Math.max(1, C.s * 0.22);
      const [ax, ay] = P(L / 2, W / 2 - 9.15), [bx, by] = P(L / 2, W / 2 + 9.15);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      g.beginPath(); g.arc(cx, cy, Math.max(1.2, C.s * 0.3), 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
    return tela;
  }

  // Il prato si disegna una volta sola, fuori schermo
  function prato() {
    C.arredi = telaArredi();
    const tela = nuovaTela();
    tela.width = canvas.width; tela.height = canvas.height;
    const g = tela.getContext('2d'), s = C.s * C.dpr, L = CAMPO.L, W = CAMPO.W;
    g.fillStyle = COLORI.fondo; g.fillRect(0, 0, tela.width, tela.height);
    if (sfondo) {
      // l'immagine si stira finche' il suo rettangolo di gioco coincide con quello vero
      const [x0, y0, x1, y1] = sfondo.box, kx = W * s / (x1 - x0), ky = L * s / (y1 - y0);
      if (C.vert) g.setTransform(kx, 0, 0, ky, C.ox * C.dpr - x0 * kx, C.oy * C.dpr - y0 * ky);
      else g.setTransform(0, kx, -ky, 0, C.ox * C.dpr + L * s + y0 * ky, C.oy * C.dpr - x0 * kx);
      g.imageSmoothingQuality = 'high';
      g.drawImage(sfondo.img, 0, 0);
    }
    // da qui in poi si disegna in metri
    if (C.vert) g.setTransform(0, -s, s, 0, C.ox * C.dpr, (C.oy + L * C.s) * C.dpr);
    else g.setTransform(s, 0, 0, s, C.ox * C.dpr, C.oy * C.dpr);

    if (!sfondo) {
      g.fillStyle = '#0a2419'; g.fillRect(-3.6, -2, L + 7.2, W + 4);
      const fasce = 14, lf = L / fasce;
      for (let i = 0; i < fasce; i++) { g.fillStyle = i % 2 ? '#0f3a28' : '#13472f'; g.fillRect(i * lf, 0, lf + 0.05, W); }
      // la luce dei riflettori: piu' chiaro al centro, piu' scuro negli angoli
      const luce = g.createRadialGradient(L / 2, W / 2, 4, L / 2, W / 2, 68);
      luce.addColorStop(0, 'rgba(150,255,200,0.16)'); luce.addColorStop(0.6, 'rgba(60,200,140,0.05)'); luce.addColorStop(1, 'rgba(0,0,0,0.30)');
      g.fillStyle = luce; g.fillRect(0, 0, L, W);
    }
    if (!sfondo || sfondo.linee) {

    g.strokeStyle = 'rgba(236,255,246,0.86)'; g.lineWidth = Math.max(0.15, 1.25 / C.s); g.lineJoin = 'round';
    g.shadowColor = 'rgba(150,255,210,0.55)'; g.shadowBlur = 5 * C.dpr;
    g.strokeRect(0, 0, L, W);
    g.beginPath(); g.moveTo(L / 2, 0); g.lineTo(L / 2, W); g.stroke();
    g.beginPath(); g.arc(L / 2, W / 2, 9.15, 0, GIRO); g.stroke();
    g.fillStyle = 'rgba(236,255,246,0.9)';
    g.beginPath(); g.arc(L / 2, W / 2, 0.45, 0, GIRO); g.fill();
    const lunetta = Math.acos(5.5 / 9.15);
    for (const lato of [0, 1]) {
      const x = (d) => (lato ? L - d : d);
      g.strokeRect(Math.min(x(0), x(16.5)), 13.84, 16.5, 40.32);
      g.strokeRect(Math.min(x(0), x(5.5)), 24.84, 5.5, 18.32);
      g.beginPath(); g.arc(x(11), W / 2, 0.4, 0, GIRO); g.fill();
      g.beginPath();
      if (lato) g.arc(x(11), W / 2, 9.15, Math.PI - lunetta, Math.PI + lunetta); else g.arc(x(11), W / 2, 9.15, -lunetta, lunetta);
      g.stroke();
      for (const y of [0, W]) {
        g.beginPath();
        const a0 = lato ? (y ? Math.PI : Math.PI / 2) : (y ? -Math.PI / 2 : 0);
        g.arc(x(0), y, 1, a0, a0 + Math.PI / 2); g.stroke();
      }
    }
    // le porte, con la rete
    g.shadowBlur = 0;
    for (const lato of [0, 1]) {
      const x0 = lato ? L : -2.1, y0 = CAMPO.PORTA_V0, h = CAMPO.PORTA_V1 - CAMPO.PORTA_V0;
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(x0, y0, 2.1, h);
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = Math.max(0.05, 0.6 / C.s);
      g.beginPath();
      for (let y = y0; y <= y0 + h + 0.01; y += h / 9) { g.moveTo(x0, y); g.lineTo(x0 + 2.1, y); }
      for (let x = x0; x <= x0 + 2.11; x += 0.7) { g.moveTo(x, y0); g.lineTo(x, y0 + h); }
      g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(0.22, 1.8 / C.s);
      g.strokeRect(x0, y0, 2.1, h);
    }
    }
    // bordi che sfumano nel buio
    g.setTransform(1, 0, 0, 1, 0, 0);
    const m = Math.max(tela.width, tela.height);
    const buio = g.createRadialGradient(tela.width / 2, tela.height / 2, m * 0.34, tela.width / 2, tela.height / 2, m * 0.72);
    buio.addColorStop(0, 'rgba(10,8,18,0)'); buio.addColorStop(1, sfondo ? 'rgba(10,8,18,0.5)' : 'rgba(10,8,18,0.82)');   // con le tribune il buio ai bordi e' piu' leggero
    g.fillStyle = buio; g.fillRect(0, 0, tela.width, tela.height);
    // lo stesso buio da solo, da stendere sopra il filmato delle tribune
    C.velo = null;
    if (sfondo?.video) { C.velo = nuovaTela(); C.velo.width = tela.width; C.velo.height = tela.height; const v = C.velo.getContext('2d'); v.fillStyle = buio; v.fillRect(0, 0, tela.width, tela.height); }
    return tela;
  }

  const onda = (x, y, col, dura, raggio) => onde.push({ x, y, col, vita: 0, dura, raggio });
  function scoppio(x, y, col, quanti, forza) {
    if (calmo) return;
    for (let i = 0; i < quanti; i++) {
      const a = Math.random() * GIRO, v = forza * (0.25 + Math.random() * 0.75);
      part.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vita: 0, dura: 0.5 + Math.random() * 0.7, col, r: 1.2 + Math.random() * 2.2 });
    }
  }

  // Un fatto della partita da far vedere (arriva dal registro nel momento in cui succede)
  function effetto(f) {
    const col = f.l != null ? COLORI.squadre[f.l].base : '#ffffff';
    const qui = f.a ? P(f.a[0], f.a[1]) : null;
    if (f.tipo === 'tiro') caldo = 0.8;
    else if (f.tipo === 'esito') {
      const [x, y] = qui;
      if (f.esito === 'gol') {
        lampo = 1; lampoCol = col; scossa = calmo ? 0 : 1; largo = 5;
        scoppio(x, y, col, 54, 260); scoppio(x, y, '#ffffff', 22, 170);
        onda(x, y, col, 1.0, C.s * 26); onda(x, y, '#ffffff', 0.7, C.s * 13);
      } else if (f.esito === 'parata') { onda(x, y, '#7df0ff', 0.55, C.s * 8); scoppio(x, y, '#c9f8ff', 12, 110); }
      else if (f.esito === 'palo') { onda(x, y, '#ffffff', 0.45, C.s * 7); scoppio(x, y, '#fff6c2', 18, 190); scossa = calmo ? 0 : 0.35; }
      else if (f.esito === 'respinto') onda(x, y, '#ffffff', 0.3, C.s * 4);
    } else if (f.tipo === 'fallo') onda(qui[0], qui[1], '#ff8a3d', 0.7, C.s * 5.5);
    else if (f.tipo === 'recupero') onda(qui[0], qui[1], col, 0.35, C.s * 3.6);
    else if (f.tipo === 'giallo' || f.tipo === 'rosso') carte.set(f.g, { tipo: f.tipo, vita: 0 });
    else if (f.tipo === 'fuorigioco') fuorigioco = { x: f.a[0], vita: 0 };
  }

  function azzera() {
    pos = new Map(); scia = []; part = []; onde = []; carte = new Map();
    lampo = 0; scossa = 0; caldo = 0; fuorigioco = null; vista = null; largo = 3;
  }

  // sc = scena (vedi scena.js), dt = secondi veri dall'ultimo fotogramma,
  // modo = { azione: e' un'occasione, vel: quante volte piu' veloce del vero scorre la partita, salto: niente scivolate }
  function disegna(sc, dt, modo = {}) {
    if (!C.prato) ridimensiona();
    dt = Math.min(0.1, Math.max(0, dt));
    orologio += dt;
    const azione = !!modo.azione, salto = !!modo.salto || !vista;
    const k = salto ? 1 : 1 - Math.exp(-dt / (azione ? 0.26 : 0.15));

    // ---- i movimenti, addolciti ----
    const vivi = new Set();
    for (const g of sc.giocatori) {
      vivi.add(g.id);
      let q = pos.get(g.id);
      if (!q) { q = salto ? { x: g.x, y: g.y, a: 1 } : { x: 52.5, y: -1.5, a: 0 }; pos.set(g.id, q); }   // chi entra arriva da bordo campo
      const kk = salto ? 1 : g.haPalla ? 1 - Math.exp(-dt / 0.06) : g.gesto ? 1 - Math.exp(-dt / (azione ? 0.16 : 0.1)) : k;
      let dx = (g.x - q.x) * kk, dy = (g.y - q.y) * kk;
      // nelle occasioni nessuno corre piu' forte di un uomo: chi deve cambiare posto ci va di corsa, non scivola
      if (azione && !salto) {
        const passo = Math.hypot(dx, dy), tetto = (g.haPalla ? 18 : g.gesto ? 11.5 : 9.5) * (modo.vel ?? 1.5) * dt;
        if (passo > tetto) { dx *= tetto / passo; dy *= tetto / passo; }
      }
      q.x += dx; q.y += dy;
      q.a = Math.min(1, q.a + dt * 3); q.g = g;
    }
    for (const [id, q] of pos) if (!vivi.has(id)) { q.a -= dt * 2; q.g = { ...q.g, haPalla: false }; if (q.a <= 0) pos.delete(id); }

    const b = sc.palla;
    if (!vista) vista = { x: b.x, y: b.y, h: 0 };
    const kb = salto || azione ? 1 : 1 - Math.exp(-dt / 0.05);
    vista.x += (b.x - vista.x) * kb; vista.y += (b.y - vista.y) * kb; vista.h += (b.h - vista.h) * kb;
    if (salto) scia = [];
    scia.push({ x: vista.x, y: vista.y, h: vista.h, vita: 0 });
    const durataScia = caldo > 0 ? 0.5 : azione ? 0.32 : 0.2;
    for (const s of scia) s.vita += dt;
    while (scia.length && scia[0].vita > durataScia) scia.shift();

    // ---- la camera: sulle occasioni si stringe sulla palla ----
    const [bx, by] = P(vista.x, vista.y);
    // Con lo stadio: panoramica all'inizio, dopo un gol e a gioco fermo; poi si torna sul campo. Fuori dalle occasioni
    // l'inquadratura resta ferma al centro (seguire la palla a partita veloce farebbe ballare tutto).
    largo = Math.max(0, largo - dt);
    const panoramica = !calmo && C.zBase > 1 && (largo > 0 || modo.fermo);
    const stretta = azione && !calmo && !panoramica;
    const zVoluto = panoramica ? 1 : stretta ? (C.zStretta || (C.vert ? 1.3 : 1.2)) : C.zBase;
    const kc = salto ? 1 : 1 - Math.exp(-dt / (panoramica || cam.z < C.zBase * 0.98 ? 0.9 : 0.5));
    cam.z += (zVoluto - cam.z) * kc;
    const mx = C.W / (2 * cam.z), my = C.H / (2 * cam.z);
    const [tx, ty] = stretta ? [bx, by] : [C.W / 2, C.H / 2];
    cam.x += (clamp(tx, mx, C.W - mx) - cam.x) * kc; cam.y += (clamp(ty, my, C.H - my) - cam.y) * kc;
    cam.x = clamp(cam.x, mx, C.W - mx); cam.y = clamp(cam.y, my, C.H - my);

    ctx.setTransform(C.dpr, 0, 0, C.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLORI.fondo; ctx.fillRect(0, 0, C.W, C.H);
    const tremaX = scossa > 0 ? Math.sin(orologio * 83) * scossa * 5 : 0, tremaY = scossa > 0 ? Math.cos(orologio * 71) * scossa * 5 : 0;
    ctx.translate(C.W / 2 + tremaX, C.H / 2 + tremaY); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(C.prato, 0, 0, C.W, C.H);
    if (sfondo?.video) tribuneVive();
    if (C.arredi) { if (C.nastri) cartelloni(); ctx.drawImage(C.arredi, 0, 0, C.W, C.H); }

    // ---- chi ha il pallino: un alone del colore della squadra attorno alla palla ----
    const colPoss = COLORI.squadre[sc.poss].base;
    const alone = ctx.createRadialGradient(bx, by, 0, bx, by, C.s * (azione ? 13 : 17));
    alone.addColorStop(0, colPoss + '55'); alone.addColorStop(1, colPoss + '00');
    ctx.fillStyle = alone; ctx.beginPath(); ctx.arc(bx, by, C.s * 17, 0, GIRO); ctx.fill();

    // ---- la linea del fuorigioco, solo nelle occasioni ----
    // (non sugli stadi fotografati: sopra un'immagine vera sembra una riga del campo venuta male)
    if (azione && !sc.fermo && !sfondo) riga(sc.linea, 'rgba(255,255,255,0.30)', [5, 6], 1.2);
    if (fuorigioco) {
      fuorigioco.vita += dt;
      const f = 1 - fuorigioco.vita / 1.4;
      if (f <= 0) fuorigioco = null; else riga(fuorigioco.x, `rgba(255,214,64,${(0.9 * f).toFixed(3)})`, [], 2.5);
    }

    // ---- onde ----
    onde = onde.filter((o) => (o.vita += dt) < o.dura);
    for (const o of onde) {
      const f = o.vita / o.dura;
      ctx.globalAlpha = (1 - f) * 0.9; ctx.strokeStyle = o.col; ctx.lineWidth = 3 * (1 - f) + 0.6;
      ctx.beginPath(); ctx.arc(o.x, o.y, Math.max(0.5, o.raggio * (1 - (1 - f) * (1 - f))), 0, GIRO); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // ---- i giocatori ----
    const r = Math.max(6.5 / C.zBase, C.s * 1.5);   // a inquadratura di gioco le pedine restano grandi come prima
    const lista = [...pos.entries()].map(([id, q]) => ({ id, q, p: P(q.x, q.y) })).sort((u, v) => (u.q.g.haPalla - v.q.g.haPalla) || (u.p[1] - v.p[1]));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const { id, q, p: [x, y] } of lista) {
      const g = q.g, sq = COLORI.squadre[g.lato], dati = giocatori.get(id);
      ctx.globalAlpha = clamp(q.a, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(x + r * 0.18, y + r * 0.5, r * 0.95, r * 0.6, 0, 0, GIRO); ctx.fill();
      if (g.haPalla) {
        const batte = 0.5 + 0.5 * Math.sin(orologio * 9);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.globalAlpha = clamp(q.a, 0, 1) * (0.55 + 0.45 * batte);
        ctx.beginPath(); ctx.arc(x, y, r + 3 + 2 * batte, 0, GIRO); ctx.stroke();
        ctx.globalAlpha = clamp(q.a, 0, 1);
      }
      const sfum = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      sfum.addColorStop(0, g.gk ? sq.gkChiaro : sq.chiaro); sfum.addColorStop(0.75, g.gk ? sq.gk : sq.base);
      ctx.fillStyle = sfum; ctx.beginPath(); ctx.arc(x, y, r, 0, GIRO); ctx.fill();
      // il bordo e' il secondo colore della divisa (per i portieri e senza divise resta scuro): sottile, cosi' la pedina
      // resta del colore principale e non sembra nera
      ctx.lineWidth = 1.5; ctx.strokeStyle = sq.bordo && !g.gk ? sq.bordo : 'rgba(10,8,18,0.9)'; ctx.stroke();
      ctx.fillStyle = g.gk ? (sq.gkTesto ?? sq.testo) : sq.testo; ctx.font = `700 ${Math.round(r * 1.12)}px ${CARATTERE}`;
      ctx.fillText(String(dati?.numero ?? ''), x, y + r * 0.08);
      const c = carte.get(id);
      if (c) {
        c.vita += dt;
        const grande = c.vita < 1.3 ? 1 + 1.4 * Math.sin(Math.PI * Math.min(1, c.vita / 1.3)) : 1;
        const w = r * 0.5 * grande, h = r * 0.72 * grande;
        ctx.fillStyle = c.tipo === 'rosso' ? '#ff3b4e' : '#ffd23a';
        ctx.fillRect(x + r * 0.55, y - r * 0.75 - h, w, h);
        ctx.strokeStyle = 'rgba(10,8,18,0.9)'; ctx.lineWidth = 1; ctx.strokeRect(x + r * 0.55, y - r * 0.75 - h, w, h);
      }
    }
    ctx.globalAlpha = 1;

    // ---- il nome di chi ha la palla, nelle occasioni ----
    if (azione) {
      const u = lista.find((e) => e.q.g.haPalla);
      const dati = u && giocatori.get(u.id);
      if (dati) {
        const testo = cognome(dati.nome).toUpperCase();
        ctx.font = `700 ${Math.round(Math.max(11, r * 1.05))}px ${CARATTERE}`;
        const w = ctx.measureText(testo).width + 12, h = Math.max(16, r * 1.5);
        const x = clamp(u.p[0], cam.x - mx + w / 2 + 4, cam.x + mx - w / 2 - 4), y = u.p[1] - r - h * 0.5 - 7;
        ctx.fillStyle = 'rgba(10,8,18,0.82)'; ctx.fillRect(x - w / 2, y - h / 2, w, h);
        ctx.fillStyle = COLORI.squadre[u.q.g.lato].base; ctx.fillRect(x - w / 2, y + h / 2 - 2, w, 2);
        ctx.fillStyle = '#ffffff'; ctx.fillText(testo, x, y);
      }
    }

    // ---- la palla: ombra a terra, scia, e si ingrandisce quando si alza ----
    const rb = Math.max(3 / C.zBase, C.s * 0.6);
    caldo = Math.max(0, caldo - dt);
    for (const s of scia) {
      const f = 1 - s.vita / durataScia;
      if (f <= 0) continue;
      const [x, y] = P(s.x, s.y);
      ctx.globalAlpha = f * f * (caldo > 0 ? 0.75 : 0.4); ctx.fillStyle = caldo > 0 ? '#ffe28a' : '#ffffff';
      ctx.beginPath(); ctx.arc(x, y - s.h * C.s * 3.5, rb * (0.35 + 0.65 * f) * (1 + 0.6 * s.h), 0, GIRO); ctx.fill();
    }
    ctx.globalAlpha = 0.4; ctx.fillStyle = '#000000';
    ctx.beginPath(); ctx.ellipse(bx + 1 + vista.h * 4, by + 2 + vista.h * 3, rb * 1.05, rb * 0.7, 0, 0, GIRO); ctx.fill();
    ctx.globalAlpha = 1;
    const py = by - vista.h * C.s * 3.5, rr = rb * (1 + 0.6 * vista.h);
    ctx.shadowColor = caldo > 0 ? '#ffd34d' : '#ffffff'; ctx.shadowBlur = caldo > 0 ? 18 : 10;
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(bx, py, rr, 0, GIRO); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(10,8,18,0.75)'; ctx.lineWidth = 1; ctx.stroke();

    // ---- scintille ----
    part = part.filter((q) => (q.vita += dt) < q.dura);
    for (const q of part) {
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 2.2 * dt; q.vy = q.vy * (1 - 2.2 * dt) + 120 * dt;
      ctx.globalAlpha = 1 - q.vita / q.dura; ctx.fillStyle = q.col;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, GIRO); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ---- il lampo del gol, su tutto lo schermo ----
    ctx.setTransform(C.dpr, 0, 0, C.dpr, 0, 0);
    if (lampo > 0) {
      ctx.globalAlpha = lampo * 0.42; ctx.fillStyle = lampoCol; ctx.fillRect(0, 0, C.W, C.H);
      ctx.globalAlpha = 1; lampo = Math.max(0, lampo - dt * 1.8);
    }
    scossa = Math.max(0, scossa - dt * 2.2);
  }

  // Stadi animati (Ultimate e Special): attorno al campo scorre un filmato in ciclo della stessa vista dall'alto,
  // steso con la stessa trasformazione dell'immagine. Il prato resta quello fermo, ridisegnato sopra: cosi' le linee e i
  // giocatori non ballano. I filmati sono due copie sfasate che si danno il cambio in dissolvenza, perche' il ciclo
  // generato non si richiude da solo alla perfezione.
  function tribuneVive() {
    let [a, b] = [sfondo.video[giro], sfondo.video[1 - giro]];
    // tutti e due fermi (stadio appena scelto, o filmato messo in pausa dal telefono): riparte quello davanti
    if (a.paused && b.paused && a.src) { if (a.ended) a.currentTime = 0; a.play().catch(() => {}); }
    if (!(a.readyState >= 2)) return;
    const resta = (a.duration || 0) - a.currentTime, CAMBIO = 0.6;
    if (a.duration && resta < CAMBIO && b.paused) { b.currentTime = 0; b.play().catch(() => {}); }
    const s = C.s, [x0, y0, x1, y1] = sfondo.box, kx = CAMPO.W * s / (x1 - x0), ky = CAMPO.L * s / (y1 - y0);
    const lw = sfondo.img.naturalWidth || sfondo.img.width, lh = sfondo.img.naturalHeight || sfondo.img.height;
    ctx.save();
    if (C.vert) ctx.transform(kx, 0, 0, ky, C.ox - x0 * kx, C.oy - y0 * ky);
    else ctx.transform(0, kx, -ky, 0, C.ox + CAMPO.L * s + y0 * ky, C.oy - x0 * kx);
    // il filmato generato puo' uscire spostato di qualche punto rispetto all'immagine: lo si rimette a registro
    const [fx, fy] = sfondo.sposta ? [sfondo.sposta[0] * lw / 760, sfondo.sposta[1] * lw / 760] : [0, 0];
    ctx.drawImage(a, fx, fy, lw, lh);
    if (a.duration && resta < CAMBIO && b.readyState >= 2) { ctx.globalAlpha = clamp(1 - resta / CAMBIO, 0, 1); ctx.drawImage(b, fx, fy, lw, lh); ctx.globalAlpha = 1; }
    ctx.restore();
    if (a.ended || (a.duration && resta < 0.04)) { a.pause(); giro = 1 - giro; }
    // il prato fermo sopra il filmato (campo piu' un metro e mezzo di bordo), poi il buio ai bordi
    const m = 1.5 * s, [px, py] = P(C.vert ? 0 : 0, 0), [qx, qy] = P(CAMPO.L, CAMPO.W);
    const rx = Math.min(px, qx) - m, ry = Math.min(py, qy) - m, rw = Math.abs(qx - px) + 2 * m, rh = Math.abs(qy - py) + 2 * m;
    ctx.drawImage(C.prato, rx * C.dpr, ry * C.dpr, rw * C.dpr, rh * C.dpr, rx, ry, rw, rh);
    if (C.velo) ctx.drawImage(C.velo, 0, 0, C.W, C.H);
  }

  // una linea da un lato all'altro del campo, all'altezza x
  function riga(x, colore, tratti, spessore) {
    const [x0, y0] = P(x, 0), [x1, y1] = P(x, CAMPO.W);
    ctx.strokeStyle = colore; ctx.lineWidth = spessore; ctx.setLineDash(tratti);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.setLineDash([]);
  }

  return { ridimensiona, disegna, effetto, azzera, misure: C, punto: P, gira: (v) => { girato = typeof v === 'function' ? v : () => !!v; }, posti: () => pos, usaGiocatori: (m) => { giocatori = m; }, usaColori: (due) => { COLORI.squadre = due; if (C.prato) C.arredi = telaArredi(); }, usaArredi: (x) => { arredi = x; if (C.prato) C.arredi = telaArredi(); }, usaSfondo: (x) => { const cambia = !sfondo !== !x; sfondo = x; giro = 0; if (C.prato) { if (cambia) ridimensiona(); else C.prato = prato(); } } };
}
