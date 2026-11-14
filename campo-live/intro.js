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
// mezzo campo visto dalla meta' campo verso la porta: 68 metri di larghezza, linee regolamentari
const MEZZO_CAMPO = '<svg viewBox="0 0 68 56" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="rgba(255,255,255,.86)" stroke-width=".42">'
  + '<path d="M1 0V55H67V0"/><path d="M0 3.5H68"/><circle cx="34" cy="3.5" r="9.150"/><rect x="13.850" y="38.500" width="40.300" height="16.500"/><rect x="24.850" y="49.500" width="18.300" height="5.500"/>'
  + '<path d="M26.700 38.500A9.150 9.150 0 0 1 41.300 38.500"/><path d="M1 54A1 1 0 0 0 2 55M66 55A1 1 0 0 0 67 54"/></g><circle cx="34" cy="44" r=".5" fill="#fff"/><circle cx="34" cy="3.500" r=".5" fill="#fff"/></svg>';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function creaIntro(radice, dati) {
  const doc = radice.ownerDocument, casa = doc.querySelector('#intro');
  if (!casa) return { aggiorna() {}, chiudi() {} };
  let scena = null, ultimoNumero = null;
  // il filmato dello stadio si comincia a scaricare subito, cosi' quando tocca a lui e' gia' pronto; finche' non lo
  // e' si vede la ripresa aerea ferma, che sta sotto
  let filmato = null;
  if (dati.stadio?.video) { filmato = doc.createElement('video'); Object.assign(filmato, { muted: true, playsInline: true, preload: 'auto', src: dati.stadio.video }); filmato.className = 'inFilm video'; filmato.setAttribute('playsinline', ''); filmato.setAttribute('muted', ''); filmato.dataset.vuoto = '1'; filmato.addEventListener('playing', () => { delete filmato.dataset.vuoto; }); filmato.load?.(); }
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
    // una classifica per squadra: nelle leghe a conference ognuna ha la sua
    const di = (l) => dati.classifiche?.[l] ?? dati.classifica ?? [], C = di(0);
    const finestra = (id, K) => { const i = K.findIndex((r) => r.id === id); if (i < 0) return []; const da = Math.max(0, Math.min(K.length - 5, i - 2)); return K.slice(da, da + 5); };
    const colonna = (l) => `<div class="inScala ${l ? 'dx' : 'sx'}">${finestra(dati.idSquadre[l], di(l)).map((r, k) => `<div class="inPosto ${r.id === dati.idSquadre[l] ? 'io' : ''}" style="--d:${(0.35 + k * 0.12 + l * 0.25).toFixed(2)}s"><i>${r.posizione}</i>${r.stemma ? `<img src="${esc(r.stemma)}" alt="">` : '<span></span>'}<b>${esc(r.sigla ?? r.nome)}</b><u>${r.punti}</u></div>`).join('')}</div>`;
    if (!C.length) return `<div class="inClass"><h2 class="inTitolo piccolo" style="--d:.2s">${esc(dati.titolo ?? '')}</h2></div>`;
    return `<div class="inClass"><h2 class="inTitolo piccolo" style="--d:.15s">La classifica</h2><div class="inScale">${colonna(0)}${colonna(1)}</div><p class="inDove" style="--d:1.6s">punti dopo ${C.find((r) => r.id === dati.idSquadre[0])?.giocate ?? 0} giornate</p></div>`;
  }
  function undici(l, pres) {
    const sq = pres?.squadre?.[l], U = sq?.undici ?? [];
    const righe = { GK: [], DEF: [], MID: [], ATT: [] };
    for (const g of U) (righe[REP[g.slot] ?? 'MID']).push(g);
    let n = 0;
    const riga = (k) => `<div class="inRiga" style="--n:${Math.max(1, righe[k].length)}">${righe[k].map((g) => { const d = 0.9 + n++ * 0.42;
      return `<div class="inGio" style="--d:${d.toFixed(2)}s"><div class="inFig">${dati.figura ? `<canvas width="300" height="300" data-id="${g.id}"></canvas>` : g.foto ? `<img src="${esc(dati.foto?.(g.foto) ?? '')}" alt="" loading="eager">` : `<span>${esc(cognome(g.nome)[0])}</span>`}</div><b>${esc(cognome(g.nome))}</b><small><i>${g.numero ?? ''}</i>${SIGLA[g.slot] ?? g.slot}</small></div>`; }).join('')}</div>`;
    // dall'attacco in alto al portiere in basso, come si guarda un campo; a comparire pero' cominciano da dietro
    const giu = ['GK', 'DEF', 'MID', 'ATT'].map(riga);
    return `<div class="inUndici ${l ? 'dx' : 'sx'}" style="--col:${esc(dati.squadre[l].colore ?? (l ? '#ffbe55' : '#b78bff'))}"><header><span style="--d:.1s">${stemma(l, 'inStemma')}</span><div style="--d:.25s"><b>${esc(dati.squadre[l].nome)}</b><small>Formazione titolare${sq?.modulo ? ` · ${esc(sq.modulo)}` : ''}</small></div></header>`
      + `<div class="inCampo"><div class="inErba">${MEZZO_CAMPO}</div>${giu.reverse().join('')}</div></div>`;
  }

  function monta(nome, salto, pres) {
    const html = nome === 'locandina' ? locandina() : nome === 'stadio' ? stadio() : nome === 'classifica' ? classifica() : nome === 'undici0' ? undici(0, pres) : nome === 'undici1' ? undici(1, pres) : '<div class="inVia"><b id="inConto"></b><span>Calcio d’inizio</span></div>';
    const s = doc.createElement('section'); s.className = `inScena in-${nome.replace(/\d/, '')}`; s.style.setProperty('--salto', `${salto.toFixed(2)}s`); s.innerHTML = html;
    casa.querySelector('.inScena.esce')?.remove();
    const vecchia = casa.querySelector('.inScena'); if (vecchia) { vecchia.classList.add('esce'); setTimeout(() => vecchia.remove(), 520); }
    casa.append(s);
    if (dati.figura && nome.startsWith('undici')) { const l = Number(nome.slice(-1)); for (const t of s.querySelectorAll('canvas')) { const g = pres?.squadre?.[l]?.undici.find((x) => String(x.id) === t.dataset.id); if (g) dati.figura(t, g, l); } }
    if (filmato && nome === 'stadio') { s.querySelector('.inStadio')?.prepend(filmato); s.querySelector('.inFilm.fermo')?.after(filmato); try { filmato.currentTime = Math.min(4.8, Math.max(0, salto)); } catch { /* non ancora pronto */ } filmato.play?.().catch(() => {}); }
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
