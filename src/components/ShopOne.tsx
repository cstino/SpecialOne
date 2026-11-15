import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { LoadingLogo } from './LoadingLogo'
import { media } from '../lib/media'

// ShopOne (Season 4, docs/decisioni-lootone.md): il negozio col carrello. Si comprano i PallOni (ogni rarita' ha il suo
// limite al giorno) e le bustine di figurine; il conto lo fa il database (shop_compra), tutto insieme o niente.

type Rarita = 'comune' | 'rara' | 'ultimate' | 'special'
type Voce = Rarita | 'bustine'
type Stato = {
  attivo: boolean; dollarone: number; album?: boolean; bustine?: number
  regole: { prezzi: Record<Rarita, number>; limiti: Record<Rarita, number>; bustina: { prezzo: number; massimo: number } }
  comprati: Record<Rarita, number>
}
type Fatto = { speso: number; palloni: number; bustine: number }

const ORDINE: Rarita[] = ['comune', 'rara', 'ultimate', 'special']
const NUMERO: Record<Rarita, number> = { comune: 1, rara: 2, ultimate: 3, special: 4 }
const NOME: Record<Rarita, string> = { comune: 'Comune', rara: 'Raro', ultimate: 'Ultimate', special: 'Special' }
const COLORE: Record<Voce, string> = { comune: '#d9dbe3', rara: '#58b6ff', ultimate: '#d07bff', special: '#ffcf5a', bustine: '#ffcf5a' }
const DENTRO: Record<Rarita, string> = {
  comune: '$One, una bustina o un oggetto', rara: '$One, tre bustine o un oggetto', ultimate: 'Sempre un oggetto Ultimate o meglio', special: 'Sempre un oggetto Special',
}
const VUOTO: Record<Voce, number> = { comune: 0, rara: 0, ultimate: 0, special: 0, bustine: 0 }
// il punto delle migliaia sempre, anche a quattro cifre: 4.750 accanto a 24.276
const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

function Quantita({ n, max, nome, onCambia }: { n: number; max: number; nome: string; onCambia: (n: number) => void }) {
  if (n === 0) return <button type="button" className="shop-aggiungi" disabled={max <= 0} onClick={() => onCambia(1)}>{max <= 0 ? 'Finiti per oggi' : 'Aggiungi'}</button>
  return <div className="shop-quanti" role="group" aria-label={`Quantità: ${nome}`}>
    <button type="button" aria-label="Uno in meno" onClick={() => onCambia(n - 1)}>−</button>
    <b aria-live="polite">{n}</b>
    <button type="button" aria-label="Uno in più" disabled={n >= max} onClick={() => onCambia(n + 1)}>+</button>
  </div>
}

export function PaginaShopOne({ membership, onNavigate }: { membership: Membership; onNavigate: (view: GameView) => void }) {
  const league = membership.league as League
  const [stato, setStato] = useState<Stato | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [carrello, setCarrello] = useState<Record<Voce, number>>(VUOTO)
  const [aperto, setAperto] = useState(false)
  const [occupato, setOccupato] = useState(false)
  const [avviso, setAvviso] = useState<string | null>(null)
  const [fatto, setFatto] = useState<Fatto | null>(null)

  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('loot_stato', { p_league_id: league.id })
    if (error) { setErrore(error.message); return }
    setErrore(null); setStato(data as Stato)
  }, [league.id])
  useEffect(() => { void carica() }, [carica])
  // col carrello aperto la pagina sotto non scorre; Esc lo chiude
  useEffect(() => {
    if (!aperto) return
    const prima = document.body.style.overflow; document.body.style.overflow = 'hidden'
    const tasto = (e: KeyboardEvent) => { if (e.key === 'Escape') setAperto(false) }
    window.addEventListener('keydown', tasto)
    return () => { document.body.style.overflow = prima; window.removeEventListener('keydown', tasto) }
  }, [aperto])

  const corpo = () => {
    if (errore) return <section className="season-state"><h2>Lo ShopOne non risponde</h2><p>{errore}</p></section>
    if (!stato) return <section className="season-state is-caricamento"><LoadingLogo compatto /><h2>Apro lo ShopOne…</h2></section>
    if (!stato.attivo) return <section className="season-state"><h2>Lo ShopOne non è ancora aperto in questa lega</h2></section>
    const prezzo = (v: Voce) => (v === 'bustine' ? stato.regole.bustina.prezzo : stato.regole.prezzi[v])
    const massimo = (v: Voce) => (v === 'bustine' ? stato.regole.bustina.massimo : Math.max(0, stato.regole.limiti[v] - (stato.comprati?.[v] ?? 0)))
    const voci: Voce[] = stato.album ? [...ORDINE, 'bustine'] : ORDINE
    const nome = (v: Voce) => (v === 'bustine' ? 'Bustina di figurine' : `PallOne ${NOME[v]}`)
    const figura = (v: Voce) => media(v === 'bustine' ? '/lootone/premio-b1.jpg' : `/lootone/fermo-${NUMERO[v]}.jpg`)
    const pezzi = voci.reduce((s, v) => s + carrello[v], 0)
    const totale = voci.reduce((s, v) => s + carrello[v] * prezzo(v), 0)
    const cambia = (v: Voce, n: number) => { setAvviso(null); setFatto(null); setCarrello((c) => ({ ...c, [v]: Math.max(0, Math.min(n, massimo(v))) })) }
    const mancano = totale - stato.dollarone

    async function compra() {
      if (occupato || pezzi === 0) return
      setOccupato(true); setAvviso(null)
      const { data, error } = await supabase.rpc('shop_compra', { p_league_id: league.id, p_carrello: carrello })
      setOccupato(false)
      if (error) { setAvviso(error.message); void carica(); return }
      setFatto(data as Fatto); setCarrello(VUOTO); await carica()
    }

    return <>
      <div className="shop-saldo" aria-label={`Hai ${fmt(stato.dollarone)} $One`}><span>Il tuo saldo</span><b>{fmt(stato.dollarone)} <i>$One</i></b></div>

      <section className="shop-reparto">
        <h2>PallOni <small>la scorta si rinnova a mezzanotte</small></h2>
        <div className="shop-griglia">{ORDINE.map((r) => {
          const resta = massimo(r), limite = stato.regole.limiti[r]
          return <article key={r} className={`shop-prodotto ${resta <= 0 ? 'is-finito' : ''}`} style={{ '--col': COLORE[r] } as React.CSSProperties}>
            <div className="shop-prodotto__figura"><img src={figura(r)} alt="" loading="lazy" /></div>
            <h3>{nome(r)}</h3>
            <p className="shop-prodotto__dentro">{DENTRO[r]}</p>
            <p className="shop-prezzo">{fmt(prezzo(r))} <i>$One</i></p>
            <p className="shop-scorta"><span style={{ '--pieno': `${(resta / limite) * 100}%` } as React.CSSProperties} />{resta > 0 ? `Oggi ne restano ${resta} su ${limite}` : 'Tornano domani'}</p>
            <Quantita n={carrello[r]} max={resta} nome={nome(r)} onCambia={(n) => cambia(r, n)} />
          </article>
        })}</div>
      </section>

      {stato.album && <section className="shop-reparto">
        <h2>Figurine <small>si aprono nell'album</small></h2>
        <article className="shop-prodotto shop-prodotto--largo" style={{ '--col': COLORE.bustine } as React.CSSProperties}>
          <div className="shop-prodotto__figura is-bustina"><img src={figura('bustine')} alt="" loading="lazy" /></div>
          <div className="shop-prodotto__testo">
            <h3>Bustina di figurine</h3>
            <p className="shop-prodotto__dentro">Tre figurine dell'album della stagione{(stato.bustine ?? 0) > 0 ? `. Ne hai ${stato.bustine} ancora da aprire.` : '.'}</p>
            <p className="shop-prezzo">{fmt(prezzo('bustine'))} <i>$One</i></p>
            <Quantita n={carrello.bustine} max={massimo('bustine')} nome="Bustina di figurine" onCambia={(n) => cambia('bustine', n)} />
          </div>
        </article>
      </section>}

      {fatto && !aperto && <p className="shop-fatto" role="status">Acquisto fatto: hai speso {fmt(fatto.speso)} $One.</p>}

      {pezzi > 0 && <div className="shop-barra">
        <div><b>{pezzi} {pezzi === 1 ? 'articolo' : 'articoli'}</b><small>{fmt(totale)} $One</small></div>
        <button type="button" onClick={() => setAperto(true)}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h2.500l2.200 11h10.300l2-8H7" /><circle cx="9.500" cy="19" r="1.400" /><circle cx="17" cy="19" r="1.400" /></svg>
          Vai al carrello</button>
      </div>}

      {aperto && <div className="shop-velo" onClick={() => setAperto(false)}>
        <div className="shop-carrello" role="dialog" aria-modal="true" aria-label="Carrello" onClick={(e) => e.stopPropagation()}>
          <header><h2>{fatto ? 'Acquisto fatto' : 'Carrello'}</h2><button type="button" className="shop-chiudi" aria-label="Chiudi il carrello" onClick={() => setAperto(false)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
          {fatto ? <div className="shop-esito">
            <p>Hai speso <b>{fmt(fatto.speso)} $One</b>. Te ne restano {fmt(stato.dollarone)}.</p>
            {fatto.palloni > 0 && <button type="button" className="shop-paga" onClick={() => onNavigate('lootone')}>{fatto.palloni === 1 ? 'Apri il PallOne' : `Apri i ${fatto.palloni} PallOni`}</button>}
            {fatto.bustine > 0 && <button type="button" className={fatto.palloni > 0 ? 'shop-secondo' : 'shop-paga'} onClick={() => onNavigate('album')}>{fatto.bustine === 1 ? 'Apri la bustina' : `Apri le ${fatto.bustine} bustine`}</button>}
            <button type="button" className="shop-secondo" onClick={() => { setAperto(false); setFatto(null) }}>Continua a comprare</button>
          </div> : pezzi === 0 ? <div className="shop-esito"><p>Il carrello è vuoto.</p><button type="button" className="shop-secondo" onClick={() => setAperto(false)}>Torna allo shop</button></div>
          : <>
            <ul className="shop-righe">{voci.filter((v) => carrello[v] > 0).map((v) =>
              <li key={v} style={{ '--col': COLORE[v] } as React.CSSProperties}>
                <img src={figura(v)} alt="" className={v === 'bustine' ? 'is-bustina' : ''} />
                <div><b>{nome(v)}</b><small>{fmt(prezzo(v))} $One l'uno</small></div>
                <Quantita n={carrello[v]} max={massimo(v)} nome={nome(v)} onCambia={(n) => cambia(v, n)} />
                <span className="shop-righe__tot">{fmt(carrello[v] * prezzo(v))}</span>
              </li>)}</ul>
            <dl className="shop-conto">
              <div><dt>Totale</dt><dd>{fmt(totale)} $One</dd></div>
              <div className={mancano > 0 ? 'is-male' : ''}><dt>{mancano > 0 ? 'Ti mancano' : 'Ti restano'}</dt><dd>{fmt(Math.abs(mancano))} $One</dd></div>
            </dl>
            {avviso && <p className="loot-avviso" role="alert">{avviso}</p>}
            <button type="button" className="shop-paga" disabled={occupato || mancano > 0} onClick={() => void compra()}>
              {occupato ? 'Compro…' : mancano > 0 ? 'Non bastano i $One' : `Compra per ${fmt(totale)} $One`}</button>
            <button type="button" className="shop-secondo" onClick={() => setCarrello(VUOTO)}>Svuota il carrello</button>
          </>}
        </div>
      </div>}
    </>
  }

  return <main className="app-shell season-shell bet-shell">
    <GameNav league={league} active="shopone" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>ShopOne</span></header>
    <div className="season-page season-page--narrow bet-page loot-pagina shop-pagina">
      <section className="bet-hero"><div className="bet-hero__testo">
        <p className="bet-kicker">{league.nome}</p>
        <h1>Shop<b>One</b></h1>
        <p className="bet-sottotitolo">PallOni e bustine di figurine. Metti nel carrello e paga tutto insieme.</p>
      </div></section>
      {corpo()}
    </div>
  </main>
}
