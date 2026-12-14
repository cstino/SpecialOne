import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { supabase } from '../lib/supabase'
import { useSeasonData } from '../lib/useSeasonData'
import { stemmaPresetDaValore } from '../lib/teamCrests'
import {
  FANTASIE, TAVOLOZZA, RARITA, SPONSOR_RAR, TECNICI_RAR, PAGA, NOME_SPONSOR, DIVISE_INIZIALI,
  componi, caricaBasi, figuraLogo, quandoArrivaUnImmagine, hex,
} from '../lib/divisaDisegno'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { LoadingLogo } from './LoadingLogo'
import { perTela } from '../lib/perTela'

// Il creatore di divise (LootOne, docs/decisioni-lootone.md §8): casa, trasferta e portiere. Si sceglie fra le fantasie
// e gli sponsor che si possiedono; gli altri restano nascosti finche' non si trovano nei PallOni. Lo sponsor e' uno
// per squadra: vale sulle tre divise. Il disegno e' quello della pagina di prova approvata (src/lib/divisaDisegno.ts).

type Lato = 'casa' | 'trasferta' | 'portiere'
type Divisa = { fantasia: string; c1: string; c2: string; c3: string; colletto: number; principale: string; tecnico: string; stemma: 'sinistra' | 'destra' }
type Divise = Record<Lato, Divisa>
type Stato = { attivo: boolean; team_id?: number; divise?: Divise | null; possedute?: { fantasie: string[]; principali: string[]; tecnici: string[] } }
type Fantasia = { id: string; nome: string; r: keyof typeof RARITA }
type Scheda = 'fantasia' | 'colori' | 'colletto' | 'sponsor' | 'stemma'

const LATI: Array<[Lato, string]> = [['casa', 'Casa'], ['trasferta', 'Trasferta'], ['portiere', 'Portiere']]
// Un disegnino per ogni voce del menu: si riconosce prima della parola.
const ICONE_SCHEDE: Record<Scheda, ReactElement> = {
  fantasia: <><path d="M8 4 4 6.5 5.5 10 8 9v11h8V9l2.500 1L20 6.500 16 4a4 4 0 0 1-8 0Z" /><path d="M10.700 8v12M13.300 8v12" /></>,
  colori: <><path d="M12 3.500s6 6.200 6 10.500a6 6 0 0 1-12 0c0-4.300 6-10.500 6-10.500Z" /><path d="M9.500 14.500a2.500 2.500 0 0 0 2.500 2.500" /></>,
  colletto: <><path d="M5 5.500 12 4l7 1.500" /><path d="M5 5.500 12 16l7-10.500" /><path d="M8.300 10.500 5 13M15.700 10.500 19 13" /></>,
  sponsor: <><path d="m12 3.500 2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800Z" /></>,
  stemma: <><path d="M12 3.500 5 6v6c0 4.200 3 7.200 7 8.500 4-1.300 7-4.300 7-8.500V6Z" /><path d="M12 8v8M8.500 11.500h7" /></>,
}
const SCHEDE: Array<[Scheda, string]> = [['fantasia', 'Fantasia'], ['colori', 'Colori'], ['colletto', 'Colletto'], ['sponsor', 'Sponsor'], ['stemma', 'Stemma']]
const COLORI: Array<['c1' | 'c2' | 'c3', string]> = [['c1', 'Colore principale'], ['c2', 'Colore secondario'], ['c3', 'Dettagli: colletto e bordi delle maniche']]
const fantasie = FANTASIE as Fantasia[]
const rarita = RARITA as unknown as Record<string, [string, string]>
const paga = PAGA as Record<string, { paga: string; u?: string; s?: string }>
const nomi = NOME_SPONSOR as Record<string, string>
// il modulo del disegno non ha tipi (e' il codice della prova, tenuto identico): qui si dichiara come si chiama
const disegna = componi as unknown as (d: Divisa, uscita: HTMLCanvasElement | null, stemma?: HTMLImageElement | null, conLoghi?: boolean) => boolean
const lontani = (a: string, b: string) => Math.hypot(...(hex(a) as number[]).map((v, i) => v - (hex(b) as number[])[i])) >= 95

function Lucchetto({ colore }: { colore: string }) {
  return <span className="div-lucchetto" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke={colore} strokeWidth="2.6" strokeLinecap="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg></span>
}

export function PaginaDivise({ membership, onNavigate }: { membership: Membership; onNavigate: (view: GameView) => void }) {
  const league = membership.league as League
  const dati = useSeasonData(membership)
  const [stato, setStato] = useState<Stato | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [divise, setDivise] = useState<Divise>(DIVISE_INIZIALI as Divise)
  const [salvate, setSalvate] = useState<string>('')
  const [lato, setLato] = useState<Lato>('casa')
  const [scheda, setScheda] = useState<Scheda>('fantasia')
  const [occupato, setOccupato] = useState(false)
  const [avviso, setAvviso] = useState<string | null>(null)
  const [giro, setGiro] = useState(0)                        // sale quando arriva un'immagine: fa ridisegnare
  const [stemma, setStemma] = useState<HTMLImageElement | null>(null)
  const grande = useRef<HTMLCanvasElement>(null)
  const mini = useRef<Partial<Record<Lato, HTMLCanvasElement | null>>>({})
  const miniature = useRef(new Map<string, HTMLCanvasElement>())

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.rpc('divise_stato', { p_league_id: league.id })
      if (error) { setErrore(error.message); return }
      const s = data as Stato
      setStato(s)
      if (s.divise) { setDivise(s.divise); setSalvate(JSON.stringify(s.divise)) }
    })()
  }, [league.id])

  useEffect(() => { quandoArrivaUnImmagine(() => setGiro((n) => n + 1)); void caricaBasi(); return () => quandoArrivaUnImmagine(() => {}) }, [])

  // lo stemma della squadra sul petto: serve leggibile dalla tela, quindi caricato con il permesso di lettura
  const sorgenteStemma = useMemo(() => {
    const t = dati.teams.find((x) => x.id === stato?.team_id)
    return t ? (dati.crestUrlByTeamId.get(t.id) ?? stemmaPresetDaValore(t.stemma_url ?? null)?.src ?? null) : null
  }, [dati.teams, dati.crestUrlByTeamId, stato?.team_id])
  useEffect(() => {
    if (!sorgenteStemma) { setStemma(null); return }
    const i = new Image(); i.crossOrigin = 'anonymous'
    i.onload = () => setStemma(i); i.onerror = () => setStemma(null); i.src = perTela(sorgenteStemma)
  }, [sorgenteStemma])

  const mie = useMemo(() => ({
    fantasie: new Set(stato?.possedute?.fantasie ?? []), principali: new Set(stato?.possedute?.principali ?? []), tecnici: new Set(stato?.possedute?.tecnici ?? []),
  }), [stato])
  const d = divise[lato]

  // la maglia grande e le tre piccole
  useEffect(() => {
    if (!stato?.attivo) return
    disegna(d, grande.current, stemma)
    for (const [l] of LATI) disegna(divise[l], mini.current[l] ?? null, stemma)
  }, [divise, lato, d, giro, stemma, stato?.attivo])

  // le miniature delle fantasie: si rifanno solo se cambiano colori o colletto, poche per volta per non bloccare la pagina
  const chiaveMini = [d.c1, d.c2, d.c3, d.colletto, giro].join()
  useEffect(() => {
    if (!stato?.attivo || scheda !== 'fantasia') return
    let vivo = true, k = 0
    const passo = () => {
      if (!vivo) return
      const fine = Math.min(fantasie.length, k + 6)
      for (; k < fine; k++) { const tela = miniature.current.get(fantasie[k].id); if (tela) disegna({ ...d, fantasia: fantasie[k].id }, tela, null, false) }
      if (k < fantasie.length) window.setTimeout(passo, 16)
    }
    const attesa = window.setTimeout(passo, 120)
    return () => { vivo = false; window.clearTimeout(attesa) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chiaveMini, scheda, stato?.attivo])

  const cambia = useCallback(<K extends keyof Divisa>(campo: K, valore: Divisa[K]) => {
    setAvviso(null)
    setDivise((prima) => {
      // lo sponsor e' uno per squadra: cambia su tutte e tre le divise
      if (campo === 'principale' || campo === 'tecnico') return { casa: { ...prima.casa, [campo]: valore }, trasferta: { ...prima.trasferta, [campo]: valore }, portiere: { ...prima.portiere, [campo]: valore } }
      return { ...prima, [lato]: { ...prima[lato], [campo]: valore } }
    })
  }, [lato])

  // cosa impedisce di salvare, nello stesso ordine dei controlli del server
  const blocco = useMemo(() => {
    const chiuse = LATI.filter(([l]) => !mie.fantasie.has(divise[l].fantasia)).map(([, n]) => n.toLowerCase())
    if (chiuse.length) return `Non puoi salvare: la fantasia di ${chiuse.join(' e ')} non è ancora tua.`
    if (!mie.principali.has(d.principale) || !mie.tecnici.has(d.tecnico)) return 'Non puoi salvare: lo sponsor scelto non è ancora tuo.'
    if (!lontani(divise.casa.c1, divise.trasferta.c1)) return 'Casa e trasferta sono troppo simili: cambia il colore principale di una delle due.'
    if (!lontani(divise.portiere.c1, divise.casa.c1) || !lontani(divise.portiere.c1, divise.trasferta.c1)) return 'Il portiere deve distinguersi dai compagni: cambia il suo colore principale.'
    return null
  }, [divise, d, mie])
  const uguali = JSON.stringify(divise) === salvate

  async function salva() {
    if (occupato || blocco) return
    setOccupato(true); setAvviso(null)
    const { data, error } = await supabase.rpc('divise_salva', { p_league_id: league.id, p_divise: divise })
    setOccupato(false)
    if (error) { setAvviso(error.message); return }
    const salvata = (data as { divise: Divise }).divise
    setDivise(salvata); setSalvate(JSON.stringify(salvata))
  }

  const fantasiaOra = fantasie.find((f) => f.id === d.fantasia)
  const corpo = () => {
    if (errore) return <section className="season-state"><h2>Le divise non rispondono</h2><p>{errore}</p></section>
    if (!stato || dati.loading) return <section className="season-state is-caricamento"><LoadingLogo compatto /><h2>Apro lo spogliatoio…</h2></section>
    if (!stato.attivo) return <section className="season-state"><h2>Le divise non sono ancora aperte in questa lega</h2></section>
    const sponsorTasto = (n: string, mio: boolean, rar: string, campo: 'principale' | 'tecnico') =>
      <button key={n} type="button" className={`div-spo ${mio ? '' : 'is-chiuso'}`} aria-pressed={d[campo] === n} aria-label={nomi[n] ?? n} onClick={() => cambia(campo, n)}>
        <img src={figuraLogo(n)} alt="" /><small>{nomi[n] ?? n}</small>{!mio && <Lucchetto colore={rarita[rar][1]} />}
      </button>
    return <>
      <div className="div-lati" role="group" aria-label="Quale divisa">
        {LATI.map(([l, nome]) => <button key={l} type="button" aria-pressed={lato === l} onClick={() => setLato(l)}>
          <canvas width={104} height={104} ref={(el) => { mini.current[l] = el }} />{nome}
        </button>)}
      </div>
      <div className="div-palco">
        <canvas ref={grande} width={720} height={720} role="img" aria-label={`Anteprima della divisa: ${lato}`} />
        {fantasiaOra && !mie.fantasie.has(fantasiaOra.id) && <p className="div-nota"><i style={{ background: rarita[fantasiaOra.r][1] }} />«{fantasiaOra.nome}» è una fantasia {rarita[fantasiaOra.r][0]}: si trova nei PallOni.</p>}
      </div>
      <div className="loot-schede div-schede" role="tablist" aria-label="Cosa modificare">
        {SCHEDE.map(([k, nome]) => <button key={k} type="button" role="tab" aria-selected={scheda === k} onClick={() => setScheda(k)}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONE_SCHEDE[k]}</svg>
          <span>{nome}</span>
        </button>)}
      </div>

      {scheda === 'fantasia' && <div className="div-fantasie">{fantasie.filter((f) => mie.fantasie.has(f.id) || d.fantasia === f.id).map((f) => {
        const mia = mie.fantasie.has(f.id)
        return <button key={f.id} type="button" className={mia ? '' : 'is-chiusa'} aria-pressed={d.fantasia === f.id} onClick={() => cambia('fantasia', f.id)}>
          <canvas width={180} height={180} ref={(el) => { if (el) miniature.current.set(f.id, el); else miniature.current.delete(f.id) }} />
          {!mia && <Lucchetto colore={rarita[f.r][1]} />}
          <b>{f.nome}</b><small style={{ color: rarita[f.r][1] }}>{rarita[f.r][0]}</small>
        </button>
      })}</div>}

      {scheda === 'colori' && <div className="div-sezione">{COLORI.map(([campo, titolo]) => <div key={campo}>
        <h2>{titolo}</h2>
        <div className="div-colori">
          {(TAVOLOZZA as string[]).map((c) => <button key={c} type="button" style={{ background: c }} aria-label={`Colore ${c}`} aria-pressed={d[campo] === c} onClick={() => cambia(campo, c)} />)}
          <label aria-label="Colore libero" className={(TAVOLOZZA as string[]).includes(d[campo]) ? '' : 'is-scelto'}><input type="color" value={d[campo]} onChange={(e) => cambia(campo, e.target.value)} /></label>
        </div>
      </div>)}</div>}

      {scheda === 'colletto' && <div className="div-scelte">{([[1, 'Girocollo'], [2, 'Polo'], [3, 'Scollo a V']] as Array<[number, string]>).map(([v, n]) =>
        <button key={v} type="button" aria-pressed={d.colletto === v} onClick={() => cambia('colletto', v)}>{n}</button>)}</div>}

      {scheda === 'sponsor' && <div className="div-sezione">
        <div className="div-paga">
          <div><b>{nomi[d.principale] ?? d.principale} · sponsor principale</b>Paga <em>{paga[d.principale]?.paga}</em>.{paga[d.principale]?.u && <><br />PallOne Ultimate: <em>{paga[d.principale].u}</em>.<br />PallOne Special: <em>{paga[d.principale].s}</em>.</>}</div>
          <div><b>{nomi[d.tecnico] ?? d.tecnico} · sponsor tecnico</b>Paga <em>{paga[d.tecnico]?.paga}</em>.</div>
        </div>
        <p className="loot-nota">Lo sponsor è uno per squadra: vale sulle tre divise.</p>
        <h2>Sponsor tecnico, sul petto</h2>
        {(TECNICI_RAR as Array<[string, string[]]>).map(([rar, tutti]) => [rar, tutti.filter((n) => mie.tecnici.has(n) || d.tecnico === n)] as [string, string[]]).filter(([, lista]) => lista.length > 0).map(([rar, lista]) => <div key={rar}><h3 style={{ color: rarita[rar][1] }}>{rarita[rar][0]} · {lista.length}</h3>
          <div className="div-sponsor">{lista.map((n) => sponsorTasto(n, mie.tecnici.has(n), rar, 'tecnico'))}</div></div>)}
        <h2>Sponsor principale, al centro</h2>
        {(SPONSOR_RAR as Array<[string, string[]]>).map(([rar, tutti]) => [rar, tutti.filter((n) => mie.principali.has(n) || d.principale === n)] as [string, string[]]).filter(([, lista]) => lista.length > 0).map(([rar, lista]) => <div key={rar}><h3 style={{ color: rarita[rar][1] }}>{rarita[rar][0]} · {lista.length}</h3>
          <div className="div-sponsor">{lista.map((n) => sponsorTasto(n, mie.principali.has(n), rar, 'principale'))}</div></div>)}
      </div>}

      {scheda === 'stemma' && <div className="div-scelte">{([['sinistra', 'A sinistra'], ['destra', 'A destra']] as Array<['sinistra' | 'destra', string]>).map(([v, n]) =>
        <button key={v} type="button" aria-pressed={d.stemma === v} onClick={() => cambia('stemma', v)}>{n}</button>)}</div>}

      <div className="div-salva">
        <p className={avviso || blocco ? 'is-male' : uguali ? 'is-bene' : ''} role="status">{avviso ?? blocco ?? (uguali ? 'Divise salvate.' : 'Le modifiche non sono salvate.')}</p>
        <button type="button" onClick={() => void salva()} disabled={occupato || !!blocco || uguali}>Salva le divise</button>
      </div>
    </>
  }

  return <main className="app-shell season-shell bet-shell">
    <GameNav league={league} active="divise" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>Divise</span></header>
    <div className="season-page season-page--narrow bet-page loot-pagina div-pagina">
      <section className="bet-hero"><div className="bet-hero__testo">
        <p className="bet-kicker">{league.nome}</p>
        <h1>Le tue <b>divise</b></h1>
        <p className="bet-sottotitolo">Casa, trasferta e portiere. Fantasie e sponsor nuovi si trovano nei PallOni.</p>
      </div></section>
      {corpo()}
    </div>
  </main>
}
