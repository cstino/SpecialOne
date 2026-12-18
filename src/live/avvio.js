// ============================================================
//  LA DIRETTA DENTRO L'APP (Season 4, per ora solo nelle leghe con leagues.partita_live)
//
//  live.html?fixture=123 — aperta dall'app dentro una cornice. La sessione e' quella dell'app (stesso sito, stesso
//  archivio del browser). La partita non si calcola qui: arriva dal server a pezzi (public.partita_live_guarda) e
//  campo-live/diretta.js la disegna con l'orologio del server, uguale per tutti.
//  E' JavaScript e non TypeScript perche' campo-live/ e motore-live/ sono JavaScript senza tipi.
// ============================================================
import { supabase } from '../lib/supabase';
import { urlFotoGiocatore } from '../lib/fotoGiocatore';
import { avviaDiretta } from '../../campo-live/diretta.js';
import { FRASI_PROVA } from '../../campo-live/arbitro.js';
import { creaFigure } from './figure.js';
import { SFONDO_FASE_VERTICALE, LOGO_FASE, MUSICA_FASE } from '../lib/faseSquadra';
import { stadioBase } from './stadi.js';
import { media } from '../lib/media';
import { LOGO_CONFERENZA_EMBLEMA, NOME_CONFERENZA } from '../lib/conferenze';
import { creaRicevitore } from '../../campo-live/ricevitore.js';

const radice = document.getElementById('diretta');
const palco = radice.querySelector('.palco');

function messaggio(titolo, testo = '') {
  let m = palco.querySelector('.liveMessaggio');
  if (!titolo) { m?.remove(); return; }
  if (!m) { m = document.createElement('div'); m.className = 'liveMessaggio'; palco.append(m); }
  m.replaceChildren(Object.assign(document.createElement('div'), { innerHTML: '' }));
  const b = document.createElement('b'); b.textContent = titolo;
  const p = document.createElement('span'); p.textContent = testo;
  m.firstChild.append(b, p);
}

// lo stemma: quelli della galleria stanno fra i file dell'app, quelli caricati hanno gia' il loro indirizzo
const stemmaDi = (valore) => (!valore ? null : valore.startsWith('preset:') ? `/stemmi-squadra/thumbs/${valore.slice(7)}.png` : /^https?:\/\//.test(valore) ? valore : null);
const siglaDi = (t) => t.sigla || t.nome.replace(/[^A-Za-zÀ-ÿ]/g, '').slice(0, 3).toUpperCase();

async function avvia() {
  const fixtureId = Number(new URLSearchParams(location.search).get('fixture'));
  // ?rivedi=1: la partita e' finita e la si riguarda dall'intro (vedi chiediReplay piu' sotto)
  const rivedi = new URLSearchParams(location.search).get('rivedi') === '1';
  if (!Number.isInteger(fixtureId) || fixtureId <= 0) return messaggio('Partita non trovata', 'Manca il numero della partita.');
  const { data: sessione } = await supabase.auth.getSession();
  if (!sessione.session) return messaggio('Devi entrare nell’app', 'Apri SpecialOne, accedi e riprova.');

  const { data: fx, error: e1 } = await supabase.from('fixtures').select('id, home_team_id, away_team_id, league_id, season_id, giornata, campo_neutro, bracket_tie_id').eq('id', fixtureId).maybeSingle();
  if (e1 || !fx) return messaggio('Partita non trovata', e1?.message ?? '');
  const { data: squadreDb, error: e2 } = await supabase.from('teams').select('id, nome, sigla, stemma_url, nome_stadio, user_id, controllata_da_pc').in('id', [fx.home_team_id, fx.away_team_id]);
  if (e2 || !squadreDb || squadreDb.length < 2) return messaggio('Partita non trovata', e2?.message ?? '');
  const due = [fx.home_team_id, fx.away_team_id].map((id) => squadreDb.find((t) => t.id === id));
  const squadre = due.map((t) => ({ nome: t.nome, sigla: siglaDi(t) }));
  const stemmi = due.map((t) => stemmaDi(t.stemma_url));
  // i nomi dei due allenatori (null per le squadre guidate dal computer): servono al fumetto delle frasi e alla scena dell'espulsione
  const utenti = due.filter((t) => t.user_id && !t.controllata_da_pc).map((t) => t.user_id);
  const { data: profili } = utenti.length ? await supabase.from('profiles').select('user_id, nome_allenatore').in('user_id', utenti) : { data: [] };
  const allenatori = due.map((t) => (t.user_id && !t.controllata_da_pc ? (profili ?? []).find((p) => p.user_id === t.user_id)?.nome_allenatore ?? null : null));

  // I dati dell'intro (campo-live/intro.js): giornata, stadio di casa e classifica. Le formazioni le manda il server
  // 45 secondi prima del via. Se la classifica non si legge l'intro va avanti lo stesso, senza quella scena.
  const [{ data: lega }, { data: righe }, { data: tutte }] = await Promise.all([
    supabase.from('leagues').select('nome').eq('id', fx.league_id).maybeSingle(),
    supabase.from('standings').select('team_id, posizione, punti, giocate, conferenza').eq('season_id', fx.season_id).order('posizione'),
    supabase.from('teams').select('id, nome, sigla, stemma_url').eq('league_id', fx.league_id),
  ]);
  const perId = new Map((tutte ?? []).map((t) => [t.id, t]));
  const classificaDi = (teamId) => {
    const mia = (righe ?? []).find((r) => r.team_id === teamId);
    return (righe ?? []).filter((r) => (mia?.conferenza ?? null) === (r.conferenza ?? null)).map((r) => { const t = perId.get(r.team_id);
      return { id: r.team_id, nome: t?.nome ?? '', sigla: t ? siglaDi(t) : '', stemma: t ? stemmaDi(t.stemma_url) : null, posizione: r.posizione, punti: r.punti, giocate: r.giocate }; });
  };
  // Lo stadio di casa (per ora fisso per squadra, vedi stadi.js) e le divise: quelle create dalla squadra se ci sono,
  // altrimenti i colori dello stemma. Da qui vengono anche i colori che accendono l'intro e la festa del gol.
  // L'arena e l'inno li sceglie chi gioca in casa, in Gestione -> Stadio (tabella loot_equip, oggetti in loot_oggetti):
  // l'arena e' il campo su cui si gioca, l'inno suona ai suoi gol. Chi non ha scelto un'arena gioca nell'arena base,
  // uguale per tutti (stadi.js); chi non ha scelto un inno ha solo il boato. In campo neutro niente dei due.
  let arena = null, inno = null, innoOspite = null;
  if (!fx.campo_neutro) {
    const { data: eq } = await supabase.from('loot_equip').select('stadio_id, canzone_id').eq('league_id', fx.league_id).eq('team_id', fx.home_team_id).maybeSingle();
    const ids = [eq?.stadio_id, eq?.canzone_id].filter(Boolean);
    if (ids.length) {
      const { data: oggetti } = await supabase.from('loot_oggetti').select('id, tipo, nome, rarita, dati').in('id', ids);
      const a = (oggetti ?? []).find((o) => o.tipo === 'stadio' && o.id === eq.stadio_id), c = (oggetti ?? []).find((o) => o.tipo === 'canzone' && o.id === eq.canzone_id);
      if (a?.dati?.img && Array.isArray(a.dati.box)) arena = { id: a.id, nome: a.nome, rarita: a.rarita, box: a.dati.box, sposta: a.dati.sposta ?? null,
        alto: media(a.dati.img), video: a.dati.video ? media(a.dati.video) : null, aerea: a.dati.aerea ? media(a.dati.aerea) : null, filmato: a.dati.ingresso ? media(a.dati.ingresso) : null };
      if (c?.dati?.file) inno = media(`/lootone/esultanze/${c.dati.file}.m4a`);
    }
  }
  // La canzone anche ai gol in trasferta (committente, 18/12/2026): quella che l'ospite ha scelto per il suo stadio.
  {
    const { data: eqO } = await supabase.from('loot_equip').select('canzone_id').eq('league_id', fx.league_id).eq('team_id', fx.away_team_id).maybeSingle();
    if (eqO?.canzone_id) {
      const { data: co } = await supabase.from('loot_oggetti').select('id, tipo, dati').eq('id', eqO.canzone_id).maybeSingle();
      if (co?.tipo === 'canzone' && co.dati?.file) innoOspite = media(`/lootone/esultanze/${co.dati.file}.m4a`);
    }
  }
  const stadio = fx.campo_neutro ? null : arena ?? stadioBase();
  const { data: diviseDb } = await supabase.from('team_divise').select('team_id, divise').in('team_id', [fx.home_team_id, fx.away_team_id]);
  const figure = await creaFigure(due.map((t, i) => ({ stemma: stemmi[i], divise: (diviseDb ?? []).find((d) => d.team_id === t.id)?.divise ?? null })));
  // un colore troppo scuro su fondo scuro non si vede: lo si schiarisce quel tanto che basta
  const acceso = (c) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), luce = (0.3 * r + 0.59 * g + 0.11 * b) / 255, t = luce < 0.42 ? 0.42 - luce + 0.2 : 0;
    return '#' + [r, g, b].map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')).join(''); };
  const colori = figure.colori.map(acceso);
  // la conference di ogni squadra (solo nelle leghe che le hanno): il suo logo va nella fascia del marchio e in classifica
  const conferenzaDi = (teamId) => { const k = (righe ?? []).find((r) => r.team_id === teamId)?.conferenza; return k && NOME_CONFERENZA[k] ? { nome: NOME_CONFERENZA[k], logo: LOGO_CONFERENZA_EMBLEMA[k] } : null; };
  // la fase della partita (stagione regolare, Title Playoff, Draft Playoff): ognuna ha il suo sfondo e il suo logo
  let fase = 'regular';
  if (fx.bracket_tie_id) { const { data: sfida } = await supabase.from('bracket_ties').select('brackets(tipo)').eq('id', fx.bracket_tie_id).maybeSingle(); fase = sfida?.brackets?.tipo === 'draft' ? 'draft' : 'title'; }
  const NOME_FASE = { regular: 'Regular Season', title: 'Title Playoff', draft: 'Draft Playoff' };
  const intro = {
    fase: { nome: NOME_FASE[fase], sfondo: SFONDO_FASE_VERTICALE[fase], logo: LOGO_FASE[fase] },
    marchio: '/specialone-mark.svg', conferenze: [conferenzaDi(fx.home_team_id), conferenzaDi(fx.away_team_id)],
    figura: (tela, g, l) => figure.figura(tela, g, l, g.foto ? urlFotoGiocatore(g.foto) : null),
    squadre: due.map((t, i) => ({ nome: t.nome, sigla: siglaDi(t), stemma: stemmi[i], colore: colori[i] })),
    titolo: fx.bracket_tie_id ? 'Playoff' : `Giornata ${fx.giornata}`, sotto: lega?.nome ?? '',
    stadio: { nome: fx.campo_neutro ? 'Campo neutro' : due[0].nome_stadio || (stadio ? `Stadio ${stadio.nome.toLowerCase()}` : null), immagine: stadio?.aerea ?? null, video: stadio?.filmato ?? null },
    classifiche: fx.bracket_tie_id ? [[], []] : [classificaDi(fx.home_team_id), classificaDi(fx.away_team_id)],
    idSquadre: [fx.home_team_id, fx.away_team_id], foto: (f) => urlFotoGiocatore(f) ?? '',
  };

  const foto = {};   // id del giocatore -> indirizzo della foto: si riempie alla prima risposta, serve alla card del gol
  let primaRisposta = true;
  async function chiedi(daTm, daK) {
    const { data, error } = await supabase.rpc('partita_live_guarda', { p_fixture_id: fixtureId, p_da_tm: daTm, p_da_k: daK });
    if (error) { if (primaRisposta) messaggio('La diretta non parte', error.message); throw error; }
    if (primaRisposta) {
      primaRisposta = false;
      if (data?.stato === 'assente') messaggio('Nessuna diretta', 'Per questa partita non c’è una diretta in programma.');
      else if (data?.stato === 'attesa') messaggio('Tra poco si comincia', `Calcio d’inizio alle ${new Date(data.inizio).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.`);
    } else if (data?.stato === 'in_corso' || data?.stato === 'finita') messaggio(null);
    if (data?.stato === 'in_corso' || data?.stato === 'finita') messaggio(null);
    for (const g of data?.giocatori ?? []) if (g.foto && !foto[g.id]) { const u = urlFotoGiocatore(g.foto); if (u) foto[g.id] = u; }
    return data;
  }

  // Il replay. La partita finita si scarica una volta sola, intera; poi la pagina se la rimanda da se', con un orologio
  // suo che parte 63 secondi prima del calcio d'inizio: cosi' l'intro e la partita scorrono come in diretta. Le risposte
  // hanno la stessa forma di quelle del database (public.partita_live_guarda), quindi il resto non cambia.
  let reg = null, via = 0;
  const secondiReplay = () => (Date.now() - via) / 1000;
  async function chiediReplay(daTm, daK) {
    if (!reg) {
      const x = await chiedi(0, 0);
      if (x?.stato !== 'finita') return x;   // non e' finita: si guarda la diretta vera
      reg = x; via = Date.now() + 63000;
    }
    const T = reg.tempi, s = secondiReplay();
    // l'orario della partita rivista: quello vero (con supplementari e rigori, se ci sono stati), consegnato un tempo
    // alla volta come in diretta; le partite registrate prima non lo hanno e valgono i due tempi di sempre
    const O = Array.isArray(reg.orario) && reg.orario.length ? reg.orario : [{ da: 0, dur: T.tempo }, { da: T.tempo + T.intervallo, dur: T.tempo }];
    const totale = O[O.length - 1].da + O[O.length - 1].dur;
    const base = { inizio: new Date(via).toISOString(), ora: new Date().toISOString(), tempi: T };
    if (s < -T.orizzonte) return { ...base, stato: 'attesa', intro: 60, presentazione: reg.presentazione ?? null };
    return { ...base, stato: s >= totale ? 'finita' : 'in_corso', versione: reg.versione, giocatori: reg.giocatori, squadre: reg.squadre,
      lato: null, frasi: [], arbitro: null, prolungabile: !!reg.prolungabile, orario: O.filter((t, i) => i < 2 || s >= O[i - 1].da + O[i - 1].dur),
      pezzi: reg.pezzi.filter((z) => (z.tm > daTm || (z.tm === daTm && z.k >= daK)) && O[z.tm] && O[z.tm].da + z.k * T.pezzo <= s + T.orizzonte) };
  }

  // Gli ordini e la fotografia della partita passano dalla funzione partita-live, col gettone di chi guarda.
  async function funzione(corpo) {
    const { data, error } = await supabase.functions.invoke('partita-live', { body: { ...corpo, fixture_id: fixtureId } });
    if (!error) return data;
    // il server spiega perche' ha detto di no: il testo sta nella risposta
    try { const x = await error.context.json(); return { ok: false, errore: x.errore ?? x.error ?? 'Ordine rifiutato.' }; } catch { return { ok: false, errore: 'Il server non risponde: riprova.' }; }
  }
  // Uscendo dalla pagina (tasto «Esci dalla diretta», app chiusa) la squadra torna al secondo, se la stava guidando
  // l'allenatore: la richiesta parte anche mentre la pagina si chiude (keepalive). Se l'allenatore aveva scelto lui
  // di lasciarla al secondo non cambia niente. Rientrando, la pagina riprende la guida da sola (diretta.js).
  let gettone = null;
  supabase.auth.getSession().then(({ data }) => { gettone = data?.session?.access_token ?? null; });
  const lasciaAlSecondo = () => {
    if (rivedi || lato == null || !gettone) return;
    try { fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/partita-live`, { method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${gettone}` },
      body: JSON.stringify({ azione: 'ordina', fixture_id: fixtureId, ordine: { tipo: 'pilota', attivo: true, auto: true }, solo_se_guido: true }) }); } catch { /* niente */ }
  };
  window.addEventListener('pagehide', lasciaAlSecondo);
  // da che parte sta chi guarda (null: la partita non e' sua, niente ordini)
  const { data: io } = await supabase.auth.getUser();
  const { data: mie } = await supabase.from('teams').select('id').eq('user_id', io.user?.id ?? '').in('id', [fx.home_team_id, fx.away_team_id]);
  // chi rivede guarda e basta, anche se la partita era sua
  const lato = rivedi ? null : mie?.length ? (mie[0].id === fx.home_team_id ? 0 : 1) : null;
  if (lato == null) {
    for (const b of radice.querySelectorAll('[data-ordini="cambi"], [data-ordini="tattica"], [data-ordini="frasi"]')) b.hidden = true;
    const g = radice.querySelector('#guida'); if (g) g.hidden = true;
  }
  let frasiMie = FRASI_PROVA;
  if (lato != null) {
    const { data: proprie } = await supabase.rpc('partita_live_mie_frasi', { p_fixture_id: fixtureId });
    if (Array.isArray(proprie) && proprie.length) frasiMie = proprie;
  }
  const comandi = rivedi
    ? { lato: null, stato: () => (reg ? funzione({ azione: 'stato', rivedi_s: secondiReplay() }) : Promise.resolve(null)), ordina: () => Promise.resolve({ ok: false, errore: 'Stai rivedendo la partita.' }) }
    : { lato, stato: () => funzione({ azione: 'stato' }), ordina: (ordine) => funzione({ azione: 'ordina', ordine }),
    frase: (indice) => funzione({ azione: 'frase', ...(indice == null ? {} : { indice, ...(frasiMie[indice]?.id ? { id_frase: frasiMie[indice].id } : {}) }) }) };

  // il tifo in sottofondo, il boato a ogni gol, l'inno ai gol di casa e la sigla della competizione durante l'intro
  const suoni = { tifo: '/suoni-effetti/stadio-sottofondo-ciclo.m4a', boato: '/suoni-effetti/esultanza-gol.m4a', fischio: '/suoni-effetti/fischio.m4a', fischioLungo: '/suoni-effetti/fischio-lungo.m4a', sigla: MUSICA_FASE[fase], ...(inno ? { golCasa: inno } : {}), ...(innoOspite ? { golOspite: innoOspite } : {}) };
  // Le frasi veloci: quelle che l'allenatore ha scelto nel Prepartita (public.partita_live_mie_frasi, 17/12/2026);
  // se non arrivano restano le otto di prova (campo-live/arbitro.js). Passano dal server, che le ricontrolla.
  const sfondi = stadio ? [{ box: stadio.box, src: stadio.alto, ...(stadio.video ? { video: stadio.video } : {}), ...(stadio.sposta ? { sposta: stadio.sposta } : {}) }] : [];
  avviaDiretta(radice, squadre, stemmi, foto, sfondi, suoni, [], [], lato == null ? [] : frasiMie, { allenatori, figura: (tela, g, l, urlFoto) => figure.figura(tela, g, l, urlFoto), ricevitore: creaRicevitore(rivedi ? chiediReplay : chiedi), comandi, intro, prato: stadio ? 1 : 0, colori, divise: figure.divise, portieri: figure.portieri, busto: (tela, g, l, url) => figure.figura(tela, g, l, url), filmatoVar: 'https://media.specialonegame.com/live/var/var-1.mp4', provaVar: new URLSearchParams(location.search).get('provavar') === '1', audioAcceso: true,
    // la telecronaca a due voci (campo-live/telecronaca.js): i file stanno nel bucket pubblico «telecronaca»
    telecronaca: { base: `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/telecronaca/` } });
}

avvia().catch((e) => messaggio('La diretta non parte', String(e?.message ?? e)));
