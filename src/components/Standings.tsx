import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { urlFotoGiocatore } from '../lib/fotoGiocatore'
import { cognome } from '../lib/nomi'
import { useSeasonData } from '../lib/useSeasonData'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { Forma, formaPerSquadra, SeasonState, TeamLabel } from './SeasonUI'
import { Crest } from './Crest'
import { ConferenceBadge } from './ConferenceBadge'
import { FiltroConferenza, type FiltroConf } from './FiltroConferenza'
import type { Conferenza } from '../lib/conferenze'
import { PopupSpiegazione } from './PopupSpiegazione'
import { UnderlineTabs } from './ui/underline-tabs'

type Props = { membership: Membership; onNavigate: (view: GameView) => void; onOpenTeam: (teamId: number) => void; revealedMatchIds?: Set<number> }

type RigaClassificaGiocatori = {
  playerInstanceId: number
  nome: string
  foto?: string
  teamId: number
  gol: number
  assist: number
}
type RigaStatGiocatore = { player_instance_id: number; team_id: number; gol: number; assist: number }

const SCHEDE = ['classifica', 'marcatori', 'assistman'] as const
type Scheda = typeof SCHEDE[number]
const ETICHETTE_SCHEDA: Record<Scheda, string> = { classifica: 'Classifica', marcatori: 'Marcatori', assistman: 'Assist' }

export function Standings({ membership, onNavigate, onOpenTeam, revealedMatchIds }: Props) {
  const league = membership.league as League
  const data = useSeasonData(membership)
  // Niente spoiler con la partita live (Season 4): l'intro della partita non si apre piu' da sola entrando nella
  // lega, quindi qui si puo' arrivare senza aver visto la propria ultima partita. La classifica la svelerebbe:
  // resta coperta finche' non la si e' vista, o finche' l'allenatore sceglie di vederla lo stesso.
  const ultima = data.lastFixture ? data.matchByFixture.get(data.lastFixture.id) : undefined
  const [scoperta, setScoperta] = useState(false)
  const recente = data.lastFixture ? Date.now() - new Date(data.lastFixture.data_sim).getTime() < 36 * 3600 * 1000 : false
  const coperta = Boolean(league.partita_live && revealedMatchIds && ultima && recente && !revealedMatchIds.has(ultima.id) && !scoperta)
  const forma = useMemo(() => formaPerSquadra(data.fixtures, data.matchByFixture), [data.fixtures, data.matchByFixture])

  const [scheda, setScheda] = useState<Scheda>('classifica')
  // Conferenze: la classifica e' una per East e una per West; si apre quella della propria squadra.
  const conferenze = data.standings.some((riga) => riga.conferenza)
  const venti = !conferenze && data.standings.length === 20
  const miaConferenza = data.standings.find((riga) => riga.team_id === membership.id)?.conferenza as Conferenza | null | undefined
  const [conferenzaScelta, setConferenzaScelta] = useState<Conferenza | null>(null)
  const conferenzaVista: Conferenza = conferenzaScelta ?? miaConferenza ?? 'est'
  const righeClassifica = conferenze ? data.standings.filter((riga) => riga.conferenza === conferenzaVista) : data.standings
  const squadreConference = righeClassifica.length
  const [filtroGiocatori, setFiltroGiocatori] = useState<FiltroConf>('tutte')
  const confDiSquadra = useMemo(() => new Map(data.standings.filter((r) => r.conferenza).map((r) => [r.team_id, r.conferenza as Conferenza])), [data.standings])
  const [righeGiocatori, setRigheGiocatori] = useState<RigaClassificaGiocatori[]>([])
  const [caricoGiocatori, setCaricoGiocatori] = useState(true)

  useEffect(() => {
    let attivo = true
    async function carica() {
      setCaricoGiocatori(true)
      // L'aggregazione avviene nel database sulla stagione corrente: non
      // dipende dal caricamento asincrono di fixture e match nel browser.
      const { data: righeStat, error } = await supabase
        .rpc('classifica_giocatori_stagione', { p_league_id: league.id })
      if (error || !attivo) { if (attivo) setCaricoGiocatori(false); return }

      const aggregati = new Map<number, { teamId: number; gol: number; assist: number }>()
      for (const riga of (righeStat ?? []) as RigaStatGiocatore[]) {
        const voce = aggregati.get(riga.player_instance_id) ?? { teamId: riga.team_id, gol: 0, assist: 0 }
        voce.gol += riga.gol
        voce.assist += riga.assist
        aggregati.set(riga.player_instance_id, voce)
      }

      const instanceIds = [...aggregati.keys()]
      const { data: istanze } = instanceIds.length
        ? await supabase.from('player_instances').select('id, players(nome, foto_url)').in('id', instanceIds)
        : { data: [] }
      if (!attivo) return

      const anagrafica = new Map((istanze ?? []).map((riga) => [riga.id, riga.players as unknown as { nome: string; foto_url: string | null } | null]))
      const fotoFirmate = await Promise.all((istanze ?? [])
        .filter((riga) => (anagrafica.get(riga.id))?.foto_url)
        .map(async (riga) => {
          const path = anagrafica.get(riga.id)!.foto_url!
          if (path.startsWith('http')) return [riga.id, path] as const
          return [riga.id, urlFotoGiocatore(path)] as const
        }))
      if (!attivo) return
      const fotoPerId = new Map(fotoFirmate.filter((entry): entry is readonly [number, string] => Boolean(entry[1])))

      const righe: RigaClassificaGiocatori[] = [...aggregati.entries()]
        .filter(([, voce]) => voce.gol > 0 || voce.assist > 0)
        .map(([playerInstanceId, voce]) => ({
          playerInstanceId, teamId: voce.teamId, gol: voce.gol, assist: voce.assist,
          nome: cognome(anagrafica.get(playerInstanceId)?.nome ?? `Giocatore ${playerInstanceId}`),
          foto: fotoPerId.get(playerInstanceId),
        }))
      if (attivo) { setRigheGiocatori(righe); setCaricoGiocatori(false) }
    }
    void carica()
    return () => { attivo = false }
  }, [league.id])

  const righeFiltrate = useMemo(
    () => filtroGiocatori === 'tutte' ? righeGiocatori : righeGiocatori.filter((r) => confDiSquadra.get(r.teamId) === filtroGiocatori),
    [righeGiocatori, filtroGiocatori, confDiSquadra],
  )
  const marcatori = useMemo(
    () => [...righeFiltrate].sort((a, b) => b.gol - a.gol || b.assist - a.assist).slice(0, 10),
    [righeFiltrate],
  )
  const assistman = useMemo(
    () => [...righeFiltrate].sort((a, b) => b.assist - a.assist || b.gol - a.gol).slice(0, 10),
    [righeFiltrate],
  )

  // Swipe orizzontale sul pannello, in aggiunta ai tab: non e' l'unico modo
  // di cambiare scheda, ma e' quello che l'utente ha chiesto esplicitamente.
  const tocco = useRef<{ x: number; y: number } | null>(null)
  function alTouchStart(evento: React.TouchEvent) {
    const t = evento.touches[0]
    tocco.current = t ? { x: t.clientX, y: t.clientY } : null
  }
  function alTouchEnd(evento: React.TouchEvent) {
    const inizio = tocco.current
    tocco.current = null
    if (!inizio) return
    const t = evento.changedTouches[0]
    if (!t) return
    const dx = t.clientX - inizio.x
    const dy = Math.abs(t.clientY - inizio.y)
    if (Math.abs(dx) < 50 || dy > Math.abs(dx) * 0.6) return
    const indice = SCHEDE.indexOf(scheda)
    if (dx < 0 && indice < SCHEDE.length - 1) setScheda(SCHEDE[indice + 1])
    if (dx > 0 && indice > 0) setScheda(SCHEDE[indice - 1])
  }

  function rigaGiocatore(riga: RigaClassificaGiocatori, indice: number, chiave: 'gol' | 'assist') {
    return <div className="players-standings-row" key={riga.playerInstanceId}>
      <span className="standings-position">{indice + 1}</span>
      <div className="players-standings-giocatore" onClick={() => onOpenTeam(riga.teamId)} role="button" tabIndex={0}>
        <span className="players-standings-foto">{riga.foto ? <img src={riga.foto} alt="" /> : null}</span>
        <span>
          <strong>{riga.nome}</strong>
          <small>{filtroGiocatori === 'tutte' && confDiSquadra.get(riga.teamId) && <ConferenceBadge conferenza={confDiSquadra.get(riga.teamId)!} />}<Crest value={data.teamById.get(riga.teamId)?.stemma_url ?? null} stelle={data.teamById.get(riga.teamId)?.titoli_title} imageUrl={data.crestUrlByTeamId.get(riga.teamId)} /><span className="players-standings-squadra">{data.teamById.get(riga.teamId)?.nome ?? 'Squadra'}</span></small>
        </span>
      </div>
      <strong className="players-standings-valore">{riga[chiave]}</strong>
      <span className="players-standings-secondario">{chiave === 'gol' ? `${riga.assist} assist` : `${riga.gol} gol`}</span>
    </div>
  }

  return <main className="app-shell season-shell">
    <GameNav league={league} active="table" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>Aggiornata alla giornata {Math.max(0, data.currentGiornata - 1)}</span></header>
    <SeasonState loading={data.loading} error={data.error} onRetry={data.reload} />
    {!data.loading && !data.error && coperta && <section className="season-state">
      <h2>La classifica è già aggiornata</h2>
      <p>Non hai ancora visto la tua ultima partita: qui scopriresti com’è finita.</p>
      <div className="classifica-coperta">
        <button className="button button--primary" type="button" onClick={() => onNavigate('overview')}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4.500v15l12.500-7.500Z" fill="currentColor" /></svg><span>Vai alla tua partita</span></button>
        <button className="button" type="button" onClick={() => setScoperta(true)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.500 12s3.500-6.500 9.500-6.500S21.500 12 21.500 12s-3.500 6.500-9.500 6.500S2.500 12 2.500 12Z" /><circle cx="12" cy="12" r="2.800" /></svg><span>Mostra la classifica</span></button>
      </div>
    </section>}
    {!data.loading && !data.error && !coperta && <div className="season-page season-page--narrow">
      <PopupSpiegazione userId={membership.user_id} hintKey={venti ? 'classifica-v4' : 'classifica-v3'} titolo="Come si legge la Classifica">
        <p>A parità di punti si guarda, nell'ordine: gli <strong>scontri diretti</strong> (solo contro le squadre attualmente a pari punti), poi la <strong>differenza reti</strong>, poi i <strong>gol fatti</strong>.</p>
        {league.conferenze_attive
          ? <p>Ogni conference (East e West) ha la sua classifica: si giocano solo le partite dentro la propria conference. Le prime vanno al Title Playoff, che assegna il titolo; le ultime al Draft Playoffs, che decide l'ordine di scelta nel prossimo mercato a scelte. I posti esatti li trovi nella pagina Tabellone. Miglior marcatore, assistman e portiere della Regular Season finiscono nell'Albo d'oro.</p>
          : venti
            ? <p>Le prime 10 vanno al Title Playoff, che assegna il titolo di campione: dalla 1ª alla 6ª dirette ai quarti, dalla 7ª alla 10ª al play-in. Le ultime 10 vanno al Draft Playoff, che decide l'ordine di scelta nel prossimo mercato a scelte: dalla 15ª alla 20ª dirette ai quarti, dalla 11ª alla 14ª al play-in. I colori accanto alla classifica dicono dove sei. Miglior marcatore, assistman e portiere della Regular Season finiscono nell'Albo d'oro.</p>
            : <p>Le prime 8 vanno al Title Playoff, che assegna il titolo di campione e i premi dei Title Playoff; tutte le altre al Draft Playoff, che decide l'ordine di scelta nel prossimo mercato a scelte. Miglior marcatore, assistman e portiere della Regular Season finiscono nell'Albo d'oro.</p>}
      </PopupSpiegazione>
      <section className="season-title-row"><div><p className="kicker">Stagione {league.stagione_corrente} · {league.nome}</p><h1>Classifica.</h1></div><div className="season-total"><strong>{league.n_squadre}</strong><span>squadre</span></div></section>

      <UnderlineTabs
        tabs={SCHEDE.map((voce) => ({ value: voce, label: ETICHETTE_SCHEDA[voce] }))}
        value={scheda}
        onChange={setScheda}
        layoutId="standings-scheda-indicator"
        className="mb-4"
      />

      <section className="standings-panel" onTouchStart={alTouchStart} onTouchEnd={alTouchEnd}>
        {scheda === 'classifica' && <>
          {conferenze && <div className="standings-conferenze" role="tablist" aria-label="Conferenza">
            {(['ovest', 'est'] as const).map((c) => <button type="button" role="tab" aria-selected={c === conferenzaVista}
              className={c === conferenzaVista ? 'is-attiva' : ''} style={{ ['--c' as string]: c === 'est' ? '#4db3ff' : '#ff6b4a' }}
              key={c} onClick={() => setConferenzaScelta(c)}><ConferenceBadge conferenza={c} grande /></button>)}
          </div>}
          <div className="standings-head"><span>POS</span><span>SQUADRA</span><span>PG</span><span>V</span><span>N</span><span>P</span><span>GF</span><span>GS</span><span>DR</span><span>PT</span><span /></div>
          <div className="standings-body">
            {righeClassifica.map((standing, index) => {
              const posizione = standing.posizione ?? index + 1
              // Title/Draft Playoff (docs/decisioni-draft-picks.md §1.1): sempre le
              // prime 8, indipendentemente da N. Sotto le 8 squadre non c'e' nessun
              // playoff (Tabellone.tsx), quindi niente zona da segnalare.
              // Con le conferenze (opzione B, decisa il 14/10/2026): 1-2 Champions diretta ai quarti, 3-6 play-in
              // Champions, 7-10 play-in Draft Playoffs, 11-12 Draft Playoffs diretta ai quarti (dentro la propria
              // conferenza). Senza conferenze: prime 8 Title, le altre Draft.
              // Con conference da 14 (Season 3, deciso il 14/11/2026): giocano tutte. Title Playoff 1a-7a (la 1a diretta
              // ai quarti, 2a-7a al play-in), Draft Playoffs 8a-14a (la 14a diretta ai quarti, 8a-13a al play-in).
              // Con conference da 12 resta il formato di prima: due dirette per parte.
              // Senza conferenze e con 20 squadre (14/12/2026): 1a-6a Title diretta, 7a-10a play-in Title, 11a-14a
              // play-in Draft, 15a-20a Draft diretta (private.squadre_title).
              const dirette = squadreConference > 12 ? 1 : 2, meta = Math.floor(squadreConference / 2)
              const zonaPlayoff = conferenze
                ? (posizione <= dirette ? 'champions' : posizione <= meta ? 'champions-playin' : posizione > squadreConference - dirette ? 'draftpo' : 'draftpo-playin')
                : venti ? (posizione <= 6 ? 'champions' : posizione <= 10 ? 'champions-playin' : posizione <= 14 ? 'draftpo-playin' : 'draftpo')
                : data.standings.length >= 8 ? (posizione <= 8 ? 'title' : 'draft') : null
              return <div className={`standings-row ${standing.team_id === membership.id ? 'is-mine' : ''}`} key={standing.team_id}>
                <span className="standings-position">{posizione}</span>
                <div className="standings-squadra">
                  <TeamLabel team={data.teamById.get(standing.team_id)} imageUrl={data.crestUrlByTeamId.get(standing.team_id)} onClick={() => onOpenTeam(standing.team_id)} mostraCampione />
                  <Forma esiti={forma.get(standing.team_id)} />
                </div>
                <span>{standing.giocate}</span><span>{standing.vittorie}</span><span>{standing.pareggi}</span><span>{standing.sconfitte}</span><span>{standing.gol_fatti}</span><span>{standing.gol_subiti}</span><span>{standing.differenza_reti > 0 ? `+${standing.differenza_reti}` : standing.differenza_reti}</span><strong>{standing.punti}</strong>
                <span className="standings-zona">
                  {zonaPlayoff && <i className={`standings-zona__chip is-${zonaPlayoff}`} aria-label={{ title: 'Zona Title Playoff', draft: 'Zona Draft Playoff', champions: 'Title Playoff, diretta ai quarti', 'champions-playin': 'Title Playoff, play-in', 'draftpo-playin': 'Draft Playoffs, play-in', draftpo: 'Draft Playoffs, diretta ai quarti' }[zonaPlayoff]} />}
                </span>
              </div>
            })}
          </div>
          <footer>
            <span><i className="standings-legend-dot" /> La tua squadra</span>
            {conferenze || venti
              ? <>
                  <span><i className="standings-zona__chip is-champions" /> Title Playoff · diretta ai quarti</span>
                  <span><i className="standings-zona__chip is-champions-playin" /> Title Playoff · play-in</span>
                  <span><i className="standings-zona__chip is-draftpo-playin" /> Draft Playoffs · play-in</span>
                  <span><i className="standings-zona__chip is-draftpo" /> Draft Playoffs · diretta ai quarti</span>
                </>
              : <>
                  <span><i className="standings-zona__chip is-title" /> Title Playoff</span>
                  <span><i className="standings-zona__chip is-draft" /> Draft Playoff</span>
                </>}
            <small>Ordine: punti · scontri diretti · differenza reti · gol fatti</small>
          </footer>
        </>}

        {conferenze && (scheda === 'marcatori' || scheda === 'assistman') && <FiltroConferenza value={filtroGiocatori} onChange={setFiltroGiocatori} />}
        {scheda === 'marcatori' && (caricoGiocatori
          ? <p className="season-empty">Carico la classifica marcatori…</p>
          : marcatori.length === 0
            ? <p className="season-empty">Nessun gol segnato finora in questa stagione.</p>
            : <div className="players-standings-body">{marcatori.map((riga, indice) => rigaGiocatore(riga, indice, 'gol'))}</div>)}

        {scheda === 'assistman' && (caricoGiocatori
          ? <p className="season-empty">Carico la classifica assistman…</p>
          : assistman.length === 0
            ? <p className="season-empty">Nessun assist registrato finora in questa stagione.</p>
            : <div className="players-standings-body">{assistman.map((riga, indice) => rigaGiocatore(riga, indice, 'assist'))}</div>)}
      </section>
    </div>}
  </main>
}
