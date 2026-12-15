import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { PIANI_ATTACCO, STILI_DIFESA, MENTALITA_MIN, MENTALITA_MAX, VELOCITA_MIN, VELOCITA_MAX, gradinoMentalita, gradinoVelocita, type Voce, type Gradino } from '../lib/piano'

// Il piano partita nella scheda «Piano» della Formazione (Season 4, partita live): come attacca e come difende la
// squadra, con che mentalita' (-5..+5) e a che velocita' fa girare la palla (0..10). Salvato per squadra in
// team_piano: resta finche' non lo si cambia. Dal 14/12/2026 sostituisce le vecchie tattiche di squadra.

type Fase = 'attacco' | 'difesa'
type Scelte = { attacco: string; difesa: string; mentalita: number; velocita: number }
const FASI: { fase: Fase; titolo: string; voci: Voce[] }[] = [
  { fase: 'attacco', titolo: 'Piano d’attacco', voci: PIANI_ATTACCO },
  { fase: 'difesa', titolo: 'Stile di difesa', voci: STILI_DIFESA },
]

// onSalvato: avvisa la Formazione quando cambia la coppia attacco + difesa, per aggiornare l'indice FTSG
export function PianoPartita({ leagueId, teamId, onSalvato }: { leagueId: number; teamId: number; onSalvato?: (attacco: string, difesa: string) => void }) {
  const [scelte, setScelte] = useState<Scelte>({ attacco: 'equilibrato', difesa: 'equilibrato', mentalita: 0, velocita: 5 })
  const [aperta, setAperta] = useState<Fase | null>(null)
  const [stato, setStato] = useState<'carico' | 'pronto' | 'salvo' | 'salvato'>('carico')
  const [errore, setErrore] = useState<string | null>(null)
  // l'ultimo piano salvato davvero (per tornarci se il salvataggio fallisce) e l'attesa dei selettori
  const salvate = useRef<Scelte | null>(null)
  const attesa = useRef<number | null>(null)
  // le partite giocate con ogni coppia attacco + difesa (tabella piano_xp): la meta' «piano» dell'indice FTSG
  const [xp, setXp] = useState<Record<string, number> | null>(null)

  useEffect(() => {
    let vivo = true
    void supabase.from('team_piano').select('attacco, difesa, mentalita, velocita').eq('team_id', teamId).maybeSingle().then(({ data, error }) => {
      if (!vivo) return
      if (error) setErrore(error.message)
      else if (data) { const s = { attacco: data.attacco, difesa: data.difesa, mentalita: data.mentalita ?? 0, velocita: data.velocita ?? 5 }; setScelte(s); salvate.current = s }
      setStato('pronto')
    })
    void supabase.from('piano_xp').select('attacco, difesa, partite_giocate').eq('team_id', teamId).then(({ data }) => {
      if (vivo) setXp(Object.fromEntries((data ?? []).map((r) => [`${r.attacco}|${r.difesa}`, r.partite_giocate])))
    })
    return () => { vivo = false; if (attesa.current) window.clearTimeout(attesa.current) }
  }, [teamId])

  async function salva(nuove: Scelte) {
    setStato('salvo'); setErrore(null)
    const { error } = await supabase.rpc('salva_piano', { p_league_id: leagueId, p_attacco: nuove.attacco, p_difesa: nuove.difesa, p_mentalita: nuove.mentalita, p_velocita: nuove.velocita })
    if (error) { if (salvate.current) setScelte(salvate.current); setErrore(error.message); setStato('pronto'); return }
    salvate.current = nuove; setStato('salvato'); onSalvato?.(nuove.attacco, nuove.difesa)
  }

  function scegli(fase: Fase, chiave: string) {
    const nuove = { ...scelte, [fase]: chiave }
    setScelte(nuove); setAperta(null); void salva(nuove)
  }

  // i selettori salvano quando ci si ferma: trascinando non parte una richiesta per ogni tacca
  function regola(chiave: 'mentalita' | 'velocita', valore: number) {
    const nuove = { ...scelte, [chiave]: valore }
    setScelte(nuove); setStato('pronto')
    if (attesa.current) window.clearTimeout(attesa.current)
    attesa.current = window.setTimeout(() => { attesa.current = null; void salva(nuove) }, 500)
  }

  return <div className="battitori piano">
    <p className="battitori__intro">Scegli come attacca e come difende la tua squadra nella partita live, con che mentalità scende in campo e a che velocità fa girare la palla. Nessun piano è il migliore in assoluto: ognuno rende con i giocatori giusti.</p>
    {errore && <p className="form-error" role="alert">{errore}</p>}
    <Selettore titolo="Mentalità" valore={scelte.mentalita} min={MENTALITA_MIN} max={MENTALITA_MAX} conSegno
      estremi={['Ultra difensiva', 'Ultra offensiva']} gradino={gradinoMentalita(scelte.mentalita)} tono="mentalita"
      disabilitato={stato === 'carico'} onCambia={(v) => regola('mentalita', v)} />
    <Selettore titolo="Velocità di manovra" valore={scelte.velocita} min={VELOCITA_MIN} max={VELOCITA_MAX}
      estremi={['Possesso', 'Verticale']} gradino={gradinoVelocita(scelte.velocita)} tono="velocita"
      disabilitato={stato === 'carico'} onCambia={(v) => regola('velocita', v)} />
    {FASI.map(({ fase, titolo, voci }) => {
      const scelta = voci.find((v) => v.chiave === scelte[fase]) ?? voci[0]
      const eAperta = aperta === fase
      return <section key={fase} className={`battitori__voce${eAperta ? ' is-aperta' : ''}`}>
        <button type="button" className="battitori__testa piano__testa" aria-expanded={eAperta} onClick={() => setAperta(eAperta ? null : fase)}>
          <span className="battitori__cosa">{titolo}</span>
          <span className="battitori__chi"><b>{scelta.nome}</b><small>{scelta.cosa}</small></span>
        </button>
        {eAperta && <div className="battitori__lista">
          {voci.map((v) => <button key={v.chiave} type="button" className={`piano__riga${scelte[fase] === v.chiave ? ' is-scelta' : ''}`} aria-pressed={scelte[fase] === v.chiave} disabled={stato === 'salvo'} onClick={() => scegli(fase, v.chiave)}>
            <b>{v.nome}</b>
            <span>{v.cosa}</span>
            <small><i>Serve</i> {v.serve}</small>
            {v.rischio && <small className="piano__rischio"><i>Rischio</i> {v.rischio}</small>}
          </button>)}
        </div>}
      </section>
    })}
    {xp && stato !== 'carico' && <Familiarita partite={xp[`${scelte.attacco}|${scelte.difesa}`] ?? 0} />}
    <p className="battitori__stato" aria-live="polite">{stato === 'salvo' ? 'Salvo…' : stato === 'salvato' ? 'Salvato.' : stato === 'carico' ? 'Carico il tuo piano…' : ''}</p>
  </div>
}

// Quanto la squadra conosce la coppia attacco + difesa scelta ora: meta' dell'indice FTSG della Formazione.
// 5 partite = 100%. Mentalita' e velocita' non contano.
function Familiarita({ partite }: { partite: number }) {
  const pct = Math.min(100, partite * 20)
  return <p className="piano__familiarita">
    Familiarità con questo piano d’attacco e questo stile di difesa: <b>{pct}%</b>
    {pct < 100 ? ` (${partite} ${partite === 1 ? 'partita' : 'partite'} su 5). Sotto il 100% i giocatori rendono un po’ meno: cambiare attacco o difesa riparte dalle partite già giocate con la nuova coppia.` : '. Mentalità e velocità si cambiano senza perdere familiarità.'}
  </p>
}

// Un selettore del piano: il valore, il suo nome, la barra e cosa cambia in partita a quel valore.
function Selettore({ titolo, valore, min, max, conSegno, estremi, gradino, tono, disabilitato, onCambia }: {
  titolo: string; valore: number; min: number; max: number; conSegno?: boolean; estremi: [string, string]
  gradino: Gradino; tono: 'mentalita' | 'velocita'; disabilitato: boolean; onCambia: (v: number) => void
}) {
  const quota = ((valore - min) / (max - min)) * 100
  const scritto = conSegno && valore > 0 ? `+${valore}` : valore < 0 ? `−${-valore}` : String(valore)
  const neutro = gradino.contro === 'Nessuno.'
  // il colore del valore: bianco al neutro, blu verso la difesa e rosso verso l'attacco (mentalita'), dal verde
  // all'ambra (velocita')
  const colore = tono === 'mentalita'
    ? `color-mix(in srgb, ${valore < 0 ? '#5ab8ff' : '#ff6a5c'} ${Math.round(Math.abs(valore) / 5 * 100)}%, #fff)`
    : `color-mix(in srgb, #ffc24a ${Math.round(quota)}%, #34e0a1)`
  return <section className={`battitori__voce piano-selettore piano-selettore--${tono}`} style={{ ['--quota' as string]: `${quota}%`, ['--sel-colore' as string]: colore }}>
    <div className="piano-selettore__testa">
      <span className="battitori__cosa">{titolo}</span>
      <span className="piano-selettore__valore" aria-hidden="true">{scritto}</span>
      <b className="piano-selettore__nome">{gradino.nome}</b>
    </div>
    <input className="piano-selettore__barra" type="range" min={min} max={max} step={1} value={valore} disabled={disabilitato}
      aria-label={titolo} aria-valuetext={`${scritto}, ${gradino.nome}`} onChange={(e) => onCambia(Number(e.target.value))} />
    <div className="piano-selettore__estremi" aria-hidden="true"><span>{estremi[0]}</span><span>{estremi[1]}</span></div>
    <p className="piano-selettore__cosa">{gradino.cosa}</p>
    {!neutro && <>
      <small className="piano-selettore__pro"><i>In più</i> {gradino.pro}</small>
      <small className="piano-selettore__contro"><i>Il prezzo</i> {gradino.contro}</small>
    </>}
  </section>
}
