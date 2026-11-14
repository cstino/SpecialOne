// ============================================================
//  PARTITA LIVE — L'INTRO PRIMA DEL CALCIO D'INIZIO
//
//  Quaranta secondi, uguali per tutti e non saltabili: la diretta e' una sola e comincia all'ora della giornata.
//  Le scene seguono l'orologio del server (quanti secondi mancano al via), non un proprio timer: chi entra a meta'
//  intro la trova al punto giusto, con le animazioni gia' avanti di quanto serve.
//
//    creaIntro(radice, dati) -> { aggiorna(mancano, presentazione), chiudi() }
//      dati = { squadre: [{ nome, sigla, stemma, colore }], titolo, sotto, stadio: { nome, video?, immagine? },
//               classifiche: [per la squadra di casa, per l'ospite], ognuna [{ id, sigla, nome, stemma, posizione, punti, giocate }],
//               marchio: il simbolo di SpecialOne,  conferenze: [{ nome, logo } | null, idem] (la conference di ogni squadra),
//               idSquadre: [casa, ospite],
//               foto: (indirizzo del catalogo) -> url,  figura?: (tela, giocatore, lato) -> disegna il giocatore }
//      presentazione = { squadre: [{ modulo, undici: [{ id, nome, slot, numero, foto, ovr }] }] }  (dal server)
// ============================================================
import { REP } from '../motore-live/campo.js';

// le scene, in secondi prima del calcio d'inizio: [da, a, nome]
export const SCENE = [[40, 34, 'locandina'], [34, 28, 'stadio'], [28, 23, 'classifica'], [23, 13, 'undici0'], [13, 3, 'undici1'], [3, 0, 'via']];
export const DURATA_INTRO = SCENE[0][0];
const SIGLA = { GK: 'POR', CB: 'DC', RB: 'TD', LB: 'TS', CDM: 'CDC', CM: 'CC', RM: 'ED', LM: 'ES', CAM: 'COC', RW: 'AD', LW: 'AS', ST: 'ATT' };
const cognome = (n) => String(n).trim().split(/\s+/).pop();
// Mezzo campo in prospettiva, disegnato coi conti invece che con una trasformazione: cosi' si sa dove cade ogni punto
// del prato e i giocatori si mettono al loro posto. d = profondita' (0 la meta' campo, lontana; 1 la linea di porta,
// vicina), v = larghezza (0 sinistra, 1 destra). Lo schermo e' in percentuali della scena.
const PR = { y0: 17, y1: 99, w0: 52, w1: 128 };
const larghezzaA = (d) => 1 / (1 / PR.w0 + d * (1 / PR.w1 - 1 / PR.w0));
export const puntoCampo = (d, v) => { const w = larghezzaA(d); return [50 + (v - 0.5) * w, PR.y0 + (PR.y1 - PR.y0) * (w - PR.w0) / (PR.w1 - PR.w0), w / PR.w1]; };
const MEZZO_CAMPO = (() => {
  const P = (d, v) => { const [x, y] = puntoCampo(d, v); return `${x.toFixed(2)} ${y.toFixed(2)}`; };
  const quadro = (d0, d1, v0, v1) => `M${P(d0, v0)}L${P(d0, v1)}L${P(d1, v1)}L${P(d1, v0)}Z`;
  const m = (metri) => 1 - metri / 52.5, lato = (metri) => metri / 68;   // dalla linea di porta, e dalla linea laterale
  let fasce = '';
  for (let k = 0; k < 8; k++) fasce += `<path d="${quadro(k / 8, (k + 1) / 8, 0, 1)}" fill="${k % 2 ? '#1c7541' : '#186739'}"/>`;
  // i cerchi: punti presi sul cerchio vero (9,15 metri) e portati in prospettiva
  const arco = (cd, cv, da, a) => { let p = ''; for (let k = 0; k <= 24; k++) { const t = da + (a - da) * k / 24; p += `${k ? 'L' : 'M'}${P(cd + Math.sin(t) * 9.15 / 52.5, cv + Math.cos(t) * 9.15 / 68)}`; } return p; };
  const linee = [quadro(0, 1, 0, 1), arco(0, 0.5, 0, Math.PI), quadro(m(16.5), 1, lato(13.85), lato(54.15)), quadro(m(5.5), 1, lato(24.85), lato(43.15)), arco(m(11), 0.5, Math.PI + 0.927, 2 * Math.PI - 0.927)];
  const punto = (d) => { const [x, y] = puntoCampo(d, 0.5); return `<ellipse cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" rx=".55" ry=".3" fill="#fff"/>`; };
  return `<svg class="inErba" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="inLontano" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07050d" stop-opacity=".88"/><stop offset=".42" stop-color="#07050d" stop-opacity="0"/></linearGradient></defs>`
    + `${fasce}<g fill="none" stroke="rgba(255,255,255,.9)" stroke-width=".42" vector-effect="non-scaling-stroke" stroke-linejoin="round">${linee.map((d) => `<path d="${d}" vector-effect="non-scaling-stroke"/>`).join('')}</g>${punto(m(11))}${punto(0)}`
    + `<path d="${quadro(0, 1, 0, 1)}" fill="url(#inLontano)"/></svg>`;
})();
// quanto sta avanti ogni ruolo sul mezzo campo (0 = meta' campo, 1 = porta) e di quanto si allargano i compagni di reparto
const PROFONDO = { GK: 0.94, CB: 0.75, LB: 0.71, RB: 0.71, LWB: 0.65, RWB: 0.65, CDM: 0.6, CM: 0.49, LM: 0.46, RM: 0.46, CAM: 0.36, LW: 0.24, RW: 0.24, CF: 0.2, ST: 0.14 };
const PASSO = [0, 0, 0.32, 0.31, 0.25, 0.2, 0.17];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function creaIntro(radice, dati) {
  const doc = radice.ownerDocument, casa = doc.querySelector('#intro');
  if (!casa) return { aggiorna() {}, chiudi() {} };
  let scena = null, ultimoNumero = null;
  // il filmato dello stadio si comincia a scaricare subito, cosi' quando tocca a lui e' gia' pronto; finche' non lo
  // e' si vede la ripresa aerea ferma, che sta sotto
  let filmato = null;
  let filmatoPronto = false;
  if (dati.stadio?.video) {
    filmato = doc.createElement('video'); Object.assign(filmato, { muted: true, playsInline: true }); filmato.className = 'inFilm video';
    filmato.setAttribute('playsinline', ''); filmato.setAttribute('muted', ''); filmato.dataset.vuoto = '1';
    filmato.addEventListener('playing', () => { delete filmato.dataset.vuoto; });
    // il telefono non scarica un filmato finche' non parte, e allora si fermava dopo un attimo ad aspettare i dati:
    // lo si scarica tutto subito e lo si fa partire solo se e' arrivato per intero
    fetch(dati.stadio.video).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (!b) return; filmato.src = URL.createObjectURL(new Blob([b], { type: 'video/mp4' })); filmato.load?.(); filmatoPronto = true; if (scena === 'stadio') partiFilmato(0); }).catch(() => {});
  }
  function partiFilmato(da) { if (!filmato || !filmatoPronto) return; try { filmato.currentTime = Math.min(4.6, Math.max(0, da)); } catch { /* non ancora pronto */ } filmato.play?.().catch(() => {}); }
  // la fascia del marchio, sempre in vista: SpecialOne, la lega e la giornata, e il logo della conference se c'e'
  if (!casa.querySelector('.inMarca')) {
    const m = doc.createElement('div'); m.className = 'inMarca';
    const cf = dati.conferenze?.[0] && dati.conferenze[0].nome === dati.conferenze?.[1]?.nome ? dati.conferenze[0] : null;
    m.innerHTML = `${dati.marchio ? `<img src="${esc(dati.marchio)}" alt="">` : ''}<b>SpecialOne</b><i></i><span>${esc([dati.sotto, dati.titolo].filter(Boolean).join(' · '))}</span>${cf ? `<img class="conf" src="${esc(cf.logo)}" alt="${esc(cf.nome)}">` : ''}`;
    casa.append(m);
  }
  const stemma = (l, cls = '') => (dati.squadre[l].stemma ? `<img class="${cls}" src="${esc(dati.squadre[l].stemma)}" alt="">` : `<span class="${cls} inSenza">${esc(dati.squadre[l].sigla)}</span>`);

  function locandina() {
    return `<div class="inLoc"><p class="inSopra" style="--d:.15s">${esc(dati.sotto ?? '')}</p><h1 class="inTitolo" style="--d:.3s">${esc(dati.titolo ?? 'Partita live')}</h1>`
      + `<div class="inSfida"><div class="inSq sx" style="--d:.7s">${stemma(0, 'inStemma')}<b>${esc(dati.squadre[0].nome)}</b></div><span class="inVs" style="--d:1.35s">VS</span><div class="inSq dx" style="--d:.9s">${stemma(1, 'inStemma')}<b>${esc(dati.squadre[1].nome)}</b></div></div>`
      + (dati.stadio?.nome ? `<p class="inDove" style="--d:2.1s">${esc(dati.stadio.nome)}</p>` : '') + '</div>';
  }
  function stadio() {
    const s = dati.stadio ?? {};
    const sfondo = s.immagine ? `<img class="inFilm fermo" src="${esc(s.immagine)}" alt="">` : '<div class="inFilm luci"><i></i><i></i><i></i><i></i></div>';
    return `<div class="inStadio">${sfondo}<div class="inTarga" style="--d:.9s"><small>Si gioca qui</small><b>${esc(s.nome ?? `Lo stadio di ${dati.squadre[0].nome}`)}</b><span>${esc(dati.squadre[0].nome)} in casa</span></div></div>`;
  }
  function classifica() {
    const di = (l) => dati.classifiche?.[l] ?? [], A = di(0), B = di(1);
    if (!A.length && !B.length) return `<div class="inClass"><h2 class="inTitolo piccolo" style="--d:.2s">${esc(dati.titolo ?? '')}</h2></div>`;
    const stessa = A.length === B.length && A.every((r, i) => r.id === B[i]?.id);
    // le righe da mostrare: le prime tre, e ogni squadra con chi le sta subito sopra e subito sotto; fra un gruppo e
    // l'altro tre puntini, cosi' si capisce che in mezzo ce ne sono altre
    const tabella = (K, lati, quanteInTesta) => {
      const tieni = new Set(K.slice(0, quanteInTesta).map((r) => r.id));
      for (const l of lati) { const i = K.findIndex((r) => r.id === dati.idSquadre[l]); for (const j of [i - 1, i, i + 1]) if (K[j]) tieni.add(K[j].id); }
      let out = '', prima = -1, n = 0;
      K.forEach((r, i) => {
        if (!tieni.has(r.id)) return;
        if (prima >= 0 && i > prima + 1) out += `<div class="inSalto" style="--d:${(0.3 + n * 0.1).toFixed(2)}s"><i></i><i></i><i></i></div>`;
        const l = dati.idSquadre.indexOf(r.id);
        out += `<div class="inPosto ${l >= 0 ? 'io' : ''}" style="--d:${(0.3 + n++ * 0.1).toFixed(2)}s${l >= 0 ? `;--col:${esc(dati.squadre[l].colore ?? (l ? '#ffbe55' : '#b78bff'))}` : ''}"><i>${r.posizione}</i>${r.stemma ? `<img src="${esc(r.stemma)}" alt="">` : '<span></span>'}<b>${esc(r.nome || r.sigla)}</b><em>${r.giocate}</em><u>${r.punti}</u></div>`;
        prima = i;
      });
      return `<div class="inTab"><div class="inPosto capo"><i>#</i><span></span><b>Squadra</b><em>PG</em><u>Pt</u></div>${out}</div>`;
    };
    const conf = (l) => dati.conferenze?.[l], testa = (l) => (conf(l) ? `<div class="inConf" style="--d:.15s"><img src="${esc(conf(l).logo)}" alt=""><b>${esc(conf(l).nome)}</b></div>` : '');
    return `<div class="inClass"><h2 class="inTitolo piccolo" style="--d:.1s">Classifica</h2>`
      + (stessa ? `${testa(0)}${tabella(A, [0, 1], 3)}` : `${testa(0)}${tabella(A, [0], 1)}${testa(1)}${tabella(B, [1], 1)}`) + '</div>';
  }
  function undici(l, pres) {
    const sq = pres?.squadre?.[l], U = sq?.undici ?? [];
    const righe = { GK: [], DEF: [], MID: [], ATT: [] };
    for (const g of U) (righe[REP[g.slot] ?? 'MID']).push(g);
    // ognuno al suo posto sul prato: la profondita' la da' il ruolo, la larghezza il posto nel reparto (da sinistra a
    // destra, come sono elencati). Entrano da dietro, il portiere per primo; chi e' piu' vicino sta sopra e piu' grande.
    let n = 0, html = '';
    for (const k of ['GK', 'DEF', 'MID', 'ATT']) {
      const R = righe[k], passo = PASSO[Math.min(R.length, 6)];
      R.forEach((g, i) => {
        const [x, y, vicino] = puntoCampo(PROFONDO[g.slot] ?? 0.5, 0.5 + (i - (R.length - 1) / 2) * passo), d = 0.8 + n++ * 0.4;
        html += `<div class="inGio" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--k:${(0.7 + 0.36 * vicino).toFixed(3)};z-index:${Math.round(y)}"><div style="--d:${d.toFixed(2)}s"><div class="inFig">${dati.figura ? `<canvas width="300" height="300" data-id="${g.id}"></canvas>` : g.foto ? `<img src="${esc(dati.foto?.(g.foto) ?? '')}" alt="" loading="eager">` : `<span>${esc(cognome(g.nome)[0])}</span>`}</div><b>${esc(cognome(g.nome))}</b><small><i>${g.numero ?? ''}</i>${SIGLA[g.slot] ?? g.slot}</small></div></div>`;
      });
    }
    return `<div class="inUndici ${l ? 'dx' : 'sx'}" style="--col:${esc(dati.squadre[l].colore ?? (l ? '#ffbe55' : '#b78bff'))}"><div class="inCampo">${MEZZO_CAMPO}${html}</div><header><span style="--d:.1s">${stemma(l, 'inStemma')}</span><div style="--d:.25s"><b>${esc(dati.squadre[l].nome)}</b><small>Formazione titolare${sq?.modulo ? ` · ${esc(sq.modulo)}` : ''}</small></div></header></div>`;
  }

  function monta(nome, salto, pres) {
    const html = nome === 'locandina' ? locandina() : nome === 'stadio' ? stadio() : nome === 'classifica' ? classifica() : nome === 'undici0' ? undici(0, pres) : nome === 'undici1' ? undici(1, pres) : '<div class="inVia"><b id="inConto"></b><span>Calcio d’inizio</span></div>';
    const s = doc.createElement('section'); s.className = `inScena in-${nome.replace(/\d/, '')}`; s.style.setProperty('--salto', `${salto.toFixed(2)}s`); s.innerHTML = html;
    casa.querySelector('.inScena.esce')?.remove();
    const vecchia = casa.querySelector('.inScena'); if (vecchia) { vecchia.classList.add('esce'); setTimeout(() => vecchia.remove(), 520); }
    casa.append(s);
    if (dati.figura && nome.startsWith('undici')) { const l = Number(nome.slice(-1)); for (const t of s.querySelectorAll('canvas')) { const g = pres?.squadre?.[l]?.undici.find((x) => String(x.id) === t.dataset.id); if (g) dati.figura(t, g, l); } }
    if (filmato && nome === 'stadio') { const fermo = s.querySelector('.inFilm'); if (fermo) fermo.after(filmato); else s.querySelector('.inStadio')?.prepend(filmato); partiFilmato(salto); }
  }

  return {
    // mancano = secondi al calcio d'inizio. Fuori dai quaranta secondi l'intro non c'e'.
    aggiorna(mancano, pres) {
      if (mancano == null || mancano > DURATA_INTRO || mancano <= 0) { if (!casa.hidden) this.chiudi(); return false; }
      const sc = SCENE.find(([da, a]) => mancano <= da && mancano > a) ?? SCENE[SCENE.length - 1];
      // le formazioni arrivano dal server: finche' non ci sono si resta sulla scena prima
      const nome = sc[2].startsWith('undici') && !pres ? 'classifica' : sc[2];
      if (casa.hidden) { casa.hidden = false; casa.classList.remove('via'); }
      if (nome !== scena) { scena = nome; monta(nome, nome === sc[2] ? sc[0] - mancano : 0, pres); }
      if (nome === 'via') { const n = Math.max(1, Math.ceil(mancano)); if (n !== ultimoNumero) { ultimoNumero = n; const b = casa.querySelector('#inConto'); if (b) { b.textContent = String(n); b.classList.remove('batte'); void b.offsetWidth; b.classList.add('batte'); } } }
      casa.style.setProperty('--avanti', (1 - mancano / DURATA_INTRO).toFixed(4));
      return true;
    },
    chiudi() { if (casa.hidden) return; scena = null; ultimoNumero = null; casa.classList.add('via'); setTimeout(() => { casa.hidden = true; casa.classList.remove('via'); casa.querySelectorAll('.inScena').forEach((x) => x.remove()); }, 450); },
  };
}
