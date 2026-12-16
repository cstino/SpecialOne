import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { LoadingLogo } from './LoadingLogo'
import { PopupSpiegazione } from './PopupSpiegazione'
import { macroRuolo, ruoloEsteso, ruoloIt } from '../lib/ruoli'
import { GIUDIZIO_FASCIA, GIUDIZIO_LABEL, ORDINE_GIUDIZI, useGiudizioOsservatore } from '../lib/osservatore'

// Osservatore (docs/decisioni-osservatore.md, 16/12/2026). Ingaggio, cambio e licenziamento, ricerca dello svincolato
// e prelazione li decide il server (osservatore_*): qui si legge osservatore_stato e si chiamano le RPC.

type Livello = { livello: number; nome: string; ingaggio: number; valutazione: number; ricerca: number }
type Richiesta = {
  id: number; ruolo: string; fascia: Fascia; stato: 'in_viaggio' | 'in_prelazione' | 'firmata' | 'al_mercato' | 'scaduta' | 'vuota' | 'persa'
  prelazione_fino: string | null; giornata: number; ritorno_giornata: number | null; creata_il: string; player_id: number | null
  nome: string | null; posizioni: string[] | null; overall: number | null; eta: number | null; ingaggio: number | null
}
type Stato = {
  attivo: boolean; offseason: boolean; stagione_corrente: number; stagione_contratto: number; livelli: Livello[]
  mio: { livello: number; nome: string; ingaggio: number; valutazione: number; ricerca: number; stagione: number } | null
  contratti: Array<{ livello: number; nome: string; ingaggio: number; stagione: number }>
  capienza: number; giornata: number | null; puo_partire: boolean; richieste: Richiesta[]
}
type Fascia = 'giovane' | 'pieno' | 'esperto'

const volte = (n: number) => `${n} ${n === 1 ? 'volta' : 'volte'} su 10`
const milioni = (n: number) => `${(n / 1_000_000).toFixed(1).replace('.', ',')} M€`
const quando = (iso: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).format(new Date(iso))

const FASCE: Array<{ id: Fascia; nome: string; eta: string }> = [
  { id: 'giovane', nome: 'Giovane', eta: 'fino a 23 anni' },
  { id: 'pieno', nome: 'Nel pieno', eta: 'da 24 a 28 anni' },
  { id: 'esperto', nome: 'Esperto', eta: 'da 29 anni' },
]
// Il campo dall'attacco alla porta, come lo si guarda in formazione.
const RIGHE_RUOLI: string[][] = [['LW', 'ST', 'RW'], ['LM', 'CAM', 'RM'], ['CDM', 'CM'], ['LB', 'CB', 'RB'], ['GK']]

/** Un voto da 1 a 10: dieci tacche, piene quante il voto. Voto 8 = ci prende 8 volte su 10. */
function Voto({ nome, voto }: { nome: string; voto: number }) {
  return <span className="oss-voto" aria-label={`${nome} ${voto} su 10: sbaglia ${volte(10 - voto)}`}>
    <small>{nome}</small>
    <span className="oss-mirino" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < voto ? 'is-pieno' : ''} />)}</span>
    <b>{voto}</b>
  </span>
}

type Props = { membership: Membership; onNavigate: (view: GameView) => void }

export function PaginaOsservatore({ membership, onNavigate }: Props) {
  const league = membership.league as League
  const [dati, setDati] = useState<Stato | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [esito, setEsito] = useState<string | null>(null)
  const [lavoro, setLavoro] = useState<string | null>(null)
  const [conferma, setConferma] = useState<number | 'licenzia' | null>(null)
  const [ruolo, setRuolo] = useState<string | null>(null)
  const [fascia, setFascia] = useState<Fascia | null>(null)

  const carica = useCallback(async () => {
    const { data, error } = await supabase.rpc('osservatore_stato', { p_league_id: league.id })
    if (error) { setErrore(error.message); return }
    setDati(data as Stato)
  }, [league.id])
  useEffect(() => { void carica() }, [carica])

  async function chiama(chiave: string, fn: () => PromiseLike<{ error: { message: string } | null }>, messaggio: string) {
    setLavoro(chiave); setErrore(null); setEsito(null)
    const { error } = await fn()
    setLavoro(null); setConferma(null)
    if (error) { setErrore(error.message); return false }
    setEsito(messaggio)
    await carica()
    return true
  }

  const mio = dati?.mio ?? null
  const inViaggio = dati?.richieste.find((r) => r.stato === 'in_viaggio') ?? null
  const inPrelazione = dati?.richieste.find((r) => r.stato === 'in_prelazione' && r.prelazione_fino && new Date(r.prelazione_fino).getTime() > Date.now()) ?? null
  const giudizioTrovato = useGiudizioOsservatore(league.id, inPrelazione?.player_id ?? undefined)
  const altre = dati?.richieste.filter((r) => r.id !== inPrelazione?.id && r.id !== inViaggio?.id) ?? []
  // In off-season si sceglie per la stagione che viene: rinnovo dello stesso o un altro. Se non si fa niente, se ne va.
  const confermatoProssima = Boolean(dati?.offseason && mio && mio.stagione >= dati.stagione_contratto)
  const [cambioAperto, setCambioAperto] = useState(false)
  const mostraElenco = !mio || Boolean(dati?.offseason) || cambioAperto
  const bloccoRicerca = !mio ? 'Prima ingaggia un osservatore.'
    : dati?.offseason ? 'In off-season l’osservatore non va in giro: si riparte con il campionato.'
    : !dati?.puo_partire ? 'Mancano troppe poche giornate: non tornerebbe prima della fine del campionato.'
    : inPrelazione ? 'Prima decidi cosa fare con il giocatore che ti ha portato.'
    : null

  return <main className="app-shell season-shell oss-shell">
    <GameNav league={league} active="osservatore" onNavigate={onNavigate} />
    <header className="topbar season-topbar"><div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div><span>Osservatore</span></header>
    <div className="season-page season-page--narrow oss-page">
      <PopupSpiegazione userId={membership.user_id} hintKey="osservatore-v2" titolo="Come funziona l'osservatore">
        <p>L’osservatore ti dice che <strong>potenziale</strong> hanno i giocatori delle prime squadre e del mercato. Non il numero: un giudizio, da «nulla di eccezionale» a «potenziale leggenda». I ragazzi del vivaio li valuta il vivaio.</p>
        <p>Ognuno ha due voti da 1 a 10: <strong>valutazione</strong> (il giudizio sul potenziale) e <strong>ricerca</strong> (i giocatori che ti trova). Voto 8 vuol dire che sbaglia 2 volte su 10: nessuno è infallibile, e chi ha voti più alti costa di più.</p>
        <p>Lo stipendio pesa sul tetto ingaggi come quello di un giocatore e il contratto è <strong>bloccato per tutta la stagione</strong>. A fine stagione decidi se rinnovarlo o prenderne un altro: se non fai niente, se ne va. Puoi prenderne un altro anche a stagione in corso, ma lo stipendio del vecchio continua a pesare fino a fine stagione.</p>
        <p>Puoi <strong>mandarlo a cercare un giocatore</strong> del ruolo e dell’età che vuoi, fra quelli che potrebbero uscire nel mercato svincolati. Ci mette <strong>3 giornate</strong>: quando torna puoi ingaggiare il giocatore che ti porta, fino alle 21:30 del giorno dopo, oppure rifiutarlo e mandarlo all’asta. Poi puoi rimandarlo subito in giro.</p>
      </PopupSpiegazione>
      <section className="alerts-heading oss-testa">
        <div><p className="kicker">{league.nome} · Gestione</p><h1>Osservatore.</h1>
          <p>Ti dice chi può diventare un campione e ti trova gli svincolati.</p></div>
      </section>
      {errore && <p className="notice notice--error" role="alert">{errore}</p>}
      {esito && <p className="notice notice--success" role="status">{esito}</p>}

      {!dati ? <section className="season-state is-caricamento"><LoadingLogo compatto /><h2>Carico l’osservatore…</h2><span className="caricamento-barra" aria-hidden="true" /></section>
        : !dati.attivo ? <p className="season-empty">In questa lega l’osservatore non c’è.</p>
        : <>
          {mio && <section className="oss-mio">
            <p className="oss-etichetta">Il tuo osservatore</p>
            <div className="oss-mio__riga">
              <h2>{mio.nome}</h2>
              <b>{milioni(mio.ingaggio)}<small> a stagione</small></b>
            </div>
            <div className="oss-mio__voti">
              <Voto nome="Valutazione" voto={mio.valutazione} />
              <Voto nome="Ricerca" voto={mio.ricerca} />
            </div>
            <p className="oss-nota">Sul potenziale sbaglia {volte(10 - mio.valutazione)}, nella ricerca {volte(10 - mio.ricerca)}.</p>
            <p className="oss-nota">{!dati.offseason ? `Contratto bloccato fino a fine stagione.`
              : confermatoProssima ? <>Confermato per la <b>stagione {dati.stagione_contratto}</b>.</>
              : <>Il contratto scade adesso: <b>rinnovalo o scegline un altro</b>, altrimenti con la stagione nuova se ne va.</>}</p>
            {dati.contratti.length > 1 && <p className="oss-nota">Stipendi che pesano sulla stagione {dati.stagione_contratto}: {dati.contratti.map((c) => `${c.nome} ${milioni(c.ingaggio)}`).join(' + ')}.</p>}
            {!dati.offseason && !cambioAperto && <button type="button" className="oss-link" onClick={() => setCambioAperto(true)}>Prendi un altro osservatore</button>}
          </section>}

          {mostraElenco && <section className="oss-sezione">
            <h2>{!mio ? 'Scegli il tuo osservatore' : dati.offseason ? `Osservatore per la stagione ${dati.stagione_contratto}` : 'Prendi un altro osservatore'}</h2>
            {mio && !dati.offseason
              ? <p className="oss-nota oss-nota--blocco">Lo stipendio di {mio.nome} continua a pesare fino a fine stagione, e se è in giro la sua ricerca si perde.</p>
              : <p className="oss-nota">Lo stipendio pesa sul tetto ingaggi. Spazio libero adesso: <b>{milioni(Math.max(0, dati.capienza))}</b>.</p>}
            <ul className="oss-livelli">
              {dati.livelli.map((l) => {
                const attuale = mio?.livello === l.livello
                // In off-season quello attuale si rinnova; in stagione e' gia' il tuo.
                const rinnova = attuale && dati.offseason && !confermatoProssima
                return <li key={l.livello} className={attuale ? 'is-attuale' : ''}>
                  <div className="oss-livelli__nome"><strong>{l.nome}</strong><Voto nome="Valutazione" voto={l.valutazione} /><Voto nome="Ricerca" voto={l.ricerca} /></div>
                  <b className="oss-livelli__prezzo">{milioni(l.ingaggio)}<small>a stagione</small></b>
                  {attuale && !rinnova ? <span className="oss-livelli__tuo">{confermatoProssima ? 'Confermato' : 'Il tuo'}</span>
                    : conferma === l.livello
                      ? <div className="oss-conferma">
                        <button type="button" className="button button--primary" disabled={lavoro !== null}
                          onClick={() => void chiama(`livello-${l.livello}`, () => supabase.rpc('osservatore_ingaggia', { p_league_id: league.id, p_livello: l.livello }),
                            rinnova ? `${l.nome} resta con te anche la prossima stagione.` : `Hai ingaggiato ${l.nome}.`).then((ok) => { if (ok) setCambioAperto(false) })}>
                          {lavoro === `livello-${l.livello}` ? 'Firmo…' : 'Conferma'}</button>
                        <button type="button" className="button button--secondary" onClick={() => setConferma(null)}>Annulla</button>
                      </div>
                      : <button type="button" className="button button--secondary" disabled={lavoro !== null} onClick={() => setConferma(l.livello)}>{rinnova ? 'Rinnova' : 'Ingaggia'}</button>}
                </li>
              })}
            </ul>
            {mio && !dati.offseason && <button type="button" className="oss-link" onClick={() => setCambioAperto(false)}>Lascia stare, tengo {mio.nome}</button>}
            {confermatoProssima && (conferma === 'licenzia'
              ? <div className="oss-conferma"><span>Annulli la conferma? A fine contratto se ne va.</span>
                  <button type="button" className="button button--secondary" disabled={lavoro !== null}
                    onClick={() => void chiama('licenzia', () => supabase.rpc('osservatore_licenzia', { p_league_id: league.id }), 'Conferma annullata.')}>Annulla la conferma</button>
                  <button type="button" className="button button--secondary" onClick={() => setConferma(null)}>Indietro</button></div>
              : <button type="button" className="oss-link" onClick={() => setConferma('licenzia')}>Non voglio più un osservatore la prossima stagione</button>)}
          </section>}

          {inPrelazione && <section className="oss-sezione oss-trovato">
            <p className="oss-etichetta">L’osservatore è tornato</p>
            <div className="oss-trovato__giocatore">
              <span className={`role-pill role-pill--${macroRuolo(inPrelazione.posizioni ?? []).toLowerCase()}`}>{ruoloIt(inPrelazione.posizioni?.[0])}</span>
              <div><strong>{inPrelazione.nome}</strong><small>{inPrelazione.eta} anni · {ruoloEsteso(inPrelazione.posizioni?.[0])}</small></div>
              <b className="oss-trovato__ovr"><small>OVR</small>{inPrelazione.overall}</b>
            </div>
            {inPrelazione.posizioni?.[0] !== inPrelazione.ruolo && <p className="oss-nota">Avevi chiesto {ruoloEsteso(inPrelazione.ruolo)}: l’osservatore ha portato un {ruoloEsteso(inPrelazione.posizioni?.[0])}.</p>}
            {giudizioTrovato && <p className={`oss-trovato__giudizio oss-giudizio--${giudizioTrovato.giudizio}`}><strong>{GIUDIZIO_LABEL[giudizioTrovato.giudizio]}</strong><small>secondo il tuo osservatore</small></p>}
            <p className="oss-nota">Puoi ingaggiarlo fino a <b>{quando(inPrelazione.prelazione_fino!)}</b>, senza asta. Se lo rifiuti, o non decidi, va all’asta per tutti.</p>
            <div className="oss-conferma">
              <button type="button" className="button button--primary" disabled={lavoro !== null}
                onClick={() => void chiama('firma', () => supabase.rpc('osservatore_firma', { p_richiesta_id: inPrelazione.id }), `${inPrelazione.nome} è in rosa.`)}>
                {lavoro === 'firma' ? 'Firmo…' : `Ingaggia a ${milioni(inPrelazione.ingaggio ?? 0)}`}</button>
              <button type="button" className="button button--secondary" disabled={lavoro !== null}
                onClick={() => void chiama('lascia', () => supabase.rpc('osservatore_lascia', { p_richiesta_id: inPrelazione.id }), 'Rifiutato: va all’asta con la prossima estrazione delle 21:30.')}>Rifiuta, va all’asta</button>
            </div>
          </section>}

          <section className="oss-sezione">
            <h2>Mandalo a cercare un giocatore</h2>
            <p className="oss-nota">Cerca fra chi può uscire nel mercato svincolati: da 70 a 75 di overall, o under 21. Ci mette 3 giornate.</p>
            {inViaggio ? <div className="oss-viaggio">
              <p><b>È in giro</b> a cercarti un {ruoloEsteso(inViaggio.ruolo)} {FASCE.find((f) => f.id === inViaggio.fascia)?.nome.toLowerCase()}.</p>
              <p className="oss-nota">Torna dopo la <b>giornata {inViaggio.ritorno_giornata}</b>, con l’estrazione delle 21:30.</p>
            </div>
            : <div className={`oss-ricerca${bloccoRicerca ? ' is-bloccata' : ''}`}>
              <p className="oss-etichetta">Ruolo</p>
              <div className="oss-campo" role="group" aria-label="Ruolo">
                {RIGHE_RUOLI.map((riga) => <div key={riga.join()}>
                  {riga.map((r) => <button key={r} type="button" disabled={Boolean(bloccoRicerca)}
                    className={`oss-ruolo oss-ruolo--${macroRuolo([r]).toLowerCase()}${ruolo === r ? ' is-scelto' : ''}`}
                    aria-pressed={ruolo === r} onClick={() => setRuolo(r)}>{ruoloIt(r)}</button>)}
                </div>)}
              </div>
              <p className="oss-etichetta">Età</p>
              <div className="oss-fasce" role="group" aria-label="Fascia d'età">
                {FASCE.map((f) => <button key={f.id} type="button" disabled={Boolean(bloccoRicerca)}
                  className={fascia === f.id ? 'is-scelto' : ''} aria-pressed={fascia === f.id} onClick={() => setFascia(f.id)}>
                  <strong>{f.nome}</strong><small>{f.eta}</small></button>)}
              </div>
              {bloccoRicerca ? <p className="oss-nota oss-nota--blocco">{bloccoRicerca}</p>
                : <button type="button" className="button button--primary oss-manda" disabled={!ruolo || !fascia || lavoro !== null}
                    onClick={() => void chiama('cerca', () => supabase.rpc('osservatore_cerca', { p_league_id: league.id, p_ruolo: ruolo, p_fascia: fascia }), 'L’osservatore è partito: torna fra 3 giornate.').then((ok) => { if (ok) { setRuolo(null); setFascia(null) } })}>
                    {lavoro === 'cerca' ? 'Parte…' : ruolo && fascia ? `Cercami un ${ruoloEsteso(ruolo)} ${FASCE.find((f) => f.id === fascia)!.nome.toLowerCase()}` : 'Scegli ruolo ed età'}</button>}
            </div>}
          </section>

          <section className="oss-sezione">
            <h2>Cosa ti dice sul potenziale</h2>
            <ul className="oss-giudizi">
              {ORDINE_GIUDIZI.map((g) => <li key={g} className={`oss-giudizio--${g}`}><strong>{GIUDIZIO_LABEL[g]}</strong><small>{GIUDIZIO_FASCIA[g]}</small></li>)}
            </ul>
            <p className="oss-nota">Il giudizio compare nella scheda di ogni giocatore, tranne quelli del vivaio. Sullo stesso giocatore l’osservatore dice sempre la stessa cosa: se sbaglia, sbaglia di una categoria.</p>
          </section>

          {altre.length > 0 && <section className="oss-sezione">
            <h2>Ultime richieste</h2>
            <ul className="oss-storico">
              {altre.map((r) => <li key={r.id}>
                <span className={`role-pill role-pill--${macroRuolo(r.posizioni ?? [r.ruolo]).toLowerCase()}`}>{ruoloIt(r.posizioni?.[0] ?? r.ruolo)}</span>
                <span><strong>{r.nome ?? `Cercavi un ${ruoloEsteso(r.ruolo)}`}</strong><small>Partito alla giornata {r.giornata}{r.eta != null ? ` · ${r.eta} anni · ${r.overall} OVR` : ''}</small></span>
                <em>{r.stato === 'firmata' ? 'Ingaggiato' : r.stato === 'al_mercato' ? 'All’asta' : r.stato === 'scaduta' ? 'Non più libero'
                  : r.stato === 'vuota' ? 'A mani vuote' : r.stato === 'persa' ? 'Ricerca persa' : 'Va all’asta'}</em>
              </li>)}
            </ul>
          </section>}
        </>}
    </div>
  </main>
}
