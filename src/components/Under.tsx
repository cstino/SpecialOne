import { useCallback, useEffect, useMemo, useState } from 'react'
import { MACRO_COLORE, MACRO_LABEL, macroRuolo, type MacroRuolo, ruoloIt } from '../lib/ruoli'
import { supabase } from '../lib/supabase'
import { urlFotoGiocatore } from '../lib/fotoGiocatore'
import { useSeasonData } from '../lib/useSeasonData'
import { formatCountdown, oraServerAdesso, useOraCorrente } from '../lib/countdown'
import type { Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { PopupSpiegazione } from './PopupSpiegazione'
import { useFaseMercato, ETICHETTA_GIOCATORI_CHIUSO } from '../lib/faseMercato'

type Props = { membership: Membership; onNavigate: (view: GameView) => void }

type Prospetto = { id: number; nome: string; posizioni: string[]; overall: number; eta: number; foto_firmata?: string; potenziale_min?: number; potenziale_max?: number }
type Asta = { id: number; player_id: number; giorno: string; stato: 'aperta' | 'assegnata' | 'deserta'; vincitore_team_id: number | null; ingaggio_finale: number | null }
type Offerta = { id: number; auction_id: number; team_id: number; ingaggio_offerto: number }

function milioni(euro: number) { return `${(euro / 1_000_000).toFixed(1).replace('.', ',')} M€` }

// Sull'ora del server, non su quella del telefono: un dispositivo
// sfasato mostrava il modulo di offerta fuori orario (per poi vedersela
// rifiutare dalla RPC) o lo nascondeva quando il mercato era aperto.
function minutiDalMezzanotteRoma() {
  const [ore, minuti] = new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(oraServerAdesso())).split(':').map(Number)
  return ore * 60 + minuti
}
function mercatoAperto() {
  const ora = minutiDalMezzanotteRoma()
  return ora >= 21 * 60 + 30 || ora < 19 * 60
}

export function Under({ membership, onNavigate }: Props) {
  const league = membership.league!
  const faseMercato = useFaseMercato(league.id)
  const dati = useSeasonData(membership)
  const adesso = useOraCorrente()
  const [aste, setAste] = useState<Asta[]>([])
  const [prospetti, setProspetti] = useState<Map<number, Prospetto>>(new Map())
  const [mieOfferte, setMieOfferte] = useState<Map<number, number>>(new Map())
  const [caricamento, setCaricamento] = useState(true)
  const [bozza, setBozza] = useState<Record<number, string>>({})
  const [inCorso, setInCorso] = useState(false)
  const [azioneInCorso, setAzioneInCorso] = useState<number | null>(null)
  const [esito, setEsito] = useState<string | null>(null)
  // Ragazzi rilasciati da un vivaio (16/12/2026): tornano all'asta ogni giorno; chi li ha rilasciati non puo' offrire.
  const [rilasciati, setRilasciati] = useState<Map<number, { teamId: number; eta: number | null }>>(new Map())

  const carica = useCallback(async () => {
    const [asteResult, offerteResult, rilasciatiResult] = await Promise.all([
      supabase.from('under_auctions').select('id, player_id, giorno, stato, vincitore_team_id, ingaggio_finale')
        .eq('league_id', league.id).order('id', { ascending: false }).limit(60),
      supabase.from('under_bids').select('id, auction_id, team_id, ingaggio_offerto').eq('team_id', membership.id),
      supabase.from('vivaio_rilasciati').select('player_id, team_id, eta:prospetto->eta_corrente').eq('league_id', league.id),
    ])
    setRilasciati(new Map(((rilasciatiResult.data ?? []) as Array<{ player_id: number; team_id: number; eta: number | null }>)
      .map((r) => [r.player_id, { teamId: r.team_id, eta: r.eta }])))
    const righeAste = (asteResult.data ?? []) as Asta[]
    setAste(righeAste)
    setMieOfferte(new Map((offerteResult.data ?? []).map((o: Offerta) => [o.auction_id, o.ingaggio_offerto])))
    const playerIds = [...new Set(righeAste.map((a) => a.player_id))]
    if (playerIds.length) {
      // Il potenziale vero non viene mai richiesto al client: la fascia
      // (non centrata sul valore vero) arriva gia' pronta dal server, in
      // base al livello VIVAIO della TUA squadra — non sei ancora
      // proprietario del prospetto, ma la tua scouting conta comunque.
      const [giocatoriResult, fasceResult] = await Promise.all([
        supabase.from('players').select('id, nome, posizioni, overall, eta, foto_url').in('id', playerIds),
        supabase.rpc('fascia_potenziale_giocatori', { p_player_ids: playerIds, p_team_id: membership.id }),
      ])
      const giocatori = giocatoriResult.data
      const fasciaPerId = new Map<number, { player_id: number; potenziale_min: number; potenziale_max: number }>(
        (fasceResult.data ?? []).map((f: { player_id: number; potenziale_min: number; potenziale_max: number }) => [f.player_id, f]))
      // Foto in prestito da un giocatore vero (private.genera_prospetto_vivaio):
      // stesso schema di firma usato per gli svincolati in Mercato.tsx.
      const fotoPerId = new Map(await Promise.all(
        (giocatori ?? []).filter((g) => g.foto_url).map(async (g) => {
          return [g.id, urlFotoGiocatore(g.foto_url)] as const
        })
      ))
      setProspetti(new Map((giocatori ?? []).map((g) => [g.id, {
        ...g,
        foto_firmata: fotoPerId.get(g.id),
        potenziale_min: fasciaPerId.get(g.id)?.potenziale_min,
        potenziale_max: fasciaPerId.get(g.id)?.potenziale_max,
      }])))
    }
    setCaricamento(false)
  }, [league.id, membership.id])

  useEffect(() => { void carica() }, [carica])

  const ultimaPartitaIl = useMemo(() => dati.matches.reduce<number | null>((ultima, partita) => {
    const istante = new Date(partita.simulata_il).getTime()
    return ultima == null || istante > ultima ? istante : ultima
  }, null), [dati.matches])
  const prossimaPartitaIl = dati.fixtures.filter((f) => f.stato === 'programmata')
    .reduce<number | null>((prossima, f) => {
      const istante = new Date(f.data_sim).getTime()
      return prossima == null || istante < prossima ? istante : prossima
    }, null)
  const cicloDinamico = ultimaPartitaIl != null && prossimaPartitaIl != null
  const aperturaMercatoIl = ultimaPartitaIl == null ? null : ultimaPartitaIl + 30 * 60 * 1000
  const chiusuraMercatoIl = prossimaPartitaIl == null ? null : prossimaPartitaIl - 2 * 60 * 60 * 1000
  const mercatoDinamicoAperto = cicloDinamico && aperturaMercatoIl != null && chiusuraMercatoIl != null
    && adesso >= aperturaMercatoIl && adesso < chiusuraMercatoIl
  const chiusoPerFase = faseMercato?.giocatoriChiuso ?? false   // playoff, fine stagione, off-season
  const aperto = !chiusoPerFase && (cicloDinamico ? mercatoDinamicoAperto : mercatoAperto())
  const etichetta = chiusoPerFase ? ETICHETTA_GIOCATORI_CHIUSO : cicloDinamico
    ? aperto ? `Mercato aperto · chiude tra ${formatCountdown(Math.max(0, (chiusuraMercatoIl ?? adesso) - adesso))}`
      : `Mercato chiuso · apre tra ${formatCountdown(Math.max(0, (aperturaMercatoIl ?? adesso) - adesso))}`
    : aperto ? 'Mercato aperto · chiude alle 19:00' : 'Mercato chiuso · apre alle 21:30'

  const giornoAste = aste[0]?.giorno ?? null
  const asteDelGiorno = aste.filter((a) => a.giorno === giornoAste && a.stato === 'aperta')
  const archivio = aste.filter((a) => a.stato !== 'aperta' || a.giorno !== giornoAste)

  async function offri(a: Asta) {
    const grezzo = bozza[a.id] ?? ''
    const valore = Math.round(Number(grezzo.replace(',', '.')) * 1_000_000)
    if (!grezzo || Number.isNaN(valore)) { setEsito('Ingaggio non valido.'); return }
    setAzioneInCorso(a.id); setInCorso(true); setEsito(null)
    const { error } = await supabase.rpc('offri_per_under', { p_auction_id: a.id, p_ingaggio: valore })
    setAzioneInCorso(null); setInCorso(false)
    if (error) { setEsito(error.message); return }
    setEsito('Offerta registrata. Si apre alle 19:00.')
    setBozza((b) => ({ ...b, [a.id]: '' }))
    await carica()
  }

  async function ritira(a: Asta) {
    setAzioneInCorso(a.id); setInCorso(true); setEsito(null)
    const { error } = await supabase.rpc('ritira_offerta_under', { p_auction_id: a.id })
    setAzioneInCorso(null); setInCorso(false)
    if (error) { setEsito(error.message); return }
    await carica()
  }

  return <main className="app-shell season-shell">
    <GameNav league={league} active="under" onNavigate={onNavigate} />
    <header className="topbar season-topbar">
      <div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div>
      <span>Mercato UNDER</span>
    </header>

    <div className="season-page season-page--narrow">
      <PopupSpiegazione userId={membership.user_id} hintKey="mercato-under-v3" titolo="Come funziona il mercato UNDER">
        <p>Giovani promesse di 15 anni per il vivaio, generate ogni giorno. L'overall che vedi è quello vero, il potenziale invece è una fascia: l'incertezza si stringe salendo di livello nel ramo VIVAIO di Gestione risorse, fino a diventare un valore esatto.</p>
        <p>È un'asta a busta chiusa come quella degli svincolati, ma un giovane preso qui va nel vivaio, non in rosa: <strong>non conta</strong> nel limite di 21-30 giocatori e l'ingaggio minimo è di soli 0,1 M€. Quanti ne puoi tenere dipende dagli slot vivaio. Ogni prospetto ha tante giornate quante ne ha la stagione regolare per essere promosso in prima squadra, poi torna sul mercato. Come gli svincolati, questo mercato è chiuso durante i playoff e l'off-season.</p>
      </PopupSpiegazione>
      <section className="season-title-row">
        <div>
          <p className="kicker">{league.nome}</p>
          <h1>Mercato UNDER.</h1>
        </div>
        <span className={`mercato-finestra ${aperto ? 'e-aperto' : ''}`}>{etichetta}</span>
      </section>

      {esito && <p className={`notice ${esito.startsWith('Offerta registrata') ? 'notice--success' : 'notice--error'}`}>{esito}</p>}

      {caricamento ? <p className="season-empty">Carico il mercato UNDER…</p>
        : asteDelGiorno.length === 0 ? <p className="season-empty">Nessuna estrazione ancora oggi.</p>
        : <div className="free-agent-lista">
            {asteDelGiorno.map((a) => {
              const g = prospetti.get(a.player_id)
              const macro: MacroRuolo = macroRuolo(g?.posizioni ?? [])
              const mia = mieOfferte.get(a.id)
              const ril = rilasciati.get(a.player_id)
              const mioRilascio = ril?.teamId === membership.id
              const daChi = ril ? dati.teams.find((t) => t.id === ril.teamId)?.nome : undefined
              return <article className="free-agent-card is-compact" key={a.id}>
                <div className="free-agent-card__portrait">
                  {g?.foto_firmata ? <img src={g.foto_firmata} alt="" loading="lazy" /> : <span aria-hidden="true">{g?.nome.charAt(0) ?? '?'}</span>}
                  <b>{g?.overall ?? '—'}</b>
                </div>
                <div className="free-agent-card__body">
                  <header><span className={`role-pill role-pill--${macro.toLowerCase()}`} style={{ background: MACRO_COLORE[macro] }}>{g?.posizioni?.[0] ? ruoloIt(g.posizioni[0]) : '—'}</span><small>{MACRO_LABEL[macro]}</small></header>
                  <strong>{g?.nome ?? `#${a.player_id}`}</strong>
                  {ril && <small className="under-rilasciato">{mioRilascio ? 'Rilasciato da te' : `Rilasciato da ${daChi ?? 'un\'altra squadra'}`}</small>}
                  <p>{ril?.eta ?? 15} anni · potenziale {g == null || g.potenziale_min == null ? 'in valutazione'
                    : g.potenziale_min === g.potenziale_max ? g.potenziale_min : `${g.potenziale_min}-${g.potenziale_max}`}</p>
                  <footer><em>Ingaggio minimo 0,1 M€</em></footer>
                </div>
                {mioRilascio ? <div className="free-agent-card__bid is-mercato-chiuso">
                  <small>Non puoi fare offerte per lui: puoi richiamarlo dal tuo vivaio.</small>
                </div> : <div className={`free-agent-card__bid${!aperto ? ' is-mercato-chiuso' : ''}`}>
                  <input type="text" inputMode="decimal" disabled={!aperto}
                    placeholder={mia ? (mia / 1_000_000).toFixed(1).replace('.', ',') : 'M€'}
                    value={bozza[a.id] ?? ''}
                    onChange={(e) => setBozza({ ...bozza, [a.id]: e.target.value })} />
                  <div className="free-agent-card__bid-azioni">
                    <button className="button button--secondary" type="button" disabled={inCorso || !aperto} onClick={() => void offri(a)}>
                      {azioneInCorso === a.id ? 'Invio…' : !aperto ? 'Chiuso' : mia ? 'Modifica' : 'Offri'}
                    </button>
                    {mia !== undefined && <button className="button button--danger-ghost" type="button" disabled={inCorso || !aperto} onClick={() => void ritira(a)}>Ritira</button>}
                  </div>
                  {mia && <small>Hai offerto {milioni(mia)}</small>}
                </div>}
              </article>
            })}
          </div>}

      {archivio.length > 0 && <section className="mercato-blocco">
        <div className="sezione-testa"><div><p className="kicker">Archivio</p><h2>Estrazioni precedenti</h2></div></div>
        <ul className="mercato-aste">
          {archivio.slice(0, 20).map((a) => {
            const g = prospetti.get(a.player_id)
            return <li key={a.id} className="e-chiusa">
              <b>{g?.overall ?? '—'}</b>
              <span><strong>{g?.nome ?? `#${a.player_id}`}</strong><small>{a.giorno}</small></span>
              <em className={a.stato === 'assegnata' ? 'e-presa' : ''}>
                {a.stato === 'assegnata' ? `${a.vincitore_team_id != null ? `${dati.teamById.get(a.vincitore_team_id)?.nome ?? 'Una squadra'}${a.vincitore_team_id === membership.id ? ' (tu)' : ''}` : 'Assegnato'} · ${milioni(a.ingaggio_finale ?? 0)}` : a.stato === 'deserta' ? 'Deserta' : 'Aperta'}
              </em>
            </li>
          })}
        </ul>
      </section>}
    </div>
  </main>
}
