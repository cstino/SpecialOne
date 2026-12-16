import { NOME_SQUADRA_MAX, SUGGERIMENTO_NOME_SQUADRA, pulisciNomeSquadra } from '../lib/nomeSquadra'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ROSA_MASSIMA, ROSA_MINIMA } from '../lib/league'
import { supabase } from '../lib/supabase'
import { attributiCorrenti } from '../lib/attributiGiocatore'
import { urlFotoGiocatore } from '../lib/fotoGiocatore'
import { STEMMA_SQUADRA_DEFAULT, stemmaPresetDaValore } from '../lib/teamCrests'
import { useSeasonData } from '../lib/useSeasonData'
import { useFaseSquadra } from '../lib/faseSquadra'
import type { CrestChoice, Fixture, League, MatchPlayerStat, Membership, Team } from '../types'
import { Crest } from './Crest'
import { FaccinaMorale } from './FaccinaMorale'
import { MoraleSquadra } from './MoraleSquadra'
import { StemmaIngrandito } from './StemmaIngrandito'
import { CrestPicker } from './CrestPicker'
import { GameNav, type GameView } from './GameNav'
import { PopupSpiegazione } from './PopupSpiegazione'
import { SchedaGiocatore, type EsitoRinnovo, type PropostaRinnovo, type StatsStagione } from './SchedaGiocatore'
import { GRADINI_MINUTAGGIO, nomeConSoglia, percentuale, statoMinuti, type GradinoMinutaggio } from '../lib/minutaggio'
import { FixtureScore, SeasonState, TeamLabel } from './SeasonUI'
import { UnderlineTabs } from './ui/underline-tabs'
import { Icona } from './Icona'
import { fasciaVoto, formatoVoto } from '../lib/voti'
import { ruoloIt, ruoliIt } from '../lib/ruoli'
import { firmaStemma } from '../lib/stemmiFirmati'
import { NOME_STADIO_MAX, nomeStadio, nomeStadioModificabile } from '../lib/stadio'
import { pluriennaliAttivi, testoOpzione, type OpzioneContratto } from '../lib/contratti'
import { AzioneScheda, AzioniOfferta, BarraSoddisfazione, SceltaContratto, richiestaContratto, type Moltiplicatore } from './Trattativa'

const formatoMilioni = (euro: number) => (euro / 1_000_000).toFixed(1).replace('.', ',')
// La richiesta del prospetto per una durata e un'opzione (stessa formula di public.offri_promozione).
// Come al rinnovo: richiesta del gradino di minutaggio x moltiplicatore della durata.
const richiestaPromozione = (p: PropostaPromozione, durata: number, opzione: OpzioneContratto | null, gradino: GradinoMinutaggio | null = null) =>
  richiestaContratto(p.gradini?.find((g) => g.chiave === gradino)?.richiesta ?? p.richiesta, p.moltiplicatori, p.pluriennali, durata, opzione, p.ingaggio_massimo)

type Props = {
  membership: Membership
  teamId: number
  onNavigate: (view: GameView) => void
  onOpenMatch: (matchId: number) => void
  onTeamUpdated: () => Promise<void>
  /** Dalla scheda di un giocatore altrui: apre il mercato scambi con lui gia' selezionato. */
  onProponiScambio?: (teamId: number, istanzaId: number) => void
}

type RosterPlayer = {
  id: number
  /** Giocatore del catalogo (players.id): serve al giudizio dell'osservatore. */
  playerId: number
  nome: string
  club: string
  nazionalita: string | null
  posizioni: string[]
  overall: number
  /** Scarto rispetto all'overall di inizio stagione: positivo, negativo o zero. */
  deltaOverall: number
  eta: number
  ingaggio: number
  condizione: number
  infortunatoFinoA: number
  squalificatoFinoA: number
  piede: string | null
  altezza: number | null
  attributi: Record<string, number | null>
  foto_url: string | null
  fotoFirmata?: string
  ritiroAnnunciato: boolean
  specializzazioneAttiva: string | null
  morale: number
  contrattoScadenza: number
  numeroMaglia: number | null
  /** Opzione +1 del contratto (contratti pluriennali), se c'e'. */
  opzioneContratto: OpzioneContratto | null
  rinnovoStagione: number | null
  rinnovoTentativi: number
  sulMercato: boolean
  /** Prestiti (Season 3): club dove gioca adesso, e se in questa stagione e' gia' partito una volta. */
  prestitoClub: { nome: string; logo: string } | null
  prestatoStagione: boolean
  mentalita: { bandiera: number; economia: number; vittorie: number }
  /** Minutaggio promesso (docs/decisioni-minutaggio.md): solo nelle leghe con le tattiche. */
  minutaggio?: { gradino: GradinoMinutaggio; trattato: boolean; richiamo: boolean; cessione: boolean; richiesto: GradinoMinutaggio | null; minutiPct: number | null }
  nomeEsteso: string | null
  minuti: number
  gol: number
  assist: number
}

type Scelta = {
  id: number
  team_origine_id: number
  team_proprietario_id: number
  stagione: number
  finestra: 'on' | 'off'
  posizione: number | null
  stato: 'futura' | 'determinata'
}

type CambioRuoloRiga = {
  id: number
  player_instance_id: number
  ruolo_precedente: string
  ruolo_target: string
  avviato_giornata: number
  completa_giornata: number
  pronto_il: string | null
}

type SpecializzazioneRiga = {
  id: number
  player_instance_id: number
  specializzazione_precedente: string | null
  specializzazione_target: string
  avviato_giornata: number
  completa_giornata: number
}

/** Richiesta d'ingaggio del prospetto per firmare il primo contratto (stessa meccanica del rinnovo, senza durata/rinnovo-di-stagione: qui non c'e' nulla da estendere). */
type PropostaPromozione = {
  /** Contratti pluriennali: 1-3 stagioni + opzione, con i moltiplicatori della richiesta. */
  pluriennali?: boolean
  stagione_corrente?: number
  moltiplicatori?: Moltiplicatore[] | null
  ingaggio_massimo?: number
  ingaggio_attuale: number
  richiesta: number
  tentativi_usati: number
  tentativi_totali: number
  trattativa_chiusa: boolean
  /** Minutaggio promesso (solo nelle leghe con le tattiche): quello che chiede e i gradini offribili, come al rinnovo. */
  gradino_richiesto?: GradinoMinutaggio | null
  gradini?: { chiave: GradinoMinutaggio; richiesta: number; rifiuto: string | null }[] | null
}

/** Risposta del prospetto a un'offerta di promozione: mai la cifra esatta, solo quanto si è lontani. */
type EsitoPromozione = {
  /** gradino_rifiutato: il minutaggio offerto non gli basta; non consuma un tentativo. */
  esito: 'accettato' | 'rifiutato' | 'chiusa' | 'gradino_rifiutato'
  messaggio: string
  motivo?: string
  tentativi_usati: number
  ingaggio?: number
  contratto_scadenza?: number
  minutaggio?: GradinoMinutaggio | null
  opzione?: OpzioneContratto | null
}

type VivaioProspetto = {
  id: number
  ingaggio: number
  entrata_stagione: number
  giornate_rimanenti: number
  promozione_tentativi: number
  overall_inizio_stagione: number
  potenziale_min: number
  potenziale_max: number
  fotoFirmata?: string
  giocatore: { nome: string; posizioni: string[]; overall: number; eta: number; nazionalita: string | null; foto_url: string | null }
}

const ROLE_ORDER: Record<string, number> = { GK: 0, DEF: 1, MID: 2, ATT: 3 }
const DEF = new Set(['LB', 'CB', 'RB', 'LWB', 'RWB'])
const MID = new Set(['CDM', 'CM', 'CAM', 'LM', 'RM'])

function department(position = '') {
  if (position === 'GK') return 'GK'
  if (DEF.has(position)) return 'DEF'
  if (MID.has(position)) return 'MID'
  return 'ATT'
}

function money(value: number) { return `${(value / 1_000_000).toFixed(1)} M€` }

// Durata residua del contratto. Rosso quando la squadra sta per perdere il
// giocatore: ultima stagione utile, o ritiro annunciato.
function contratto(player: RosterPlayer, stagioneCorrente: number) {
  if (player.ritiroAnnunciato) return { testo: 'ritiro a termine stag.', urgente: true }
  if (player.minutaggio?.cessione) return { testo: 'Chiede la cessione.', urgente: true }
  if (player.rinnovoTentativi >= 3) return { testo: 'Non intende rinnovare.', urgente: true }
  const residue = player.contrattoScadenza - stagioneCorrente
  if (residue <= 0 && player.opzioneContratto === 'squadra') return { testo: 'opzione da decidere', urgente: true }
  if (residue <= 0 && player.opzioneContratto === 'giocatore') return { testo: 'ultima stagione · opz. giocatore', urgente: true }
  if (residue <= 0) return { testo: 'ultima stagione', urgente: true }
  const opzione = player.opzioneContratto ? ` +1 ${player.opzioneContratto === 'squadra' ? 'opz. squadra' : 'opz. giocatore'}` : ''
  // «ancora 1 stagione» si leggeva come «ne resta una sola», mentre contava quelle DOPO questa: un contratto di due
  // stagioni appena firmato sembrava di una (segnalazione del 15/11/2026). Ora si dice fino a quando dura.
  return { testo: `fino alla stagione ${player.contrattoScadenza}${opzione}`, urgente: false }
}

// Anteprima della buonuscita che chiederà svincola_giocatore: meta' (per
// difetto) dell'ingaggio delle stagioni residue dopo quella in corso, zero
// se e' l'ultimo anno o se ha gia' annunciato il ritiro. La cifra vera la
// ricalcola comunque il server: questa e' solo per mostrarla prima di
// chiedere conferma.
function buonuscita(player: RosterPlayer, stagioneCorrente: number) {
  if (player.ritiroAnnunciato) return 0
  const residue = Math.max(0, player.contrattoScadenza - stagioneCorrente)
  return Math.floor((residue * player.ingaggio) / 2)
}

// Un ragazzo rilasciato dal vivaio che pesa ancora sul tetto (16/12/2026): resta all'asta UNDER finche' nessuno lo
// prende, la squadra non lo richiama o finiscono le giornate che gli restavano.
type RilasciatoVivaio = { id: number; nome: string; posizioni: string[]; overall: number; eta: number; ingaggio: number; giornate: number; foto?: string; playerId: number }
type Svincolato = { id: number; nome: string; posizioni: string[]; overall: number; eta: number; ingaggio: number; contrattoScadenza: number; foto?: string; richiamatoStagione: number | null }

export function TeamProfile({ membership, teamId, onNavigate, onOpenMatch, onTeamUpdated, onProponiScambio }: Props) {
  const league = membership.league as League
  const seasonData = useSeasonData(membership)
  const [tab, setTab] = useState<'sommario' | 'rosa' | 'vivaio'>('sommario')
  const [teamOverride, setTeamOverride] = useState<Team | null>(null)
  const [crestUrl, setCrestUrl] = useState<string | null>(null)
  const [players, setPlayers] = useState<RosterPlayer[]>([])
  // Svincolati ancora a carico della squadra (in stagione): restano visibili in rosa, scuriti, e si possono richiamare.
  const [svincolati, setSvincolati] = useState<Svincolato[]>([])
  // I titolari che schiero per la prossima partita (stessa regola della pagina Formazione: l'ultima
  // distinta salvata fino a quella giornata). Servono al morale di squadra: pesa chi scende in campo.
  // Capitano a requisiti (prova in LegaBot): i quattro requisiti di ogni giocatore e chi porta la fascia.
  type RequisitiCapitano = { bandiera: boolean; esperienza: boolean; anzianita: boolean; titolare: boolean; punti: number; designato: boolean; effettivo: boolean }
  const [requisitiCapitano, setRequisitiCapitano] = useState<Map<number, RequisitiCapitano>>(new Map())
  // Richieste dei giocatori (prova in LegaBot): chi ha una richiesta aperta o una promessa da mantenere.
  const [richiesteAttive, setRichiesteAttive] = useState<Map<number, 'aperta' | 'promessa'>>(new Map())
  const [nominaInCorso, setNominaInCorso] = useState(false)
  const [nominaErrore, setNominaErrore] = useState<string | null>(null)
  const caricaCapitano = useCallback(async () => {
    const { data } = await supabase.rpc('candidati_capitano', { p_league_id: league.id })
    setRequisitiCapitano(new Map(((data ?? []) as Array<{ player_instance_id: number; bandiera: boolean; esperienza: boolean; anzianita: boolean; titolare: boolean; punti: number; designato: boolean; capitano_effettivo: boolean }>)
      .map((r) => [r.player_instance_id, { bandiera: r.bandiera, esperienza: r.esperienza, anzianita: r.anzianita, titolare: r.titolare, punti: r.punti, designato: r.designato, effettivo: r.capitano_effettivo }])))
  }, [league.id])
  const [titolariSchierati, setTitolariSchierati] = useState<number[] | null>(null)
  const [richiamo, setRichiamo] = useState<{ giocatore: Svincolato; errore: string | null; inCorso: boolean } | null>(null)
  const [statRows, setStatRows] = useState<MatchPlayerStat[]>([])
  const [pagelleRows, setPagelleRows] = useState<Array<{ match_id: number; player_instance_id: number; voto: number | null; migliore_in_campo: boolean }>>([])
  const [schedaAperta, setSchedaAperta] = useState<RosterPlayer | null>(null)
  const [fotoScheda, setFotoScheda] = useState<string | undefined>(undefined)
  const [allenatore, setAllenatore] = useState<string | null>(null)
  const [rosterLoading, setRosterLoading] = useState(true)
  const [rosterError, setRosterError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [teamName, setTeamName] = useState('')
  const [sigla, setSigla] = useState('')
  const [nomeStadioCampo, setNomeStadioCampo] = useState('')
  const [crest, setCrest] = useState<CrestChoice>({ type: 'preset', value: STEMMA_SQUADRA_DEFAULT })
  const [saving, setSaving] = useState(false)
  const [stemmaAperto, setStemmaAperto] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [releasePending, setReleasePending] = useState(false)
  const [releaseError, setReleaseError] = useState<string | null>(null)
  const [rosterNotice, setRosterNotice] = useState<string | null>(null)
  const [scelte, setScelte] = useState<Scelta[]>([])
  const [scelteLoading, setScelteLoading] = useState(true)
  const [vivaioProspetti, setVivaioProspetti] = useState<VivaioProspetto[]>([])
  const [vivaioLoading, setVivaioLoading] = useState(true)
  const [vivaioErrore, setVivaioErrore] = useState<string | null>(null)
  const [vivaioSlotMassimi, setVivaioSlotMassimi] = useState(1)
  // Scheda di un prospetto del vivaio (19/10/2026): attributi, ruoli e training come per la rosa.
  type SchedaVivaio = { posizioni: string[]; attributi: Record<string, number | null>; specializzazione_attiva: string | null; cambio: { id: number; ruolo_precedente: string; ruolo_target: string; avviato_giornata: number; completa_giornata: number } | null }
  const [vivaioAperto, setVivaioAperto] = useState<{ prospetto: VivaioProspetto; scheda: SchedaVivaio } | null>(null)
  const [vivaioAzioneInCorso, setVivaioAzioneInCorso] = useState<number | null>(null)
  const [vivaioConferma, setVivaioConferma] = useState<number | null>(null)
  const [vivaioRilasciati, setVivaioRilasciati] = useState<RilasciatoVivaio[]>([])
  const [richiamoVivaio, setRichiamoVivaio] = useState<{ ragazzo: RilasciatoVivaio; errore: string | null; inCorso: boolean } | null>(null)
  const [vivaioTrattativa, setVivaioTrattativa] = useState<{
    id: number
    proposta: PropostaPromozione | null
    esito: EsitoPromozione | null
    errore: string | null
    inCorso: boolean
    offertaM: string
    durata: number
    opzione: OpzioneContratto | null
    gradino: GradinoMinutaggio | null
  } | null>(null)
  const [cambiRuolo, setCambiRuolo] = useState<Map<number, CambioRuoloRiga>>(new Map())
  const [prestitiUsati, setPrestitiUsati] = useState(0)
  const [specializzazioni, setSpecializzazioni] = useState<Map<number, SpecializzazioneRiga>>(new Map())
  const team = teamOverride?.id === teamId ? teamOverride : seasonData.teamById.get(teamId)
  const ownTeam = teamId === membership.id
  const giornataProssima = seasonData.nextFixture?.giornata
  useEffect(() => { if (ownTeam && league.conferenze_stampa) void caricaCapitano() }, [ownTeam, league.conferenze_stampa, caricaCapitano])
  useEffect(() => {
    if (!ownTeam || !league.conferenze_stampa) return
    let vivo = true
    void supabase.from('richieste_giocatori').select('player_instance_id, stato, scade_il').eq('team_id', membership.id).in('stato', ['aperta', 'promessa'])
      .then(({ data }) => {
        if (!vivo) return
        setRichiesteAttive(new Map(((data ?? []) as Array<{ player_instance_id: number; stato: 'aperta' | 'promessa'; scade_il: string }>)
          .filter((r) => r.stato === 'promessa' || new Date(r.scade_il).getTime() > Date.now())
          .map((r) => [r.player_instance_id, r.stato])))
      })
    return () => { vivo = false }
  }, [ownTeam, league.conferenze_stampa, membership.id])
  useEffect(() => {
    if (!ownTeam || !league.conferenze_stampa || seasonData.loading) return
    let vivo = true
    const target = giornataProssima ?? (league.fase_carriera === 'offseason' ? 1 : league.giornate_totali)
    void supabase.from('lineups').select('titolari').eq('league_id', league.id).eq('team_id', membership.id)
      .lte('giornata', target).order('automatica', { ascending: true }).order('giornata', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { if (vivo) setTitolariSchierati(((data?.titolari ?? []) as number[]).filter((id) => id > 0)) })
    return () => { vivo = false }
  }, [ownTeam, league.conferenze_stampa, league.id, league.fase_carriera, league.giornate_totali, membership.id, giornataProssima, seasonData.loading])
  const fase = useFaseSquadra(league.id, teamId, seasonData.season?.id)
  // Sfondo dell'hero: il logo della squadra stessa, non quello di fase (quello
  // resta solo in Overview). Un preset risolve subito a un file statico; uno
  // stemma caricato ha bisogno della URL firmata già recuperata per il <Crest>.
  const crestBgUrl = team?.stemma_url?.startsWith('preset:')
    ? stemmaPresetDaValore(team.stemma_url)?.src ?? null
    : crestUrl

  // Notifica di successo (svincolo): sparisce da sola dopo 2 secondi. Il
  // cleanup annulla il timer se nel frattempo arriva un altro avviso o si
  // cambia pagina, altrimenti un timer vecchio spegnerebbe quello nuovo.
  useEffect(() => {
    if (!rosterNotice) return
    const timer = window.setTimeout(() => setRosterNotice(null), 2000)
    return () => window.clearTimeout(timer)
  }, [rosterNotice])

  // Il nome dell'allenatore e' leggibile solo fra chi condivide una lega
  // (policy profiles_lettura): fuori dalla lega la query non restituisce nulla.
  useEffect(() => {
    let active = true
    async function loadAllenatore() {
      if (!team?.user_id) { setAllenatore(null); return }
      const { data } = await supabase.from('profiles').select('nome_allenatore').eq('user_id', team.user_id).maybeSingle()
      if (active) setAllenatore((data as { nome_allenatore: string } | null)?.nome_allenatore ?? null)
    }
    void loadAllenatore()
    return () => { active = false }
  }, [team?.user_id])

  useEffect(() => {
    let active = true
    async function loadCrest() {
      if (!team?.stemma_url || team.stemma_url.startsWith('preset:')) { setCrestUrl(null); return }
      const { data } = await firmaStemma(team.stemma_url)
      if (active) setCrestUrl(data?.signedUrl ?? null)
    }
    void loadCrest()
    return () => { active = false }
  }, [team?.stemma_url])

  // Anteprima della disponibilita': la verifica vera e' il vincolo unique
  // lato database, questa evita solo di scoprirlo al salvataggio.
  const siglaOccupataDa = useMemo(
    () => seasonData.teams.find((t) => t.id !== teamId && t.sigla === sigla) ?? null,
    [seasonData.teams, teamId, sigla]
  )
  const siglaValida = /^[A-Z0-9]{3}$/.test(sigla)

  const stemmiUsati = useMemo(
    () => seasonData.teams.filter((t) => t.attiva && t.id !== teamId).map((t) => t.stemma_url).filter((value): value is string => !!value),
    [seasonData.teams, teamId]
  )

  useEffect(() => {
    if (!team) return
    setTeamName(team.nome)
    setSigla(team.sigla ?? '')
    setNomeStadioCampo(team.nome_stadio ?? '')
    setCrest(team.stemma_url?.startsWith('preset:')
      ? { type: 'preset', value: team.stemma_url }
      : team.stemma_url && crestUrl
        ? { type: 'existing', value: team.stemma_url, previewUrl: crestUrl }
        : { type: 'preset', value: STEMMA_SQUADRA_DEFAULT })
  }, [team, crestUrl])

  async function caricaSvincolati() {
    const { data: righe } = await supabase.from('player_instances')
      .select('id, player_id, overall_corrente, eta_corrente, ingaggio, contratto_scadenza, richiamato_stagione, posizioni_override')
      .eq('league_id', league.id).eq('peso_team_id', teamId).is('team_id', null).eq('ritirato', false)
      .gte('contratto_scadenza', league.stagione_corrente)
    const lista = righe ?? []
    if (!lista.length) { setSvincolati([]); return }
    const { data: anagrafica } = await supabase.from('players').select('id, nome, posizioni, foto_url').in('id', lista.map((r) => r.player_id))
    setSvincolati(lista.map((r) => {
      const a = (anagrafica ?? []).find((x) => x.id === r.player_id)
      return {
        id: r.id, nome: a?.nome ?? 'Giocatore', posizioni: r.posizioni_override ?? a?.posizioni ?? [], overall: r.overall_corrente, eta: r.eta_corrente,
        ingaggio: r.ingaggio, contrattoScadenza: r.contratto_scadenza, foto: urlFotoGiocatore(a?.foto_url ?? null) ?? undefined, richiamatoStagione: r.richiamato_stagione,
      }
    }))
  }

  async function confermaRichiamo() {
    if (!richiamo) return
    setRichiamo({ ...richiamo, inCorso: true, errore: null })
    const { error } = await supabase.rpc('richiama_svincolato', { p_instance_id: richiamo.giocatore.id })
    if (error) { setRichiamo({ ...richiamo, inCorso: false, errore: error.message }); return }
    setRichiamo(null)
    setRosterNotice(`${richiamo.giocatore.nome} è tornato in rosa con il suo contratto.`)
    await caricaRoster()
  }

  const caricaRoster = useCallback(async () => {
      setRosterLoading(true)
      setRosterError(null)
      // Le statistiche si leggono a pagine: il server non da' piu' di 1000 righe per volta, e una squadra le supera
      // dopo un paio di stagioni. Lette in un colpo solo, le ultime partite restavano fuori e i minuti della stagione
      // in corso risultavano 0 (12/11/2026). L'ordine per id garantisce che le pagine non si sovrappongano.
      const aPagine = async (tabella: 'match_stats' | 'pagelle', colonne: string) => {
        const PAGINA = 1000, righe: unknown[] = []
        for (let da = 0; ; da += PAGINA) {
          const { data, error } = await supabase.from(tabella).select(colonne)
            .eq('league_id', league.id).eq('team_id', teamId).order('id', { ascending: true }).range(da, da + PAGINA - 1)
          if (error) return { data: null, error }
          righe.push(...(data ?? []))
          if ((data ?? []).length < PAGINA) return { data: righe, error: null }
        }
      }
      const statisticheSquadra = () => aPagine('match_stats', 'match_id, player_instance_id, minuti, gol, assist, tiri, tiri_porta, passaggi_tentati, passaggi_riusciti, contrasti_vinti, dribbling')
      const [instancesResult, statsResult, cambiRuoloResult, specializzazioniResult] = await Promise.all([
        supabase.from('player_instances').select('id, player_id, overall_corrente, overall_inizio_stagione, eta_corrente, ingaggio, numero_maglia, condizione, infortunato_fino_a, squalificato_fino_a, ritiro_annunciato, morale, contratto_scadenza, opzione_contratto, rinnovo_stagione, rinnovo_tentativi, sul_mercato, posizioni_override, specializzazione_attiva, prestito_id').eq('league_id', league.id).eq('team_id', teamId),
        statisticheSquadra(),
        supabase.from('cambi_ruolo').select('id, player_instance_id, ruolo_precedente, ruolo_target, avviato_giornata, completa_giornata, pronto_il').eq('league_id', league.id).eq('team_id', teamId).is('completato_il', null),
        supabase.from('specializzazioni_giocatore').select('id, player_instance_id, specializzazione_precedente, specializzazione_target, avviato_giornata, completa_giornata').eq('league_id', league.id).eq('team_id', teamId).is('completato_il', null),
      ])
      // Prestiti della stagione: quanti ne ha usati la squadra e dove gioca chi e' fuori.
      const { data: righePrestiti } = await supabase.from('prestiti')
        .select('id, player_instance_id, esito, club_prestito(nome, logo)').eq('team_id', teamId).eq('stagione', league.stagione_corrente)
      type RigaPrestito = { id: number; player_instance_id: number; esito: string; club_prestito: { nome: string; logo: string } | null }
      const prestitiRighe = (righePrestiti ?? []) as unknown as RigaPrestito[]
      setPrestitiUsati(prestitiRighe.length)
      const prestitoPerId = new Map(prestitiRighe.map((riga) => [riga.id, riga]))
      const prestatiStagione = new Set(prestitiRighe.map((riga) => riga.player_instance_id))
      // Le pagelle non sono indispensabili: se mancano la rosa si vede lo stesso.
      const { data: righePagelle } = await aPagine('pagelle', 'match_id, player_instance_id, voto, migliore_in_campo')
      setPagelleRows(((righePagelle ?? []) as { match_id: number; player_instance_id: number; voto: number | string | null; migliore_in_campo: boolean }[]).map((r) => ({ ...r, voto: r.voto === null ? null : Number(r.voto) })))
      setCambiRuolo(new Map(((cambiRuoloResult.data ?? []) as CambioRuoloRiga[]).map((riga) => [riga.player_instance_id, riga])))
      setSpecializzazioni(new Map(((specializzazioniResult.data ?? []) as SpecializzazioneRiga[]).map((riga) => [riga.player_instance_id, riga])))
      const firstError = instancesResult.error ?? statsResult.error
      if (firstError) { setRosterError(firstError.message); setRosterLoading(false); return }
      const instances = instancesResult.data ?? []
      const playerIds = instances.map((item) => item.player_id)
      const [{ data: catalog, error: catalogError }, attributiVeri] = await Promise.all([
        playerIds.length
          ? supabase.from('players').select('id, nome, nome_completo, club, nazionalita, posizioni, piede, altezza, attributi, foto_url, mentalita_bandiera, mentalita_economia, mentalita_vittorie').in('id', playerIds)
          : Promise.resolve({ data: [], error: null }),
        attributiCorrenti(instances.map((item) => item.id)),
      ])
      if (catalogError) { setRosterError(catalogError.message); setRosterLoading(false); return }
      const catalogById = new Map((catalog ?? []).map((item) => [item.id, item]))
      const totals = new Map<number, { minuti: number; gol: number; assist: number }>()
      for (const stat of (statsResult.data ?? []) as MatchPlayerStat[]) {
        const total = totals.get(stat.player_instance_id) ?? { minuti: 0, gol: 0, assist: 0 }
        total.minuti += stat.minuti; total.gol += stat.gol; total.assist += stat.assist
        totals.set(stat.player_instance_id, total)
      }
      const loaded = instances.map((instance) => {
        const info = catalogById.get(instance.player_id)
        const total = totals.get(instance.id) ?? { minuti: 0, gol: 0, assist: 0 }
        return {
          id: instance.id, playerId: instance.player_id, nome: info?.nome ?? `Giocatore ${instance.id}`, nomeEsteso: info?.nome_completo ?? null, club: info?.club ?? '—',
          nazionalita: info?.nazionalita ?? null, posizioni: instance.posizioni_override ?? info?.posizioni ?? [],
          overall: instance.overall_corrente, eta: instance.eta_corrente, ingaggio: instance.ingaggio,
          // Quanto e' cresciuto o calato da inizio stagione. Il riferimento e'
          // riportato a overall_corrente alla nascita di ogni stagione, quindi
          // il conto riparte da zero a ogni annata.
          deltaOverall: instance.overall_corrente - instance.overall_inizio_stagione,
          condizione: instance.condizione, infortunatoFinoA: instance.infortunato_fino_a, squalificatoFinoA: instance.squalificato_fino_a, piede: info?.piede ?? null, altezza: info?.altezza ?? null,
          // Gli attributi veri (crescita + piano di sviluppo), quelli con cui
          // gioca: vedi lib/attributiGiocatore. Il catalogo resta solo come
          // riserva se la chiamata fallisce.
          attributi: (attributiVeri.get(instance.id) ?? info?.attributi ?? {}) as Record<string, number | null>,
          foto_url: info?.foto_url ?? null,
          ritiroAnnunciato: instance.ritiro_annunciato,
          specializzazioneAttiva: instance.specializzazione_attiva,
          morale: instance.morale,
          contrattoScadenza: instance.contratto_scadenza,
          numeroMaglia: (instance as { numero_maglia?: number | null }).numero_maglia ?? null,
          opzioneContratto: instance.opzione_contratto ?? null,
          rinnovoStagione: instance.rinnovo_stagione,
          rinnovoTentativi: instance.rinnovo_tentativi,
          sulMercato: instance.sul_mercato,
          prestitoClub: instance.prestito_id ? prestitoPerId.get(instance.prestito_id)?.club_prestito ?? { nome: 'Club in prestito', logo: '' } : null,
          prestatoStagione: prestatiStagione.has(instance.id),
          mentalita: {
            bandiera: info?.mentalita_bandiera ?? 33,
            economia: info?.mentalita_economia ?? 33,
            vittorie: info?.mentalita_vittorie ?? 34,
          },
          ...total,
        }
      }).sort((left, right) => ROLE_ORDER[department(left.posizioni[0])] - ROLE_ORDER[department(right.posizioni[0])] || right.overall - left.overall || left.nome.localeCompare(right.nome, 'it'))
      const fotoPerId = new Map(await Promise.all(
        loaded.filter((p) => p.foto_url).map(async (p) => {
          return [p.id, urlFotoGiocatore(p.foto_url)] as const
        })
      ))
      // Gradini di minutaggio: calcolati dal database (quello automatico dipende
      // dalla gerarchia della rosa). Se la chiamata fallisce la rosa si vede lo stesso.
      const { data: righeGradini } = league.tattiche_attive
        ? await supabase.rpc('gradini_squadra', { p_team_id: teamId })
        : { data: null }
      const gradini = new Map(((righeGradini ?? []) as { player_instance_id: number; gradino: GradinoMinutaggio; trattato: boolean; richiamo: boolean | null; cessione: boolean; richiesto: GradinoMinutaggio | null; minuti_pct: number | string | null }[])
        .map((g) => [g.player_instance_id, { gradino: g.gradino, trattato: g.trattato, richiamo: Boolean(g.richiamo), cessione: g.cessione, richiesto: g.richiesto, minutiPct: g.minuti_pct == null ? null : Number(g.minuti_pct) }]))
      setPlayers(loaded.map((p) => ({ ...p, fotoFirmata: fotoPerId.get(p.id), minutaggio: gradini.get(p.id) })))
      setStatRows((statsResult.data ?? []) as MatchPlayerStat[]); setRosterLoading(false)
      void caricaSvincolati()
  }, [league.id, league.tattiche_attive, teamId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void caricaRoster() }, [caricaRoster])

  // Scelte ancora scambiabili (le usate/svuotate non sono piu' un asset):
  // visibili a tutta la lega, servono a chi guarda una squadra avversaria
  // per valutare se proporre uno scambio che le coinvolga.
  useEffect(() => {
    let active = true
    async function loadScelte() {
      setScelteLoading(true)
      const { data } = await supabase.from('scelte_draft')
        .select('id, team_origine_id, team_proprietario_id, stagione, finestra, posizione, stato')
        .eq('league_id', league.id).eq('team_proprietario_id', teamId)
        .in('stato', ['futura', 'determinata'])
        .order('stagione')
      // ON prima di OFF a parita' di stagione: l'ordine alfabetico di
      // .order('finestra') metterebbe "off" prima di "on".
      const ordinate = ((data ?? []) as Scelta[]).sort((a, b) =>
        a.stagione - b.stagione || (a.finestra === b.finestra ? 0 : a.finestra === 'on' ? -1 : 1))
      if (active) { setScelte(ordinate); setScelteLoading(false) }
    }
    void loadScelte()
    return () => { active = false }
  }, [league.id, teamId])

  // Chi e' in cantera e' visibile a tutta la lega (stessa policy delle
  // scelte, scoutare gli avversari e' voluto): l'overall e' sempre quello
  // vero, il potenziale nascosto NON viene mai richiesto al client — la
  // fascia (ne' centrata sul valore vero, ne' calcolabile a ritroso) arriva
  // gia' pronta da public.fascia_potenziale_giocatori, che si stringe
  // salendo di livello VIVAIO della squadra proprietaria.
  const caricaVivaio = useCallback(async () => {
    setVivaioLoading(true); setVivaioErrore(null)
    const [prospettiResult, tabellaResult, risorseResult] = await Promise.all([
      supabase.from('vivaio_prospetti')
        .select('id, ingaggio, entrata_stagione, giornate_rimanenti, promozione_tentativi, overall_inizio_stagione, player_id, posizioni_override, eta_corrente, giocatore:players(nome, posizioni, overall, eta, nazionalita, foto_url)')
        .eq('league_id', league.id).eq('team_id', teamId),
      supabase.rpc('tabella_risorse'),
      supabase.from('team_risorse').select('livello_vivaio').eq('team_id', teamId).maybeSingle(),
    ])
    if (prospettiResult.error) { setVivaioErrore(prospettiResult.error.message); setVivaioLoading(false); return }
    const livello = (risorseResult.data as { livello_vivaio: number } | null)?.livello_vivaio ?? 0
    const scala = (tabellaResult.data as { rami?: { vivaio?: { slot: number }[] } } | null)?.rami?.vivaio
    setVivaioSlotMassimi(scala?.[livello]?.slot ?? 1)
    // Dopo un cambio ruolo completato valgono posizioni_override (come nella scheda giocatore), non le posizioni del catalogo.
    // L'eta' e' quella del vivaio, che sale a ogni stagione (dal 20/11/2026), non quella del catalogo.
    const righe = ((prospettiResult.data ?? []) as unknown as (VivaioProspetto & { player_id: number; posizioni_override: string[] | null; eta_corrente: number | null })[])
      .map((r) => ({ ...r, giocatore: { ...r.giocatore, eta: r.eta_corrente ?? r.giocatore.eta, posizioni: r.posizioni_override?.length ? r.posizioni_override : r.giocatore.posizioni } }))
    if (righe.length === 0) { setVivaioProspetti([]); setVivaioLoading(false); return }
    const { data: fasce } = await supabase.rpc('fascia_potenziale_giocatori', {
      p_player_ids: righe.map((r) => r.player_id), p_team_id: teamId,
    })
    const fasciaPerId = new Map<number, { player_id: number; potenziale_min: number; potenziale_max: number }>(
      (fasce ?? []).map((f: { player_id: number; potenziale_min: number; potenziale_max: number }) => [f.player_id, f]))
    const fotoPerId = new Map(await Promise.all(
      righe.filter((r) => r.giocatore.foto_url).map(async (r) => {
        return [r.id, urlFotoGiocatore(r.giocatore.foto_url)] as const
      })
    ))
    setVivaioProspetti(righe.map((r) => ({
      ...r,
      potenziale_min: fasciaPerId.get(r.player_id)?.potenziale_min ?? r.giocatore.overall,
      potenziale_max: fasciaPerId.get(r.player_id)?.potenziale_max ?? r.giocatore.overall,
      fotoFirmata: fotoPerId.get(r.id),
    })))
    setVivaioLoading(false)
  }, [league.id, teamId])

  useEffect(() => { void caricaVivaio() }, [caricaVivaio])

  const caricaRilasciati = useCallback(async () => {
    const { data } = await supabase.from('vivaio_rilasciati')
      .select('id, ingaggio, giornate_rimanenti, player_id, prospetto, giocatore:players(nome, posizioni, overall, eta, foto_url)')
      .eq('league_id', league.id).eq('team_id', teamId).gte('stagione', league.stagione_corrente).gt('giornate_rimanenti', 0)
    const righe = (data ?? []) as unknown as Array<{ id: number; ingaggio: number; giornate_rimanenti: number; player_id: number
      prospetto: { eta_corrente?: number | null; posizioni_override?: string[] | null } | null
      giocatore: { nome: string; posizioni: string[]; overall: number; eta: number; foto_url: string | null } | null }>
    setVivaioRilasciati(righe.map((r) => ({
      id: r.id, playerId: r.player_id, nome: r.giocatore?.nome ?? 'Ragazzo', overall: r.giocatore?.overall ?? 0, ingaggio: r.ingaggio, giornate: r.giornate_rimanenti,
      eta: r.prospetto?.eta_corrente ?? r.giocatore?.eta ?? 15,
      posizioni: r.prospetto?.posizioni_override?.length ? r.prospetto.posizioni_override : r.giocatore?.posizioni ?? [],
      foto: urlFotoGiocatore(r.giocatore?.foto_url ?? null) ?? undefined,
    })))
  }, [league.id, league.stagione_corrente, teamId])

  useEffect(() => { void caricaRilasciati() }, [caricaRilasciati])

  async function confermaRichiamoVivaio() {
    if (!richiamoVivaio) return
    setRichiamoVivaio({ ...richiamoVivaio, inCorso: true, errore: null })
    const { error } = await supabase.rpc('richiama_vivaio', { p_rilascio_id: richiamoVivaio.ragazzo.id })
    if (error) { setRichiamoVivaio({ ...richiamoVivaio, inCorso: false, errore: error.message }); return }
    setRichiamoVivaio(null)
    await Promise.all([caricaVivaio(), caricaRilasciati()])
  }

  async function rilascia(id: number) {
    setVivaioAzioneInCorso(id); setVivaioErrore(null)
    const { error } = await supabase.rpc('rilascia_vivaio', { p_vivaio_id: id })
    setVivaioAzioneInCorso(null)
    setVivaioConferma(null)
    if (error) { setVivaioErrore(error.message); return }
    await Promise.all([caricaVivaio(), caricaRilasciati()])
  }

  // La promozione non assegna piu' l'ingaggio in automatico: si tratta come
  // un vero primo contratto, stessa meccanica del rinnovo dei giocatori gia'
  // in rosa (richiesta -> controfferta -> accettato/rifiutato, 3 tentativi).
  // A differenza del rinnovo pero' non si riapre mai: esauriti i tentativi
  // resta chiusa per sempre (deciso con l'utente), il prospetto aspetta solo
  // che scada il countdown in giornate.
  async function apriTrattativaPromozione(id: number) {
    setVivaioTrattativa({ id, proposta: null, esito: null, errore: null, inCorso: true, offertaM: '', durata: 1, opzione: null, gradino: null })
    const { data, error } = await supabase.rpc('proposta_promozione', { p_vivaio_id: id })
    if (error) { setVivaioTrattativa((corrente) => corrente && corrente.id === id ? { ...corrente, inCorso: false, errore: error.message } : corrente); return }
    const proposta = data as PropostaPromozione
    setVivaioTrattativa((corrente) => corrente && corrente.id === id ? { ...corrente, inCorso: false, proposta, gradino: proposta.gradini?.length ? proposta.gradino_richiesto ?? null : null, offertaM: formatoMilioni(richiestaPromozione(proposta, 1, null, proposta.gradino_richiesto ?? null)) } : corrente)
  }

  async function inviaOffertaPromozione() {
    const trattativa = vivaioTrattativa
    if (!trattativa || !trattativa.proposta) return
    const offertaEuro = Math.round(parseFloat(trattativa.offertaM.replace(',', '.')) * 10) * 100_000
    if (!Number.isFinite(offertaEuro) || offertaEuro < 500_000) return
    setVivaioTrattativa({ ...trattativa, inCorso: true, errore: null })
    const { data, error } = await supabase.rpc('offri_promozione', { p_vivaio_id: trattativa.id, p_ingaggio: offertaEuro, p_durata: trattativa.durata, p_opzione: trattativa.opzione, ...(trattativa.gradino ? { p_minutaggio: trattativa.gradino } : {}) })
    if (error) { setVivaioTrattativa({ ...trattativa, inCorso: false, errore: error.message }); return }
    const esito = data as EsitoPromozione
    setVivaioTrattativa({ ...trattativa, inCorso: false, esito })
    if (esito.esito === 'accettato') {
      await caricaVivaio()
      await onTeamUpdated()
    }
  }

  // Prima giornata ancora da giocare: stima locale per il conto alla
  // rovescia del cambio ruolo, il server e' comunque l'unica fonte vera.
  // Senza partite da giocare (off-season, fine playoff) e' quella dopo l'ultima in calendario, come
  // private.giornata_training: gli allenamenti avviati ora partono da li'.
  const prossimaGiornata = useMemo(() => {
    const programmate = seasonData.fixtures.filter((f) => f.stato === 'programmata').map((f) => f.giornata)
    if (programmate.length) return Math.min(...programmate)
    return seasonData.fixtures.length ? Math.max(...seasonData.fixtures.map((f) => f.giornata)) + 1 : null
  }, [seasonData.fixtures])

  async function apriSchedaVivaio(prospetto: VivaioProspetto) {
    const { data, error } = await supabase.rpc('vivaio_scheda', { p_vivaio_id: prospetto.id })
    if (error || !data) { setVivaioErrore(error?.message ?? 'Scheda non disponibile.'); return }
    setVivaioAperto({ prospetto, scheda: data as SchedaVivaio })
  }
  async function ricaricaSchedaVivaio() {
    if (!vivaioAperto) return
    const { data } = await supabase.rpc('vivaio_scheda', { p_vivaio_id: vivaioAperto.prospetto.id })
    if (data) setVivaioAperto((v) => (v ? { ...v, scheda: data as SchedaVivaio } : v))
  }
  async function caricaOpzioniSpecVivaio(vivaioId: number) {
    const { data, error } = await supabase.rpc('specializzazioni_disponibili_vivaio', { p_vivaio_id: vivaioId })
    if (error) throw new Error(error.message)
    const catalogo = (data ?? {}) as Record<string, { etichetta: string; crescita_pct: Record<string, number>; attivo: boolean }>
    const ordine = (voce: { chiave: string; attivo: boolean }) => (voce.attivo ? 0 : voce.chiave === 'bilanciato' ? 2 : 1)
    return Object.entries(catalogo).map(([chiave, valore]) => ({
      chiave, etichetta: valore.etichetta, attivo: valore.attivo,
      crescita: Object.entries(valore.crescita_pct ?? {}).sort((a, b) => b[1] - a[1]) as Array<[string, number]>,
    })).filter((voce) => !(voce.chiave === 'bilanciato' && voce.attivo))
      .sort((a, b) => ordine(a) - ordine(b) || a.etichetta.localeCompare(b.etichetta, 'it'))
  }

  async function caricaTargetCambioRuolo(instanceId: number) {
    const { data, error } = await supabase.rpc('ruoli_target_cambio', { p_instance_id: instanceId })
    if (error) throw new Error(error.message)
    return (data ?? []) as string[]
  }

  async function avviaCambioRuolo(instanceId: number, ruoloTarget: string) {
    const { error } = await supabase.rpc('avvia_cambio_ruolo', { p_instance_id: instanceId, p_ruolo_target: ruoloTarget })
    if (error) throw new Error(error.message)
    await caricaRoster()
  }

  async function confermaCambioRuolo(instanceId: number) {
    const cambio = cambiRuolo.get(instanceId)
    if (!cambio) return {}
    const { data, error } = await supabase.rpc('conferma_cambio_ruolo', { p_id: cambio.id })
    if (error) throw new Error(error.message)
    await caricaRoster()
    return ((data as { variazioni?: Record<string, number> } | null)?.variazioni ?? {})
  }

  async function annullaCambioRuolo(instanceId: number) {
    const cambio = cambiRuolo.get(instanceId)
    if (!cambio) return
    const { error } = await supabase.rpc('annulla_cambio_ruolo', { p_id: cambio.id })
    if (error) throw new Error(error.message)
    await caricaRoster()
  }

  async function caricaCatalogoSpecializzazioni(instanceId: number) {
    const { data, error } = await supabase.rpc('specializzazioni_disponibili', { p_instance_id: instanceId })
    if (error) throw new Error(error.message)
    const catalogo = (data ?? {}) as Record<string, { etichetta: string; crescita_pct: Record<string, number>; attivo: boolean }>
    return Object.entries(catalogo).map(([chiave, valore]) => ({
      chiave, etichetta: valore.etichetta, attivo: valore.attivo,
      crescita: Object.entries(valore.crescita_pct ?? {}).sort((a, b) => b[1] - a[1]),
    }))
  }

  // Il piano attuale resta in elenco, segnato come tale e non selezionabile
  // (il server rifiuta di riavviarlo). "Bilanciato" compare solo per chi ha un
  // piano da lasciare: senza piano equivale gia' a non allenare.
  async function caricaOpzioniSpecializzazione(instanceId: number) {
    const catalogo = await caricaCatalogoSpecializzazioni(instanceId)
    const ordine = (voce: { chiave: string; attivo: boolean }) => (voce.attivo ? 0 : voce.chiave === 'bilanciato' ? 2 : 1)
    return catalogo
      .filter((voce) => !(voce.chiave === 'bilanciato' && voce.attivo))
      .sort((a, b) => ordine(a) - ordine(b) || a.etichetta.localeCompare(b.etichetta, 'it'))
  }

  async function avviaSpecializzazione(instanceId: number, specializzazione: string) {
    const { error } = await supabase.rpc('avvia_specializzazione', { p_instance_id: instanceId, p_specializzazione: specializzazione })
    if (error) throw new Error(error.message)
    await caricaRoster()
  }

  async function annullaSpecializzazione(instanceId: number) {
    const allenamento = specializzazioni.get(instanceId)
    if (!allenamento) return
    const { error } = await supabase.rpc('annulla_specializzazione', { p_id: allenamento.id })
    if (error) throw new Error(error.message)
    await caricaRoster()
  }

  const standing = seasonData.standings.find((item) => item.team_id === teamId)
  const recentFixtures = useMemo(() => [...seasonData.fixtures].reverse().filter((fixture) => fixture.stato === 'simulata' && (fixture.home_team_id === teamId || fixture.away_team_id === teamId)).slice(0, 5), [seasonData.fixtures, teamId])

  // Esito dal punto di vista di questa squadra: serve sia ai chip della forma
  // sia alla striscia colorata di ogni risultato.
  const esitoDi = useCallback((fixture: Fixture) => {
    const match = seasonData.matchByFixture.get(fixture.id)
    if (!match) return null
    const inCasa = fixture.home_team_id === teamId
    const propri = inCasa ? match.gol_home : match.gol_away
    const subiti = inCasa ? match.gol_away : match.gol_home
    return propri > subiti ? 'V' : propri < subiti ? 'P' : 'N'
  }, [seasonData.matchByFixture, teamId])

  const forma = useMemo(() => [...recentFixtures].reverse().map(esitoDi).filter((esito): esito is 'V' | 'N' | 'P' => esito !== null), [recentFixtures, esitoDi])
  const totalWage = players.reduce((sum, player) => sum + player.ingaggio, 0)

  // Gol subiti dalla squadra in ogni partita: serve per la porta inviolata,
  // che non e' un dato del singolo giocatore ma della squadra in cui giocava.
  const subitiPerPartita = useMemo(() => {
    const mappa = new Map<number, number>()
    for (const match of seasonData.matches) {
      const fixture = seasonData.fixtures.find((item) => item.id === match.fixture_id)
      if (!fixture) continue
      if (fixture.home_team_id === teamId) mappa.set(match.id, match.gol_away)
      else if (fixture.away_team_id === teamId) mappa.set(match.id, match.gol_home)
    }
    return mappa
  }, [seasonData.matches, seasonData.fixtures, teamId])

  const statsPerGiocatore = useMemo(() => {
    const mappa = new Map<number, StatsStagione>()
    // Solo la stagione corrente: sono «le statistiche di stagione», e la
    // percentuale di minuti accanto ai minuti e' misurata sulla stessa stagione.
    const partiteStagione = new Set(seasonData.matches.map((partita) => partita.id))
    for (const riga of statRows) {
      if (partiteStagione.size > 0 && !partiteStagione.has(riga.match_id)) continue
      const corrente = mappa.get(riga.player_instance_id) ?? {
        presenze: 0, minuti: 0, gol: 0, assist: 0, porteInviolate: 0,
        tiri: 0, tiriPorta: 0, passaggiTentati: 0, passaggiRiusciti: 0, contrastiVinti: 0, dribbling: 0,
        mediaVoto: null, migliore: 0, ultimiVoti: [],
      }
      if (riga.minuti > 0) {
        corrente.presenze += 1
        if (subitiPerPartita.get(riga.match_id) === 0) corrente.porteInviolate += 1
      }
      corrente.minuti += riga.minuti
      corrente.gol += riga.gol
      corrente.assist += riga.assist
      corrente.tiri += riga.tiri
      corrente.tiriPorta += riga.tiri_porta
      corrente.passaggiTentati += riga.passaggi_tentati
      corrente.passaggiRiusciti += riga.passaggi_riusciti
      corrente.contrastiVinti += riga.contrasti_vinti
      corrente.dribbling += riga.dribbling
      mappa.set(riga.player_instance_id, corrente)
    }
    // Media voto della STAGIONE in corso: solo le partite di questa stagione,
    // nell'ordine in cui si sono giocate.
    const ordine = new Map(seasonData.matches.map((m) => {
      const f = seasonData.fixtures.find((x) => x.id === m.fixture_id)
      return [m.id, f?.giornata ?? 0] as const
    }))
    const voti = new Map<number, { giornata: number; voto: number; migliore: boolean }[]>()
    for (const r of pagelleRows) {
      if (r.voto === null || !ordine.has(r.match_id)) continue
      const lista = voti.get(r.player_instance_id) ?? []
      lista.push({ giornata: ordine.get(r.match_id)!, voto: r.voto, migliore: r.migliore_in_campo })
      voti.set(r.player_instance_id, lista)
    }
    for (const [id, lista] of voti) {
      const corrente = mappa.get(id)
      if (!corrente) continue
      lista.sort((a, b) => b.giornata - a.giornata)
      corrente.mediaVoto = Math.round(lista.reduce((t, x) => t + x.voto, 0) / lista.length * 100) / 100
      corrente.migliore = lista.filter((x) => x.migliore).length
      corrente.ultimiVoti = lista.slice(0, 5).map((x) => x.voto)
    }
    return mappa
  }, [statRows, subitiPerPartita, pagelleRows, seasonData.matches, seasonData.fixtures])

  // Indirizzo pubblico e stabile: niente chiamata di rete, quindi niente
  // effetto asincrono da annullare.
  useEffect(() => {
    setFotoScheda(urlFotoGiocatore(schedaAperta?.foto_url))
  }, [schedaAperta])

  // Le righe di specializzazioni_giocatore/player_instances tengono solo la
  // CHIAVE (es. "box_to_box"): l'etichetta leggibile ("Box-to-box") arriva
  // dal catalogo server, la teniamo qui solo per non rifare la scelta.
  const [specEtichette, setSpecEtichette] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    let active = true
    async function caricaEtichette() {
      if (!schedaAperta) return
      try {
        const opzioni = await caricaCatalogoSpecializzazioni(schedaAperta.id)
        if (active) setSpecEtichette(new Map(opzioni.map((o) => [o.chiave, o.etichetta])))
      } catch {
        // silenzioso: sono solo etichette per il riepilogo, il pannello di
        // scelta le ricarica comunque quando si apre.
      }
    }
    void caricaEtichette()
    return () => { active = false }
  }, [schedaAperta?.id])

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    if (!team) return
    setSaving(true); setSaveError(null)
    try {
      // Solo predefiniti (o lo stemma che la squadra ha gia'): non si caricano piu' immagini.
      if (crest.type === 'upload') throw new Error('Gli stemmi personalizzati non si possono piu\' caricare: scegline uno della lista.')
      const crestPath = crest.value
      const { data, error } = await supabase.rpc('aggiorna_profilo_squadra', { p_team_id: team.id, p_nome: teamName, p_stemma_url: crestPath, p_sigla: sigla, ...(nomeStadioModificabile(league) ? { p_nome_stadio: nomeStadioCampo } : {}) })
      if (error) throw error
      const updated = data as Team
      setTeamOverride(updated)
      if (team.stemma_url && !team.stemma_url.startsWith('preset:') && team.stemma_url !== crestPath) await supabase.storage.from('team-crests').remove([team.stemma_url])
      await onTeamUpdated()
      setEditing(false)
    } catch (caught) {
      setSaveError(caught instanceof Error ? caught.message : 'Modifica della squadra non riuscita.')
    }
    setSaving(false)
  }

  function openPlayer(player: RosterPlayer) {
    setReleaseError(null)
    setRosterNotice(null)
    setSchedaAperta(player)
  }

  async function nominaCapitano() {
    if (!schedaAperta || !ownTeam) return
    setNominaInCorso(true)
    setNominaErrore(null)
    const { data, error } = await supabase.rpc('scegli_capitano', { p_league_id: league.id, p_player_instance_id: schedaAperta.id })
    setNominaInCorso(false)
    if (error) { setNominaErrore(error.message); return }
    const colpo = (data as { colpo_morale?: number } | null)?.colpo_morale ?? 0
    const nome = schedaAperta.nome
    setSchedaAperta(null)
    setRosterNotice(colpo > 0 ? `${nome} è il nuovo capitano. Chi portava la fascia ha perso ${colpo} di morale.` : `${nome} è il nuovo capitano.`)
    await caricaCapitano()
  }

  async function releasePlayer() {
    if (!schedaAperta || !ownTeam) return
    setReleasePending(true)
    setReleaseError(null)
    const player = schedaAperta
    const { error } = await supabase.rpc('svincola_giocatore', { p_instance_id: player.id })
    if (error) {
      setReleaseError(error.message)
      setReleasePending(false)
      return
    }
    setPlayers((current) => current.filter((item) => item.id !== player.id))
    setStatRows((current) => current.filter((item) => item.player_instance_id !== player.id))
    setSchedaAperta(null)
    setRosterNotice(`${player.nome} è stato svincolato: resta in fondo alla rosa come svincolato finché nessuno lo prende, e puoi richiamarlo una volta in questa stagione.`)
    setReleasePending(false)
    void caricaSvincolati()
  }

  return <main className="app-shell season-shell">
    <GameNav league={league} active="team" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>{ownTeam ? 'La tua squadra' : 'Profilo avversario'}</span></header>
    <SeasonState loading={seasonData.loading} error={seasonData.error} onRetry={seasonData.reload} />
    {ownTeam && league.tattiche_attive && <PopupSpiegazione userId={membership.user_id} hintKey="rosa-minutaggio" titolo="Il minutaggio promesso">
      <p>Ogni giocatore ha un <strong>minutaggio promesso</strong>: titolare fisso, turnover, sporadico o promessa futura (solo sotto i 21 anni). Lo vedi nella sua scheda, con tra parentesi la <strong>percentuale minima</strong> di minuti per dire che la promessa è rispettata.</p>
      <p>Nella rosa, accanto ai minuti, c'è la percentuale giocata: <strong>verde</strong> se rispetta la promessa, <strong>giallo</strong> se è un po' sotto, <strong>rosso</strong> se è molto sotto. Con il rosso il giocatore si fa sentire: prima ti scrive per chiedere più spazio, se non cambia chiede la cessione e non rinnova più il contratto.</p>
      <p>La promessa si decide al rinnovo, insieme all'ingaggio: più minuti prometti, meno chiede. Quanto spazio chiede ognuno dipende dal suo livello rispetto agli altri giocatori della lega. Nella scheda trovi anche i <strong>ruoli in campo</strong> per cui è più adatto.</p>
    </PopupSpiegazione>}
    {!seasonData.loading && !seasonData.error && team && <>
      {/* Sfondo a piena larghezza come in Overview (fuori da season-page
          apposta, cosi' tocca i bordi), ma qui e' il logo della squadra
          stessa, satinato e sfocato — quello di fase resta solo in
          Overview, dove indica la competizione e non la squadra. */}
      <section className={`team-profile-hero team-profile-hero--${fase}`}>
        {crestBgUrl && <div className="team-profile-hero__vetro" style={{ backgroundImage: `url(${crestBgUrl})` }} aria-hidden="true" />}
        <div className="team-profile-hero__inner">
          <button type="button" className="team-profile-crest" aria-label="Ingrandisci lo stemma" onClick={() => setStemmaAperto(true)}><Crest value={team.stemma_url} stelle={team?.titoli_title} imageUrl={crestUrl} size="large" /></button>
          {stemmaAperto && <StemmaIngrandito value={team.stemma_url} imageUrl={crestUrl} stelle={team?.titoli_title} nome={team.nome} onChiudi={() => setStemmaAperto(false)} />}
          <div className="team-profile-hero__testo">
            <p className="kicker">{league.nome} · Stagione {league.stagione_corrente}</p>
            <h1>{team.nome}</h1>
            {allenatore && <p className="team-allenatore">Allenatore · <b>{allenatore}</b></p>}
            {league.stadio_attivo && <p className="team-allenatore">Stadio · <b>{nomeStadio(team)}</b></p>}
            <div className="team-form">
              <span className="team-form__eti">FORMA</span>
              {forma.map((esito, indice) => <span className={`esito esito--${esito}`} key={`e${indice}`}>{esito}</span>)}
              {Array.from({ length: Math.max(0, 5 - forma.length) }).map((_, indice) => <span className="esito esito--vuoto" key={`v${indice}`} aria-hidden="true">·</span>)}
            </div>
          </div>
          {ownTeam && <button className="button team-edit-button" type="button" onClick={() => setEditing((value) => !value)}>{editing ? 'Chiudi modifica' : 'Modifica squadra'}</button>}
        </div>
      </section>

      <div className="season-page team-profile-page">

      {ownTeam && editing && <form className="team-settings-panel" onSubmit={saveProfile}>
        <div><p className="kicker">Impostazioni squadra</p><h2>{nomeStadioModificabile(league) ? 'Nome, sigla, stadio e logo' : 'Nome, sigla e logo'}</h2><label>Nome squadra<input type="text" minLength={2} maxLength={NOME_SQUADRA_MAX} required value={teamName} onChange={(event) => setTeamName(pulisciNomeSquadra(event.target.value))} /><small className="team-identity__nota">{SUGGERIMENTO_NOME_SQUADRA}</small></label>
          <label className="team-sigla-campo">Sigla<input type="text" inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} minLength={3} maxLength={3} required value={sigla} onChange={(event) => setSigla(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))} /></label>
          <p className={`field-help ${siglaOccupataDa || (sigla && !siglaValida) ? 'is-errore' : ''}`}>
            {siglaOccupataDa ? `${sigla} è già usata da ${siglaOccupataDa.nome}.`
              : !siglaValida ? 'Tre caratteri tra lettere e cifre.'
              : 'Compare nello scoreboard delle partite al posto del nome.'}
          </p>
          {nomeStadioModificabile(league) && <label>Nome dello stadio<input type="text" maxLength={NOME_STADIO_MAX} value={nomeStadioCampo} placeholder={nomeStadio(team)} onChange={(event) => setNomeStadioCampo(event.target.value.slice(0, NOME_STADIO_MAX))} /><small className="team-identity__nota">Al massimo {NOME_STADIO_MAX} caratteri.</small></label>}
          </div>
        <CrestPicker value={crest} onChange={setCrest} disabled={saving} disabledValues={stemmiUsati} />
        {saveError && <p className="notice notice--error">{saveError}</p>}
        <button className="button button--primary" type="submit" disabled={saving || !siglaValida || !!siglaOccupataDa}>{saving ? 'Salvataggio…' : 'Salva modifiche'}</button>
      </form>}

      {/* Due tab, non cinque per imitare un riferimento: sono i due
          raggruppamenti di contenuto che esistono davvero in questa
          pagina. Forzarne altri avrebbe voluto dire inventare contenuti
          vuoti solo per somigliare a un'app con più dati da mostrare. */}
      <UnderlineTabs
        tabs={[
          { value: 'sommario', label: 'Sommario' },
          { value: 'rosa', label: `Rosa (${players.length})` },
          { value: 'vivaio', label: `Vivaio (${vivaioProspetti.length}/${vivaioSlotMassimi})` },
        ] as const}
        value={tab}
        onChange={setTab}
      />

      {tab === 'sommario' && <>
        {/* Una statistica domina, le altre servono: quattro riquadri identici
            appiattivano la pagina e non dicevano cosa guardare per primo. */}
        <section className="team-profile-stats">
          <article className="stat-guida">
            <span className="stat-guida__numero">{standing?.posizione ?? '—'}<sup>ª</sup></span>
            <span className="stat-guida__testo">
              <b>Posizione in classifica</b>
              <span>{standing?.punti ?? 0} punti · {standing?.vittorie ?? 0} {standing?.vittorie === 1 ? 'vittoria' : 'vittorie'}</span>
            </span>
          </article>
          <div className="stat-fila">
            <article><small>Bilancio</small><b>{standing ? `${standing.vittorie}-${standing.pareggi}-${standing.sconfitte}` : '0-0-0'}</b></article>
            <article><small>Reti</small><b className={(standing?.differenza_reti ?? 0) < 0 ? 'is-negativo' : (standing?.differenza_reti ?? 0) > 0 ? 'is-positivo' : ''}>{standing && standing.differenza_reti > 0 ? `+${standing.differenza_reti}` : standing?.differenza_reti ?? 0}</b></article>
            <article><small>Overall</small><b>{players.length ? (players.reduce((sum, player) => sum + player.overall, 0) / players.length).toFixed(1) : '—'}</b></article>
          </div>
        </section>

        {/* Prova in LegaBot (stesso interruttore delle conferenze stampa). Il morale degli altri non si vede: solo la propria squadra. E' il morale di spogliatoio: tutta la rosa. */}
        {ownTeam && league.conferenze_stampa && (() => {
          // Spogliatoio = tutta la rosa. I titolari si mostrano a parte solo se la distinta salvata e' completa
          // (una distinta vecchia puo' contenere giocatori ceduti: con meno di 11 ancora in rosa non e' attendibile).
          const morale = (p: { morale?: number }) => typeof p.morale === 'number' ? [p.morale] : []
          const schierati = titolariSchierati?.length ? players.filter((p) => titolariSchierati.includes(p.id)) : []
          const capEntry = [...requisitiCapitano.entries()].find(([, v]) => v.effettivo)
          const capGiocatore = capEntry ? players.find((p) => p.id === capEntry[0]) : undefined
          return <MoraleSquadra morali={players.flatMap(morale)} titolari={schierati.length >= 11 ? schierati.flatMap(morale) : null}
            capitano={capEntry && capGiocatore ? { nome: capGiocatore.nome, punti: capEntry[1].punti, designato: capEntry[1].designato } : null} />
        })()}

        <section className="team-profile-grid">
          <article className="team-profile-panel team-recent-panel"><div className="season-card__heading"><div><p className="kicker">Forma recente</p><h2>Ultime partite</h2></div></div>{recentFixtures.length ? recentFixtures.map((fixture) => { const match = seasonData.matchByFixture.get(fixture.id); return <button className={`esito-riga esito-riga--${esitoDi(fixture) ?? 'N'}`} type="button" key={fixture.id} onClick={() => match && onOpenMatch(match.id)}><TeamLabel team={seasonData.teamById.get(fixture.home_team_id)} imageUrl={seasonData.crestUrlByTeamId.get(fixture.home_team_id)} /><FixtureScore fixture={fixture} match={match} breve /><TeamLabel team={seasonData.teamById.get(fixture.away_team_id)} imageUrl={seasonData.crestUrlByTeamId.get(fixture.away_team_id)} reversed /></button> }) : <p className="season-empty">Nessuna partita disputata.</p>}</article>
          <article className="team-profile-panel team-budget-panel"><p className="kicker">Gestione rosa</p><h2>{players.length} giocatori</h2><dl><div><dt>Valore ingaggi</dt><dd>{money(totalWage)}</dd></div>{ownTeam ? <div><dt>Capienza residua</dt><dd>{money(Math.max(0, league.tetto_ingaggi - totalWage))}</dd></div> : <div><dt>Gol segnati</dt><dd>{standing?.gol_fatti ?? 0}</dd></div>}<div><dt>Overall medio</dt><dd>{players.length ? (players.reduce((sum, player) => sum + player.overall, 0) / players.length).toFixed(1) : '—'}</dd></div></dl></article>
        </section>

        {/* In fondo, cosi' chi guarda una squadra avversaria sa subito cosa
            possiede in scelte future prima di valutare uno scambio. */}
        <section className="team-profile-panel team-picks-panel">
          <div className="season-card__heading"><div><p className="kicker">Portafoglio scelte</p><h2>{scelte.length ? `${scelte.length} in mano` : 'Nessuna scelta'}</h2></div></div>
          {scelteLoading ? <p className="season-empty">Carico le scelte…</p> : scelte.length ? (
            <ul className="scelte-lista">
              {scelte.map((s) => {
                const origine = seasonData.teamById.get(s.team_origine_id)
                return <li className={`scelta-ticket scelta-ticket--${s.finestra}`} key={s.id}>
                  <div className="scelta-ticket__taglio" aria-hidden="true">
                    <span className="scelta-ticket__stagione">S{s.stagione}</span>
                    <span className={`scelta-ticket__finestra scelta-ticket__finestra--${s.finestra}`}>{(s.finestra === 'on' ? 'ON-Season' : 'OFF-Season').toUpperCase()}</span>
                  </div>
                  <div className="scelta-ticket__corpo">
                    <div className="scelta-ticket__origine">
                      <Crest value={origine?.stemma_url ?? null} stelle={origine?.titoli_title} imageUrl={origine ? seasonData.crestUrlByTeamId.get(origine.id) : undefined} />
                      <small>{origine?.nome ?? 'Squadra sconosciuta'}</small>
                    </div>
                    <div className="scelta-ticket__dettagli">
                      <strong>{s.stato === 'determinata' && s.posizione ? `${s.posizione}ª scelta` : 'Posizione da determinare'}</strong>
                      <span className={`scelta-ticket__stato scelta-ticket__stato--${s.stato}`}>{s.stato === 'determinata' ? 'Pronta' : 'Posizione da determinare'}</span>
                    </div>
                  </div>
                </li>
              })}
            </ul>
          ) : <p className="season-empty">Nessuna scelta futura in portafoglio.</p>}
        </section>
      </>}

      {tab === 'rosa' && <section className="team-roster-panel">
        <div className="season-card__heading"><div><p className="kicker">Rosa completa</p><h2>Dal portiere all’attacco</h2></div><span>{players.length} giocatori · min {ROSA_MINIMA} · max {ROSA_MASSIMA}</span></div>
        {ownTeam && <p className="team-roster-legenda">
          <span><i className="team-roster-player__lavoro team-roster-player__lavoro--piano" aria-hidden="true"><Icona nome="allenamento" /></i> piano di sviluppo attivo</span>
          <span><i className="team-roster-player__lavoro team-roster-player__lavoro--ruolo" aria-hidden="true"><Icona nome="cambio" /></i> cambio ruolo in corso</span>
          {[...cambiRuolo.values()].some((c) => c.pronto_il) && <span><i className="team-roster-player__lavoro team-roster-player__lavoro--ruolo is-pronto" aria-hidden="true"><Icona nome="cambio" /></i> cambio ruolo da confermare</span>}
        </p>}
        {rosterNotice && <p className="notice notice--success">{rosterNotice}</p>}
        {rosterError && <p className="notice notice--error">{rosterError}</p>}
        {rosterLoading ? <p className="season-empty">Carico la rosa…</p> : <div className="team-roster-list">{players.map((player) => <button className={`team-roster-player team-roster-player--${department(player.posizioni[0])}`} type="button" key={player.id} onClick={() => openPlayer(player)} aria-label={`Scheda di ${player.nome}`}>
                  <span className="team-roster-player__avatar">
                    <span className="team-roster-player__portrait">
                      {player.fotoFirmata ? <img src={player.fotoFirmata} alt="" loading="lazy" /> : <b aria-hidden="true">{player.nome.charAt(0)}</b>}
                    </span>
                    <i className="team-roster-player__ruolo">{player.posizioni[0] ? ruoloIt(player.posizioni[0]) : '—'}</i>
                    {ownTeam && richiesteAttive.has(player.id) && <i className={`team-roster-player__richiesta team-roster-player__richiesta--${richiesteAttive.get(player.id)}`}
                      title={richiesteAttive.get(player.id) === 'aperta' ? 'Ha una richiesta: rispondi dalla home' : 'Gli hai fatto una promessa: a fine partita si controlla'}
                      aria-label={richiesteAttive.get(player.id) === 'aperta' ? 'Richiesta aperta' : 'Promessa da mantenere'}>{richiesteAttive.get(player.id) === 'aperta' ? '!' : '★'}</i>}
                    {ownTeam && requisitiCapitano.get(player.id)?.effettivo && <i className="team-roster-player__fascia" title="Capitano" aria-label="Capitano">C</i>}
                    {ownTeam && typeof player.morale === 'number' && <FaccinaMorale morale={player.morale} className="faccina-morale--avatar" />}
                    {/* Al volo, chi sta lavorando e chi no. "Bilanciato" non conta:
                        e' la crescita naturale, senza piano. */}
                    {((ownTeam && ((player.specializzazioneAttiva && player.specializzazioneAttiva !== 'bilanciato') || cambiRuolo.has(player.id))) || player.sulMercato) && <span className="team-roster-player__lavori">
                      {player.sulMercato && <i className="team-roster-player__lavoro team-roster-player__lavoro--mercato" title="Sul mercato" aria-label="Sul mercato">$</i>}
                      {ownTeam && player.specializzazioneAttiva && player.specializzazioneAttiva !== 'bilanciato' && <i className="team-roster-player__lavoro team-roster-player__lavoro--piano" title="Piano di sviluppo attivo" aria-label="Piano di sviluppo attivo"><Icona nome="allenamento" /></i>}
                      {ownTeam && cambiRuolo.has(player.id) && (cambiRuolo.get(player.id)?.pronto_il
                        ? <i className="team-roster-player__lavoro team-roster-player__lavoro--ruolo is-pronto" title="Cambio ruolo da confermare: apri la scheda" aria-label="Cambio ruolo da confermare"><Icona nome="cambio" /></i>
                        : <i className="team-roster-player__lavoro team-roster-player__lavoro--ruolo" title="Cambio ruolo in corso" aria-label="Cambio ruolo in corso"><Icona nome="cambio" /></i>)}
                    </span>}
                  </span>
                  <div><strong>{typeof player.numeroMaglia === 'number' && <span className="team-roster-player__maglia" aria-label={`Numero ${player.numeroMaglia}`}>{player.numeroMaglia}</span>}{player.nome}</strong>{player.prestitoClub && <small className="team-roster-player__prestito">{player.prestitoClub.logo && <img src={player.prestitoClub.logo} alt="" />}In prestito · {player.prestitoClub.nome}</small>}<small>{ruoliIt(player.posizioni)} · {player.eta} anni · <em>{money(player.ingaggio)}/stagione</em> · <em className={contratto(player, league.stagione_corrente).urgente ? 'contratto-urgente' : 'contratto-residuo'}>{contratto(player, league.stagione_corrente).testo}</em></small></div>
                  <b>
                    <span className="ovr-con-delta">
                      {player.overall}
                      {player.deltaOverall !== 0 && <i
                        className={`ovr-delta ovr-delta--${player.deltaOverall > 0 ? 'su' : 'giu'}`}
                        title={`${player.deltaOverall > 0 ? 'Migliorato' : 'Peggiorato'} di ${Math.abs(player.deltaOverall)} da inizio stagione`}
                      >{player.deltaOverall > 0 ? '+' : '−'}{Math.abs(player.deltaOverall)}</i>}
                    </span>
                  </b>
                  {ownTeam && typeof player.morale === 'number' && <FaccinaMorale morale={player.morale} className="faccina-morale--riga" />}
                  <dl><span className={player.minutaggio?.minutiPct != null ? `minuti-${statoMinuti(player.minutaggio.minutiPct, player.minutaggio.gradino)}` : undefined}><i className="min-valore">{statsPerGiocatore.get(player.id)?.minuti ?? 0}{player.minutaggio?.minutiPct != null && <em>({percentuale(player.minutaggio.minutiPct)})</em>}</i><small>MIN</small></span><span>{statsPerGiocatore.get(player.id)?.gol ?? 0}<small>GOL</small></span><span>{statsPerGiocatore.get(player.id)?.assist ?? 0}<small>ASS</small></span><span>{(() => { const mv = statsPerGiocatore.get(player.id)?.mediaVoto; return mv == null ? '—' : <b className={`voto voto--${fasciaVoto(mv)}`}>{formatoVoto(mv)}</b> })()}<small>MV</small></span></dl>
                </button>)}
                {svincolati.map((g) => <button className={`team-roster-player team-roster-player--svincolato team-roster-player--${department(g.posizioni[0])}`} type="button" key={`sv-${g.id}`}
                  onClick={() => ownTeam && setRichiamo({ giocatore: g, errore: null, inCorso: false })} disabled={!ownTeam}
                  aria-label={`${g.nome}, svincolato${ownTeam ? ': tocca per richiamarlo' : ''}`}>
                  <span className="team-roster-player__avatar">
                    <span className="team-roster-player__portrait">{g.foto ? <img src={g.foto} alt="" loading="lazy" /> : <b aria-hidden="true">{g.nome.charAt(0)}</b>}</span>
                    <i className="team-roster-player__ruolo">{g.posizioni[0] ? ruoloIt(g.posizioni[0]) : '—'}</i>
                  </span>
                  <div><strong>{g.nome}</strong><small>{ruoliIt(g.posizioni)} · {g.eta} anni · <em>{money(g.ingaggio)}/stagione</em> · sul tetto finché nessuno lo prende</small></div>
                  <b>{g.overall}</b>
                  <span className="team-roster-player__svincolato" aria-hidden="true">Svincolato</span>
                </button>)}
              </div>}
      </section>}

      {richiamo && (() => {
        const g = richiamo.giocatore
        const giaRichiamato = g.richiamatoStagione === league.stagione_corrente
        const rosaPiena = players.length >= ROSA_MASSIMA
        return <div className="popup-spiegazione-sfondo" role="dialog" aria-modal="true" aria-label={`Richiama ${g.nome}`} onClick={() => setRichiamo(null)}>
          <div className="popup-spiegazione" onClick={(e) => e.stopPropagation()}>
            <h2>Richiamare {g.nome}?</h2>
            <div className="popup-spiegazione__corpo">
              <p>Torna nella tua rosa con il suo contratto: <b>{money(g.ingaggio)}/stagione</b>. Se è in un'asta, l'asta viene annullata e chi aveva offerto viene avvisato.</p>
              <p>Puoi richiamare un giocatore <b>una sola volta per stagione</b>.</p>
              {giaRichiamato && <p className="notice notice--error">L'hai già richiamato una volta in questa stagione: non puoi farlo di nuovo.</p>}
              {!giaRichiamato && rosaPiena && <p className="notice notice--error">La rosa è piena ({ROSA_MASSIMA} giocatori): libera un posto per richiamarlo.</p>}
              {richiamo.errore && <p className="notice notice--error">{richiamo.errore}</p>}
            </div>
            <button className="button button--primary" type="button" disabled={giaRichiamato || rosaPiena || richiamo.inCorso} onClick={() => void confermaRichiamo()}>
              {richiamo.inCorso ? 'Richiamo…' : 'Richiama'}
            </button>
            <button className="button button--secondary" type="button" onClick={() => setRichiamo(null)}>Annulla</button>
          </div>
        </div>
      })()}

      {tab === 'vivaio' && <section className="team-roster-panel">
        <div className="season-card__heading">
          <div><p className="kicker">Settore giovanile</p><h2>Prospetti in cantera</h2></div>
          <span>{vivaioProspetti.length} / {vivaioSlotMassimi} slot</span>
        </div>
        <p className="field-help">
          Fuori dal conteggio rosa. {ownTeam ? 'Ogni prospetto ha un numero di giornate per essere promosso in prima squadra (tante quante la stagione regolare): scaduto il conto alla rovescia, torna sul mercato UNDER.' : 'Il potenziale mostrato è una fascia: si stringe salendo di livello VIVAIO.'}
        </p>
        {vivaioErrore && <p className="notice notice--error">{vivaioErrore}</p>}
        {vivaioLoading ? <p className="season-empty">Carico il vivaio…</p>
          : vivaioProspetti.length === 0 ? <p className="season-empty">Nessun prospetto in cantera.</p>
          : <div className="team-roster-list">
              {vivaioProspetti.map((prospetto) => {
                const g = prospetto.giocatore
                const inCorso = vivaioAzioneInCorso === prospetto.id
                return (
                  <div className={`team-roster-player team-roster-player--${department(g.posizioni[0])}`} key={prospetto.id}>
                    <span className="team-roster-player__avatar vivaio-apri-scheda" role="button" tabIndex={0} aria-label={`Apri la scheda di ${g.nome}`}
                      onClick={() => void apriSchedaVivaio(prospetto)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void apriSchedaVivaio(prospetto) } }}>
                      <span className="team-roster-player__portrait">
                        {prospetto.fotoFirmata ? <img src={prospetto.fotoFirmata} alt="" loading="lazy" /> : <b aria-hidden="true">{g.nome.charAt(0)}</b>}
                      </span>
                      <i className="team-roster-player__ruolo">{g.posizioni[0] ? ruoloIt(g.posizioni[0]) : '—'}</i>
                    </span>
                    <div>
                      <strong className="vivaio-apri-scheda" role="button" tabIndex={0} onClick={() => void apriSchedaVivaio(prospetto)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void apriSchedaVivaio(prospetto) } }}>{g.nome}</strong>
                      <small>{ruoliIt(g.posizioni)} · {g.eta} anni · <em>{money(prospetto.ingaggio)}/stagione</em></small>
                      {/* Il timer ben visibile sotto i ruoli, all'altezza dell'etichetta del ruolo (20/11/2026). */}
                      <span
                        className={`vivaio-giornate ${prospetto.giornate_rimanenti <= 3 ? 'vivaio-countdown--urgente' : prospetto.giornate_rimanenti <= 8 ? 'vivaio-countdown--attenzione' : ''}`}
                        title="Giornate prima del rilascio automatico sul mercato UNDER"
                      >
                        {prospetto.giornate_rimanenti} {prospetto.giornate_rimanenti === 1 ? 'giornata rimasta' : 'giornate rimaste'}
                      </span>
                    </div>
                    <div className="vivaio-overall">
                      <span className="vivaio-ovr-riga">
                      <small className="vivaio-pot" title="Potenziale del giovane: la forbice si restringe con i livelli del Vivaio">({prospetto.potenziale_min === prospetto.potenziale_max ? prospetto.potenziale_min : `${prospetto.potenziale_min}-${prospetto.potenziale_max}`})</small>
                      <b>
                        <span className="ovr-con-delta">
                          {g.overall}
                          {g.overall !== prospetto.overall_inizio_stagione && <i
                            className={`ovr-delta ovr-delta--${g.overall > prospetto.overall_inizio_stagione ? 'su' : 'giu'}`}
                            title={`${g.overall > prospetto.overall_inizio_stagione ? 'Migliorato' : 'Peggiorato'} di ${Math.abs(g.overall - prospetto.overall_inizio_stagione)} da inizio stagione`}
                          >{g.overall > prospetto.overall_inizio_stagione ? '+' : '−'}{Math.abs(g.overall - prospetto.overall_inizio_stagione)}</i>}
                        </span>
                      </b>
                      </span>
                    </div>
                    {ownTeam && vivaioTrattativa?.id === prospetto.id && (() => {
                      const trattativa = vivaioTrattativa
                      const offertaEuro = Math.round(parseFloat(trattativa.offertaM.replace(',', '.')) * 10) * 100_000
                      const offertaValida = Number.isFinite(offertaEuro) && offertaEuro >= 500_000
                      // Dopo un'offerta conta l'esito appena arrivato, non la proposta letta all'apertura: al terzo
                      // rifiuto la trattativa e' chiusa e il modulo dell'offerta non deve piu' comparire.
                      const chiusa = !!trattativa.proposta?.trattativa_chiusa || trattativa.esito?.esito === 'chiusa'
                      const tentativiUsati = trattativa.esito?.tentativi_usati ?? trattativa.proposta?.tentativi_usati ?? 0
                      return <div className="player-modal__confirm vivaio-trattativa">
                        {trattativa.errore && <p className="notice notice--error" role="alert">{trattativa.errore}</p>}
                        {!trattativa.proposta && !trattativa.errore && <p className="season-empty">Sto ascoltando la sua richiesta…</p>}
                        {trattativa.proposta && trattativa.esito?.esito !== 'accettato' && <>
                          <div>
                            <strong>Trattativa per il primo contratto</strong>
                            <p>{g.nome} chiede <b>{money(richiestaPromozione(trattativa.proposta, trattativa.durata, trattativa.opzione, trattativa.gradino))}</b>/stagione per firmare{trattativa.gradino ? ` da ${GRADINI_MINUTAGGIO[trattativa.gradino].nome.toLowerCase()}` : ''}.</p>
                          </div>
                          {trattativa.esito && <p className={`rinnovo-risposta rinnovo-risposta--${trattativa.esito.esito === 'gradino_rifiutato' ? 'rifiutato' : trattativa.esito.esito}`}>«{trattativa.esito.messaggio}»{trattativa.esito.motivo && <small>{trattativa.esito.motivo}</small>}</p>}
                          {chiusa ? <>
                            <p className="rinnovo-nota">La trattativa è chiusa: resterà in cantera finché non scade il countdown in giornate.</p>
                            <div><button className="button button--secondary" type="button" onClick={() => setVivaioTrattativa(null)}>Chiudi</button></div>
                          </> : <>
                            {trattativa.proposta.gradini && trattativa.proposta.gradini.length > 0 && <div className="rinnovo-gradini">
                              <p className="kicker">Minutaggio promesso</p>
                              <div className="rinnovo-gradini__scelte" role="radiogroup" aria-label="Minutaggio promesso">
                                {trattativa.proposta.gradini.map((gr) => <button key={gr.chiave} type="button" role="radio" aria-checked={trattativa.gradino === gr.chiave}
                                  className={`rinnovo-gradino${trattativa.gradino === gr.chiave ? ' is-scelto' : ''}${gr.rifiuto ? ' is-rifiutato' : ''}`}
                                  disabled={Boolean(gr.rifiuto) || trattativa.inCorso}
                                  onClick={() => setVivaioTrattativa({ ...trattativa, gradino: gr.chiave, offertaM: formatoMilioni(richiestaPromozione(trattativa.proposta!, trattativa.durata, trattativa.opzione, gr.chiave)) })}>
                                  <strong>{GRADINI_MINUTAGGIO[gr.chiave].nome} <em>(min. {GRADINI_MINUTAGGIO[gr.chiave].soglia}%)</em></strong>
                                  <small>{gr.rifiuto ?? GRADINI_MINUTAGGIO[gr.chiave].detto}</small>
                                  {!gr.rifiuto && <b>{formatoMilioni(richiestaPromozione(trattativa.proposta!, trattativa.durata, trattativa.opzione, gr.chiave))} M€</b>}
                                </button>)}
                              </div>
                              <p className="rinnovo-nota">Più minuti prometti, meno chiede; un gradino sotto la sua richiesta costa di più, due non li accetta. Se poi non lo fai giocare come promesso, prima ti richiama, poi chiede la cessione e non rinnova più.</p>
                            </div>}
                            {trattativa.proposta.pluriennali && typeof trattativa.proposta.stagione_corrente === 'number' && <SceltaContratto
                              durata={trattativa.durata} opzione={trattativa.opzione} disabled={trattativa.inCorso}
                              // il primo contratto conta la stagione in corso: 1 stagione = fino a fine stagione
                              stagioneFine={(d) => trattativa.proposta!.stagione_corrente! + d - 1}
                              richiestaPer={(d, o) => richiestaPromozione(trattativa.proposta!, d, o, trattativa.gradino)}
                              onScegli={(d, o) => setVivaioTrattativa({ ...trattativa, durata: d, opzione: o, offertaM: formatoMilioni(richiestaPromozione(trattativa.proposta!, d, o, trattativa.gradino)) })} />}
                            <div className="rinnovo-offerta">
                              <label>
                                <span>La tua offerta (M€ a stagione)</span>
                                <input type="text" inputMode="decimal" value={trattativa.offertaM} onChange={(evento) => setVivaioTrattativa({ ...trattativa, offertaM: evento.target.value })} aria-label="Ingaggio offerto in milioni" />
                              </label>
                              {offertaValida && <BarraSoddisfazione offerta={offertaEuro} richiesta={richiestaPromozione(trattativa.proposta, trattativa.durata, trattativa.opzione, trattativa.gradino)} />}
                            </div>
                            <AzioniOfferta inCorso={trattativa.inCorso} disabilitato={!offertaValida}
                              tentativiRimasti={trattativa.proposta.tentativi_totali - tentativiUsati} tentativiTotali={trattativa.proposta.tentativi_totali}
                              onProponi={() => void inviaOffertaPromozione()} onAnnulla={() => setVivaioTrattativa(null)} seChiude="resterà in cantera finché non scade il countdown" />
                          </>}
                        </>}
                        {trattativa.esito?.esito === 'accettato' && <>
                          <p className="rinnovo-nota">«{trattativa.esito.messaggio}» {g.nome} firma il primo contratto: {money(trattativa.esito.ingaggio ?? 0)}/stagione{typeof trattativa.esito.contratto_scadenza === 'number' ? ` fino alla stagione ${trattativa.esito.contratto_scadenza}` : ''}{trattativa.esito.opzione && typeof trattativa.esito.contratto_scadenza === 'number' ? `, ${testoOpzione(trattativa.esito.opzione, trattativa.esito.contratto_scadenza)}` : ''}{trattativa.esito.minutaggio ? `. Minutaggio promesso: ${nomeConSoglia(trattativa.esito.minutaggio)}` : ''}.</p>
                          <div><button className="button button--primary" type="button" onClick={() => setVivaioTrattativa(null)}>Chiudi</button></div>
                        </>}
                      </div>
                    })()}
                    {ownTeam && vivaioTrattativa?.id !== prospetto.id && (vivaioConferma === prospetto.id
                      ? <div className="player-modal__confirm">
                          <div>
                            <strong>Confermi il rilascio?</strong>
                            <p>{g.nome} torna sul mercato UNDER, ma il suo ingaggio ({money(prospetto.ingaggio)}) <b>resta sul tuo tetto</b> per le {prospetto.giornate_rimanenti} giornate che gli restano, finché un'altra squadra non lo prende. Potrai richiamarlo una volta per stagione. Tieni premuto il bottone rosso per 3 secondi.</p>
                          </div>
                          <div>
                            <TieniPremuto disabled={inCorso} onConferma={() => void rilascia(prospetto.id)}>
                              {inCorso ? 'Attendi…' : 'Tieni premuto per rilasciare'}
                            </TieniPremuto>
                            <button className="button button--secondary" type="button" disabled={inCorso} onClick={() => setVivaioConferma(null)}>Annulla</button>
                          </div>
                        </div>
                      : <div className="vivaio-azioni">
                          <AzioneScheda icona="promuovi" primaria disabled={inCorso || prospetto.promozione_tentativi >= 3}
                            titolo={prospetto.promozione_tentativi >= 3 ? 'Trattativa chiusa' : 'Promuovi'}
                            sotto={prospetto.promozione_tentativi >= 3 ? 'Aspetta che scada il countdown' : 'Tratta il primo contratto in prima squadra'}
                            onClick={() => void apriTrattativaPromozione(prospetto.id)} />
                          <AzioneScheda icona="svincola" pericolo compatta disabled={inCorso} titolo="Rilascia" sotto="Torna sul mercato UNDER"
                            onClick={() => setVivaioConferma(prospetto.id)} />
                        </div>)}
                  </div>
                )
              })}
            </div>}
        {vivaioRilasciati.length > 0 && <div className="team-roster-list vivaio-rilasciati">
          {vivaioRilasciati.map((r) => <button className={`team-roster-player team-roster-player--svincolato team-roster-player--${department(r.posizioni[0])}`} type="button" key={`vr-${r.id}`}
            onClick={() => ownTeam && setRichiamoVivaio({ ragazzo: r, errore: null, inCorso: false })} disabled={!ownTeam}
            aria-label={`${r.nome}, rilasciato dal vivaio${ownTeam ? ': tocca per richiamarlo' : ''}`}>
            <span className="team-roster-player__avatar">
              <span className="team-roster-player__portrait">{r.foto ? <img src={r.foto} alt="" loading="lazy" /> : <b aria-hidden="true">{r.nome.charAt(0)}</b>}</span>
              <i className="team-roster-player__ruolo">{r.posizioni[0] ? ruoloIt(r.posizioni[0]) : '—'}</i>
            </span>
            <div><strong>{r.nome}</strong><small>{ruoliIt(r.posizioni)} · {r.eta} anni · <em>{money(r.ingaggio)}/stagione</em> · sul tetto ancora {r.giornate} {r.giornate === 1 ? 'giornata' : 'giornate'}, finché nessuno lo prende</small></div>
            <b>{r.overall}</b>
            <span className="team-roster-player__svincolato" aria-hidden="true">Rilasciato</span>
          </button>)}
        </div>}
      </section>}

      {richiamoVivaio && (() => {
        const r = richiamoVivaio.ragazzo
        const pieno = vivaioProspetti.length >= vivaioSlotMassimi
        return <div className="popup-spiegazione-sfondo" role="dialog" aria-modal="true" aria-label={`Richiama ${r.nome}`} onClick={() => setRichiamoVivaio(null)}>
          <div className="popup-spiegazione" onClick={(e) => e.stopPropagation()}>
            <h2>Richiamare {r.nome}?</h2>
            <div className="popup-spiegazione__corpo">
              <p>Torna nel tuo vivaio con il suo ingaggio (<b>{money(r.ingaggio)}/stagione</b>) e i suoi progressi, con le <b>{r.giornate} {r.giornate === 1 ? 'giornata' : 'giornate'}</b> che gli restano per la promozione. Se è in un'asta UNDER, l'asta viene annullata e chi aveva offerto viene avvisato.</p>
              <p>Puoi richiamare un ragazzo <b>una sola volta per stagione</b>.</p>
              {pieno && <p className="notice notice--error">Il vivaio è pieno ({vivaioSlotMassimi} slot): libera un posto per richiamarlo.</p>}
              {richiamoVivaio.errore && <p className="notice notice--error">{richiamoVivaio.errore}</p>}
            </div>
            <button className="button button--primary" type="button" disabled={pieno || richiamoVivaio.inCorso} onClick={() => void confermaRichiamoVivaio()}>
              {richiamoVivaio.inCorso ? 'Richiamo…' : 'Richiama'}
            </button>
            <button className="button button--secondary" type="button" onClick={() => setRichiamoVivaio(null)}>Annulla</button>
          </div>
        </div>
      })()}

      {vivaioAperto && <SchedaGiocatore
        fase={fase}
        tatticheAttive={Boolean(league.tattiche_attive)}
        userId={membership.user_id}
        giocatore={{
          nome: vivaioAperto.prospetto.giocatore.nome,
          nazionalita: vivaioAperto.prospetto.giocatore.nazionalita,
          club: `Vivaio · ${vivaioAperto.prospetto.giornate_rimanenti} giornate per la promozione · potenziale ${vivaioAperto.prospetto.potenziale_min === vivaioAperto.prospetto.potenziale_max ? vivaioAperto.prospetto.potenziale_min : `${vivaioAperto.prospetto.potenziale_min}-${vivaioAperto.prospetto.potenziale_max}`}`,
          posizioni: vivaioAperto.scheda.posizioni,
          overall: vivaioAperto.prospetto.giocatore.overall,
          eta: vivaioAperto.prospetto.giocatore.eta,
          ingaggio: vivaioAperto.prospetto.ingaggio,
          attributi: vivaioAperto.scheda.attributi,
        }}
        fotoUrl={vivaioAperto.prospetto.fotoFirmata}
        cambioRuolo={ownTeam && league.stato === 'stagione' ? {
          inCorso: vivaioAperto.scheda.cambio ? { ruoloPrecedente: vivaioAperto.scheda.cambio.ruolo_precedente, ruoloTarget: vivaioAperto.scheda.cambio.ruolo_target, avviatoGiornata: vivaioAperto.scheda.cambio.avviato_giornata, completaGiornata: vivaioAperto.scheda.cambio.completa_giornata } : null,
          prossimaGiornata,
          onCaricaTarget: async () => {
            const { data, error } = await supabase.rpc('ruoli_target_cambio_vivaio', { p_vivaio_id: vivaioAperto.prospetto.id })
            if (error) throw new Error(error.message)
            return (data ?? []) as string[]
          },
          onAvvia: async (ruoloTarget) => {
            const { error } = await supabase.rpc('avvia_cambio_ruolo_vivaio', { p_vivaio_id: vivaioAperto.prospetto.id, p_ruolo_target: ruoloTarget })
            if (error) throw new Error(error.message)
            await ricaricaSchedaVivaio()
          },
          onAnnulla: async () => {
            if (!vivaioAperto.scheda.cambio) return
            const { error } = await supabase.rpc('annulla_cambio_ruolo', { p_id: vivaioAperto.scheda.cambio.id })
            if (error) throw new Error(error.message)
            await ricaricaSchedaVivaio()
          },
        } : undefined}
        specializzazione={ownTeam && league.stato === 'stagione' ? {
          attiva: vivaioAperto.scheda.specializzazione_attiva ? specEtichette.get(vivaioAperto.scheda.specializzazione_attiva) ?? vivaioAperto.scheda.specializzazione_attiva : null,
          inCorso: null,
          prossimaGiornata,
          onCaricaOpzioni: () => caricaOpzioniSpecVivaio(vivaioAperto.prospetto.id),
          onAvvia: async (specializzazione) => {
            const { error } = await supabase.rpc('avvia_specializzazione_vivaio', { p_vivaio_id: vivaioAperto.prospetto.id, p_specializzazione: specializzazione })
            if (error) throw new Error(error.message)
            await ricaricaSchedaVivaio()
          },
          onAnnulla: async () => {},
        } : undefined}
        onClose={() => { setVivaioAperto(null); void caricaVivaio() }}
      />}

      {schedaAperta && <SchedaGiocatore
        osservatore={{ leagueId: league.id, playerId: schedaAperta.playerId }}
        fase={fase}
        tatticheAttive={Boolean(league.tattiche_attive)}
        userId={membership.user_id}
        giocatore={{
          nome: schedaAperta.nome,
          nomeEsteso: schedaAperta.nomeEsteso,
          nazionalita: schedaAperta.nazionalita,
          posizioni: schedaAperta.posizioni,
          overall: schedaAperta.overall,
          eta: schedaAperta.eta,
          piede: schedaAperta.piede,
          altezza: schedaAperta.altezza,
          ingaggio: schedaAperta.ingaggio,
          numeroMaglia: schedaAperta.numeroMaglia,
          condizione: schedaAperta.condizione,
          infortunatoFinoA: schedaAperta.infortunatoFinoA,
          squalificatoFinoA: schedaAperta.squalificatoFinoA,
          ritiroAnnunciato: schedaAperta.ritiroAnnunciato,
          morale: ownTeam ? schedaAperta.morale : undefined,
          // la durata del contratto si vede per tutte le squadre (12/11/2026): serve al mercato; morale, mentalita' e opzione restano riservati
          contrattoScadenza: schedaAperta.contrattoScadenza,
          opzioneContratto: ownTeam ? schedaAperta.opzioneContratto : undefined,
          stagioneCorrente: league.stagione_corrente,
          mentalita: ownTeam ? schedaAperta.mentalita : undefined,
          minutaggio: schedaAperta.minutaggio,
          attributi: schedaAperta.attributi,
        }}
        fotoUrl={fotoScheda}
        stagione={statsPerGiocatore.get(schedaAperta.id) ?? {
          presenze: 0, minuti: 0, gol: 0, assist: 0, porteInviolate: 0,
          tiri: 0, tiriPorta: 0, passaggiTentati: 0, passaggiRiusciti: 0, contrastiVinti: 0, dribbling: 0,
          mediaVoto: null, migliore: 0, ultimiVoti: [],
        }}
        capitano={ownTeam && league.conferenze_stampa && requisitiCapitano.get(schedaAperta.id) ? (() => {
          const r = requisitiCapitano.get(schedaAperta.id)!
          const exId = [...requisitiCapitano.entries()].find(([, v]) => v.designato)?.[0]
          const ex = exId != null && exId !== schedaAperta.id ? players.find((p) => p.id === exId)?.nome ?? null : null
          return { requisiti: r, effettivo: r.effettivo, designato: r.designato, exCapitano: ex, inCorso: nominaInCorso, errore: nominaErrore, onNomina: () => void nominaCapitano() }
        })() : undefined}
        azionePericolosa={ownTeam && league.stato === 'stagione' && !schedaAperta.prestitoClub ? {
          etichetta: 'Svincola giocatore',
          descrizione: schedaAperta.ritiroAnnunciato
            ? `${schedaAperta.nome} ha già annunciato il ritiro: lo svincolo è definitivo, non tornerà disponibile per nessuna squadra. Non riceverai alcun rimborso e le formazioni future che lo contengono dovranno essere salvate di nuovo.`
            : league.fase_carriera === 'offseason'
              ? `${schedaAperta.nome} uscirà subito dalla rosa e libererà il posto e il suo ingaggio di ${money(schedaAperta.ingaggio)}: in off-season si svincola senza conseguenze sul tetto (dalla stagione nuova l'ingaggio di chi svincoli resterà sul tuo tetto). Devi mantenere almeno ${ROSA_MINIMA} giocatori. Le formazioni future che lo contengono dovranno essere salvate di nuovo.`
              : schedaAperta.contrattoScadenza > league.stagione_corrente
              ? `${schedaAperta.nome} uscirà subito dalla rosa e libererà il posto, ma il suo ingaggio di ${money(schedaAperta.ingaggio)} resterà sul tuo tetto per intero fino a fine stagione e a metà (${money(Math.round(schedaAperta.ingaggio / 2))}) fino alla fine del contratto (stagione ${schedaAperta.contrattoScadenza}), a meno che un'altra squadra non lo prenda prima.${schedaAperta.opzioneContratto ? " L'opzione del contratto decade." : ''} Devi mantenere almeno ${ROSA_MINIMA} giocatori. Le formazioni future che lo contengono dovranno essere salvate di nuovo.`
              : `${schedaAperta.nome} uscirà subito dalla rosa e libererà il posto, ma il suo ingaggio di ${money(schedaAperta.ingaggio)} resterà sul tuo tetto fino alla fine del contratto (stagione ${schedaAperta.contrattoScadenza}), a meno che un'altra squadra non lo prenda prima. Devi mantenere almeno ${ROSA_MINIMA} giocatori. Le formazioni future che lo contengono dovranno essere salvate di nuovo.`,
          inCorso: releasePending,
          errore: releaseError,
          onConferma: releasePlayer,
        } : undefined}
        rinnovo={ownTeam && league.stato === 'stagione' && !schedaAperta.ritiroAnnunciato ? {
          nomeAllenatore: allenatore,
          bloccato: schedaAperta.minutaggio?.cessione
            ? 'Ha chiesto la cessione: non rinnoverà il contratto.'
            : schedaAperta.rinnovoTentativi >= 3
            ? 'Non intende rinnovare: andrà a scadenza a fine stagione.'
            : pluriennaliAttivi(league) && schedaAperta.opzioneContratto === 'squadra'
            ? "Ha un'opzione a favore della squadra: prima decidi se esercitarla."
            : pluriennaliAttivi(league) && schedaAperta.opzioneContratto === 'giocatore'
            ? "Ha un'opzione a suo favore: a fine stagione decide lui se restare un altro anno."
            : pluriennaliAttivi(league) && schedaAperta.contrattoScadenza > league.stagione_corrente
            ? `Contratto fino alla stagione ${schedaAperta.contrattoScadenza}: si rinnova nella sua ultima stagione.`
            : schedaAperta.rinnovoStagione === league.stagione_corrente
              ? 'Ha già rinnovato in questa stagione: se ne riparla dalla prossima.'
              : undefined,
          onCarica: async () => {
            const { data, error } = await supabase.rpc('proposta_rinnovo', { p_instance_id: schedaAperta.id })
            if (error) throw new Error(error.message)
            return data as PropostaRinnovo
          },
          onOffri: async (ingaggio, minutaggio, durata, opzione) => {
            const { data, error } = await supabase.rpc('offri_rinnovo', {
              p_instance_id: schedaAperta.id, p_ingaggio: ingaggio, p_durata: durata,
              ...(minutaggio ? { p_minutaggio: minutaggio } : {}),
              ...(opzione ? { p_opzione: opzione } : {}),
            })
            if (error) throw new Error(error.message)
            const risposta = data as EsitoRinnovo
            if (risposta.esito === 'accettato') {
              setPlayers((current) => current.map((item) => item.id === schedaAperta.id
                ? { ...item, ingaggio, contrattoScadenza: risposta.contratto_scadenza ?? item.contrattoScadenza, opzioneContratto: risposta.opzione ?? null, rinnovoStagione: league.stagione_corrente,
                    minutaggio: item.minutaggio && risposta.minutaggio ? { ...item.minutaggio, gradino: risposta.minutaggio, trattato: true, richiamo: false } : item.minutaggio }
                : item))
            }
            return risposta
          },
        } : undefined}
        opzioneSquadra={ownTeam && league.stato === 'stagione' && league.fase_carriera !== 'offseason' && schedaAperta.opzioneContratto === 'squadra'
          && schedaAperta.contrattoScadenza <= league.stagione_corrente ? {
          scadenza: schedaAperta.contrattoScadenza,
          ingaggio: schedaAperta.ingaggio,
          onDecidi: async (esercita) => {
            const { data, error } = await supabase.rpc('decidi_opzione_squadra', { p_instance_id: schedaAperta.id, p_esercita: esercita })
            if (error) throw new Error(error.message)
            const r = data as { messaggio: string; contratto_scadenza: number }
            setPlayers((current) => current.map((item) => item.id === schedaAperta.id
              ? { ...item, opzioneContratto: null, contrattoScadenza: r.contratto_scadenza, rinnovoStagione: esercita ? league.stagione_corrente : item.rinnovoStagione }
              : item))
            return r.messaggio
          },
        } : undefined}
        proponiScambio={!ownTeam && onProponiScambio && league.stato === 'stagione' && !schedaAperta.prestitoClub ? { onClick: () => onProponiScambio(teamId, schedaAperta.id) } : undefined}
        prestito={ownTeam && league.stato === 'stagione' && league.fase_carriera === 'normale' && league.stadio_attivo ? {
          club: schedaAperta.prestitoClub,
          allenamento: schedaAperta.prestitoClub ? (() => {
            const cambio = cambiRuolo.get(schedaAperta.id)
            const piano = specializzazioni.get(schedaAperta.id)
            const parti = [
              piano ? `piano «${specEtichette.get(piano.specializzazione_target) ?? piano.specializzazione_target}»` : null,
              cambio ? `cambio ruolo verso ${ruoloIt(cambio.ruolo_target)}` : null,
            ].filter(Boolean)
            return parti.length ? `Il club lo allena: ${parti.join(' e ')}.` : 'Il club lo allena come preferisce.'
          })() : null,
          bloccato: schedaAperta.prestatoStagione ? 'In questa stagione l\'hai già mandato in prestito.'
            : prestitiUsati >= 5 ? 'Hai già usato i 5 prestiti di questa stagione.' : undefined,
          rimasti: Math.max(0, 5 - prestitiUsati),
          onManda: async () => {
            const { error } = await supabase.rpc('manda_in_prestito', { p_instance_id: schedaAperta.id })
            if (error) throw new Error(error.message)
            await caricaRoster()
            setSchedaAperta(null)
          },
          onRichiama: async () => {
            const { error } = await supabase.rpc('richiama_dal_prestito', { p_instance_id: schedaAperta.id })
            if (error) throw new Error(error.message)
            await caricaRoster()
            setSchedaAperta(null)
          },
        } : undefined}
        listaMercato={ownTeam && league.stato === 'stagione' && !schedaAperta.prestitoClub ? {
          inLista: schedaAperta.sulMercato,
          onCambia: async (valore) => {
            const { error } = await supabase.rpc('imposta_sul_mercato', { p_instance_id: schedaAperta.id, p_valore: valore })
            if (error) throw new Error(error.message)
            setPlayers((current) => current.map((item) => item.id === schedaAperta.id ? { ...item, sulMercato: valore } : item))
          },
        } : undefined}
        cambioRuolo={ownTeam && (league.stato === 'stagione' || Boolean(cambiRuolo.get(schedaAperta.id)?.pronto_il)) && !schedaAperta.ritiroAnnunciato && !schedaAperta.prestitoClub ? {
          inCorso: (() => {
            const cambio = cambiRuolo.get(schedaAperta.id)
            return cambio ? { ruoloPrecedente: cambio.ruolo_precedente, ruoloTarget: cambio.ruolo_target, avviatoGiornata: cambio.avviato_giornata, completaGiornata: cambio.completa_giornata, pronto: Boolean(cambio.pronto_il) } : null
          })(),
          onConferma: () => confermaCambioRuolo(schedaAperta.id),
          prossimaGiornata,
          onCaricaTarget: () => caricaTargetCambioRuolo(schedaAperta.id),
          onAvvia: (ruoloTarget) => avviaCambioRuolo(schedaAperta.id, ruoloTarget),
          onAnnulla: () => annullaCambioRuolo(schedaAperta.id),
        } : undefined}
        specializzazione={ownTeam && league.stato === 'stagione' && !schedaAperta.ritiroAnnunciato && !schedaAperta.prestitoClub ? {
          attiva: schedaAperta.specializzazioneAttiva
            ? specEtichette.get(schedaAperta.specializzazioneAttiva) ?? schedaAperta.specializzazioneAttiva
            : null,
          inCorso: (() => {
            const allenamento = specializzazioni.get(schedaAperta.id)
            if (!allenamento) return null
            return {
              specializzazionePrecedente: allenamento.specializzazione_precedente
                ? specEtichette.get(allenamento.specializzazione_precedente) ?? allenamento.specializzazione_precedente
                : null,
              specializzazioneTarget: specEtichette.get(allenamento.specializzazione_target) ?? allenamento.specializzazione_target,
              avviatoGiornata: allenamento.avviato_giornata,
              completaGiornata: allenamento.completa_giornata,
            }
          })(),
          prossimaGiornata,
          onCaricaOpzioni: () => caricaOpzioniSpecializzazione(schedaAperta.id),
          onAvvia: (specializzazione) => avviaSpecializzazione(schedaAperta.id, specializzazione),
          onAnnulla: () => annullaSpecializzazione(schedaAperta.id),
        } : undefined}
        maglia={ownTeam && schedaAperta.numeroMaglia != null ? {
          occupati: players.filter((p) => p.id !== schedaAperta.id && p.numeroMaglia != null).map((p) => ({ numero: p.numeroMaglia as number, nome: p.nome })),
          onScegli: async (numero) => {
            const { data, error } = await supabase.rpc('maglia_numero', { p_instance_id: schedaAperta.id, p_numero: numero })
            if (error) throw new Error(error.message)
            const r = data as { numero: number; scambio: { instance_id: number; nome: string; numero: number | null } | null }
            setPlayers((current) => current.map((item) => item.id === schedaAperta.id ? { ...item, numeroMaglia: r.numero }
              : r.scambio && item.id === r.scambio.instance_id ? { ...item, numeroMaglia: r.scambio.numero } : item))
            setSchedaAperta((s) => (s ? { ...s, numeroMaglia: r.numero } : s))
            return r
          },
        } : undefined}
        onClose={() => setSchedaAperta(null)}
      />}
      </div>
    </>}
  </main>
}

// Rilascio dal vivaio (20/11/2026): il bottone va tenuto premuto 3 secondi, cosi' un tocco per sbaglio non basta.
function TieniPremuto({ disabled, onConferma, children }: { disabled?: boolean; onConferma: () => void; children: ReactNode }) {
  const [premuto, setPremuto] = useState(false)
  const timer = useRef<number | null>(null)
  const ferma = () => { if (timer.current != null) window.clearTimeout(timer.current); timer.current = null; setPremuto(false) }
  const parti = () => {
    if (disabled || timer.current != null) return
    setPremuto(true)
    timer.current = window.setTimeout(() => { timer.current = null; setPremuto(false); onConferma() }, 3000)
  }
  useEffect(() => () => { if (timer.current != null) window.clearTimeout(timer.current) }, [])
  return <button type="button" className={`button button--danger tieni-premuto${premuto ? ' is-premuto' : ''}`} disabled={disabled}
    onPointerDown={parti} onPointerUp={ferma} onPointerLeave={ferma} onPointerCancel={ferma} onContextMenu={(e) => e.preventDefault()}
    onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); parti() } }}
    onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') ferma() }}>
    <i className="tieni-premuto__riempimento" aria-hidden="true" />
    <span>{children}</span>
  </button>
}
