import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { League, Membership } from '../types'
import { GameNav, type GameView } from './GameNav'
import { TeamLabel } from './SeasonUI'
import { useSeasonData } from '../lib/useSeasonData'

// Partita live (Season 4, per ora solo nelle leghe con leagues.partita_live). L'elenco delle partite che si
// possono guardare e, scelta una, la diretta: e' una pagina a se' (live.html) dentro una cornice, cosi' il suo
// campo e i suoi stili non si mescolano con quelli dell'app.

type Props = { membership: Membership; onNavigate: (view: GameView) => void }
type Voce = { fixture_id: number; giornata: number; casa: number; ospite: number; inizio: string; stato: 'attesa' | 'in_corso' | 'finita'; gol: [number, number] | null }

const ora = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })

export function PaginaPartitaLive({ membership, onNavigate }: Props) {
  const league = membership.league as League
  const dati = useSeasonData(membership)
  const [voci, setVoci] = useState<Voce[] | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [aperta, setAperta] = useState<number | null>(null)

  useEffect(() => {
    let vivo = true
    const carica = async () => {
      const { data, error } = await supabase.rpc('partita_live_elenco', { p_league_id: league.id })
      if (!vivo) return
      if (error) setErrore(error.message); else { setErrore(null); setVoci((data ?? []) as Voce[]) }
    }
    void carica()
    // lo stato cambia da solo (attesa, in corso, finita): si rilegge ogni mezzo minuto, ma non mentre si guarda
    const giro = window.setInterval(() => { if (aperta == null) void carica() }, 30000)
    return () => { vivo = false; window.clearInterval(giro) }
  }, [league.id, aperta])

  if (aperta != null) {
    return <div className="live-cornice">
      <button type="button" className="live-cornice__esci" onClick={() => setAperta(null)}>Esci dalla diretta</button>
      <iframe title="Partita live" src={`/live.html?fixture=${aperta}`} allow="autoplay" />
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
          <div className="live-elenco__piede">
            <span className={`live-elenco__stato is-${v.stato}`}>{v.stato === 'in_corso' ? 'In corso' : v.stato === 'attesa' ? `Alle ${ora(v.inizio)}` : `Finita · ${ora(v.inizio)}`}</span>
            <button type="button" onClick={() => setAperta(v.fixture_id)}>{v.stato === 'finita' ? 'Rivedi il finale' : v.stato === 'attesa' ? 'Entra' : 'Guarda'}</button>
          </div>
        </li>)}
      </ul>}
    </div>
  </main>
}
