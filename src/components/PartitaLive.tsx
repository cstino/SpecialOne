import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { TeamLabel } from './SeasonUI'
import { useSeasonData } from '../lib/useSeasonData'

// Partita live (Season 4, per ora solo nelle leghe con leagues.partita_live). L'elenco delle partite che si
// possono guardare e, scelta una, la diretta: e' una pagina a se' (live.html) dentro una cornice, cosi' il suo
// campo e i suoi stili non si mescolano con quelli dell'app.

// onCronaca e onStatistiche aprono la cronaca veloce e il dettaglio della partita ufficiale (quelli di sempre)
type Props = { membership: Membership; onNavigate: (view: GameView) => void; onCronaca: (matchId: number) => void; onStatistiche: (matchId: number) => void }
type Voce = { fixture_id: number; giornata: number; casa: number; ospite: number; inizio: string; stato: 'attesa' | 'in_corso' | 'finita'; gol: [number, number] | null }

const ora = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })

export function PaginaPartitaLive({ membership, onNavigate, onCronaca, onStatistiche }: Props) {
  const league = membership.league as League
  const dati = useSeasonData(membership)
  const [voci, setVoci] = useState<Voce[] | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [aperta, setAperta] = useState<number | null>(null)
  // una partita finita si rivede dall'intro, senza comandi
  const [rivedi, setRivedi] = useState(false)
  // la partita ufficiale di ogni live finita (fixture -> match): c'e' da qualche minuto dopo il fischio finale
  const [partite, setPartite] = useState<Map<number, number>>(new Map())

  useEffect(() => {
    let vivo = true
    const carica = async () => {
      const { data, error } = await supabase.rpc('partita_live_elenco', { p_league_id: league.id })
      if (!vivo) return
      if (error) { setErrore(error.message); return }
      setErrore(null); setVoci((data ?? []) as Voce[])
      const finite = ((data ?? []) as Voce[]).filter((v) => v.stato === 'finita').map((v) => v.fixture_id)
      if (!finite.length) return
      const { data: righe } = await supabase.from('matches').select('id, fixture_id').in('fixture_id', finite)
      if (vivo) setPartite(new Map(((righe ?? []) as Array<{ id: number; fixture_id: number }>).map((r) => [r.fixture_id, r.id])))
    }
    void carica()
    // lo stato cambia da solo (attesa, in corso, finita): si rilegge ogni mezzo minuto, ma non mentre si guarda
    const giro = window.setInterval(() => { if (aperta == null) void carica() }, 30000)
    return () => { vivo = false; window.clearInterval(giro) }
  }, [league.id, aperta])

  if (aperta != null) {
    return <div className="live-cornice">
      <button type="button" className="live-cornice__esci" onClick={() => setAperta(null)}>{rivedi ? 'Esci dal replay' : 'Esci dalla diretta'}</button>
      <iframe title="Partita live" src={`/live.html?fixture=${aperta}${rivedi ? '&rivedi=1' : ''}`} allow="autoplay" />
    </div>
  }

  const mia = (v: Voce) => v.casa === membership.id || v.ospite === membership.id
  const ordinate = voci ? [...voci].sort((a, b) => Number(mia(b)) - Number(mia(a))) : null

  return <main className="app-shell season-shell">
    <GameNav league={league} active="live" onNavigate={onNavigate} />
    <header className="topbar season-topbar">
      <div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div>
      <span>Partita live</span>
    </header>
    <div className="season-page season-page--narrow live-pagina">
      <p className="live-pagina__nota">In prova. Queste partite si giocano col motore nuovo, in parallelo: il risultato che conta resta quello della giornata.</p>
      {errore && <p className="form-error">{errore}</p>}
      {!errore && ordinate == null && <p className="live-pagina__vuoto">Carico le partite…</p>}
      {ordinate && ordinate.length === 0 && <p className="live-pagina__vuoto">Nessuna partita in diretta nelle ultime 24 ore. Le prossime compaiono qui poco prima del calcio d’inizio.</p>}
      {ordinate && ordinate.length > 0 && <ul className="live-elenco">
        {ordinate.map((v) => <li key={v.fixture_id} className={mia(v) ? 'is-mia' : ''}>
          <div className="live-elenco__squadre">
            <TeamLabel team={dati.teamById.get(v.casa)} imageUrl={dati.crestUrlByTeamId.get(v.casa)} />
            <span className="live-elenco__ris">{v.gol ? `${v.gol[0]} – ${v.gol[1]}` : 'contro'}</span>
            <TeamLabel team={dati.teamById.get(v.ospite)} imageUrl={dati.crestUrlByTeamId.get(v.ospite)} />
          </div>
          {v.stato !== 'finita' ? <div className="live-elenco__piede">
            <span className={`live-elenco__stato is-${v.stato}`}>{v.stato === 'in_corso' ? 'In corso' : `Alle ${ora(v.inizio)}`}</span>
            <button type="button" onClick={() => { setRivedi(false); setAperta(v.fixture_id) }}>{v.stato === 'attesa' ? 'Entra' : 'Guarda'}</button>
          </div> : <>
            {/* a partita finita si sceglie come riviverla: la live intera dall'intro, la cronaca veloce o i numeri */}
            <span className="live-elenco__stato is-finita">Finita · {ora(v.inizio)}</span>
            <div className="live-elenco__scelte">
              <button type="button" onClick={() => { setRivedi(true); setAperta(v.fixture_id) }}><b>Live completa</b><small>Dall’intro, senza comandi</small></button>
              <button type="button" disabled={!partite.has(v.fixture_id)} onClick={() => onCronaca(partite.get(v.fixture_id)!)}><b>Cronaca veloce</b><small>{partite.has(v.fixture_id) ? 'I momenti che contano' : 'Tra qualche minuto'}</small></button>
              <button type="button" disabled={!partite.has(v.fixture_id)} onClick={() => onStatistiche(partite.get(v.fixture_id)!)}><b>Statistiche</b><small>{partite.has(v.fixture_id) ? 'Tabellino e pagelle' : 'Tra qualche minuto'}</small></button>
            </div>
          </>}
        </li>)}
      </ul>}
    </div>
  </main>
}
