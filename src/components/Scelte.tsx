import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { cognome } from '../lib/nomi'
import { formatCountdown, useOraCorrente } from '../lib/countdown'
import type { League, Membership, SceltaDraft } from '../types'
import { GameNav, type GameView } from './GameNav'
import { PopupSpiegazione } from './PopupSpiegazione'
import { SeasonState } from './SeasonUI'
import { Crest } from './Crest'
import { firmaFoto } from './RosaElenco'
import { ORDINE_MACRO_RUOLO, macroRuolo, ruoliIt, ruoloIt, type MacroRuolo } from '../lib/ruoli'
import { GRADINI_MINUTAGGIO, gradinoRichiesto, nomeConSoglia, useSoglieMinutaggio } from '../lib/minutaggio'
import { useSeasonData } from '../lib/useSeasonData'
import { attributiInLega, type Attributi } from '../lib/attributiGiocatore'
import { useFaseSquadra } from '../lib/faseSquadra'
import { SchedaGiocatore } from './SchedaGiocatore'

type Props = { membership: Membership; onNavigate: (view: GameView) => void }

const ETICHETTA_FINESTRA: Record<SceltaDraft['finestra'], string> = { on: 'ON-Season', off: 'OFF-Season' }
const ETICHETTA_STATO: Record<SceltaDraft['stato'], string> = {
  futura: 'Posizione da determinare',
  determinata: 'Pronta',
  usata: 'Usata',
  vuota: 'Andata a vuoto',
}

type GiocatorePool = { id: number; nome: string; posizioni: string[]; overall: number; eta: number; foto_url: string | null; ingaggio_teorico: number; deltaOverall: number }
type GiocatoreAssegnato = { nome: string; posizioni: string[]; overall: number; deltaOverall: number; foto: string | null }
type FinestraScelte = {
  league_id: number; stagione: number; finestra: SceltaDraft['finestra']
  svelata_il: string; estrazione_il: string | null; risolta_il: string | null
}
type Preferenza = { scelta_id: number; ordine: number; player_id: number }
type SchedaPool = {
  g: GiocatorePool
  anagrafica: { club: string; nazionalita: string | null; nome_completo: string | null; piede: string | null; altezza: number | null } | null
  attributi: Attributi
}

export function Scelte({ membership, onNavigate }: Props) {
  const league = membership.league as League
  // Cosa chiede ogni eleggibile: chi lo sceglie firma con quel minutaggio (docs/decisioni-minutaggio.md).
  const soglieMinutaggio = useSoglieMinutaggio(league.id, Boolean(league.tattiche_attive))
  const dati = useSeasonData(membership)
  const fase = useFaseSquadra(league.id, membership.id, dati.season?.id)
  const adesso = useOraCorrente()
  const [scelte, setScelte] = useState<SceltaDraft[]>([])
  const [finestre, setFinestre] = useState<FinestraScelte[]>([])
  const [preferenze, setPreferenze] = useState<Preferenza[]>([])
  const [pool, setPool] = useState<Map<string, GiocatorePool[]>>(new Map())
  const [foto, setFoto] = useState<Map<number, string>>(new Map())
  const [giocatoriAssegnati, setGiocatoriAssegnati] = useState<Map<number, GiocatoreAssegnato>>(new Map())
  const [loading, setLoading] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  const [esito, setEsito] = useState<string | null>(null)
  const [salvataggioInCorso, setSalvataggioInCorso] = useState<number | null>(null)
  // Bozze locali: scelta_id -> lista ordinata di player_id, inizializzate
  // dalle preferenze già salvate e poi editate liberamente finché non si
  // preme "Salva" (che sostituisce integralmente la lista sul server).
  const [bozze, setBozze] = useState<Record<number, number[]>>({})
  const [schedaPool, setSchedaPool] = useState<SchedaPool | null>(null)

  const carica = async () => {
    setLoading(true)
    const [sceltaRes, finestreRes, prefRes] = await Promise.all([
      supabase.from('scelte_draft').select('*').eq('league_id', league.id).order('stagione').order('finestra'),
      supabase.from('finestre_scelte').select('*').eq('league_id', league.id),
      supabase.from('scelte_preferenze').select('scelta_id, ordine, player_id').order('ordine'),
    ])
    const primoErrore = sceltaRes.error ?? finestreRes.error ?? prefRes.error
    if (primoErrore) { setErrore(primoErrore.message); setLoading(false); return }
    setScelte((sceltaRes.data ?? []) as SceltaDraft[])
    setFinestre((finestreRes.data ?? []) as FinestraScelte[])
    setPreferenze((prefRes.data ?? []) as Preferenza[])
    setLoading(false)
  }

  useEffect(() => { void carica() }, [league.id])

  const teamById = useMemo(() => new Map(dati.teams.map((t) => [t.id, t])), [dati.teams])
  const ordineFinestra: Record<SceltaDraft['finestra'], number> = { on: 0, off: 1 }
  // Una volta risolta la finestra, il ticket "usata"/"vuota" ha esaurito il suo
  // scopo di asset scambiabile: sparisce da qui (badge e lista), ma la riga
  // resta in scelte_draft — è la fonte del riepilogo dell'ultima sessione più sotto.
  const mieScelte = useMemo(
    () => scelte.filter((s) => s.team_proprietario_id === membership.id && s.stato !== 'usata' && s.stato !== 'vuota')
      .sort((a, b) => a.stagione - b.stagione || ordineFinestra[a.finestra] - ordineFinestra[b.finestra]),
    [scelte, membership.id],
  )

  // I ticket di un'altra squadra: sono pubblici (scelte_draft si legge da tutta la lega), si guardano e basta.
  const [squadraVista, setSquadraVista] = useState<number | null>(null)
  const idVisto = squadraVista ?? membership.id
  const squadreElenco = useMemo(
    () => dati.teams.filter((t) => t.attiva).sort((a, b) => (a.id === membership.id ? -1 : b.id === membership.id ? 1 : a.nome.localeCompare(b.nome, 'it'))),
    [dati.teams, membership.id],
  )
  const scelteViste = useMemo(
    () => idVisto === membership.id
      ? mieScelte
      : scelte.filter((s) => s.team_proprietario_id === idVisto && s.stato !== 'usata' && s.stato !== 'vuota')
          .sort((a, b) => a.stagione - b.stagione || ordineFinestra[a.finestra] - ordineFinestra[b.finestra]),
    [scelte, mieScelte, idVisto, membership.id],
  )
  const squadraVistaNome = teamById.get(idVisto)?.nome ?? 'Squadra'

  // Le finestre "attive" sono quelle svelate e non ancora risolte: e' li'
  // che si possono ancora comporre le preferenze. Di solito una sola alla
  // volta, ma niente impedisce (per un attimo) di averne due.
  const finestreAttive = useMemo(
    () => finestre.filter((f) => f.risolta_il == null)
      .sort((a, b) => a.stagione - b.stagione || ordineFinestra[a.finestra] - ordineFinestra[b.finestra]),
    [finestre],
  )

  // L'ultima sessione conclusa: la finestra con la risoluzione più recente,
  // per mostrare chi ha preso chi anche dopo che i ticket "usata"/"vuota"
  // di quella finestra spariscono dalla lista "Le mie scelte" (v. sotto).
  const ultimaFinestraRisolta = useMemo(() => {
    const risolte = finestre.filter((f): f is FinestraScelte & { risolta_il: string } => f.risolta_il != null)
    if (risolte.length === 0) return null
    return risolte.reduce((a, b) => (new Date(a.risolta_il) > new Date(b.risolta_il) ? a : b))
  }, [finestre])

  const scelteUltimaSessione = useMemo(() => {
    if (!ultimaFinestraRisolta) return []
    return scelte.filter((s) => s.stagione === ultimaFinestraRisolta.stagione && s.finestra === ultimaFinestraRisolta.finestra
        && (s.stato === 'usata' || s.stato === 'vuota'))
      .sort((a, b) => (a.posizione ?? 0) - (b.posizione ?? 0))
  }, [scelte, ultimaFinestraRisolta])

  // Anagrafica dei giocatori assegnati nell'ultima sessione: player_instance_id
  // (fissato su scelte_draft alla risoluzione) -> player_id -> nome/foto/overall.
  useEffect(() => {
    let vivo = true
    async function carica() {
      const idIstanze = [...new Set(scelteUltimaSessione.map((s) => s.player_instance_id).filter((id): id is number => id != null))]
      if (idIstanze.length === 0) { setGiocatoriAssegnati(new Map()); return }
      // overall_corrente e non players.overall: questi giocatori sono ormai
      // in rosa e il loro valore progredisce. Il dato giusto e' gia' nella
      // riga che si stava caricando, bastava chiederlo.
      const { data: istanze } = await supabase.from('player_instances')
        .select('id, player_id, overall_corrente, overall_inizio_stagione').in('id', idIstanze)
      if (!vivo) return
      const idGiocatori = [...new Set((istanze ?? []).map((i) => i.player_id))]
      const { data: anagrafica } = idGiocatori.length
        ? await supabase.from('players').select('id, nome, posizioni, overall, foto_url').in('id', idGiocatori)
        : { data: [] }
      if (!vivo) return
      const fotoFirmate = await Promise.all((anagrafica ?? []).filter((p) => p.foto_url)
        .map(async (p) => [p.id, await firmaFoto(p.foto_url)] as const))
      if (!vivo) return
      const fotoPerGiocatore = new Map(fotoFirmate.filter((v): v is [number, string] => Boolean(v[1])))
      const anagraficaPerId = new Map((anagrafica ?? []).map((p) => [p.id, p]))
      const mappa = new Map<number, GiocatoreAssegnato>()
      for (const i of istanze ?? []) {
        const p = anagraficaPerId.get(i.player_id)
        if (p) mappa.set(i.id, {
          nome: p.nome, posizioni: p.posizioni,
          overall: i.overall_corrente ?? p.overall,
          deltaOverall: i.overall_corrente != null && i.overall_inizio_stagione != null
            ? i.overall_corrente - i.overall_inizio_stagione : 0,
          foto: fotoPerGiocatore.get(p.id) ?? null,
        })
      }
      setGiocatoriAssegnati(mappa)
    }
    void carica()
    return () => { vivo = false }
  }, [scelteUltimaSessione])

  // Il pool non è "tutti gli svincolati overall>75": è l'estrazione dedicata
  // alla finestra (private.estrai_pool_scelte, 5 portieri e 6 per ciascun
  // altro ruolo), stabile finché la finestra non si risolve.
  useEffect(() => {
    let vivo = true
    async function caricaPool() {
      const mappa = new Map<string, GiocatorePool[]>()
      await Promise.all(finestreAttive.map(async (f) => {
        const chiave = `${f.stagione}-${f.finestra}`
        const { data, error } = await supabase.from('scelte_pool')
          .select('ingaggio_teorico, players(id, nome, posizioni, overall, eta, foto_url)')
          .eq('league_id', league.id).eq('stagione', f.stagione).eq('finestra', f.finestra)
        if (error) { if (vivo) setErrore(error.message); return }
        const righe = (data ?? [])
          .map((r) => {
            const p = r.players as unknown as Omit<GiocatorePool, 'ingaggio_teorico' | 'deltaOverall'> | null
            return p ? { ...p, ingaggio_teorico: r.ingaggio_teorico as number } : null
          })
          .filter((g): g is Omit<GiocatorePool, 'deltaOverall'> => g != null)

        // players.overall e' il CATALOGO: per chi non e' in nessuna rosa il
        // valore vero vive altrove, e va letto con la stessa precedenza del
        // server (private.estrai_svincolati_lega, risolvi_aste_giorno):
        // istanza orfana -> progressione del pool -> catalogo. Senza questo,
        // la pagina mostrava overall vecchi — stesso difetto gia' corretto
        // nel mercato il 4 settembre.
        // Le due query filtrano sugli id del pool e non sull'intera lega:
        // l'API tronca a 1000 righe, e free_agent_progression ne ha oltre
        // 5000 per lega (e' il modo in cui quel bug era sopravvissuto a due
        // tentativi di correzione).
        const ids = righe.map((g) => g.id)
        const [progressione, orfane] = ids.length
          ? await Promise.all([
              supabase.from('free_agent_progression')
                .select('player_id, overall_corrente, overall_inizio_stagione, eta_corrente')
                .eq('league_id', league.id).in('player_id', ids),
              supabase.from('player_instances')
                .select('player_id, overall_corrente, overall_inizio_stagione, eta_corrente')
                .eq('league_id', league.id).is('team_id', null).in('player_id', ids),
            ])
          : [{ data: [] }, { data: [] }]
        const perId = new Map<number, { overall_corrente: number; overall_inizio_stagione: number; eta_corrente: number }>()
        for (const r of progressione.data ?? []) perId.set(r.player_id, r)
        for (const r of orfane.data ?? []) perId.set(r.player_id, r)  // l'istanza orfana ha la precedenza

        mappa.set(chiave, righe
          .map((g) => {
            const vero = perId.get(g.id)
            return {
              ...g,
              overall: vero?.overall_corrente ?? g.overall,
              eta: vero?.eta_corrente ?? g.eta,
              deltaOverall: vero ? vero.overall_corrente - vero.overall_inizio_stagione : 0,
            }
          })
          .sort((a, b) => b.overall - a.overall))
      }))
      if (vivo) setPool(mappa)
    }
    void caricaPool()
    return () => { vivo = false }
  }, [league.id, finestreAttive.map((f) => `${f.stagione}-${f.finestra}`).join(',')])

  // Stesse firme del modale del draft e della rosa: senza, il pool
  // mostrerebbe sempre gli iniziali al posto delle foto.
  useEffect(() => {
    let vivo = true
    async function firma() {
      const tutti = [...pool.values()].flat()
      const voci = await Promise.all(tutti.map(async (g) => [g.id, await firmaFoto(g.foto_url)] as const))
      if (vivo) setFoto(new Map(voci.filter((v): v is [number, string] => Boolean(v[1]))))
    }
    void firma()
    return () => { vivo = false }
  }, [pool])

  // Inizializza le bozze dalle preferenze già salvate, una sola volta per
  // finestra (non deve sovrascrivere cio' che l'utente sta ancora editando).
  // Chi ha piu' scelte nella stessa finestra compone una lista sola: la bozza
  // sta sotto la scelta con la posizione piu' bassa e parte dalla lista salvata
  // piu' lunga (quella della scelta piu' alta, che la contiene tutta).
  useEffect(() => {
    setBozze((correnti) => {
      const nuove = { ...correnti }
      const perFinestra = new Map<string, SceltaDraft[]>()
      for (const sc of mieScelte) {
        if (sc.stato !== 'determinata') continue
        const k = `${sc.stagione}-${sc.finestra}`
        perFinestra.set(k, [...(perFinestra.get(k) ?? []), sc])
      }
      for (const gruppo of perFinestra.values()) {
        const ordinate = [...gruppo].sort((a, b) => (a.posizione ?? 0) - (b.posizione ?? 0))
        const capo = ordinate[0]
        if (nuove[capo.id] !== undefined) continue
        const liste = ordinate.map((sc) => preferenze.filter((p) => p.scelta_id === sc.id).sort((a, b) => a.ordine - b.ordine).map((p) => p.player_id))
        nuove[capo.id] = liste.reduce((lunga, lista) => lista.length > lunga.length ? lista : lunga, [] as number[])
      }
      return nuove
    })
  }, [mieScelte, preferenze])

  // Scheda di un eleggibile: stesso pannello di mercato e rosa, senza azioni.
  // Anagrafica e attributi (quelli veri in questa lega) arrivano solo ora.
  async function apriSchedaPool(g: GiocatorePool) {
    const [anagraficaRes, attributi] = await Promise.all([
      supabase.from('players').select('club, nazionalita, nome_completo, piede, altezza').eq('id', g.id).maybeSingle(),
      attributiInLega(league.id, g.id),
    ])
    setSchedaPool({ g, anagrafica: (anagraficaRes.data as SchedaPool['anagrafica']) ?? null, attributi })
  }

  async function salvaPreferenze(gruppo: SceltaDraft[]) {
    const capo = gruppo[0]
    const lista = bozze[capo.id] ?? []
    setSalvataggioInCorso(capo.id)
    setEsito(null)
    let errore: string | null = null
    // Ogni scelta riceve la lista fino alla sua posizione (il massimo che il
    // server accetta): all'estrazione la scelta piu' alta salta chi e' gia'
    // stato preso da quella piu' bassa e scende lungo la stessa lista.
    for (const sc of gruppo) {
      const { error } = await supabase.rpc('salva_preferenze_scelta', {
        p_scelta_id: sc.id, p_player_ids: lista.slice(0, sc.posizione ?? 0),
      })
      if (error) { errore = error.message; break }
    }
    setEsito(errore ?? 'Preferenze salvate.')
    if (!errore) await carica()
    setSalvataggioInCorso(null)
  }

  // Una riga del pool degli eleggibili: con il «+» per aggiungerla alla propria lista, oppure di sola lettura.
  const rigaPool = (g: GiocatorePool, onAggiungi?: () => void) => {
              const [primario, ...secondari] = g.posizioni ?? []
              const macro = macroRuolo(g.posizioni ?? [])
                  return <li className="flex items-center gap-3 py-3.5 pr-1.5" key={g.id}>
                          <button type="button" className="scelte-apri-scheda flex min-w-0 flex-1 items-center gap-3" onClick={() => void apriSchedaPool(g)} aria-label={`Scheda di ${g.nome}`}>
                          <div className="h-14 w-12 flex-none">
                            {foto.get(g.id)
                              ? <img className="h-full w-full object-contain object-bottom" src={foto.get(g.id)} alt="" loading="lazy" />
                              : <div className="grid h-full w-full place-items-center rounded-lg bg-white/[0.05] text-lg font-extrabold text-white/25" aria-hidden="true">{g.nome.charAt(0)}</div>}
                          </div>
                          <span className="w-9 flex-none text-center text-xl font-extrabold text-purple-300">
                            <span className="ovr-con-delta">
                              {g.overall}
                              {g.deltaOverall !== 0 && <i
                                className={`ovr-delta ovr-delta--${g.deltaOverall > 0 ? 'su' : 'giu'}`}
                                title={`${g.deltaOverall > 0 ? 'Migliorato' : 'Peggiorato'} di ${Math.abs(g.deltaOverall)} da inizio stagione`}
                              >{g.deltaOverall > 0 ? '+' : '−'}{Math.abs(g.deltaOverall)}</i>}
                            </span>
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                            <strong className="truncate text-[.92rem] font-extrabold text-white">{cognome(g.nome)}</strong>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`role-pill role-pill--${macro.toLowerCase()}`}>{primario ? ruoloIt(primario) : '—'}</span>
                              {secondari.length > 0 && <span className="text-[.68rem] font-semibold text-white/35">{ruoliIt(secondari, ' / ')}</span>}
                              {(() => {
                                const chiede = gradinoRichiesto(soglieMinutaggio, g.overall, g.eta, primario ?? undefined)
                                return chiede && <span className={`free-agent-card__chiede is-${chiede}`} title={GRADINI_MINUTAGGIO[chiede].detto}>Chiede: {nomeConSoglia(chiede)}</span>
                              })()}
                            </div>
                            <span className="text-[.72rem] font-semibold text-white/45">{g.eta} anni</span>
                            <span className="text-[.74rem] font-extrabold text-purple-300">{(g.ingaggio_teorico / 1_000_000).toFixed(1)} M€</span>
                          </div>
                          </button>
                          {onAggiungi && <button type="button" className="scelte-pool__add" aria-label={`Aggiungi ${cognome(g.nome)} alla lista`} onClick={onAggiungi}>+</button>}
                        </li>
  }

  return <main className="app-shell season-shell">
    <GameNav league={league} active="scelte" onNavigate={onNavigate} />
    <header className="topbar season-topbar">
      <div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div>
      <span>Draft</span>
    </header>
    <div className="season-page season-page--narrow">
      <PopupSpiegazione userId={membership.user_id} hintKey="scelte-draft-v3" titolo="Come funziona il mercato a scelte">
        <p>Ogni ticket è una scelta in un mercato ON-Season o OFF-Season futuro. Lo stemma è sempre quello della squadra a cui appartiene la scelta: non cambia se la scelta viene scambiata, cambia solo il proprietario. Nelle OFF-Season l'ordine dipende dal percorso nei playoff; nelle ON-Season dal monte ingaggi, misurato alla chiusura dell'off-season: chi ha il monte ingaggi più basso sceglie prima.</p>
        <p>Quando la finestra si apre vedi la tua posizione e il pool degli eleggibili. Componi una lista di preferenze: se hai più scelte nella stessa finestra, <strong>la lista è una sola</strong> per tutte. All'estrazione le scelte vengono esercitate in ordine di posizione e ciascuna prende la prima preferenza ancora libera che entra sotto il tuo tetto ingaggi; con più scelte, la seconda scorre la stessa lista saltando chi hai già preso.</p>
        <p>Le preferenze si possono cambiare fino a <strong>un'ora prima dell'estrazione</strong>. Se nessuna è più disponibile o sostenibile la scelta resta vuota per quella finestra: non si perde, stavolta non assegna nessuno.</p>
        <p>Accanto a ogni eleggibile vedi che <strong>minutaggio chiede</strong> (titolare fisso, turnover, sporadico o promessa futura, con la percentuale minima di minuti): chi lo sceglie firma con quella promessa e dovrà mantenerla, altrimenti prima ti richiama e poi chiede la cessione.</p>
      </PopupSpiegazione>
      <section className="season-title-row">
        <div>
          <p className="kicker">{league.nome}</p>
          <h1>Draft.</h1>
        </div>
        <div className="season-total">
          <strong>{mieScelte.length}</strong>
          <span>ticket</span>
        </div>
      </section>

      {esito && <p className="notice">{esito}</p>}

      {(dati.loading || loading || dati.error || errore) && <SeasonState loading={dati.loading || loading} error={dati.error ?? errore} onRetry={dati.reload} />}

      {!dati.loading && !loading && !dati.error && !errore && <>

      {finestreAttive.length === 0 && <section className="offseason-card">
        <p className="kicker">Nessuna finestra aperta</p>
        <h2>Prossima finestra non ancora iniziata</h2>
        <p>L'ON-Season si apre a metà stagione, l'OFF-Season durante l'ultima fase dell'off-season.</p>
      </section>}

      {finestreAttive.map((f) => {
        const chiave = `${f.stagione}-${f.finestra}`
        const label = `${ETICHETTA_FINESTRA[f.finestra]} ${f.stagione}`
        const scadenza = f.estrazione_il ? new Date(f.estrazione_il) : null
        const congelate = scadenza != null && adesso >= scadenza.getTime() - 60 * 60 * 1000
        const poolFinestra = pool.get(chiave) ?? []
        const mieScelteFinestra = mieScelte.filter((s) => s.stagione === f.stagione && s.finestra === f.finestra && s.stato === 'determinata')

        return <section className="offseason-card offseason-card--accent" key={chiave}>
          <p className="kicker">Finestra aperta</p>
          <h2>{label}</h2>
          {scadenza
            ? <>
                <p className="scelte-countdown">{formatCountdown(Math.max(0, scadenza.getTime() - adesso))}</p>
                <p>{congelate
                  ? 'Le preferenze sono congelate: mancano meno di un\'ora all\'estrazione.'
                  : 'Le preferenze restano modificabili fino a un\'ora prima dell\'estrazione.'}</p>
              </>
            : <p>La scadenza non è ancora fissata (l'off-season non è ancora iniziata): le preferenze restano modificabili liberamente.</p>}

          {mieScelteFinestra.length === 0
            ? <>
                <p className="season-empty">Non hai scelte pronte in questa finestra: puoi comunque guardare i giocatori eleggibili.</p>
                <details className="scelte-preferenze__aggiungi scelte-preferenze__aggiungi--lettura">
                  <summary><span>Giocatori eleggibili</span><b>{poolFinestra.length} nel pool</b></summary>
                  {poolFinestra.length === 0
                    ? <p className="season-empty">Il pool di questa finestra non è ancora stato svelato.</p>
                    : <ul className="mt-2.5 flex max-h-[620px] list-none flex-col divide-y divide-white/10 overflow-y-auto p-0">
                        {[...poolFinestra].sort((a, b) => ORDINE_MACRO_RUOLO.indexOf(macroRuolo(a.posizioni ?? []) as MacroRuolo) - ORDINE_MACRO_RUOLO.indexOf(macroRuolo(b.posizioni ?? []) as MacroRuolo) || b.overall - a.overall).map((g) => rigaPool(g))}
                      </ul>}
                </details>
              </>
            : [[...mieScelteFinestra].sort((a, b) => (a.posizione ?? 0) - (b.posizione ?? 0))].map((gruppo) => {
                const s = gruppo[0]
                const massimo = Math.max(...gruppo.map((sc) => sc.posizione ?? 0))
                const posizioni = gruppo.map((sc) => `${sc.posizione}ª`)
                const etichetta = posizioni.length === 1 ? `${posizioni[0]} scelta` : `${posizioni.slice(0, -1).join(', ')} e ${posizioni[posizioni.length - 1]} scelta`
                const bozza = bozze[s.id] ?? []
                const salvateLista = gruppo.map((sc) => preferenze.filter((p) => p.scelta_id === sc.id).sort((a, b) => a.ordine - b.ordine).map((p) => p.player_id))
                const salvate = salvateLista.reduce((lunga, lista) => lista.length > lunga.length ? lista : lunga, [] as number[])
                const modificata = JSON.stringify(bozza) !== JSON.stringify(salvate)
                function giocatore(id: number) { return poolFinestra.find((g) => g.id === id) }
                function aggiungi(id: number) {
                  setBozze((correnti) => ({ ...correnti, [s.id]: [...(correnti[s.id] ?? []), id] }))
                }
                function rimuovi(indice: number) {
                  setBozze((correnti) => ({ ...correnti, [s.id]: (correnti[s.id] ?? []).filter((_, i) => i !== indice) }))
                }
                function sposta(indice: number, delta: number) {
                  setBozze((correnti) => {
                    const lista = [...(correnti[s.id] ?? [])]
                    const target = indice + delta
                    if (target < 0 || target >= lista.length) return correnti
                    ;[lista[indice], lista[target]] = [lista[target], lista[indice]]
                    return { ...correnti, [s.id]: lista }
                  })
                }
                return <div className="scelte-preferenze" key={s.id}>
                  <div className="scelte-preferenze__testa">
                    <strong>{etichetta}</strong>
                    <span className={`scelte-preferenze__conteggio ${bozza.length >= massimo ? 'is-completo' : ''}`}>
                      {bozza.length}<i>/{massimo}</i> {massimo === 1 ? 'preferenza' : 'preferenze'}
                    </span>
                  </div>
                  {gruppo.length > 1 && <p className="scelte-preferenze__nota">Una lista sola per tutte le tue scelte. La {posizioni[0]} prende la prima disponibile fra le prime {gruppo[0].posizione}; ogni scelta successiva prende la prima ancora libera della stessa lista.</p>}

                  <ol className="scelte-preferenze__lista">
                    {bozza.length === 0
                      ? <li className="scelte-preferenze__vuota">Nessuna preferenza indicata: se nessuno viene esercitato, resti senza giocatore.</li>
                      : bozza.map((id, indice) => {
                          const g = giocatore(id)
                          const [primario, ...secondari] = g?.posizioni ?? []
                          const macro = macroRuolo(g?.posizioni ?? [])
                          return <li key={id}>
                            <span className="scelte-preferenze__rango">{indice + 1}</span>
                            <div className="scelte-preferenze__foto">
                              {g && foto.get(g.id)
                                ? <img src={foto.get(g.id)} alt="" loading="lazy" />
                                : <span aria-hidden="true">{g ? g.nome.charAt(0) : '?'}</span>}
                            </div>
                            {g
                              ? <>
                                  <b>
                                    <span className="ovr-con-delta">
                                      {g.overall}
                                      {g.deltaOverall !== 0 && <i
                                        className={`ovr-delta ovr-delta--${g.deltaOverall > 0 ? 'su' : 'giu'}`}
                                        title={`${g.deltaOverall > 0 ? 'Migliorato' : 'Peggiorato'} di ${Math.abs(g.deltaOverall)} da inizio stagione`}
                                      >{g.deltaOverall > 0 ? '+' : '−'}{Math.abs(g.deltaOverall)}</i>}
                                    </span>
                                  </b>
                                  <div className="scelte-preferenze__dettagli">
                                    <button type="button" className="scelte-apri-scheda" onClick={() => void apriSchedaPool(g)} aria-label={`Scheda di ${g.nome}`}><strong>{cognome(g.nome)}</strong></button>
                                    <div className="scelte-preferenze__ruoli">
                                      <span className={`role-pill role-pill--${macro.toLowerCase()}`}>{primario ? ruoloIt(primario) : '—'}</span>
                                      {secondari.length > 0 && <small>{ruoliIt(secondari, ' / ')}</small>}
                                    </div>
                                    <span className="scelte-preferenze__meta">{g.eta} anni · {(g.ingaggio_teorico / 1_000_000).toFixed(1)} M€</span>
                                  </div>
                                </>
                              : <div className="scelte-preferenze__dettagli"><strong>#{id}</strong></div>}
                            <div className="scelte-preferenze__azioni">
                              <button type="button" disabled={congelate || indice === 0} onClick={() => sposta(indice, -1)} aria-label="Sposta su">↑</button>
                              <button type="button" disabled={congelate || indice === bozza.length - 1} onClick={() => sposta(indice, 1)} aria-label="Sposta giù">↓</button>
                              <button type="button" disabled={congelate} onClick={() => rimuovi(indice)} aria-label="Rimuovi">✕</button>
                            </div>
                          </li>
                        })}
                  </ol>

                  {!congelate && bozza.length < massimo && <details className="scelte-preferenze__aggiungi">
                    <summary><span>Aggiungi dal pool</span><b>{poolFinestra.length - bozza.length} disponibili</b></summary>
                    <ul className="mt-2.5 flex max-h-[620px] list-none flex-col divide-y divide-white/10 overflow-y-auto p-0">
                      {poolFinestra.filter((g) => !bozza.includes(g.id)).map((g) => rigaPool(g, () => aggiungi(g.id)))}
                    </ul>
                  </details>}

                  <button className="button button--primary" type="button"
                    disabled={congelate || !modificata || salvataggioInCorso === s.id}
                    onClick={() => void salvaPreferenze(gruppo)}>
                    {salvataggioInCorso === s.id ? 'Salvo…' : 'Salva preferenze'}
                  </button>
                </div>
              })}
        </section>
      })}

      <section className="mercato-blocco">
        <div className="sezione-testa">
          <div><p className="kicker">{idVisto === membership.id ? 'Le mie scelte' : 'Scelte di un\'altra squadra'}</p><h2>{idVisto === membership.id ? `${scelteViste.length} ticket` : `${squadraVistaNome} · ${scelteViste.length} ticket`}</h2></div>
          <label className="scelte-squadra">
            <span>Squadra</span>
            <select value={idVisto} onChange={(e) => setSquadraVista(Number(e.target.value))} aria-label="Di quale squadra vedere i ticket">
              {squadreElenco.map((t) => <option key={t.id} value={t.id}>{t.id === membership.id ? `${t.nome} (la mia)` : t.nome}</option>)}
            </select>
          </label>
        </div>
        {scelteViste.length === 0
          ? <p className="season-empty">{idVisto === membership.id ? 'Nessuna scelta ancora assegnata a questa squadra.' : `${squadraVistaNome} non ha ticket in questo momento.`}</p>
          : <ul className="scelte-lista">
              {scelteViste.map((s) => {
                const origine = teamById.get(s.team_origine_id)
                return <li className={`scelta-ticket scelta-ticket--${s.finestra}`} key={s.id}>
                  <div className="scelta-ticket__taglio" aria-hidden="true">
                    <span className="scelta-ticket__stagione">S{s.stagione}</span>
                    <span className={`scelta-ticket__finestra scelta-ticket__finestra--${s.finestra}`}>{ETICHETTA_FINESTRA[s.finestra].toUpperCase()}</span>
                  </div>
                  <div className="scelta-ticket__corpo">
                    <div className="scelta-ticket__origine">
                      <Crest value={origine?.stemma_url ?? null} stelle={origine?.titoli_title} imageUrl={origine ? dati.crestUrlByTeamId.get(origine.id) : undefined} />
                      <small>{origine?.nome ?? 'Squadra sconosciuta'}</small>
                    </div>
                    <div className="scelta-ticket__dettagli">
                      {/* ON-Season: l'ordine si calcola alla chiusura dell'off-season dal monte ingaggi, dal minore al maggiore. */}
                      <strong>{s.posizione != null ? `${s.posizione}ª scelta` : s.finestra === 'on' ? 'Ordine da calcolare' : 'Posizione da determinare'}</strong>
                      <span className={`scelta-ticket__stato scelta-ticket__stato--${s.stato}`}>{s.finestra === 'on' && s.stato === 'futura' ? 'Monte ingaggi minore' : ETICHETTA_STATO[s.stato]}</span>
                    </div>
                  </div>
                </li>
              })}
            </ul>}
      </section>

      {ultimaFinestraRisolta && scelteUltimaSessione.length > 0 && <section className="mercato-blocco">
        <div className="sezione-testa">
          <div>
            <p className="kicker">Ultima sessione</p>
            <h2>{ETICHETTA_FINESTRA[ultimaFinestraRisolta.finestra]} {ultimaFinestraRisolta.stagione}</h2>
          </div>
        </div>
        <ul className="riepilogo-scelte">
          {scelteUltimaSessione.map((s) => {
            const squadra = teamById.get(s.team_proprietario_id)
            const g = s.player_instance_id != null ? giocatoriAssegnati.get(s.player_instance_id) : undefined
            const [primario] = g?.posizioni ?? []
            return <li className="riepilogo-scelte__riga" key={s.id}>
              <span className="riepilogo-scelte__posizione">{s.posizione}ª</span>
              <div className="riepilogo-scelte__squadra">
                <Crest value={squadra?.stemma_url ?? null} stelle={squadra?.titoli_title} imageUrl={squadra ? dati.crestUrlByTeamId.get(squadra.id) : undefined} />
                <small>{squadra?.nome ?? 'Squadra sconosciuta'}</small>
              </div>
              {g
                ? <div className="riepilogo-scelte__giocatore">
                    <div className="riepilogo-scelte__foto">
                      {g.foto ? <img src={g.foto} alt="" loading="lazy" /> : <span aria-hidden="true">{g.nome.charAt(0)}</span>}
                    </div>
                    <div className="riepilogo-scelte__dettagli">
                      <strong>{cognome(g.nome)}</strong>
                      <span className={`role-pill role-pill--${macroRuolo(g.posizioni ?? []).toLowerCase()}`}>{primario ? ruoloIt(primario) : '—'}</span>
                    </div>
                    <b>
                      <span className="ovr-con-delta">
                        {g.overall}
                        {g.deltaOverall !== 0 && <i
                          className={`ovr-delta ovr-delta--${g.deltaOverall > 0 ? 'su' : 'giu'}`}
                          title={`${g.deltaOverall > 0 ? 'Migliorato' : 'Peggiorato'} di ${Math.abs(g.deltaOverall)} da inizio stagione`}
                        >{g.deltaOverall > 0 ? '+' : '−'}{Math.abs(g.deltaOverall)}</i>}
                      </span>
                    </b>
                  </div>
                : <span className="riepilogo-scelte__vuota">Andata a vuoto</span>}
            </li>
          })}
        </ul>
      </section>}
      </>}
    </div>
    {schedaPool && <SchedaGiocatore
      osservatore={{ leagueId: league.id, playerId: schedaPool.g.id }}
      giocatore={{
        nome: schedaPool.g.nome, nomeEsteso: schedaPool.anagrafica?.nome_completo ?? null,
        club: schedaPool.anagrafica?.club ?? '—', nazionalita: schedaPool.anagrafica?.nazionalita ?? null,
        posizioni: schedaPool.g.posizioni, overall: schedaPool.g.overall, eta: schedaPool.g.eta,
        piede: schedaPool.anagrafica?.piede ?? null, altezza: schedaPool.anagrafica?.altezza ?? null,
        infortunatoFinoA: 0,
        minutaggioRichiesto: gradinoRichiesto(soglieMinutaggio, schedaPool.g.overall, schedaPool.g.eta, schedaPool.g.posizioni?.[0]),
        attributi: schedaPool.attributi,
      }}
      fotoUrl={foto.get(schedaPool.g.id)}
      fase={fase}
      tatticheAttive={Boolean(league.tattiche_attive)}
      onClose={() => setSchedaPool(null)}
    />}
  </main>
}
