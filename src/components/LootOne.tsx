import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSeasonData } from '../lib/useSeasonData'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { LoadingLogo } from './LoadingLogo'
import { CimelioDisegno, type Cimelio } from './CimelioDisegno'
import { media } from '../lib/media'
import { componi, caricaBasi, quandoArrivaUnImmagine, PAGA } from '../lib/divisaDisegno'

import { ShopOne, type StatoShop } from './ShopOne'
// LootOne (Season 4, docs/decisioni-lootone.md): i PallOni da aprire e la collezione degli oggetti. Si comprano nello ShopOne (ShopOne.tsx).
// L'estrazione del premio avviene nel database (loot_apri): qui si mostra solo l'animazione del risultato.
// Pallone e apertura sono filmati gia' ricolorati per rarita' (public/lootone, da tools/divise e colora-pallone.py):
// attesa-<pallone>.mp4 mentre aspetta, apre-<pallone>-<premio>.mp4 quando si apre.

type Rarita = 'comune' | 'rara' | 'ultimate' | 'special'
type Oggetto = { id: string; tipo: 'stadio' | 'canzone' | 'frase' | 'fantasia' | 'sponsor' | 'gettone'; rarita: Rarita; nome: string; dati: Record<string, unknown>; mio?: boolean; quantita?: number; serie?: number }
type Pallone = { id: number; rarita: Rarita; origine: string; creato_il: string }
type Stato = {
  attivo: boolean; dollarone: number; livello_stadio: number
  regole: { livello_stadio: Record<Rarita, number> }
  palloni: Pallone[]; oggetti: Oggetto[]; equip: { stadio: string | null; canzone: string | null } | null
  cimeli?: Cimelio[]; doppioni?: Partial<Record<Rarita, number>>
  coppe?: Array<{ tipo: 'titolo' | 'regular'; stagione: number; conferenza: string | null }>
}
type Premio = { tipo: 'monete' | 'bustine' | 'oggetto' | 'cimelio' | 'doppione'; fascia: Rarita; monete?: number; bustine?: number; oggetto?: Oggetto; cimelio?: Cimelio; doppione?: boolean; dollarone?: number }

type Scheda = 'palloni' | 'collezione' | 'shop'
const ORDINE: Rarita[] = ['comune', 'rara', 'ultimate', 'special']
const NUMERO: Record<Rarita, number> = { comune: 1, rara: 2, ultimate: 3, special: 4 }
const NOME: Record<Rarita, string> = { comune: 'Comune', rara: 'Raro', ultimate: 'Ultimate', special: 'Special' }
const NOME_F: Record<Rarita, string> = { comune: 'Comune', rara: 'Rara', ultimate: 'Ultimate', special: 'Special' }
const COLORE: Record<Rarita, string> = { comune: '#d9dbe3', rara: '#58b6ff', ultimate: '#d07bff', special: '#ffcf5a' }
const TIPO: Record<Oggetto['tipo'], string> = { stadio: 'Stadio', canzone: 'Canzone del gol', frase: 'Frase', fantasia: 'Fantasia per la divisa', sponsor: 'Sponsor', gettone: 'Gettone' }
const TIPI: Oggetto['tipo'][] = ['gettone', 'stadio', 'fantasia', 'sponsor', 'canzone', 'frase']
const ORIGINE: Record<string, string> = { partita: 'vinto in partita', shop: 'comprato', sponsor: 'dallo sponsor', traguardo: 'da un traguardo', regalo: 'regalo', doppioni: 'dai doppioni bruciati' }
const CIMELIO: Record<Cimelio['tipo'], string> = { gagliardetto: 'Gagliardetto', spilla: 'Spilla', sciarpa: 'Sciarpa', biglietto: 'Biglietto della partita' }
// Le coppe non escono dai PallOni: le ha solo chi le vince. Oro il titolo, argento la regular season. I Draft Playoff
// non danno un trofeo (deciso il 14/11).
const COPPA: Record<'titolo' | 'regular', { nome: string; colore: string }> = {
  titolo: { nome: 'Campione', colore: '#ffcf5a' }, regular: { nome: 'Regular season', colore: '#d9dbe3' },
}
const CONFERENZA: Record<string, string> = { est: 'Eastern Conference', ovest: 'Western Conference' }
const PER_PALLONE = 5   // doppioni della stessa rarita' da bruciare per un PallOne
// il punto delle migliaia sempre, anche a quattro cifre: 4.750 accanto a 24.276
const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

// l'immagine della card del premio: mucchi di monete sempre piu' grandi, una o tre bustine, l'immagine dell'oggetto
function immaginePremio(p: Premio): string | null {
  if (p.tipo === 'monete' || p.tipo === 'doppione') {
    const m = p.monete ?? 0
    return media(`/lootone/premio-m${m >= 800 ? 4 : m >= 300 ? 3 : m >= 100 ? 2 : 1}.jpg`)
  }
  if (p.tipo === 'bustine') return media(`/lootone/premio-b${(p.bustine ?? 1) > 1 ? 3 : 1}.jpg`)
  const img0 = p.oggetto?.dati?.img
  const img = typeof img0 === 'string' ? media(img0) : img0
  return typeof img === 'string' ? img : null
}

export function PaginaLootOne({ membership, onNavigate, schedaIniziale = 'palloni' }: { membership: Membership; onNavigate: (view: GameView) => void; schedaIniziale?: Scheda }) {
  const league = membership.league as League
  const dati = useSeasonData(membership)
  const [stato, setStato] = useState<Stato | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [scheda, setScheda] = useState<Scheda>(schedaIniziale)
  const [fase, setFase] = useState<'attesa' | 'gira' | 'premio'>('attesa')
  const [premio, setPremio] = useState<Premio | null>(null)
  const [aperto, setAperto] = useState<Rarita>('comune')   // il pallone che si sta aprendo (resta a schermo finche' non si chiude la card)
  const [occupato, setOccupato] = useState(false)
  const [scelta, setScelta] = useState<Rarita | null>(null)   // la rarita' del PallOne che l'allenatore ha scelto di aprire
  const [avviso, setAvviso] = useState<string | null>(null)
  const [dettaglio, setDettaglio] = useState<string | null>(null)   // l'oggetto della collezione aperto in grande
  // le maglie delle fantasie si disegnano sul momento: quando arriva una base o una trama si ridisegnano
  const [giro, setGiro] = useState(0)
  useEffect(() => { quandoArrivaUnImmagine(() => setGiro((n) => n + 1)); void caricaBasi(); return () => quandoArrivaUnImmagine(() => {}) }, [])
  const attesaRef = useRef<HTMLVideoElement>(null), apreRef = useRef<HTMLVideoElement>(null)
  const suono = useRef<HTMLAudioElement | null>(null)

  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('loot_stato', { p_league_id: league.id })
    if (error) { setErrore(error.message); return }
    setErrore(null); setStato(data as Stato)
  }, [league.id])
  useEffect(() => { void carica() }, [carica])
  // Anteprima delle canzoni del gol: una alla volta, la seconda ferma la prima.
  const anteprima = useRef<HTMLAudioElement | null>(null)
  const [inAscolto, setInAscolto] = useState<string | null>(null)
  const ascolta = (id: string, file: string) => {
    anteprima.current?.pause()
    if (inAscolto === id) { setInAscolto(null); return }
    const a = new Audio(media(`/lootone/esultanze/${file}.m4a`))
    a.onended = () => setInAscolto((x) => (x === id ? null : x))
    anteprima.current = a; setInAscolto(id); void a.play().catch(() => setInAscolto(null))
  }
  useEffect(() => () => { anteprima.current?.pause() }, [])
  useEffect(() => { suono.current = new Audio(media('/lootone/suono.mp4')); suono.current.preload = 'auto'; return () => { suono.current?.pause() } }, [])

  // Il pallone in scena: quello della rarita' scelta dall'allenatore, se ne ha ancora; altrimenti il meno raro (i piu' preziosi si tengono per ultimi).
  const ordinati = stato?.palloni?.length ? [...stato.palloni].sort((a, b) => NUMERO[a.rarita] - NUMERO[b.rarita] || a.id - b.id) : []
  const prossimo = ordinati.find((p) => p.rarita === scelta) ?? ordinati[0] ?? null
  const inScena = fase === 'attesa' ? prossimo?.rarita ?? null : aperto

  async function apri() {
    if (!prossimo || occupato || fase !== 'attesa') return
    setOccupato(true); setAvviso(null)
    const { data, error } = await supabase.rpc('loot_apri', { p_pallone_id: prossimo.id })
    if (error) { setAvviso(error.message); setOccupato(false); return }
    const p = data as Premio
    setAperto(prossimo.rarita); setPremio(p); setFase('gira')
    const v = apreRef.current
    let finito = false
    const chiudi = () => { if (finito) return; finito = true; if (v) { v.pause(); v.onended = null } setFase('premio'); setOccupato(false) }
    if (!v) { chiudi(); return }
    v.classList.remove('pronto')
    v.src = media(`/lootone/apre-${NUMERO[prossimo.rarita]}-${NUMERO[p.fascia]}.mp4`)
    v.currentTime = 0; v.onended = chiudi
    // il filmato dell'apertura compare solo quando ha il primo fotogramma: fino ad allora resta il pallone in attesa
    const pronto = () => { if (finito || v.classList.contains('pronto')) return; v.classList.add('pronto'); window.setTimeout(() => { if (!finito) attesaRef.current?.pause() }, 220) }
    const conFotogramma = v as HTMLVideoElement & { requestVideoFrameCallback?: (f: () => void) => void }
    if (conFotogramma.requestVideoFrameCallback) conFotogramma.requestVideoFrameCallback(pronto); else v.addEventListener('timeupdate', pronto, { once: true })
    v.addEventListener('playing', () => window.setTimeout(pronto, 120), { once: true })
    v.play().catch(chiudi)
    window.setTimeout(chiudi, 9000)   // rete di sicurezza: se il filmato non finisce, il premio si vede lo stesso
    if (suono.current) { suono.current.currentTime = 0; void suono.current.play().catch(() => {}) }
  }

  async function chiudiPremio() {
    setFase('attesa'); setPremio(null)
    apreRef.current?.classList.remove('pronto')
    await carica()
    void attesaRef.current?.play().catch(() => {})
  }

  // Cinque doppioni della stessa rarita' (oggetti e cimeli insieme) diventano un PallOne di quella rarita'.
  async function brucia(rarita: Rarita) {
    if (occupato) return
    setOccupato(true); setAvviso(null)
    const { error } = await supabase.rpc('loot_brucia', { p_league_id: league.id, p_rarita: rarita })
    setOccupato(false)
    if (error) { setAvviso(error.message); return }
    await carica(); setScheda('palloni')
  }

  async function equipaggia(o: Oggetto, togli: boolean) {
    if (occupato || (o.tipo !== 'stadio' && o.tipo !== 'canzone')) return
    setOccupato(true); setAvviso(null)
    const { error } = await supabase.rpc('loot_equipaggia', { p_league_id: league.id, p_tipo: o.tipo, p_oggetto_id: togli ? null : o.id })
    setOccupato(false)
    if (error) { setAvviso(error.message); return }
    await carica()
  }

  const corpo = () => {
    if (errore) return <section className="season-state"><h2>LootOne non risponde</h2><p>{errore}</p></section>
    if (!stato || dati.loading) return <section className="season-state is-caricamento"><LoadingLogo compatto /><h2>Apro LootOne…</h2></section>
    if (!stato.attivo) return <section className="season-state"><h2>LootOne non è ancora aperto in questa lega</h2></section>
    const conta = (r: Rarita) => stato.palloni.filter((x) => x.rarita === r).length
    return <>
      <div className="loot-testa">
        <div className="loot-schede loot-menu" role="tablist" aria-label="LootOne">
          {([['palloni', 'PallOne', stato.palloni.length], ['collezione', 'ColleziOne', 0], ['shop', 'ShopOne', 0]] as const).map(([k, nome, n]) =>
            <button key={k} type="button" role="tab" aria-selected={scheda === k} onClick={() => { if (fase === 'attesa') { setScheda(k); setAvviso(null) } }}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{k === 'shop' ? <><path d="M3 4h2.500l2.200 11h10.300l2-8H7" /><circle cx="9.500" cy="19" r="1.400" /><circle cx="17" cy="19" r="1.400" /></> : k === 'palloni'
                ? <><circle cx="12" cy="12" r="8.5" /><path d="M12 8.2l3.4 2.5-1.3 4H9.900l-1.300-4z" /><path d="M12 3.500v4.700M20 10l-4.600.700M17 19l-2.900-4.300M7 19l2.900-4.300M4 10l4.600.700" /></>
                : <><rect x="4" y="4" width="7" height="7" rx="1.500" /><rect x="13" y="4" width="7" height="7" rx="1.500" /><rect x="4" y="13" width="7" height="7" rx="1.500" /><rect x="13" y="13" width="7" height="7" rx="1.500" /></>}</svg>
              <span>{nome}{n > 0 && <em>{n}</em>}</span>
            </button>)}
        </div>
      </div>
      {avviso && <p className="loot-avviso" role="alert">{avviso}</p>}

      {scheda === 'palloni' && <section className="loot-sezione">
        {inScena ? <div className={`loot-palco ${fase === 'gira' ? 'is-gira' : fase === 'premio' ? `is-premio r${premio ? NUMERO[premio.fascia] : 1}` : ''}`} style={{ '--col': COLORE[premio?.fascia ?? inScena] } as React.CSSProperties}>
          <video ref={attesaRef} className="loot-attesa" key={inScena} src={media(`/lootone/attesa-${NUMERO[inScena]}.mp4`)} poster={media(`/lootone/fermo-${NUMERO[inScena]}.jpg`)} muted playsInline loop autoPlay preload="auto" />
          <video ref={apreRef} className="attivo" muted playsInline preload="auto" />
          <div className="loot-sfondo" /><div className="loot-raggi a" /><div className="loot-raggi b" />
          {fase === 'premio' && premio && <Scintille quante={[0, 0, 7, 20, 38][NUMERO[premio.fascia]]} forte={premio.fascia === 'special'} />}
          {premio && <div className="loot-card">
            {premio.cimelio ? <div className="loot-card__cimelio"><CimelioDisegno cimelio={premio.cimelio} teams={dati.teams} crestUrls={dati.crestUrlByTeamId} /></div>
              : immaginePremio(premio) ? <img src={immaginePremio(premio) as string} alt="" className={premio.oggetto?.tipo === 'sponsor' ? 'is-logo' : ''} /> : premio.oggetto?.tipo === 'gettone' ? <div className="moneta"><GettoneDisegno /></div>
              : <div className="moneta">{premio.oggetto ? TIPO[premio.oggetto.tipo].slice(0, 1) : '$'}</div>}
            <div className="testo">
              <div className="rar">{premio.tipo === 'oggetto' || premio.tipo === 'doppione' ? NOME_F[premio.fascia] : NOME[premio.fascia]}{premio.doppione ? ' · doppione' : ''}</div>
              <div className="nome">{premio.tipo === 'monete' ? `${fmt(premio.monete ?? 0)} $One`
                : premio.tipo === 'bustine' ? ((premio.bustine ?? 1) > 1 ? `${premio.bustine} bustine di figurine` : 'Una bustina di figurine')
                : premio.cimelio?.nome ?? premio.oggetto?.nome ?? 'Oggetto'}</div>
              <div className="tipo">{premio.tipo === 'monete' ? 'Monete' : premio.tipo === 'bustine' ? 'AlbumOne'
                : premio.tipo === 'doppione' ? `Ce l’avevi già: diventa ${fmt(premio.monete ?? 0)} $One`
                : premio.doppione ? `Ce l’avevi già: ora ne hai ${premio.cimelio?.quantita ?? premio.oggetto?.quantita ?? 2}. Cinque doppioni fanno un PallOne.`
                // il cimelio dice sempre la sua rarita': il gagliardetto Ultimate e' quello dei campioni in carica, e senza
                // scriverlo sembrava un premio da poco uscito da un PallOne Ultimate
                : premio.cimelio ? `${CIMELIO[premio.cimelio.tipo]}${premio.cimelio.tipo === 'gagliardetto' && premio.cimelio.rarita === 'ultimate' ? ' dei campioni in carica' : ''} · ${NOME[premio.cimelio.rarita]} · per la bacheca` : premio.oggetto ? TIPO[premio.oggetto.tipo] : ''}</div>
            </div>
          </div>}
          <div className="loot-lampo" />
          <div className="loot-tocca">Tocca per aprire</div>
          <button type="button" className="loot-apri" aria-label={`Apri il PallOne ${NOME[inScena]}`} onClick={() => void apri()} disabled={occupato} />
          <button type="button" className="loot-ancora" onClick={() => void chiudiPremio()}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            <span>Chiudi</span>
          </button>
        </div>
          : <div className="loot-vuoto"><h2>Nessun PallOne da aprire</h2><p>Ne vinci uno Raro a ogni vittoria e uno Comune a ogni pareggio. Altri li trovi nello ShopOne.</p>
            <button type="button" onClick={() => setScheda('shop')}>Vai allo ShopOne</button></div>}
        {/* i PallOni da aprire, per rarita': si tocca quello che si vuole portare in scena */}
        {stato.palloni.length > 0 && <div className="loot-scelta" role="group" aria-label="Scegli quale PallOne aprire">
          {ORDINE.map((r) => {
            const n = conta(r), inScenaOra = prossimo?.rarita === r
            return <button key={r} type="button" className={inScenaOra ? 'is-scelto' : ''} style={{ '--col': COLORE[r] } as React.CSSProperties}
              aria-pressed={inScenaOra} disabled={n === 0 || fase !== 'attesa'} onClick={() => setScelta(r)}>
              <img src={media(`/lootone/fermo-${NUMERO[r]}.jpg`)} alt="" />
              <span>{NOME[r]}</span><b>{n}</b>
            </button>
          })}
        </div>}
        {prossimo && fase === 'attesa' && <p className="loot-nota">PallOne {NOME[prossimo.rarita]}, {ORIGINE[prossimo.origine] ?? prossimo.origine}.{stato.palloni.length > 1 ? ' Tocca qui sopra quello che vuoi aprire.' : ''}</p>}
      </section>}

      {/* lo ShopOne resta montato anche quando non si vede: il carrello non si svuota cambiando scheda */}
      <div hidden={scheda !== 'shop'}><ShopOne league={league} stato={stato as unknown as StatoShop} ricarica={carica} onNavigate={onNavigate} onApriPalloni={() => setScheda('palloni')} /></div>

      {scheda === 'collezione' && <section className="loot-sezione">
        <div className="loot-gruppo">
          <h2>Doppioni <small>{PER_PALLONE} della stessa rarità fanno un PallOne</small></h2>
          <div className="loot-doppioni">{ORDINE.map((r) => {
            const n = stato.doppioni?.[r] ?? 0
            return <article key={r} style={{ '--col': COLORE[r] } as React.CSSProperties}>
              <div><b>{n}</b><small>{NOME[r]}</small></div>
              <button type="button" onClick={() => void brucia(r)} disabled={occupato || n < PER_PALLONE}>{n < PER_PALLONE ? `Ne servono ${PER_PALLONE}` : `Brucia ${PER_PALLONE}`}</button>
            </article>
          })}</div>
        </div>
        {/* La bacheca: le coppe vinte sul campo, quelle vere, su una mensola illuminata, e sotto i cimeli usciti dai
            PallOni. Niente riquadri: ogni pezzo poggia sul fondo, col suo nome e la sua rarita'. */}
        <div className="bch">
          <header className="bch-testa"><h2>Bacheca</h2>
            <small>{(stato.coppe ?? []).length === 1 ? '1 coppa' : `${(stato.coppe ?? []).length} coppe`} · {(stato.cimeli ?? []).length === 1 ? '1 cimelio' : `${(stato.cimeli ?? []).length} cimeli`}</small></header>
          {(stato.coppe ?? []).length > 0
            ? <div className="bch-mensola">{(stato.coppe ?? []).map((c, i) =>
              <figure key={i} className="bch-coppa" style={{ '--col': COPPA[c.tipo].colore } as React.CSSProperties}>
                <span className="bch-coppa__img"><img src={immagineCoppa(c)} alt="" loading="lazy" /></span>
                <figcaption><b>{COPPA[c.tipo].nome}</b><small>Season {c.stagione}{c.conferenza ? ` · ${CONFERENZA[c.conferenza] ?? c.conferenza}` : ''}</small></figcaption>
              </figure>)}</div>
            : <p className="bch-vuoto">Le coppe non escono dai PallOni: si vincono sul campo.</p>}
          {(stato.cimeli ?? []).length === 0 ? <p className="bch-vuoto">Gagliardetti, spille, sciarpe e biglietti delle partite della lega escono dai PallOni.</p>
            : <div className="bch-cimeli">{(stato.cimeli ?? []).map((c, i) =>
              <figure key={i} className={`bch-cimelio is-${c.tipo}`} style={{ '--col': COLORE[c.rarita] } as React.CSSProperties}>
                <span className="bch-cimelio__ogg"><CimelioDisegno cimelio={c} teams={dati.teams} crestUrls={dati.crestUrlByTeamId} />{c.quantita > 1 && <i className="bch-quanti">×{c.quantita}</i>}</span>
                <figcaption><b>{c.tipo === 'biglietto' ? c.nome : c.squadra ?? c.nome}</b>
                  <small><i className="bch-rarita" aria-hidden="true" />{CIMELIO[c.tipo]}{c.tipo === 'biglietto' && c.giornata ? ` · ${c.playoff ? 'playoff' : `giornata ${c.giornata}`}, Season ${c.stagione}` : ''} · {NOME[c.rarita]}</small></figcaption>
              </figure>)}</div>}
        </div>
        {/* Quello che non si possiede resta nascosto: si scopre aprendo i PallOni. Si vede solo quanti ne mancano.
            Tessere piccole di vetro, tre per riga: toccandone una si apre in grande con quello che fa. */}
        {TIPI.filter((t) => stato.oggetti.some((o) => o.tipo === t)).map((t) => {
          const tutti = stato.oggetti.filter((o) => o.tipo === t)
          const lista = tutti.filter((o) => o.mio).sort((a, b) => NUMERO[b.rarita] - NUMERO[a.rarita] || a.nome.localeCompare(b.nome))
          return <div key={t} className="loot-gruppo">
            <h2>{TIPO[t]} <small>{lista.length} su {tutti.length}</small></h2>
            {lista.length === 0 && <p className="loot-nota">Ancora nessuno: si trovano nei PallOni.</p>}
            <div className="col-griglia">{lista.map((o) => {
              const equip = (t === 'stadio' && stato.equip?.stadio === o.id) || (t === 'canzone' && stato.equip?.canzone === o.id)
              return <button key={o.id} type="button" className={`col-tessera is-${t} ${equip ? 'is-equip' : ''}`.trim()} style={{ '--col': COLORE[o.rarita] } as React.CSSProperties} onClick={() => setDettaglio(o.id)}>
                <span className="col-tessera__img"><FiguraOggetto o={o} giro={giro} lato={150} /></span>
                {o.rarita === 'special' && <span className="col-brilla" aria-hidden="true">{BRILLANTINI.map(([x, y, d, t], k) => <i key={k} style={{ left: `${x}%`, top: `${y}%`, width: d, height: d, animationDelay: `${t}s` }} />)}</span>}
                {t === 'stadio' && typeof o.dati?.video === 'string' && <i className="col-tessera__anim" aria-label="Animato"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.500Z" /></svg></i>}
                <b>{o.nome}</b>
                <small>{NOME_F[o.rarita]}{(o.quantita ?? 1) > 1 ? ` · ×${o.quantita}` : ''}</small>
                {equip && <i className="col-tessera__uso">In uso</i>}
              </button>
            })}</div>
          </div>
        })}
        {stato.oggetti.length === 0 && <div className="loot-vuoto"><h2>La collezione è vuota</h2><p>Gli oggetti arriveranno con i primi PallOni.</p></div>}
        {(() => {
          const o = dettaglio ? stato.oggetti.find((x) => x.id === dettaglio && x.mio) : null
          if (!o) return null
          const equip = (o.tipo === 'stadio' && stato.equip?.stadio === o.id) || (o.tipo === 'canzone' && stato.equip?.canzone === o.id)
          const serve = o.tipo === 'stadio' ? stato.regole.livello_stadio[o.rarita] : 0
          const chiudi = () => { setDettaglio(null); if (inAscolto) { anteprima.current?.pause(); setInAscolto(null) } }
          const str = (k: string) => (typeof o.dati?.[k] === 'string' ? (o.dati[k] as string) : null)
          const sp = o.tipo === 'sponsor' ? (PAGA as Record<string, { paga: string; u?: string; s?: string }>)[str('slug') ?? ''] : null
          const fr = o.tipo === 'frase' ? umoreFrase(Number(o.dati?.barra ?? 0)) : null
          return <div className="col-velo" role="dialog" aria-modal="true" aria-label={o.nome} onClick={chiudi}>
            <div className={`col-vetro is-${o.tipo}`} style={{ '--col': COLORE[o.rarita] } as React.CSSProperties} onClick={(e) => e.stopPropagation()}>
              <button type="button" className="col-chiudi" aria-label="Chiudi" onClick={chiudi}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
              {o.tipo === 'stadio'
                ? <GalleriaStadio dati={o.dati} />
                : <div className="col-vetro__img"><FiguraOggetto o={o} giro={giro} lato={420} /></div>}
              <p className="col-vetro__tipo"><i aria-hidden="true" />{TIPO[o.tipo]} · {NOME_F[o.rarita]}{(o.quantita ?? 1) > 1 ? ` · ne hai ${o.quantita}` : ''}</p>
              <h3>{o.tipo === 'frase' ? `«${o.nome}»` : o.nome}</h3>
              {o.tipo === 'stadio' && <>
                <p>È il campo su cui giochi in casa nella partita live, e quello che vedono gli avversari quando vengono da te.</p>
                <dl><div><dt>Livello dello Stadio richiesto</dt><dd>{serve}</dd></div><div><dt>Il tuo livello</dt><dd>{stato.livello_stadio}</dd></div></dl>
              </>}
              {o.tipo === 'gettone' && <>
                <p>Ridistribuisce da capo tutti i punti delle Risorse fra Vivaio, Training, Reparto medico e Stadio. Si consuma quando confermi.</p>
                <p>Una voce non scende sotto quello che stai usando: gli slot occupati del Vivaio e il livello che serve all’arena in cui giochi.</p>
              </>}
              {o.tipo === 'sponsor' && <>
                <p>Sponsor {str('ruolo') === 'tecnico' ? 'tecnico: il suo logo va sul petto, accanto allo stemma' : 'principale: il suo logo va al centro della maglia'}.</p>
                <dl>
                  <div><dt>Ti paga</dt><dd>{sp?.paga ?? str('paga')}</dd></div>
                  {(sp?.u ?? str('ultimate')) && <div><dt>PallOne Ultimate</dt><dd>{sp?.u ?? str('ultimate')}</dd></div>}
                  {(sp?.s ?? str('special')) && <div><dt>PallOne Special</dt><dd>{sp?.s ?? str('special')}</dd></div>}
                </dl>
              </>}
              {o.tipo === 'fantasia' && <p>Una fantasia in più per le tue divise: la colori come vuoi nel creatore. Qui la vedi in grigio.</p>}
              {o.tipo === 'canzone' && <>
                <p>Suona a ogni gol della tua squadra quando giochi in casa.</p>
                {str('da') && <dl><div><dt>Parte dal minuto</dt><dd>{str('da')}</dd></div></dl>}
              </>}
              {o.tipo === 'frase' && fr && <>
                <p>Una frase da gridare dalla panchina durante la partita live.</p>
                <dl><div><dt>A chi la dici</dt><dd>{VERSO_FRASE[str('verso') ?? 'tutti'] ?? '—'}</dd></div><div><dt>Effetto sull’arbitro</dt><dd className={`g${fr[1]}`}>{fr[0]}</dd></div></dl>
              </>}
              <div className="col-azioni">
                {o.tipo === 'canzone' && str('file') && <button type="button" className="is-chiaro" onClick={() => ascolta(o.id, str('file')!)}>{inAscolto === o.id ? 'Ferma' : 'Ascolta'}</button>}
                {(o.tipo === 'stadio' || o.tipo === 'canzone') && (equip
                  ? <button type="button" className="is-chiaro" onClick={() => void equipaggia(o, true)} disabled={occupato}>In uso · togli</button>
                  : stato.livello_stadio >= serve
                    ? <button type="button" onClick={() => void equipaggia(o, false)} disabled={occupato}>Usa</button>
                    : <button type="button" onClick={() => onNavigate('risorse')}>Vai alle Risorse</button>)}
                {o.tipo === 'gettone' && <button type="button" onClick={() => onNavigate('risorse')}>Vai alle Risorse</button>}
                {(o.tipo === 'sponsor' || o.tipo === 'fantasia') && <button type="button" onClick={() => onNavigate('divise')}>Vai alle Divise</button>}
                {o.tipo === 'frase' && <button type="button" onClick={() => onNavigate('prepartita')}>Vai allo Stadio</button>}
              </div>
              {avviso && <p className="col-avviso" role="alert">{avviso}</p>}
            </div>
          </div>
        })()}
      </section>}
    </>
  }

  return <main className="app-shell season-shell bet-shell">
    <GameNav league={league} active="lootone" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>LootOne</span></header>
    <div className="season-page season-page--narrow bet-page loot-pagina">
      <section className="bet-hero"><div className="bet-hero__testo">
        <p className="bet-kicker">{league.nome}</p>
        <h1>Loot<b>One</b></h1>
        <p className="bet-sottotitolo">Apri i PallOni che vinci in partita: stadi, fantasie, sponsor, canzoni del gol, bustine e DollarOne.</p>
      </div>{stato?.attivo && <p className="loot-saldo" aria-label={`Hai ${fmt(stato.dollarone)} $One`}><b>{fmt(stato.dollarone)}</b><i>$One</i></p>}</section>
      {corpo()}
    </div>
  </main>
}

// La coppa della bacheca: un disegno semplice, nel colore del metallo.
// i brillantini d'oro delle tessere Special: posto (in % della tessera), misura e ritardo, sempre gli stessi
const BRILLANTINI: Array<[number, number, number, number]> = [[12, 10, 9, 0], [78, 6, 7, .7], [88, 38, 10, 1.5], [6, 52, 6, 2.1], [58, 26, 6, 1.1], [30, 64, 8, 2.6], [84, 78, 7, .35], [46, 88, 9, 1.9], [18, 84, 6, 3.1]]

// La galleria dello stadio: un riquadro contenuto e sotto le miniature per passare da un'immagine all'altra.
// Il filmato parte da solo: su iPhone serve silenziarlo e avviarlo a mano, l'attributo da solo non basta.
export function GalleriaStadio({ dati }: { dati: Record<string, unknown> }) {
  const str = (k: string) => (typeof dati?.[k] === 'string' ? media(dati[k] as string) : null)
  // la vista dall'alto e' una sola: se lo stadio e' animato e' il filmato, altrimenti la foto
  const voci = ([['ingresso', 'Ingresso', true], ['aerea', 'Da fuori', false], str('video') ? ['video', 'Dall’alto', true] : ['img', 'Dall’alto', false]] as Array<[string, string, boolean]>)
    .map(([k, nome, film]) => ({ k, nome, film, src: str(k) })).filter((v) => v.src) as Array<{ k: string; nome: string; film: boolean; src: string }>
  const [quale, setQuale] = useState(0)
  const film = useRef<HTMLVideoElement>(null)
  const v = voci[Math.min(quale, voci.length - 1)]
  useEffect(() => { const el = film.current; if (!el) return; el.muted = true; el.defaultMuted = true; void el.play().catch(() => {}) }, [v?.src])
  if (!v) return null
  const fermo = str('img') ?? undefined, fuori = str('aerea') ?? fermo
  // i filmati (ingresso e stadio animato) sono verticali: si vedono interi, con dietro un'immagine sfocata che riempie
  // il riquadro (la veduta da fuori per l'ingresso, la foto dall'alto per lo stadio animato)
  const intero = v.film
  const fondo = v.k === 'video' ? fermo ?? fuori : fuori
  return <div className="col-galleria">
    <div className={`col-galleria__grande${intero ? ' is-intero' : ''}`}>
      {intero && <img className="col-galleria__fondo" src={fondo} alt="" aria-hidden="true" />}
      {v.film ? <video key={v.src} ref={film} src={v.src} poster={v.k === 'video' ? fermo : fuori} autoPlay muted loop playsInline preload="auto" /> : <img key={v.src} src={v.src} alt="" />}
      {v.k === 'video' && <em>Stadio animato</em>}
      {v.k === 'ingresso' && <em>Filmato d’ingresso</em>}
    </div>
    {voci.length > 1 && <div className="col-galleria__mini">{voci.map((x, k) =>
      <button key={x.k} type="button" aria-pressed={k === quale} onClick={() => setQuale(k)}>
        <span>{x.film ? <><img src={x.k === 'video' ? fermo : fuori} alt="" /><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.500Z" /></svg></> : <img src={x.src} alt="" />}</span>{x.nome}
      </button>)}</div>}
  </div>
}

// Il Gettone Risorse: una moneta d'oro con le due frecce dello scambio.
// Il Gettone Risorse: l'immagine scelta dal committente il 16/11 (prova A), ritagliata dal fondo.
function GettoneDisegno() {
  return <img className="col-gettone" src={media('/lootone/gettone-risorse.webp')} alt="" />
}

const VERSO_FRASE: Record<string, string> = { avversario: 'All’avversario', arbitro: 'All’arbitro', giocatori: 'Ai tuoi giocatori', tutti: 'A tutti' }
// quanto la frase muove la pazienza dell'arbitro, in parole (le stesse del menu Stadio)
const umoreFrase = (b: number): [string, number] => (b < 0 ? ['Calma l’arbitro', 0] : b <= 3 ? ['Non dà fastidio', 0] : b <= 9 ? ['Irrita l’arbitro', 1] : b <= 17 ? ['Lo fa arrabbiare', 2] : ['Rischi il cartellino', 3])

// La figura di un oggetto della collezione: la foto dello stadio, il logo dello sponsor, l'icona di canzone e frase,
// e per le fantasie la maglia vera disegnata in grigio (bianco, grigio scuro, dettagli neri).
const GRIGI = { c1: '#e8e8ee', c2: '#4a4d59', c3: '#16161d', colletto: 1, principale: '', tecnico: '', stemma: 'destra' }
function FiguraOggetto({ o, giro, lato }: { o: Oggetto; giro: number; lato: number }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const fantasia = o.tipo === 'fantasia' && typeof o.dati?.fantasia === 'string' ? o.dati.fantasia : null
  useEffect(() => {
    if (fantasia && tela.current) (componi as unknown as (d: object, u: HTMLCanvasElement, s: null, l: boolean) => boolean)({ ...GRIGI, fantasia }, tela.current, null, false)
  }, [fantasia, giro, lato])
  if (o.tipo === 'gettone') return <GettoneDisegno />
  if (fantasia) return <canvas ref={tela} width={lato * 2} height={lato * 2} className="col-maglia" />
  const img = typeof o.dati?.img === 'string' ? media(o.dati.img) : null
  if (!img) return <span className="col-segno">{o.nome.slice(0, 1)}</span>
  return <img src={img} alt="" loading="lazy" className={o.tipo === 'stadio' ? 'is-foto' : 'is-logo'} />
}

// L'immagine vera della coppa (grafica del 14-15/11, ritagliata): il trofeo col marchio per il titolo, il piatto
// d'argento per la regular season, con lo stemma della conference dove ci sono.
function immagineCoppa(c: { tipo: 'titolo' | 'regular'; conferenza: string | null }): string {
  if (c.tipo === 'titolo') return media('/lootone/coppe/titolo-2.webp')
  return media(`/lootone/coppe/regular-${c.conferenza === 'est' ? 'est-' : c.conferenza === 'ovest' ? 'ovest-' : ''}2.webp`)
}

// Le scintille che salgono dietro la card: nessuna nel Comune, poche nel Raro, tante in Ultimate e Special.
function Scintille({ quante, forte }: { quante: number; forte: boolean }) {
  const [punti] = useState(() => Array.from({ length: quante }, () => ({
    left: `${(Math.random() * 100).toFixed(1)}%`, d: `${(2 + Math.random() * (forte ? 5 : 3.5)).toFixed(1)}px`, t: `${(3.5 + Math.random() * 4.5).toFixed(2)}s`,
    r: `${(-Math.random() * 8).toFixed(2)}s`, x: `${(Math.random() * 60 - 30).toFixed(0)}px`,
  })))
  return <div className="loot-scintille" aria-hidden="true">{punti.map((p, i) => <i key={i} style={{ left: p.left, '--d': p.d, '--t': p.t, '--r': p.r, '--x': p.x } as React.CSSProperties} />)}</div>
}
