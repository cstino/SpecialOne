// ============================================================
//  CAMPO 2D — LA DIRETTA (pagina di prova)
//
//  Tiene insieme motore, registro, regia e disegno, e muove il tabellone, la
//  cronaca breve e i numeri. In questa prova ogni tempo viene giocato dal
//  motore tutto in una volta e poi mostrato in due minuti e mezzo.
// ============================================================

import { creaPartita, ordina, unaAzione } from '../motore-live/motore.js';
import { ovrNelPosto } from '../motore-live/base.js';
import { creaRegistro, registraAzione } from './registro.js';
import { creaRegia, tempoMotore, segmentoA, prossimaAzione, velocita, REGIA, SEC_VAR } from './regia.js';
import { scenaA } from './scena.js';
import { creaCampo, cognome } from './campo2d.js';
import { scegliDivise, coloriPedine, distanza, mescola, luminosita } from './divise.js';
import { mappe, votoLive, GRIGLIA } from './analisi.js';
import { avanza as avanzaArbitro } from './arbitro.js';
import { creaIntro, lineeDi, DURATA_INTRO } from './intro.js';
import { creaTelecronaca } from './telecronaca.js';

const SEC_INTERVALLO = 8;   // il tempo di leggere marcatori e numeri
const NUMERI = [['tiri', 'Tiri'], ['porta', 'In porta'], ['angoli', 'Angoli'], ['falli', 'Falli'], ['fuorigioco', 'Fuorigioco'], ['pass', 'Passaggi']];

// opzioni.ricevitore: la diretta vera. Niente motore nel telefono: la partita arriva dal server a pezzi
// (ricevitore.js) e l'orologio e' quello del server, uguale per tutti. Senza, e' la pagina di prova di sempre.
// le sigle dei ruoli come nel resto dell'app (src/lib/ruoli.ts) e il reparto, che da' il colore all'etichetta
const SIGLA = { GK: 'POR', CB: 'DC', RB: 'TD', LB: 'TS', CDM: 'CDC', CM: 'CC', RM: 'ED', LM: 'ES', CAM: 'COC', RW: 'AD', LW: 'AS', ST: 'ATT' };
const REPARTO = { GK: 'GK', CB: 'DEF', RB: 'DEF', LB: 'DEF', LWB: 'DEF', RWB: 'DEF', CDM: 'MID', CM: 'MID', RM: 'MID', LM: 'MID', CAM: 'MID', RW: 'ATT', LW: 'ATT', ST: 'ATT', CF: 'ATT' };

export function avviaDiretta(radice, squadre, stemmi = [], foto = {}, sfondi = [], suoni = {}, loghi = [], casiDivise = [], frasi = [], opzioni = {}) {
  const ric = opzioni.ricevitore ?? null;
  // opzioni.comandi (solo nella diretta vera): { lato, stato(): Promise<fotografia>, ordina(ordine): Promise<{ ok, errore }> }.
  // lato = da che parte sta chi guarda (0 casa, 1 ospite, null se la partita non e' sua: allora solo l'analisi).
  const com = opzioni.comandi ?? null, IO = com?.lato ?? 0;
  const coloriSquadre = ['#b78bff', '#ffbe55'];   // casa e ospite: li cambia usaDivise con i colori delle maglie
  let fotoServer = null;
  const el = (sel) => radice.querySelector(sel);
  // l'esultanza della squadra di casa: lo spezzone di canzone col boato sotto (suoni.golCasa). Parte solo dopo che
  // l'audio e' stato acceso con un tocco: il browser non lascia suonare niente prima di un gesto
  // I lettori. Sul telefono un suono parte da solo soltanto se il suo lettore e' stato avviato almeno una volta dentro
  // un tocco. Il tocco che apre la partita avviene nell'app, non in questa pagina: per questo l'app prepara li' i
  // lettori (window.__s1Suoni, vedi PartitaLive.tsx) e qui si riusano. Senza l'app (pagina aperta da sola) si creano
  // nuovi e si sbloccano al primo tocco, come prima.
  let dallApp = false;
  // Il volume di un lettore: dal mixer dell'app se c'e' (__s1Gain, vedi PartitaLive.tsx: sull'iPhone e' l'unico modo),
  // altrimenti dal lettore. vol(a) lo legge, vol(a, v) lo cambia; sveglia(a) riprende il mixer se il telefono l'ha sospeso.
  const vol = (a, v) => { if (!a) return 1; const g = a.__s1Gain;
    if (v === undefined) return g ? g.gain.value : a.volume;
    try { if (g) { g.gain.value = v; a.volume = 1; } else a.volume = v; } catch { /* niente */ } return v; };
  const sveglia = (a) => { const c = a?.__s1Gain?.context; if (c && c.state !== 'running') c.resume().catch(() => {}); };
  const lettore = (chiave, src) => { if (!src || typeof Audio !== 'function') return null;
    try { const a = window.parent !== window ? window.parent.__s1Suoni?.[chiave] : null; if (a && String(a.src).endsWith(src.split('/').pop())) { dallApp = true; a.pause(); a.currentTime = 0; a.muted = false; return a; } } catch { /* altra origine */ }
    return new Audio(src); };
  // L'inno di casa: il file cambia da squadra a squadra, quindi l'app non puo' prepararlo col suo nome. Prepara un
  // lettore «inno» gia' avviato nel tocco, e qui gli si da' il file giusto: sul telefono resta sbloccato.
  // Dal 18/12/2026 ogni squadra ha la sua canzone anche in trasferta (suoni.golOspite): e' sempre lo stesso lettore,
  // a cui si cambia il file al gol (sul telefono un lettore nuovo non suonerebbe).
  const innoDi = [suoni.golCasa ?? null, suoni.golOspite ?? null];
  const esultanza = (() => { const primo = innoDi[0] ?? innoDi[1]; if (!primo || typeof Audio !== 'function') return null;
    try { const a = window.parent !== window ? window.parent.__s1Suoni?.inno : null; if (a) { dallApp = true; a.pause(); a.muted = false; a.src = primo; a.load?.(); return a; } } catch { /* altra origine */ }
    return new Audio(primo); })();
  // per non aspettare la rete al gol: i due file si scaricano subito (poi il lettore li trova gia' pronti)
  for (const u of innoDi) if (u && typeof fetch === 'function') fetch(u).catch(() => {});
  // La sigla della competizione (suoni.sigla: Regular Season, Title Playoff o Draft Playoff) accompagna l'intro, in
  // giro continuo come nella vecchia intro dell'app (MatchIntro.tsx), e si spegne al calcio d'inizio. Chi entra a
  // intro gia' cominciata la sente dal punto giusto. Il lettore lo prepara l'app nel tocco che apre la partita
  // (chiave «sigla», come l'inno): qui gli si da' il file della fase.
  const sigla = (() => { if (!suoni.sigla || typeof Audio !== 'function') return null;
    try { const a = window.parent !== window ? window.parent.__s1Suoni?.sigla : null; if (a) { dallApp = true; a.pause(); a.muted = false; vol(a, 1); a.loop = true; a.src = suoni.sigla; a.load?.(); return a; } } catch { /* altra origine */ }
    return Object.assign(new Audio(suoni.sigla), { loop: true, preload: 'auto' }); })();
  let siglaSfuma = null;
  const SIGLA_SOTTO_VOCI = 0.3;
  function fermaSigla(piano) {
    if (!sigla || sigla.paused || siglaSfuma) return;
    if (!piano) { sigla.pause(); return; }
    // al via si abbassa in un secondo (sull'iPhone dal mixer dell'app: senza, li' si ferma dopo quel secondo)
    const v0 = vol(sigla); let passo = 0;
    siglaSfuma = setInterval(() => { passo++; vol(sigla, Math.max(0, v0 * (1 - passo / 10)));
      if (passo >= 10) { clearInterval(siglaSfuma); siglaSfuma = null; sigla.pause(); vol(sigla, 1); } }, 100);
  }
  function suonaSigla(mancano) {
    if (!sigla) return;
    const dentro = mancano != null && mancano > 0 && mancano <= DURATA_INTRO;
    if (!dentro || !audio) { fermaSigla(dentro ? false : true); return; }
    // con la telecronaca la sigla resta bassa e costante per tutta l'intro, sotto le voci (committente, 18/12/2026):
    // abbassarla solo mentre parlano la faceva salire e scendere a ogni pausa
    const livello = tc?.pronta() ? SIGLA_SOTTO_VOCI : 1;
    if (!sigla.paused && !siglaSfuma && Math.abs(vol(sigla) - livello) > 0.01) vol(sigla, livello);
    if (!sigla.paused || siglaSfuma) return;
    vol(sigla, livello);
    const d = sigla.duration, pos = DURATA_INTRO - mancano;
    try { sigla.currentTime = Number.isFinite(d) && d > 0 ? pos % d : pos; } catch { /* non ancora caricato: parte dall'inizio */ }
    sigla.__sblocco = false; sigla.muted = false; sveglia(sigla); sigla.play().catch(() => {});
  }
  // il boato del pubblico a ogni gol (suoni.boato): pieno per la squadra di casa, piu' lontano per gli ospiti
  const boato = lettore('boato', suoni.boato);
  // opzioni.audioAcceso: l'audio parte da solo. Se il telefono non lo lascia suonare prima di un tocco, parte al
  // primo tocco sullo schermo, qualunque sia.
  let audio = !!opzioni.audioAcceso, sbloccato = false;
  // il tifo in sottofondo: due lettori dello stesso suono sfasati di due secondi, come nella cronaca di oggi
  // (src/lib/sottofondoStadio.ts): il file entra ed esce in dissolvenza, quindi il giro non ha stacchi
  const tifo = suoni.tifo && typeof Audio === 'function' ? [lettore('tifo0', suoni.tifo), lettore('tifo1', suoni.tifo)] : null;
  let tifoAttivo = 0;
  if (tifo) for (const [i, l] of tifo.entries()) {
    l.preload = 'auto';
    const avanza = (e) => { if (!audio || !tifoPermesso || i !== tifoAttivo) return; if (e.type === 'ended' || (Number.isFinite(l.duration) && l.duration - l.currentTime <= 2)) { tifoAttivo = 1 - i; tifo[tifoAttivo].__sblocco = false; tifo[tifoAttivo].muted = false; tifo[tifoAttivo].currentTime = 0;
      // se l'altro lettore non puo' partire (il telefono non l'ha ancora sbloccato) si resta su questo e lo si fa ripartire: il giro non si ferma mai
      tifo[tifoAttivo].play().catch(() => { tifoAttivo = i; if (l.ended || l.paused) { l.currentTime = 0; l.play().catch(() => {}); } }); } };
    // I lettori preparati dall'app restano gli stessi fra una partita e l'altra: gli ascoltatori della volta prima
    // (di una pagina che non c'e' piu') vanno tolti, altrimenti lavorano ancora, con lo stato vecchio, sullo stesso lettore.
    if (l.__s1avanza) { l.removeEventListener('timeupdate', l.__s1avanza); l.removeEventListener('ended', l.__s1avanza); }
    l.__s1avanza = avanza; l.__sblocco = false;
    l.addEventListener('timeupdate', avanza); l.addEventListener('ended', avanza);
  }
  // Il tifo comincia col calcio d'inizio, da solo (o subito, per chi entra a partita in corso): prima, durante il
  // conto alla rovescia e l'intro, il tasto dell'audio non lo fa partire.
  let tifoPermesso = false;
  const accendiTifo = (si) => { if (!tifo) return; if (si) { if (tifoPermesso) { const l = tifo[tifoAttivo]; l.__sblocco = false; l.muted = false; l.play().catch(() => {}); } } else for (const l of tifo) l.pause(); };
  // Il guardiano del tifo (16/11: in una partita vera il pubblico a un certo punto si era zittito e non era piu'
  // ripartito). Il giro si regge sugli avvisi del lettore attivo: se il telefono lo mette in pausa per conto suo
  // (un altro suono, una notifica, l'app in secondo piano, lo schermo spento) o il lettore si incanta, nessuno lo
  // faceva ripartire. Ora ogni secondo si controlla che il lettore attivo stia davvero suonando e avanzando; se no
  // lo si fa ripartire, e se non ci riesce si passa all'altro. Lo stesso al ritorno in primo piano.
  let tifoVisto = -1, tifoFermoDa = 0;
  function sorvegliaTifo() {
    if (!tifo || !audio || !tifoPermesso) { tifoVisto = -1; tifoFermoDa = 0; return; }
    const a = tifo[tifoAttivo], b = tifo[1 - tifoAttivo];
    const riparti = (l, altro) => { if (l.ended || !(Number.isFinite(l.duration) && l.duration - l.currentTime > 2.5)) { try { l.currentTime = 0; } catch { /* non ancora caricato */ } }
      l.muted = false; return l.play().catch(() => { if (altro) { tifoAttivo = tifo.indexOf(altro); riparti(altro, null); } }); };
    if (a.paused || a.ended) { tifoFermoDa = 0; tifoVisto = -1; riparti(a, b.paused || b.ended ? b : null); return; }   // se l'altro sta ancora suonando la sua coda lo si lascia finire
    // suona ma non avanza (lettore incantato): dopo tre secondi lo si ricarica e si passa all'altro
    if (a.currentTime === tifoVisto) { if (++tifoFermoDa >= 3) { tifoFermoDa = 0; tifoVisto = -1; a.pause(); try { a.load?.(); } catch { /* niente */ } tifoAttivo = 1 - tifoAttivo; riparti(b, a); } } else { tifoFermoDa = 0; tifoVisto = a.currentTime; }
    if (a.muted) a.muted = false;
  }
  if (tifo && typeof setInterval === 'function') setInterval(sorvegliaTifo, 1000);
  if (tifo && typeof document !== 'undefined') for (const quale of ['visibilitychange', 'pageshow']) (quale === 'pageshow' ? window : document).addEventListener(quale, () => { if (!document.hidden) sorvegliaTifo(); });
  const viaAlTifo = () => { if (tifoPermesso) return; tifoPermesso = true; tifoChiuso = false; if (audio) accendiTifo(true); };
  // A partita finita il tifo si spegne piano (richiesta del committente, 16/11). Il volume dei lettori sull'iPhone non
  // si puo' cambiare, quindi si usa la dissolvenza che il file ha gia' in coda: il lettore attivo salta ai suoi ultimi
  // due secondi e li suona fino in fondo, senza piu' passare la mano all'altro.
  let tifoChiuso = false;
  function chiudiTifo() {
    if (tifoChiuso || !tifo) return; tifoChiuso = true;
    const eraAcceso = tifoPermesso; tifoPermesso = false;
    const a = tifo[tifoAttivo], b = tifo[1 - tifoAttivo];
    b.pause();
    if (!eraAcceso || !audio || a.paused) { a.pause(); return; }
    if (Number.isFinite(a.duration) && a.duration - a.currentTime > 2.15) { try { a.currentTime = a.duration - 2.1; } catch { a.pause(); } }
  }
  // Dentro un tocco: i lettori che partiranno da soli piu' tardi (il secondo del tifo, il boato, la canzone) vanno
  // fatti partire muti adesso, altrimenti il telefono li rifiuta quando servono. Era per questo che il tifo suonava
  // una volta sola e poi taceva.
  function sblocca() {
    tc?.sblocca();
    if (sbloccato) return; sbloccato = true;
    // I lettori preparati dall'app sono gia' sbloccati (PartitaLive.tsx): non si toccano. Per gli altri: se nel
    // frattempo il lettore e' stato fatto partire davvero (vero = true) lo sblocco non lo ferma: prima poteva
    // zittire il tifo o un boato partiti nello stesso istante.
    if (dallApp) return;
    for (const a of [tifo?.[0], tifo?.[1], esultanza, boato, sigla, fischi.corto, fischi.lungo]) { if (!a || !a.paused) continue; a.muted = true; a.__sblocco = true;
      a.play().then(() => { if (a.__sblocco) { a.pause(); a.currentTime = 0; } a.__sblocco = false; a.muted = false; }).catch(() => { a.__sblocco = false; a.muted = false; }); }
  }
  // La telecronaca a due voci (telecronaca.js, 18/12/2026): opzioni.telecronaca = { base } (la cartella dei file).
  // Parla solo con l'audio acceso. Mentre parlano, tifo, sigla, boato e canzone si abbassano e poi tornano dov'erano.
  const sotto = new Map();
  const tc = opzioni.telecronaca?.base ? creaTelecronaca({
    base: opzioni.telecronaca.base,
    squadre: opzioni.intro?.idSquadre ?? [null, null],
    giocatore: (id) => reg?.giocatori?.get(id)?.pid ?? null,
    contesto: () => { try { return window.parent !== window ? window.parent.__s1Audio ?? null : window.__s1Audio ?? null; } catch { return null; } },
    abbassa: (si) => {
      for (const a of [tifo?.[0], tifo?.[1], boato, esultanza]) {   // la sigla no: con la telecronaca e' gia' bassa
        if (!a) continue;
        if (si) { if (!sotto.has(a)) { const v = vol(a); sotto.set(a, v); vol(a, v * (a === esultanza ? 0.45 : a === sigla ? 0.3 : 0.4)); } }
        else if (sotto.has(a)) { vol(a, sotto.get(a)); sotto.delete(a); }
      }
    },
  }) : null;
  if (tc && !opzioni.audioAcceso) tc.acceso(false);
  const fuSotto = [false, false];   // chi e' stato sotto nel punteggio in questa partita (per il gol della rimonta)
  const segnaAudio = () => { for (const c of radice.querySelectorAll('[data-audio]')) { c.setAttribute('aria-pressed', String(audio)); if (c.dataset.icona) c.setAttribute('aria-label', audio ? 'Spegni l\u2019audio' : 'Accendi l\u2019audio'); else c.textContent = audio ? 'Audio acceso' : 'Accendi l\u2019audio'; } };
  // al gol: il boato per tutti (piu' basso se segnano gli ospiti) e la canzone di chi ha segnato, anche in trasferta
  // (committente, 18/12/2026). Torna quanti secondi dura la canzone: la telecronaca parla dopo, a canzone finita.
  const DURATA_CANZONE = 4.85;
  const suonaEsultanza = (lato = 0) => {
    if (!audio) return 0;
    if (boato) { boato.__sblocco = false; boato.muted = false; vol(boato, lato === 0 ? 1 : 0.4); boato.currentTime = 0; sveglia(boato); boato.play().catch(() => {}); }
    const file = innoDi[lato];
    if (!esultanza || !file) return 0;
    if (!String(esultanza.src).endsWith(file.split('/').pop())) { esultanza.src = file; esultanza.load?.(); }
    esultanza.__sblocco = false; esultanza.muted = false; vol(esultanza, lato === 0 ? 1 : 0.8); esultanza.currentTime = 0; sveglia(esultanza); esultanza.play().catch(() => {});
    return DURATA_CANZONE;
  };
  // Il fischietto dell'arbitro (suoni.fischio corto, suoni.fischioLungo): un colpo sul fallo, sul fuorigioco e al via,
  // uno lungo quando si va al VAR, due a fine primo tempo, tre al fischio finale. Sui calci d'angolo non fischia.
  const fischi = { corto: lettore('fischio', suoni.fischio), lungo: lettore('fischioLungo', suoni.fischioLungo) };
  for (const a of Object.values(fischi)) if (a) a.preload = 'auto';
  const SERIE_FISCHI = { corto: [['corto', 0]], lungo: [['lungo', 0]], intervallo: [['corto', 0], ['lungo', 460]], finale: [['corto', 0], ['corto', 460], ['lungo', 920]] };
  function fischia(come = 'corto') {
    if (!audio) return;
    for (const [quale, dopo] of SERIE_FISCHI[come] ?? SERIE_FISCHI.corto) { const base = fischi[quale] ?? fischi.corto; if (!base) continue;
      setTimeout(() => { if (!audio) return; const a = base; a.__sblocco = false; a.muted = false; vol(a, 0.75); sveglia(a);   // sempre lo stesso lettore: una copia nuova sul telefono non suonerebbe
        a.currentTime = 0; a.play().catch(() => {}); }, dopo); }
  }
  for (const b of radice.querySelectorAll('[data-audio]')) b.addEventListener('click', () => {
    audio = !audio; segnaAudio(); sblocca(); accendiTifo(audio); sveglia(boato); tc?.acceso(audio);
    if (!audio) { esultanza?.pause(); boato?.pause(); fermaSigla(false); }
  });
  segnaAudio();
  if (typeof document !== 'undefined') {
    // l'audio acceso in partenza: si prova subito, e in ogni caso al primo tocco si sbloccano i lettori e, se il
    // tifo non era riuscito a partire, lo si fa partire
    if (audio) accendiTifo(true);
    const primoTocco = (e) => { if (e.target?.closest?.('[data-audio]')) return; sblocca(); if (audio && tifo && tifo[0].paused && tifo[1].paused) accendiTifo(true); document.removeEventListener('pointerdown', primoTocco, true); };
    document.addEventListener('pointerdown', primoTocco, true);
  }
  for (const b of radice.querySelectorAll('[data-senti]')) b.addEventListener('click', () => { audio = true; segnaAudio(); sblocca(); accendiTifo(true); suonaEsultanza(0); });
  const campo = creaCampo(el('#campo'));
  let p, reg, regia, seme = 0, iTempo = 0, r = 0, iF = 0, iE = 0;
  // secondo tempo e secondo supplementare: le squadre hanno cambiato campo (14/12/2026). Lo legge il disegno a ogni
  // punto, anche per gli effetti (gol, parate) che scattano prima del fotogramma. I rigori si tirano dove capita.
  campo.gira(() => iTempo === 1 || iTempo === 3);
  let fase = 'gioco', pausa = false, vel = 1, attesa = 0, salto = true, ultimo = 0;
  let gol = [0, 0], num = null, righe = [], marcatori = [[], []];
  const scritto = new Map();

  // scrive nel tabellone solo quando il testo cambia davvero
  const scrivi = (sel, testo) => { if (scritto.get(sel) !== testo) { scritto.set(sel, testo); const n = el(sel); if (n) n.textContent = testo; } };
  const nome = (id) => cognome(reg.giocatori.get(id)?.nome ?? '');
  // i tempi: due regolamentari da 45', due supplementari da 15' (91'-105', 106'-120') e la serie dei rigori
  const INIZIO_TEMPO = [0, 45, 90, 105], LUNGO_TEMPO = [45, 45, 15, 15];
  const NOME_TEMPO = ['1º tempo', '2º tempo', '1º supplementare', '2º supplementare', 'Calci di rigore'];
  const minutoDi = (tm, s) => { if (tm >= 5) return 'Rigori'; const m = Math.floor(s / 60) + 1, da = INIZIO_TEMPO[tm - 1], lungo = LUNGO_TEMPO[tm - 1]; return m > lungo ? `${da + lungo}+${m - lungo}'` : `${da + m}'`; };
  const vuoti = () => Object.fromEntries(NUMERI.map(([k]) => [k, [0, 0]]));

  squadre.forEach((s, i) => {
    el(`#sigla${i}`).textContent = s.sigla; el(`#nome${i}`).textContent = s.nome;
    if (stemmi[i]) el(`#stemma${i}`).src = stemmi[i];
    // lo stemma anche nel tassello della barra, accanto alla sigla
    if (stemmi[i]) { const t = radice.querySelector?.(`.tabBarra .tassello.${i === 0 ? 'casa' : 'ospite'} .tbStemma`); if (t) t.src = stemmi[i]; }
    // il marchio di SpecialOne fra i due numeri della barra, come il leone della Premier League
    if (i === 0 && opzioni.marchio) { const t = radice.querySelector?.('.tabBarra'); if (t) { t.style.setProperty('--marchio', `url("${opzioni.marchio}")`); t.classList.add('conMarchio'); } }
  });

  function nuova(nuovoSeme) {
    seme = nuovoSeme; ordini = []; ultimaTattica = -1e9; azzeraArbitro();
    rigiocaFino(0); scriviGuida();
    campo.azzera();
    iTempo = 0; gol = [0, 0]; num = vuoti(); righe = []; marcatori = [[], []]; storia.length = 0; iF = 0; iE = 0;
    iniziaTempo();
    el('#sipario').hidden = true; el('#gol').classList.remove('su'); nelDoc('#festa')?.classList.remove('su'); nelDoc('#cacciato')?.classList.remove('su'); nelDoc('#infortunio')?.classList.remove('su'); nelDoc('#richiamo')?.classList.remove('su'); el('#avviso').classList.remove('su');
    scrivi('#seme', `partita n. ${seme}`);
    cronaca("Calcio d'inizio", "1'", 'forte', 'fischio'); viaAlTifo(); fischia(); provaVarPartita();
  }

  // ---- gli ordini dell'allenatore (sostituzioni e tattica) ----
  // Ogni ordine si ricorda col secondo di partita in cui e' stato dato. A ogni ordine la partita si rigioca da capo
  // con lo stesso seme e tutti gli ordini dati finora: quello che si e' gia' visto resta identico (verificato su 40
  // partite), cambia solo il seguito. Rigiocare una partita intera costa qualche decina di millisecondi.
  // Chi guarda ha la squadra di casa. Finche' non da' ordini la guida il secondo (il pilota automatico), come per chi
  // non e' collegato; al primo ordine passa a guidare lui, e puo' ridare la squadra al secondo quando vuole. Il
  // passaggio e' un ordine come gli altri ({ tipo: 'pilota', attivo }), cosi' rigiocando la partita torna tutto uguale.
  let ordini = [], ultimaTattica = -1e9;
  const SEC_FRA_TATTICHE = 15;   // secondi veri fra un ordine tattico e il successivo
  // ---- le frasi veloci e la pazienza dell'arbitro (diario Season 4, §5) ----
  // Ogni frase muove la barra della pazienza: sale subito, scende piano da sola. Sopra la prima soglia l'arbitro
  // ammonisce l'allenatore; se la barra resta nella zona rossa per qualche secondo lo espelle: fuori dalla live, e la
  // squadra torna al secondo. Le frasi non toccano mai la partita. In questa prova la barra la tiene la pagina; nel
  // gioco vero la terra' il server. I numeri sono una prima taratura.
  const ARBITRO = { attesa: 5, giallo: 60, rosso: 80, secRosso: 10, calo: 0.5, calma: 0.5 };
  const arb = { paz: 0, ammonito: false, inRosso: 0, espulso: false, ultima: -1e9, carattere: 1 };
  const umoreArbitro = () => (arb.espulso ? 'Ti ha espulso' : arb.paz >= ARBITRO.rosso ? 'Sta per cacciarti' : arb.ammonito ? 'Ti ha ammonito: ti tiene d\u2019occhio' : arb.paz >= 30 ? 'Infastidito' : 'Tranquillo');
  const tipoArbitro = () => (arb.carattere <= 0.9 ? 'permissivo' : arb.carattere >= 1.2 ? 'permaloso' : 'nella norma');
  function scriviArbitro() {
    for (const x of radice.ownerDocument?.querySelectorAll?.('[data-paz]') ?? []) { x.style.width = `${arb.paz.toFixed(0)}%`; x.dataset.zona = arb.paz >= ARBITRO.rosso ? 'rossa' : arb.paz >= ARBITRO.giallo ? 'gialla' : 'verde'; }
    for (const x of radice.ownerDocument?.querySelectorAll?.('[data-umore]') ?? []) x.textContent = umoreArbitro();
  }
  function azzeraArbitro() {
    Object.assign(arb, { paz: 0, ammonito: false, inRosso: 0, espulso: false, ultima: -1e9, carattere: 0.8 + (Math.abs(seme) % 6) / 10 });
    const e = radice.querySelector('#espulso'); if (e) e.hidden = true;
    for (const b of radice.querySelectorAll('[data-ordini]')) b.disabled = false;
    radice.querySelector('#fumetti')?.replaceChildren();
    scriviArbitro();
  }
  const inGara = () => squadre;
  const inCoda = (q) => { const coda = [...ordini].sort((a, b) => a.t - b.t); let k = 0; return () => { while (k < coda.length && coda[k].t <= q.t) { const o = coda[k++]; if (o.ordine.tipo === 'pilota') q.sq[o.lato].pilota = o.ordine.attivo; else ordina(q, o.lato, o.ordine); } }; };
  const guidoIo = () => { if (ric) return fotoServer && com?.lato != null ? !fotoServer.sq[IO].pilota : false; const u = [...ordini].filter((o) => o.ordine.tipo === 'pilota').pop(); return u ? !u.ordine.attivo : false; };
  function rigiocaFino(finoTempo) {
    const due = inGara();
    p = creaPartita(due[0], due[1], { seme }); reg = creaRegistro(p);
    const applica = inCoda(p);
    for (let tm = 0; tm <= finoTempo; tm++) { const n = reg.tempi.length; let va = true; while (va && reg.tempi.length === n) { applica(); va = registraAzione(reg); } }
    reg.effetti.sort((a, b) => a.t0 - b.t0);
    campo.usaGiocatori(reg.giocatori);
  }
  // la partita com'e' in questo momento (chi e' in campo, stanchezza, cambi fatti): serve al pannello degli ordini
  function statoOra() {
    if (ric) return fotoServer;
    const due = inGara(), q = creaPartita(due[0], due[1], { seme }), applica = inCoda(q), t = oraDiGioco();
    while (!q.finita && q.t < t) { applica(); unaAzione(q); }
    applica();   // anche gli ordini dati proprio adesso (o all'intervallo), che aspettano la prossima azione
    return q;
  }
  const oraDiGioco = () => (fase === 'gioco' ? tempoMotore(regia, r) : fase === 'intervallo' ? reg.tempi[0].a - 0.001 : regia.a);
  // nella diretta vera la partita com'e' adesso la dice il server; la si richiede quando serve
  let fotoInVolo = false;
  function aggiornaFoto() {
    if (!com || fotoInVolo) return;
    fotoInVolo = true;
    com.stato().then((f) => { if (f && f.sq) { fotoServer = f; scriviGuida(); const fg = nelDoc('#foglio'); if (fg && !fg.hidden) ridisegna?.(); } }).catch(() => {}).finally(() => { fotoInVolo = false; });
  }
  let ridisegna = null, inviati = [];   // inviati: i cambi appena mandati al server (vedi inAttesa nel pannello)
  function ordina0(o) {
    if (fase === 'fine') return false;
    if (ric) {
      if (!com || com.lato == null || fase === 'attesa') return false;
      const cambi = o.tipo === 'cambi' ? o.lista : o.tipo === 'cambio' ? [o] : [];
      const miei = cambi.map((c) => ({ esce: c.esce, entra: c.entra, fino: performance.now() + 25000 }));
      inviati.push(...miei);
      com.ordina(o).then((x) => {
        if (x?.ok) { aggiornaFoto(); setTimeout(aggiornaFoto, ((x.fra_secondi ?? 4) + 1.5) * 1000); }
        else {
          inviati = inviati.filter((y) => !miei.includes(y)); avviso('ORDINE RIFIUTATO', 'rosso'); cronaca(x?.errore ?? 'Ordine non arrivato: riprova', '', 'rosso'); aggiornaFoto(); }
      }).catch(() => { inviati = inviati.filter((y) => !miei.includes(y)); avviso('ORDINE NON ARRIVATO', 'rosso'); });
      return true;
    }
    const t = oraDiGioco();
    if (o.tipo !== 'pilota' && !guidoIo()) ordini.push({ t, lato: 0, ordine: { tipo: 'pilota', attivo: false } });   // al primo ordine si prende la squadra
    ordini.push({ t, lato: 0, ordine: o });
    scriviGuida();
    if (fase === 'gioco') {
      rigiocaFino(iTempo); regia = creaRegia(reg, iTempo);
      // si riprende dallo stesso istante di partita: nella regia nuova puo' cadere in un altro punto del tempo vero
      const s = regia.segmenti.find((x) => x.t0 <= t && t < x.t1) ?? regia.segmenti[regia.segmenti.length - 1];
      r = s.r0 + (s.r1 - s.r0) * Math.min(1, Math.max(0, (t - s.t0) / Math.max(1e-9, s.t1 - s.t0)));
    }
    return true;
  }

  function scriviGuida() {
    const s = radice.querySelector('#guida'); if (!s) return;
    if (arb.espulso) { s.dataset.chi = 'fuori'; s.querySelector('span').textContent = 'Sei stato espulso: guida il secondo fino alla fine.'; s.querySelector('button').hidden = true; return; }
    const io = guidoIo();
    s.dataset.chi = io ? 'io' : 'secondo';
    s.querySelector('span').textContent = io ? 'Guidi tu: cambi e tattica li decidi tu.' : 'Guida il secondo: cambi e tattica li fa lui.';
    const b = s.querySelector('button'); b.hidden = !com && !io; b.textContent = io ? 'Lascia al secondo' : 'Riprendi la guida';
  }
  // l'interruttore: l'allenatore lascia la squadra al secondo o se la riprende (scelta sua: resta anche se esce e rientra)
  radice.querySelector('#guida button')?.addEventListener('click', () => {
    if (arb.espulso) return;
    if (guidoIo()) { if (ordina0({ tipo: 'pilota', attivo: true })) avviso('GUIDA IL SECONDO', 'chiaro'); }
    else if (ordina0({ tipo: 'pilota', attivo: false })) avviso('GUIDI TU', 'chiaro');
  });
  // Chi entra nella live della propria partita guida lui (richiesta del committente, 16/11): appena si gioca la
  // pagina prende la guida da sola, a meno che l'allenatore abbia scelto di lasciarla al secondo. Uscendo dalla
  // pagina la squadra torna al secondo (vedi avvio.js), cosi' non resta senza nessuno che faccia i cambi.
  const presa = { fatta: false, ultimo: 0, tentativi: 0 };
  function prendiLaGuida() {
    if (presa.fatta || !ric || !com?.frase || com.lato == null || arb.espulso || presa.tentativi >= 4 || performance.now() - presa.ultimo < 6000) return;
    presa.ultimo = performance.now(); presa.tentativi++;
    com.stato().then((f) => {
      if (!f?.sq) return;
      fotoServer = f; scriviGuida();
      if (!f.sq[IO].pilota || f.sq[IO].pilotaScelto) { presa.fatta = true; return; }
      return com.ordina({ tipo: 'pilota', attivo: false, auto: true }).then((x) => { if (x?.ok) { presa.fatta = true; aggiornaFoto(); } });
    }).catch(() => {});
  }

  function iniziaTempo() {
    rigiocaFino(iTempo);
    regia = creaRegia(reg, iTempo);
    r = 0; fase = 'gioco'; salto = true;
  }

  // storia = tutta la cronaca della partita, dalla piu' recente: la si apre toccando le due righe sotto il campo.
  // segno = che icona prende la riga nella cronaca completa (gol, parata, palo, rigore, giallo, rosso, cambio...)
  const storia = [];
  // Le icone degli eventi: nella riga sotto il campo, nella cronaca completa e accanto ai nomi nella formazione
  // (ognuna col suo nome per chi usa il lettore di schermo)
  const ICONA = {
    giallo: '<span class="ic gia" role="img" aria-label="Ammonito"></span>',
    rosso: '<span class="ic ros" role="img" aria-label="Espulso"></span>',
    infortunio: '<span class="ic inf" role="img" aria-label="Infortunato"></span>',
    attesa: '<svg class="ic att" viewBox="0 0 16 16" role="img" aria-label="Cambio in attesa"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.6V8l2.3 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    gol: '<svg class="ic gol1" viewBox="0 0 16 16" role="img" aria-label="Gol"><circle cx="8" cy="8" r="7" fill="#fff"/><path d="M8 4.7l3 2.2-1.150 3.500h-3.700L5 6.900z" fill="#16102a"/><path d="M8 1v3.700M14.600 6l-3.600 .900M12 13.700l-2.150-3.300M4 13.700l2.150-3.300M1.400 6l3.600 .900" stroke="#16102a" stroke-width="1" fill="none"/></svg>',
  };
  Object.assign(ICONA, {
    cambio: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Cambio"><path d="M5 13V3.500M5 3.500 2.300 6.200M5 3.500l2.700 2.700" fill="none" stroke="#5df5bb" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 3v9.500M11 12.500l-2.700-2.700M11 12.500l2.700-2.700" fill="none" stroke="#ff5a6c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    parata: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Parata"><path d="M4.500 9V4.200a1 1 0 0 1 2 0V3.200a1 1 0 0 1 2 0v1a1 1 0 0 1 2 0v1.300a1 1 0 0 1 2 0V10c0 2.500-1.800 4.500-4.300 4.500-1.900 0-3-.9-4-2.600L2.300 9.200a1 1 0 0 1 1.700-1z" fill="#ffc24a" stroke="#16102a" stroke-width=".7" stroke-linejoin="round"/></svg>',
    palo: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Palo"><path d="M2.500 14V3h11v11" fill="none" stroke="#fff" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12.200" cy="6" r="2" fill="#ffc24a"/></svg>',
    rigore: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Rigore"><path d="M1.500 12V2.500h13V12" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="12.300" r="2.200" fill="#fff"/></svg>',
    tattica: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Tattica"><rect x="2" y="2.500" width="12" height="11" rx="1.500" fill="none" stroke="#6cc2ff" stroke-width="1.500"/><path d="M8 2.500v11" stroke="#6cc2ff" stroke-width="1.200"/><circle cx="8" cy="8" r="1.700" fill="none" stroke="#6cc2ff" stroke-width="1.200"/></svg>',
    fischio: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Fischio dell’arbitro"><path d="M1.500 5h8.200a4.300 4.300 0 1 1-4 5.800L1.500 8z" fill="#e7e2f3" stroke="#16102a" stroke-width=".7" stroke-linejoin="round"/><circle cx="9.700" cy="9.300" r="1.500" fill="#16102a"/><path d="M11 2.300l1-1.600M13 3.200l1.600-.9" stroke="#ffc24a" stroke-width="1.300" stroke-linecap="round"/></svg>',
    nota: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Nota"><circle cx="8" cy="8" r="2.600" fill="rgba(255,255,255,.5)"/></svg>',
  });
  Object.assign(ICONA, {
    var: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="VAR"><rect x="1.300" y="2.600" width="13.400" height="9" rx="1.600" fill="#16102a" stroke="#fff" stroke-width="1.300"/><text x="8" y="9.250" text-anchor="middle" font-size="5" font-weight="800" font-family="sans-serif" fill="#ffc24a">VAR</text><path d="M5.500 14.300h5M8 11.600v2.700" stroke="#fff" stroke-width="1.300" stroke-linecap="round"/></svg>',
    doppio: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Doppia ammonizione"><rect x="2.200" y="2.600" width="7" height="10" rx="1.200" fill="#f5c400" transform="rotate(-12 5.700 7.600)"/><rect x="6.800" y="3.400" width="7" height="10" rx="1.200" fill="#e0263f" stroke="#16102a" stroke-width=".6" transform="rotate(10 10.300 8.400)"/></svg>',
    allarme: '<svg class="ic seg" viewBox="0 0 16 16" role="img" aria-label="Attenzione"><path d="M8 1.800 15 14H1z" fill="#ff5a6c" stroke-linejoin="round"/><path d="M8 6.200v3.600" stroke="#16102a" stroke-width="1.600" stroke-linecap="round"/><circle cx="8" cy="11.800" r=".95" fill="#16102a"/></svg>',
  });
  // testo: la frase intera (cronaca completa). Nella riga sotto il campo, sopra in piccolo cos'e' e per chi
  // (titolo), sotto in grande il fatto (breve, o la frase intera). Ai fischi dell'arbitro il titolo e' il risultato.
  const siglaSq = (l) => squadre[l]?.sigla ?? '';
  function cronaca(testo, minuto, tono = '', segno = null, lato = null, titolo = '', breve = null) {
    const sg = segno ?? (tono.startsWith('rete') ? 'gol' : tono === 'giallo' || tono === 'rosso' ? tono : 'nota');
    storia.unshift({ testo, minuto, tono, segno: sg, lato });
    // Sotto il campo un messaggio per volta, grande (18/11, richiesta del committente), e solo quello che conta:
    // gol, rigori, cartellini, VAR, infortuni, cambi, fischi dell'arbitro e gli avvisi in rosso. Parate, pali, tattiche
    // e frasi degli allenatori restano nella cronaca completa, che si apre toccando la riga.
    if (!['fischio', 'giallo', 'rosso', 'doppio', 'var', 'cambio', 'infortunio', 'gol', 'rigore'].includes(sg) && tono !== 'rosso') return;
    const su = titolo || (sg === 'fischio' && segno ? `${squadre[0]?.sigla ?? ''} ${gol[0]}\u2013${gol[1]} ${squadre[1]?.sigla ?? ''}` : '');
    const icona = sg === 'nota' && tono === 'rosso' ? ICONA.allarme : sg === 'gol' ? ICONA.gol.replace('gol1', 'seg') : ICONA[sg] ?? ICONA.nota;
    const li = document.createElement('li');
    li.className = `${tono} nuova ${su ? 'due' : ''}`.trim();
    const m = document.createElement('span'); m.className = 'min'; m.textContent = minuto;
    const ic = document.createElement('span'); ic.className = 'crIc'; ic.innerHTML = icona;
    const t = document.createElement('span'); t.className = 'crTesti';
    if (su) { const a = document.createElement('small'); a.textContent = su; t.append(a); }
    const b = document.createElement('b'); b.textContent = breve ?? testo; t.append(b);
    li.append(m, ic, t);
    el('#cronaca').replaceChildren(li);
    // un nome lungo non si taglia: la riga grande scende di qualche punto finche' ci sta (non sotto i 13)
    if (su) { let px = 17; b.style.fontSize = ''; while (b.scrollWidth > b.clientWidth + 1 && px > 13) b.style.fontSize = `${--px}px`; }
  }

  // Il VAR. La comunicazione dell'arbitro comincia sempre con «A seguito di revisione» e dice chi, cosa e la
  // decisione finale, come negli stadi veri. e = evento 'var' del motore (cosa, motivo, g, g2, l).
  // Le parti della comunicazione: la frase (con § al posto di chi), l'esito scritto grande e la riga sotto, che dice
  // per chi e' la decisione o come si riparte. a = la squadra che ne beneficia (o quella di cui si parla).
  function partiVar(e) {
    const mia = squadre[e.l]?.nome ?? '', altra = squadre[1 - e.l]?.nome ?? '';
    const P = {
      'gol_annullato/fuorigioco': ['§ era in posizione di fuorigioco al momento del passaggio.', 'Gol annullato', 'Punizione per', altra, 1 - e.l, 'gol annullato'],
      'gol_annullato/fallo_in_attacco': [`§ commette fallo${e.g2 != null ? ` su ${nome(e.g2)}` : ''} prima di calciare.`, 'Gol annullato', 'Punizione per', altra, 1 - e.l, 'gol annullato, calcio di punizione'],
      'gol_annullato/mano': ['§ controlla il pallone con il braccio prima di segnare.', 'Gol annullato', 'Punizione per', altra, 1 - e.l, 'gol annullato'],
      'rigore/fallo': ['§ commette fallo in area di rigore.', 'Calcio di rigore', 'per', altra, 1 - e.l, 'calcio di rigore'],
      'rigore/trattenuta': ['§ trattiene l’avversario in area di rigore.', 'Calcio di rigore', 'per', altra, 1 - e.l, 'calcio di rigore'],
      'rigore/mano': ['§ tocca il pallone con il braccio largo in area.', 'Calcio di rigore', 'per', altra, 1 - e.l, 'calcio di rigore'],
      'rigore_revocato/fuori_area': ['Il fallo di § avviene fuori dall’area di rigore.', 'Rigore revocato', 'Punizione dal limite per', altra, 1 - e.l, 'calcio di punizione dal limite'],
      'rigore_revocato/nessun_fallo': ['§ interviene sul pallone, non c’è fallo.', 'Rigore revocato', 'Palla a', mia, e.l, 'il rigore è revocato'],
      'rosso/grave_fallo': ['§ commette un grave fallo di gioco.', 'Espulsione', 'Fuori', nome(e.g), e.l, 'espulsione'],
      'rosso/chiara_occasione': ['§ nega una chiara occasione da gol.', 'Espulsione', 'Fuori', nome(e.g), e.l, 'espulsione'],
    };
    const x = P[`${e.cosa}/${e.motivo}`] ?? ['La decisione cambia.', '', '', '', e.l, ''];
    return { frase: x[0], esito: x[1], sotto: x[2], aChi: x[3], latoChi: x[4], parole: x[5], tono: e.cosa === 'rigore' ? 'giallo' : 'rosso' };
  }
  // Il VAR. La comunicazione dell'arbitro comincia sempre con «A seguito di revisione» e dice chi, cosa e la
  // decisione finale, come negli stadi veri. e = evento 'var' del motore (cosa, motivo, g, g2, l).
  function testoVar(e) {
    const sq = squadre[e.l]?.sigla ?? '', n = reg.giocatori.get(e.g)?.numero;
    const chi = (n ? `il numero ${n}` : nome(e.g)) + (sq ? ` di ${sq}` : '') + (n ? ` (${nome(e.g)})` : '');
    const v = partiVar(e), frase = v.frase.startsWith('§') ? v.frase.replace('§', chi) : v.frase.charAt(0).toLowerCase() + v.frase.slice(1).replace('§', chi);
    // dopo un gol annullato si dice anche il risultato che resta (22/12/2026: festa del gol e gol vero subito dopo
    // facevano credere che il gol fosse stato dato lo stesso)
    const resta = e.cosa === 'gol_annullato' ? ` Il risultato resta ${gol[0]}-${gol[1]}.` : '';
    return `A seguito di revisione, ${frase}${v.parole ? ` Decisione finale: ${v.parole}.` : ''}${resta}`.replace(/\bdi il /g, 'del ');
  }
  // nella riga sotto il campo: sopra «Decisione VAR» e per chi, sotto l'esito e chi riguarda
  function rigaVar(e) { const v = partiVar(e); return [`Decisione VAR${v.aChi && v.latoChi != null && squadre[v.latoChi] ? ` \u00b7 ${siglaSq(v.latoChi)}` : ''}`, v.esito ? `${v.esito} \u00b7 ${nome(e.g)}` : testoVar(e)]; }
  // La scena: prima la chiamata (lo schermo disegnato in aria e la scritta VAR), poi le parole dell'arbitro.
  // Quando arriva il filmato fatto apposta (opzioni.filmatoVar) prende il posto del disegno.
  function scenaVar(testo, e) {
    let s = nelDoc('#varScena');
    if (!s) { s = document.createElement('div'); s.id = 'varScena'; s.className = 'varScena'; s.setAttribute('role', 'status'); document.body.appendChild(s); }
    const filmato = opzioni.filmatoVar ? `<video src="${opzioni.filmatoVar}" autoplay muted playsinline></video>` : '<div class="varSchermo" aria-hidden="true"><i></i><b>VAR</b></div>';
    // Le parole dell'arbitro escono una riga alla volta: l'apertura, cosa ha visto (con la squadra e il giocatore nel
    // colore della squadra), poi «Decisione finale» e l'esito in maiuscolo, grande, nel suo colore (giallo il rigore,
    // rosso quello che toglie qualcosa a qualcuno), e sotto per chi e' la decisione o come si riparte.
    const pulito = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // sul blu della scena un colore di squadra scuro o grigio si legge male: lo si schiarisce di un terzo
    const colore = (l) => `color-mix(in srgb, ${opzioni.colori?.[l] ?? (l === 0 ? 'var(--casa)' : 'var(--ospite)')} 68%, #fff)`;
    let corpoHtml, v = null;
    if (e) {
      v = partiVar(e);
      const n = reg.giocatori.get(e.g)?.numero, c = colore(e.l);
      const chi = n ? `il numero ${n} di <b style="color:${c}">${pulito(squadre[e.l]?.sigla ?? '')}</b> (<b style="color:${c}">${pulito(nome(e.g))}</b>)` : `<b style="color:${c}">${pulito(nome(e.g))}</b> (<b style="color:${c}">${pulito(squadre[e.l]?.sigla ?? '')}</b>)`;
      const chiCorto = `<b style="color:${c}">${pulito(nome(e.g))}</b> (<b style="color:${c}">${pulito(squadre[e.l]?.sigla ?? '')}</b>)`;
      corpoHtml = v.frase.startsWith('§') ? pulito(v.frase).replace('§', chi.charAt(0).toUpperCase() + chi.slice(1)) : pulito(v.frase).replace('§', chiCorto);
      corpoHtml = corpoHtml.replace(/\bdi il /g, 'del ');
    } else { const [corpo, dec = ''] = testo.split(' Decisione finale: '); const cosa = corpo.replace(/^A seguito di revisione,\s*/, ''); corpoHtml = pulito(cosa.charAt(0).toUpperCase() + cosa.slice(1)); v = { esito: dec.replace(/\.$/, ''), sotto: '', aChi: '', latoChi: 0, tono: 'rosso' }; }
    s.innerHTML = `${filmato}<div class="varTesto"><p class="varRiga" style="--n:0">A seguito di revisione</p><p class="varRiga corpo" style="--n:1">${corpoHtml}</p>`
      + (v.esito ? `<p class="varRiga piccola" style="--n:2">Decisione finale</p><p class="varEsito ${v.tono}">${pulito(v.esito)}</p>${v.sotto || v.aChi ? `<p class="varPerChi">${pulito(v.sotto)} <b style="color:${colore(v.latoChi)}">${pulito(v.aChi)}</b></p>` : ''}` : '')
      + (e?.cosa === 'gol_annullato' ? `<p class="varPerChi varResta">Il risultato resta <b>${pulito(squadre[0]?.sigla ?? '')} ${gol[0]}-${gol[1]} ${pulito(squadre[1]?.sigla ?? '')}</b></p>` : '') + '</div>';
    // col filmato la scena dura di piu': prima il gesto dell'arbitro per intero, poi le parole
    s.classList.toggle('film', !!opzioni.filmatoVar);
    s.classList.remove('su'); void s.offsetWidth; s.classList.add('su');
    // il tabellone torna indietro: il punteggio lampeggia, cosi' si vede che il gol non conta
    if (e?.cosa === 'gol_annullato') for (const n of document.querySelectorAll('.ris')) { n.classList.remove('torna'); void n.offsetWidth; n.classList.add('torna'); }
    const dura = opzioni.filmatoVar ? 8200 : 6200; scenaVar.finoA = Date.now() + dura;
    clearTimeout(scenaVar.fine); scenaVar.fine = setTimeout(() => s.classList.remove('su'), dura);
  }

  // il filmato si scarica subito, in silenzio: quando serve parte senza attese
  if (opzioni.filmatoVar) { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = opzioni.filmatoVar; scenaVar.pronto = v; }
  // per guardare la scena senza aspettare che capiti: opzioni.provaVar la mostra una volta dopo qualche secondo
  // (parte dieci secondi dopo il calcio d'inizio, non sull'intro: vedi provaVarPartita)
  let provaVarFatta = !opzioni.provaVar;
  const provaVarPartita = () => { if (provaVarFatta) return; provaVarFatta = true; setTimeout(() => { fischia('lungo'); scenaVar('A seguito di revisione, il numero 9 era in posizione di fuorigioco al momento del passaggio. Decisione finale: gol annullato.'); }, 10000); };

  // L'infortunio (16/11): la regia tiene fermo il gioco (segmento 'infortunio': lato, g = chi si e' fatto male,
  // cons = i sostituti possibili dal piu' adatto, scelta/scade se guida l'allenatore) e questa scena lo racconta a
  // tutti. Se la squadra la guida l'allenatore c'e' il conto alla rovescia: lui scorre le carte della panchina (17/11,
  // idea del committente: tutte, dalla piu' consigliata, tre e mezza a schermo) e tocca chi far entrare (ordine
  // «sostituto»); la prima ha la stella: allo scadere, senza scelta, entra lei. Gli altri aspettano. Poi si vede chi entra.
  const inf = { chiave: null, scelto: null, chiesto: false, scelte: false, testo: new Map() };
  function scenaInfortunio(s) {
    const q = (x) => (typeof document !== 'undefined' ? document.querySelector(x) : null), I = q('#infortunio'); if (!I) return;
    const metti = (sel, testo) => { if (inf.testo.get(sel) !== testo) { inf.testo.set(sel, testo); q(sel).textContent = testo; } };
    const mostra = (sel, si) => { const k = `h${sel}`; if (inf.testo.get(k) !== si) { inf.testo.set(k, si); q(sel).hidden = !si; } };
    const chiave = `${iTempo}:${s.g}`, l = s.lato ?? 0, mio = !!(com?.frase && com.lato === l);
    if (inf.chiave !== chiave) {
      Object.assign(inf, { chiave, scelto: null, chiesto: false, scelte: false }); inf.testo.clear();
      const chi = reg.giocatori.get(s.g)?.nome ?? nome(s.g);
      q('#ifNome').textContent = chi; q('#ifRiga').textContent = squadre[l].nome;
      { const e = q('#ifStemma'); e.hidden = !stemmi[l]; if (stemmi[l]) e.src = stemmi[l]; }
      // il ruolo che aveva in campo: chi era entrato dalla panchina lo sa solo il server
      const sqS = fotoServer?.sq?.[l], suo = sqS && [...sqS.inCampo, ...sqS.usciti].find((g) => g.id === s.g);
      const ruolo = suo?.slot ?? reg.giocatori.get(s.g)?.slot ?? suo?.posizioni?.[0] ?? null;
      { const e = q('#ifRuolo'); e.hidden = !ruolo; e.className = `ruolo r-${REPARTO[ruolo] ?? 'MID'}`; e.textContent = SIGLA[ruolo] ?? ruolo ?? ''; }
      // chi guarda (18/11, idea del committente) vede il mezzo busto grande al centro; chi sceglie il cambio lo tiene
      // piccolo accanto al nome, perche' sotto servono le carte della panchina
      const pieno = !(mio && s.scelta && guidoIo());
      I.classList.toggle('pieno', pieno);
      { const t = q('#ifBusto'), e = q('#ifFoto'), i = q('#ifIniziale'), busto = !!(opzioni.figura && t);
        if (t) { const lato = pieno ? 600 : 300; if (t.width !== lato) { t.width = lato; t.height = lato; } t.hidden = !busto; } e.hidden = busto || !foto[s.g]; i.hidden = busto || !!foto[s.g]; i.textContent = chi.charAt(0);
        if (busto) opzioni.figura(t, { id: s.g, slot: ruolo, numero: reg.giocatori.get(s.g)?.numero }, l, foto[s.g] ?? null); else if (foto[s.g]) e.src = foto[s.g]; }
      q('#ifCarte').replaceChildren(); q('#ifScelte').className = 'ifScelte';
      I.classList.add('su');
      if (mio) aggiornaFoto();
    }
    const resta = s.scelta ? (s.scade ?? s.r1) - r : -1, aperta = s.scelta && resta > 0;
    const entrato = reg.eventi.find((e) => e.tipo === 'cambio' && e.g2 === s.g);
    mostra('#ifConto', !!aperta);
    if (aperta) {
      metti('#ifSecondi', String(Math.max(1, Math.ceil(resta))));
      metti('#ifCosa', mio ? (inf.scelto != null ? 'Scelta fatta: entra alla ripresa' : guidoIo() ? 'Scegli chi entra' : 'Sceglie il secondo') : `${opzioni.allenatori?.[l] ?? 'L\u2019allenatore'} sceglie il cambio`);
      q('#ifBarra').style.transform = `scaleX(${Math.max(0, Math.min(1, resta / REGIA.SEC_SCELTA)).toFixed(3)})`;
      q('#ifConto').classList.toggle('poco', resta <= 2);
    }
    // le carte della panchina, per l'allenatore che guida: compaiono appena il server dice chi c'e' in panchina
    const posso = aperta && mio && guidoIo() && !arb.espulso;
    if (posso && !inf.scelte && fotoServer?.sq?.[l]?.panchina) {
      const sqS = fotoServer.sq[l], suoS = [...sqS.inCampo, ...sqS.usciti].find((g) => g.id === s.g);
      const ruolo = suoS?.slot ?? reg.giocatori.get(s.g)?.slot ?? suoS?.posizioni?.[0] ?? null;
      const panca = fotoServer.sq[l].panchina, lista = (s.cons ?? []).map((id) => panca.find((g) => g.id === id)).filter(Boolean);
      if (lista.length) {
        inf.scelte = true;
        const fila = q('#ifCarte');
        fila.replaceChildren(...lista.map((g, n) => {
          const b = document.createElement('button'); b.type = 'button'; b.className = n === 0 ? 'ifCarta primo' : 'ifCarta'; b.dataset.entra = String(g.id);
          const fig = document.createElement('span'); fig.className = 'ifFig';
          if (opzioni.figura) { const t = document.createElement('canvas'); t.width = 300; t.height = 300; fig.append(t); opzioni.figura(t, { id: g.id, slot: g.posizioni?.[0], numero: reg.giocatori.get(g.id)?.numero }, l, foto[g.id] ?? null); }
          else if (foto[g.id]) { const f = document.createElement('img'); f.src = foto[g.id]; f.alt = ''; fig.append(f); }
          else { const f = document.createElement('i'); f.textContent = (g.nome ?? '?').charAt(0); fig.append(f); }
          // il numero e' quanto varrebbe nel posto dell'infortunato, come nella pagina Formazione; se e' meno del suo
          // overall diventa giallo e sotto resta, barrato, quello nel suo ruolo
          const nelPosto = Math.round(ovrNelPosto(g, ruolo ?? g.posizioni?.[0])), suo = Math.round(g.ovr ?? 0);
          const o = document.createElement('u'); o.textContent = String(nelPosto);
          if (nelPosto < suo) { o.className = 'ridotto'; const v = document.createElement('s'); v.textContent = String(suo); o.append(v); }
          const a = document.createElement('b'); a.textContent = cognome(g.nome ?? '');
          const r = document.createElement('small');
          for (const pos of (g.posizioni ?? []).slice(0, 2)) { const c = document.createElement('span'); c.className = `ruolo r-${REPARTO[pos] ?? 'MID'}`; c.textContent = SIGLA[pos] ?? pos; r.append(c); }
          b.append(fig, o, a, r);
          if (n === 0) { const st = document.createElement('i'); st.className = 'ifStella'; st.setAttribute('role', 'img'); st.setAttribute('aria-label', 'Il più adatto: entra lui se non scegli');
            st.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>'; b.append(st); }
          b.setAttribute('aria-label', `${g.nome}, overall ${nelPosto}${nelPosto !== suo ? ` in questo ruolo (${suo} nel suo)` : ''}${n === 0 ? ', il più adatto' : ''}`);
          return b; }));
        fila.scrollLeft = 0;
        q('#ifPiu').textContent = `Se non scegli entra ${cognome(lista[0].nome ?? '')}` + (lista.length > 3 ? ' \u00b7 scorri per vedere tutta la panchina' : '');
      }
    }
    mostra('#ifScelte', !!(mio && inf.scelte && (aperta || inf.scelto != null)));
    if (!aperta) q('#ifScelte').classList.add('fatto');
    // chiusa la scelta (o senza scelta): chi entra. Il pezzo col cambio arriva subito dopo la chiusura.
    if (s.scelta && resta <= -0.35 && !inf.chiesto) { inf.chiesto = true; ric?.chiama?.(); }
    if (!aperta) {
      const e = q('#ifEsito'); const testo = entrato ? `Entra ${reg.giocatori.get(entrato.g)?.nome ?? nome(entrato.g)}` : !s.cons ? `${squadre[l].nome} resta con un uomo in meno` : 'Cambio in arrivo';
      if (inf.testo.get('esito') !== testo) { inf.testo.set('esito', testo); const p = document.createElement('small'); p.textContent = entrato ? 'Sostituzione' : ''; e.replaceChildren(p, document.createTextNode(testo)); }
    }
    mostra('#ifEsito', !aperta);
  }
  // Il rigore tolto dal VAR (18/11, idea del committente): la regia tiene fermo il gioco per SEC_VAR.tot secondi
  // (segmento 'var': lato, g = chi ha commesso il fallo, cosa, motivo, v0 = inizio della pausa) e qui si racconta in
  // quattro momenti, contati da v0 cosi' chi entra a meta' vede lo stesso punto: fischio e «E' calcio di rigore» a tutto
  // schermo; le squadre si dispongono per il rigore (registro.js); secondo fischio e «L'arbitro viene richiamato al
  // VAR!»; infine la scena del VAR col responso (scenaVar). Chi arriva a momento gia' cominciato non sente il fischio.
  const ric0 = { chiave: null, momento: -1 };
  function scenaRichiamo(s) {
    if (typeof document === 'undefined') return;
    const v0 = s.v0 ?? s.r0, dentro = r - v0, chiave = `${iTempo}:${v0.toFixed(2)}`;
    const momento = dentro < SEC_VAR.rigore ? 0 : dentro < SEC_VAR.posa ? 1 : dentro < SEC_VAR.richiamo ? 2 : 3;
    if (ric0.chiave !== chiave) { ric0.chiave = chiave; ric0.momento = -1; }
    if (momento === ric0.momento) return;
    const appena = (fino) => dentro < fino + 0.6;   // entrati in questo momento adesso, non a meta'
    const B = document.querySelector('#richiamo');
    if (momento === 0) { mostraRichiamo(B, 'rigore', 'È calcio di', 'Rigore'); if (appena(0)) fischia(); }
    else if (momento === 1) B?.classList.remove('su');
    else if (momento === 2) { mostraRichiamo(B, 'var', 'L\u2019arbitro viene richiamato', 'Al VAR!'); if (appena(SEC_VAR.posa)) fischia('lungo'); }
    else { B?.classList.remove('su'); const e = { tipo: 'var', cosa: s.cosa, motivo: s.motivo, g: s.g, l: s.lato }, t = testoVar(e); cronaca(t, minutoA(oraDiGioco()), 'forte', 'var', s.lato, ...rigaVar(e)); scenaVar(t, e); }
    ric0.momento = momento;
  }
  // Il cartellino rosso (18/11, richiesta del committente): come il rigore, fischio e scritta a tutto schermo per tutta
  // la pausa 'rosso' della regia (lato, g = l'espulso, doppio = seconda ammonizione, v0 = inizio della pausa), con il
  // cartellino che entra di taglio e sotto chi e' stato espulso. Chi arriva a pausa cominciata non sente il fischio.
  function scenaRosso(s) {
    if (typeof document === 'undefined') return;
    const v0 = s.v0 ?? s.r0, chiave = `R${iTempo}:${v0.toFixed(2)}`;
    if (ric0.chiave === chiave) return;
    ric0.chiave = chiave; ric0.momento = 0;
    const B = document.querySelector('#richiamo'); if (!B) return;
    const chi = B.querySelector('#rcChi'); if (chi) chi.textContent = `${nome(s.g)} \u00b7 ${squadre[s.lato]?.sigla ?? ''}`;
    mostraRichiamo(B, 'rosso', s.doppio ? 'Seconda ammonizione: \u00e8 cartellino' : 'L\u2019arbitro estrae il cartellino', 'Rosso!');
    if (r - v0 < 0.6) fischia();
  }
  // le due righe sono larghe uguali (textLength): sopra la frase, sotto la parola grande
  function mostraRichiamo(B, tono, sopra, sotto) {
    if (!B) return;
    B.dataset.tono = tono;
    // le due righe larghe uguali: la grandezza dei caratteri segue la lunghezza, textLength pareggia il resto
    const S1 = B.querySelector('#rcSopra'), S2 = B.querySelector('#rcSotto'), a = sopra.toUpperCase(), b = sotto.toUpperCase();
    const f1 = Math.min(52, 380 / (a.length * 0.47)), f2 = Math.min(130, 380 / (b.length * 0.5));
    S1.textContent = a; S2.textContent = b;
    S1.setAttribute('font-size', f1.toFixed(1)); S2.setAttribute('font-size', f2.toFixed(1));
    S1.setAttribute('y', (20 + f1 * 0.82).toFixed(1)); S2.setAttribute('y', (20 + f1 * 0.82 + 10 + f2 * 0.8).toFixed(1));
    B.querySelector('.rcScritta').setAttribute('viewBox', `0 0 420 ${Math.round(20 + f1 * 0.82 + 10 + f2 * 0.8 + 22)}`);
    B.classList.remove('su'); void B.offsetWidth; B.classList.add('su');
  }
  function chiudiRichiamo() { ric0.chiave = null; ric0.momento = -1; document.querySelector('#richiamo')?.classList.remove('su'); }
  function chiudiInfortunio() { inf.chiave = null; inf.testo.clear(); document.querySelector('#infortunio')?.classList.remove('su'); }
  if (typeof document !== 'undefined') document.querySelector('#ifScelte')?.addEventListener('click', (ev) => {
    const b = ev.target.closest?.('button[data-entra]'); if (!b || inf.scelto != null || !com?.ordina || document.querySelector('#ifScelte')?.classList.contains('fatto')) return;
    const id = Number(b.dataset.entra), casa = document.querySelector('#ifScelte');
    inf.scelto = id; b.classList.add('scelto'); casa.classList.add('fatto');
    com.ordina({ tipo: 'sostituto', entra: id }).then((x) => {
      if (x?.ok) return;
      inf.scelto = null; b.classList.remove('scelto'); casa.classList.remove('fatto'); cronaca(x?.errore ?? 'La scelta non è arrivata: riprova', '', 'rosso');
    }).catch(() => { inf.scelto = null; b.classList.remove('scelto'); casa.classList.remove('fatto'); });
  });

  // L'allenatore cacciato: il cartellino a tutto schermo, per tutti quelli che guardano, mentre la regia tiene fermo
  // il gioco (segmento 'espulsione' del flusso). secondi = quanto resta della sosta.
  function scenaEspulsione(lato, secondi = REGIA.SEC_ESPULSIONE) {
    const C = typeof document !== 'undefined' ? document.querySelector('#cacciato') : null; if (!C) return;
    const q = (s) => document.querySelector(s);
    q('#caNome').textContent = opzioni.allenatori?.[lato] ?? `L\u2019allenatore di ${squadre[lato].nome}`;
    q('#caRiga').textContent = opzioni.allenatori?.[lato] ? `Allenatore di ${squadre[lato].nome}` : 'Guida il secondo fino alla fine';
    { const e = q('#caStemma'); e.hidden = !stemmi[lato]; if (stemmi[lato]) e.src = stemmi[lato]; }
    C.style.setProperty('--durata', `${Math.max(1.5, secondi).toFixed(2)}s`);
    C.classList.remove('su'); void C.offsetWidth; C.classList.add('su');
    fischia('lungo');
    tc?.evento('allenatore_espulso', { l: lato });
    if (!(com && lato === IO)) cronaca(`Espulso l\u2019allenatore di ${squadre[lato].sigla}`, fase === 'gioco' ? minutoA(oraDiGioco()) : '', 'rosso', 'rosso', lato, `Allenatore \u00b7 ${siglaSq(lato)}`, 'Espulso dall\u2019arbitro');
  }

  function avviso(testo, tono) {
    const a = el('#avviso');
    a.textContent = testo; a.className = `avviso ${tono}`;
    void a.offsetWidth;   // fa ripartire l'animazione
    a.classList.add('su');
  }

  // Il colpo dell'impatto (skill game-feel, 17/12/2026): quando la palla entra in porta il campo trema, prima che
  // parta la festa; sul palo un po' meno. Un «trauma» da 0 a 1 che gli eventi alzano e che si spegne da solo col tempo
  // vero (1,3 al secondo); lo spostamento e' trauma al quadrato per seni a frequenze diverse (niente vibrazione a caso).
  // Si muove solo l'immagine del campo, mai le coordinate dei giocatori. Con le animazioni ridotte niente tremolio.
  const scossa = (() => {
    const c = el('#campo'), fermo = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let trauma = 0, ultimo = 0, t = 0, giro = 0;
    function passo() {
      const ora = performance.now(), dt = Math.max(0, (ora - ultimo) / 1000); ultimo = ora;
      trauma = Math.max(0, trauma - 1.3 * dt); t += dt * 30;
      const s2 = trauma * trauma;
      if (s2 < 0.0004) { trauma = 0; giro = 0; c.style.transform = ''; return; }
      c.style.transform = `translate(${(10 * s2 * (0.6 * Math.sin(t * 1.7) + 0.4 * Math.sin(t * 3.1))).toFixed(2)}px, ${(7 * s2 * (0.6 * Math.sin(t * 2.3 + 1) + 0.4 * Math.sin(t * 4.1))).toFixed(2)}px) rotate(${(0.6 * s2 * Math.sin(t * 1.1)).toFixed(3)}deg)`;
      giro = requestAnimationFrame(passo);
    }
    return (quanto) => {
      if (!c || fermo || typeof requestAnimationFrame !== 'function') return;
      trauma = Math.min(1, trauma + quanto);
      if (!giro) { ultimo = performance.now(); giro = requestAnimationFrame(passo); }
    };
  })();

  // Il gol dentro la barra del punteggio (22/12/2026, sul modello delle animazioni del gol della Premier League
  // 2026/27, coi colori di SpecialOne): un lampo al neon attraversa la barra, dietro la barra diventa del colore del
  // club col motivo della sua maglia, lo stemma salta fuori al posto del punteggio (piu' grande della barra), lo
  // stemma grande scorre in trasparenza sul fondo e «GOL» arriva in fondo alla barra; poi un'ondata al neon dal verde
  // al viola la riporta al punteggio, col numero nuovo che entra dal basso. Resta dentro la barra: il campo non si
  // tocca. Parte quando la festa (e la scena del rigore) e' finita, se no nessuno la vedrebbe. Il gol che il VAR
  // togliera' non ce l'ha: la sua festa basta, poi arriva il verdetto.
  function golBarra(l) {
    const T = nelDoc('.tabBarra'), B = T?.querySelector('.golBarra'); if (!B) return;
    clearTimeout(golBarra.t); let giri = 0;
    const parti = () => {
      const resta = (festa.fine ?? 0) - Date.now();
      if (resta > 0) { golBarra.t = setTimeout(parti, resta + 150); return; }
      if (giri++ < 25 && nelDoc('.rigScena.su, #varScena.su')) { golBarra.t = setTimeout(parti, 400); return; }
      // lo stesso colore del tassello della squadra (come lo disegna la pagina), in esadecimale per luminosita()
      const tassello = T.querySelector(`.tassello.${l === 0 ? 'casa' : 'ospite'}`);
      const rgb = tassello ? getComputedStyle(tassello).backgroundColor.match(/\d+(\.\d+)?/g) : null;
      const col = rgb && rgb.length >= 3 ? '#' + rgb.slice(0, 3).map((x) => Math.round(Number(x)).toString(16).padStart(2, '0')).join('') : coloriSquadre[l];
      let chiaro = false; try { chiaro = luminosita(col) > 0.62; } catch { /* colore non leggibile: testo bianco */ }
      const d = opzioni.divise?.[l] ?? {}, c2 = d.c2 ?? (chiaro ? '#14121c' : '#ffffff');
      const motivo = { 'righe-v': `repeating-linear-gradient(90deg, transparent 0 16px, ${c2} 16px 30px)`, gessato: `repeating-linear-gradient(90deg, transparent 0 20px, ${c2} 20px 23px)`,
        'righe-o': `repeating-linear-gradient(0deg, transparent 0 9px, ${c2} 9px 18px)`, palo: `linear-gradient(90deg, transparent 44%, ${c2} 44% 56%, transparent 56%)`,
        sbarra: `linear-gradient(115deg, transparent 42%, ${c2} 42% 54%, transparent 54%)`, meta: `linear-gradient(90deg, transparent 50%, ${c2} 50%)`,
        quarti: `conic-gradient(transparent 0 25%, ${c2} 0 50%, transparent 0 75%, ${c2} 0) 0 0 / 50% 200%`, scacchi: `conic-gradient(transparent 0 25%, ${c2} 0 50%, transparent 0 75%, ${c2} 0) 0 0 / 24px 24px` }[d.fantasia]
        ?? `repeating-linear-gradient(115deg, transparent 0 18px, color-mix(in srgb, ${c2} 45%, transparent) 18px 21px)`;
      B.style.setProperty('--colGol', col); B.style.setProperty('--testoGol', chiaro ? '#14121c' : '#ffffff'); B.style.setProperty('--motivoGol', motivo);
      const stemma = nelDoc(`#stemma${l}`)?.src ?? '';
      for (const im of [T.querySelector('.gbStemma'), B.querySelector('.gbFiligrana')]) { if (!im) continue; im.hidden = !stemma; if (stemma) im.src = stemma; }
      B.querySelector('.gbParola').replaceChildren(...[...'GOL'].map((x, k) => { const i = document.createElement('i'); i.textContent = x; i.style.setProperty('--k', String(k)); return i; }));
      B.classList.toggle('ospite', l === 1); T.classList.toggle('daOspite', l === 1);
      T.classList.remove('inGol', 'ritorno'); void T.offsetWidth; T.classList.add('inGol');
      golBarra.t = setTimeout(() => {
        T.classList.add('ritorno');
        const n = nelDoc(`#ris${l}`); if (n) { n.classList.remove('entra'); void n.offsetWidth; n.classList.add('entra'); }
        golBarra.t = setTimeout(() => { T.classList.remove('inGol', 'ritorno'); n?.classList.remove('entra'); }, 900);
      }, 2700);
    };
    golBarra.t = setTimeout(parti, 300);
  }

  // Un effetto del registro: sul campo (se non si sta saltando avanti) e sul tabellone
  function effetto(f, muto) {
    if (!muto) campo.effetto(f);
    if (f.tipo !== 'esito') return;
    const sq = squadre[f.l].sigla;
    if (f.esito === 'gol') {
      gol[f.l]++;
      marcatori[f.l].push(`${nome(f.g)} ${minutoA(f.t0)}`);
      cronaca(`Gol di ${nome(f.g)} (${sq}): ${gol[0]}\u2013${gol[1]}`, minutoA(f.t0), `rete lato${f.l}`, 'gol', f.l, `Gol \u00b7 ${siglaSq(f.l)}`, `${nome(f.g)} \u00b7 ${gol[0]}\u2013${gol[1]}`);
      // la telecronaca parla a canzone finita (committente, 18/12/2026): prima la canzone, poi Giuseppe e Davìd, poi
      // si riparte. Senza canzone aspetta il boato (un secondo e mezzo). Il rigore ha la sua scena e parla subito.
      let attesaVoce = 1.5;
      if (!muto) { golBarra(f.l); if (f.rigore) rigoreEsito(f); else { scossa(0.8); card(f, 'gol'); attesaVoce = suonaEsultanza(f.l) || 1.5; } }
      if (!muto && tc) { const dati = { g: f.g, l: f.l, gol: [...gol], minuto: parseInt(minutoA(f.t0), 10) || 0, svantaggio: fuSotto[f.l], rigore: !!f.rigore, entro: (REGIA.SEC_FESTA - attesaVoce - 0.4) / vel };
        // sul rigore: prima la scena, poi la canzone, poi le voci (come sugli altri gol)
        if (f.rigore) scenaRigore.dopoGol = (dur) => { const a = dur || 1.5; setTimeout(() => tc.evento('gol', { ...dati, entro: (REGIA.SEC_FESTA - a - 0.4) / vel }), a * 1000 / vel); };
        else setTimeout(() => tc.evento('gol', dati), attesaVoce * 1000 / vel); }
      for (const k of [0, 1]) if (gol[k] < gol[1 - k]) fuSotto[k] = true;
    } else if (f.esito === 'parata') {
      cronaca(`Parata di ${nome(f.g2)} su ${nome(f.g)}`, minutoA(f.t0), '', 'parata', 1 - f.l);
      if (!muto) { const r = f.rigore ? rigoreEsito(f) : 0; if (!f.rigore) card(f, 'parata'); setTimeout(() => tc?.evento('parata', { g: f.g, g2: f.g2, l: f.l, rigore: !!f.rigore }), r); }
    } else if (f.esito === 'palo') {
      cronaca(`Palo di ${nome(f.g)} (${sq}): il pallone sbatte sul legno`, minutoA(f.t0), 'forte', 'palo', f.l);
      if (!muto) { const r = f.rigore ? rigoreEsito(f) : 0; if (!f.rigore) { scossa(0.4); card(f, 'palo'); } setTimeout(() => tc?.evento('palo', { g: f.g, l: f.l, rigore: !!f.rigore }), r); }
    } else if (f.esito === 'fuori') {
      if (!muto) { const r = f.rigore ? rigoreEsito(f) : 0; if (!f.rigore) card(f, 'fuori'); setTimeout(() => tc?.evento('fuori', { g: f.g, l: f.l, rigore: !!f.rigore }), r); }
    } else if (f.esito === 'annullato') {
      // Il gol che il VAR sta per togliere: per chi guarda e' un gol vero. Parte la festa di sempre, col risultato
      // che sale, il boato e la canzone; il VAR arriva solo quando la festa e' finita, come una sorpresa
      // (vedi l'evento 'var' piu' sotto). Il risultato vero non cambia: il numero in piu' vale solo per la festa.
      if (!muto) { scossa(0.8); gol[f.l]++; card(f, 'gol'); const datiGol = { g: f.g, l: f.l, gol: [...gol], minuto: parseInt(minutoA(f.t0), 10) || 0, svantaggio: fuSotto[f.l], entro: 3 }; gol[f.l]--;
        const att = suonaEsultanza(f.l) || 1.5; setTimeout(() => tc?.evento('gol', datiGol), att * 1000 / vel); festaFinoA = Date.now() + CARD.gol.durata * 1000 / vel + 250; }
    }
  }

  // il minuto di un istante di partita: il tempo a cui appartiene si legge dal registro, non da quello che si sta
  // guardando (chi entra a partita cominciata rivede in un colpo anche i gol del primo tempo)
  const minutoA = (t) => { let i = 0; while (reg.tempi[i + 1] && reg.tempi[i].a != null && t > reg.tempi[i].a) i++; return minutoDi(i + 1, t - (i ? reg.tempi[i].da : 0)); };

  // Le card degli esiti: la stessa della cronaca di oggi (testata, foto, cognome, squadra e minuto), verde sul gol
  // (col risultato), rossa sulla parata (in foto il portiere), ambra sul palo, grigia sul tiro fuori (con una riga
  // che dice com'e' andata). Entra un attimo dopo l'esito; quella del gol dura quanto la festa della regia.
  let contoRigori = null, rigoriFinali = null;   // il conto della serie dei rigori mentre si tira, e quello finale
  let festaFinoA = 0;   // fino a quando dura la festa di un gol che il VAR sta per annullare
  const CARD = {
    gol: { titolo: 'GOOOL!', durata: 4.9 },   // quanto la canzone di casa (4,85 s) e la sosta della regia (REGIA.SEC_FESTA)
    parata: { titolo: 'PARATA!', durata: 3.5 },   // quanto REGIA.SEC_CARD (18/12: allungate per la telecronaca)
    palo: { titolo: 'PALO!', durata: 3.5 },
    fuori: { titolo: 'FUORI!', durata: 2.4 },
  };
  // La festa del gol: a tutto schermo, coi colori di chi ha segnato. La scritta entra lettera per lettera, dietro
  // gira lo stemma, davanti la foto del marcatore; sotto il risultato col numero nuovo che cade al suo posto.
  function festa(f) {
    const F = nelDoc('#festa'); if (!F) return false;
    const chi = nome(f.g), l = f.l, assist = f.assist != null ? nome(f.assist) : null;
    F.style.setProperty('--col', opzioni.colori?.[l] ?? (l === 0 ? 'var(--casa)' : 'var(--ospite)'));
    nelDoc('#feScritta').replaceChildren(...[...'GOOOL!'].map((x, i) => { const sp = document.createElement('span'); sp.textContent = x; sp.style.setProperty('--i', String(i)); return sp; }));
    const nastro = `${chi} \u00b7 GOOOL \u00b7 `.repeat(5); nelDoc('#feNastroA').textContent = nastro; nelDoc('#feNastroB').textContent = nastro;
    const img = nelDoc('#feFoto'), ini = nelDoc('#feIniziale'); img.hidden = !foto[f.g]; ini.hidden = !!foto[f.g]; ini.textContent = chi.charAt(0); if (foto[f.g]) img.src = foto[f.g];
    { const e = nelDoc('#feStemma'); e.hidden = !stemmi[l]; if (stemmi[l]) e.src = stemmi[l]; }
    nelDoc('#feNome').textContent = chi;
    nelDoc('#feRiga').textContent = `${minutoA(f.t0)}${f.rigore ? ' \u00b7 su rigore' : assist && assist !== chi ? ` \u00b7 assist di ${assist}` : ''} \u00b7 ${squadre[l].nome}`;
    nelDoc('#feSigla0').textContent = squadre[0].sigla; nelDoc('#feSigla1').textContent = squadre[1].sigla;
    nelDoc('#feSigla0').className = l === 0 ? 'segna' : ''; nelDoc('#feSigla1').className = l === 1 ? 'segna' : '';
    for (const k of [0, 1]) { const n = nelDoc(`#feNum${k}`); n.textContent = String(gol[k]); n.className = k === l ? 'nuovo' : ''; }
    F.style.setProperty('--durata', `${(CARD.gol.durata / vel).toFixed(2)}s`);
    F.classList.remove('su'); void F.offsetWidth; F.classList.add('su');
    festa.fine = Date.now() + CARD.gol.durata * 1000 / vel;
    return true;
  }
  function card(f, tipo) {
    if (tipo === 'gol' && festa(f)) return;
    const chiId = tipo === 'parata' && f.g2 ? f.g2 : f.g, lato = chiId === f.g ? f.l : 1 - f.l;
    const chi = nome(chiId), img = el('#golFoto'), g = el('#gol'), eGol = tipo === 'gol';
    el('#golCard').className = `golCard ${tipo}`;
    el('#golTitolo').textContent = CARD[tipo].titolo;
    el('#golFiligrana').textContent = chi; el('#golChi').textContent = chi;
    el('#golIniziale').textContent = chi.charAt(0);
    img.hidden = !foto[chiId]; el('#golIniziale').hidden = !!foto[chiId];
    if (foto[chiId]) img.src = foto[chiId];
    el('#golRisultato').hidden = !eGol; el('#golFrase').hidden = eGol;
    if (eGol) {
      el('#golSigla0').textContent = squadre[0].sigla; el('#golSigla1').textContent = squadre[1].sigla;
      el('#golSigla0').className = f.l === 0 ? 'segna' : ''; el('#golSigla1').className = f.l === 1 ? 'segna' : '';
      el('#golNum0').textContent = String(gol[0]); el('#golNum1').textContent = String(gol[1]);
    } else {
      const tiro = f.rigore ? 'Rigore' : 'Tiro';
      el('#golFrase').textContent = tipo === 'parata' ? `${f.rigore ? 'Rigore parato a' : 'Dice di no a'} ${nome(f.g)}`
        : tipo === 'palo' ? `${tiro} sul legno, ${squadre[1 - f.l].sigla} si salva` : `${tiro} che non trova la porta`;
    }
    el('#golStemma').hidden = !stemmi[lato];
    if (stemmi[lato]) el('#golStemma').src = stemmi[lato];
    el('#golSquadra').textContent = squadre[lato].nome;
    el('#golQuando').textContent = `${minutoA(f.t0)} · ${NOME_TEMPO[iTempo] ?? ''}${eGol && f.rigore ? ' · su rigore' : ''}`;
    g.style.setProperty('--durata', `${(CARD[tipo].durata / vel).toFixed(2)}s`);
    g.classList.remove('su'); void g.offsetWidth; g.classList.add('su');   // fa ripartire l'animazione
  }

  // Il calcio di rigore, a tutto schermo: la porta col portiere, chi tira, il pallone che parte e l'esito. La stessa
  // scena servira' per i rigori dopo i supplementari. f = l'effetto 'esito' del tiro (f.rigore), che dice gia' com'e'
  // finita: gol, parata, palo o fuori. Se c'e' ancora la scena del VAR si aspetta che finisca.
  const RIG = { annuncio: 1450, tiro: 2050, volo: 420, esito: 2520, fineGol: 3500, fine: 4800 };
  // all'esito di un rigore: la scena se non e' gia' partita, e fra quanti ms la scena mostra com'e' finita (la voce
  // aspetta quel momento, non lo anticipa)
  function rigoreEsito(f) {
    const gia = scenaRigore.anticipo != null && Math.abs(f.t0 - scenaRigore.anticipo) < 4 && Date.now() - (scenaRigore.dal ?? 0) < 8000;
    if (!gia) scenaRigore(f);
    scenaRigore.anticipo = null;
    return Math.max(0, (scenaRigore.dal ?? Date.now()) + RIG.esito + 150 - Date.now());
  }
  function scenaRigore(f) {
    const attesa = Math.max(0, (scenaVar.finoA ?? 0) - Date.now() + 150);
    if (attesa > 0) { setTimeout(() => scenaRigore(f), attesa); return; }
    let s = nelDoc('#rigScena');
    if (!s) { s = document.createElement('div'); s.id = 'rigScena'; s.className = 'rigScena'; s.setAttribute('role', 'status'); document.body.appendChild(s); }
    const l = f.l, tira = reg.giocatori.get(f.g), porta = (f.g2 != null && reg.giocatori.get(f.g2)) || [...reg.giocatori.values()].find((g) => g.lato === 1 - l && g.slot === 'GK');
    // dove va il pallone (in centesimi della porta: 0-100 da sinistra, 0 la traversa e 100 la linea) e dove si butta il portiere
    const caso = Math.abs(Math.round((f.t0 ?? 0) * 13 + (f.g ?? 0))), dx = caso % 2 === 0, alto = caso % 3 === 0;
    const lato = dx ? 1 : -1, stessa = f.esito === 'parata' ? true : f.esito === 'gol' ? caso % 5 === 0 : caso % 4 !== 0;
    const meta = f.esito === 'gol' ? [50 + lato * 36, alto ? 22 : 74] : f.esito === 'parata' ? [50 + lato * 26, alto ? 34 : 58] : f.esito === 'palo' ? [50 + lato * 50.5, 52] : alto ? [50 + lato * 22, -26] : [50 + lato * 66, 48];
    const tuffo = stessa ? lato : -lato;
    s.className = `rigScena ${f.esito}`;
    s.style.setProperty('--col', opzioni.colori?.[l] ?? (l === 0 ? 'var(--casa)' : 'var(--ospite)'));
    s.innerHTML = `<p class="rigTitolo">Calcio di rigore</p><p class="rigSotto"></p>
      <div class="rigCampo"><div class="rigPorta"><i class="rigRete" aria-hidden="true"></i><div class="rigPortiere"><canvas width="360" height="360" aria-hidden="true"></canvas></div></div>
      <div class="rigPrato"><i class="rigArea" aria-hidden="true"></i><i class="rigDischetto" aria-hidden="true"></i><i class="rigPalla" aria-hidden="true"></i><p class="rigVoce"><b></b><small></small></p></div></div>
      <div class="rigTiratore"><canvas width="480" height="600" aria-hidden="true"></canvas><b></b><small></small></div>`;
    // nella serie dopo i supplementari: il numero del tiro e il conto, al posto del minuto
    if (f.serie) s.querySelector('.rigTitolo').textContent = f.serie.oltranza ? 'Rigori a oltranza' : 'Calci di rigore';
    s.querySelector('.rigSotto').textContent = f.serie ? `${squadre[l].nome} · ${f.serie.n}º rigore · ${squadre[0].sigla} ${f.serie.rig[0]}–${f.serie.rig[1]} ${squadre[1].sigla}` : `${squadre[l].nome} · ${minutoA(f.t0)}`;
    s.querySelector('.rigTiratore b').textContent = nome(f.g);
    s.querySelector('.rigTiratore small').textContent = porta ? `contro ${porta.nome}` : '';
    // le scritte grandi che raccontano il rigore: chi va sul dischetto, il tiro, l'esito col nome di chi l'ha deciso.
    // `poi` (quando il motore lo dice) e' come si riparte: angolo, palla al portiere, rimessa dal fondo.
    const voce = s.querySelector('.rigVoce');
    const dici = (grande, piccolo, tono = '') => { voce.className = `rigVoce ${tono}`; voce.firstChild.textContent = grande; voce.lastChild.textContent = piccolo ?? ''; void voce.offsetWidth; voce.classList.add('su'); };
    const corto = (n) => String(n ?? '').replace(/^(?:[A-Z\u00c0-\u00dc]\.\s*)+/, '') || n;   // «J. Knightbridge» -> «Knightbridge»: la scritta grande sta su meno righe
    const nomePorta = porta ? corto(porta.nome) : 'Il portiere';
    const finale = f.esito === 'gol' ? [`${corto(nome(f.g))} segna!`, 'Rigore trasformato', 'gol']
      : f.esito === 'parata' ? [`${nomePorta} para!`, f.poi === 'angolo' ? 'Respinta in calcio d\u2019angolo' : f.poi === 'blocca' ? 'Blocca il pallone' : 'Rigore parato', 'no']
      : f.esito === 'palo' ? ['Palo!', `${nome(f.g)} colpisce il legno`, 'no']
      : [alto ? 'Alto!' : 'Fuori!', alto ? 'Sopra la traversa, rimessa dal fondo' : 'A lato, rimessa dal fondo', 'no'];
    dici(corto(nome(f.g)), 'sul dischetto');
    // i due mezzi busti, come nelle formazioni: chi tira con la sua maglia, il portiere con quella da portiere
    if (opzioni.busto) {
      if (tira) opzioni.busto(s.querySelector('.rigTiratore canvas'), { id: tira.id, slot: tira.slot === 'GK' ? 'GK' : 'ST' }, l, foto[tira.id]);
      if (porta) opzioni.busto(s.querySelector('.rigPortiere canvas'), { id: porta.id, slot: 'GK' }, 1 - l, foto[porta.id]);
    }
    s.classList.remove('su'); void s.offsetWidth; s.classList.add('su');
    scenaRigore.dal = Date.now(); scenaRigore.dopoGol = null;
    fischia();
    const fermo = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const palla = s.querySelector('.rigPalla'), gk = s.querySelector('.rigPortiere'), campoR = s.querySelector('.rigCampo'), portaR = s.querySelector('.rigPorta');
    clearTimeout(scenaRigore.t0); clearTimeout(scenaRigore.t1); clearTimeout(scenaRigore.t2); clearTimeout(scenaRigore.t3);
    scenaRigore.t0 = setTimeout(() => dici('Parte il tiro\u2026', '', 'piano'), RIG.annuncio);
    scenaRigore.t1 = setTimeout(() => {
      // il pallone dal dischetto al punto della porta: le misure si leggono adesso, a scena montata
      const c = campoR.getBoundingClientRect(), q = portaR.getBoundingClientRect(), b = palla.getBoundingClientRect();
      const x = q.left + q.width * meta[0] / 100 - (b.left + b.width / 2), y = q.top + q.height * meta[1] / 100 - (b.top + b.height / 2);
      const arrivo = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(.56) rotate(540deg)`;
      const passi = f.esito === 'palo' ? [{ transform: 'none' }, { transform: arrivo, offset: 0.62 }, { transform: `translate(${(x - lato * c.width * 0.3).toFixed(1)}px, ${(y + c.height * 0.2).toFixed(1)}px) scale(.7) rotate(700deg)` }]
        : f.esito === 'parata' ? [{ transform: 'none' }, { transform: arrivo, offset: 0.7 }, { transform: `translate(${(x + lato * 26).toFixed(1)}px, ${(y + 40).toFixed(1)}px) scale(.6) rotate(640deg)` }]
        : [{ transform: 'none' }, { transform: arrivo }];
      const durata = fermo ? 1 : RIG.volo * (f.esito === 'palo' || f.esito === 'parata' ? 1.5 : 1);
      palla.animate?.(passi, { duration: durata, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
      gk.animate?.([{ transform: 'none' }, { transform: `translate(${tuffo * 62}%, ${alto && stessa ? -22 : -4}%) rotate(${tuffo * 40}deg)` }], { duration: fermo ? 1 : RIG.volo * 0.95, delay: fermo ? 0 : 40, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
      s.classList.add('tirato');
    }, RIG.tiro);
    scenaRigore.t2 = setTimeout(() => { s.classList.add('deciso'); dici(...finale); if (f.serie && f.esito === 'gol' && audio && boato) { vol(boato, f.l === 0 ? 1 : 0.5); boato.currentTime = 0; sveglia(boato); boato.play().catch(() => {}); } }, RIG.esito);
    scenaRigore.t3 = setTimeout(() => {
      s.classList.remove('su');
      // dopo il gol su rigore parte la festa di sempre, con il boato e la canzone di casa
      // Nella serie dopo i supplementari niente festa e niente canzone del gol: solo il pubblico che esulta
      // (regola del committente: sono tanti rigori e non sono gol normali).
      if (f.esito === 'gol' && !f.serie) { card(f, 'gol'); const dur = suonaEsultanza(f.l); scenaRigore.dopoGol?.(dur); scenaRigore.dopoGol = null; }
    }, f.esito === 'gol' && !f.serie ? RIG.fineGol : RIG.fine);
  }

  // Un evento del motore: conta per i numeri e, se e' importante, va in cronaca
  function evento(e, muto) {
    const l = e.l, sq = l != null ? squadre[l].sigla : '', m = minutoDi(e.tm, e.s);
    if (e.tipo === 'tiro' || e.tipo === 'rigore') { num.tiri[l]++; if (e.esito === 'gol' || e.esito === 'parata') num.porta[l]++; }
    else if (e.tipo === 'angolo') num.angoli[l]++;
    // il fischio del fallo con la sua scritta, come il fuorigioco: senza, nei falli lontani dalla porta (niente
    // sistemazione per la punizione) si sentiva un fischio senza vedere niente (committente, 17/12/2026)
    else if (e.tipo === 'fallo') { num.falli[l]++; if (!muto) { avviso('FALLO', 'chiaro'); fischia(); } }
    else if (e.tipo === 'fuorigioco') { num.fuorigioco[l]++; if (!muto) { avviso('FUORIGIOCO', 'giallo'); fischia(); tc?.evento('fuorigioco', { l }); } }
    else if (e.tipo === 'passaggio' || e.tipo === 'filtrante' || e.tipo === 'lancio') num.pass[l]++;
    // la narrazione delle azioni (telecronaca.js): un tocco e' «occasione» se la stessa squadra tira fra 2,5 e 8 secondi
    // di partita (fra gli eventi gia' arrivati: il telefono riceve qualche secondo in anticipo)
    if (tc && !muto && (e.tipo === 'tiro' || e.tipo === 'passaggio' || e.tipo === 'filtrante' || e.tipo === 'lancio' || e.tipo === 'dribbling' || e.tipo === 'conduzione' || e.tipo === 'cross')) {
      let occasione = false;
      if (e.tipo !== 'tiro') for (let k = iE; k < reg.eventi.length && reg.eventi[k].t <= e.t + 8; k++) { const x = reg.eventi[k]; if (x.tipo === 'tiro' && x.l === e.l && !x.pz) { occasione = x.t - e.t >= 2.5; break; } if (x.l !== e.l && (x.tipo === 'passaggio' || x.tipo === 'conduzione')) break; }
      tc.azione(e, occasione);
    }
    if (e.tipo === 'rigori_inizio') { contoRigori = [0, 0]; cronaca('Si va ai calci di rigore', 'Rigori', 'forte', 'fischio'); return; }
    if (e.tipo === 'rigori_tiro') {
      // Un tiro della serie: la scena del rigore, e in cronaca chi ha tirato e com'e' andata. Non e' un gol della
      // partita: il risultato resta quello dei 120 minuti, il conto dei rigori sta a parte.
      contoRigori = [e.rig[0], e.rig[1]];
      cronaca(`${e.esito === 'gol' ? 'Segna' : e.esito === 'parata' ? 'Parato a' : 'Sbaglia'} ${nome(e.g)} (${sq}) · ${e.rig[0]}–${e.rig[1]}`, 'Rigori', e.esito === 'gol' ? `rete lato${l}` : '', 'rigore', l,
        `Rigori \u00b7 ${squadre[0].sigla} ${e.rig[0]}\u2013${e.rig[1]} ${squadre[1].sigla}`, `${nome(e.g)} ${e.esito === 'gol' ? 'segna' : e.esito === 'parata' ? 'si fa parare il tiro' : 'sbaglia'}`);
      if (!muto) scenaRigore({ l, g: e.g, g2: e.g2, esito: e.esito, t0: e.t, rigore: true, serie: { n: e.n, rig: e.rig, oltranza: !!e.oltranza } });
      return;
    }
    if (e.tipo === 'rigori_fine') { rigoriFinali = [e.rig[0], e.rig[1]]; cronaca(`${squadre[l].nome} vince ai calci di rigore, ${e.rig[0]}–${e.rig[1]}`, 'Rigori', 'forte', 'gol', l, `Rigori \u00b7 ${e.rig[0]}\u2013${e.rig[1]}`, `Vince ${squadre[l].nome}`); return; }
    // la scena del rigore parte qui, quando chi tira va sul pallone: se partisse all'esito, dall'alto si vedrebbe gia'
    // il tiro per un attimo (committente, 18/12/2026). All'esito la scena c'e' gia' e non riparte.
    if (e.tipo === 'rigore' && !muto && ['gol', 'parata', 'palo', 'fuori'].includes(e.esito)) { scenaRigore({ l, g: e.g, g2: e.g2, esito: e.esito, t0: e.t, rigore: true }); scenaRigore.anticipo = e.t; }
    if (e.tipo === 'rigore') { cronaca(`Calcio di rigore per ${sq}: sul dischetto va ${nome(e.g)}`, m, 'forte', 'rigore', l, `Calcio di rigore \u00b7 ${siglaSq(l)}`, `Sul dischetto ${nome(e.g)}`); if (!muto) { avviso('RIGORE', 'chiaro'); tc?.evento('rigore', { g: e.g, l }); } }
    else if (e.tipo === 'giallo') { cronaca(`Cartellino giallo per ${nome(e.g)} (${sq})`, m, 'giallo', 'giallo', l, `Cartellino giallo \u00b7 ${siglaSq(l)}`, `${nome(e.g)} ammonito`); if (!muto) tc?.evento('giallo', { g: e.g, l }); }
    else if (e.tipo === 'rosso') {
      cronaca(e.doppio ? `Secondo giallo per ${nome(e.g)} (${sq}): è espulso` : `Rosso diretto per ${nome(e.g)} (${sq})`, m, 'rosso', e.doppio ? 'doppio' : 'rosso', l,
        `${e.doppio ? 'Doppia ammonizione' : 'Cartellino rosso'} \u00b7 ${siglaSq(l)}`, `${nome(e.g)} espulso`);
      if (!muto) tc?.evento('rosso', { g: e.g, l });
      // l'annuncio lo fa la pausa 'rosso' della regia (scenaRosso); se non c'e' (partita calcolata prima del 18/11, o
      // rosso dopo il VAR, gia' raccontato dalla sua scena) resta l'avviso piccolo di prima
      if (!muto && typeof document !== 'undefined') setTimeout(() => { if (!String(ric0.chiave ?? '').startsWith('R')) avviso('ROSSO', 'rosso'); }, 1200);
    }
    else if (e.tipo === 'var' && e.cosa === 'rigore_revocato' && !muto) {
      cronaca(`Calcio di rigore per ${squadre[1 - l]?.sigla ?? ''}`, m, 'forte', 'rigore', 1 - l, `Calcio di rigore \u00b7 ${siglaSq(1 - l)}`, 'L\u2019arbitro indica il dischetto');   // la decisione la scrive scenaRichiamo, col responso
      // ripiego: se la regia non ha la pausa del richiamo (partita calcolata prima del 18/11) la sequenza non parte;
      // allora il responso arriva subito, come per gli altri VAR, invece di restare un rigore mai tirato
      if (typeof document !== 'undefined') setTimeout(() => { if (ric0.chiave == null) { const t = testoVar(e); cronaca(t, m, 'forte', 'var', l, ...rigaVar(e)); fischia('lungo'); scenaVar(t, e); } }, 1500);
    }
    else if (e.tipo === 'var') {
      const t = testoVar(e); cronaca(t, m, 'forte', 'var', l, ...rigaVar(e)); if (!muto) tc?.evento('var', { l });
      // dopo un gol il VAR aspetta che la festa finisca: prima si esulta, poi arriva la doccia fredda
      if (!muto && e.cosa !== 'rigore_revocato') { const tra = e.cosa === 'gol_annullato' ? Math.max(0, festaFinoA - Date.now()) : 0;
        scenaVar.finoA = Date.now() + tra + 8400;   // chi viene dopo (il rigore) sa gia' fino a quando aspettare
        setTimeout(() => { for (const a of [esultanza, boato]) if (a && tra) { try { a.pause(); } catch { /* niente */ } } fischia('lungo'); scenaVar(t, e); }, tra); }
    }
    else if (e.tipo === 'infortunio') { cronaca(`${nome(e.g)} (${sq}) si fa male${e.contatto ? ' dopo il fallo' : ''} e deve uscire`, m, 'forte', 'infortunio', l, `Infortunio \u00b7 ${siglaSq(l)}`, `${nome(e.g)} deve uscire`); if (!muto && l === IO) avviso('INFORTUNIO', 'rosso');  if (!muto) tc?.evento('infortunio', { g: e.g, l }); }
    else if (e.tipo === 'cambio') { cronaca(`Cambio ${sq}: entra ${nome(e.g)}, esce ${nome(e.g2)}`, m, '', 'cambio', l, `Esce ${nome(e.g2)} \u00b7 ${siglaSq(l)}`, `Entra ${nome(e.g)}`); if (!muto) tc?.evento('cambio', { g: e.g, l }); }
    else if (e.tipo === 'scambio') cronaca(`${sq}: ${nome(e.g)} e ${nome(e.g2)} si scambiano di posto`, m, '', 'cambio', l, `${siglaSq(l)} cambia posizioni`, `${nome(e.g)} ⇄ ${nome(e.g2)}`);
    else if (e.tipo === 'tattica' && l === IO) cronaca(`${sq} cambia tattica`, m, '', 'tattica', l, siglaSq(l), 'Cambio di tattica');
  }

  function sipario(titolo, finale) {
    el('#siparioTitolo').textContent = titolo;
    // ogni squadra dalla sua parte: stemma, nome, gol e sotto i suoi marcatori (chi ne ha fatti due sta su una riga sola)
    for (const l of [0, 1]) {
      el(`#sipNome${l}`).textContent = squadre[l].nome; el(`#sipGol${l}`).textContent = String(gol[l]);
      const st = el(`#sipStemma${l}`); st.hidden = !stemmi[l]; if (stemmi[l]) st.src = stemmi[l];
      const per = new Map(); for (const m of marcatori[l]) { const k = m.lastIndexOf(' '); per.set(m.slice(0, k), [...(per.get(m.slice(0, k)) ?? []), m.slice(k + 1)]); }
      const ul = el(`#sipMarc${l}`); ul.textContent = '';
      for (const [chi, minuti] of per) { const li = document.createElement('li'), s = document.createElement('span'); li.textContent = chi + ' '; s.textContent = minuti.join(', '); li.append(s); ul.append(li); }
    }
    el('#sipMarc').hidden = gol[0] + gol[1] === 0;
    const voci = [['Possesso', [parseInt(el('#poss0').textContent, 10) || 50, parseInt(el('#poss1').textContent, 10) || 50], '%'], ['Tiri', num.tiri], ['In porta', num.porta]];
    const box = el('#sipNumeri'); box.textContent = '';
    for (const [nome, [a, b], unita = ''] of voci) {
      const r = document.createElement('div'); r.className = 'sipRiga';
      r.innerHTML = `<b>${a}${unita}</b><div><small>${nome}</small><em><i style="width:${a + b ? Math.round(100 * a / (a + b)) : 50}%"></i></em></div><b>${b}${unita}</b>`;
      box.append(r);
    }
    const tasti = el('#siparioTasti'); if (tasti) tasti.hidden = !finale;   // nella pagina dell'app questi tasti di prova non ci sono
    scrivi('#sipNota', finale || fase === 'fine' ? '' : IO != null && (!ric || com?.lato != null) ? 'Puoi fare i cambi e cambiare tattica: valgono dalla ripresa.' : '');
    el('#sipario').hidden = false;
  }

  function numeri(sc) {
    const tot = sc.pos[0] + sc.pos[1] || 1, q = Math.round((100 * sc.pos[0]) / tot);
    scrivi('#poss0', `${q}%`); scrivi('#poss1', `${100 - q}%`);
    el('#possBarra').style.width = `${q}%`;
    for (const [k] of NUMERI) { scrivi(`#n-${k}-0`, String(num[k][0])); scrivi(`#n-${k}-1`, String(num[k][1])); }
  }

  function fotogramma(ora) {
    requestAnimationFrame(fotogramma);
    const dt = Math.min(0.1, (ora - ultimo) / 1000 || 0);
    ultimo = ora;
    if (ric) { if (!dalServer()) return; }
    if (!reg) return;
    if (ric && (fase === 'gioco' || fase === 'intervallo')) prendiLaGuida();
    // la partita e' finita davanti a chi guarda: lo si dice all'app, che scopre il risultato nella scheda
    if (fase === 'fine' && !fotogramma.fineDetta) { fotogramma.fineDetta = true; try { if (window.parent !== window) window.parent.postMessage({ s1live: 'fine' }, window.location.origin); } catch { /* niente */ } }
    // fischio finale: dopo un secondo e mezzo il tifo sfuma
    if (fase === 'fine' && tifoPermesso && !tifoChiuso && !chiudiTifo.fra) chiudiTifo.fra = setTimeout(() => { chiudiTifo.fra = null; if (fase === 'fine') chiudiTifo(); }, 1500);
    if (!ric && fase === 'intervallo' && !pausa) {
      attesa -= dt;
      if (attesa <= 0) { iTempo = 1; iniziaTempo(); el('#sipario').hidden = true; cronaca('Comincia il secondo tempo', "46'", 'forte', 'fischio'); fischia(); }
    }
    if (!ric && fase === 'gioco' && !pausa) r += dt * vel;
    if (!ric && fase === 'gioco' && r >= regia.durata) {
      r = regia.durata;
      passa(regia.a, salto);
      if (iTempo === 0) { fase = 'intervallo'; attesa = SEC_INTERVALLO; cronaca('Fine primo tempo', minutoA(regia.a), 'forte', 'fischio'); fischia('intervallo'); sipario('Intervallo', false); }
      else { fase = 'fine'; cronaca('Fischio finale', minutoA(regia.a), 'forte', 'fischio'); fischia('finale'); sipario('Finale', true); }
    }
    const t = fase === 'gioco' ? tempoMotore(regia, r) : regia.a;
    const seg = segmentoA(regia, Math.min(r, regia.durata - 1e-6));
    if (fase === 'gioco') passa(t, salto);
    const sc = scenaA(reg, t);
    const azione = fase === 'gioco' && (seg.tipo === 'azione' || seg.tipo === 'festa' || seg.tipo === 'card');
    if (fase === 'gioco' && seg.tipo === 'infortunio') scenaInfortunio(seg); else if (inf.chiave) chiudiInfortunio();
    if (fase === 'gioco' && seg.tipo === 'var') scenaRichiamo(seg); else if (fase === 'gioco' && seg.tipo === 'rosso') scenaRosso(seg); else if (ric0.chiave != null) chiudiRichiamo();
    if (fase === 'gioco' && seg.tipo === 'espulsione' && scenaEspulsione.vista !== `${iTempo}:${seg.r0}`) { scenaEspulsione.vista = `${iTempo}:${seg.r0}`; if (!salto) scenaEspulsione(seg.lato ?? 0, (seg.r1 - r) / vel); }
    campo.disegna(sc, pausa ? 0 : dt, { azione, salto, vel: velocita(seg) * vel, fermo: fase !== 'gioco' });
    salto = false;

    scrivi('#ris0', String(gol[0])); scrivi('#ris1', String(gol[1]));
    scrivi('#minuto', fase === 'fine' ? (rigoriFinali ? `Rigori ${rigoriFinali[0]}–${rigoriFinali[1]}` : iTempo >= 2 ? '120\'' : '90\'') : fase === 'intervallo' ? (['45\'', '90\'', '105\'', '120\''][iTempo] ?? '') : regia.rigori ? (contoRigori ? `Rigori ${contoRigori[0]}–${contoRigori[1]}` : 'Rigori') : minutoDi(iTempo + 1, t - regia.da));
    // sui calci piazzati la targhetta dice cosa si sta per battere (lo decide la regia)
    const piazzato = fase === 'gioco' && !pausa && !inAttesaRete ? seg.nome : null;
    const stato = fase === 'fine' ? 'FINALE' : fase === 'intervallo' ? 'INTERVALLO' : pausa ? 'IN PAUSA' : inAttesaRete ? 'COLLEGAMENTO' : piazzato ?? (azione ? 'OCCASIONE' : 'IN DIRETTA');
    if (scritto.get('stato') !== stato) { scritto.set('stato', stato); const s = el('#stato'); s.textContent = stato; s.className = `stato ${azione || piazzato ? 'occasione' : fase === 'gioco' && !pausa ? 'diretta' : ''}`; }
    scrivi('#ritmo', fase === 'gioco' ? `tempo ×${Math.max(1, Math.round(velocita(seg) * vel))}` : '');
    numeri(sc);
  }

  // ---- la diretta vera: reg, regia, r e fase li detta il ricevitore ----
  let inAttesaRete = false, partito = false, giocatoriMessi = false;
  const chiuso = [];
  // i passaggi da un tempo all'altro: cosa si scrive in cronaca quando comincia, quando finisce, e il titolo del sipario
  const VIA_TEMPO = [["Calcio d'inizio", "1'"], ['Comincia il secondo tempo', "46'"], ['Cominciano i supplementari', "91'"], ['Secondo tempo supplementare', "106'"], ['Si va ai calci di rigore', "120'"]];
  const FINE_TEMPO = ['Fine primo tempo', 'Fine dei tempi regolamentari', 'Fine primo tempo supplementare', 'Fine dei supplementari'];
  const PAUSA_TEMPO = ['Intervallo', 'Supplementari', 'Cambio di campo', 'Calci di rigore'];
  let titoloSipario = '';
  const mmss = (sec) => { const x = Math.max(0, Math.ceil(sec)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
  // l'intro prima del calcio d'inizio (intro.js): la guida l'orologio del server
  const intro = opzioni.intro ? creaIntro(radice, opzioni.intro) : null;
  function dalServer() {
    const s = ric.stato();
    if (intro) { if (s.fase === 'attesa') intro.aggiorna(s.mancano, s.presentazione); else intro.chiudi(); }
    if (s.fase === 'attesa' && audio) tc?.intro(s.mancano, s.presentazione);
    if (s.fase === 'gioco' && audio) tc?.tick(true);
    suonaSigla(s.fase === 'attesa' ? s.mancano : null);
    // all'intervallo il sipario conta i secondi che mancano alla ripresa
    scrivi('#sipConto', s.fase === 'intervallo' && s.mancano != null ? `Si riprende fra ${mmss(s.mancano)}` : s.fase === 'fine' ? '' : '');
    if (s.fase === 'assente') { scrivi('#minuto', ''); scriviStato('NON DISPONIBILE'); return false; }
    if (s.fase === 'attesa' || !s.reg || !s.regie) { scrivi('#minuto', s.mancano != null ? mmss(s.mancano) : ''); scriviStato(s.fase === 'attesa' ? 'TRA POCO' : 'COLLEGAMENTO'); return false; }
    reg = s.reg;
    if (!giocatoriMessi && reg.giocatori.size) { campo.usaGiocatori(reg.giocatori); giocatoriMessi = true; }
    if (!partito || s.iTempo !== iTempo) { iTempo = s.iTempo; salto = true; partito = true; }
    regia = s.regie[iTempo];
    if (!regia || !regia.segmenti.length) { scriviStato('COLLEGAMENTO'); return false; }   // i pezzi di questo tempo non sono ancora arrivati
    if (s.fase === 'gioco') {
      if (fase !== 'gioco') { fase = 'gioco'; viaAlTifo(); el('#sipario').hidden = true; salto = true; aggiornaFoto();   // chi rientra ritrova chi sta guidando la sua squadra
        cronaca(...(VIA_TEMPO[iTempo] ?? VIA_TEMPO[0]), 'forte', 'fischio'); if (s.r < 2) { fischia(); if (iTempo === 0) tc?.evento('inizio'); } provaVarPartita(); }   // fischia solo per chi c'era al via, non per chi entra a meta' tempo
      const dove = Math.min(s.r, s.coperto, regia.durata);
      if (Math.abs(dove - r) > 1.2) salto = true;   // si e' rimasti indietro (rete lenta, scheda in secondo piano): si riprende dal vivo
      r = dove;
      inAttesaRete = s.r > s.coperto + 0.4;
    } else if (!chiuso[iTempo] && s.coperto >= (s.durTempo ?? s.tempi.tempo)) {
      // intervallo o fine: si chiude il tempo una volta sola, quando e' arrivato tutto
      chiuso[iTempo] = true; inAttesaRete = false;
      const eroQui = fase === 'gioco' && !salto;   // chi entra a tempo gia' finito non sente fischiare
      r = regia.durata; passa(regia.a, salto);
      if (s.fase === 'intervallo' || s.fase === 'verdetto') {
        // «verdetto»: nelle eliminatorie, finiti i 90' (o i supplementari), per un attimo non si sa ancora se si va avanti
        fase = 'intervallo'; cronaca(FINE_TEMPO[iTempo] ?? 'Fine del tempo', minutoA(regia.a), 'forte', 'fischio'); if (eroQui) { fischia('intervallo'); if (iTempo === 0 && s.fase === 'intervallo') tc?.evento('intervallo', { gol: [...gol] }); }
        titoloSipario = s.fase === 'verdetto' ? (FINE_TEMPO[iTempo] ?? '') : (PAUSA_TEMPO[iTempo] ?? 'Intervallo'); sipario(titoloSipario, false);
      } else { fase = 'fine'; cronaca('Fischio finale', minutoA(regia.a), 'forte', 'fischio'); if (eroQui) { fischia('finale'); tc?.evento('fine', { gol: [...gol] }); } sipario('Finale', false); }
    } else if (!chiuso[iTempo]) { scriviStato('COLLEGAMENTO'); return false; }
    else if (fase === 'intervallo' && s.fase === 'fine') { fase = 'fine'; cronaca('Fischio finale', minutoA(regia.a), 'forte', 'fischio'); fischia('finale'); tc?.evento('fine', { gol: [...gol] }); sipario('Finale', false); }   // il verdetto: e' finita qui
    else if (fase === 'intervallo' && s.fase === 'intervallo' && titoloSipario !== (PAUSA_TEMPO[iTempo] ?? 'Intervallo')) { titoloSipario = PAUSA_TEMPO[iTempo] ?? 'Intervallo'; el('#siparioTitolo').textContent = titoloSipario; }   // il verdetto: si va avanti
    return true;
  }
  const scriviStato = (testo) => { if (scritto.get('stato') !== testo) { scritto.set('stato', testo); const x = el('#stato'); if (x) { x.textContent = testo; x.className = 'stato'; } } };

  // fa passare tutto quello che e' successo fino al secondo t della partita
  function passa(t, muto) {
    while (iF < reg.effetti.length && reg.effetti[iF].t0 <= t) effetto(reg.effetti[iF++], muto);
    while (iE < reg.eventi.length && reg.eventi[iE].t <= t) evento(reg.eventi[iE++], muto);
  }

  // ---- il pannello degli ordini: sostituzioni e tattica ----
  const nelDoc = (s) => (typeof document !== 'undefined' ? document.querySelector(s) : null);
  const foglio = nelDoc('#foglio');
  if (foglio) {
    const TATTICA = [
      // mentalita' e velocita' sono quelle del piano partita (14/12/2026): -5..+5 e 0..10, nel motore -2..2 e -1..1
      ['mentalita', 'Mentalità', [[-2, 'Ultra difensiva'], [-1.2, 'Difensiva'], [0, 'Equilibrata'], [1.2, 'Offensiva'], [2, 'Ultra offensiva']]],
      ['velocita', 'Velocità di manovra', [[-1, 'Possesso'], [-0.4, 'Ragionata'], [0, 'Normale'], [0.4, 'Veloce'], [1, 'Verticale']]],
      ['pressing', 'Pressing', [[-1, 'Basso'], [0, 'Medio'], [1, 'Alto']]],
      ['linea', 'Linea difensiva', [[-1, 'Bassa'], [0, 'Media'], [1, 'Alta']]],
    ];
    const COLORE = coloriSquadre;   // i colori delle due squadre in questa partita (vedi usaDivise)
    const etichetta = (pos) => (pos ? `<span class="ruolo r-${REPARTO[pos] ?? 'MID'}">${SIGLA[pos] ?? pos}</span>` : '');
    const segni = (g, attesa) => (g.st?.gol ? ICONA.gol.repeat(Math.min(3, g.st.gol)) : '') + (g.espulso ? ICONA.rosso : g.gialli ? ICONA.giallo : '') + (g.infortunato ? ICONA.infortunio : '') + (attesa ? ICONA.attesa : '');
    const energiaDi = (g) => Math.round(100 * (1 - Math.min(1, g.fatica)));
    const tinta = (en) => (en > 60 ? '#34e0a1' : en > 35 ? '#ffc24a' : '#ff5a6c');
    const classeVoto = (v) => (v >= 7.5 ? 'top' : v >= 6.5 ? 'buono' : v >= 6 ? 'medio' : v >= 5 ? 'basso' : 'male');
    const stemma = (l) => (stemmi[l] ? `<img src="${esc(stemmi[l])}" alt="">` : '');
    // il campo visto dall'alto coi palloni toccati da una squadra: piu' chiaro dove ha giocato di piu'
    function pratoCaldo(m, lato) {
      const { colonne: C, righe: R } = GRIGLIA, t = m.tocchi[lato], max = Math.max(1, ...t), w = 105 / C, h = 68 / R;
      let base = '', caldo = '';
      for (let i = 0; i < t.length; i++) {
        if (!t[i]) continue;
        const k = Math.pow(t[i] / max, 0.6), q = `x="${((i % C) * w).toFixed(2)}" y="${(Math.floor(i / C) * h).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"`;
        base += `<rect ${q} fill="${COLORE[lato]}" opacity="${(0.1 + 0.85 * k).toFixed(2)}"/>`;
        if (k > 0.55) caldo += `<rect ${q} fill="#fff6d8" opacity="${((k - 0.55) * 1.7).toFixed(2)}"/>`;
      }
      const riga = 'fill="none" stroke="rgba(255,255,255,.42)" stroke-width=".4"';
      return `<svg class="anPrato" viewBox="0 0 105 68" role="img" aria-label="Mappa di calore di ${esc(squadre[lato].nome)}">`
        + '<defs><filter id="anSfoca" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="2.6"/></filter><clipPath id="anBordo"><rect width="105" height="68" rx="2.5"/></clipPath></defs>'
        + '<rect width="105" height="68" rx="2.5" fill="#0c1716"/>'
        + `<g clip-path="url(#anBordo)"><g filter="url(#anSfoca)">${base}${caldo}</g></g>`
        + `<rect x=".6" y=".6" width="103.8" height="66.8" rx="2" ${riga}/><path d="M52.500 .600v66.800" ${riga}/><circle cx="52.500" cy="34" r="9.150" ${riga}/>`
        + `<rect x=".6" y="13.850" width="16.500" height="40.300" ${riga}/><rect x="87.900" y="13.850" width="16.500" height="40.300" ${riga}/><rect x=".6" y="24.850" width="5.500" height="18.300" ${riga}/><rect x="98.900" y="24.850" width="5.500" height="18.300" ${riga}/>`
        + '</svg>';
    }
    let scelta = { esce: null, entra: null, tattica: null }, quale = null, vista = 'squadre', latoAnalisi = 0;
    let bozza = [], menuDi = null, scambiB = [];   // scambiB: gli scambi di posto preparati, { a, b } = due posti (l'id del titolare)   // i cambi preparati e non ancora confermati; il titolare di cui si sceglie il sostituto
    const VERSO = { avversario: 'All\u2019avversario', arbitro: 'All\u2019arbitro', giocatori: 'Ai tuoi', tutti: 'A tutti' };
    const RARITA = { comune: '#d9dbe3', rara: '#58b6ff', ultimate: '#d07bff', special: '#ffcf5a' };
    const pc = (a, b) => (b ? Math.round((100 * a) / b) : 0);
    // il fumetto della frase, sopra il campo: resta quanto basta per leggerlo
    function fumetto(f, lato = IO) {
      const casa = radice.querySelector('#fumetti'); if (!casa) return;
      const d = document.createElement('div'); d.className = `fumetto ${lato === 1 ? 'ospite' : ''}`; d.style.setProperty('--col', RARITA[f.rarita] ?? '#b78bff');
      const s = document.createElement(stemmi[lato] ? 'img' : 'i'); if (stemmi[lato]) { s.src = stemmi[lato]; s.alt = ''; } else s.textContent = squadre[lato].sigla.slice(0, 1);
      const a = document.createElement('small'); a.textContent = `${opzioni.allenatori?.[lato] ?? squadre[lato].nome} \u00b7 ${(VERSO[f.verso] ?? '').toLowerCase()}`;
      const b = document.createElement('b'); b.textContent = f.nome;
      d.append(s, a, b);
      // una frase nuova prende il posto di quella della stessa squadra; quella dell'altra resta dov'e'
      for (const v of casa.querySelectorAll(lato === 1 ? '.fumetto.ospite' : '.fumetto:not(.ospite)')) v.remove();
      casa.append(d);
      cronaca(`${squadre[lato].sigla}: \u00ab${f.nome}\u00bb`, fase === 'gioco' ? minutoA(oraDiGioco()) : '', '', 'nota', lato);
      setTimeout(() => { if (d.isConnected) d.remove(); }, 3400);
    }
    function espelli() {
      arb.espulso = true; arb.paz = 100;
      if (!colServer && guidoIo()) ordina0({ tipo: 'pilota', attivo: true });   // nella diretta vera la squadra al secondo la rida' il server
      cronaca(`Espulso l\u2019allenatore di ${squadre[IO].sigla}`, fase === 'gioco' ? minutoA(oraDiGioco()) : '', 'rosso', 'rosso', IO, `Allenatore \u00b7 ${siglaSq(IO)}`, 'Espulso dall\u2019arbitro'); avviso('ESPULSO', 'rosso');
      // l'espulso resta a guardare ma non comanda piu': niente cambi, tattica e frasi; l'analisi si puo' ancora aprire
      for (const b of radice.querySelectorAll('[data-ordini]')) b.disabled = b.dataset.ordini !== 'analisi';
      const e = radice.querySelector('#espulso'); if (e) e.hidden = false;
      scriviGuida();
      chiudi(); scriviArbitro();
    }
    // Nella diretta vera le frasi e l'arbitro li tiene il server (campo-live/arbitro.js): la pagina manda la frase,
    // e fra una risposta e l'altra fa scendere la barra con le stesse regole. Cosi' l'avversario legge le frasi, e
    // ricaricando la pagina la pazienza dell'arbitro non torna a zero.
    const colServer = !!(ric && com?.frase);
    const viste = new Set(); let primaLettura = true, primoArbitro = true, fraseInVolo = false;
    const chiaveFrase = (f) => `${f.il}:${f.lato}`;
    function sincronizza() {
      const s = ric.stato();
      if (s.inizio == null) return;   // il server non ha ancora risposto
      for (const f of s.frasi ?? []) {
        const k = chiaveFrase(f); if (viste.has(k)) continue; viste.add(k);
        // entrando a partita in corso le frasi gia' dette non si rivedono; le proprie si sono viste subito
        if (!primaLettura && (com.lato == null || f.lato !== IO) && s.oraServer - f.il < 8000) fumetto(f, f.lato);
      }
      primaLettura = false;
      if (com.lato == null || !s.arbitro) { primoArbitro = false; return; }
      const a = avanzaArbitro(s.arbitro, s.oraServer), eraAmmonito = arb.ammonito, eraEspulso = arb.espulso;
      Object.assign(arb, { paz: a.paz, inRosso: a.inRosso, ammonito: a.ammonito, carattere: s.arbitro.carattere ?? 1, ultima: performance.now() - (s.oraServer - a.ultima) });
      if (a.ammonito && !eraAmmonito && !a.espulso && !primoArbitro) {
        avviso('AMMONITO', 'giallo'); cronaca(`Ammonito l\u2019allenatore di ${squadre[IO].sigla}`, fase === 'gioco' ? minutoA(oraDiGioco()) : '', 'giallo', 'giallo', IO, `Allenatore \u00b7 ${siglaSq(IO)}`, 'Ammonito dall\u2019arbitro');
      }
      if (a.espulso && !eraEspulso) {
        espelli();
        // il tempo in zona rossa e' scaduto senza altre frasi: lo si dice al server, che rida' la squadra al secondo
        if (!s.arbitro.espulso) com.frase(null).then((x) => { if (x?.ok) ric.usaArbitro(x.arbitro); }).catch(() => {});
      }
      primoArbitro = false; scriviArbitro();
    }
    function diFraseServer(f) {
      if (arb.espulso || fase === 'fine' || fraseInVolo) return;
      if ((performance.now() - arb.ultima) / 1000 < ARBITRO.attesa) return;
      fraseInVolo = true; arb.ultima = performance.now(); fumetto(f); chiudi();
      com.frase(frasi.indexOf(f)).then((x) => {
        if (x?.ok) { if (x.frase) viste.add(chiaveFrase(x.frase)); ric.usaArbitro(x.arbitro); sincronizza(); }
        else { radice.querySelector('#fumetti')?.replaceChildren(); cronaca(x?.errore ?? 'La frase non è partita.', '', 'rosso'); }
      }).catch(() => {}).finally(() => { fraseInVolo = false; });
    }
    function diFrase(f) {
      if (colServer) return diFraseServer(f);
      if (arb.espulso || fase === 'fine') return;
      if ((performance.now() - arb.ultima) / 1000 < ARBITRO.attesa) return;
      arb.ultima = performance.now();
      arb.paz = Math.min(100, Math.max(0, arb.paz + (f.barra > 0 ? f.barra * arb.carattere : f.barra * ARBITRO.calma)));
      fumetto(f); chiudi();
      if (arb.paz >= 100) return espelli();
      if (!arb.ammonito && arb.paz >= ARBITRO.giallo) {
        arb.ammonito = true; avviso('AMMONITO', 'giallo');
        cronaca(`Ammonito l\u2019allenatore di ${squadre[IO].sigla}`, fase === 'gioco' ? minutoA(oraDiGioco()) : '', 'giallo', 'giallo', IO, `Allenatore \u00b7 ${siglaSq(IO)}`, 'Ammonito dall\u2019arbitro');
      }
      scriviArbitro();
    }
    // la barra scende da sola, piano; il tempo passato in zona rossa si accumula e si smaltisce a meta' velocita'
    setInterval(() => {
      if (colServer) return sincronizza();
      if (arb.espulso || fase === 'fine' || pausa) return;
      arb.paz = Math.max(0, arb.paz - ARBITRO.calo * 0.25);
      arb.inRosso = arb.paz >= ARBITRO.rosso ? arb.inRosso + 0.25 : Math.max(0, arb.inRosso - 0.125);
      if (arb.inRosso >= ARBITRO.secRosso) espelli(); else scriviArbitro();
    }, 250);
    const chiudi = () => { foglio.hidden = true; quale = null; };
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function apri(tipo) {
      const soloDaGuardare = tipo === 'analisi' || tipo === 'cronaca';
      if ((arb.espulso || fase === 'fine') && !soloDaGuardare) return;
      if (ric && !soloDaGuardare && com?.lato == null) return;   // chi guarda una partita non sua non da' ordini
      quale = tipo; foglio.dataset.tipo = tipo; scelta = { esce: null, entra: null, tattica: null }; bozza = []; scambiB = []; menuDi = null; disegnaFoglio(); foglio.hidden = false;
      if (ric) aggiornaFoto();
    }
    function disegnaFoglio() {
      if (quale === 'cronaca') {
        // tutta la cronaca, dalla piu' recente; l'icona dice che cosa e' successo, il bordo di che squadra
        nelDoc('#foglioTitolo').textContent = 'Cronaca'; nelDoc('#foglioSotto').textContent = `${squadre[0].sigla} ${gol[0]}\u2013${gol[1]} ${squadre[1].sigla}`;
        nelDoc('#foglioOk').hidden = true; nelDoc('#foglioNota').textContent = '';
        const corpoC = nelDoc('#foglioCorpo'), firma = String(storia.length);
        if (corpoC.dataset.cronaca !== firma) { corpoC.dataset.cronaca = firma;
          corpoC.innerHTML = storia.length ? `<div class="crLista">${storia.map((x) => `<div class="crRiga ${x.segno === 'fischio' ? 'tempo' : ''} ${x.segno === 'gol' ? 'gol' : ''}" style="--col:${x.lato == null ? 'rgba(255,255,255,.2)' : COLORE[x.lato]}"><i>${esc(x.minuto || '')}</i>${x.segno === 'gol' ? ICONA.gol.replace('gol1', 'seg') : x.segno === 'giallo' ? ICONA.giallo : x.segno === 'rosso' ? ICONA.rosso : ICONA[x.segno] ?? ICONA.nota}<span>${esc(x.testo)}</span></div>`).join('')}</div>` : '<p>La partita non è ancora cominciata.</p>'; }
        return;
      }
      delete nelDoc('#foglioCorpo').dataset.cronaca;
      if (quale !== 'cambi') delete nelDoc('#foglioCorpo').dataset.formazione;
      const q = statoOra(), corpo = nelDoc('#foglioCorpo');
      if (!q) {   // la diretta vera aspetta la fotografia dal server
        nelDoc('#foglioTitolo').textContent = quale === 'cambi' ? 'Sostituzioni' : quale === 'tattica' ? 'Tattica' : 'Analisi della partita';
        nelDoc('#foglioSotto').textContent = ''; corpo.innerHTML = '<p>Carico la partita…</p>'; nelDoc('#foglioNota').textContent = ''; nelDoc('#foglioOk').hidden = true;
        return;
      }
      const sq = q.sq[IO];
      // i cambi in attesa: quelli che il motore ha gia' in coda e quelli appena mandati, che il server mette in partita
      // dal prossimo pezzo (per qualche secondo la fotografia non li ha ancora): finche' chi esce e' in campo
      const inAttesa = sq.ordini.filter((o) => o.tipo === 'cambio');
      inviati = inviati.filter((x) => performance.now() < x.fino);
      for (const x of inviati) if (!inAttesa.some((o) => o.esce === x.esce) && sq.inCampo.some((g) => g.id === x.esce) && sq.panchina.some((g) => g.id === x.entra)) inAttesa.push({ tipo: 'cambio', esce: x.esce, entra: x.entra });
      nelDoc('#foglioOk').hidden = quale === 'analisi' || quale === 'frasi';
      if (quale === 'analisi') {
        nelDoc('#foglioTitolo').textContent = 'Analisi';
        nelDoc('#foglioSotto').textContent = fase === 'gioco' ? `${minutoA(oraDiGioco())} · si aggiorna da sola` : fase === 'intervallo' ? 'Intervallo' : fase === 'fine' ? 'Partita finita' : 'Si aggiorna da sola';
        const testa = `<div class="anTab">${stemma(0)}<b>${esc(squadre[0].sigla)}</b><strong>${gol[0]}<i>–</i>${gol[1]}</strong><b>${esc(squadre[1].sigla)}</b>${stemma(1)}</div>`
          + `<div class="schede" role="tablist">${[['squadre', 'Confronto'], ['giocatori', 'Giocatori'], ['campo', 'Campo']].map(([k, n]) => `<button role="tab" data-vista="${k}" aria-selected="${vista === k}">${n}</button>`).join('')}</div>`;
        const scelta2 = `<div class="anLato">${[0, 1].map((l) => `<button data-lato="${l}" aria-pressed="${latoAnalisi === l}" style="--col:${COLORE[l]}">${stemma(l)}<span>${esc(squadre[l].nome)}</span></button>`).join('')}</div>`;
        if (vista === 'squadre') {
          const [A, B] = q.sq.map((x) => x.stat), tot = q.possSec[0] + q.possSec[1], pA = tot > 0 ? Math.round((100 * q.possSec[0]) / tot) : 50;
          const voci = [['Possesso palla', pA, 100 - pA, '%'], ['Tiri', A.tiri, B.tiri], ['Tiri in porta', A.inPorta, B.inPorta],
            ['Passaggi riusciti', pc(A.passR, A.passT), pc(B.passR, B.passT), '%'], ['Passaggi tentati', A.passT, B.passT], ['Dribbling riusciti', A.dribR, B.dribR],
            ['Palloni recuperati', A.contrasti + A.intercetti, B.contrasti + B.intercetti], ['Parate', A.parate, B.parate], ['Calci d’angolo', A.angoli, B.angoli],
            ['Falli commessi', A.falli, B.falli], ['Fuorigioco', A.fuorigioco, B.fuorigioco], ['Cartellini', A.gialli + A.rossi, B.gialli + B.rossi]];
          corpo.innerHTML = testa + voci.map(([n, a, b, u = '']) => { const m = Math.max(a, b, 1);
            return `<div class="anRiga"><b class="${a > b ? 'piu' : ''}">${a}${u}</b><span>${n}</span><b class="${b > a ? 'piu' : ''}">${b}${u}</b>`
              + `<em class="sx"><i style="width:${((100 * a) / m).toFixed(0)}%"></i></em><em class="dx"><i style="width:${((100 * b) / m).toFixed(0)}%"></i></em></div>`; }).join('');
          nelDoc('#foglioNota').textContent = 'Gli stessi numeri li usa anche il secondo quando guida lui.';
        } else if (vista === 'giocatori') {
          const S = q.sq[latoAnalisi], lista = [...S.inCampo, ...S.usciti], subiti = q.gol[1 - latoAnalisi];
          corpo.innerHTML = testa + scelta2
            + '<div class="anGio anCapo"><i></i><b>Giocatore</b><span>Voto</span><u>Pass.</u><u>Tiri</u><u>Rec.</u></div>'
            + lista.map((g) => { const en = energiaDi(g), fuori = S.usciti.includes(g), st = g.st, v = votoLive(g, subiti);
              return `<div class="anGio ${fuori ? 'fuori' : ''}"><i>${reg.giocatori.get(g.id)?.numero ?? ''}</i>`
                + `<div class="chi"><b>${esc(cognome(g.nome))}</b>${etichetta(g.slot ?? g.posizioni?.[0])}${segni(g)}<em class="energia" title="Energia ${en}%"><i style="width:${en}%;background:${tinta(en)}"></i></em></div>`
                + `<span class="voto v-${classeVoto(v)}">${v.toFixed(1).replace('.', ',')}</span>`
                + `<u>${st.passR}/${st.passT}</u><u>${st.tiri}</u><u>${st.contrasti + st.intercetti}</u></div>`; }).join('');
          nelDoc('#foglioNota').textContent = 'Voto in corsa: parte da 6 e si muove con quello che fa. La barra sotto il nome è l’energia. Pass.: riusciti su tentati. Rec.: palloni recuperati.';
        } else {
          const M = q.mappe ?? (q.eventi ? mappe(q.eventi) : null);
          if (!M) { corpo.innerHTML = testa + '<p>La mappa arriva fra un attimo…</p>'; nelDoc('#foglioNota').textContent = ''; return; }
          const a = M.attacchi[latoAnalisi], tot = a[0] + a[1] + a[2], pcA = a.map((x) => (tot ? Math.round((100 * x) / tot) : 0)), top = tot ? pcA.indexOf(Math.max(...pcA)) : -1;
          const NOMI = ['Sinistra', 'Centro', 'Destra'], DOVE = ['a sinistra', 'per vie centrali', 'a destra'];
          corpo.innerHTML = testa + scelta2
            + `<div class="anBlocco"><h3>Dove gioca</h3>${pratoCaldo(M, latoAnalisi)}<div class="anVerso" style="--col:${COLORE[latoAnalisi]}"><span>Meno palloni</span><i></i><span>Più palloni</span><b>${latoAnalisi === 0 ? 'Attacca verso destra' : 'Attacca verso sinistra'}</b></div></div>`
            + `<div class="anBlocco"><h3>Da che parte attacca</h3><div class="corsie" style="--col:${COLORE[latoAnalisi]}">${NOMI.map((n, k) => `<div class="${k === top ? 'piu' : ''}"><small>${n}</small><b>${pcA[k]}%</b><em><i style="height:${Math.max(4, pcA[k])}%"></i></em></div>`).join('')}</div>`
            + `<p class="anFrase">${tot >= 6 ? `${esc(squadre[latoAnalisi].nome)} spinge soprattutto ${DOVE[top]}: ${a[top]} giocate su ${tot} nella metà campo avversaria.` : 'Ancora poche giocate nella metà campo avversaria per dire da che parte spinge.'}</p></div>`;
          nelDoc('#foglioNota').textContent = 'Sinistra e destra sono viste con la porta avversaria davanti.';
        }
        return;
      }
      if (quale === 'frasi') {
        const manca = Math.ceil(ARBITRO.attesa - (performance.now() - arb.ultima) / 1000);
        nelDoc('#foglioTitolo').textContent = 'Talk'; nelDoc('#foglioSotto').textContent = `Arbitro ${tipoArbitro()} \u00b7 le frasi non cambiano la partita`;
        corpo.innerHTML = `<div class="paz"><div><span>Pazienza dell\u2019arbitro</span><b data-umore>${umoreArbitro()}</b></div>`
          + `<div class="pazBarra"><i data-paz style="width:${arb.paz.toFixed(0)}%" data-zona="${arb.paz >= ARBITRO.rosso ? 'rossa' : arb.paz >= ARBITRO.giallo ? 'gialla' : 'verde'}"></i><u style="left:${ARBITRO.giallo}%"></u><u style="left:${ARBITRO.rosso}%"></u></div>`
          + '<div class="pazScala"><span>Giallo</span><span>Zona rossa</span></div></div>'
          + (frasi.length ? `<div class="frasi">${frasi.map((x, i) => `<button class="frase" data-frase="${i}" style="--col:${RARITA[x.rarita] ?? '#8f86a8'}" ${manca > 0 || arb.espulso ? 'disabled' : ''}><b>${esc(x.nome)}</b><small>${VERSO[x.verso] ?? ''}</small></button>`).join('')}</div>` : '<p>Non hai portato frasi: si scelgono nel Prepartita.</p>');
        nelDoc('#foglioNota').textContent = manca > 0 ? `Puoi parlare di nuovo fra ${manca} second${manca === 1 ? 'o' : 'i'}.` : `Fra una frase e l\u2019altra passano ${ARBITRO.attesa} secondi. Le frasi si scelgono nel Prepartita.`;
        return;
      }
      if (quale === 'cambi') {
        const rimasti = 5 - sq.cambi - inAttesa.length;
        nelDoc('#foglioTitolo').textContent = opzioni.figura ? 'Formazione' : 'Sostituzioni';
        nelDoc('#foglioSotto').textContent = rimasti > 0 ? `${rimasti === 1 ? 'Ti resta 1 cambio' : `Ti restano ${rimasti} cambi`} su 5` : 'Hai finito i cambi';
        const riga = (g, lato, dove) => {
          const energia = energiaDi(g), sel = scelta[dove] === g.id, attesa = inAttesa.some((o) => o[dove] === g.id);
          return `<button class="gio ${sel ? 'sel' : ''}" data-${dove}="${g.id}" aria-pressed="${sel}" ${attesa || rimasti <= 0 ? 'disabled' : ''}><i>${reg.giocatori.get(g.id)?.numero ?? ''}</i>`
            + `<span class="chi"><b>${esc(cognome(g.nome))}</b>${etichetta(dove === 'esce' ? (g.slot ?? g.posizioni?.[0]) : g.posizioni?.[0])}${segni(g, attesa)}</span>`
            + (dove === 'esce' ? `<span class="energia"><em style="width:${energia}%;background:${tinta(energia)}"></em></span><u>${energia}%</u>` : `<u class="ovr">${g.ovr ?? ''}</u>`) + '</button>';
        };
        // La formazione disegnata sul campo, come in Gestione → Formazione (16/11). Dal 18/11 i cambi si fanno come
        // in Formazione e in EA FC (richiesta del committente): si tocca un giocatore in campo, si apre l'elenco della
        // panchina in ordine di overall in quel posto, e chi si sceglie compare subito sul campo con l'icona del cambio;
        // chi esce va in panchina, spento. Si possono preparare piu' cambi e annullarli (toccando quello spento, o
        // rimettendo il titolare dall'elenco) finche' non si preme «Conferma»: allora partono tutti insieme ed entrano
        // alla stessa palla ferma, e non si torna indietro. Senza i busti (pagina di prova) resta l'elenco di prima.
        if (opzioni.figura) {
          const attesaEsce = new Set(inAttesa.map((o) => o.esce)), attesaEntra = new Set(inAttesa.map((o) => o.entra));
          // la bozza perde da sola quello che nel frattempo non vale piu' (un infortunio, un'espulsione, un cambio del secondo)
          bozza = bozza.filter((x) => sq.inCampo.some((g) => g.id === x.esce) && sq.panchina.some((g) => g.id === x.entra) && !attesaEsce.has(x.esce) && !attesaEntra.has(x.entra));
          // gli scambi di posto gia' confermati e non ancora entrati: quei giocatori restano fermi finche' non avviene
          const attesaScambio = new Set(sq.ordini.filter((o) => o.tipo === 'scambio').flatMap((o) => [o.a, o.b]));
          for (const id of attesaScambio) attesaEsce.add(id);
          scambiB = scambiB.filter((x) => [x.a, x.b].every((id) => sq.inCampo.some((g) => g.id === id) && !attesaEsce.has(id)));
          const liberi = rimasti - bozza.length;
          nelDoc('#foglioTitolo').textContent = 'Formazione';
          nelDoc('#foglioSotto').textContent = rimasti <= 0 ? 'Hai finito i cambi' : `${liberi === 1 ? 'Ti resta 1 cambio' : `Ti restano ${liberi} cambi`} su 5${bozza.length ? ` · ${bozza.length} da confermare` : ''}`;
          const nelCampo = sq.inCampo.map((g) => ({ ...g, slot: g.slot ?? g.posizioni?.[0] ?? 'CM' }));
          if (menuDi != null && !nelCampo.some((g) => g.id === menuDi)) menuDi = null;
          // chi sta in ogni posto dopo i cambi della bozza, poi dopo gli scambi di posto (14/12/2026): lo scambio sposta le
          // persone, il posto (slot, ruolo, compito) resta dov'e'
          const chiIn = new Map(nelCampo.map((t) => { const x = bozza.find((y) => y.esce === t.id), e = x && sq.panchina.find((g) => g.id === x.entra);
            return [t.id, e ? { ...e, _nuovo: true } : { ...t }]; }));
          const persona = new Map(chiIn);
          for (const x of scambiB) { const pa = chiIn.get(x.a), pb = chiIn.get(x.b); persona.set(x.a, { ...pb, _scambio: true }); persona.set(x.b, { ...pa, _scambio: true }); }
          const mostrati = nelCampo.map((t) => ({ ...persona.get(t.id), slot: t.slot, _tit: t }));
          const linee = lineeDi(mostrati);
          const firma = JSON.stringify([nelCampo.map((g) => [g.id, g.slot, Math.round(energiaDi(g) / 5), g.gialli, g.infortunato]), sq.panchina.map((g) => g.id), inAttesa.map((o) => [o.esce, o.entra]), [...attesaScambio], rimasti, bozza, scambiB, menuDi]);
          if (corpo.dataset.formazione !== firma) {
            corpo.dataset.formazione = firma;
            const tela = (id, slot) => `<canvas width="300" height="300" data-busto="${id}" data-slot="${esc(slot ?? '')}"></canvas>`;
            const ICONA_CAMBIO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v11M3.5 11.5 7 15l3.5-3.5M17 20V9M13.5 12.5 17 9l3.5 3.5"/></svg>';
            const ICONA_SCAMBIO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h14M14.5 4.5 18 8l-3.5 3.5M20 16H6M9.5 12.5 6 16l3.5 3.5"/></svg>';
            // ogni giocatore di movimento si puo' toccare anche a cambi finiti: lo si puo' sempre spostare di posto
            const pedina = (m, stile) => { const t = m._tit, en = energiaDi(m), attesa = attesaEsce.has(t.id) || attesaEsce.has(m.id), apri = !attesa && (m._nuovo || liberi > 0 || t.slot !== 'GK'), aperto = menuDi === t.id;
              return `<button class="fmGio ${m._nuovo || m._scambio ? 'nuovo' : ''} ${aperto ? 'sel' : ''} ${attesa ? 'attesa' : ''}" data-posto="${t.id}" ${apri ? '' : 'disabled'} ${stile}`
                + ` aria-label="${esc(m.nome)}${m._nuovo ? `, entra al posto di ${esc(t.nome)}` : m._scambio ? `, spostato in ${esc(t.slot)}` : ''}">`
                + `<span class="fmFig">${tela(m.id, m.slot)}${m._nuovo ? `<i class="fmCambio">${ICONA_CAMBIO}</i>` : m._scambio ? `<i class="fmCambio">${ICONA_SCAMBIO}</i>` : ''}</span>`
                + `<b>${esc(cognome(m.nome))}</b><small>${esc(m.slot)}${segni(m, attesa)}${m._nuovo ? '' : `<em title="Energia ${en}%"><i style="width:${en}%;background:${tinta(en)}"></i></em>`}</small></button>`; };
            let campoHtml = '';
            linee.forEach((R, j) => { const y = linee.length > 1 ? 88.5 - j * (77 / (linee.length - 1)) : 50, larghi = R.length === 2 && R.every((g) => /^[LR]/.test(g.slot)), passo = larghi ? 56 : Math.min(24, 88 / R.length);
              R.forEach((m, i) => { campoHtml += pedina(m, `style="left:${(50 + (i - (R.length - 1) / 2) * passo).toFixed(1)}%;top:${y.toFixed(1)}%"`); }); });
            // la panchina: chi e' disponibile, poi (spenti) i titolari tolti nella bozza, che si toccano per rimetterli
            const usati = new Set(bozza.map((x) => x.entra)), tolti = bozza.map((x) => nelCampo.find((g) => g.id === x.esce)).filter(Boolean);
            const riserva = (g) => `<span class="fmGio ris ${attesaEntra.has(g.id) ? 'attesa' : ''}"><span class="fmFig">${tela(g.id, g.posizioni?.[0])}<u>${g.ovr ?? ''}</u></span><b>${esc(cognome(g.nome))}</b><small>${esc((g.posizioni ?? []).slice(0, 2).join(' · '))}${segni(g, attesaEntra.has(g.id))}</small></span>`;
            const spento = (g) => `<button class="fmGio ris spento" data-annulla="${g.id}" aria-label="${esc(g.nome)}: tocca per rimetterlo in campo"><span class="fmFig">${tela(g.id, g.slot)}<u>${g.ovr ?? ''}</u></span><b>${esc(cognome(g.nome))}</b><small>Rimetti</small></button>`;
            const panca = [...tolti.map(spento), ...sq.panchina.filter((g) => !usati.has(g.id)).map(riserva)];
            // l'elenco dei sostituti per il posto toccato, come in Formazione: dal piu' alto overall in quel posto
            let menu = '';
            if (menuDi != null) {
              const t = nelCampo.find((g) => g.id === menuDi), x = bozza.find((y) => y.esce === menuDi);
              // l'etichetta come in Formazione (positionFit): sa fare quel posto = nel suo ruolo; uno dei suoi ruoli e' dello
              // stesso reparto = adattato; altrimenti fuori ruolo. Il numero e' quello del motore (ovrNelPosto).
              const QUASI = { LWB: ['LB', 'LM'], RWB: ['RB', 'RM'] };
              const adatto = (g) => { const pos = g.posizioni ?? [], fit = pos.includes(t.slot) || QUASI[t.slot]?.some((x) => pos.includes(x)) ? 'natural'
                : pos.some((x) => REPARTO[x] === REPARTO[t.slot]) ? 'adapted' : 'out';
                return { v: Math.round(ovrNelPosto(g, t.slot)), fit }; };
              const NOME_FIT = { natural: 'Nel suo ruolo', adapted: 'Adattato', out: 'Fuori ruolo' };
              const cand = sq.panchina.filter((g) => !attesaEntra.has(g.id) && (!usati.has(g.id) || g.id === x?.entra)).map((g) => ({ g, ...adatto(g) }))
                .sort((a, b) => b.v - a.v || b.g.ovr - a.g.ovr || a.g.id - b.g.id);
              const riga = ({ g, v, fit }) => `<button class="fmRiga ${g.id === x?.entra ? 'sel' : ''}" data-metti="${g.id}"><span class="fmFig">${tela(g.id, t.slot)}</span>`
                + `<span class="fmChi"><b>${esc(cognome(g.nome))}</b><small>${(g.posizioni ?? []).slice(0, 3).map((pz) => etichetta(pz)).join('')}</small></span>`
                + `<i class="fmFit ${fit}">${NOME_FIT[fit]}</i><span class="fmOvr"><b class="${v < g.ovr ? 'ridotto' : ''}">${v}</b>${v !== g.ovr ? `<s>${g.ovr}</s>` : ''}</span></button>`;
              // lo scambio di posto (14/12/2026): chi sta in questo posto va in un altro posto di movimento, e chi c'era viene qui.
              // Il numero e' quello di chi si sposta nel posto nuovo, come nell'elenco della panchina.
              const qui = chiIn.get(t.id), sc = scambiB.find((y) => y.a === t.id || y.b === t.id);
              const altri = t.slot === 'GK' ? [] : nelCampo.filter((u) => u.id !== t.id && u.slot !== 'GK' && !attesaEsce.has(u.id) && !attesaEsce.has(chiIn.get(u.id)?.id));
              const rigaSposta = (u) => { const lui = chiIn.get(u.id), v = Math.round(ovrNelPosto(qui, u.slot)), sel = sc && (sc.a === u.id || sc.b === u.id);
                return `<button class="fmRiga ${sel ? 'sel' : ''}" data-scambia="${u.id}"><span class="fmFig">${tela(lui.id, u.slot)}</span>`
                  + `<span class="fmChi"><b>${esc(cognome(lui.nome))}</b><small>${esc(cognome(qui.nome))} va ${etichetta(u.slot)} · lui ${etichetta(t.slot)}</small></span>`
                  + `<span class="fmOvr"><b class="${v < qui.ovr ? 'ridotto' : ''}">${v}</b>${v !== qui.ovr ? `<s>${qui.ovr}</s>` : ''}</span></button>`; };
              const puoEntrare = liberi > 0 || x;
              menu = `<div class="fmMenu" role="dialog" aria-label="Cambia o sposta ${esc(qui.nome)}"><div class="fmMenuTesta"><span>${puoEntrare ? 'Chi entra per' : 'Sposta'} <b>${esc(cognome(qui.nome))}</b> ${etichetta(t.slot)}</span><button class="fmVia" data-via="1">Indietro</button></div>`
                + `<div class="fmMenuLista">${x ? `<button class="fmRiga rimetti" data-rimetti="${t.id}"><span class="fmFig">${tela(t.id, t.slot)}</span><span class="fmChi"><b>Rimetti ${esc(cognome(t.nome))}</b><small>Annulla questo cambio</small></span></button>` : ''}`
                + `${!puoEntrare ? '' : cand.length ? cand.map(riga).join('') : '<p>Nessuno in panchina può entrare.</p>'}`
                + `${altri.length ? `<h4 class="fmSposta">Oppure cambia posto con un compagno</h4>${sc ? `<button class="fmRiga rimetti" data-disfa="${t.id}"><span class="fmChi"><b>Annulla lo spostamento</b><small>Torna ognuno al suo posto</small></span></button>` : ''}${altri.map(rigaSposta).join('')}` : ''}</div></div>`;
            }
            corpo.innerHTML = `<div class="fmCampo"><i class="fmArea su"></i><i class="fmArea giu"></i><i class="fmCerchio"></i>${campoHtml}</div>`
              + `<h3>Panchina <span>${bozza.length ? 'tocca chi è uscito per rimetterlo' : 'tocca un giocatore in campo per cambiarlo o spostarlo'}</span></h3>${panca.length ? `<div class="fmPanca">${panca.join('')}</div>` : '<p>Panchina vuota.</p>'}` + menu;
            for (const c of corpo.querySelectorAll('canvas[data-busto]')) { const id = Number(c.dataset.busto); opzioni.figura(c, { id, slot: c.dataset.slot, numero: reg.giocatori.get(id)?.numero }, IO, foto[id] ?? null); }
          }
          const ok = nelDoc('#foglioOk'), n = bozza.length, ns = scambiB.length;
          const testo = [n ? (n === 1 ? 'il cambio' : `${n} cambi`) : '', ns ? (ns === 1 ? 'lo spostamento' : `${ns} spostamenti`) : ''].filter(Boolean).join(' e ');
          ok.disabled = n + ns === 0; ok.textContent = testo ? `Conferma ${testo}` : 'Tocca un giocatore in campo per cambiarlo o spostarlo';
          nelDoc('#foglioNota').textContent = n + ns ? 'Finché non confermi puoi annullare. Confermati, non si annullano più. Gli spostamenti non contano come cambi.' : fase === 'intervallo' ? 'I cambi e gli spostamenti entrano all’inizio del secondo tempo.' : 'I cambi e gli spostamenti entrano tutti insieme alla prima palla ferma.';
          return;
        }
        {
          delete corpo.dataset.formazione;
          corpo.innerHTML = `<h3>Chi esce <span>energia</span></h3><div class="lista">${sq.inCampo.map((g) => riga(g, 0, 'esce')).join('')}</div>`
            + `<h3>Chi entra <span>overall</span></h3><div class="lista">${sq.panchina.length ? sq.panchina.map((g) => riga(g, 0, 'entra')).join('') : '<p>Panchina vuota.</p>'}</div>`;
        }
        const ok = nelDoc('#foglioOk'), a = sq.inCampo.find((g) => g.id === scelta.esce), b = sq.panchina.find((g) => g.id === scelta.entra);
        ok.disabled = !(a && b); ok.textContent = a && b ? `Entra ${cognome(b.nome)} per ${cognome(a.nome)}` : 'Scegli chi esce e chi entra';
        nelDoc('#foglioNota').textContent = fase === 'intervallo' ? 'Il cambio entra all’inizio del secondo tempo.' : 'Il cambio entra alla prima palla ferma.';
      } else {
        const ora = scelta.tattica ?? { ...sq.tatticaBase };
        scelta.tattica = ora;
        nelDoc('#foglioTitolo').textContent = 'Tattica'; nelDoc('#foglioSotto').textContent = 'Vale dall’azione successiva';
        // acceso il gradino piu' vicino al valore di adesso (il piano puo' averne scelto uno in mezzo, per esempio +1)
        const vicino = (k, voci) => voci.reduce((m, [v]) => (Math.abs(v - (ora[k] ?? 0)) < Math.abs(m - (ora[k] ?? 0)) ? v : m), voci[0][0]);
        corpo.innerHTML = TATTICA.map(([k, nome, voci]) => { const acceso = vicino(k, voci); return `<h3>${nome}</h3><div class="gruppo">${voci.map(([v, n]) => `<button data-t="${k}" data-v="${v}" aria-pressed="${acceso === v}">${n}</button>`).join('')}</div>`; }).join('');
        const manca = Math.ceil(SEC_FRA_TATTICHE - (performance.now() - ultimaTattica) / 1000), uguale = TATTICA.every(([k]) => (ora[k] ?? 0) === (sq.tatticaBase[k] ?? 0));
        const ok = nelDoc('#foglioOk'); ok.disabled = manca > 0 || uguale;
        ok.textContent = manca > 0 ? `Aspetta ${manca} secondi` : uguale ? 'Cambia qualcosa per dare l’ordine' : 'Dai l’ordine';
        nelDoc('#foglioNota').textContent = `Fra un ordine tattico e l’altro devono passare ${SEC_FRA_TATTICHE} secondi.`;
      }
    }
    foglio.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) { if (e.target === foglio) chiudi(); return; }
      if (b.dataset.chiudi != null) return chiudi();
      if (b.dataset.vista) vista = b.dataset.vista;
      else if (b.dataset.lato) latoAnalisi = Number(b.dataset.lato);
      else if (b.dataset.frase) return diFrase(frasi[Number(b.dataset.frase)]);
      else
      if (b.dataset.posto) menuDi = Number(b.dataset.posto) === menuDi ? null : Number(b.dataset.posto);
      else if (b.dataset.via) menuDi = null;
      else if (b.dataset.metti && menuDi != null) { bozza = [...bozza.filter((x) => x.esce !== menuDi), { esce: menuDi, entra: Number(b.dataset.metti) }]; menuDi = null; }
      else if (b.dataset.rimetti) { bozza = bozza.filter((x) => x.esce !== Number(b.dataset.rimetti)); menuDi = null; }
      else if (b.dataset.scambia && menuDi != null) { const u = Number(b.dataset.scambia), gia = scambiB.some((x) => (x.a === menuDi && x.b === u) || (x.a === u && x.b === menuDi));
        scambiB = scambiB.filter((x) => ![x.a, x.b].includes(menuDi) && ![x.a, x.b].includes(u)); if (!gia) scambiB.push({ a: menuDi, b: u }); menuDi = null; }
      else if (b.dataset.disfa) { const u = Number(b.dataset.disfa); scambiB = scambiB.filter((x) => x.a !== u && x.b !== u); menuDi = null; }
      else if (b.dataset.annulla) { bozza = bozza.filter((x) => x.esce !== Number(b.dataset.annulla)); menuDi = null; }
      else
      if (b.dataset.esce) scelta.esce = Number(b.dataset.esce) === scelta.esce ? null : Number(b.dataset.esce);
      else if (b.dataset.entra) scelta.entra = Number(b.dataset.entra) === scelta.entra ? null : Number(b.dataset.entra);
      else if (b.dataset.t) scelta.tattica = { ...scelta.tattica, [b.dataset.t]: Number(b.dataset.v) };
      else if (b.id === 'foglioOk') {
        if (quale === 'cambi' && opzioni.figura) {
          if (!bozza.length && !scambiB.length) return;
          const lista = bozza.map((x) => ({ esce: x.esce, entra: x.entra }));
          // negli scambi i posti diventano persone: chi ci sara' dopo i cambi (il sostituto, se il posto ne ha uno)
          const chi = (posto) => bozza.find((x) => x.esce === posto)?.entra ?? posto;
          const scambi = scambiB.map((x) => ({ a: chi(x.a), b: chi(x.b) }));
          const ordine = !scambi.length && lista.length === 1 ? { tipo: 'cambio', ...lista[0] } : { tipo: 'cambi', lista, ...(scambi.length ? { scambi } : {}) };
          if (ordina0(ordine)) avviso(!lista.length ? (scambi.length === 1 ? 'SPOSTAMENTO IN ARRIVO' : 'SPOSTAMENTI IN ARRIVO') : lista.length === 1 ? 'CAMBIO IN ARRIVO' : `${lista.length} CAMBI IN ARRIVO`, 'chiaro');
          bozza = []; scambiB = []; menuDi = null;
        } else if (quale === 'cambi' && scelta.esce != null && scelta.entra != null) {
          if (ordina0({ tipo: 'cambio', esce: scelta.esce, entra: scelta.entra })) avviso('CAMBIO IN ARRIVO', 'chiaro');
        } else if (quale === 'tattica') {
          if (ordina0({ tipo: 'tattica', ...scelta.tattica })) { ultimaTattica = performance.now(); avviso('ORDINE DATO', 'chiaro'); }
        }
        return chiudi();
      }
      disegnaFoglio();
    });
    for (const b of radice.querySelectorAll('[data-ordini]')) b.addEventListener('click', () => apri(b.dataset.ordini));
    // la cronaca sotto il campo si tocca per aprirla tutta
    { const cr = radice.querySelector('#cronacaTasto'); cr?.addEventListener('click', () => apri('cronaca')); }
    // il conto alla rovescia dell'ordine tattico si aggiorna mentre il foglio e' aperto
    let giri = 0;
    setInterval(() => {
      if (foglio.hidden) return;
      if (ric && ++giri % 3 === 0) aggiornaFoto();   // nella diretta vera la fotografia si rinfresca ogni tre secondi
      if (quale === 'tattica' || quale === 'analisi' || quale === 'frasi' || quale === 'cronaca') disegnaFoglio();
    }, 1000);
    ridisegna = disegnaFoglio;
  }

  // ---- i comandi di prova ----
  el('#pausa')?.addEventListener('click', () => { pausa = !pausa; el('#pausa').textContent = pausa ? 'Riprendi' : 'Pausa'; });
  for (const b of radice.querySelectorAll('[data-vel]')) {
    b.addEventListener('click', () => {
      vel = Number(b.dataset.vel);
      for (const x of radice.querySelectorAll('[data-vel]')) x.setAttribute('aria-pressed', String(x === b));
    });
  }
  el('#prossima')?.addEventListener('click', () => {
    if (fase !== 'gioco') return;
    const dove = prossimaAzione(regia, r);
    r = dove ?? regia.durata; salto = true;
  });
  const rigioca = () => nuova(seme), altra = () => nuova(1 + Math.floor(Math.random() * 999999));
  // prova dei prati da immagine: data-prato="0" e' quello disegnato, da 1 in su le immagini; data-linee le righe del gioco sopra
  let prato = opzioni.prato ?? 0, linee = false;
  const immagini = sfondi.map((x) => { const img = new Image(); if (/^https?:/.test(x.src)) img.crossOrigin = 'anonymous'; img.src = x.src; img.onload = () => { if (sfondi[prato - 1] === x) cambiaPrato(); }; return img; });
  const filmati = new Map();
  // Le divise: casa con la sua divisa di casa, ospite con quella che si distingue di piu' (vedi divise.js).
  // casiDivise serve solo alla pagina di prova, per far vedere la scelta in situazioni diverse (tasto data-divise).
  // Nella diretta vera le divise arrivano gia' scelte (opzioni.divise: quelle con cui si gioca, come nelle formazioni
  // dell'intro): pedine, nomi sul tabellone, barra del possesso e analisi prendono il colore primario della maglia.
  // Il portiere tiene il colore della sua maglia se si distingue dalle due squadre, altrimenti quello scelto dal gioco.
  function usaDivise(due, portieri) {
    const col = coloriPedine(due[0], due[1]);
    (portieri ?? []).forEach((c, i) => {
      if (!c || Math.min(distanza(c, due[0].c1), distanza(c, due[1].c1)) < 30 || (i === 1 && distanza(c, col[0].gk) < 30)) return;
      col[i].gk = c; col[i].gkChiaro = mescola(c, '#ffffff', 0.6); col[i].gkTesto = luminosita(c) < 0.55 ? '#ffffff' : '#14121c';
    });
    campo.usaColori(col);
    radice.style.setProperty('--casa', col[0].scritta); radice.style.setProperty('--ospite', col[1].scritta);
    testoTasselli(col[0].scritta, col[1].scritta);
    coloriSquadre[0] = col[0].scritta; coloriSquadre[1] = col[1].scritta;
  }
  // le sigle stanno sul colore della squadra (barra del punteggio): scure se il colore e' chiaro, bianche se no
  function testoTasselli(c0, c1) {
    for (const [k, c] of [['--casaTesto', c0], ['--ospiteTesto', c1]]) { try { radice.style.setProperty(k, luminosita(c) > 0.62 ? '#14121c' : '#ffffff'); } catch { /* colore non leggibile: resta il bianco */ } }
  }
  let casoDivise = 0;
  function mettiDivise() {
    const caso = casiDivise[casoDivise] ?? (squadre[0].divise && squadre[1].divise ? { casa: squadre[0].divise, ospite: squadre[1].divise } : null);
    if (!caso) return;
    const s = scegliDivise(caso.casa, caso.ospite), col = coloriPedine(s.casa, s.ospite);
    campo.usaColori(col);
    radice.style.setProperty('--casa', col[0].scritta); radice.style.setProperty('--ospite', col[1].scritta);
    testoTasselli(col[0].scritta, col[1].scritta);
    const nota = radice.querySelector('#divise');
    if (nota) {
      const nomi = { casa: 'la divisa di casa', trasferta: 'la divisa da trasferta', terza: 'una terza divisa neutra data dal gioco' };
      nota.textContent = `${caso.nome ? caso.nome + '. ' : ''}${squadre[0].nome} gioca con la divisa di casa, ${squadre[1].nome} con ${nomi[s.quale]}`
        + (s.quale === 'terza' ? ': le sue due divise si confondevano con quella di casa.' : s.scartate.length ? `: ${nomi[s.scartate[0]]} si confondeva con quella di casa.` : '.');
    }
  }
  if (opzioni.divise?.[0]?.c1 && opzioni.divise?.[1]?.c1) usaDivise(opzioni.divise, opzioni.portieri); else mettiDivise();
  for (const b of radice.querySelectorAll('[data-divise]')) b.addEventListener('click', () => { casoDivise = (casoDivise + 1) % Math.max(1, casiDivise.length); mettiDivise(); });
  // sponsor e stemma disegnati dal gioco sopra lo stadio (data-arredi li accende e li spegne)
  let conArredi = true;
  const figura = (src) => { const img = new Image(); img.onload = () => mettiArredi(); img.src = src; return img; };
  const sponsor = typeof Image === 'function' ? loghi.map((x) => ({ img: figura(x.src), col: x.col })) : [], stemmaCasa = typeof Image === 'function' && stemmi[0] ? figura(stemmi[0]) : null;
  function mettiArredi() {
    // lo stemma dipinto a centrocampo va solo sul prato disegnato: su uno stadio fotografato il cerchio c'e' gia'
    const fotografato = !!sfondi[prato - 1];
    campo.usaArredi(conArredi && !fotografato && (sponsor.length || stemmaCasa) ? { sponsor, stemma: stemmaCasa } : null);
    for (const b of radice.querySelectorAll('[data-arredi]')) b.setAttribute('aria-pressed', String(conArredi));
  }
  mettiArredi();
  for (const b of radice.querySelectorAll('[data-arredi]')) b.addEventListener('click', () => { conArredi = !conArredi; mettiArredi(); });
  function cambiaPrato() {
    const x = sfondi[prato - 1];
    // stadio animato: due copie mute dello stesso filmato, create la prima volta che lo si sceglie
    for (const v of filmati.values()) for (const f of v) { f.pause(); if (f.readyState > 0) f.currentTime = 0; }   // ogni stadio riparte dall'inizio, col primo dei due lettori
    let video = null;
    if (x?.video && typeof document !== 'undefined') {
      if (!filmati.has(x)) {
        // Su iPhone un filmato parte da solo soltanto se e' muto, "in linea", dentro la pagina e letto da un indirizzo
        // locale (blob): per questo lo si scarica intero e lo si passa ai due lettori, tenuti nella pagina ma invisibili.
        const due = [0, 1].map(() => {
          const f = document.createElement('video');
          f.muted = true; f.defaultMuted = true; f.playsInline = true; f.preload = 'auto';
          f.setAttribute('muted', ''); f.setAttribute('playsinline', ''); f.setAttribute('webkit-playsinline', '');
          f.style.cssText = 'position:absolute;width:2px;height:2px;opacity:0;pointer-events:none;left:0;top:0';
          // se l'indirizzo locale non e' ammesso dalla pagina, si torna a quello diretto (una volta sola)
          f.addEventListener('error', () => { if (f.src.startsWith('blob:')) { f.src = x.video; f.play().catch(() => {}); } });
          radice.append(f); return f;
        });
        filmati.set(x, due);
        fetch(x.video).then((r) => r.blob()).then((b) => { const u = URL.createObjectURL(new Blob([b], { type: 'video/mp4' })); for (const f of due) f.src = u; if (sfondi[prato - 1] === x) due[0].play().catch(() => {}); })
          .catch(() => { for (const f of due) f.src = x.video; });
      }
      video = filmati.get(x); if (video[0].src) video[0].play().catch(() => {});
    }
    campo.usaSfondo(x && immagini[prato - 1].complete ? { img: immagini[prato - 1], box: x.box, linee, video, sposta: x.sposta } : null);
    for (const b of radice.querySelectorAll('[data-prato]')) b.setAttribute('aria-pressed', String(+b.dataset.prato === prato));
    for (const b of radice.querySelectorAll('[data-linee]')) b.setAttribute('aria-pressed', String(linee));
  }
  // se il telefono ha rifiutato la partenza automatica (risparmio energetico), il filmato parte al primo tocco
  radice.addEventListener('pointerdown', () => { const v = filmati.get(sfondi[prato - 1]); if (v && v[0].src && v[0].paused && v[1].paused) v[0].play().catch(() => {}); }, { passive: true });
  for (const b of radice.querySelectorAll('[data-prato]')) b.addEventListener('click', () => { prato = +b.dataset.prato; cambiaPrato(); });
  for (const b of radice.querySelectorAll('[data-linee]')) b.addEventListener('click', () => { linee = !linee; cambiaPrato(); });
  for (const b of radice.querySelectorAll('[data-fa="rigioca"]')) b.addEventListener('click', rigioca);
  for (const b of radice.querySelectorAll('[data-fa="nuova"]')) b.addEventListener('click', altra);

  const misura = () => { campo.ridimensiona(); salto = true; };
  if (typeof ResizeObserver === 'function') new ResizeObserver(misura).observe(el('#campo')); else addEventListener('resize', misura);

  el('#numeri').replaceChildren(...NUMERI.map(([k, etichetta]) => {
    const riga = document.createElement('div'); riga.className = 'numero';
    const a = document.createElement('b'); a.id = `n-${k}-0`; a.textContent = '0';
    const c = document.createElement('span'); c.textContent = etichetta;
    const b = document.createElement('b'); b.id = `n-${k}-1`; b.textContent = '0';
    riga.append(a, c, b);
    return riga;
  }));

  campo.ridimensiona();
  if (ric) { campo.azzera(); num = vuoti(); fase = 'attesa'; scriviGuida(); } else altra();
  requestAnimationFrame(fotogramma);
  return { nuova, stato: () => ({ fase, r, seme, gol }) };
}
