import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { PIANI_ATTACCO, STILI_DIFESA, type Voce } from '../lib/piano'

// Il piano partita nella scheda «Piano» della Formazione (Season 4, partita live): come attacca e come difende la
// squadra. Due scelte sole, salvate per squadra in team_piano: restano finche' non le si cambia.

type Fase = 'attacco' | 'difesa'
const FASI: { fase: Fase; titolo: string; voci: Voce[] }[] = [
  { fase: 'attacco', titolo: 'Piano d’attacco', voci: PIANI_ATTACCO },
  { fase: 'difesa', titolo: 'Stile di difesa', voci: STILI_DIFESA },
]

export function PianoPartita({ leagueId, teamId }: { leagueId: number; teamId: number }) {
  const [scelte, setScelte] = useState<Record<Fase, string>>({ attacco: 'equilibrato', difesa: 'equilibrato' })
  const [aperta, setAperta] = useState<Fase | null>(null)
  const [stato, setStato] = useState<'carico' | 'pronto' | 'salvo' | 'salvato'>('carico')
  const [errore, setErrore] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    void supabase.from('team_piano').select('attacco, difesa').eq('team_id', teamId).maybeSingle().then(({ data, error }) => {
      if (!vivo) return
      if (error) setErrore(error.message)
      else if (data) setScelte({ attacco: data.attacco, difesa: data.difesa })
      setStato('pronto')
    })
    return () => { vivo = false }
  }, [teamId])

  async function scegli(fase: Fase, chiave: string) {
    const prima = scelte, nuove = { ...scelte, [fase]: chiave }
    setScelte(nuove); setStato('salvo'); setErrore(null)
    const { error } = await supabase.rpc('salva_piano', { p_league_id: leagueId, p_attacco: nuove.attacco, p_difesa: nuove.difesa })
    if (error) { setScelte(prima); setErrore(error.message); setStato('pronto'); return }
    setStato('salvato'); setAperta(null)
  }

  return <div className="battitori piano">
    <p className="battitori__intro">Scegli come attacca e come difende la tua squadra nella partita live. Nessun piano è il migliore in assoluto: ognuno rende con i giocatori giusti.</p>
    {errore && <p className="form-error" role="alert">{errore}</p>}
    {FASI.map(({ fase, titolo, voci }) => {
      const scelta = voci.find((v) => v.chiave === scelte[fase]) ?? voci[0]
      const eAperta = aperta === fase
      return <section key={fase} className={`battitori__voce${eAperta ? ' is-aperta' : ''}`}>
        <button type="button" className="battitori__testa piano__testa" aria-expanded={eAperta} onClick={() => setAperta(eAperta ? null : fase)}>
          <span className="battitori__cosa">{titolo}</span>
          <span className="battitori__chi"><b>{scelta.nome}</b><small>{scelta.cosa}</small></span>
        </button>
        {eAperta && <div className="battitori__lista">
          {voci.map((v) => <button key={v.chiave} type="button" className={`piano__riga${scelte[fase] === v.chiave ? ' is-scelta' : ''}`} aria-pressed={scelte[fase] === v.chiave} disabled={stato === 'salvo'} onClick={() => void scegli(fase, v.chiave)}>
            <b>{v.nome}</b>
            <span>{v.cosa}</span>
            <small><i>Serve</i> {v.serve}</small>
            {v.rischio && <small className="piano__rischio"><i>Rischio</i> {v.rischio}</small>}
          </button>)}
        </div>}
      </section>
    })}
    <p className="battitori__stato" aria-live="polite">{stato === 'salvo' ? 'Salvo…' : stato === 'salvato' ? 'Salvato.' : stato === 'carico' ? 'Carico il tuo piano…' : ''}</p>
  </div>
}
