/*
THESIS: SpecialOne è una lavagna gara operativa, non un dashboard SaaS a card.
OWN-WORLD: carta da distinta, verde campo, inchiostro scuro, rosso arbitro; blocchi aperti e magneti-stemma.
STORY: l’utente accede, crea o raggiunge una lega, registra la squadra e vede subito chi manca.
FIRST VIEWPORT: su mobile domina il compito corrente; su desktop una grande fascia campo porta identità e stato.
FORM: direzione “lavagna gara”, settima opzione grounded; staging registration console, seed 459346e4.
*/
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Admin } from './components/Admin'
import { AlboDOro } from './components/AlboDOro'
import { AlboRivelazione } from './components/AlboRivelazione'
import { OffseasonLive } from './components/OffseasonLive'
import { AnteprimaOffseason } from './components/AnteprimaOffseason'
import { AnteprimaBustina } from './components/Album'
import { useAlboRivelazione } from './lib/useAlboRivelazione'
import { Avvisi } from './components/Avvisi'
import { SocialOne } from './components/SocialOne'
import { Rivalita } from './components/Rivalita'
import { PaginaSalaStampa, PaginaSpogliatoio } from './components/PaginaExtra'
import { PaginaPubblico } from './components/Pubblico'
import { PaginaSponsor } from './components/Sponsor'
import { PaginaOsservatore } from './components/Osservatore'
import { AuthScreen } from './components/AuthScreen'
import { Manutenzione } from './components/Manutenzione'
import { useManutenzione } from './lib/useManutenzione'
import { Draft } from './components/Draft'
import { Finanza } from './components/Finanza'
import { Risorse } from './components/Risorse'
import { Formazione } from './components/Formazione'
import { Help } from './components/Help'
import { Rosa } from './components/Rosa'
import { Matches } from './components/Matches'
import { PaginaPartitaLive } from './components/PartitaLive'
import { MatchDetail } from './components/MatchDetail'
import { MatchReveal } from './components/MatchReveal'
import { Mercato } from './components/Mercato'
import { Scambi } from './components/Scambi'
import { Scelte } from './components/Scelte'
import { Under } from './components/Under'
import { Offseason } from './components/Offseason'
import { Tabellone } from './components/Tabellone'
import { SeasonOverview } from './components/SeasonOverview'
import { Standings } from './components/Standings'
import { TeamProfile } from './components/TeamProfile'
import type { GameView } from './components/GameNav'
import { Lobby } from './components/Lobby'
import { LoadingLogo } from './components/LoadingLogo'
import { MenuIniziale } from './components/MenuIniziale'
import { NomeAllenatoreObbligatorio, useNomeAllenatoreObbligatorio } from './components/NomeAllenatoreObbligatorio'
import { ScegliRivale } from './components/ScegliRivale'
import { BattezzaStadio } from './components/BattezzaStadio'
import { BetOne } from './components/BetOne'
import { PaginaAlbum } from './components/PaginaAlbum'
import { PaginaLootOne } from './components/LootOne'
import { PaginaPrepartita } from './components/Prepartita'
import { PaginaSviluppo } from './components/Sviluppo'
import { PaginaDivise } from './components/CreatoreDivise'
import { PaginaQuizzone } from './components/Quizzone'
import { NovitaBenvenuto, useNovitaBenvenuto } from './components/NovitaBenvenuto'
import { HINT_GIRO_S4, PAGINE_GIRO_S4 } from './components/GiroSeason4'
import { Onboarding } from './components/Onboarding'
import { VisitaGuidata, useVisitaGuidata } from './components/VisitaGuidata'
import { ContestoHome, ContestoNotifiche } from './lib/navigazione'
import { useNotifiche, type Notifica } from './lib/notifiche'
import { configurationError, supabase } from './lib/supabase'
import { useSwipeIndietro } from './lib/swipeIndietro'
import type { League, Membership, RpcResult, Team } from './types'

// Istantanea di "dove sono" nell'app: viene spinta nella cronologia del
// browser a ogni cambio, cosi' il tasto/gesto indietro nativo (e lo swipe dal
// bordo, per chi usa l'app installata sulla home senza barra del browser)
// riporta esattamente alla schermata precedente invece di non fare nulla.
type IstantaneaNavigazione = {
  nelMenu: boolean
  showOnboarding: boolean
  modoOnboarding: 'choose' | 'create' | 'join'
  activeLeagueId: number | null
  gameView: GameView
  openMatch: { id: number; from: GameView } | null
  viewedTeamId: number | null
}

export default function App() {
  const manutenzione = useManutenzione()
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  // Scelta della squadra rivale: rimandata per questa sessione, oppure riaperta dalla pagina Rivalita'.
  const [rivaleRimandato, setRivaleRimandato] = useState(false)
  const [cambiaRivale, setCambiaRivale] = useState(false)
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const [activeLeagueId, setActiveLeagueId] = useState<number | null>(null)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [gameView, setGameView] = useState<GameView>('overview')
  const [openMatch, setOpenMatch] = useState<{ id: number; from: GameView } | null>(null)
  const [revealMatch, setRevealMatch] = useState<{ id: number; from: GameView } | null>(null)
  const [partiteViste, setPartiteViste] = useState<Set<number>>(new Set())
  const [viewedTeamId, setViewedTeamId] = useState<number | null>(null)
  // Si atterra sempre nel menu iniziale: da li' si sceglie in quale lega
  // entrare, o se crearne una. Entrare d'ufficio nell'ultima lega toglieva
  // all'utente la scelta, e con piu' leghe era anche la scelta sbagliata.
  const [nelMenu, setNelMenu] = useState(true)
  const [modoOnboarding, setModoOnboarding] = useState<'choose' | 'create' | 'join'>('choose')
  const [error, setError] = useState<string | null>(null)
  const centroNotifiche = useNotifiche(session?.user.id)
  const novita = useNovitaBenvenuto(session?.user.id)
  // il giro guidato della Season 4 in anteprima: una volta sola, entrando in una lega con la partita live
  const giroS4 = useNovitaBenvenuto(session?.user.id, HINT_GIRO_S4)
  const nomeAllenatore = useNomeAllenatoreObbligatorio(session?.user.id)
  const albo = useAlboRivelazione(nelMenu ? null : (activeLeagueId ?? memberships[0]?.league_id), session?.user.id)
  const visita = useVisitaGuidata(nelMenu ? undefined : (memberships.find((m) => m.league_id === activeLeagueId) ?? memberships[0]), session?.user.id)

  const apriMenu = useCallback(() => setNelMenu(true), [])

  // Ogni cambio di schermata diventa una voce della cronologia del browser:
  // e' quello che permette al gesto di swipe (e al back nativo Android) di
  // tornare esattamente alla schermata precedente, non solo alla home.
  const primaVoltaStorico = useRef(true)
  const ripristinoStoricoInCorso = useRef(false)
  useEffect(() => {
    const istantanea: IstantaneaNavigazione = { nelMenu, showOnboarding, modoOnboarding, activeLeagueId, gameView, openMatch, viewedTeamId }
    if (primaVoltaStorico.current) {
      primaVoltaStorico.current = false
      window.history.replaceState({ indice: 0, istantanea }, '')
      return
    }
    if (ripristinoStoricoInCorso.current) {
      ripristinoStoricoInCorso.current = false
      return
    }
    const indicePrecedente = (window.history.state as { indice?: number } | null)?.indice ?? 0
    window.history.pushState({ indice: indicePrecedente + 1, istantanea }, '')
  }, [nelMenu, showOnboarding, modoOnboarding, activeLeagueId, gameView, openMatch, viewedTeamId])

  useEffect(() => {
    function alPopstate(evento: PopStateEvent) {
      const istantanea = (evento.state as { istantanea?: IstantaneaNavigazione } | null)?.istantanea
      if (!istantanea) return
      ripristinoStoricoInCorso.current = true
      setNelMenu(istantanea.nelMenu)
      setShowOnboarding(istantanea.showOnboarding)
      setModoOnboarding(istantanea.modoOnboarding)
      setActiveLeagueId(istantanea.activeLeagueId)
      setGameView(istantanea.gameView)
      setOpenMatch(istantanea.openMatch)
      setViewedTeamId(istantanea.viewedTeamId)
    }
    window.addEventListener('popstate', alPopstate)
    return () => window.removeEventListener('popstate', alPopstate)
  }, [])

  // Nulla da fare se siamo gia' alla schermata piu' esterna: evita che lo
  // swipe richiami history.back() a vuoto e finisca per uscire dalla PWA.
  const tornaIndietroConGesto = useCallback(() => {
    const indice = (window.history.state as { indice?: number } | null)?.indice ?? 0
    if (indice <= 0) return
    window.history.back()
  }, [])
  useSwipeIndietro(tornaIndietroConGesto)

  // Toccare una notifica deve portare dove e' successa la cosa, non sulla
  // home: e' la differenza fra un avviso e un collegamento.
  // Cambia a ogni notifica «scambio ufficiale» toccata: dice a Scambi di scorrere al riepilogo.
  const [scorriScambi, setScorriScambi] = useState(0)
  // Dalla scheda di un giocatore altrui: apre Scambi con lui gia' chiesto a quella squadra.
  // Da una notifica di mercato (proposta ricevuta, esito, scambio ufficiale): la proposta da mostrare in Scambi.
  const [propostaDaMostrare, setPropostaDaMostrare] = useState<{ id: number; n: number } | null>(null)
  const [scambioPreselezione, setScambioPreselezione] = useState<{ teamId: number; istanzaId: number } | null>(null)
  const apriNotifica = useCallback((notifica: Notifica) => {
    const legaId = notifica.league_id
    if (legaId == null) return
    setActiveLeagueId(legaId)
    setNelMenu(false)
    setViewedTeamId(null)
    // «HERE WE GO»: scambio ufficiale, si apre Mercato > Scambi e si scorre al riepilogo degli scambi.
    // Ogni notifica legata a una proposta (proposta ricevuta, esito, HERE WE GO) porta a quella proposta in Scambi.
    const proposta = notifica.dati?.proposta_id
    const versoScambi = notifica.dati?.view === 'scambi' || typeof proposta === 'number'
    const viaDiretta = notifica.dati?.view === 'salastampa' || notifica.dati?.view === 'spogliatoio' || notifica.dati?.view === 'social' || notifica.dati?.view === 'rivalita' || notifica.dati?.view === 'betone' || notifica.dati?.view === 'album' || notifica.dati?.view === 'quizzone' || notifica.dati?.view === 'casinone' || notifica.dati?.view === 'osservatore' || notifica.dati?.view === 'lootone'
    // Il prospetto del vivaio che sta per scadere (20/11/2026) porta al Club, dove si tratta la promozione.
    const versoVivaio = notifica.dati?.view === 'team' && notifica.dati?.vivaio === true
    setGameView(viaDiretta ? notifica.dati?.view as GameView : versoVivaio ? 'team' : notifica.dati?.view === 'squad' ? 'squad' : versoScambi ? 'scambi' : 'overview')
    if (typeof proposta === 'number') setPropostaDaMostrare((p) => ({ id: proposta, n: (p?.n ?? 0) + 1 }))
    else if (notifica.dati?.view === 'scambi') setScorriScambi((n) => n + 1)
    const partita = notifica.dati?.match_id
    setOpenMatch(null)
    setRevealMatch(null)
    if (typeof partita !== 'number') return
    // Una partita non ancora vista si apre dall'intro e dalla cronaca, mai
    // dal rapporto: aprirebbe il risultato saltando tutta la suspense. Si
    // chiede al database e non a partiteViste, che aprendo l'app da una
    // notifica push puo' non essere ancora caricato.
    void supabase.from('match_reveals').select('match_id').eq('match_id', partita).maybeSingle().then(({ data }) => {
      if (data) setOpenMatch({ id: partita, from: 'overview' })
      else setRevealMatch({ id: partita, from: 'overview' })
    })
  }, [])

  const contestoNotifiche = useMemo(
    () => session?.user ? { userId: session.user.id, ...centroNotifiche, apri: apriNotifica } : null,
    [session, centroNotifiche, apriNotifica],
  )

  // Un tocco su una notifica push (public/sw.js) arriva qui come messaggio,
  // non come cambio di URL: la app era gia' aperta (o appena aperta sulla
  // home) e il service worker le passa dove andare. Stessa destinazione di
  // una notifica aperta dalla campanella in-app.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    function alMessaggio(evento: MessageEvent) {
      if (evento.data?.tipo !== 'notifica-push-click') return
      const dati = (evento.data.dati ?? {}) as Record<string, unknown>
      apriNotifica({
        id: Number(dati.notification_id) || 0,
        league_id: typeof dati.league_id === 'number' ? dati.league_id : null,
        tipo: 'sistema',
        titolo: '',
        corpo: null,
        dati,
        letta_il: null,
        creata_il: new Date().toISOString(),
      })
    }
    navigator.serviceWorker.addEventListener('message', alMessaggio)
    return () => navigator.serviceWorker.removeEventListener('message', alMessaggio)
  }, [apriNotifica])

  // App chiusa al tocco della push: il service worker la apre con i dati
  // della notifica nell'indirizzo (?notifica=...). Si leggono una volta,
  // appena c'e' la sessione, e si tolgono dall'URL.
  useEffect(() => {
    if (!session) return
    const parametri = new URLSearchParams(window.location.search)
    const grezzo = parametri.get('notifica')
    if (!grezzo) return
    parametri.delete('notifica')
    const resto = parametri.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${resto ? `?${resto}` : ''}${window.location.hash}`)
    let dati: Record<string, unknown>
    try { dati = JSON.parse(grezzo) as Record<string, unknown> } catch { return }
    apriNotifica({
      id: Number(dati.notification_id) || 0,
      league_id: typeof dati.league_id === 'number' ? dati.league_id : null,
      tipo: 'sistema',
      titolo: '',
      corpo: null,
      dati,
      letta_il: null,
      creata_il: new Date().toISOString(),
    })
  }, [session, apriNotifica])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setAuthLoading(false)
      if (!nextSession) {
        setMemberships([])
        setActiveLeagueId(null)
      }
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  // L'orologio del dispositivo puo' risultare momentaneamente avanti
  // rispetto al server subito dopo una risincronizzazione (es. al risveglio
  // dallo standby): il token sembra "emesso nel futuro" e Supabase lo
  // rifiuta con questo messaggio. E' transitorio — ricaricare la pagina
  // basta a farlo sparire — quindi prima di mostrare la schermata d'errore
  // si tenta un refresh silenzioso del token, un paio di volte al massimo
  // per non entrare in un loop se la causa fosse un'altra.
  const eErroreOrologio = (messaggio: string) => messaggio.includes('issued at future')

  const loadMemberships = useCallback(async (tentativo = 0): Promise<void> => {
    if (!session?.user) return
    setDataLoading(true)
    setError(null)
    const { data: teamData, error: teamError } = await supabase
      .from('teams')
      .select('*')
      .eq('user_id', session.user.id)
      .order('creata_il', { ascending: false })

    if (teamError) {
      if (eErroreOrologio(teamError.message) && tentativo < 2) {
        await supabase.auth.refreshSession()
        await new Promise((resolve) => window.setTimeout(resolve, 700))
        return loadMemberships(tentativo + 1)
      }
      setError(teamError.message)
      setDataLoading(false)
      return
    }

    const teams = (teamData ?? []) as Team[]
    if (teams.length === 0) {
      setMemberships([])
      setDataLoading(false)
      return
    }

    const { data: leagueData, error: leagueError } = await supabase
      .from('leagues')
      .select('*')
      .in('id', teams.map((team) => team.league_id))

    if (leagueError) {
      if (eErroreOrologio(leagueError.message) && tentativo < 2) {
        await supabase.auth.refreshSession()
        await new Promise((resolve) => window.setTimeout(resolve, 700))
        return loadMemberships(tentativo + 1)
      }
      setError(leagueError.message)
      setDataLoading(false)
      return
    }

    const leagues = (leagueData ?? []) as League[]
    const joined = teams.map((team) => ({
      ...team,
      league: leagues.find((league) => league.id === team.league_id),
    })).filter((item) => item.league) as Membership[]
    setMemberships(joined)
    setActiveLeagueId((current) => current && joined.some((item) => item.league_id === current) ? current : joined[0]?.league_id ?? null)
    setDataLoading(false)
  }, [session])

  useEffect(() => { void loadMemberships() }, [loadMemberships])

  useEffect(() => {
    if (!session) { setPartiteViste(new Set()); return }
    let attivo = true
    async function caricaPartiteViste() {
      const { data } = await supabase.from('match_reveals').select('match_id')
      if (attivo) setPartiteViste(new Set((data ?? []).map((riga) => riga.match_id as number)))
    }
    void caricaPartiteViste()
    return () => { attivo = false }
  }, [session])

  // Niente spoiler (20/10/2026): dalle 23, quando la partita della mia squadra e' stata giocata e non l'ho ancora
  // vista, entrando nella lega si apre subito l'intro della partita, prima di qualsiasi pagina con risultati o
  // classifica. Chiusa o guardata conta come vista (match_reveals) e non si riapre; una volta per partita per sessione.
  const introAperte = useRef<Set<number>>(new Set())
  useEffect(() => {
    if (!session || nelMenu || revealMatch || openMatch) return
    const m = memberships.find((item) => item.league_id === activeLeagueId) ?? memberships[0]
    if (!m?.id || !m.user_id || m.league?.stato !== 'stagione') return
    // Con la partita live (Season 4) l'intro non si apre piu' da sola: entrando si arriva alla dashboard, dove la
    // scheda «La tua partita» tiene coperto il risultato e lascia scegliere come viverla (live intera, cronaca
    // veloce, statistiche). Richiesta del committente, 16/11.
    if (m.league?.partita_live) return
    let vivo = true
    void (async () => {
      const { data } = await supabase.from('fixtures').select('id, matches(id, simulata_il)')
        .eq('league_id', m.league_id).eq('stato', 'simulata').or(`home_team_id.eq.${m.id},away_team_id.eq.${m.id}`)
        .order('data_sim', { ascending: false }).limit(1).maybeSingle()
      const rel = (data as { matches?: { id: number; simulata_il: string } | Array<{ id: number; simulata_il: string }> } | null)?.matches
      const partita = Array.isArray(rel) ? rel[0] : rel
      if (!vivo || !partita || introAperte.current.has(partita.id)) return
      if (Date.now() - new Date(partita.simulata_il).getTime() > 24 * 3600 * 1000) return   // solo l'ultima giornata
      const { data: vista } = await supabase.from('match_reveals').select('match_id').eq('match_id', partita.id).maybeSingle()
      if (!vivo || vista) return
      introAperte.current.add(partita.id)
      setRevealMatch({ id: partita.id, from: 'overview' })
    })()
    return () => { vivo = false }
  }, [session, nelMenu, activeLeagueId, memberships]) // eslint-disable-line react-hooks/exhaustive-deps

  const segnaPartitaVista = useCallback(async (matchId: number) => {
    // La UI passa subito allo stato "visto"; il database lo rende poi
    // persistente tra refresh e dispositivi appena la migrazione e' attiva.
    setPartiteViste((precedenti) => new Set(precedenti).add(matchId))
    if (!session) return
    const { error: revealError } = await supabase.from('match_reveals').upsert(
      { user_id: session.user.id, match_id: matchId },
      { onConflict: 'user_id,match_id', ignoreDuplicates: true },
    )
    if (revealError) console.warn('Impossibile salvare il reveal della partita:', revealError.message)
    // Chi ha giocato l'ultima giornata vede l'albo d'oro solo dopo il proprio risultato.
    void albo.ricontrolla()
  }, [session, albo.ricontrolla])

  async function completed(result: RpcResult) {
    setActiveLeagueId(result.league_id)
    setShowOnboarding(false)
    setModoOnboarding('choose')
    setNelMenu(false)
    // Chi crea la squadra ora non ha mai visto la versione "prima": il
    // carrello novita' non gli serve, e senza questo lo vedrebbe comparire
    // subito dopo l'onboarding, prima ancora di entrare nella sua lega.
    if (memberships.length === 0) void novita.segnaVista()
    await loadMemberships()
  }

  // Anteprima della bustina: solo grafica, nessun dato, si vede anche senza login.
  if (new URLSearchParams(window.location.search).get('anteprima') === 'bustina') return <AnteprimaBustina />
  if (manutenzione.attiva) return <Manutenzione stato={manutenzione} />
  if (configurationError) {
    return <main className="fatal-state"><img src="/specialone-mark.svg" alt="" /><h1>Configurazione incompleta</h1><p>{configurationError}</p></main>
  }
  if (authLoading) return <main className="loading-screen"><LoadingLogo /><p>Ingresso in campo…</p></main>
  if (!session) return <AuthScreen />
  if (dataLoading && memberships.length === 0) return <main className="loading-screen"><LoadingLogo /><p>Preparo la distinta…</p></main>
  if (error) return <main className="fatal-state"><h1>Qualcosa non torna</h1><p>{error}</p><button className="button button--primary" type="button" onClick={() => loadMemberships()}>Riprova</button></main>

  // Prima di tutto il resto, onboarding compreso: e' l'identita' di base
  // dell'utente in ogni lega, non una preferenza legata a una squadra.
  if (nomeAllenatore.pronto && nomeAllenatore.manca) {
    return <NomeAllenatoreObbligatorio onImpostato={nomeAllenatore.impostato} />
  }

  if (showOnboarding || memberships.length === 0) {
    return <Onboarding
      user={session.user}
      onComplete={completed}
      onCancel={memberships.length ? () => { setShowOnboarding(false); setModoOnboarding('choose') } : undefined}
      modoIniziale={modoOnboarding}
    />
  }

  // Il carrello novita' precede tutto il resto (menu, lobby, draft, viste di
  // gioco): deve essere la primissima cosa che un utente gia' registrato
  // vede alla riapertura, non una schermata fra le tante. Chi sta ancora
  // facendo l'onboarding (ramo sopra) non ci arriva mai.
  if (novita.pronto && novita.daMostrare) {
    return <NovitaBenvenuto onChiudi={() => void novita.segnaVista()} />
  }

  const active = memberships.find((item) => item.league_id === activeLeagueId) ?? memberships[0]

  // Nelle leghe con le novita' ogni allenatore indica il suo rivale (derby fisso): la pagina compare finche'
  // non lo sceglie, a meno che rimandi.
  if (active.league?.conferenze_stampa && active.league.stato === 'stagione' && active.user_id
    && ((!active.rivale_id && !rivaleRimandato) || cambiaRivale)) {
    return <ScegliRivale membership={active}
      onFatto={() => { setCambiaRivale(false); void loadMemberships() }}
      onDopo={() => { setCambiaRivale(false); setRivaleRimandato(true) }} />
  }

  // Anteprima con dati fittizi delle dirette di fine off-season (non scrive niente).
  if (new URLSearchParams(window.location.search).get('anteprima') === 'offseason') return <AnteprimaOffseason />

  function selezionaLega(leagueId: number) {
    setActiveLeagueId(leagueId)
    setNelMenu(false)
    const selected = memberships.find(item => item.league_id === leagueId)
    // A stagione conclusa si resta sulle schermate di stagione: l'off-season
    // si apre 24 ore dopo l'ultima giornata (useSbloccoOffseason) e la si
    // raggiunge dal menu, cosi' nessuno salta i risultati.
    setGameView(selected?.league?.fase_carriera === 'offseason' ? 'offseason' : 'overview')
    setOpenMatch(null)
    setViewedTeamId(null)
    void portaAllOsservatore(leagueId)
  }

  // Osservatore (16/12/2026): la prima volta che si entra nella lega dopo l'apertura si va dritti alla pagina per
  // sceglierlo, una volta sola (hint_visti). Lo stato della lega si rilegge qui: chi aveva l'app aperta da prima
  // dell'apertura ha ancora la lega vecchia in memoria.
  async function portaAllOsservatore(leagueId: number) {
    const utente = session?.user.id
    if (!utente) return
    const { data: lega } = await supabase.from('leagues').select('osservatore_attivo, fase_carriera, stato').eq('id', leagueId).maybeSingle()
    if (!lega?.osservatore_attivo || lega.stato !== 'stagione' || lega.fase_carriera === 'offseason') return
    const chiave = `osservatore-scelta-${leagueId}`
    const { data: visto } = await supabase.from('hint_visti').select('hint_key').eq('user_id', utente).eq('hint_key', chiave).maybeSingle()
    if (visto) return
    await supabase.from('hint_visti').insert({ user_id: utente, hint_key: chiave })
    if (!memberships.find((m) => m.league_id === leagueId)?.league?.osservatore_attivo) void loadMemberships()
    setGameView('osservatore')
  }

  function apriOnboarding(modo: 'choose' | 'create' | 'join') {
    setModoOnboarding(modo)
    setShowOnboarding(true)
  }

  // I due contesti viaggiano sempre insieme e servono a ogni schermata di
  // lega: annidarli a mano in ognuna moltiplicherebbe solo il rumore.
  const conContesti = (nodo: ReactNode) => (
    <ContestoHome.Provider value={apriMenu}>
      <ContestoNotifiche.Provider value={contestoNotifiche}>
        {nodo}
        {albo.stagioneId != null && !revealMatch && <AlboRivelazione
          membership={active}
          stagioneId={albo.stagioneId}
          onFine={(vaiAllAlbo) => {
            void albo.segnaVista(albo.stagioneId!)
            if (vaiAllAlbo) navigateGame('honors')
          }}
        />}
      </ContestoNotifiche.Provider>
    </ContestoHome.Provider>
  )

  // Menu iniziale: e' la schermata di atterraggio dopo il login, e ci si torna
  // dal marchio in alto a sinistra. La Lobby resta la sala d'attesa della
  // singola lega prima del draft, non la schermata di casa.
  if (nelMenu) {
    return (
      <MenuIniziale
        user={session.user}
        memberships={memberships}
        onEntraNellaLega={selezionaLega}
        onCreaLega={() => apriOnboarding('create')}
        onEntraConCodice={() => apriOnboarding('join')}
        onRefresh={loadMemberships}
        onApriNotifica={apriNotifica}
      />
    )
  }

  // Battesimo dello stadio: entrando in una lega con lo stadio acceso, chi non ha ancora confermato il nome lo
  // sceglie prima di tutto il resto (una volta sola, anche in off-season).
  if (active.league?.stadio_attivo && active.user_id && active.nome_stadio_scelto === false) {
    return <BattezzaStadio membership={active} onFatto={() => void loadMemberships()} />
  }

  // Una lega conclusa va alle schermate di stagione, non allo spogliatoio:
  // il campionato e' finito, ma classifica, partite e rose restano da
  // guardare. Prima finiva nel ramo della Lobby, che e' scritta per il
  // PRIMA del draft e diceva «la lega partira' quando l'admin avra'
  // completato i posti» a un campionato gia' giocato per intero.
  const legaGiocabile = active.league?.stato === 'stagione' || active.league?.stato === 'conclusa'
  if (active.league?.stato !== 'draft' && !legaGiocabile) {
    return conContesti(
      <Lobby
        user={session.user}
        membership={active}
        memberships={memberships}
        onSelectLeague={selezionaLega}
        onNewLeague={apriMenu}
        onRefresh={loadMemberships}
      />,
    )
  }

  // Dopo la chiusura dell'off-season, nelle leghe con conferenze: draft dei giocatori e poi
  // sorteggio East/West, in diretta. Finisce da solo (il database rimette la lega in 'normale' e crea il calendario).
  if (active.league?.fase_carriera === 'sorteggio') {
    return conContesti(<OffseasonLive membership={active} onFine={loadMemberships} />)
  }

  if (active.league?.stato === 'draft') {
    if (gameView === 'squad') return conContesti(<Rosa membership={active} onNavigate={setGameView} />)
    if (gameView === 'admin') return conContesti(<Admin membership={active} onNavigate={setGameView} />)
    if (gameView === 'help') return conContesti(<Help membership={active} onNavigate={setGameView} />)
    return conContesti(<Draft user={session.user} membership={active} onNavigate={setGameView} onRefresh={loadMemberships} />)
  }

  // Il giro guidato della Season 4 in anteprima: la prima volta che si entra in una lega con la partita live
  if (active.league?.partita_live && active.league?.stato === 'stagione' && giroS4.pronto && giroS4.daMostrare) {
    return <NovitaBenvenuto pagine={PAGINE_GIRO_S4} fine="Si comincia" etichetta="Anteprima della Season 4" onChiudi={() => void giroS4.segnaVista()} />
  }

  if (gameView === 'offseason') {
    return conContesti(<Offseason user={session.user} membership={active} onNavigate={setGameView} onOpenTeam={openTeam} onRefresh={loadMemberships} />)
  }

  if (active.league?.fase_carriera === 'offseason' && gameView === 'draft') {
    return conContesti(<Draft user={session.user} membership={active} onNavigate={setGameView} onRefresh={loadMemberships} />)
  }

  function navigateGame(view: GameView) {
    setScorriScambi(0)
    setPropostaDaMostrare(null)
    setOpenMatch(null)
    setRevealMatch(null)
    setViewedTeamId(null)
    setGameView(view)
  }
  function openTeam(teamId: number) {
    setOpenMatch(null)
    setRevealMatch(null)
    setViewedTeamId(teamId)
    setGameView('team')
  }
  const schermata = openMatch
      ? <MatchDetail membership={active} matchId={openMatch.id} onBack={() => { setOpenMatch(null); setGameView(openMatch.from) }} onRivedi={() => setRevealMatch(openMatch)} onNavigate={navigateGame} onOpenTeam={openTeam} />
      : gameView === 'squad' ? <Formazione membership={active} onNavigate={navigateGame} />
      : gameView === 'team' ? <TeamProfile membership={active} teamId={viewedTeamId ?? active.id} onNavigate={navigateGame} onOpenMatch={(id) => setOpenMatch({ id, from: 'team' })} onTeamUpdated={loadMemberships} onProponiScambio={(squadra, istanza) => { setScambioPreselezione({ teamId: squadra, istanzaId: istanza }); navigateGame('scambi') }} />
      : gameView === 'mercato' ? <Mercato membership={active} onNavigate={navigateGame} />
      : gameView === 'scambi' ? <Scambi membership={active} onNavigate={navigateGame} scorriAConclusi={scorriScambi} propostaDaMostrare={propostaDaMostrare} preselezione={scambioPreselezione} onPreselezioneUsata={() => setScambioPreselezione(null)} />
      : gameView === 'scelte' ? <Scelte membership={active} onNavigate={navigateGame} />
      : gameView === 'under' ? <Under membership={active} onNavigate={navigateGame} />
      : gameView === 'matches' ? <Matches membership={active} onNavigate={navigateGame} revealedMatchIds={partiteViste} onPartitaVista={segnaPartitaVista} onOpenMatch={(id) => setOpenMatch({ id, from: 'matches' })} onRevealMatch={(id) => setRevealMatch({ id, from: 'matches' })} onOpenTeam={openTeam} />
      : gameView === 'table' ? <Standings membership={active} onNavigate={navigateGame} onOpenTeam={openTeam} revealedMatchIds={partiteViste} />
      : gameView === 'tabellone' ? <Tabellone membership={active} onNavigate={navigateGame} onOpenMatch={(id) => setOpenMatch({ id, from: 'tabellone' })} />
      : gameView === 'honors' ? <AlboDOro membership={active} onNavigate={navigateGame} />
      : gameView === 'notifications' ? <Avvisi membership={active} onNavigate={navigateGame} />
      : gameView === 'social' ? <SocialOne membership={active} onNavigate={navigateGame} revealedMatchIds={partiteViste} onRevealMatch={(id) => setRevealMatch({ id, from: 'social' })} />
      : gameView === 'rivalita' ? <Rivalita membership={active} onNavigate={navigateGame} onOpenTeam={openTeam} onCambiaRivale={() => setCambiaRivale(true)} />
      : gameView === 'salastampa' ? <PaginaSalaStampa membership={active} onNavigate={navigateGame} revealedMatchIds={partiteViste} />
      : gameView === 'spogliatoio' ? <PaginaSpogliatoio membership={active} onNavigate={navigateGame} />
      : gameView === 'album' ? <PaginaAlbum membership={active} onNavigate={navigateGame} />
      : gameView === 'lootone' ? <PaginaLootOne membership={active} onNavigate={navigateGame} />
      : gameView === 'shopone' ? <PaginaLootOne key="shop" membership={active} onNavigate={navigateGame} schedaIniziale="shop" />
      : gameView === 'prepartita' ? <PaginaPrepartita membership={active} onNavigate={navigateGame} />
      : gameView === 'sviluppo' ? <PaginaSviluppo membership={active} onNavigate={navigateGame} />
      : gameView === 'divise' ? <PaginaDivise membership={active} onNavigate={navigateGame} />
      : gameView === 'quizzone' ? <PaginaQuizzone membership={active} onNavigate={navigateGame} />
      : gameView === 'betone' ? <BetOne membership={active} onNavigate={navigateGame} revealedMatchIds={partiteViste} onRevealMatch={(id) => setRevealMatch({ id, from: 'betone' })} />
      : gameView === 'casinone' ? <BetOne key="casinone" sezione="casino" membership={active} onNavigate={navigateGame} revealedMatchIds={partiteViste} onRevealMatch={(id) => setRevealMatch({ id, from: 'casinone' })} />
      : gameView === 'pubblico' ? <PaginaPubblico membership={active} onNavigate={navigateGame} onOpenTeam={openTeam} />
      : gameView === 'sponsor' ? <PaginaSponsor membership={active} onNavigate={navigateGame} />
      : gameView === 'osservatore' ? <PaginaOsservatore membership={active} onNavigate={navigateGame} />
      : gameView === 'live' ? <PaginaPartitaLive membership={active} onNavigate={navigateGame} onCronaca={(id) => setRevealMatch({ id, from: 'live' })} onStatistiche={(id) => setOpenMatch({ id, from: 'live' })} visti={partiteViste} onVista={segnaPartitaVista} />
      : gameView === 'admin' ? <Admin membership={active} onNavigate={navigateGame} />
      : gameView === 'help' ? <Help membership={active} onNavigate={navigateGame} />
      : gameView === 'finanza' ? <Finanza membership={active} onNavigate={navigateGame} />
      : gameView === 'risorse' ? <Risorse membership={active} onNavigate={navigateGame} />
      : <SeasonOverview membership={active} onNavigate={navigateGame} revealedMatchIds={partiteViste} onPartitaVista={segnaPartitaVista} onOpenMatch={(id) => setOpenMatch({ id, from: 'overview' })} onRevealMatch={(id) => setRevealMatch({ id, from: 'overview' })} onOpenTeam={openTeam} />
  return conContesti(<>
    {schermata}
    {visita.attiva && !revealMatch && <VisitaGuidata league={active.league!} onNavigate={navigateGame} onChiudi={visita.chiudi} />}
    {revealMatch && <MatchReveal membership={active} matchId={revealMatch.id} onClose={() => { void segnaPartitaVista(revealMatch.id); setRevealMatch(null) }} onRevealed={segnaPartitaVista} onOpenReport={() => { void segnaPartitaVista(revealMatch.id); setOpenMatch(revealMatch); setRevealMatch(null) }} />}
  </>)
}
