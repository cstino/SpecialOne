import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { cognome } from '../lib/nomi'
import { ruoloIt } from '../lib/ruoli'
import { PIAZZATI, votoPiazzato, type Battitori as Scelte, type Piazzato } from '../lib/battitori'

// La scheda «Piazzati» della Formazione (Season 4, partita live): chi batte punizioni, angoli e rigori. Di suo sceglie
// il gioco, prendendo il migliore fra chi e' in campo; l'allenatore puo' indicare un altro. La scelta e' della
// squadra e resta finche' non la si cambia (tabella team_battitori): se il giocatore scelto non e' in campo, batte
// di nuovo il migliore.

type Giocatore = { id: number; nome: string; attributi: Record<string, number | null>; slot: string }
type Props = { leagueId: number; teamId: number; titolari: Giocatore[] }

const VUOTE: Scelte = { punizioni: null, angoli: null, rigori: null }

export function Battitori({ leagueId, teamId, titolari }: Props) {
  const [scelte, setScelte] = useState<Scelte>(VUOTE)
  const [aperto, setAperto] = useState<Piazzato | null>(null)
  const [stato, setStato] = useState<'carico' | 'pronto' | 'salvo' | 'salvato'>('carico')
  const [errore, setErrore] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    void supabase.from('team_battitori').select('rigori, punizioni, angoli').eq('team_id', teamId).maybeSingle().then(({ data, error }) => {
      if (!vivo) return
      if (error) setErrore(error.message)
      else if (data) setScelte({ rigori: data.rigori ?? null, punizioni: data.punizioni ?? null, angoli: data.angoli ?? null })
      setStato('pronto')
    })
    return () => { vivo = false }
  }, [teamId])

  // per ogni piazzato i titolari dal piu' bravo al meno bravo in quel gesto
  const classifiche = useMemo(() => Object.fromEntries(PIAZZATI.map((p) => [p.chiave,
    titolari.map((g) => ({ g, voto: votoPiazzato(g.attributi, p.pesi) })).sort((a, b) => b.voto - a.voto || a.g.id - b.g.id)])) as Record<Piazzato, { g: Giocatore; voto: number }[]>, [titolari])

  async function scegli(cosa: Piazzato, id: number | null) {
    const nuove = { ...scelte, [cosa]: id }
    const prima = scelte
    setScelte(nuove); setStato('salvo'); setErrore(null)
    const { error } = await supabase.rpc('salva_battitori', { p_league_id: leagueId, p_rigori: nuove.rigori, p_punizioni: nuove.punizioni, p_angoli: nuove.angoli })
    if (error) { setScelte(prima); setErrore(error.message); setStato('pronto'); return }
    setStato('salvato')
  }

  if (titolari.length < 11) return <div className="battitori"><p className="battitori__vuoto">Schiera gli undici titolari: poi qui scegli chi batte punizioni, angoli e rigori.</p></div>

  return <div className="battitori">
    <p className="battitori__intro">Di suo batte il migliore fra chi è in campo. Se preferisci un altro, sceglilo qui: vale finché non lo cambi, e se quel giocatore non è in campo torna a battere il migliore.</p>
    {errore && <p className="form-error" role="alert">{errore}</p>}
    {PIAZZATI.map((p) => {
      const lista = classifiche[p.chiave], migliore = lista[0]
      const scelto = scelte[p.chiave] != null ? lista.find((x) => x.g.id === scelte[p.chiave]) : undefined
      // il giocatore scelto non e' fra i titolari di adesso: lo si dice, e intanto batte il migliore
      const fuori = scelte[p.chiave] != null && !scelto
      const chi = scelto ?? migliore
      const eAperto = aperto === p.chiave
      return <section key={p.chiave} className={`battitori__voce${eAperto ? ' is-aperta' : ''}`}>
        <button type="button" className="battitori__testa" aria-expanded={eAperto} onClick={() => setAperto(eAperto ? null : p.chiave)}>
          <span className="battitori__cosa">{p.nome}</span>
          <span className="battitori__chi">
            <b>{cognome(chi.g.nome)}</b>
            <small>{scelto ? 'Scelto da te' : fuori ? 'Il tuo battitore non è in campo: batte il migliore' : 'Lo sceglie il gioco: è il migliore'}</small>
          </span>
          <span className="battitori__voto">{chi.voto}</span>
        </button>
        {eAperto && <div className="battitori__lista">
          <p className="battitori__conta">{p.conta}</p>
          <button type="button" className={`battitori__riga${scelte[p.chiave] == null ? ' is-scelta' : ''}`} aria-pressed={scelte[p.chiave] == null} disabled={stato === 'salvo'} onClick={() => void scegli(p.chiave, null)}>
            <span className="battitori__nome"><b>Lascia fare al gioco</b><small>Batte il migliore in campo: oggi {cognome(migliore.g.nome)}</small></span>
          </button>
          {lista.map(({ g, voto }, i) => <button key={g.id} type="button" className={`battitori__riga${scelte[p.chiave] === g.id ? ' is-scelta' : ''}`} aria-pressed={scelte[p.chiave] === g.id} disabled={stato === 'salvo'} onClick={() => void scegli(p.chiave, g.id)}>
            <span className="battitori__ruolo">{ruoloIt(g.slot)}</span>
            <span className="battitori__nome"><b>{cognome(g.nome)}</b>{i === 0 && <small>Il migliore</small>}</span>
            <span className="battitori__barra" aria-hidden="true"><i style={{ width: `${Math.max(4, Math.min(100, voto))}%` }} /></span>
            <span className="battitori__voto">{voto}</span>
          </button>)}
        </div>}
      </section>
    })}
    <p className="battitori__stato" aria-live="polite">{stato === 'salvo' ? 'Salvo…' : stato === 'salvato' ? 'Salvato.' : stato === 'carico' ? 'Carico le tue scelte…' : ''}</p>
  </div>
}
