import { useEffect, useMemo, useState } from 'react'
import { useSeasonData } from '../lib/useSeasonData'
import { formatCountdown, useOraCorrente } from '../lib/countdown'
import { LOGO_FASE, SFONDO_FASE, useFaseSquadraStato, type FaseSquadra } from '../lib/faseSquadra'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { Crest } from './Crest'
import { FixtureScore, Forma, formaPerSquadra, formatMatchDate, SeasonState, TeamLabel, TitoloAdattivo } from './SeasonUI'
import { LeagueNews } from './LeagueNews'
import { SocialCard } from './SocialOne'
import { InfoProssimaPartita } from './InfoProssimaPartita'
import { useRivalitaMie } from '../lib/useRivalita'
import { useLivelliStadio } from '../lib/stadio'
import { DraftLive } from './DraftLive'
import { ElencoLive, useElencoLive, type Voce } from './PartitaLive'
import { useImmaginiPronte } from '../lib/useImmaginiPronte'
import { stemmaPresetDaValore } from '../lib/teamCrests'
import { VettaConferenze } from './VettaConferenze'

type Props = { membership: Membership; onNavigate: (view: GameView) => void; revealedMatchIds: Set<number>; onPartitaVista: (matchId: number) => void; onOpenMatch: (matchId: number) => void; onRevealMatch: (matchId: number) => void; onOpenTeam: (teamId: number) => void }

const ACCENT_FASE: Record<FaseSquadra, string> = { regular: '#2fd07e', title: '#4d7bff', draft: '#f2954a' }
const LABEL_FASE: Record<FaseSquadra, string> = { regular: 'Stagione regolare', title: 'Title Playoff', draft: 'Draft Playoff' }

export function SeasonOverview({ membership, onNavigate, revealedMatchIds, onOpenMatch, onRevealMatch, onOpenTeam, onPartitaVista }: Props) {
  const league = membership.league as League
  const data = useSeasonData(membership)
  const adesso = useOraCorrente()
  const forma = useMemo(() => formaPerSquadra(data.fixtures, data.matchByFixture), [data.fixtures, data.matchByFixture])
  const { fase, concluso: tabelloneConcluso, vinto: tabelloneVinto } = useFaseSquadraStato(league.id, membership.id, data.season?.id)
  const miaSquadra = data.teamById.get(membership.id)
  const rivalita = useRivalitaMie(league.id, membership.id, Boolean(league.conferenze_stampa))
  const livelliStadio = useLivelliStadio(league.id, league.stadio_attivo)
  const miaClassifica = data.standings.find((riga) => riga.team_id === membership.id)
  // Con le conferenze «La vetta» mostra le due classifiche, a rotazione; senza, le prime quattro come sempre.
  const conConferenze = data.standings.some((riga) => riga.conferenza)
  const ultimaPartita = data.lastFixture ? data.matchByFixture.get(data.lastFixture.id) : undefined
  const revealAttivo = Boolean(data.lastFixture && data.lastFixture.giornata >= (league.reveal_dalla_giornata ?? 1))
  const ultimaVista = !revealAttivo || Boolean(ultimaPartita && revealedMatchIds.has(ultimaPartita.id))
  const millisecondiAllaPartita = data.nextFixture ? Math.max(0, new Date(data.nextFixture.data_sim).getTime() - adesso) : 0
  // la scheda della live ha qualcosa da mostrare (lo dice ElencoLive)
  // La pagina compare solo quando e' completa. Oltre ai dati della stagione aspetta l'elenco delle partite live (che
  // decide se in cima c'e' «La tua partita» o «Ultima partita») e le immagini che stanno in alto: sfondo e logo della
  // fase, stemmi. Senza, la pagina si apriva e nei decimi successivi cambiava sotto gli occhi.
  const conLive = Boolean(league.partita_live && league.stato === 'stagione')
  const elencoLive = useElencoLive(league.id, conLive)
  const miaLive = (elencoLive.voci ?? []).filter((v) => v.casa === membership.id || v.ospite === membership.id)
  // Se l'ultima partita giocata non ha la sua live (15/12/2026: il Mac era spento all'ora del via e la giornata e'
  // stata simulata al riavvio, senza diretta), la scheda mostrerebbe la live della giornata prima. Al suo posto va
  // l'ultima partita vera, con lo stesso aspetto e il tasto della live bloccato (richiesta del committente).
  const senzaLive = useMemo(() => {
    const f = data.lastFixture, m = ultimaPartita
    if (!conLive || !f || !m || !elencoLive.voci) return null
    if (elencoLive.voci.some((v) => v.fixture_id === f.id || ((v.casa === membership.id || v.ospite === membership.id) && v.stato !== 'finita'))) return null
    const voce: Voce = { fixture_id: f.id, giornata: f.giornata, casa: f.home_team_id, ospite: f.away_team_id, inizio: f.data_sim, stato: 'finita', gol: [m.gol_home, m.gol_away], senzaLive: true }
    return { voce, matchId: m.id }
  }, [conLive, data.lastFixture, ultimaPartita, elencoLive.voci, membership.id])
  const liveInVista = conLive && (miaLive.length > 0 || senzaLive != null)
  const stemmaDi = (id: number | null | undefined) => (id == null ? null : data.crestUrlByTeamId.get(id) ?? stemmaPresetDaValore(data.teamById.get(id)?.stemma_url ?? null)?.src ?? null)
  const inAlto = [SFONDO_FASE[fase], LOGO_FASE[fase], stemmaDi(membership.id), ...miaLive.flatMap((v) => [stemmaDi(v.casa), stemmaDi(v.ospite)]),
    stemmaDi(data.nextFixture?.home_team_id), stemmaDi(data.nextFixture?.away_team_id)].filter((x): x is string => !!x)
  const datiPronti = !data.loading && !data.error && elencoLive.pronto
  const immaginiPronte = useImmaginiPronte(inAlto, datiPronti)
  // una volta comparsa, la pagina non torna piu' in attesa: se cambiano gli indirizzi delle immagini in alto (gli
  // stemmi caricati hanno indirizzi a tempo) si aggiornano sul posto, senza smontare la scheda della live
  const [comparsa, setComparsa] = useState(false)
  useEffect(() => { if (datiPronti && immaginiPronte) setComparsa(true) }, [datiPronti, immaginiPronte])
  const pronta = datiPronti && (immaginiPronte || comparsa)
  const apriUltimaPartita = () => {
    if (!ultimaPartita) return
    if (ultimaVista) onOpenMatch(ultimaPartita.id)
    else onRevealMatch(ultimaPartita.id)
  }

  return <main className="app-shell season-shell">
    <GameNav league={league} active="overview" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>Stagione {league.stagione_corrente}</span></header>
    <SeasonState loading={!pronta && !data.error} error={data.error} onRetry={data.reload} />
    {pronta && <>
      {/* Eroe a piena larghezza, come una copertina editoriale: l'immagine
          tocca i bordi, il testo poggia in basso su un velo scuro, una
          sola striscia di colore (per fase) fa da unica decorazione. */}
      <section
        className="overview-hero relative isolate flex w-full items-end overflow-hidden bg-cover bg-center"
        style={{ backgroundImage: `url(${SFONDO_FASE[fase]})` }}
      >
        <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-black/10 via-black/45 to-black/95" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]" style={{ background: ACCENT_FASE[fase], boxShadow: `0 0 20px 1px ${ACCENT_FASE[fase]}99` }} />

        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-5 pb-7 pt-8 md:flex-row md:items-end md:justify-between md:px-8 md:pb-9">
          <div className="min-w-0">
            <img src={LOGO_FASE[fase]} alt={LABEL_FASE[fase]} className="mt-4 h-9 w-auto md:h-11" />
            <div className="mt-2 flex min-w-0 items-center gap-5">
              <Crest value={miaSquadra?.stemma_url ?? null} stelle={miaSquadra?.titoli_title} imageUrl={data.crestUrlByTeamId.get(membership.id)} size="large" />
              <div className="min-w-0 flex-1">
                <TitoloAdattivo
                  testo={miaSquadra?.nome ?? 'La tua squadra'}
                  className="font-display leading-none tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,.5)]"
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="flex items-baseline gap-1">
                <b className="font-display text-2xl font-extrabold tabular-nums text-white">{ultimaVista ? miaClassifica?.posizione ?? '—' : '?'}</b>
                {ultimaVista && <sup className="text-[.6rem] font-bold text-white/50">ª</sup>}
                <small className="ml-1 text-[.62rem] font-extrabold uppercase tracking-[.1em] text-white/50">posizione</small>
              </span>
              <span className="flex items-baseline gap-1">
                <b className="font-display text-2xl font-extrabold tabular-nums text-white">{ultimaVista ? miaClassifica?.punti ?? 0 : '?'}</b>
                <small className="ml-1 text-[.62rem] font-extrabold uppercase tracking-[.1em] text-white/50">punti</small>
              </span>
              <Forma esiti={forma.get(membership.id)} nascondiUltimo={!ultimaVista} />
            </div>
          </div>

          {fase === 'regular'
            ? <div className="flex shrink-0 items-center gap-3 self-start rounded-full border border-white/15 bg-black/30 py-2 pl-4 pr-2 backdrop-blur-sm md:self-auto">
                <span className="text-[.6rem] font-extrabold uppercase tracking-[.14em] text-white/55">Giornata</span>
                <span className="font-display text-xl font-extrabold text-white">{data.currentGiornata}</span>
                <span className="text-[.7rem] font-semibold text-white/45">di {data.giornateStagione}</span>
              </div>
            : <div className="flex shrink-0 items-center self-start rounded-full border border-white/15 bg-black/30 px-4 py-2 backdrop-blur-sm md:self-auto">
                {/* Fuori dalla stagione regolare la numerazione delle giornate
                    non e' piu' un dato utile da mostrare qui: le partite di
                    tabellone continuano a incrementarla oltre giornate_totali
                    (docs/decisioni-draft-picks.md), producendo cose come
                    "17 di 14". Meglio lo stato del tabellone di questa squadra. */}
                <span className="text-[.68rem] font-extrabold uppercase tracking-[.1em] text-white">{!tabelloneConcluso ? `${LABEL_FASE[fase]} in corso` : tabelloneVinto ? (fase === 'title' ? 'Campione' : 'Prima scelta conquistata') : `${LABEL_FASE[fase]} concluso`}</span>
              </div>}
        </div>
      </section>

      {/* Sotto la copertina, lo stile broadcast (2 ottobre 2026): schede in
          vetro nel colore della fase, titoli a linguetta inclinata, risultati
          come un tabellone. La copertina sopra resta com'era. */}
      <div className={`dashboard-broadcast formazione-broadcast formazione-broadcast--${fase} mx-auto flex w-full max-w-[1180px] flex-col gap-7 px-4 py-8 md:px-8 md:py-12`}>
        {/* Primo in colonna mentre e' in corso: un draft in diretta dura una
            ventina di minuti e non deve stare sotto la classifica. Il
            componente si nasconde da solo quando non c'e' niente da vedere. */}
        <DraftLive
          leagueId={league.id}
          teamById={data.teamById}
          crestUrlByTeamId={data.crestUrlByTeamId}
          mioTeamId={membership.id}
          onNavigate={onNavigate}
        />

        {/* Dove la lega ha la partita live, qui c'e' la propria partita: prima del via ci si entra, durante la si
            guarda, dopo si sceglie come riviverla (live intera, cronaca veloce, statistiche). Prende il posto
            della scheda «Ultima partita», che resta dove la live non c'e' o non ha niente da mostrare. */}
        {/* Dove la lega ha la partita live, qui c'e' la propria partita: prima del via ci si entra, durante la si
            guarda, dopo si sceglie come riviverla. L'elenco e' gia' caricato (vedi sopra): la scheda nasce completa. */}
        {liveInVista && <section className="dash-sezione">
          <header className="dash-testa"><h2 className="dash-linguetta">La tua partita</h2></header>
          <div className="live-pagina"><ElencoLive membership={membership} dati={data} soloMia elenco={elencoLive} senzaLive={senzaLive} onCronaca={onRevealMatch} onStatistiche={onOpenMatch} visti={revealedMatchIds} onVista={onPartitaVista} /></div>
        </section>}

        {!liveInVista && data.lastFixture && ultimaPartita && (
          <section className="dash-sezione">
            <header className="dash-testa">
              <h2 className="dash-linguetta">Ultima partita</h2>
              <span className="dash-sotto">Giornata {data.lastFixture.giornata}</span>
            </header>
            {/* La carta intera apre la partita, i nomi delle squadre aprono la squadra. Un bottone non puo' contenerne
                altri (HTML non valido, e sul telefono il tocco puo' finire al bottone sbagliato): il bottone della
                partita copre la carta da sotto, quelli delle squadre stanno sopra. */}
            <div className="dash-card dash-partita dash-card--cliccabile">
              <button type="button" onClick={apriUltimaPartita} className="dash-card__apri" aria-label={ultimaVista ? 'Rapporto partita' : 'Guarda la partita'} />
              <div className="overview-fixture-teams dash-partita__squadre">
                <TeamLabel team={data.teamById.get(data.lastFixture.home_team_id)} imageUrl={data.crestUrlByTeamId.get(data.lastFixture.home_team_id)} onClick={() => onOpenTeam(data.lastFixture!.home_team_id)} />
                <FixtureScore fixture={data.lastFixture} match={ultimaPartita} reveal={!ultimaVista} />
                <TeamLabel team={data.teamById.get(data.lastFixture.away_team_id)} imageUrl={data.crestUrlByTeamId.get(data.lastFixture.away_team_id)} reversed onClick={() => onOpenTeam(data.lastFixture!.away_team_id)} />
              </div>
              <span className="dash-partita__azione" aria-hidden="true">{ultimaVista ? 'Rapporto partita' : 'Guarda la partita'} ›</span>
            </div>
          </section>
        )}

        <section className="dash-sezione">
          <header className="dash-testa">
            <h2 className="dash-linguetta">Prossima partita</h2>
            {data.nextFixture && <span className="dash-sotto">G{data.nextFixture.giornata}</span>}
          </header>
          <article className="dash-card dash-partita">
            <div className="dash-partita__quando">
              <strong>{data.nextFixture ? formatMatchDate(data.nextFixture.data_sim) : 'Calendario concluso'}</strong>
              {data.nextFixture && <span className="dash-countdown"><i aria-hidden="true" />{formatCountdown(millisecondiAllaPartita)}</span>}
            </div>
            {data.nextFixture ? (
              <div className="overview-fixture-teams dash-partita__squadre">
                <TeamLabel team={data.teamById.get(data.nextFixture.home_team_id)} imageUrl={data.crestUrlByTeamId.get(data.nextFixture.home_team_id)} onClick={() => onOpenTeam(data.nextFixture!.home_team_id)} />
                <FixtureScore fixture={data.nextFixture} match={data.matchByFixture.get(data.nextFixture.id)} />
                <TeamLabel team={data.teamById.get(data.nextFixture.away_team_id)} imageUrl={data.crestUrlByTeamId.get(data.nextFixture.away_team_id)} reversed onClick={() => onOpenTeam(data.nextFixture!.away_team_id)} />
              </div>
            ) : <p className="dash-vuoto">Non ci sono altre partite programmate.</p>}
            {league.conferenze_stampa && data.nextFixture && <InfoProssimaPartita fixture={data.nextFixture} miaSquadraId={membership.id} teamById={data.teamById} rivalita={rivalita} livelliStadio={livelliStadio} stadioAttivo={league.stadio_attivo} />}
            <div className="dash-azioni">
              <button className="overview-cta-button dash-cta" type="button" onClick={() => onNavigate('squad')}>Prepara formazione</button>
              <button className="dash-link" type="button" onClick={() => onNavigate('matches')}>Calendario ›</button>
            </div>
          </article>
        </section>

        {league.conferenze_stampa
          ? <SocialCard membership={membership} onNavigate={onNavigate} revealedMatchIds={revealedMatchIds} onRevealMatch={onRevealMatch} />
          : <LeagueNews leagueId={league.id} fixtures={data.fixtures} matches={data.matches} standings={data.standings} teamById={data.teamById} crestUrlByTeamId={data.crestUrlByTeamId} onOpenMatch={onOpenMatch} onOpenTeam={onOpenTeam} />}

        <section className="dash-sezione">
          <header className="dash-testa">
            <h2 className="dash-linguetta">La vetta</h2>
            <button className="dash-link" type="button" onClick={() => onNavigate('table')}>Classifica ›</button>
          </header>
          {conConferenze
            ? <VettaConferenze standings={data.standings} miaConferenza={(miaClassifica?.conferenza as 'est' | 'ovest' | null | undefined) ?? null} miaSquadraId={membership.id} teamById={data.teamById} crestUrlByTeamId={data.crestUrlByTeamId} onOpenTeam={onOpenTeam} />
            : <ol className="dash-vetta">
            {data.standings.slice(0, 4).map((standing, index) => (
              <li key={standing.team_id} className={standing.team_id === membership.id ? 'is-mia' : undefined} style={{ ['--i' as string]: index + 1 }}>
                <b className="dash-vetta__pos">{standing.posizione ?? index + 1}</b>
                <div className="dash-vetta__squadra"><TeamLabel team={data.teamById.get(standing.team_id)} imageUrl={data.crestUrlByTeamId.get(standing.team_id)} onClick={() => onOpenTeam(standing.team_id)} /></div>
                <strong className="dash-vetta__punti">{standing.punti}<small>pt</small></strong>
              </li>
            ))}
          </ol>}
        </section>
      </div>
    </>}
  </main>
}
