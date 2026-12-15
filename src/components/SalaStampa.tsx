import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'

// Conferenze stampa post partita (docs/decisioni-conferenze-stampa.md, fase 1).
// Le domande della propria ultima partita, una risposta per domanda; la
// valutazione e l'effetto sul morale arrivano dalla Edge Function.

type Domanda = {
  id: number
  fixture_id?: number | null
  // Le domande 'pre' (prima della partita) non hanno ancora un risultato: match_id nullo.
  // 'dichiarazione': la dichiarazione spontanea dell'allenatore (una a giornata, dal 15/12/2026), senza domanda
  tipo: 'pre' | 'dopo' | 'dichiarazione'
  match_id: number | null
  ordine: number
  giornalista: string
  domanda: string
  scade_il: string
  risposta: string | null
  voto: number | null
  reazione: string | null
  effetto_morale: number | null
  effetto_pubblico: number | null
  reazione_pubblico: string | null
  valutazione: { rivalita?: Array<{ nome: string; delta: number; grado: number }> } | null
}

const MAX = 1200

function giudizio(voto: number) {
  if (voto >= 1) return { testo: 'Conferenza da leader', tono: 'ottima' }
  if (voto >= 0.5) return { testo: 'Parole convincenti', tono: 'buona' }
  if (voto > -0.5) return { testo: 'Risposta di routine', tono: 'neutra' }
  if (voto > -2) return { testo: 'Parole poco convincenti', tono: 'scarsa' }
  return { testo: 'Conferenza da dimenticare', tono: 'pessima' }
}

const numero = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')}`

async function messaggioErrore(errore: unknown) {
  const contesto = (errore as { context?: Response })?.context
  try { const corpo = await contesto?.json(); if (corpo?.errore) return String(corpo.errore) } catch { /* corpo non JSON */ }
  return 'La sala stampa non risponde, riprova tra poco.'
}

export function SalaStampa({ teamId, revealedMatchIds, senzaTitolo = false, quandoVuota = null }: { teamId: number; revealedMatchIds: Set<number>; senzaTitolo?: boolean; quandoVuota?: ReactNode }) {
  const [domande, setDomande] = useState<Domanda[]>([])
  const [bozze, setBozze] = useState<Record<number, string>>({})
  const [invio, setInvio] = useState<number | null>(null)
  const [errori, setErrori] = useState<Record<number, string>>({})
  // Card che si aprono: chiuse si vede l'inizio della domanda e lo stato; aperte domanda intera e risposta.
  const [aperte, setAperte] = useState<Record<number, boolean>>({})
  // La dichiarazione spontanea: una per la prossima partita in programma (undefined = ancora da leggere)
  const [prossima, setProssima] = useState<number | null | undefined>(undefined)
  const [dichiarazione, setDichiarazione] = useState('')
  const [invioDich, setInvioDich] = useState(false)
  const [erroreDich, setErroreDich] = useState('')

  const carica = useCallback(async () => {
    const tre = new Date(Date.now() - 3 * 86_400_000).toISOString()
    const { data } = await supabase.from('conferenze_domande')
      .select('id, tipo, fixture_id, match_id, ordine, giornalista, domanda, scade_il, risposta, voto, reazione, effetto_morale, effetto_pubblico, reazione_pubblico, valutazione')
      .eq('team_id', teamId).gte('creata_il', tre)
      .order('ordine')
    const { data: fx } = await supabase.from('fixtures').select('id')
      .eq('stato', 'programmata').or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
      .order('data_sim', { ascending: true }).limit(1)
    setDomande((data ?? []) as Domanda[])
    setProssima((fx?.[0]?.id as number | undefined) ?? null)
  }, [teamId])

  useEffect(() => { void carica() }, [carica])
  // Una risposta inviata aspetta il giudizio della sala stampa (lo calcola un'AI, puo' metterci qualche secondo): finche'
  // non arriva si ricontrolla da soli, cosi' la card non resta su "sta ascoltando" se la pagina si e' ricaricata o il
  // telefono ha messo in pausa la richiesta. Dopo 5 minuti senza giudizio il server libera la risposta.
  const inAttesa = domande.some((d) => d.risposta && d.voto == null)
  useEffect(() => {
    if (!inAttesa) return
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void carica() }, 4000)
    return () => window.clearInterval(t)
  }, [inAttesa, carica])

  // DOPO la partita: solo l'ultima partita con domande, le conferenze vecchie non servono qui.
  const dopo = domande.filter((d) => d.tipo === 'dopo').sort((a, b) => (b.match_id ?? 0) - (a.match_id ?? 0) || a.ordine - b.ordine)
  const ultimaPartita = dopo[0]?.match_id ?? null
  const correnti = dopo.filter((d) => d.match_id === ultimaPartita)
  // PRIMA della partita: la domanda di stasera, finche' e' aperta e per un'ora dopo la chiusura (si vede il giudizio).
  const pre = domande.filter((d) => d.tipo === 'pre' && Date.now() < new Date(d.scade_il).getTime() + 3_600_000)
    .sort((a, b) => (b.fixture_id ?? 0) - (a.fixture_id ?? 0)).slice(0, 2)
  const miaDichiarazione = domande.find((d) => d.tipo === 'dichiarazione' && d.fixture_id === prossima) ?? null
  if (prossima === undefined) return null
  const vista = ultimaPartita != null && revealedMatchIds.has(ultimaPartita)
  // La domanda prima della partita aspetta che si sia risposto a quelle della partita passata (ancora aperte).
  const arretrate = correnti.some((d) => !d.risposta && new Date(d.scade_il).getTime() > Date.now())

  async function dichiara() {
    const testo = dichiarazione.trim()
    if (!testo) return
    setInvioDich(true)
    setErroreDich('')
    const { error } = await supabase.functions.invoke('conferenza-stampa', { body: { azione: 'dichiara', team_id: teamId, risposta: testo } })
    if (error) setErroreDich(await messaggioErrore(error))
    else setDichiarazione('')
    setInvioDich(false)
    await carica()
  }

  async function rispondi(d: Domanda) {
    const testo = (bozze[d.id] ?? '').trim()
    if (!testo) return
    setInvio(d.id)
    setErrori((e) => ({ ...e, [d.id]: '' }))
    const { error } = await supabase.functions.invoke('conferenza-stampa', { body: { azione: 'rispondi', domanda_id: d.id, risposta: testo } })
    if (error) {
      const msg = await messaggioErrore(error)
      setErrori((e) => ({ ...e, [d.id]: msg }))
    }
    setInvio(null)
    await carica()
  }

  const voce = (d: Domanda) => {
          const scaduta = new Date(d.scade_il).getTime() < Date.now()
          const g = d.voto != null ? giudizio(Number(d.voto)) : null
          const bozza = bozze[d.id] ?? ''
          // Da rispondere: azzurro elettrico. Risposta data: neutra con la spunta verde. Chiusa senza risposta: grigia.
          const daRispondere = !d.risposta && !scaduta
          const bloccata = daRispondere && d.tipo === 'pre' && arretrate
          const stato = d.risposta ? 'risposta' : scaduta ? 'scaduta' : 'aperta'
          const aperta = aperte[d.id] ?? false
          return <article className={`stampa__voce stampa-card stampa-card--${stato}${aperta ? ' is-aperta' : ''}`} key={d.id}>
            <button type="button" className="stampa-card__testa" aria-expanded={aperta} onClick={() => setAperte((a) => ({ ...a, [d.id]: !aperta }))}>
              <span className="stampa-card__icona" aria-hidden="true">{d.risposta ? '✓' : scaduta ? '–' : <Microfono />}</span>
              <span className="stampa-card__corpo">
                <span className="stampa-card__riga">
                  <b>{d.giornalista}</b>
                  {d.ordine === 3 && <span className="stampa__replica">Diritto di replica</span>}
                  <em>{d.risposta ? 'Risposta data' : scaduta ? 'Chiusa' : bloccata ? 'In attesa' : 'Da rispondere'}</em>
                </span>
                <span className="stampa-card__anteprima">{d.tipo === 'dichiarazione' ? d.risposta : d.domanda}</span>
              </span>
              <span className="stampa-card__freccia" aria-hidden="true">›</span>
            </button>
            {aperta && <div className="stampa-card__dettaglio">
            {d.tipo !== 'dichiarazione' && <p className="stampa__domanda">{d.domanda}</p>}
            {d.risposta
              ? <>
                <blockquote className="stampa__risposta">{d.risposta}</blockquote>
                {g && <div className={`stampa__esito is-${g.tono}`}>
                  <strong>{g.testo}</strong>
                  {d.reazione && <span>{d.reazione}</span>}
                  {d.effetto_morale != null && <em>Morale della rosa {numero(Number(d.effetto_morale))}</em>}
                  {d.effetto_pubblico != null && <em>Pubblico {numero(Number(d.effetto_pubblico))}</em>}
                  {(d.valutazione?.rivalita ?? []).map((r) => <em key={r.nome}>Rivalità con {r.nome} {r.delta > 0 ? '+' : '−'}{Math.abs(r.delta)}</em>)}
                </div>}
                {g && d.reazione_pubblico && <p className={`stampa__tifoso${Number(d.effetto_pubblico ?? 0) < 0 ? ' is-protesta' : ''}`}><b>Dai tifosi</b>{d.reazione_pubblico}</p>}
                {!g && <p className="stampa__attesa">{d.tipo === 'dichiarazione' ? 'La stampa sta raccogliendo le tue parole…' : 'La sala stampa sta ascoltando…'}</p>}
              </>
              : scaduta
                ? <p className="stampa__nocomment">Nessuna risposta: «no comment».</p>
                : d.tipo === 'pre' && arretrate
                  ? <p className="stampa__attesa">Prima rispondi alle domande sulla partita di ieri sera{vista ? '' : ' (guarda prima il risultato)'}: poi potrai rispondere a questa.</p>
                : <div className="stampa__form">
                  <textarea
                    value={bozza}
                    maxLength={MAX}
                    rows={3}
                    placeholder="Rispondi al giornalista…"
                    disabled={invio === d.id}
                    onChange={(e) => setBozze((b) => ({ ...b, [d.id]: e.target.value }))}
                  />
                  <div className="stampa__azioni">
                    <span>{bozza.length}/{MAX}</span>
                    <button className="overview-cta-button" type="button" disabled={!bozza.trim() || invio !== null} onClick={() => void rispondi(d)}>
                      {invio === d.id ? 'La sala ascolta…' : 'Rispondi'}
                    </button>
                  </div>
                  <p className="stampa__suggerimento">Puoi parlare di qualsiasi squadra della lega, anche una che non affronti: schernirla o attaccarla fa salire la rivalità (e il pubblico), elogiarla la fa scendere.</p>
                  {errori[d.id] && <p className="stampa__errore" role="alert">{errori[d.id]}</p>}
                </div>}
            </div>}
          </article>
  }

  return <section className="dash-sezione">
    {!senzaTitolo && <header className="dash-testa"><h2 className="dash-linguetta">Sala stampa</h2></header>}
    {pre.length > 0 && <div className="dash-card stampa">
      <h3 className="stampa__sezione">Prima della partita</h3>
      {pre.map(voce)}
    </div>}
    {correnti.length > 0 && <div className="dash-card stampa">
      {pre.length > 0 && <h3 className="stampa__sezione">Dopo la partita</h3>}
      {!vista
        ? <p className="stampa__attesa">I giornalisti ti aspettano dopo la partita: guardala prima, poi passa in sala stampa.</p>
        : correnti.map(voce)}
    </div>}
    {!pre.length && !correnti.length && quandoVuota}
    <div className="dash-card stampa">
      <h3 className="stampa__sezione">Dichiarazione spontanea</h3>
      {miaDichiarazione
        ? voce(miaDichiarazione)
        : prossima == null
          ? <p className="stampa__attesa">Nessuna partita in programma: potrai parlare alla stampa con la prossima giornata.</p>
          : <div className="stampa__form">
            <p className="stampa__suggerimento">Una a giornata, quando vuoi: parla della squadra, di un giocatore, dei tifosi o di un avversario. Conta come una risposta in conferenza, nel bene e nel male.</p>
            <textarea
              value={dichiarazione}
              maxLength={MAX}
              rows={3}
              placeholder="Cosa vuoi dire alla stampa?"
              disabled={invioDich}
              onChange={(e) => setDichiarazione(e.target.value)}
            />
            <div className="stampa__azioni">
              <span>{dichiarazione.length}/{MAX}</span>
              <button className="overview-cta-button" type="button" disabled={!dichiarazione.trim() || invioDich} onClick={() => void dichiara()}>
                {invioDich ? 'La stampa ascolta…' : 'Rilascia'}
              </button>
            </div>
            {erroreDich && <p className="stampa__errore" role="alert">{erroreDich}</p>}
          </div>}
    </div>
  </section>
}

function Microfono() {
  return <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
    <rect x="5.5" y="1.8" width="5" height="8" rx="2.5" /><path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5v2" />
  </svg>
}
