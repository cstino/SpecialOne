import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ROSA_MASSIMA } from '../lib/league'
import { cognome } from '../lib/nomi'
import { MACRO_COLORE, MACRO_LABEL, ORDINE_MACRO_RUOLO, macroRuolo, type MacroRuolo, ruoloIt, ruoliIt } from '../lib/ruoli'
import { supabase } from '../lib/supabase'
import { urlFotoGiocatore } from '../lib/fotoGiocatore'
import { SchedaGiocatore } from './SchedaGiocatore'
import { attributiInLega, type Attributi } from '../lib/attributiGiocatore'
import { useSeasonData } from '../lib/useSeasonData'
import { useFaseSquadra } from '../lib/faseSquadra'
import { GRADINI_MINUTAGGIO, gradinoRichiesto, nomeConSoglia, useSoglieMinutaggio } from '../lib/minutaggio'
import { formatCountdown, oraServerAdesso, useOraCorrente } from '../lib/countdown'
import type { League, Membership } from '../types'
import { Crest } from './Crest'
import { GameNav, type GameView } from './GameNav'
import { LoadingLogo } from './LoadingLogo'
import { PopupSpiegazione } from './PopupSpiegazione'
import { UnderlineTabs } from './ui/underline-tabs'
import { Icona } from './Icona'
import { useFaseMercato, ETICHETTA_GIOCATORI_CHIUSO } from '../lib/faseMercato'

type Props = { membership: Membership; onNavigate: (view: GameView) => void }

type Giocatore = {
  id: number
  player_id: number
  team_id: number
  overall: number
  eta: number
  ingaggio: number
  nome: string
  ruolo: string
  club?: string
  nazionalita?: string | null
  posizioni?: string[]
  piede?: string | null
  altezza?: number | null
  attributi?: Record<string, number | null>
  foto_firmata?: string
  condizione?: number
  infortunatoFinoA?: number
  ritiroAnnunciato?: boolean
}


type Asta = {
  id: number
  giorno: string
  tornata: number
  player_id: number
  ingaggio_teorico: number
  stato: 'aperta' | 'assegnata' | 'deserta'
  origine: 'estrazione' | 'spin_offseason' | 'archivio'
  vincitore_team_id: number | null
  ingaggio_finale: number | null
}

// Ordine delle carte dentro il reparto del mercato svincolati.
type OrdineAste = 'overall' | 'giovani' | 'esperti' | 'ingaggio'
const ORDINI_ASTE: [OrdineAste, string][] = [['overall', 'Overall'], ['giovani', 'Più giovani'], ['esperti', 'Più esperti'], ['ingaggio', 'Ingaggio']]

type Anagrafica = {
  nome: string
  nomeCompleto: string
  nomeEsteso?: string | null
  club: string
  ruolo: string
  posizioni: string[]
  overall: number
  /** Scarto rispetto all'overall di inizio stagione: positivo, negativo o zero. */
  deltaOverall: number
  eta: number
  foto_url: string | null
  foto_firmata?: string
  /** Giornate di stop residue. Uno svincolato infortunato resta infortunato. */
  infortunatoFinoA: number
  nazionalita?: string | null
  piede?: string | null
  altezza?: number | null
}

// Il mercato apre alle 21:30 e chiude alle 19:00 (design §9.1, apertura
// spostata dalle 07:00 il 7 agosto 2026 per aprire subito dopo le partite,
// simulate alle 21:00). Qui serve solo a non far comporre una proposta che
// il database rifiuterebbe: la regola vera sta nella RPC, dove non e'
// aggirabile cambiando l'orologio del telefono.
function minutiDalMezzanotteRoma() {
  const [ore, minuti] = new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(oraServerAdesso())).split(':').map(Number)
  return ore * 60 + minuti
}

// L'istante delle 21:30 a Roma nel giorno (di Roma) dell'istante dato. L'ora legale si ricava dal fuso stesso.
function ore2130RomaDel(istante: number) {
  const parti = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(istante))
  const guess = Date.parse(`${parti}T21:30:00Z`)
  const scarto = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', timeZoneName: 'longOffset' })
    .formatToParts(new Date(guess)).find((x) => x.type === 'timeZoneName')?.value ?? 'GMT+01:00'
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(scarto)
  const minuti = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 60
  return guess - minuti * 60 * 1000
}

function mercatoAperto() {
  const ora = minutiDalMezzanotteRoma()
  // La finestra scavalca la mezzanotte (21:30 -> 19:00 del giorno dopo):
  // aperto se siamo oltre le 21:30 oppure prima delle 19:00. Chiuso solo
  // nelle due ore e mezza fra la chiusura e la riapertura.
  return ora >= 21 * 60 + 30 || ora < 19 * 60
}

function milioni(euro: number) {
  return `${(euro / 1_000_000).toFixed(1).replace('.', ',')} M€`
}

// Giocatori firmati su segnalazione dell'osservatore: li vedono tutti, nella
// scheda «Osservatore» del mercato svincolati (public.osservatore_firmati).
type FirmatoOsservatore = {
  richiesta_id: number; player_id: number; nome: string; foto_url: string | null; posizioni: string[]
  overall: number; eta: number; ingaggio: number | null; team_id: number; fascia: string; firmata_il: string | null
}

type RigaRumor = { tipo: 'svincolato'; key: string; nome: string; foto?: string; destinazioneId: number }

const PAGINA_RUMOR = 4

// Numero deterministico in [0,1) da un seme intero: stessa scelta ogni volta
// per lo stesso giocatore/asta, cambia solo se cambia il seme (non e' un
// generatore crittografico, serve solo a non ripescare a caso a ogni render).
function pseudoCasuale(seme: number) {
  const x = Math.sin(seme * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

// Estrazione pesata deterministica: usata per scegliere la squadra "rumor" di
// uno svincolato, mai per calcoli su dati reali della busta chiusa.
function scegliPesato<T>(seme: number, opzioni: { valore: T; peso: number }[]) {
  const totale = opzioni.reduce((somma, o) => somma + o.peso, 0)
  if (totale <= 0 || opzioni.length === 0) return undefined
  let resto = pseudoCasuale(seme) * totale
  for (const opzione of opzioni) {
    resto -= opzione.peso
    if (resto <= 0) return opzione.valore
  }
  return opzioni[opzioni.length - 1].valore
}

export function Mercato({ membership, onNavigate }: Props) {
  const league = membership.league as League
  // Squadre e stemmi arrivano da qui: firmare le URL degli stemmi e' gia'
  // risolto, e rifarlo a mano avrebbe prodotto una seconda verita'.
  const dati = useSeasonData(membership)
  const fase = useFaseSquadra(league.id, membership.id, dati.season?.id)
  const faseMercato = useFaseMercato(league.id)
  // Cosa chiede ogni svincolato: chi lo prende firma con quel minutaggio (docs/decisioni-minutaggio.md).
  const soglieMinutaggio = useSoglieMinutaggio(league.id, Boolean(league.tattiche_attive))
  const adesso = useOraCorrente()
  const [rose, setRose] = useState<Giocatore[]>([])
  const [aste, setAste] = useState<Asta[]>([])
  const [svincolati, setSvincolati] = useState<Map<number, Anagrafica>>(new Map())
  // Solo le proprie: la RLS non consegna quelle altrui, ed e' il punto.
  const [mieOfferte, setMieOfferte] = useState<Map<number, number>>(new Map())
  const [schedaApertaId, setSchedaApertaId] = useState<number | null>(null)
  const [attributiScheda, setAttributiScheda] = useState<Attributi>({})
  const [bozzaOfferta, setBozzaOfferta] = useState<Record<number, string>>({})
  // 'OSS' e' la scheda in fondo con i giocatori presi dall'osservatore (19/12/2026).
  const [paginaAstaRuolo, setPaginaAstaRuolo] = useState<MacroRuolo | 'OSS'>('GK')
  const [firmatiOsservatore, setFirmatiOsservatore] = useState<FirmatoOsservatore[]>([])
  const [ordineAste, setOrdineAste] = useState<OrdineAste>('overall')
  // Offrire impegna il denaro: quello che conta non e' il budget ma cio' che
  // resta dopo aver messo da parte le offerte ancora in gioco.
  const [conti, setConti] = useState<{ capienza: number; slot_liberi: number } | null>(null)
  const [caricamento, setCaricamento] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)

  const [filtroRuolo, setFiltroRuolo] = useState<MacroRuolo>('ALL')
  const [filtroEta, setFiltroEta] = useState<[number, number]>([16, 45])
  const [filtroIngaggio, setFiltroIngaggio] = useState<[number, number]>([0, 30])
  const [filtroOverall, setFiltroOverall] = useState<[number, number]>([50, 99])
  const [inCorso, setInCorso] = useState(false)
  const [offertaInCorso, setOffertaInCorso] = useState<{ id: number; tipo: 'offri' | 'modifica' | 'ritira' } | null>(null)
  const [esito, setEsito] = useState<string | null>(null)
  const [esitoErrore, setEsitoErrore] = useState(false)
  const esitoRef = useRef<HTMLParagraphElement>(null)
  // L'esito compare in cima alla pagina, ma l'azione che lo genera (un
  // "Offri" su una carta) puo' avvenire in fondo a una lista lunga: senza
  // questo scroll l'utente non lo vede mai, specie se e' un errore che
  // altrimenti passerebbe per un'offerta riuscita senza dirlo.
  useEffect(() => {
    if (esito) esitoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [esito])
  const [paginaRumor, setPaginaRumor] = useState(0)

  const mostraListaLegacySvincolati = false
  // Nascosto su richiesta dell'utente per provare il mercato senza: resta
  // tutto il codice, basta rimettere a true per riportarlo visibile.
  // L'archivio resta attivo lato server ma, per ora, non è una schermata
  // giocabile: si riattiva senza migrazioni cambiando solo questo flag.
  const mostraArchivioSvincolati = false

  const carica = useCallback(async (silenzioso = false) => {
    if (!silenzioso) setCaricamento(true)
    setErrore(null)
    const [istanzeRes, asteRes, offerteRes, contiRes, osservatoreRes] = await Promise.all([
      supabase.from('player_instances')
        .select('id, team_id, player_id, overall_corrente, eta_corrente, ingaggio, condizione, infortunato_fino_a, ritiro_annunciato, posizioni_override')
        .eq('league_id', league.id).not('team_id', 'is', null),
      supabase.from('free_agent_auctions')
        .select('id, giorno, tornata, player_id, ingaggio_teorico, stato, origine, vincitore_team_id, ingaggio_finale')
        .eq('league_id', league.id).order('giorno', { ascending: false }).order('id').limit(500),
      supabase.from('free_agent_bids').select('auction_id, ingaggio_offerto'),
      supabase.rpc('capienza_squadra', { p_league_id: league.id }),
      supabase.rpc('osservatore_firmati', { p_league_id: league.id }),
    ])
    const primoErrore = istanzeRes.error ?? asteRes.error ?? offerteRes.error
    if (primoErrore) { setErrore(primoErrore.message); setCaricamento(false); return }

    const istanze = istanzeRes.data ?? []
    const asteRighe = (asteRes.data ?? []) as Asta[]

    // L'overall vero di uno svincolato sta in una di due tabelle a seconda
    // di che tipo di svincolato e': player_instances con team_id nullo se
    // una squadra l'ha gia' avuta, free_agent_progression se non e' mai
    // stato scelto. Si interrogano SOLO per i giocatori realmente all'asta:
    // free_agent_progression ha migliaia di righe per lega (5.167 su
    // LegaBot) e l'API ne restituisce al massimo 1.000, quindi chiederla
    // intera faceva sparire dalla mappa proprio i giocatori oltre quella
    // soglia — che ricadevano sull'overall del catalogo. Filtrando per
    // player_id il risultato e' limitato dal numero di aste (<= 500) e non
    // puo' piu' essere troncato.
    const idsAsta = [...new Set(asteRighe.map((a) => a.player_id))]
    const [progressioneRes, orfaneRes] = idsAsta.length
      ? await Promise.all([
          supabase.from('free_agent_progression')
            .select('player_id, overall_corrente, eta_corrente, overall_inizio_stagione')
            .eq('league_id', league.id).in('player_id', idsAsta),
          // L'infortunio viaggia con l'istanza: uno svincolato rotto resta
          // rotto, e chi offre deve poterlo vedere prima di offrire.
          supabase.from('player_instances')
            .select('player_id, overall_corrente, eta_corrente, overall_inizio_stagione, infortunato_fino_a, posizioni_override')
            .eq('league_id', league.id).is('team_id', null).in('player_id', idsAsta),
        ])
      : [{ data: [], error: null }, { data: [], error: null }]
    const istanzeSvincolate = new Map((orfaneRes.data ?? [])
      .map((i) => [i.player_id, i as { overall_corrente: number; eta_corrente: number; overall_inizio_stagione: number; infortunato_fino_a: number; posizioni_override: string[] | null }]))
    // Le anagrafiche delle aste vanno richieste separatamente da quelle delle
    // rose. In leghe molto popolate l'elenco combinato produce una query REST
    // molto lunga: se proprio una delle quattro righe giornaliere manca dalla
    // risposta, il fallback la mostra come "—" e, senza posizioni, la
    // classifica erroneamente tra i centrocampisti. La query dedicata alle
    // aste resta sempre minuscola e garantisce un giocatore per macro-ruolo.
    const idsRose = [...new Set(istanze.map((i) => i.player_id))]
    const [anagraficaRoseRes, anagraficaAsteRes] = await Promise.all([
      idsRose.length
        ? supabase.from('players').select('id, nome, nome_completo, club, nazionalita, posizioni, piede, altezza, overall, eta, foto_url').in('id', idsRose)
        : Promise.resolve({ data: [], error: null }),
      idsAsta.length
        ? supabase.from('players').select('id, nome, nome_completo, club, nazionalita, posizioni, piede, altezza, overall, eta, foto_url').in('id', idsAsta)
        : Promise.resolve({ data: [], error: null }),
    ])
    const erroreAnagrafica = anagraficaRoseRes.error ?? anagraficaAsteRes.error
    if (erroreAnagrafica) { setErrore(erroreAnagrafica.message); setCaricamento(false); return }
    const idsAnagraficaAste = new Set((anagraficaAsteRes.data ?? []).map((p) => p.id))
    if (idsAsta.some((id) => !idsAnagraficaAste.has(id))) {
      setErrore('Non riesco a caricare tutti i giocatori dell’asta. Riprova tra poco.')
      setCaricamento(false)
      return
    }
    const anagrafica = [
      ...(anagraficaRoseRes.data ?? []),
      ...(anagraficaAsteRes.data ?? []),
    ]

    const fotoFirmate = await Promise.all((anagrafica ?? [])
      .filter((p) => p.foto_url)
      .map(async (p) => {
        if (p.foto_url?.startsWith('http')) return [p.id, p.foto_url] as const
        return [p.id, urlFotoGiocatore(p.foto_url)] as const
      }))
    const fotoPerId = new Map(fotoFirmate.filter((entry): entry is readonly [number, string] => Boolean(entry[1])))
    const perId = new Map((anagrafica ?? []).map((p) => [p.id, p as {
      id: number; nome: string; nome_completo: string | null; club: string; nazionalita: string | null; posizioni: string[]
      piede: string | null; altezza: number | null
      overall: number; eta: number; foto_url: string | null
    }]))
    setAste(asteRighe)
    setMieOfferte(new Map((offerteRes.data ?? []).map((o) => [o.auction_id, o.ingaggio_offerto])))
    // Un errore qui non deve impedire di usare il mercato: e' un indicatore.
    setConti(contiRes.error ? null : contiRes.data as { capienza: number; slot_liberi: number })
    // Anche questo e' solo da guardare: se manca, la scheda resta vuota.
    setFirmatiOsservatore(osservatoreRes.error ? [] : (osservatoreRes.data ?? []).map((r: FirmatoOsservatore) => ({
      ...r,
      foto_url: r.foto_url ? (r.foto_url.startsWith('http') ? r.foto_url : urlFotoGiocatore(r.foto_url) ?? null) : null,
    })))
    const progressionePerId = new Map((progressioneRes.data ?? []).map((r) => [r.player_id, r as { overall_corrente: number; eta_corrente: number; overall_inizio_stagione: number }]))
    setSvincolati(new Map(asteRighe.map((a) => {
      const posizioni = istanzeSvincolate.get(a.player_id)?.posizioni_override ?? perId.get(a.player_id)?.posizioni ?? []
      return [a.player_id, {
      nome: cognome(perId.get(a.player_id)?.nome ?? '—'),
      ruolo: posizioni[0] ?? '—',
      club: perId.get(a.player_id)?.club ?? '—',
      posizioni,
      // Stessa precedenza a tre livelli del server (private.estrai_svincolati_lega
      // e risolvi_aste_giorno): istanza orfana → pool mai scelto → catalogo.
      // Uno svincolato "vero" (gia' stato in rosa) ha l'overall maturato
      // sull'istanza, non in free_agent_progression, che per lui non esiste.
      overall: istanzeSvincolate.get(a.player_id)?.overall_corrente
        ?? progressionePerId.get(a.player_id)?.overall_corrente
        ?? perId.get(a.player_id)?.overall ?? 0,
      eta: istanzeSvincolate.get(a.player_id)?.eta_corrente
        ?? progressionePerId.get(a.player_id)?.eta_corrente
        ?? perId.get(a.player_id)?.eta ?? 0,
      // Stessa precedenza dell'overall qui sopra, sulla stessa fonte: il
      // riferimento di inizio stagione va letto DA DOVE arriva il valore
      // corrente, altrimenti si sottrarrebbero numeri di due tabelle diverse.
      deltaOverall: (() => {
        const fonte = istanzeSvincolate.get(a.player_id) ?? progressionePerId.get(a.player_id)
        return fonte ? fonte.overall_corrente - fonte.overall_inizio_stagione : 0
      })(),
      foto_url: perId.get(a.player_id)?.foto_url ?? null,
      foto_firmata: fotoPerId.get(a.player_id),
      // Solo un'istanza orfana puo' essere infortunata: chi non e' mai stato in
      // rosa (free_agent_progression) non ha mai giocato e non si e' mai rotto.
      infortunatoFinoA: istanzeSvincolate.get(a.player_id)?.infortunato_fino_a ?? 0,
      nomeCompleto: perId.get(a.player_id)?.nome ?? '—',
      nomeEsteso: perId.get(a.player_id)?.nome_completo ?? null,
      nazionalita: perId.get(a.player_id)?.nazionalita ?? null,
      piede: perId.get(a.player_id)?.piede ?? null,
      altezza: perId.get(a.player_id)?.altezza ?? null,
    }]})))
    setRose(istanze.map((i) => {
      const posizioni = i.posizioni_override ?? perId.get(i.player_id)?.posizioni ?? []
      return {
      id: i.id,
      player_id: i.player_id,
      team_id: i.team_id as number,
      overall: i.overall_corrente,
      eta: i.eta_corrente,
      ingaggio: i.ingaggio,
      nome: cognome(perId.get(i.player_id)?.nome ?? '—'),
      ruolo: posizioni[0] ?? '—',
      club: perId.get(i.player_id)?.club,
      nazionalita: perId.get(i.player_id)?.nazionalita,
      posizioni,
      piede: perId.get(i.player_id)?.piede,
      altezza: perId.get(i.player_id)?.altezza,
      foto_firmata: fotoPerId.get(i.player_id),
      condizione: i.condizione,
      infortunatoFinoA: i.infortunato_fino_a,
      ritiroAnnunciato: i.ritiro_annunciato,
    }}))
    setCaricamento(false)
  }, [league.id])

  useEffect(() => { void carica() }, [carica])

  // Stessa ragione di Scambi: la pagina si caricava una volta sola, e un'asta
  // aperta o un giocatore messo in vendita dopo non comparivano piu'. Si
  // ricarica tornando sulla pagina, non a intervalli — un polling costerebbe
  // banda per tutto il tempo in cui la si tiene aperta.
  useEffect(() => {
    const suRitorno = () => { if (document.visibilityState === 'visible') void carica(true) }
    document.addEventListener('visibilitychange', suRitorno)
    window.addEventListener('focus', suRitorno)
    return () => {
      document.removeEventListener('visibilitychange', suRitorno)
      window.removeEventListener('focus', suRitorno)
    }
  }, [carica])

  const nomeSquadra = useCallback(
    (id: number) => dati.teamById.get(id)?.nome ?? 'Squadra',
    [dati.teamById],
  )
  const stemma = useCallback((id: number) => <Crest
    value={dati.teamById.get(id)?.stemma_url ?? null}
    stelle={dati.teamById.get(id)?.titoli_title}
    imageUrl={dati.crestUrlByTeamId.get(id) ?? null}
  />, [dati.teamById, dati.crestUrlByTeamId])

  // Quanti giocatori per macro-ruolo ha ciascuna squadra: e' l'unico segnale
  // che uso per il "rumor" degli svincolati (chi sembra scoperto in quel
  // ruolo). Nessun dato riservato: la rosa delle altre squadre e' gia'
  // pubblica in questa schermata (si vede scegliendo l'avversaria sotto).
  const conteggioRuoli = useMemo(() => {
    const mappa = new Map<number, Record<MacroRuolo, number>>()
    for (const g of rose) {
      const mr = macroRuolo(g.posizioni ?? [g.ruolo])
      const voce = mappa.get(g.team_id) ?? { ALL: 0, GK: 0, DEF: 0, MID: 0, ATT: 0 }
      voce[mr]++
      voce.ALL++
      mappa.set(g.team_id, voce)
    }
    return mappa
  }, [rose])

  // Rumor speculativi sugli svincolati piu' quotati: la squadra di
  // destinazione NON viene dalle offerte reali (busta chiusa, non si tocca),
  // ma da un peso pubblico su slot liberi e scopertura nel ruolo. Puo'
  // anche sbagliare, come i rumor veri.
  const righeRumorSvincolati = useMemo<RigaRumor[]>(() => {
    const aperte = aste.filter((a) => a.stato === 'aperta')
      .sort((a, b) => b.ingaggio_teorico - a.ingaggio_teorico)
      .slice(0, 8)
    return aperte.map((a): RigaRumor | null => {
      const anagrafica = svincolati.get(a.player_id)
      if (!anagrafica) return null
      const mr = macroRuolo(anagrafica.posizioni)
      const opzioni = dati.teams
        .filter((t) => (conteggioRuoli.get(t.id)?.ALL ?? 0) < ROSA_MASSIMA)
        .map((t) => ({ valore: t.id, peso: 1 / (1 + (conteggioRuoli.get(t.id)?.[mr] ?? 0)) }))
      const destinazioneId = scegliPesato(a.id, opzioni)
      if (destinazioneId == null) return null
      return {
        tipo: 'svincolato', key: `rumor-${a.id}`,
        nome: anagrafica.nome, foto: anagrafica.foto_firmata,
        destinazioneId,
      }
    }).filter((r): r is RigaRumor => r !== null)
  }, [aste, svincolati, dati.teams, conteggioRuoli])

  const righeRumor = righeRumorSvincolati
  const paginaRumorMax = Math.max(0, Math.ceil(righeRumor.length / PAGINA_RUMOR) - 1)
  useEffect(() => { setPaginaRumor((p) => Math.min(p, paginaRumorMax)) }, [paginaRumorMax])
  useEffect(() => {
    if (paginaRumorMax < 1) return
    const timer = window.setInterval(() => setPaginaRumor((p) => (p + 1) % (paginaRumorMax + 1)), 6000)
    return () => window.clearInterval(timer)
  }, [paginaRumorMax])

  // Il live e' l'ultima tornata di estrazione della giornata corrente, mai
  // l'unione delle tornate manuali gia' chiuse nello stesso giorno. Esclude
  // le aste di origine spin off-season (funzionalita' rimossa, ma restano
  // aste storiche con questa origine): essendo datate col giorno corrente,
  // altrimenti nasconderebbero un'estrazione del giorno precedente ancora
  // aperta (chiude alle 19:00).
  const asteEstrazione = aste.filter((a) => a.origine === 'estrazione')
  const giornoAste = asteEstrazione[0]?.giorno ?? null
  const asteDelGiorno = asteEstrazione.filter((a) => a.giorno === giornoAste)
  const tornataLive = Math.max(0, ...asteDelGiorno
    .filter((a) => a.origine === 'estrazione')
    .map((a) => a.tornata))
  const nuoviDelGiorno = asteDelGiorno.filter((a) =>
    a.origine === 'estrazione' && a.tornata === tornataLive && a.stato === 'aperta')
  const ultimaPartitaIl = useMemo(() => dati.matches.reduce<number | null>((ultima, partita) => {
    const istante = new Date(partita.simulata_il).getTime()
    return ultima == null || istante > ultima ? istante : ultima
  }, null), [dati.matches])
  const prossimaPartitaIl = dati.fixtures.filter((fixture) => fixture.stato === 'programmata')
    .reduce<number | null>((prossima, fixture) => {
      const istante = new Date(fixture.data_sim).getTime()
      return prossima == null || istante < prossima ? istante : prossima
    }, null)
  const cicloDinamico = ultimaPartitaIl != null && prossimaPartitaIl != null
  // Apre alle 21:30 (Roma) del giorno dell'ultima partita, o appena e' registrata se finisce dopo (20/12/2026)
  const aperturaMercatoIl = ultimaPartitaIl == null ? null : Math.max(ultimaPartitaIl, ore2130RomaDel(ultimaPartitaIl))
  const chiusuraMercatoIl = prossimaPartitaIl == null ? null : prossimaPartitaIl - 2 * 60 * 60 * 1000
  const mercatoDinamicoAperto = cicloDinamico && aperturaMercatoIl != null && chiusuraMercatoIl != null
    && adesso >= aperturaMercatoIl && adesso < chiusuraMercatoIl
  // Bug corretto il 30 agosto 2026: qui c'era anche "|| nuoviDelGiorno.length
  // > 0", pensato per riflettere una riapertura manuale dell'admin fuori
  // orario. Ma l'estrazione automatica di ogni sera lascia SEMPRE almeno
  // un'asta aperta nell'ultima tornata per gran parte del giorno dopo,
  // quindi quella condizione era vera quasi sempre — mostrava il mercato
  // aperto (e il modulo di offerta attivo) anche ben oltre le 19:00, salvo
  // poi farsi rifiutare l'offerta dalla RPC, che applica la regola vera.
  const chiusoPerFase = faseMercato?.giocatoriChiuso ?? false   // playoff, fine stagione, off-season
  const aperto = !chiusoPerFase && (cicloDinamico ? mercatoDinamicoAperto : mercatoAperto())
  const etichettaMercato = chiusoPerFase ? ETICHETTA_GIOCATORI_CHIUSO : cicloDinamico
    ? aperto
      ? `Mercato aperto · chiude tra ${formatCountdown(Math.max(0, (chiusuraMercatoIl ?? adesso) - adesso))}`
      : adesso < (aperturaMercatoIl ?? 0)
        ? `Mercato chiuso · apre tra ${formatCountdown(Math.max(0, (aperturaMercatoIl ?? adesso) - adesso))}`
        : 'Mercato chiuso · in attesa della prossima partita'
    : aperto ? 'Mercato aperto · chiude alle 19:00' : 'Mercato chiuso · apre alle 21:30'
  const mieProposteAperte = nuoviDelGiorno.filter((a) => a.stato === 'aperta' && mieOfferte.has(a.id))
  // Quanto delle mie offerte ancora aperte occupa già capienza (docs/decisioni-economia.md
  // §3): non pro-rata come nel vecchio modello a cassa, l'ingaggio offerto per intero.
  const impegnatoAste = aste.reduce((somma, a) => somma + (a.stato === 'aperta' ? (mieOfferte.get(a.id) ?? 0) : 0), 0)
  const giocatoriSottoContratto = new Set(rose.map((g) => g.player_id))

  const archivioSvincolati = Array.from(new Map(aste
    .filter((a) => a.stato === 'deserta' && !giocatoriSottoContratto.has(a.player_id))
    .map((a) => [a.player_id, a])).values())
    .filter((a) => {
      const g = svincolati.get(a.player_id)
      if (!g) return false
      const macro = macroRuolo(g.posizioni)
      return (filtroRuolo === 'ALL' || macro === filtroRuolo)
        && g.eta >= filtroEta[0] && g.eta <= filtroEta[1]
        && g.overall >= filtroOverall[0] && g.overall <= filtroOverall[1]
        && a.ingaggio_teorico / 1_000_000 >= filtroIngaggio[0]
        && a.ingaggio_teorico / 1_000_000 <= filtroIngaggio[1]
    })

  // La trasparenza e' il resoconto dell'ultima TORNATA di estrazione chiusa,
  // non dell'intera giornata: l'admin puo' aprire piu' mercati nello stesso
  // giorno e ogni nuova tornata deve sostituire la precedente.
  const tornateAste = Array.from(new Map(aste
    .filter((asta) => asta.origine === 'estrazione')
    .map((asta) => [`${asta.giorno}-${asta.tornata}`, { giorno: asta.giorno, tornata: asta.tornata }]))
    .values())
    .sort((a, b) => b.giorno.localeCompare(a.giorno) || b.tornata - a.tornata)
  const tornataTrasparenza = tornateAste.find(({ giorno, tornata }) =>
    !aste.some((asta) => asta.origine === 'estrazione' && asta.giorno === giorno && asta.tornata === tornata && asta.stato === 'aperta')) ?? null
  const giornoTrasparenza = tornataTrasparenza?.giorno ?? null
  const asteVinteTrasparenti = tornataTrasparenza == null ? [] : aste
    .filter((asta) => asta.origine === 'estrazione'
      && asta.giorno === tornataTrasparenza.giorno
      && asta.tornata === tornataTrasparenza.tornata
      && asta.stato === 'assegnata'
      && asta.vincitore_team_id != null)
    .sort((a, b) => a.id - b.id)

  async function offri(asta: Asta) {
    const grezzo = bozzaOfferta[asta.id] ?? ''
    const valore = Math.round(Number(grezzo.replace(',', '.')) * 1_000_000)
    if (!grezzo || Number.isNaN(valore)) { setEsito('Ingaggio non valido.'); setEsitoErrore(true); return }
    setOffertaInCorso({ id: asta.id, tipo: mieOfferte.has(asta.id) ? 'modifica' : 'offri' })
    try {
      const riuscita = await chiama(
        () => supabase.rpc('offri_per_svincolato', { p_auction_id: asta.id, p_ingaggio: valore }),
        'Offerta registrata. Si apre alle 19:00.',
        350,
      )
      if (riuscita) setBozzaOfferta((correnti) => ({ ...correnti, [asta.id]: '' }))
    } finally {
      setOffertaInCorso(null)
    }
  }

  // La RPC esisteva già (controlla proprietà e finestra di mercato lato
  // server) ma nessun bottone la richiamava: ci si poteva solo pentire
  // modificando l'offerta, mai ritirandola del tutto.
  async function ritiraOfferta(asta: Asta) {
    setOffertaInCorso({ id: asta.id, tipo: 'ritira' })
    try {
      await chiama(
        () => supabase.rpc('ritira_offerta', { p_auction_id: asta.id }),
        'Offerta ritirata.',
        350,
      )
    } finally {
      setOffertaInCorso(null)
    }
  }

  async function offriArchivio(asta: Asta) {
    const grezzo = bozzaOfferta[asta.id] ?? ''
    const valore = Math.round(Number(grezzo.replace(',', '.')) * 1_000_000)
    if (!grezzo || Number.isNaN(valore)) { setEsito('Ingaggio non valido.'); setEsitoErrore(true); return }
    setOffertaInCorso({ id: asta.id, tipo: 'offri' })
    try {
      const riuscita = await chiama(
        () => supabase.rpc('offri_per_svincolato_archivio', {
          p_league_id: league.id,
          p_player_id: asta.player_id,
          p_ingaggio: valore,
        }),
        'Offerta registrata. Il giocatore rientra nelle aste di oggi.',
        350,
      )
      if (riuscita) setBozzaOfferta((correnti) => ({ ...correnti, [asta.id]: '' }))
    } finally {
      setOffertaInCorso(null)
    }
  }

  // PromiseLike e non Promise: `supabase.rpc(...)` restituisce un builder
  // che si puo' attendere ma non e' una Promise vera.
  async function chiama(azione: () => PromiseLike<{ error: { message: string } | null }>, successo: string, durataMinima = 0) {
    const partenza = performance.now()
    setInCorso(true)
    setEsito(null)
    setEsitoErrore(false)
    try {
      const { error } = await azione()
      setEsito(error ? error.message : successo)
      setEsitoErrore(Boolean(error))
      // Dopo un'offerta, uno scambio o un ritiro aggiorniamo solo i dati: il
      // loader dell'intera pagina farebbe sembrare un refresh e spezzerebbe il
      // contesto dell'azione appena compiuta.
      if (!error) await carica(true)
      const attesa = Math.max(0, durataMinima - (performance.now() - partenza))
      if (attesa) await new Promise((resolve) => window.setTimeout(resolve, attesa))
      return !error
    } finally {
      setInCorso(false)
    }
  }

  // La scheda di uno svincolato: stesso pannello della rosa e degli scambi,
  // senza nessuna azione — da qui si guarda e basta. Serve soprattutto a
  // vedere per quante giornate e' fermo prima di offrire.
  const scheda = schedaApertaId === null ? null : svincolati.get(schedaApertaId) ?? null

  // Gli attributi arrivano solo ora, per questo giocatore: chiederli per tutti
  // in lista costava 860 KB a ogni apertura della pagina. Sono quelli veri in
  // questa lega (crescita dall'overall attuale), non quelli del catalogo.
  async function apriScheda(playerId: number) {
    setAttributiScheda(await attributiInLega(league.id, playerId))
    setSchedaApertaId(playerId)
  }

  const cardSvincolato = (a: Asta, compatta = false) => {
    const g = svincolati.get(a.player_id)
    const mia = a.stato === 'aperta' ? mieOfferte.get(a.id) : undefined
    const azioneInCorso = offertaInCorso?.id === a.id ? offertaInCorso.tipo : null
    const macro = macroRuolo(g?.posizioni ?? [])
    const chiede = g ? gradinoRichiesto(soglieMinutaggio, g.overall, g.eta, g.posizioni?.[0]) : null
    return <article key={a.id} className={`free-agent-card ${compatta ? 'is-compact' : ''} ${a.stato !== 'aperta' ? 'is-closed' : ''}`}>
      <div className="free-agent-card__portrait">
        {g?.foto_firmata ? <img src={g.foto_firmata} alt="" loading="lazy" /> : <span aria-hidden="true">?</span>}
        <b>
          <span className="ovr-con-delta">
            {g?.overall ?? '—'}
            {g && g.deltaOverall !== 0 && <i
              className={`ovr-delta ovr-delta--${g.deltaOverall > 0 ? 'su' : 'giu'}`}
              title={`${g.deltaOverall > 0 ? 'Migliorato' : 'Peggiorato'} di ${Math.abs(g.deltaOverall)} da inizio stagione`}
            >{g.deltaOverall > 0 ? '+' : '−'}{Math.abs(g.deltaOverall)}</i>}
          </span>
        </b>
      </div>
      <div className="free-agent-card__body">
        <header>
          <span className={`role-pill role-pill--${macro.toLowerCase()}`}>{g?.ruolo ? ruoloIt(g.ruolo) : '—'}</span>
          <small>{MACRO_LABEL[macro]}</small>
        </header>
        <button className="free-agent-card__apri" type="button"
          onClick={() => void apriScheda(a.player_id)}
          aria-label={`Scheda di ${g?.nome ?? 'giocatore'}`}>
          <strong>{g?.nome ?? `#${a.player_id}`}</strong>
          <p>{g?.eta ?? '—'} anni · {g?.posizioni ? ruoliIt(g.posizioni, ' / ') : '—'}</p>
        </button>
        {/* L'infortunio viaggia con l'istanza: chi viene svincolato rotto resta
            rotto, e chi offre deve saperlo PRIMA di offrire. Prima non si
            vedeva da nessuna parte, e si deduceva — male — che fosse guarito. */}
        {g && g.infortunatoFinoA > 0 && (
          <span className="free-agent-card__infortunio">
            Infortunato · {g.infortunatoFinoA} {g.infortunatoFinoA === 1 ? 'giornata' : 'giornate'}
          </span>
        )}
        {chiede && <span className={`free-agent-card__chiede is-${chiede}`} title={GRADINI_MINUTAGGIO[chiede].detto}>Chiede: {nomeConSoglia(chiede)}</span>}
        <footer>
          <em>Ingaggio minimo {milioni(a.ingaggio_teorico)}</em>
          {a.origine === 'spin_offseason' && <i>Spin</i>}
          {a.stato !== 'aperta' && <i>{a.stato === 'assegnata' ? 'Assegnato' : 'Svincolato storico'}</i>}
        </footer>
      </div>
      <div className={`free-agent-card__bid${!aperto ? ' is-mercato-chiuso' : ''}`}>
        <input
          type="text" inputMode="decimal" disabled={!aperto}
          placeholder={mia ? (mia / 1_000_000).toFixed(1).replace('.', ',') : 'M€'}
          value={bozzaOfferta[a.id] ?? ''}
          onChange={(e) => setBozzaOfferta({ ...bozzaOfferta, [a.id]: e.target.value })}
        />
        <div className="free-agent-card__bid-azioni">
          <button className={`button button--secondary${azioneInCorso && azioneInCorso !== 'ritira' ? ' offerta-in-corso' : ''}`} type="button"
            disabled={inCorso || !aperto || a.stato !== 'aperta'} onClick={() => void offri(a)}>
            {azioneInCorso && azioneInCorso !== 'ritira' ? <><span className="offerta-spinner" role="status" aria-label="Operazione sull'offerta in corso" />{azioneInCorso === 'modifica' ? 'Aggiorno…' : 'Invio…'}</> : !aperto ? 'Chiuso' : a.stato !== 'aperta' ? 'Non disponibile' : mia ? 'Modifica' : 'Offri'}
          </button>
          {mia !== undefined && a.stato === 'aperta' && <button className={`button button--danger-ghost${azioneInCorso === 'ritira' ? ' offerta-in-corso' : ''}`} type="button"
            disabled={inCorso || !aperto} onClick={() => void ritiraOfferta(a)}>
            {azioneInCorso === 'ritira' ? <><span className="offerta-spinner" role="status" aria-label="Ritiro offerta in corso" />Ritiro…</> : 'Ritira'}
          </button>}
        </div>
        {mia && <small>Hai offerto {milioni(mia)}</small>}
      </div>
    </article>
  }

  // Stessa sagoma di card, per ruolo GK/DEF/MID/ATT nell'ordine in cui si
  // gioca a calcio: piu' facile trovare "quel difensore" in un elenco di 24
  // che scorrere l'ordine casuale con cui escono dall'estrazione.
  const perRuolo = (elenco: Asta[]) => {
    const gruppi = new Map<MacroRuolo, Asta[]>()
    for (const a of elenco) {
      const macro = macroRuolo(svincolati.get(a.player_id)?.posizioni ?? [])
      gruppi.set(macro, [...(gruppi.get(macro) ?? []), a])
    }
    return ORDINE_MACRO_RUOLO
      .filter((ruolo) => (gruppi.get(ruolo) ?? []).length > 0)
      .map((ruolo) => ({ ruolo, aste: gruppi.get(ruolo)! }))
  }

  const gruppiAsta = perRuolo(nuoviDelGiorno)
  const paginaAsta = paginaAstaRuolo === 'OSS' ? undefined
    : gruppiAsta.find((gruppo) => gruppo.ruolo === paginaAstaRuolo) ?? gruppiAsta[0]

  const cardOsservatore = (f: FirmatoOsservatore) => {
    const macro = macroRuolo(f.posizioni ?? [])
    return <article key={f.richiesta_id} className="free-agent-card free-agent-card--osservatore">
      <div className="free-agent-card__portrait">
        {f.foto_url ? <img src={f.foto_url} alt="" loading="lazy" /> : <span aria-hidden="true">?</span>}
        <b><span className="ovr-con-delta">{f.overall}</span></b>
      </div>
      <div className="free-agent-card__body">
        <header>
          <span className={`role-pill role-pill--${macro.toLowerCase()}`}>{f.posizioni?.[0] ? ruoloIt(f.posizioni[0]) : '—'}</span>
          <small>{f.fascia === 'giovane' ? 'Giovane' : 'Esperto'}</small>
        </header>
        <div className="free-agent-card__apri">
          <strong>{cognome(f.nome)}</strong>
          <p>{f.eta} anni · {f.posizioni?.length ? ruoliIt(f.posizioni, ' / ') : '—'}</p>
        </div>
        <footer>
          {f.ingaggio !== null && <em>Ingaggio {milioni(f.ingaggio)}</em>}
        </footer>
      </div>
      <div className="free-agent-card__osservatore">
        {stemma(f.team_id)}
        <span><small>Preso da</small><strong>{nomeSquadra(f.team_id)}</strong>
          {f.firmata_il && <small>{new Date(f.firmata_il).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'Europe/Rome' })}</small>}</span>
      </div>
    </article>
  }
  // A parita' (stessa eta' o stesso ingaggio) decide l'overall, poi il nome.
  const asteOrdinate = paginaAsta ? [...paginaAsta.aste].sort((a, b) => {
    const ga = svincolati.get(a.player_id)
    const gb = svincolati.get(b.player_id)
    const overall = (gb?.overall ?? 0) - (ga?.overall ?? 0)
    const primo = ordineAste === 'giovani' ? (ga?.eta ?? 99) - (gb?.eta ?? 99)
      : ordineAste === 'esperti' ? (gb?.eta ?? 0) - (ga?.eta ?? 0)
      : ordineAste === 'ingaggio' ? a.ingaggio_teorico - b.ingaggio_teorico
      : overall
    return primo || overall || (ga?.nome ?? '').localeCompare(gb?.nome ?? '')
  }) : []

  useEffect(() => {
    if (giornoAste === null || tornataLive === 0) return
    setPaginaAstaRuolo('GK')
  }, [giornoAste, tornataLive])

  return <main className="app-shell season-shell">
    <GameNav league={league} active="mercato" onNavigate={onNavigate} />
    <header className="topbar season-topbar">
      <div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div>
      <span className={`mercato-finestra ${aperto ? 'e-aperto' : ''}`}>
        {etichettaMercato}
      </span>
    </header>

    {caricamento && <div className="season-page"><section className="season-state is-caricamento mercato-caricamento"><LoadingLogo compatto /><h2>Preparo il mercato…</h2><p>Recupero trattative, svincolati e disponibilità.</p><span className="caricamento-barra" aria-hidden="true" /></section></div>}
    {errore && <div className="season-page"><p className="season-empty">{errore}</p></div>}

    {!caricamento && !errore && <div className="season-page season-page--narrow">
      <PopupSpiegazione userId={membership.user_id} hintKey="mercato-free-agent-v5" titolo="Come funziona il Free Agent">
        <p>Ogni sera alle 21:30 esce <strong>un giocatore per ruolo</strong> (portiere, difensore, centrocampista, attaccante), più i giocatori svincolati dalle squadre e i non scelti del Draft: restano in vetrina al massimo <strong>30 giorni di mercato</strong>, poi escono se nessuno li ha presi.</p>
        <p>È un'asta a busta chiusa dalle 21:30 alle 19:00: offri l'ingaggio annuale che sei disposto a pagare, ma <strong>nessuno vede le offerte altrui</strong> e nemmeno tu vedi quanto chiede davvero il giocatore. Alle 19:00 vince l'offerta più alta sopra la richiesta nascosta; a parità vince chi ha offerto prima. Un'asta andata deserta non si riapre.</p>
        <p>Offrire <strong>impegna la capienza salariale</strong> finché l'asta non si chiude: se perdi o ritiri l'offerta torna libera. Attenzione allo svincolo: il giocatore che tagli libera il posto in rosa, ma <strong>il suo ingaggio resta sul tuo tetto</strong> fino alla fine del contratto, a meno che un'altra squadra non lo prenda (in off-season si svincola come prima, senza peso sul tetto). Durante i playoff e l'off-season questo mercato è chiuso.</p>
        <p>Ogni giocatore <strong>chiede un minutaggio</strong>, uguale per tutte le squadre: titolare fisso, turnover, sporadico o promessa futura, con tra parentesi la percentuale minima di minuti. Chi lo prende <strong>firma con quella promessa</strong>: se poi non lo fai giocare come pattuito prima ti richiama, poi chiede la cessione e non rinnova più. L'asta resta solo sull'ingaggio: il minutaggio non si tratta, lo si accetta.</p>
      </PopupSpiegazione>
      <section className="season-title-row">
        <div>
          <p className="kicker">Stagione {league.stagione_corrente} · {league.nome}</p>
          <h1>Free Agent.</h1>
          <p>Asta a busta chiusa: si offre dalle 21:30 alle 19:00.</p>
        </div>
        <div className="season-total">
          <strong>{milioni(conti ? conti.capienza : 0)}</strong>
          <span>capienza libera</span>
        </div>
      </section>

      {impegnatoAste > 0 && <p className="mercato-impegno">
        <strong>{milioni(impegnatoAste)}</strong> sono impegnati in offerte ancora aperte (l'ingaggio pieno
        offerto) e tornano disponibili se le perdi o le ritiri. Posti liberi in rosa: <strong>{conti?.slot_liberi ?? '—'}</strong>.
      </p>}

      {esito && <p ref={esitoRef} className={`notice ${esitoErrore ? 'notice--error' : 'notice--success'}`}>{esito}</p>}

      {/* In off-season gli svincolati non si trattano (le RPC rifiutano): niente aste, solo l'avviso. */}
      {league.fase_carriera === 'offseason' && <section className="mercato-blocco">
        <div className="sezione-testa"><div><p className="kicker">Asta a busta chiusa</p><h2>Mercato svincolati chiuso</h2></div></div>
        <p className="season-empty">In off-season si muovono solo scambi e rinnovi. Il mercato degli svincolati riapre con la nuova stagione.</p>
      </section>}

      {/* ---- Mercato svincolati: nuovi + archivio filtrabile ---- */}
      {league.fase_carriera !== 'offseason' && <section className="mercato-blocco mercato-svincolati">
        <div className="sezione-testa">
          <div><p className="kicker">Asta a busta chiusa</p><h2>Mercato svincolati live</h2></div>
          <span>1 per ruolo + svincolati</span>
        </div>
        <div className="free-agent-daily">
          <div className="free-agent-heading">
            <div><p className="kicker">Asta a busta chiusa</p><h3>{nuoviDelGiorno.length} occasioni</h3></div>
            <small>{giornoAste ?? 'nessuna estrazione'}</small>
          </div>
          {nuoviDelGiorno.length === 0
            ? <p className="season-empty">Nessuna estrazione ancora. I nuovi svincolati escono ogni giorno alle 21:30.</p>
            : <>
                <UnderlineTabs
                  tabs={[...ORDINE_MACRO_RUOLO.map((ruolo) => {
                    const gruppo = gruppiAsta.find((voce) => voce.ruolo === ruolo)
                    return { value: ruolo as MacroRuolo | 'OSS', label: MACRO_LABEL[ruolo], badge: gruppo?.aste.length ?? 0, disabled: !gruppo, activeColor: MACRO_COLORE[ruolo] }
                  }), { value: 'OSS' as const, label: 'Osservatore', badge: firmatiOsservatore.length, disabled: false, activeColor: undefined }]}
                  value={paginaAstaRuolo}
                  onChange={setPaginaAstaRuolo}
                  layoutId="mercato-ruolo-indicator"
                  className="mb-4"
                />
                {paginaAsta && <div className="free-agent-gruppo">
                  <p className="free-agent-gruppo__titolo">{MACRO_LABEL[paginaAsta.ruolo]} · {paginaAsta.aste.length} giocatori</p>
                  <div className="free-agent-ordine" role="group" aria-label="Ordina per">
                    <span>Ordina per</span>
                    {ORDINI_ASTE.map(([valore, testo]) => <button key={valore} type="button" aria-pressed={ordineAste === valore}
                      className={ordineAste === valore ? 'is-attivo' : ''} onClick={() => setOrdineAste(valore)}>{testo}</button>)}
                  </div>
                  <div className="free-agent-grid">{asteOrdinate.map((a) => cardSvincolato(a))}</div>
                </div>}
                {paginaAstaRuolo === 'OSS' && <div className="free-agent-gruppo">
                  <p className="free-agent-gruppo__titolo">Presi con l’osservatore · {firmatiOsservatore.length} giocatori</p>
                  {firmatiOsservatore.length === 0
                    ? <p className="season-empty">Nessuno ha ancora firmato un giocatore trovato dall’osservatore.</p>
                    : <div className="free-agent-grid">{firmatiOsservatore.map(cardOsservatore)}</div>}
                </div>}
              </>}
        </div>

        {mostraArchivioSvincolati && <div className="free-agent-archive">
          <div className="free-agent-heading">
            <div><p className="kicker">Archivio</p><h3>Tutti gli svincolati</h3></div>
            <small>{archivioSvincolati.length} filtrati</small>
          </div>
          <div className="free-agent-filters">
            <label><span>Ruolo</span><select value={filtroRuolo} onChange={(e) => setFiltroRuolo(e.target.value as MacroRuolo)}>
              {(['ALL', 'GK', 'DEF', 'MID', 'ATT'] as MacroRuolo[]).map((r) => <option key={r} value={r}>{MACRO_LABEL[r]}</option>)}
            </select></label>
            <RangeFilter label="Eta" value={filtroEta} min={16} max={45} onChange={setFiltroEta} />
            <RangeFilter label="Ingaggio M€" value={filtroIngaggio} min={0} max={30} onChange={setFiltroIngaggio} />
            <RangeFilter label="Overall" value={filtroOverall} min={50} max={99} onChange={setFiltroOverall} />
          </div>
          {archivioSvincolati.length === 0
            ? <p className="season-empty">Nessun giocatore con questi filtri.</p>
            : <div className="free-agent-list">{archivioSvincolati.map((a) => cardSvincolato(a, true))}</div>}
        </div>}
      </section>}

      {/* ---- Le mie proposte: solo le aste su cui ho gia' offerto, per
          ritirarle o modificarle senza dover ripescare la carta giusta nella
          griglia grande qui sopra. ---- */}
      <section className="mercato-blocco">
        <div className="sezione-testa">
          <div><p className="kicker">Asta a busta chiusa</p><h2>Le mie proposte</h2></div>
          <span>{mieProposteAperte.length} {mieProposteAperte.length === 1 ? 'offerta' : 'offerte'}</span>
        </div>
        <p className="mercato-nota">Solo gli svincolati per cui hai già fatto un'offerta. Da qui la modifichi o la ritiri.</p>
        {mieProposteAperte.length === 0
          ? <p className="season-empty">Non hai ancora offerto per nessuno svincolato oggi.</p>
          : <div className="free-agent-grid">{mieProposteAperte.map((a) => cardSvincolato(a, true))}</div>}
      </section>

      <section className="mercato-blocco mercato-rumors">
        <div className="sezione-testa">
          <div><p className="kicker">Voci di mercato</p><h2>Rumors</h2></div>
          <img className="rumors-logo" src="/loghi/Transfermarkt_logo.svg" alt="" />
        </div>
        {righeRumor.length === 0
          ? <p className="season-empty">Nessuna voce di mercato al momento.</p>
          : <>
            {/* Tutte le pagine restano montate (solo quella attiva e' visibile):
                cosi' il browser carica le foto una volta sola in background,
                invece di doverle ripescare ogni volta che il carosello
                cambia pagina. */}
            {Array.from({ length: paginaRumorMax + 1 }, (_, pagina) => <ul key={pagina} className={`rumors-lista ${pagina === paginaRumor ? '' : 'is-nascosta'}`}>
              {righeRumor.slice(pagina * PAGINA_RUMOR, pagina * PAGINA_RUMOR + PAGINA_RUMOR).map((riga) =>
                <li key={riga.key} className="rumors-riga rumors-riga--svincolato">
                    <div className="rumors-foto">
                      {riga.foto ? <img src={riga.foto} alt="" /> : <span className="rumors-foto-vuota" aria-hidden="true" />}
                    </div>
                    <div className="rumors-info">
                      <strong>{riga.nome}</strong>
                      <span className="rumors-etichetta rumors-etichetta--svincolato">Rumor</span>
                    </div>
                    <i aria-hidden="true">→</i>
                    <div className="rumors-destinazione">{stemma(riga.destinazioneId)}</div>
                  </li>)}
            </ul>)}
            {righeRumor.length > PAGINA_RUMOR && <div className="rumors-paginazione">
              <button type="button" disabled={paginaRumor === 0} onClick={() => setPaginaRumor((p) => Math.max(0, p - 1))} aria-label="Pagina precedente"><Icona nome="indietro" /></button>
              <span>{paginaRumor + 1} / {paginaRumorMax + 1}</span>
              <button type="button" disabled={paginaRumor === paginaRumorMax} onClick={() => setPaginaRumor((p) => Math.min(paginaRumorMax, p + 1))} aria-label="Pagina successiva"><Icona nome="avanti" /></button>
            </div>}
          </>}
      </section>

      {mostraListaLegacySvincolati && <>
      {/* ---- Svincolati del giorno: a busta chiusa ---- */}
      <section className="mercato-blocco">
        <div className="sezione-testa"><div><p className="kicker">Asta a busta chiusa</p><h2>Svincolati del giorno</h2></div></div>
        <p className="mercato-nota">
          Offri l’ingaggio annuale che sei disposto a pagare. <strong>Nessuno vede le offerte altrui</strong>,
          e nemmeno tu vedi quanto chiede davvero il giocatore: se lo sapessi offriresti sempre un euro sopra.
          Alle 19:00 vince l’offerta più alta che supera la sua richiesta, e <strong>a parità vince chi ha
          offerto prima</strong> — modificare l’offerta fa ripartire il tuo turno. Nessun limite al numero di
          aste vinte: contano solo il budget e gli slot liberi in rosa. <strong>Offrire impegna il
          denaro</strong> finché l’asta non si chiude, così non puoi promettere più di quanto hai.
        </p>

        {asteDelGiorno.length === 0
          ? <p className="season-empty">Nessuna estrazione ancora. I nuovi svincolati escono ogni giorno alle 21:30.</p>
          : <ul className="mercato-aste">
              {asteDelGiorno.map((a) => {
                const g = svincolati.get(a.player_id)
                const mia = mieOfferte.get(a.id)
                return <li key={a.id} className={a.stato !== 'aperta' ? 'e-chiusa' : ''}>
                  <b>{g?.overall ?? '—'}</b>
                  <span>
                    <strong>{g?.nome ?? `#${a.player_id}`}</strong>
                    <small>{ruoloIt(g?.ruolo)} · {g?.eta} anni · ingaggio minimo {milioni(a.ingaggio_teorico)}</small>
                  </span>
                  {a.stato === 'aperta'
                    ? <div className={`mercato-asta-offerta${!aperto ? ' is-mercato-chiuso' : ''}`}>
                        <input
                          type="text" inputMode="decimal" disabled={!aperto}
                          placeholder={mia ? (mia / 1_000_000).toFixed(1).replace('.', ',') : 'M€'}
                          value={bozzaOfferta[a.id] ?? ''}
                          onChange={(e) => setBozzaOfferta({ ...bozzaOfferta, [a.id]: e.target.value })}
                        />
                        <button className="button button--secondary" type="button"
                          disabled={inCorso || !aperto} onClick={() => void offri(a)}>
                          {!aperto ? 'Chiuso' : mia ? 'Modifica' : 'Offri'}
                        </button>
                        {mia !== undefined && <button className="button button--danger-ghost" type="button"
                          disabled={inCorso || !aperto} onClick={() => void ritiraOfferta(a)}>
                          Ritira
                        </button>}
                      </div>
                    : <em className={a.stato === 'assegnata' ? 'e-presa' : ''}>
                        {a.stato === 'assegnata'
                          ? `${nomeSquadra(a.vincitore_team_id ?? 0)} · ${milioni(a.ingaggio_finale ?? 0)}`
                          : 'Nessuno l’ha preso'}
                      </em>}
                  {a.stato === 'aperta' && mia && <i className="mercato-asta-mia">Hai offerto {milioni(mia)}</i>}
                </li>
              })}
            </ul>}
      </section>

      </>}

      {/* ---- Log pubblico: design §9.3, tutti vedono tutto ---- */}
      <section className="mercato-blocco">
        <div className="sezione-testa"><div><p className="kicker">Trasparenza</p><h2>Operazioni concluse</h2></div></div>
        <p className="mercato-nota">
          {giornoTrasparenza
            ? `Esiti della chiusura del ${giornoTrasparenza.split('-').reverse().join('/')}: aste vinte visibili a tutta la lega.`
            : 'Gli esiti del mercato appariranno qui alla prima chiusura.'}
        </p>
        {asteVinteTrasparenti.length === 0
          ? <p className="season-empty">Nessuna operazione conclusa in questa chiusura.</p>
          : <ul className="mercato-trasparenza">
              {asteVinteTrasparenti.map((asta) => {
                const g = svincolati.get(asta.player_id)
                return <li className="mercato-operazione mercato-operazione--asta" key={`asta-${asta.id}`}>
                  <div className="mercato-operazione__portrait">
                    {g?.foto_firmata ? <img src={g.foto_firmata} alt="" /> : <span>{(g?.nome ?? '?').slice(0, 1)}</span>}
                  </div>
                  <div className="mercato-operazione__firma">
                    <small>ASTA VINTA</small>
                    <strong>{g?.nome ?? `Giocatore #${asta.player_id}`}</strong>
                    <span>{g?.ruolo ? ruoloIt(g.ruolo) : 'Svincolato'} · Ingaggio {milioni(asta.ingaggio_finale ?? 0)}</span>
                  </div>
                  <div className="mercato-operazione__club mercato-operazione__club--firma">
                    {stemma(asta.vincitore_team_id!)}
                    <small>FIRMA PER</small>
                    <strong>{nomeSquadra(asta.vincitore_team_id!)}</strong>
                  </div>
                </li>
              })}
            </ul>}
      </section>
    </div>}
    {scheda && <SchedaGiocatore
      osservatore={schedaApertaId != null ? { leagueId: league.id, playerId: schedaApertaId } : undefined}
      giocatore={{
        nome: scheda.nomeCompleto, nomeEsteso: scheda.nomeEsteso, club: scheda.club, nazionalita: scheda.nazionalita,
        posizioni: scheda.posizioni, overall: scheda.overall, eta: scheda.eta,
        piede: scheda.piede, altezza: scheda.altezza,
        infortunatoFinoA: scheda.infortunatoFinoA,
        minutaggioRichiesto: gradinoRichiesto(soglieMinutaggio, scheda.overall, scheda.eta, scheda.posizioni?.[0]),
        attributi: attributiScheda,
      }}
      fotoUrl={scheda.foto_firmata}
      fase={fase}
      tatticheAttive={Boolean(league.tattiche_attive)}
      onClose={() => setSchedaApertaId(null)}
    />}
  </main>
}

function RangeFilter({ label, value, min, max, onChange }: {
  label: string
  value: [number, number]
  min: number
  max: number
  onChange: (value: [number, number]) => void
}) {
  const [from, to] = value
  return <fieldset className="range-filter">
    <legend>{label}</legend>
    <input
      type="number"
      min={min}
      max={to}
      value={from}
      onChange={(e) => onChange([Math.max(min, Math.min(Number(e.target.value), to)), to])}
    />
    <input
      type="number"
      min={from}
      max={max}
      value={to}
      onChange={(e) => onChange([from, Math.min(max, Math.max(Number(e.target.value), from))])}
    />
  </fieldset>
}
