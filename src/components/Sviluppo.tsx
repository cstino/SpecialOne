import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { LoadingLogo } from './LoadingLogo'
import { media } from '../lib/media'
import { GalleriaStadio } from './LootOne'

// Sviluppatore (19/11, richiesta del committente): per chi aiuta nello sviluppo (public.sviluppatori). Tutte le arene
// e tutte le frasi dell'allenatore, ognuna con il suo voto da 1 a 10 e la rarita' suggerita. Ogni tocco si salva
// subito (sviluppo_vota); i voti degli altri sviluppatori si vedono nella scheda aperta. Nel gioco non cambia niente.
type Rarita = 'base' | 'comune' | 'rara' | 'ultimate' | 'special'
type Oggetto = { id: string; nome: string; rarita: Rarita; dati?: Record<string, unknown>; verso?: string; barra?: number }
type Voto = { chi: string; mio: boolean; oggetto: string; voto: number | null; rarita: Rarita | null }
type Elenco = { stadi: Oggetto[]; frasi: Oggetto[]; voti: Voto[] }
type Scheda = 'stadi' | 'frasi'

const NOME: Record<Rarita, string> = { base: 'Base', comune: 'Comune', rara: 'Rara', ultimate: 'Ultimate', special: 'Special' }
const COLORE: Record<Rarita, string> = { base: '#8f86a8', comune: '#d9dbe3', rara: '#58b6ff', ultimate: '#d07bff', special: '#ffcf5a' }
const VERSO: Record<string, string> = { avversario: 'All’avversario', arbitro: 'All’arbitro', giocatori: 'Ai tuoi giocatori', tutti: 'A tutti' }
const RARITA_STADIO: Rarita[] = ['comune', 'rara', 'ultimate', 'special']
const RARITA_FRASE: Rarita[] = ['base', 'comune', 'rara', 'ultimate', 'special']

export function PaginaSviluppo({ membership, onNavigate }: { membership: Membership; onNavigate: (view: GameView) => void }) {
  const league = membership.league as League
  const [elenco, setElenco] = useState<Elenco | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [scheda, setScheda] = useState<Scheda>('stadi')
  const [soloDaVotare, setSoloDaVotare] = useState(false)
  const [aperto, setAperto] = useState<string | null>(null)
  const [avviso, setAvviso] = useState<string | null>(null)

  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('sviluppo_elenco')
    if (error) { setErrore(error.message); return }
    setErrore(null); setElenco(data as Elenco)
  }, [])
  useEffect(() => { void carica() }, [carica])

  const miei = useMemo(() => new Map((elenco?.voti ?? []).filter((v) => v.mio).map((v) => [v.oggetto, v])), [elenco])
  const altri = useMemo(() => {
    const m = new Map<string, Voto[]>()
    for (const v of elenco?.voti ?? []) if (!v.mio) m.set(v.oggetto, [...(m.get(v.oggetto) ?? []), v])
    return m
  }, [elenco])

  // il voto si vede subito; se il server lo rifiuta si torna a com'era
  async function vota(id: string, voto: number | null, rarita: Rarita | null) {
    if (!elenco) return
    const prima = elenco
    const resto = elenco.voti.filter((v) => !(v.mio && v.oggetto === id))
    setElenco({ ...elenco, voti: voto == null && rarita == null ? resto : [...resto, { chi: '', mio: true, oggetto: id, voto, rarita }] })
    setAvviso(null)
    const { error } = await supabase.rpc('sviluppo_vota', { p_oggetto_id: id, p_voto: voto, p_rarita: rarita })
    if (error) { setElenco(prima); setAvviso(error.message) }
  }

  const corpo = () => {
    if (errore) return <section className="season-state"><h2>La pagina non si apre</h2><p>{errore}</p></section>
    if (!elenco) return <section className="season-state is-caricamento"><LoadingLogo compatto /><h2>Carico arene e frasi…</h2></section>
    const lista = scheda === 'stadi' ? elenco.stadi : elenco.frasi
    const votati = lista.filter((o) => miei.get(o.id)?.voto != null).length
    const mostrati = soloDaVotare ? lista.filter((o) => miei.get(o.id)?.voto == null) : lista
    const o = aperto ? [...elenco.stadi, ...elenco.frasi].find((x) => x.id === aperto) ?? null : null
    const etichetta = (x: Oggetto) => { const m = miei.get(x.id); return m?.voto != null || m?.rarita ? `Il tuo: ${m.voto ?? '–'}${m.rarita ? ` · ${NOME[m.rarita]}` : ''}` : 'Da votare' }

    return <>
      <div className="loot-schede div-schede pre-schede svi-schede" role="tablist" aria-label="Cosa votare">
        {([['stadi', 'Arene', elenco.stadi.length], ['frasi', 'Frasi', elenco.frasi.length]] as Array<[Scheda, string, number]>).map(([k, nome, n]) =>
          <button key={k} type="button" role="tab" aria-selected={scheda === k} onClick={() => { setScheda(k); setAvviso(null) }}><span>{nome} · {n}</span></button>)}
      </div>
      {avviso && <p className="loot-avviso" role="alert">{avviso}</p>}
      <div className="svi-barra">
        <p><b>{votati} su {lista.length}</b> votat{scheda === 'stadi' ? 'e' : 'e'}</p>
        <button type="button" aria-pressed={soloDaVotare} onClick={() => setSoloDaVotare((x) => !x)}>Solo da votare</button>
      </div>
      {mostrati.length === 0 && <p className="loot-nota">Hai votato tutto. Grazie!</p>}
      {scheda === 'stadi'
        ? <div className="pre-stadi">{mostrati.map((s) => {
            const img = typeof s.dati?.img === 'string' ? media(s.dati.img) : null, m = miei.get(s.id)
            return <button key={s.id} type="button" className={`pre-scelta ${m?.voto != null ? 'svi-fatto' : ''}`} style={{ '--col': COLORE[s.rarita] } as React.CSSProperties} onClick={() => setAperto(s.id)}>
              {img && <img src={img} alt="" loading="lazy" />}
              {m?.voto != null && <i className="svi-voto" aria-hidden="true">{m.voto}</i>}
              <b>{s.nome}</b><small>{NOME[s.rarita]} · {etichetta(s)}</small>
            </button>
          })}</div>
        : <ul className="pre-frasi">{mostrati.map((f) => {
            const m = miei.get(f.id)
            return <li key={f.id} style={{ '--col': COLORE[f.rarita] } as React.CSSProperties}>
              <button type="button" className="pre-frase" onClick={() => setAperto(f.id)}>
                <span><b>{f.nome}</b><small>{VERSO[f.verso ?? ''] ?? ''} · {NOME[f.rarita]} · {etichetta(f)}</small></span>
                <i className="pre-spunta svi-spunta" aria-hidden="true">{m?.voto ?? '–'}</i>
              </button>
            </li>
          })}</ul>}

      {o && (() => {
        const m = miei.get(o.id), eStadio = o.id.startsWith('stadio-'), voto = m?.voto ?? null, rarita = m?.rarita ?? null
        const loro = altri.get(o.id) ?? []
        return <div className="col-velo" role="dialog" aria-modal="true" aria-label={o.nome} onClick={() => setAperto(null)}>
          <div className={`col-vetro ${eStadio ? 'is-stadio' : ''}`} style={{ '--col': COLORE[o.rarita] } as React.CSSProperties} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="col-chiudi" aria-label="Chiudi" onClick={() => setAperto(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
            {eStadio && <GalleriaStadio dati={o.dati ?? {}} />}
            <p className="col-vetro__tipo"><i aria-hidden="true" />{eStadio ? 'Arena' : 'Frase'} · oggi {NOME[o.rarita]}</p>
            <h3>{eStadio ? o.nome : `«${o.nome}»`}</h3>
            {!eStadio && <dl>
              <div><dt>A chi è rivolta</dt><dd>{VERSO[o.verso ?? ''] ?? '–'}</dd></div>
              <div><dt>Pazienza dell’arbitro</dt><dd>{(o.barra ?? 0) > 0 ? `−${o.barra} (lo innervosisce)` : (o.barra ?? 0) < 0 ? `+${-(o.barra ?? 0)} (lo calma)` : 'Nessun effetto'}</dd></div>
            </dl>}
            <div className="svi-campo">
              <h4>Il tuo voto</h4>
              <div className="svi-voti">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) =>
                <button key={n} type="button" aria-pressed={voto === n} onClick={() => void vota(o.id, voto === n ? null : n, rarita)}>{n}</button>)}</div>
            </div>
            <div className="svi-campo">
              <h4>Che rarità gli daresti</h4>
              <div className="svi-rarita">{(eStadio ? RARITA_STADIO : RARITA_FRASE).map((r) =>
                <button key={r} type="button" aria-pressed={rarita === r} style={{ '--col': COLORE[r] } as React.CSSProperties} onClick={() => void vota(o.id, voto, rarita === r ? null : r)}>{NOME[r]}</button>)}</div>
            </div>
            {loro.length > 0 && <dl className="svi-altri">{loro.map((v) =>
              <div key={v.chi}><dt>{v.chi}</dt><dd>{v.voto ?? '–'}{v.rarita ? ` · ${NOME[v.rarita]}` : ''}</dd></div>)}</dl>}
            {(() => {
              // dopo il voto si passa al prossimo senza chiudere: si vota tutto di fila
              const i = mostrati.findIndex((x) => x.id === o.id), dopo = mostrati[i + 1] ?? null
              return <div className="col-azioni">{dopo && <button type="button" onClick={() => setAperto(dopo.id)}>Prossim{eStadio ? 'a arena' : 'a frase'}</button>}</div>
            })()}
          </div>
        </div>
      })()}
    </>
  }

  return <main className="app-shell season-shell bet-shell">
    <GameNav league={league} active="sviluppo" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>Sviluppatore</span></header>
    <div className="season-page season-page--narrow bet-page loot-pagina pre-pagina">
      <section className="bet-hero"><div className="bet-hero__testo">
        <p className="bet-kicker">Menu sviluppatore</p>
        <h1>Vota <b>arene</b> e <b>frasi</b></h1>
        <p className="bet-sottotitolo">Dai a ognuna un voto da 1 a 10 e suggerisci la rarità che meriterebbe. Ogni scelta si salva subito; nel gioco non cambia niente finché non decidiamo.</p>
      </div></section>
      <section className="pre-sezione">{corpo()}</section>
    </div>
  </main>
}
