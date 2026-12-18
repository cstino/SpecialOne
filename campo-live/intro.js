// ============================================================
//  PARTITA LIVE — L'INTRO PRIMA DEL CALCIO D'INIZIO
//
//  Sessanta secondi, uguali per tutti e non saltabili: la diretta e' una sola e comincia all'ora della giornata.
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
// Dal 18/12/2026 sessanta secondi invece di quaranta: Giuseppe e Davìd presentano lo stadio (locandina e stadio) e
// Giuseppe legge le formazioni giocatore per giocatore (20 secondi per squadra invece di 10).
export const SCENE = [[60, 54, 'locandina'], [54, 47, 'stadio'], [47, 43, 'classifica'], [43, 23, 'undici0'], [23, 3, 'undici1'], [3, 0, 'via']];
export const DURATA_INTRO = SCENE[0][0];
const SIGLA = { GK: 'POR', CB: 'DC', RB: 'TD', LB: 'TS', CDM: 'CDC', CM: 'CC', RM: 'ED', LM: 'ES', CAM: 'COC', RW: 'AD', LW: 'AS', ST: 'ATT' };
const cognome = (n) => String(n).trim().split(/\s+/).pop();
// Il campo delle formazioni: tutto il campo in prospettiva, visto da dietro la porta avversaria, disegnato coi conti
// (cosi' si sa dove cade ogni punto e i giocatori si mettono al loro posto). Niente erba: fondo scuro e righe del
// colore della squadra, come nelle grafiche delle formazioni che si vedono in tv.
//   d = profondita' (0 la propria linea di porta, lontana, in alto; 1 quella avversaria, vicina)
//   v = larghezza (0 sinistra, 1 destra).  Lo schermo e' in percentuali della scena.
// La prospettiva e' addolcita apposta: quella vera schiaccia le file lontane una sull'altra (portiere e difesa
// finivano a quaranta punti di distanza), qui il campo si stringe verso il fondo ma le file restano leggibili.
const PR = { y0: 33, y1: 95, w0: 64, w1: 118 };
export const puntoCampo = (d, v) => { const t = Math.pow(Math.min(1, Math.max(0, d)), 0.85), w = PR.w0 + (PR.w1 - PR.w0) * t; return [50 + (v - 0.5) * w, PR.y0 + (PR.y1 - PR.y0) * t, t]; };
const CAMPO_INTERO = (() => {
  const P = (d, v) => { const [x, y] = puntoCampo(d, v); return `${x.toFixed(2)} ${y.toFixed(2)}`; };
  const quadro = (d0, d1, v0, v1) => `M${P(d0, v0)}L${P(d0, v1)}L${P(d1, v1)}L${P(d1, v0)}Z`;
  const m = (metri) => metri / 105, lato = (metri) => metri / 68;
  let fasce = '';
  for (let k = 0; k < 12; k += 2) fasce += `<path d="${quadro(k / 12, (k + 1) / 12, 0, 1)}" class="fascia"/>`;
  // i cerchi: punti presi sul cerchio vero (9,15 metri) e portati in prospettiva
  const arco = (cd, cv, da, a) => { let p = ''; for (let k = 0; k <= 28; k++) { const t = da + (a - da) * k / 28; p += `${k ? 'L' : 'M'}${P(cd + Math.sin(t) * 9.15 / 105, cv + Math.cos(t) * 9.15 / 68)}`; } return p; };
  const linee = [quadro(0, 1, 0, 1), `M${P(0.5, 0)}L${P(0.5, 1)}`, arco(0.5, 0.5, 0, 2 * Math.PI),
    quadro(0, m(16.5), lato(13.85), lato(54.15)), quadro(0, m(5.5), lato(24.85), lato(43.15)), arco(m(11), 0.5, 0.927, Math.PI - 0.927),
    quadro(1 - m(16.5), 1, lato(13.85), lato(54.15)), quadro(1 - m(5.5), 1, lato(24.85), lato(43.15)), arco(1 - m(11), 0.5, Math.PI + 0.927, 2 * Math.PI - 0.927)];
  const punto = (d) => { const [x, y, k] = puntoCampo(d, 0.5); return `<ellipse cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" rx="${(1.1 * k).toFixed(2)}" ry="${(0.5 * k).toFixed(2)}" class="punto"/>`; };
  return `<svg class="inErba" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${quadro(0, 1, 0, 1)}" class="fondo"/>${fasce}`
    + `<g class="righe">${linee.map((d) => `<path d="${d}" vector-effect="non-scaling-stroke"/>`).join('')}</g>${punto(m(11))}${punto(0.5)}${punto(1 - m(11))}</svg>`;
})();
// quanto sta avanti ogni ruolo (0 = la propria porta, 1 = quella avversaria) e di quanto si allargano i compagni di reparto
// Quanto sta avanti ogni ruolo (0 = la propria porta, 1 = quella avversaria). Serve a capire chi sta sulla stessa
// linea: i ruoli vicini (terzini e centrali, esterni e mezzali, trequartista e ali) fanno linea insieme.
const PROFONDO = { GK: 0.035, CB: 0.2, LB: 0.235, RB: 0.235, LWB: 0.3, RWB: 0.3, CDM: 0.365, CM: 0.455, LM: 0.48, RM: 0.48, CAM: 0.57, LW: 0.62, RW: 0.62, CF: 0.66, ST: 0.795 };
const DI_LATO = (slot) => (slot[0] === 'L' ? -1 : slot[0] === 'R' ? 1 : 0);
// Le linee di una formazione, dal portiere alle punte, e chi ci sta, da sinistra a destra. Vale per tutti i moduli e
// per gli schemi fatti a mano: al massimo cinque linee (portiere compreso), cosi' sullo schermo ci stanno sempre.
export function lineeDi(undici) {
  const dif = undici.filter((g) => REP[g.slot] === 'DEF').length;
  // con la difesa a cinque i due esterni salgono: sono quinti, non terzini
  const fondo = (g) => (dif >= 5 && (g.slot === 'LB' || g.slot === 'RB') ? PROFONDO.LWB : PROFONDO[g.slot] ?? 0.45);
  const ordinati = undici.map((g, i) => ({ g, d: fondo(g), i })).sort((a, b) => a.d - b.d || a.i - b.i);
  const linee = [];
  for (const x of ordinati) { const u = linee[linee.length - 1]; if (u && x.g.slot !== 'GK' && u.slot !== 'GK' && x.d - u.d < 0.07) { u.chi.push(x); u.d = x.d; } else linee.push({ chi: [x], d: x.d, da: x.d, slot: x.g.slot === 'GK' ? 'GK' : null }); }
  // troppe linee: si uniscono le due piu' vicine (mai col portiere), finche' non sono cinque
  while (linee.length > 5) {
    let k = 2, min = Infinity;
    for (let j = 2; j < linee.length; j++) { const salto = linee[j].da - linee[j - 1].d; if (salto < min) { min = salto; k = j; } }
    linee[k - 1].chi.push(...linee[k].chi); linee[k - 1].d = linee[k].d; linee.splice(k, 1);
  }
  // dentro ogni linea: chi sta a sinistra, i centrali nell'ordine in cui sono elencati, chi sta a destra
  return linee.map((l) => {
    const sx = l.chi.filter((x) => DI_LATO(x.g.slot) < 0), dx = l.chi.filter((x) => DI_LATO(x.g.slot) > 0), centro = l.chi.filter((x) => DI_LATO(x.g.slot) === 0).sort((a, b) => a.i - b.i);
    // fra i centrali, chi gioca piu' basso degli altri (il mediano fra due mezzali) sta in mezzo
    const basso = centro.length >= 3 ? centro.filter((x) => x.d === Math.min(...centro.map((y) => y.d))) : [];
    if (basso.length === 1 && centro.some((x) => x.d > basso[0].d)) { centro.splice(centro.indexOf(basso[0]), 1); centro.splice(Math.floor(centro.length / 2), 0, basso[0]); }
    return [...sx, ...centro, ...dx].map((x) => x.g);
  });
}
// quanto distano due compagni di linea, in centesimi della larghezza dello schermo, secondo quanti sono
const PASSO = [0, 0, 30, 29, 23.3, 17.5, 14];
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
  // Niente fascia in alto: l'intro e' a tutto schermo (richiesta del committente, 15/11). Il marchio, la lega e la
  // fase stanno dentro la locandina. Chi ospita la pagina (l'app) lo sa da un messaggio e toglie la sua riga.
  casa.querySelector('.inMarca')?.remove();
  const avvisa = (attiva) => { try { if (typeof window !== 'undefined' && window.parent && window.parent !== window) window.parent.postMessage({ s1live: 'intro', attiva }, window.location.origin); } catch { /* fuori da una cornice */ } };
  const stemma = (l, cls = '') => (dati.squadre[l].stemma ? `<img class="${cls}" src="${esc(dati.squadre[l].stemma)}" alt="">` : `<span class="${cls} inSenza">${esc(dati.squadre[l].sigla)}</span>`);

  function locandina() {
    // dietro, lo sfondo della fase (stagione regolare, Title Playoff, Draft Playoff); sopra il marchio, la lega,
    // il logo della fase e la giornata
    const cf = dati.conferenze?.[0] && dati.conferenze[0].nome === dati.conferenze?.[1]?.nome ? dati.conferenze[0] : null;
    return (dati.fase?.sfondo ? `<img class="inFaseSfondo" src="${esc(dati.fase.sfondo)}" alt="">` : '')
      + `<div class="inLoc">${dati.marchio ? `<img class="inMarchio" src="${esc(dati.marchio)}" alt="SpecialOne" style="--d:.05s">` : ''}<p class="inSopra" style="--d:.15s">${esc(dati.sotto ?? '')}</p>`
      + (dati.fase?.logo ? `<img class="inFaseLogo" src="${esc(dati.fase.logo)}" alt="${esc(dati.fase.nome ?? '')}" style="--d:.22s">` : '')
      + (cf ? `<p class="inConfRiga" style="--d:.26s"><img src="${esc(cf.logo)}" alt=""><span>${esc(cf.nome)}</span></p>` : '')
      + `<h1 class="inTitolo" style="--d:.3s">${esc(dati.titolo ?? 'Partita live')}</h1>`
      + `<div class="inSfida"><div class="inSq sx" style="--d:.7s">${stemma(0, 'inStemma')}<b>${esc(dati.squadre[0].nome)}</b></div><span class="inVs" style="--d:1.35s">VS</span><div class="inSq dx" style="--d:.9s">${stemma(1, 'inStemma')}<b>${esc(dati.squadre[1].nome)}</b></div></div>`
      + (dati.stadio?.nome ? `<p class="inDove" style="--d:2.1s">${esc(dati.stadio.nome)}</p>` : '') + '</div>';
  }
  function stadio() {
    const s = dati.stadio ?? {};
    const sfondo = s.immagine ? `<img class="inFilm fermo" src="${esc(s.immagine)}" alt="">` : '<div class="inFilm luci"><i></i><i></i><i></i><i></i></div>';
    return `<div class="inStadio">${sfondo}<div class="inDoveSiGioca"><small style="--d:.7s">Si gioca qui</small><b style="--d:.9s">${esc(s.nome ?? `Lo stadio di ${dati.squadre[0].nome}`)}</b><span style="--d:1.15s">${esc(dati.squadre[0].nome)} in casa</span></div></div>`;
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
    // Ognuno al suo posto: le linee della formazione (lineeDi) si spartiscono l'altezza del campo in parti uguali, dal
    // portiere in alto alle punte in basso, e su ogni linea i compagni si spartiscono la larghezza. Cosi' nessuna
    // targhetta finisce sopra un compagno, con qualunque modulo. Le linee lontane sono un po' piu' strette e piccole.
    let n = 0, html = '';
    const linee = lineeDi(U), ALTO = 35.5, BASSO = 88, passoY = linee.length > 1 ? (BASSO - ALTO) / (linee.length - 1) : 0;
    linee.forEach((R, j) => {
      const t = linee.length > 1 ? j / (linee.length - 1) : 0, y = ALTO + passoY * j;
      // due uomini di fascia da soli (le ali, i quinti) stanno larghi; due centrali stanno vicini
      const larghi = R.length === 2 && R.every((g) => DI_LATO(g.slot) !== 0);
      const passo = larghi ? 58 : PASSO[Math.min(R.length, 6)] * (R.length <= 3 ? 0.8 + 0.2 * t : 1);
      R.forEach((g, i) => {
        const x = 50 + (i - (R.length - 1) / 2) * passo, d = 0.9 + n++ * 0.4;
        html += `<div class="inGio" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--k:${(0.9 + 0.14 * t).toFixed(3)};--passo:${(R.length > 1 ? passo : 40).toFixed(1)};z-index:${Math.round(y)}"><div style="--d:${d.toFixed(2)}s"><div class="inFig">${dati.figura ? `<canvas width="300" height="300" data-id="${g.id}"></canvas>` : g.foto ? `<img src="${esc(dati.foto?.(g.foto) ?? '')}" alt="" loading="eager">` : `<span>${esc(cognome(g.nome)[0])}</span>`}</div><span class="inTarghetta ${cognome(g.nome).length > 9 ? 'lungo' : ''}"><i>${g.numero ?? ''}</i><b>${esc(cognome(g.nome))}</b></span></div></div>`;
      });
    });
    const st = dati.squadre[l].stemma;
    return `<div class="inUndici ${l ? 'dx' : 'sx'}" style="--col:${esc(dati.squadre[l].colore ?? (l ? '#ffbe55' : '#b78bff'))};--linee:${Math.max(2, linee.length)}"><div class="inFumo dietro"><i></i></div>${st ? `<img class="inScudo" src="${esc(st)}" alt="" style="--d:.1s">` : ''}<div class="inFumo davanti"><i></i><i></i></div>`
      + `<header><div style="--d:.3s"><b>${esc(dati.squadre[l].nome)}</b><small>Formazione titolare${sq?.modulo ? ` · ${esc(sq.modulo)}` : ''}</small></div></header><div class="inCampo">${CAMPO_INTERO}${html}</div></div>`;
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
    // mancano = secondi al calcio d'inizio. Fuori dai sessanta secondi l'intro non c'e'.
    aggiorna(mancano, pres) {
      if (mancano == null || mancano > DURATA_INTRO || mancano <= 0) { if (!casa.hidden) this.chiudi(); return false; }
      const sc = SCENE.find(([da, a]) => mancano <= da && mancano > a) ?? SCENE[SCENE.length - 1];
      // le formazioni arrivano dal server: finche' non ci sono si resta sulla scena prima
      const nome = sc[2].startsWith('undici') && !pres ? 'classifica' : sc[2];
      if (casa.hidden) { casa.hidden = false; casa.classList.remove('via'); avvisa(true); }
      if (nome !== scena) { scena = nome; monta(nome, nome === sc[2] ? sc[0] - mancano : 0, pres); }
      if (nome === 'via') { const n = Math.max(1, Math.ceil(mancano)); if (n !== ultimoNumero) { ultimoNumero = n; const b = casa.querySelector('#inConto'); if (b) { b.textContent = String(n); b.classList.remove('batte'); void b.offsetWidth; b.classList.add('batte'); } } }
      casa.style.setProperty('--avanti', (1 - mancano / DURATA_INTRO).toFixed(4));
      return true;
    },
    chiudi() { if (casa.hidden) return; avvisa(false); scena = null; ultimoNumero = null; casa.classList.add('via'); setTimeout(() => { casa.hidden = true; casa.classList.remove('via'); casa.querySelectorAll('.inScena').forEach((x) => x.remove()); }, 450); },
  };
}
