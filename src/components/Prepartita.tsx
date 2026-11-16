import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { supabase } from '../lib/supabase'
import { immagineStadio } from '../lib/stadio'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { LoadingLogo } from './LoadingLogo'
import { media } from '../lib/media'
import { GalleriaStadio } from './LootOne'

// Stadio (in Gestione; Season 4, docs/decisioni-lootone.md §14 e richiesta del committente del 15/11): quello che si
// porta nella partita live. L'ARENA in cui si gioca in casa, l'INNO che suona ai propri gol in casa, e le frasi veloci
// (al massimo otto). Ogni scelta si salva subito. Un'arena piu' rara chiede un livello piu' alto della voce Stadio
// nelle Risorse: se non basta ha il lucchetto, e toccandola si spiega dove alzarlo.

type Rarita = 'comune' | 'rara' | 'ultimate' | 'special'
type Stadio = { id: string; nome: string; rarita: Rarita; img: string | null; serve: number; dati?: Record<string, unknown> }
type Canzone = { id: string; nome: string; rarita: Rarita; file: string | null }
type Verso = 'avversario' | 'arbitro' | 'giocatori' | 'tutti'
type Frase = { id: string; nome: string; rarita: Rarita | null; base: boolean; verso: Verso; barra: number }
type Stato = {
  attivo: boolean; livello_stadio: number; max_frasi: number
  stadi: Stadio[]; canzoni: Canzone[]; frasi: Frase[]; totali: Record<'stadio' | 'canzone' | 'frase', number>
  equip: { stadio: string | null; canzone: string | null; frasi: string[] }
}
type Scheda = 'stadio' | 'canzone' | 'frasi'

const NOME_F: Record<Rarita, string> = { comune: 'Comune', rara: 'Rara', ultimate: 'Ultimate', special: 'Special' }
const NOME_M: Record<Rarita, string> = { comune: 'Comune', rara: 'Raro', ultimate: 'Ultimate', special: 'Special' }
const COLORE: Record<Rarita, string> = { comune: '#d9dbe3', rara: '#58b6ff', ultimate: '#d07bff', special: '#ffcf5a' }
const GRIGIO = '#8f86a8'
const VERSO: Record<Verso, string> = { avversario: 'All’avversario', arbitro: 'All’arbitro', giocatori: 'Ai tuoi giocatori', tutti: 'A tutti' }
// quanto la frase muove la pazienza dell'arbitro, in parole
const umore = (b: number): [string, number] => (b < 0 ? ['Calma l’arbitro', 0] : b <= 3 ? ['Non dà fastidio', 0] : b <= 9 ? ['Irrita l’arbitro', 1] : b <= 17 ? ['Lo fa arrabbiare', 2] : ['Rischi il cartellino', 3])
const SCHEDE: Array<[Scheda, string]> = [['stadio', 'Arena'], ['canzone', 'Inno'], ['frasi', 'Frasi']]
const ICONE: Record<Scheda, ReactElement> = {
  stadio: <><ellipse cx="12" cy="12" rx="9" ry="6" /><ellipse cx="12" cy="12" rx="4.5" ry="2.5" /><path d="M3 12v3c0 3.300 4 6 9 6s9-2.700 9-6v-3" /></>,
  canzone: <><path d="M9 18V6l10-2v12" /><circle cx="6.500" cy="18" r="2.500" /><circle cx="16.500" cy="16" r="2.500" /></>,
  frasi: <><path d="M4 5h16v11H10l-5 4v-4H4Z" /><path d="M8 9h8M8 12h5" /></>,
}
// il titolo e l'artista stanno nel nome, separati da un punto alto
const titolo = (c: Canzone) => { const [t, ...a] = c.nome.split(' · '); return [t, a.join(' · ')] }

export function PaginaPrepartita({ membership, onNavigate }: { membership: Membership; onNavigate: (view: GameView) => void }) {
  const league = membership.league as League
  const [stato, setStato] = useState<Stato | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [scheda, setScheda] = useState<Scheda>('stadio')
  const [occupato, setOccupato] = useState(false)
  const [avviso, setAvviso] = useState<string | null>(null)
  // l'avviso del lucchetto porta con se' il tasto per andare alle Risorse
  const [versoRisorse, setVersoRisorse] = useState(false)
  // l'arena aperta in grande, con la galleria delle riprese: da li' si sceglie
  const [aperta, setAperta] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const [inAscolto, setInAscolto] = useState<string | null>(null)

  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('prepartita_stato', { p_league_id: league.id })
    if (error) { setErrore(error.message); return }
    setErrore(null); setStato(data as Stato)
  }, [league.id])
  useEffect(() => { void carica() }, [carica])
  useEffect(() => () => { audio.current?.pause() }, [])

  const ascolta = (c: Canzone) => {
    audio.current?.pause()
    if (inAscolto === c.id || !c.file) { setInAscolto(null); return }
    const a = new Audio(media(`/lootone/esultanze/${c.file}.m4a`))
    a.onended = () => setInAscolto((x) => (x === c.id ? null : x))
    audio.current = a; setInAscolto(c.id); void a.play().catch(() => setInAscolto(null))
  }

  // stadio e canzone: la scelta si vede subito, e se il server la rifiuta si torna a quella di prima
  async function usa(tipo: 'stadio' | 'canzone', id: string | null) {
    if (!stato || occupato || stato.equip[tipo] === id) return
    const prima = stato
    setOccupato(true); setAvviso(null); setStato({ ...stato, equip: { ...stato.equip, [tipo]: id } })
    const { error } = await supabase.rpc('loot_equipaggia', { p_league_id: league.id, p_tipo: tipo, p_oggetto_id: id })
    setOccupato(false)
    if (error) { setStato(prima); setAvviso(error.message) }
  }
  async function salvaFrasi(frasi: string[]) {
    if (!stato || occupato) return
    const prima = stato
    setOccupato(true); setAvviso(null); setStato({ ...stato, equip: { ...stato.equip, frasi } })
    const { error } = await supabase.rpc('prepartita_frasi', { p_league_id: league.id, p_frasi: frasi })
    setOccupato(false)
    if (error) { setStato(prima); setAvviso(error.message) }
  }

  const corpo = () => {
    if (errore) return <section className="season-state"><h2>Lo stadio non risponde</h2><p>{errore}</p></section>
    if (!stato) return <section className="season-state is-caricamento"><LoadingLogo compatto /><h2>Apro lo stadio…</h2></section>
    if (!stato.attivo) return <section className="season-state"><h2>Lo stadio non è ancora aperto in questa lega</h2></section>
    const stadio = stato.stadi.find((s) => s.id === stato.equip.stadio) ?? null
    const perId = new Map(stato.frasi.map((f) => [f.id, f]))
    const portate = stato.equip.frasi.map((id) => perId.get(id)).filter((f): f is Frase => !!f)
    const piene = portate.length >= stato.max_frasi
    const cambiaFrase = (f: Frase) => {
      const ids = portate.map((x) => x.id)
      if (ids.includes(f.id)) { if (ids.length === 1) { setAvviso('Porta almeno una frase.'); return } void salvaFrasi(ids.filter((x) => x !== f.id)) }
      else if (piene) setAvviso(`Ne puoi portare ${stato.max_frasi}: togline una per fare posto.`)
      else void salvaFrasi([...ids, f.id])
    }
    const trovate = (t: 'stadio' | 'canzone' | 'frase', n: number) => `${n} su ${stato.totali?.[t] ?? n} trovat${t === 'stadio' ? 'i' : 'e'} nei PallOni`

    return <>
      <div className="loot-schede div-schede pre-schede" role="tablist" aria-label="Cosa preparare">
        {SCHEDE.map(([k, nome]) => <button key={k} type="button" role="tab" aria-selected={scheda === k} onClick={() => { setScheda(k); setAvviso(null); setVersoRisorse(false) }}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONE[k]}</svg>
          <span>{nome}</span>
        </button>)}
      </div>
      {avviso && <p className="loot-avviso" role="alert">{avviso}{versoRisorse && <button type="button" className="pre-vai" onClick={() => onNavigate('risorse')}>Vai alle Risorse</button>}</p>}

      {scheda === 'stadio' && <section className="pre-sezione">
        <figure className="pre-stadio" style={{ '--col': stadio ? COLORE[stadio.rarita] : GRIGIO } as React.CSSProperties}>
          <img src={stadio?.img ? media(stadio.img) : immagineStadio(stato.livello_stadio)} alt="" />
          <figcaption><small>{stadio ? `Arena ${NOME_F[stadio.rarita]}` : `Arena del club · livello ${stato.livello_stadio}`}</small><b>{stadio ? stadio.nome : 'La tua arena'}</b></figcaption>
        </figure>
        <p className="loot-nota">È l’arena delle tue partite in casa: la vede anche chi viene a giocarci. {trovate('stadio', stato.stadi.length).replace('trovati', 'trovate')}.</p>
        <div className="pre-stadi">
          <button type="button" className="pre-scelta" aria-pressed={!stadio} disabled={occupato} style={{ '--col': GRIGIO } as React.CSSProperties} onClick={() => void usa('stadio', null)}>
            <img src={immagineStadio(stato.livello_stadio)} alt="" /><b>La tua arena</b><small>Cresce col livello</small>
          </button>
          {stato.stadi.map((s) => {
            const chiuso = stato.livello_stadio < s.serve
            // chiusa dal lucchetto: resta toccabile, e toccandola dice cosa manca e dove si alza
            return <button key={s.id} type="button" className={`pre-scelta ${chiuso ? 'is-chiuso' : ''}`} aria-pressed={stadio?.id === s.id} aria-disabled={chiuso} 
              style={{ '--col': COLORE[s.rarita] } as React.CSSProperties}
              onClick={() => { setAvviso(null); setVersoRisorse(false); setAperta(s.id) }}>
              {s.img && <img src={media(s.img)} alt="" loading="lazy" />}
              {chiuso && <i className="pre-lucchetto" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9.500" rx="2.200" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /><circle cx="12" cy="15.500" r="1.200" fill="currentColor" stroke="none" /></svg></i>}
              <b>{s.nome}</b>
              <small>{chiuso ? `Livello Stadio ${s.serve}` : NOME_F[s.rarita]}</small>
            </button>
          })}
        </div>
        {stato.stadi.some((s) => stato.livello_stadio < s.serve) && <p className="loot-nota">Le arene più rare chiedono un livello più alto della voce Stadio, in Risorse.</p>}
        {(() => {
          const a = aperta ? stato.stadi.find((s) => s.id === aperta) : null
          if (!a) return null
          const inUso = stadio?.id === a.id, chiuso = stato.livello_stadio < a.serve
          return <div className="col-velo" role="dialog" aria-modal="true" aria-label={a.nome} onClick={() => setAperta(null)}>
            <div className="col-vetro is-stadio" style={{ '--col': COLORE[a.rarita] } as React.CSSProperties} onClick={(e) => e.stopPropagation()}>
              <button type="button" className="col-chiudi" aria-label="Chiudi" onClick={() => setAperta(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
              <GalleriaStadio dati={a.dati ?? { img: a.img }} />
              <p className="col-vetro__tipo"><i aria-hidden="true" />Arena · {NOME_F[a.rarita]}</p>
              <h3>{a.nome}</h3>
              <dl><div><dt>Livello dello Stadio richiesto</dt><dd>{a.serve}</dd></div><div><dt>Il tuo livello</dt><dd>{stato.livello_stadio}</dd></div></dl>
              {chiuso && <p>Le risorse per lo stadio non sono sufficienti: alza la voce Stadio nel menu Risorse.</p>}
              <div className="col-azioni">
                {chiuso ? <button type="button" onClick={() => onNavigate('risorse')}>Vai alle Risorse</button>
                  : inUso ? <button type="button" className="is-chiaro" disabled={occupato} onClick={() => { void usa('stadio', null); setAperta(null) }}>In uso · torna alla tua arena</button>
                  : <button type="button" disabled={occupato} onClick={() => { void usa('stadio', a.id); setAperta(null) }}>Gioca in questa arena</button>}
              </div>
            </div>
          </div>
        })()}
      </section>}

      {scheda === 'canzone' && <section className="pre-sezione">
        <p className="loot-nota"><strong>È l’inno della tua squadra:</strong> suona ai tuoi gol quando giochi in casa, mentre compare chi ha segnato. In trasferta, e per gli avversari che segnano da te, si sente solo il pubblico. {trovate('canzone', stato.canzoni.length).replace('trovate', 'trovati')}.</p>
        <ul className="pre-canzoni">
          <li className={stato.equip.canzone == null ? 'is-scelta' : ''} style={{ '--col': GRIGIO } as React.CSSProperties}>
            <button type="button" className="pre-canzone" aria-pressed={stato.equip.canzone == null} disabled={occupato} onClick={() => void usa('canzone', null)}>
              <i className="pre-pallino" aria-hidden="true" /><span><b>Solo il boato</b><small>Nessun inno</small></span>
            </button>
          </li>
          {stato.canzoni.map((c) => {
            const [t, artista] = titolo(c), scelta = stato.equip.canzone === c.id
            return <li key={c.id} className={scelta ? 'is-scelta' : ''} style={{ '--col': COLORE[c.rarita] } as React.CSSProperties}>
              <button type="button" className="pre-canzone" aria-pressed={scelta} disabled={occupato} onClick={() => void usa('canzone', c.id)}>
                <i className="pre-pallino" aria-hidden="true" /><span><b>{t}</b><small>{artista ? `${artista} · ` : ''}{NOME_F[c.rarita]}</small></span>
              </button>
              {c.file && <button type="button" className="pre-ascolta" aria-label={`${inAscolto === c.id ? 'Ferma' : 'Ascolta'} ${t}`} onClick={() => ascolta(c)}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">{inAscolto === c.id ? <path d="M7 6h4v12H7zM13 6h4v12h-4z" /> : <path d="M8 5.500v13l11-6.500z" />}</svg>
              </button>}
            </li>
          })}
        </ul>
        {stato.canzoni.length === 0 && <p className="loot-nota">Non hai ancora inni: escono dai PallOni.</p>}
      </section>}

      {scheda === 'frasi' && <section className="pre-sezione">
        <div className="pre-titolo"><h2>In partita porti</h2><b className={piene ? 'is-piene' : ''}>{portate.length} su {stato.max_frasi}</b></div>
        <ol className="pre-portate">
          {portate.map((f) => <li key={f.id} style={{ '--col': f.rarita ? COLORE[f.rarita] : GRIGIO } as React.CSSProperties}>
            <span>{f.nome}</span>
            <button type="button" aria-label={`Togli «${f.nome}»`} disabled={occupato} onClick={() => cambiaFrase(f)}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </li>)}
          {Array.from({ length: stato.max_frasi - portate.length }, (_, k) => <li key={`v${k}`} className="is-vuota" aria-hidden="true"><span>Posto libero</span></li>)}
        </ol>
        <p className="loot-nota">Durante la live le hai a portata di dito. Quelle contro l’arbitro gli fanno perdere la pazienza: troppa, e ti ammonisce.</p>
        {([['Trovate nei PallOni', stato.frasi.filter((f) => !f.base)], ['Di tutti', stato.frasi.filter((f) => f.base)]] as Array<[string, Frase[]]>).map(([nome, lista]) =>
          <div key={nome} className="pre-gruppo">
            <h2>{nome} <small>{nome === 'Di tutti' ? `${lista.length} frasi` : `${lista.length} su ${stato.totali?.frase ?? lista.length}`}</small></h2>
            {lista.length === 0 ? <p className="loot-nota">Ancora nessuna: escono dai PallOni.</p> : <ul className="pre-frasi">{lista.map((f) => {
              const dentro = stato.equip.frasi.includes(f.id), [testo, grado] = umore(f.barra)
              return <li key={f.id} style={{ '--col': f.rarita ? COLORE[f.rarita] : GRIGIO } as React.CSSProperties}>
                <button type="button" className="pre-frase" aria-pressed={dentro} disabled={occupato} onClick={() => cambiaFrase(f)}>
                  <span><b>{f.nome}</b><small>{VERSO[f.verso]}{f.rarita ? ` · ${NOME_F[f.rarita]}` : ''} · <em className={`g${grado}`}>{testo}</em></small></span>
                  <i className="pre-spunta" aria-hidden="true">{dentro
                    ? <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
                    : <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>}</i>
                </button>
              </li>
            })}</ul>}
          </div>)}
      </section>}
    </>
  }

  return <main className="app-shell season-shell bet-shell">
    <GameNav league={league} active="prepartita" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>Stadio</span></header>
    <div className="season-page season-page--narrow bet-page loot-pagina pre-pagina">
      <section className="bet-hero"><div className="bet-hero__testo">
        <p className="bet-kicker">{league.nome}</p>
        <h1>Il tuo <b>stadio</b></h1>
        <p className="bet-sottotitolo">Quello che porti nella partita live: l’arena dove giochi in casa, l’inno dei tuoi gol e le frasi.</p>
      </div></section>
      {corpo()}
    </div>
  </main>
}
