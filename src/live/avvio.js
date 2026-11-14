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
  if (!Number.isInteger(fixtureId) || fixtureId <= 0) return messaggio('Partita non trovata', 'Manca il numero della partita.');
  const { data: sessione } = await supabase.auth.getSession();
  if (!sessione.session) return messaggio('Devi entrare nell’app', 'Apri SpecialOne, accedi e riprova.');

  const { data: fx, error: e1 } = await supabase.from('fixtures').select('id, home_team_id, away_team_id').eq('id', fixtureId).maybeSingle();
  if (e1 || !fx) return messaggio('Partita non trovata', e1?.message ?? '');
  const { data: squadreDb, error: e2 } = await supabase.from('teams').select('id, nome, sigla, stemma_url').in('id', [fx.home_team_id, fx.away_team_id]);
  if (e2 || !squadreDb || squadreDb.length < 2) return messaggio('Partita non trovata', e2?.message ?? '');
  const due = [fx.home_team_id, fx.away_team_id].map((id) => squadreDb.find((t) => t.id === id));
  const squadre = due.map((t) => ({ nome: t.nome, sigla: siglaDi(t) }));
  const stemmi = due.map((t) => stemmaDi(t.stemma_url));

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

  // Gli ordini e la fotografia della partita passano dalla funzione partita-live, col gettone di chi guarda.
  async function funzione(corpo) {
    const { data, error } = await supabase.functions.invoke('partita-live', { body: { ...corpo, fixture_id: fixtureId } });
    if (!error) return data;
    // il server spiega perche' ha detto di no: il testo sta nella risposta
    try { const x = await error.context.json(); return { ok: false, errore: x.errore ?? x.error ?? 'Ordine rifiutato.' }; } catch { return { ok: false, errore: 'Il server non risponde: riprova.' }; }
  }
  // da che parte sta chi guarda (null: la partita non e' sua, niente ordini)
  const { data: io } = await supabase.auth.getUser();
  const { data: mie } = await supabase.from('teams').select('id').eq('user_id', io.user?.id ?? '').in('id', [fx.home_team_id, fx.away_team_id]);
  const lato = mie?.length ? (mie[0].id === fx.home_team_id ? 0 : 1) : null;
  if (lato == null) {
    for (const b of radice.querySelectorAll('[data-ordini="cambi"], [data-ordini="tattica"], [data-ordini="frasi"]')) b.hidden = true;
    const g = radice.querySelector('#guida'); if (g) g.hidden = true;
  }
  const comandi = { lato, stato: () => funzione({ azione: 'stato' }), ordina: (ordine) => funzione({ azione: 'ordina', ordine }) };

  const suoni = { tifo: '/suoni-effetti/stadio-sottofondo-ciclo.m4a' };
  // Le frasi veloci: per ora le otto di prova (quattro di base e una per rarita'), uguali per tutti. Quando ci sara'
  // LootOne arriveranno dal Prepartita. Le vede solo chi le dice e la pazienza dell'arbitro la tiene la pagina: il
  // passaggio dal server (l'avversario le legge, la barra non si azzera ricaricando) e' ancora da fare.
  const frasi = [
    { nome: 'Buona partita!', verso: 'tutti', barra: -2 }, { nome: 'Bel gol.', verso: 'avversario', barra: -2 },
    { nome: 'Forza ragazzi!', verso: 'giocatori', barra: 0 }, { nome: 'Era fallo!', verso: 'arbitro', barra: 5 },
    { nome: 'Arbitro, sei cieco?', verso: 'arbitro', barra: 11, rarita: 'comune' }, { nome: 'Venduto!', verso: 'arbitro', barra: 17, rarita: 'rara' },
    { nome: 'Cazzo fischi?!', verso: 'arbitro', barra: 20, rarita: 'ultimate' }, { nome: 'Fischia sto cazzo!', verso: 'arbitro', barra: 26, rarita: 'special' },
  ];
  avviaDiretta(radice, squadre, stemmi, foto, [], suoni, [], [], lato == null ? [] : frasi, { ricevitore: creaRicevitore(chiedi), comandi });
  document.getElementById('suoni').hidden = false;
}

avvia().catch((e) => messaggio('La diretta non parte', String(e?.message ?? e)));
