import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { useSeasonData } from '../lib/useSeasonData'
import { stemmaPresetDaValore } from '../lib/teamCrests'

// Partita live (Season 4, per ora solo nelle leghe con leagues.partita_live). L'elenco delle partite che si
// possono guardare e, scelta una, la diretta: e' una pagina a se' (live.html) dentro una cornice, cosi' il suo
// campo e i suoi stili non si mescolano con quelli dell'app.

// onCronaca e onStatistiche aprono la cronaca veloce e il dettaglio della partita ufficiale (quelli di sempre)
type Props = { membership: Membership; onNavigate: (view: GameView) => void; onCronaca: (matchId: number) => void; onStatistiche: (matchId: number) => void; visti: Set<number>; onVista: (matchId: number) => void }
export type Voce = { fixture_id: number; giornata: number; casa: number; ospite: number; inizio: string; stato: 'attesa' | 'in_corso' | 'finita'; gol: [number, number] | null; senzaLive?: boolean }

const ora = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })

// I suoni della partita si preparano qui, dentro il tocco che la apre: sul telefono un suono puo' partire da solo
// (il tifo al calcio d'inizio, il fischio, il boato) solo se il suo lettore e' gia' stato avviato durante un tocco, e
// dentro la pagina della live quel tocco non c'e'. La pagina li riprende da window.__s1Suoni (campo-live/diretta.js).
const SUONI_LIVE: Record<string, string> = {
  tifo0: '/suoni-effetti/stadio-sottofondo-ciclo.m4a', tifo1: '/suoni-effetti/stadio-sottofondo-ciclo.m4a',
  boato: '/suoni-effetti/esultanza-gol.m4a', fischio: '/suoni-effetti/fischio.m4a', fischioLungo: '/suoni-effetti/fischio-lungo.m4a',
  // l'inno di casa: qui parte muto con un file qualunque solo per sbloccare il lettore; la pagina della live gli da' poi il file vero
  inno: '/suoni-effetti/fischio.m4a',
  // la sigla della competizione durante l'intro: stesso trucco dell'inno, il file della fase lo mette la pagina
  sigla: '/suoni-effetti/fischio.m4a',
}
// Sull'iPhone il volume di un lettore non si cambia da codice (Safari lo tiene a 1): il boato piu' basso per gli
// ospiti e la sigla che sfuma uscivano pieni. Questi lettori (file dell'app, stesso dominio) passano da un mixer Web
// Audio con il suo volume (__s1Gain); il mixer nasce qui, nel tocco, e resta nella pagina dell'app fra una partita e
// l'altra (un lettore si collega una volta sola). Inni e tifo restano com'erano: non cambiano volume.
const SUONI_COL_VOLUME = new Set(['boato', 'fischio', 'fischioLungo', 'sigla'])
type LettoreS1 = HTMLAudioElement & { __s1Gain?: GainNode }
function mixerSuoni(w: { __s1Audio?: AudioContext }): AudioContext | null {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return null
    const ctx = (w.__s1Audio ??= new Ctx())
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    return ctx
  } catch { return null }
}
function preparaSuoni() {
  const w = window as unknown as { __s1Suoni?: Record<string, HTMLAudioElement>; __s1Audio?: AudioContext }
  const cassa = (w.__s1Suoni ??= {})
  const ctx = mixerSuoni(w)
  for (const [chiave, src] of Object.entries(SUONI_LIVE)) {
    const a = (cassa[chiave] ??= Object.assign(new Audio(src), { preload: 'auto' })) as LettoreS1
    if (ctx && SUONI_COL_VOLUME.has(chiave) && !a.__s1Gain) {
      try { const g = ctx.createGain(); ctx.createMediaElementSource(a).connect(g); g.connect(ctx.destination); a.__s1Gain = g } catch { /* resta col volume del lettore */ }
    }
    a.pause(); a.muted = true
    void a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false }).catch(() => { a.muted = false })
  }
}

// L'ultima risposta per lega resta in memoria finche' l'app e' aperta: tornando sulla dashboard o sui Risultati le
// schede ci sono subito, e si aggiornano appena arriva la risposta nuova.
type Ricordo = { voci: Voce[]; partite: Map<number, number>; viste: Set<number>; guardate: Set<number> }
const ricordi = new Map<number, Ricordo>()

// L'elenco delle live con i loro tasti, riusabile: nella dashboard (solo la propria partita), nei Risultati e nella
// pagina dedicata. Tiene da se' la partita aperta e la mostra a tutto schermo nella cornice.
type PropsElenco = {
  membership: Membership
  dati: Pick<ReturnType<typeof useSeasonData>, 'teamById' | 'crestUrlByTeamId'>
  onCronaca: (matchId: number) => void
  onStatistiche: (matchId: number) => void
  // le partite che l'allenatore ha gia' visto (live, replay o cronaca) e come segnarne una: finche' la propria
  // partita finita non e' fra queste, la scheda non ne mostra il risultato
  visti: Set<number>
  onVista: (matchId: number) => void
  // solo la partita della propria squadra (dashboard)
  soloMia?: boolean
  // cosa mostrare se non c'e' niente (senza, l'elenco vuoto non occupa spazio)
  vuoto?: ReactNode
  // nei Risultati: subito solo le partite non finite e la propria; le altre finite dietro un tasto
  raccolto?: boolean
  // l'elenco gia' caricato da chi ospita (useElencoLive): senza, lo carica da se'
  elenco?: ElencoCaricato
  // una partita giocata senza diretta (15/12/2026: il Mac era spento all'ora del via e la giornata e' stata
  // simulata al riavvio): si aggiunge all'elenco col suo match, e la scheda la mostra con la live bloccata
  senzaLive?: { voce: Voce; matchId: number } | null
  // true quando almeno una scheda e' a schermo: chi lo ospita puo' nascondere quello che sostituisce
  onPresenti?: (n: number) => void
}

// L'elenco delle live di una lega, letto dal database: le partite, la partita ufficiale di ogni live finita e quali
// l'allenatore ha gia' visto. Si sa tutto insieme o niente (pronto), cosi' chi lo mostra non disegna mai una scheda a
// meta'. Chi apre una pagina puo' chiamarlo per conto suo e aspettarlo prima di mostrarla (la dashboard fa cosi': la
// pagina compare gia' completa), passandolo poi a ElencoLive.
export type ElencoCaricato = {
  voci: Voce[] | null; partite: Map<number, number>; visteDb: Set<number>; errore: string | null
  // le live guardate fino al fischio finale (tabella partite_live_viste): valgono anche prima che esista la partita ufficiale
  guardateDb: Set<number>
  pronto: boolean; ferma: (fermo: boolean) => void; ricarica: () => void
}
export function useElencoLive(leagueId: number, attivo = true): ElencoCaricato {
  const ricordo = ricordi.get(leagueId)
  const [voci, setVoci] = useState<Voce[] | null>(ricordo?.voci ?? null)
  const [errore, setErrore] = useState<string | null>(null)
  // la partita ufficiale di ogni live finita (fixture -> match): c'e' da qualche minuto dopo il fischio finale
  const [partite, setPartite] = useState<Map<number, number>>(ricordo?.partite ?? new Map())
  // le partite gia' viste, lette dal database insieme all'elenco (quelle che l'app conosce possono non essere ancora arrivate)
  const [visteDb, setVisteDb] = useState<Set<number>>(ricordo?.viste ?? new Set())
  const [guardateDb, setGuardateDb] = useState<Set<number>>(ricordo?.guardate ?? new Set())
  const fermo = useRef(false)
  const [giro, setGiro] = useState(0)

  useEffect(() => {
    if (!attivo) return
    let vivo = true
    const carica = async () => {
      const { data, error } = await supabase.rpc('partita_live_elenco', { p_league_id: leagueId })
      if (!vivo) return
      if (error) { setErrore(error.message); return }
      const lista = (data ?? []) as Voce[]
      const finite = lista.filter((v) => v.stato === 'finita').map((v) => v.fixture_id)
      let mappa = new Map<number, number>(), viste = new Set<number>()
      if (finite.length) {
        const { data: righe } = await supabase.from('matches').select('id, fixture_id').in('fixture_id', finite)
        mappa = new Map(((righe ?? []) as Array<{ id: number; fixture_id: number }>).map((r) => [r.fixture_id, r.id]))
        if (mappa.size) {
          const { data: rivelate } = await supabase.from('match_reveals').select('match_id').in('match_id', [...mappa.values()])
          viste = new Set(((rivelate ?? []) as Array<{ match_id: number }>).map((r) => r.match_id))
        }
      }
      let guardate = new Set<number>()
      if (finite.length) {
        const { data: righe } = await supabase.from('partite_live_viste').select('fixture_id').in('fixture_id', finite)
        guardate = new Set(((righe ?? []) as Array<{ fixture_id: number }>).map((r) => r.fixture_id))
      }
      if (!vivo) return
      ricordi.set(leagueId, { voci: lista, partite: mappa, viste, guardate })
      setPartite(mappa); setVisteDb(viste); setGuardateDb(guardate); setErrore(null); setVoci(lista)
    }
    void carica()
    // lo stato cambia da solo (attesa, in corso, finita): si rilegge ogni mezzo minuto, ma non mentre si guarda
    const timer = window.setInterval(() => { if (!fermo.current) void carica() }, 30000)
    return () => { vivo = false; window.clearInterval(timer) }
  }, [leagueId, attivo, giro])

  const ferma = useCallback((v: boolean) => { fermo.current = v }, [])
  const ricarica = useCallback(() => setGiro((n) => n + 1), [])
  return { voci, partite, visteDb, guardateDb, errore, pronto: !attivo || voci != null || errore != null, ferma, ricarica }
}

export function ElencoLive({ membership, dati, onCronaca, onStatistiche, visti, onVista, soloMia = false, raccolto = false, vuoto = null, onPresenti, elenco, senzaLive = null }: PropsElenco) {
  const [tutte, setTutte] = useState(false)
  const league = membership.league as League
  // l'elenco: quello che gli passa chi lo ospita, se lo ha gia' caricato, altrimenti il suo
  const proprio = useElencoLive(league.id, !elenco)
  const caricato = elenco ?? proprio
  const { visteDb, guardateDb, errore, ferma, ricarica } = caricato
  const voci = useMemo(() => (caricato.voci && senzaLive && !caricato.voci.some((v) => v.fixture_id === senzaLive.voce.fixture_id) ? [...caricato.voci, senzaLive.voce] : caricato.voci), [caricato.voci, senzaLive])
  const partite = useMemo(() => (senzaLive ? new Map(caricato.partite).set(senzaLive.voce.fixture_id, senzaLive.matchId) : caricato.partite), [caricato.partite, senzaLive])
  const [aperta, setAperta] = useState<number | null>(null)
  // una partita finita si rivede dall'intro, senza comandi
  const [rivedi, setRivedi] = useState(false)
  // mentre si guarda una partita l'elenco non si rilegge; usciti, si rilegge subito
  useEffect(() => { ferma(aperta != null); if (aperta == null) ricarica() }, [aperta, ferma, ricarica])

  // durante l'intro la pagina della live chiede tutto lo schermo: la riga col tasto d'uscita si riduce a una
  // crocetta appoggiata sopra, senza dividere l'immagine
  const [inIntro, setInIntro] = useState(false)
  useEffect(() => {
    if (aperta == null) { setInIntro(false); return }
    const ascolta = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.s1live === 'intro') setInIntro(Boolean(e.data.attiva)) }
    window.addEventListener('message', ascolta)
    return () => window.removeEventListener('message', ascolta)
  }, [aperta])
  const mia = (v: Voce) => v.casa === membership.id || v.ospite === membership.id
  // La propria partita guardata fino in fondo si segna vista quando esiste la partita ufficiale (arriva poco dopo
  // il fischio finale). Una live dura 7 minuti e 20 (dal 18/12: due tempi da 3'30" e l'intervallo); il replay ha
  // davanti anche l'intro, di un minuto.
  const DURATA_MS = 440_000, INTRO_MS = 63_000   // di riserva: di norma lo dice la pagina della live col suo avviso di fine
  const [guardateQui, setGuardate] = useState<Set<number>>(new Set())
  // quelle segnate adesso e quelle lette dal database
  const guardate = useMemo(() => new Set([...guardateQui, ...guardateDb]), [guardateQui, guardateDb])
  // La pagina della live avvisa quando arriva il fischio finale: da quel momento la partita e' vista, anche se si
  // esce subito. Si scrive nel database, cosi' vale anche cambiando pagina o riaprendo l'app.
  const segnaGuardata = useCallback((fixtureId: number) => {
    setGuardate((g) => (g.has(fixtureId) ? g : new Set(g).add(fixtureId)))
    void supabase.from('partite_live_viste').upsert({ fixture_id: fixtureId }, { onConflict: 'fixture_id,user_id', ignoreDuplicates: true }).then(() => {})
  }, [])
  useEffect(() => {
    if (aperta == null) return
    const ascolta = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.s1live === 'fine') { const v = voci?.find((x) => x.fixture_id === aperta); if (v && (v.casa === membership.id || v.ospite === membership.id)) segnaGuardata(aperta) } }
    window.addEventListener('message', ascolta)
    return () => window.removeEventListener('message', ascolta)
  }, [aperta, voci, membership.id, segnaGuardata])
  const apertaDa = useRef(0)
  const apri = (v: Voce, comeReplay: boolean) => { preparaSuoni(); apertaDa.current = Date.now(); setRivedi(comeReplay); setAperta(v.fixture_id) }
  const esci = () => {
    // usciti dalla partita, niente deve continuare a suonare
    for (const a of Object.values((window as unknown as { __s1Suoni?: Record<string, HTMLAudioElement> }).__s1Suoni ?? {})) a.pause()
    const v = voci?.find((x) => x.fixture_id === aperta)
    // Uscendo dalla propria partita in corso la squadra torna al secondo, se la stava guidando l'allenatore (chi e'
    // dentro la live guida lui; fuori, i cambi li fa il secondo). Il server non fa niente se guidava gia' il secondo.
    if (v && mia(v) && !rivedi && aperta != null) void supabase.functions.invoke('partita-live', { body: { azione: 'ordina', fixture_id: aperta, ordine: { tipo: 'pilota', attivo: true, auto: true }, solo_se_guido: true } }).catch(() => {})
    if (v && mia(v)) {
      const finoInFondo = rivedi ? Date.now() - apertaDa.current >= DURATA_MS + INTRO_MS : Date.now() >= new Date(v.inizio).getTime() + DURATA_MS
      if (finoInFondo) segnaGuardata(v.fixture_id)
    }
    setAperta(null)
  }
  useEffect(() => {
    for (const f of guardate) { const m = partite.get(f); if (m != null && !visti.has(m)) onVista(m) }
  }, [guardate, partite, visti, onVista])
  // il risultato della propria partita finita resta coperto finche' non la si e' vista
  const coperta = (v: Voce) => v.stato === 'finita' && mia(v) && !guardate.has(v.fixture_id) && !(partite.has(v.fixture_id) && (visti.has(partite.get(v.fixture_id)!) || visteDb.has(partite.get(v.fixture_id)!)))
  // nella dashboard una sola scheda: la partita in corso, altrimenti quella che sta per cominciare, altrimenti l'ultima finita
  const peso = (v: Voce) => (v.stato === 'in_corso' ? 0 : v.stato === 'attesa' ? 1 : 2)
  const ordinate = !voci ? null : soloMia
    ? voci.filter(mia).sort((a, b) => peso(a) - peso(b) || (a.stato === 'attesa' ? a.inizio.localeCompare(b.inizio) : b.inizio.localeCompare(a.inizio))).slice(0, 1)
    : [...voci].sort((a, b) => Number(mia(b)) - Number(mia(a)) || peso(a) - peso(b))
  const nascoste = raccolto && !tutte && ordinate ? ordinate.filter((v) => v.stato === 'finita' && !mia(v)).length : 0
  const visibili = ordinate && nascoste ? ordinate.filter((v) => v.stato !== 'finita' || mia(v)) : ordinate
  // si avvisa solo a elenco letto (o fallito): prima non si sa ancora se c'e' una partita da mostrare
  const quante = ordinate ? ordinate.length : errore ? 0 : null
  useEffect(() => { if (quante != null) onPresenti?.(quante) }, [quante, onPresenti])

  // una squadra della scheda: stemma grande e nome sotto, come nelle schermate partita dei videogiochi
  const squadra = (id: number) => {
    // lo stemma caricato dalla squadra, oppure quello della galleria (come fa Crest nel resto dell'app)
    const t = dati.teamById.get(id), stemma = dati.crestUrlByTeamId.get(id) ?? stemmaPresetDaValore(t?.stemma_url ?? null)?.src
    return <div className="lv-sq">
      <span className="lv-sq__stemma">{stemma ? <img src={stemma} alt="" /> : <i aria-hidden="true">{(t?.nome ?? '?').slice(0, 1)}</i>}</span>
      <b>{t?.nome ?? 'Squadra'}</b>
    </div>
  }
  const icona = (d: ReactNode) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
  const IC = {
    gioca: icona(<path d="M7 4.500v15l12.500-7.500Z" fill="currentColor" stroke="none" />),
    lampo: icona(<path d="M13 2.500 5 13.500h6l-1 8 8-11h-6Z" />),
    numeri: icona(<><path d="M5 20V11" /><path d="M12 20V4" /><path d="M19 20v-6" /></>),
    entra: icona(<><path d="M10 4.500H6.500a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10" /><path d="M14 8l4 4-4 4" /><path d="M18 12H9" /></>),
  }

  return <>
    {aperta != null && <div className={`live-cornice${inIntro ? ' is-intro' : ''}`}>
      <button type="button" className="live-cornice__esci" onClick={esci} aria-label={rivedi ? 'Esci dal replay' : 'Esci dalla diretta'}><span>{rivedi ? 'Esci dal replay' : 'Esci dalla diretta'}</span></button>
      <iframe title="Partita live" src={`/live.html?fixture=${aperta}${rivedi ? '&rivedi=1' : ''}${new URLSearchParams(window.location.search).get('provavar') === '1' ? '&provavar=1' : ''}`} allow="autoplay" />
    </div>}
    {errore && !soloMia && <p className="form-error">{errore}</p>}
    {!errore && ordinate == null && !soloMia && <p className="live-pagina__vuoto">Carico le partite…</p>}
    {ordinate && ordinate.length === 0 && vuoto}
    {visibili && visibili.length > 0 && <ul className="lv-elenco">
      {visibili.map((v) => <li key={v.fixture_id} className={`lv-card is-${v.stato}${mia(v) ? ' is-mia' : ''}`}>
        <div className="lv-testa">
          <span className="lv-giornata">Giornata {v.giornata}</span>
          <span className={`lv-stato is-${v.stato}`}>{v.stato === 'in_corso' ? <><i aria-hidden="true" />In diretta</> : v.stato === 'attesa' ? `Alle ${ora(v.inizio)}` : 'Finita'}</span>
        </div>
        <div className="lv-sfida">
          {squadra(v.casa)}
          <div className="lv-ris">{coperta(v) ? <><b>?</b><span aria-hidden="true">–</span><b>?</b></> : v.gol ? <><b>{v.gol[0]}</b><span aria-hidden="true">–</span><b>{v.gol[1]}</b></> : <small>{ora(v.inizio)}</small>}</div>
          {squadra(v.ospite)}
        </div>
        {v.stato !== 'finita'
          ? <button type="button" className="lv-tasto lv-tasto--primo" onClick={() => apri(v, false)}>{v.stato === 'attesa' ? IC.entra : IC.gioca}<span>{v.stato === 'attesa' ? 'Entra nello stadio' : 'Guarda la diretta'}</span></button>
          : <>
            {/* a partita finita si sceglie come riviverla: la live intera dall'intro, la cronaca veloce o i numeri */}
            {v.senzaLive
              ? <button type="button" className="lv-tasto lv-tasto--primo" disabled>{IC.gioca}<span>Live non disponibile<small>Giornata giocata senza diretta</small></span></button>
              : <button type="button" className="lv-tasto lv-tasto--primo" onClick={() => apri(v, true)}>{IC.gioca}<span>Rivedi la live<small>Dall’intro, senza comandi</small></span></button>}
            <div className="lv-due">
              <button type="button" className="lv-tasto" disabled={!partite.has(v.fixture_id)} onClick={() => onCronaca(partite.get(v.fixture_id)!)}>{IC.lampo}<span>Cronaca veloce{!partite.has(v.fixture_id) && <small>Tra qualche minuto</small>}</span></button>
              <button type="button" className="lv-tasto" disabled={!partite.has(v.fixture_id) || coperta(v)} onClick={() => onStatistiche(partite.get(v.fixture_id)!)}>{IC.numeri}<span>Statistiche{!partite.has(v.fixture_id) ? <small>Tra qualche minuto</small> : coperta(v) && <small>Dopo aver visto la partita</small>}</span></button>
            </div>
          </>}
      </li>)}
    </ul>}
    {nascoste > 0 && <button type="button" className="lv-altre" onClick={() => setTutte(true)}>{icona(<path d="M6 9.500l6 6 6-6" />)}<span>Mostra le altre {nascoste} live finite</span></button>}
  </>
}

// La pagina dedicata resta raggiungibile (collegamenti vecchi), ma non e' piu' nel menu: la live si apre dalla
// dashboard e dai Risultati (richiesta del committente, 15/11).
export function PaginaPartitaLive({ membership, onNavigate, onCronaca, onStatistiche, visti, onVista }: Props) {
  const league = membership.league as League
  const dati = useSeasonData(membership)
  return <main className="app-shell season-shell">
    <GameNav league={league} active="matches" onNavigate={onNavigate} />
    <header className="topbar season-topbar">
      <div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div>
      <span>Partita live</span>
    </header>
    <div className="season-page season-page--narrow live-pagina">
      <ElencoLive membership={membership} dati={dati} onCronaca={onCronaca} onStatistiche={onStatistiche} visti={visti} onVista={onVista}
        vuoto={<p className="live-pagina__vuoto">Nessuna partita in diretta nelle ultime 24 ore. Le prossime compaiono qui poco prima del calcio d’inizio.</p>} />
    </div>
  </main>
}
