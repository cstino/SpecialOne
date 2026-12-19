import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { PopupSpiegazione } from './PopupSpiegazione'
import { immagineStadio, nomeStadio } from '../lib/stadio'
import { media } from '../lib/media'

type Props = { membership: Membership; onNavigate: (view: GameView) => void }

type Ramo = 'vivaio' | 'training' | 'medico' | 'stadio'
type Risorse = {
  team_id: number
  punti_ricevuti: number
  livello_vivaio: number
  livello_training: number
  livello_medico: number
  livello_stadio: number
}
// Ogni voce e' l'effetto del ramo a un dato livello, cosi' come lo calcola
// private.effetti_ramo: la curva sta nel database, qui si legge soltanto.
type EffettiLivello = Record<string, number>
type Tabella = {
  punti_per_checkpoint: number
  punti_massimi: number
  livello_massimo: number
  rami: Record<Ramo, EffettiLivello[]>
}

const RAMI: readonly { id: Ramo; nome: string; descrizione: string; immagine: string }[] = [
  {
    id: 'vivaio',
    nome: 'Vivaio',
    descrizione: 'Quanti giovani puoi tenere in cantera e quanto vedi chiaramente il loro potenziale nel mercato UNDER.',
    immagine: '/risorse/vivaio.jpg',
  },
  {
    id: 'training',
    nome: 'Training',
    descrizione: 'Quanto in fretta crescono i tuoi giocatori e quanto tempo serve per riqualificarne uno su un altro ruolo.',
    immagine: '/risorse/training.jpg',
  },
  {
    id: 'medico',
    nome: 'Reparto medico',
    descrizione: 'Quanto resistono i tuoi giocatori agli infortuni, quanto spesso e quanto pesantemente si affaticano dopo le partite e quanto in fretta guariscono.',
    immagine: '/risorse/medico.jpg',
  },
  {
    id: 'stadio',
    nome: 'Stadio',
    descrizione: 'Più è grande, più il tuo pubblico può spingere la squadra nelle partite in casa. Ogni partita in casa porta DollarOne dai biglietti, e gli sponsor pagano di più.',
    immagine: '/stadio/stadio-0-2.webp',
  },
]

// Come si legge a schermo un effetto: etichetta e formato del valore. Le
// chiavi sono quelle prodotte da private.effetti_ramo.
const ETICHETTE: Record<string, { testo: string; formato: (v: number) => string }> = {
  slot: { testo: 'Slot vivaio', formato: (v) => `${v}` },
  ampiezza_range: {
    testo: 'Incertezza sul potenziale',
    formato: (v) => (v === 0 ? 'valore esatto' : `± ${Math.round(v / 2)} punti`),
  },
  moltiplicatore_crescita: { testo: 'Crescita giocatori', formato: (v) => `×${v.toFixed(2)}` },
  riduzione_tempi_ruolo_pct: { testo: 'Tempi cambio ruolo', formato: (v) => (v === 0 ? 'pieni' : `−${v}%`) },
  riduzione_infortuni_pct: { testo: 'Rischio infortuni', formato: (v) => (v === 0 ? 'pieno' : `−${v}%`) },
  riduzione_affaticamenti_pct: { testo: 'Affaticamenti', formato: (v) => (v === 0 ? 'pieni' : `−${v}% (più rari e più leggeri)`) },
  recupero_infortuni_pct: { testo: 'Guarigione', formato: (v) => (v === 0 ? 'tempi pieni' : `${v}% a giornata di rientrare prima`) },
  bonus_casa_massimo: { testo: 'Bonus casa massimo', formato: (v) => `+${v.toFixed(1).replace('.', ',')} di overall` },
  biglietti_partita: { testo: 'Biglietti a partita in casa', formato: (v) => (v === 0 ? 'nessuno' : `${v} DollarOne`) },
  premio_sponsor_pct: { testo: 'Premio degli sponsor', formato: (v) => (v === 0 ? 'pieno' : `+${v}%`) },
  calo_pubblico_pct: { testo: 'Pubblico dopo le sconfitte', formato: (v) => (v === 0 ? 'calo pieno' : `calo −${v}%`) },
}

// Il Gettone Risorse (LootOne): quanti ne ha l'allenatore e sotto quale livello ogni voce non puo' scendere adesso.
type Ridistribuzione = {
  attivo: boolean
  gettoni?: number
  minimi?: Record<Ramo, { livello: number; slot_impegnati?: number; arena?: string | null }>
}
type Bozza = Record<Ramo, number>

function Gettone({ lato = 18 }: { lato?: number }) {
  return <img className="risorse-gettone" src={media('/lootone/gettone-risorse.webp')} width={lato} height={lato} alt="" />
}

function livelloDi(risorse: Risorse, ramo: Ramo) {
  return ramo === 'vivaio' ? risorse.livello_vivaio
    : ramo === 'training' ? risorse.livello_training
    : ramo === 'stadio' ? risorse.livello_stadio
    : risorse.livello_medico
}

export function Risorse({ membership, onNavigate }: Props) {
  const league = membership.league!
  // Lo stadio compare da quando la lega lo accende (Season 3).
  const rami = league.stadio_attivo ? RAMI : RAMI.filter((ramo) => ramo.id !== 'stadio')
  const [risorse, setRisorse] = useState<Risorse | null>(null)
  const [tabella, setTabella] = useState<Tabella | null>(null)
  const [caricamento, setCaricamento] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  const [ramoInCorso, setRamoInCorso] = useState<Ramo | null>(null)
  const [ridi, setRidi] = useState<Ridistribuzione | null>(null)
  // la ridistribuzione in corso: i livelli nuovi che l'allenatore sta componendo (null = pagina normale)
  const [bozza, setBozza] = useState<Bozza | null>(null)
  const [invio, setInvio] = useState(false)
  // Prossima giornata di sblocco: stessa scansione a quarti di
  // assegna_punti_abilita (docs in 20260901000000), calcolata qui sulle
  // giornate vere della stagione (season.giornate_totali, non
  // league.giornate_totali: quella cambia anche per stagioni concluse se
  // l'admin aggiunge squadre dopo, vedi useSeasonData).
  const [prossimoSblocco, setProssimoSblocco] = useState<number | null>(null)

  const carica = useCallback(async () => {
    const [statoResult, tabellaResult, seasonResult, ridiResult] = await Promise.all([
      supabase.from('team_risorse')
        .select('team_id, punti_ricevuti, livello_vivaio, livello_training, livello_medico, livello_stadio')
        .eq('team_id', membership.id).maybeSingle(),
      supabase.rpc('tabella_risorse', { p_league_id: league.id }),
      supabase.from('seasons').select('id, giornate_totali').eq('league_id', league.id).eq('numero', league.stagione_corrente).maybeSingle(),
      supabase.rpc('ridistribuzione_stato', { p_team_id: membership.id }),
    ])
    // il gettone c'e' solo dove LootOne e' aperto: se la risposta manca la pagina resta quella di sempre
    setRidi(ridiResult.error ? null : (ridiResult.data as Ridistribuzione))
    if (statoResult.error) { setErrore(statoResult.error.message); setCaricamento(false); return }
    if (tabellaResult.error) { setErrore(tabellaResult.error.message); setCaricamento(false); return }
    // Una squadra creata prima di questa funzionalita' puo' non avere ancora
    // la riga: si mostra come "tutto a zero" invece che come errore, la riga
    // vera nasce al primo punto assegnato o alla prima spesa.
    setRisorse((statoResult.data as Risorse | null) ?? {
      team_id: membership.id, punti_ricevuti: 0,
      livello_vivaio: 0, livello_training: 0, livello_medico: 0, livello_stadio: 0,
    })
    setTabella(tabellaResult.data as Tabella)

    const stagione = seasonResult.data as { id: number; giornate_totali: number } | null
    if (stagione) {
      const { data: checkpoints } = await supabase.from('season_punti_checkpoints')
        .select('checkpoint').eq('season_id', stagione.id)
      const applicati = new Set((checkpoints ?? []).map((c) => c.checkpoint as number))
      const prossimo = [1, 2, 3, 4].find((step) => !applicati.has(step))
      setProssimoSblocco(prossimo ? Math.ceil(stagione.giornate_totali * prossimo / 4) : null)
    } else {
      setProssimoSblocco(null)
    }
    setCaricamento(false)
  }, [membership.id, league.id, league.stagione_corrente])

  useEffect(() => { void carica() }, [carica])

  async function spendi(ramo: Ramo) {
    setRamoInCorso(ramo); setErrore(null)
    const { data, error } = await supabase.rpc('spendi_punto_abilita', {
      p_team_id: membership.id,
      p_ramo: ramo,
    })
    setRamoInCorso(null)
    if (error) { setErrore(error.message); return }
    setRisorse(data as Risorse)
  }

  async function ridistribuisci() {
    if (!bozza) return
    setInvio(true); setErrore(null)
    const { data, error } = await supabase.rpc('ridistribuisci_risorse', {
      p_team_id: membership.id, p_vivaio: bozza.vivaio, p_training: bozza.training, p_medico: bozza.medico, p_stadio: bozza.stadio,
    })
    setInvio(false)
    if (error) { setErrore(error.message); return }
    setRisorse(data as Risorse); setBozza(null)
    setRidi((r) => (r ? { ...r, gettoni: Math.max(0, (r.gettoni ?? 1) - 1) } : r))
  }

  if (caricamento || !risorse || !tabella) {
    return <main className="app-shell season-shell">
      <GameNav league={league} active="risorse" onNavigate={onNavigate} />
      <div className="season-page season-page--narrow"><p className="season-empty">Carico le risorse…</p></div>
    </main>
  }

  const spesi = risorse.livello_vivaio + risorse.livello_training + risorse.livello_medico + (risorse.livello_stadio ?? 0)
  const disponibili = risorse.punti_ricevuti - spesi
  const esauriti = risorse.punti_ricevuti >= tabella.punti_massimi
  const gettoni = ridi?.attivo ? ridi.gettoni ?? 0 : 0
  const minimoDi = (ramo: Ramo) => ridi?.minimi?.[ramo]?.livello ?? 0
  const liberi = bozza ? risorse.punti_ricevuti - rami.reduce((n, r) => n + bozza[r.id], 0) : 0
  const cambiata = bozza ? rami.some((r) => bozza[r.id] !== livelloDi(risorse, r.id)) : false
  const apriBozza = () => { setErrore(null); setBozza({ vivaio: risorse.livello_vivaio, training: risorse.livello_training, medico: risorse.livello_medico, stadio: risorse.livello_stadio ?? 0 }) }
  const sposta = (ramo: Ramo, d: number) => setBozza((b) => (b ? { ...b, [ramo]: b[ramo] + d } : b))
  // perche' una voce non scende oltre: lo dice il database, qui lo si racconta
  const motivo = (ramo: Ramo) => {
    const m = ridi?.minimi?.[ramo]
    if (!m || m.livello <= 0) return null
    if (ramo === 'vivaio') return `Non sotto il livello ${m.livello}: hai ${m.slot_impegnati} slot occupati. Prima promuovi o cedi un giovane.`
    if (ramo === 'stadio') return `Non sotto il livello ${m.livello}: serve all’arena «${m.arena}» che stai usando. Prima cambia arena.`
    return null
  }

  return <main className="app-shell season-shell">
    <GameNav league={league} active="risorse" onNavigate={onNavigate} />
    <header className="topbar season-topbar">
      <div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div>
      <span>Risorse</span>
    </header>

    <div className="season-page season-page--narrow risorse-page">
      <PopupSpiegazione userId={membership.user_id} hintKey="gestione-risorse-v2" titolo="Come funziona Gestione risorse">
        <p>
          Ogni quarto di stagione ricevi {tabella.punti_per_checkpoint} punti abilità, fino a un
          massimo di {tabella.punti_massimi} in tutta la vita della lega. I rami hanno{' '}
          {tabella.livello_massimo} livelli ciascuno, {tabella.livello_massimo * rami.length} in
          totale: non potrai mai riempirli tutti, quindi la scelta conta.
        </p>
        <p>I punti investiti restano dove li metti: per ridistribuirli serve un Gettone Risorse, che si trova nei PallOni Special.</p>
      </PopupSpiegazione>
      <section className="season-title-row">
        <div>
          <p className="kicker">{league.nome}</p>
          <h1>Gestione risorse.</h1>
        </div>
        <div className="risorse-punti">
          <strong>{disponibili}</strong>
          <span>{disponibili === 1 ? 'punto da spendere' : 'punti da spendere'}</span>
          <small>{risorse.punti_ricevuti} / {tabella.punti_massimi} ricevuti{esauriti ? ' · esauriti' : ''}</small>
          {!esauriti && prossimoSblocco != null && <small>Prossimo sblocco: giornata {prossimoSblocco}</small>}
        </div>
      </section>

      {ridi?.attivo && !bozza && <section className="risorse-ridi">
        <Gettone lato={34} />
        <div>
          <b>Gettone Risorse{gettoni > 1 ? ` × ${gettoni}` : ''}</b>
          <span>{gettoni > 0 ? 'Ridistribuisci da capo tutti i punti fra le voci. Si consuma quando confermi.' : 'Non ne hai. Si trova nei PallOni Special.'}</span>
        </div>
        {gettoni > 0 && <button type="button" className="button button--primary" disabled={spesi <= 0} onClick={apriBozza}>Ridistribuisci</button>}
      </section>}

      {bozza && <section className="risorse-ridi is-aperta">
        <div className="risorse-ridi__liberi"><strong>{liberi}</strong><span>{liberi === 1 ? 'punto libero' : 'punti liberi'}</span></div>
        <div>
          <b>Stai ridistribuendo i punti</b>
          <span>Togli e metti con − e +. Finché non confermi non cambia niente e il gettone resta tuo.</span>
        </div>
        <div className="risorse-ridi__tasti">
          <button type="button" className="button" disabled={invio} onClick={() => { setBozza(null); setErrore(null) }}>Annulla</button>
          <button type="button" className="button button--primary" disabled={invio || !cambiata || liberi < 0} onClick={() => void ridistribuisci()}>
            <Gettone />{invio ? 'Confermo…' : 'Usa il gettone'}
          </button>
        </div>
      </section>}

      {errore && <p className="notice notice--error">{errore}</p>}

      <div className="risorse-rami">
        {rami.map((ramo) => {
          const attuale = livelloDi(risorse, ramo.id)
          const livello = bozza ? bozza[ramo.id] : attuale
          const scala = tabella.rami[ramo.id]
          // in ridistribuzione si confronta com'e' adesso con come diventerebbe
          const ora = scala[bozza ? attuale : livello]
          const dopo = bozza ? (livello !== attuale ? scala[livello] : null) : livello < tabella.livello_massimo ? scala[livello + 1] : null
          const minimo = minimoDi(ramo.id)
          const alMassimo = livello >= tabella.livello_massimo
          const chiavi = Object.keys(ora).filter((chiave) => chiave !== 'livello')
          // Lo stadio cambia foto con la grandezza e porta il nome scelto nella pagina Club.
          const immagine = ramo.id === 'stadio' ? immagineStadio(livello) : ramo.immagine
          const titolo = ramo.id === 'stadio' ? nomeStadio(membership) : ramo.nome
          return (
            <article className="risorse-ramo" key={ramo.id}>
              <div className="risorse-ramo__foto" style={{ backgroundImage: `url(${immagine})` }} role="img" aria-label={titolo} />

              <div className="risorse-ramo__corpo">
                <header>
                  <h2>{titolo}{ramo.id === 'stadio' && <small className="risorse-ramo__tipo">Stadio</small>}</h2>
                  <b className={alMassimo ? 'is-massimo' : ''}>{livello}<i>/{tabella.livello_massimo}</i></b>
                </header>

                <div className="risorse-scala" role="img" aria-label={`Livello ${livello} su ${tabella.livello_massimo}`}>
                  {Array.from({ length: tabella.livello_massimo }, (_, i) => (
                    <span className={i < livello ? 'is-attivo' : ''} key={i} />
                  ))}
                </div>

                <p className="risorse-ramo__descrizione">{ramo.descrizione}</p>

                <dl className="risorse-effetti">
                  {chiavi.map((chiave) => {
                    const etichetta = ETICHETTE[chiave]
                    if (!etichetta) return null
                    const valoreOra = etichetta.formato(ora[chiave])
                    const valoreDopo = dopo ? etichetta.formato(dopo[chiave]) : null
                    const migliora = valoreDopo !== null && valoreDopo !== valoreOra
                    return (
                      <div key={chiave}>
                        <dt>{etichetta.testo}</dt>
                        <dd>
                          <strong>{valoreOra}</strong>
                          {migliora && <em className={bozza && livello < attuale ? 'is-meno' : undefined}>→ {valoreDopo}</em>}
                        </dd>
                      </div>
                    )
                  })}
                </dl>

                {bozza && <>
                  <div className="risorse-passo">
                    <button type="button" aria-label={`Togli un punto a ${titolo}`} disabled={invio || livello <= minimo} onClick={() => sposta(ramo.id, -1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" /></svg></button>
                    <span><b>{livello}</b>{livello !== attuale && <i>{livello > attuale ? `+${livello - attuale}` : `−${attuale - livello}`}</i>}</span>
                    <button type="button" aria-label={`Metti un punto su ${titolo}`} disabled={invio || alMassimo || liberi <= 0} onClick={() => sposta(ramo.id, 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M12 6v12" /></svg></button>
                  </div>
                  {livello <= minimo && motivo(ramo.id) && <p className="risorse-blocco">{motivo(ramo.id)}</p>}
                </>}
                {!bozza && <button
                  className="button button--primary"
                  type="button"
                  disabled={alMassimo || disponibili <= 0 || ramoInCorso !== null}
                  onClick={() => void spendi(ramo.id)}
                >
                  {ramoInCorso === ramo.id ? 'Assegno…'
                    : alMassimo ? 'Al massimo'
                    : disponibili <= 0 ? 'Nessun punto'
                    : `Investi 1 punto → livello ${livello + 1}`}
                </button>}
              </div>
            </article>
          )
        })}
      </div>

      <p className="risorse-nota">
        {esauriti
          ? 'Hai già ricevuto tutti i punti che la lega distribuisce: quelli che hai adesso sono definitivi.'
          : 'I prossimi punti arrivano al quarto di stagione successivo.'}
      </p>
    </div>
  </main>
}
