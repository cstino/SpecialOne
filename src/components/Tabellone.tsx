import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Bracket, BracketTie, Fixture, League, Membership, Team } from '../types'
import { GameNav, type GameView } from './GameNav'
import { PopupSpiegazione } from './PopupSpiegazione'
import { SeasonState } from './SeasonUI'
import { Crest } from './Crest'
import { useSeasonData } from '../lib/useSeasonData'
import { LOGO_FASE } from '../lib/faseSquadra'

type Props = { membership: Membership; onNavigate: (view: GameView) => void; onOpenMatch: (id: number) => void }

const TITOLO: Record<Bracket['tipo'], string> = { title: 'Title Playoff', draft: 'Draft Playoff' }
// Formato B (leghe con le conferenze): Title Playoff e Draft Playoffs, con il turno di play-in East/West.
const conferenze = (b: Bracket | undefined) => b?.formato === 'conferenze'
// Anche con le conferenze il titolo resta il Title Playoff con il logo di sempre (decisione del committente, 21/10/2026).
const titoloDi = (b: Bracket) => conferenze(b) ? (b.tipo === 'title' ? 'Title Playoff' : 'Draft Playoffs') : TITOLO[b.tipo]
const logoDi = (b: Bracket) => LOGO_FASE[b.tipo]
// Lettere dei play-in come nel regolamento: Title Playoff A-D e Draft Playoffs E-H con quattro play-in per tabellone
// (conference da 12); A-F e G-L con sei (conference da 14).
const letteraPlayIn = (b: Bracket, posizione: number, quanti = 4) =>
  (quanti > 4 ? (b.tipo === 'title' ? 'ABCDEF' : 'GHIJKL') : (b.tipo === 'title' ? 'ABCD' : 'EFGH'))[posizione] ?? '?'
const sigla = (conferenza: string | null | undefined, seed: number | null | undefined) => seed == null ? null : conferenza ? `${conferenza === 'est' ? 'E' : 'W'}${seed}` : String(seed)

// Geometria dell'albero verticale "a scalini" (stile bracket UEFA): ogni
// turno e' spostato a destra e la carta di un turno siede nello spazio fra
// le sue due sfide d'origine. La riga di ogni carta e' la sua posizione in un
// attraversamento in-order dell'albero: cosi' nessuna carta si sovrappone a
// un'altra, a qualunque numero di turni.
const ALTEZZA_CARTA = 86
const GAP_CARTE = 12
const STACCO_CONNETTORE = 16

type NodoAlbero = { turno: number; posizione: number; riga: number }

function righeAlbero(turniTotali: number): NodoAlbero[] {
  const nodi: NodoAlbero[] = []
  let riga = 0
  function visita(turno: number, posizione: number) {
    if (turno > 1) visita(turno - 1, posizione * 2)
    nodi.push({ turno, posizione, riga: riga++ })
    if (turno > 1) visita(turno - 1, posizione * 2 + 1)
  }
  if (turniTotali > 0) visita(turniTotali, 0)
  return nodi
}

// Il turno si numera da quanti round ha DAVVERO il tabellone (dedotto dal
// numero di incontri nel primo turno, sempre generato per intero fin
// dall'inizio), non da quanti round esistono già in tabella: i turni
// successivi al primo nascono uno alla volta, mano a mano che si
// risolvono, quindi finché il tabellone è a metà il turno più alto
// presente è sempre meno del totale reale — usarlo come riferimento
// etichetta "Semifinali" un turno di Quarti e "Finale" una Semifinale.
function turniTotaliDa(ties: BracketTie[]): number {
  const primoTurno = ties.filter((t) => t.turno === 1).length
  return primoTurno > 0 ? Math.ceil(Math.log2(primoTurno * 2)) : 0
}

function nomeTurno(turno: number, turniTotali: number) {
  const mancanti = turniTotali - turno
  if (mancanti === 0) return 'Finale'
  if (mancanti === 1) return 'Semifinali'
  if (mancanti === 2) return 'Quarti'
  return `Turno ${turno}`
}

type DatiTabellone = {
  teamById: Map<number, Team>
  fixturePerTie: Map<number, Fixture[]>
  matchPerFixture: ReturnType<typeof useSeasonData>['matchByFixture']
  crestUrls: Map<number, string>
  onOpenMatch: (id: number) => void
  // formato B: testo della riga dell'avversario ancora da decidere ("Vincente play-in D")
  attesaDi?: (tie: BracketTie, lato: 'alta' | 'bassa') => string | null
}

export function Tabellone({ membership, onNavigate, onOpenMatch }: Props) {
  const league = membership.league as League
  const dati = useSeasonData(membership)
  const [brackets, setBrackets] = useState<Bracket[]>([])
  const [ties, setTies] = useState<BracketTie[]>([])
  const [loading, setLoading] = useState(true)
  const [errore, setErrore] = useState<string | null>(null)
  const [tabAttivo, setTabAttivo] = useState<Bracket['tipo']>('title')

  useEffect(() => {
    let vivo = true
    async function carica() {
      setLoading(true)
      const [bRes, tRes] = await Promise.all([
        supabase.from('brackets').select('*').eq('league_id', league.id),
        supabase.from('bracket_ties').select('*').eq('league_id', league.id).order('turno').order('posizione'),
      ])
      if (!vivo) return
      const err = bRes.error ?? tRes.error
      if (err) { setErrore(err.message); setLoading(false); return }
      setBrackets((bRes.data ?? []) as Bracket[])
      setTies((tRes.data ?? []) as BracketTie[])
      setLoading(false)
    }
    void carica()
    return () => { vivo = false }
  }, [league.id, dati.season?.id])

  const teamById = useMemo(() => new Map(dati.teams.map((t) => [t.id, t])), [dati.teams])
  const fixturePerTie = useMemo(() => {
    const mappa = new Map<number, Fixture[]>()
    for (const f of dati.fixtures) {
      if (f.bracket_tie_id == null) continue
      const lista = mappa.get(f.bracket_tie_id) ?? []
      lista.push(f)
      mappa.set(f.bracket_tie_id, lista)
    }
    for (const lista of mappa.values()) lista.sort((a, b) => (a.mano ?? 0) - (b.mano ?? 0))
    return mappa
  }, [dati.fixtures])
  const matchPerFixture = dati.matchByFixture

  // Solo i tabelloni della stagione mostrata: una lega alla seconda stagione
  // ha in tabella anche quelli vecchi.
  const bracketsStagione = brackets.filter((b) => b.season_id === dati.season?.id)
  const bracketAttivo = bracketsStagione.find((b) => b.tipo === tabAttivo) ?? bracketsStagione[0]

  if (dati.loading || loading || dati.error || errore) {
    return <main className="app-shell season-shell">
      <GameNav league={league} active="tabellone" onNavigate={onNavigate} />
      <div className="season-page season-page--narrow">
        <SeasonState loading={dati.loading || loading} error={dati.error ?? errore} onRetry={dati.reload} />
      </div>
    </main>
  }

  const datiComuni: DatiTabellone = { teamById, fixturePerTie, matchPerFixture, crestUrls: dati.crestUrlByTeamId, onOpenMatch }
  // Leghe da 20 senza conferenze (14/12/2026): 10 e 10 col play-in (private.squadre_title)
  const venti = !league.conferenze_attive && dati.standings.length === 20

  return <main className={`app-shell season-shell tabellone-shell tabellone-shell--${bracketAttivo?.tipo ?? 'title'}`}>
    <div className="tabellone-sfondo" data-fase={bracketAttivo?.tipo ?? 'title'} aria-hidden="true" />
    <GameNav league={league} active="tabellone" onNavigate={onNavigate} />
    <header className="topbar season-topbar">
      <div className="brand-lockup brand-lockup--dark"><img src="/specialone-mark.svg" alt="" /><span>SpecialOne</span></div>
      <span>Tabellone</span>
    </header>
    <div className="season-page season-page--narrow tabellone-page">
      <PopupSpiegazione userId={membership.user_id} hintKey={venti ? 'tabellone-playoff-v4' : 'tabellone-playoff-v3'} titolo="Come funzionano i playoff">
        {league.conferenze_attive
          ? <p>A fine stagione regolare ogni conference si divide a metà: la parte alta va al <strong>Title Playoff</strong>, la parte bassa al <strong>Draft Playoffs</strong>, e giocano tutte. Con conference da 14 squadre la <strong>1ª</strong> va direttamente ai quarti e dalla 2ª alla 7ª si gioca un <strong>play-in</strong> incrociato con l'altra conference; nel Draft Playoffs è il contrario: la <strong>14ª</strong> diretta ai quarti, dall'8ª alla 13ª al play-in. Con conference da 12 le dirette sono due per parte.</p>
          : venti
            ? <p>A fine stagione regolare la classifica si divide in due tabelloni a eliminazione diretta, giocati in parallelo. Il <strong>Title Playoff</strong> prende le prime 10 e assegna il titolo: le prime 6 entrano direttamente come teste di serie, la 7ª, l’8ª, la 9ª e la 10ª giocano il <strong>play-in</strong> (7ª-10ª e 8ª-9ª, gara secca in casa della meglio classificata). La 1ª affronta chi vince 8ª-9ª, la 2ª chi vince 7ª-10ª, poi 3ª-6ª e 4ª-5ª. Il <strong>Draft Playoff</strong> prende le ultime 10 ed è lo specchio: l’ultima in classifica è la testa di serie numero 1.</p>
            : <p>A fine stagione regolare la classifica si divide in due tabelloni a eliminazione diretta, giocati in parallelo. Il <strong>Title Playoff</strong> prende le prime 8 e assegna il titolo; il <strong>Draft Playoff</strong> prende tutte le altre squadre.</p>}
        <p>Ogni sfida mostra andata, ritorno e totale: la testa di serie migliore gioca l’andata fuori e il ritorno in casa. Passa chi segna di più nella somma delle due partite (i gol in trasferta non valgono doppio); in caso di parità il ritorno va ai <strong>supplementari</strong> e poi ai <strong>rigori</strong>. La <strong>finale</strong> invece è una gara secca in campo neutro.</p>
        <p>Il Draft Playoff non è un ripiego: come va lì, e chi ti elimina, decide l'ordine di scelta nel prossimo mercato a scelte. Vale la pena giocarselo fino in fondo.</p>
      </PopupSpiegazione>
      {bracketsStagione.length === 0 && <section className="offseason-card">
        <p className="kicker">Non ancora</p>
        <h2>I tabelloni non sono ancora nati</h2>
        <p>
          Title Playoff e Draft Playoff si formano da soli quando finisce l’ultima giornata di
          campionato: {venti ? 'le prime 10 in classifica si giocano il titolo, le ultime 10' : 'le prime 8 in classifica si giocano il titolo, il resto'} si gioca l’ordine
          di scelta del prossimo draft. Servono almeno 8 squadre.
        </p>
      </section>}

      {bracketsStagione.length > 1 && (
        <div className="tabellone-schede" role="tablist" aria-label="Scegli tabellone">
          {bracketsStagione.map((b) => (
            <button key={b.tipo} type="button" role="tab" aria-selected={tabAttivo === b.tipo}
              className={`tabellone-scheda tabellone-scheda--${b.tipo} ${tabAttivo === b.tipo ? 'is-attiva' : ''}`}
              onClick={() => setTabAttivo(b.tipo)}>
              <img src={logoDi(b)} alt={titoloDi(b)} />
            </button>
          ))}
        </div>
      )}

      {bracketAttivo && (() => {
        const bracket = bracketAttivo
        const suoi = ties.filter((t) => t.bracket_id === bracket.id)
        const turniTotali = turniTotaliDa(suoi)
        const tieMap = new Map(suoi.map((t) => [`${t.turno}:${t.posizione}`, t]))

        const campione = bracket.stato === 'concluso' && bracket.vincitore_team_id ? teamById.get(bracket.vincitore_team_id) : undefined

        return <div className={`tabellone-blocco tabellone-blocco--${bracket.tipo}`}>
          <section className="tabellone-eroe">
            <div className="tabellone-eroe__comp">
              {/* Il logo della fase c'e' gia' nelle schede qui sopra; resta
                  qui solo se il tabellone e' uno (niente schede). */}
              {bracketsStagione.length < 2 && <img src={logoDi(bracket)} alt={titoloDi(bracket)} />}
              <strong>Tabellone</strong>
            </div>
            <div className="tabellone-eroe__campione">
              {campione ? <>
                <small>{bracket.tipo === 'title' ? `Campione · Season ${league.stagione_corrente}` : `Vince il ${titoloDi(bracket)}`}</small>
                <b>{campione.nome}</b>
                <span className="tabellone-eroe__stemma"><Crest value={campione.stemma_url} stelle={campione?.titoli_title} imageUrl={dati.crestUrlByTeamId.get(campione.id)} size="large" /></span>
              </> : <>
                <small>Season {league.stagione_corrente}</small>
                <b>{bracket.tipo === 'title' ? 'Chi vince il titolo?' : 'In palio la prima scelta'}</b>
              </>}
            </div>
          </section>

          {conferenze(bracket) ? (() => {
            const playIn = suoi.filter((t) => t.turno === 1).sort((a, b) => a.posizione - b.posizione)
            const daTie = new Map(playIn.map((t) => [t.id, t]))
            const albero = new Map(suoi.filter((t) => t.turno >= 2).map((t) => [`${t.turno - 1}:${t.posizione}`, t]))
            const quarti = suoi.filter((t) => t.turno === 2)
            const lettera = (t: BracketTie) => letteraPlayIn(bracket, t.posizione, playIn.length)
            const dati2: DatiTabellone = { ...datiComuni, attesaDi: (t, lato) => {
              const da = daTie.get((lato === 'alta' ? t.da_tie_alta_id : t.da_tie_id) ?? -1)
              return da ? `Vincente play-in ${lettera(da)}` : null
            } }
            return <>
              <section className="tabellone-playin">
                <h3>Play-in</h3>
                <p>{playIn.length > 4
                  ? 'Incroci East–West, andata e ritorno: le sei vincenti vanno ai quarti insieme alle due teste di serie.'
                  : 'Incroci East–West, andata e ritorno: la vincente va ai quarti contro una testa di serie.'}</p>
                <div className="tabellone-playin__griglia">
                  {playIn.map((t) => {
                    const quarto = quarti.find((q) => q.da_tie_id === t.id || q.da_tie_alta_id === t.id)
                    const testa = quarto?.alta_team_id && !quarto.da_tie_alta_id ? teamById.get(quarto.alta_team_id) : undefined
                    // conference da 14: nel quarto puo' arrivare un'altra vincente del play-in al posto della testa di serie
                    const altro = quarto?.da_tie_alta_id ? daTie.get(quarto.da_tie_alta_id === t.id ? quarto.da_tie_id ?? -1 : quarto.da_tie_alta_id) : undefined
                    return <div key={t.id} className="tabellone-playin__posto">
                      <CartaSfida tie={t} turno={1} turniTotali={4} dati={dati2} etichetta={`Play-in ${lettera(t)}`} />
                      {testa && <small>La vincente sfida <b>{testa.nome}</b> ({sigla(quarto?.conferenza_alta, quarto?.alta_seed)})</small>}
                      {altro && <small>La vincente sfida la <b>vincente del play-in {lettera(altro)}</b></small>}
                    </div>
                  })}
                </div>
              </section>
              <AlberoBracket turniTotali={3} tieMap={albero} dati={dati2} />
            </>
          })() : suoi.some((t) => t.turno === 1 && t.play_in) ? (() => {
            // Play-in delle leghe da 20: il primo turno e' lo schema da 16 posti, dove le teste di serie 1-6 passano
            // senza giocare. Qui si mostrano solo le due sfide vere, poi l'albero da quarti a finale.
            const primo = suoi.filter((t) => t.turno === 1).sort((a, b) => a.posizione - b.posizione)
            const sfide = primo.filter((t) => t.alta_team_id && t.bassa_team_id)
            const lettera = (t: BracketTie) => String.fromCharCode(65 + sfide.indexOf(t))
            const diretta = (t: BracketTie | undefined) => t && !(t.alta_team_id && t.bassa_team_id)
              ? { id: t.alta_team_id ?? t.bassa_team_id, seed: t.alta_team_id ? t.alta_seed : t.bassa_seed } : null
            const albero = new Map(suoi.filter((t) => t.turno >= 2).map((t) => [`${t.turno - 1}:${t.posizione}`, t]))
            // I quarti nascono solo a play-in finiti: fino ad allora si disegnano con le teste di serie gia' al loro
            // posto e «Vincente play-in» al posto dell'avversaria che manca.
            const attese = new Map<number, string>()
            for (let i = 0; i < primo.length / 2; i++) {
              if (albero.has(`1:${i}`)) continue
              const a = primo.find((t) => t.posizione === 2 * i), b = primo.find((t) => t.posizione === 2 * i + 1)
              const lati = [a, b].map((t) => ({ t, d: diretta(t) })).sort((x, y) => (x.d?.seed ?? 99) - (y.d?.seed ?? 99))
              const finto = { id: -(i + 1), bracket_id: bracket.id, league_id: bracket.league_id, turno: 2, posizione: i,
                alta_team_id: lati[0].d?.id ?? null, bassa_team_id: lati[1].d?.id ?? null, alta_seed: lati[0].d?.seed ?? null, bassa_seed: lati[1].d?.seed ?? null,
                gara_secca: false, vincitore_team_id: null, stato: 'in_attesa' } as BracketTie
              const daPlayIn = lati.find((x) => !x.d && x.t)
              if (daPlayIn?.t) attese.set(finto.id, `Vincente play-in ${lettera(daPlayIn.t)}`)
              albero.set(`1:${i}`, finto)
            }
            const dati2: DatiTabellone = { ...datiComuni, attesaDi: (t) => attese.get(t.id) ?? null }
            return <>
              <section className="tabellone-playin">
                <h3>Play-in</h3>
                <p>{bracket.tipo === 'title'
                  ? 'Le prime 6 sono già dentro. La 7ª, l’8ª, la 9ª e la 10ª si giocano gli ultimi due posti in gara secca, in casa della meglio classificata.'
                  : 'Le ultime 6 sono già dentro. Le altre quattro si giocano gli ultimi due posti in gara secca, in casa della meglio piazzata nel tabellone.'}</p>
                <div className="tabellone-playin__griglia">
                  {sfide.map((t) => {
                    const accanto = diretta(primo.find((x) => x.posizione === (t.posizione ^ 1)))
                    const testa = accanto?.id ? teamById.get(accanto.id) : undefined
                    return <div key={t.id} className="tabellone-playin__posto">
                      <CartaSfida tie={t} turno={1} turniTotali={4} dati={dati2} etichetta={`Play-in ${lettera(t)}`} />
                      {testa && <small>La vincente sfida <b>{testa.nome}</b> (testa di serie {accanto?.seed})</small>}
                    </div>
                  })}
                </div>
              </section>
              <AlberoBracket turniTotali={3} tieMap={albero} dati={dati2} />
            </>
          })() : turniTotali > 0 && <AlberoBracket turniTotali={turniTotali} tieMap={tieMap} dati={datiComuni} />}
        </div>
      })()}
    </div>
  </main>
}

function AlberoBracket({ turniTotali, tieMap, dati }: {
  turniTotali: number
  tieMap: Map<string, BracketTie>
  dati: DatiTabellone
}) {
  const nodi = righeAlbero(turniTotali)
  const rigaDi = new Map(nodi.map((n) => [`${n.turno}:${n.posizione}`, n.riga]))
  const frazione = (turno: number) => turniTotali > 1 ? (turno - 1) / (turniTotali - 1) : 0
  const sinistra = (turno: number) => `calc((100% - var(--larghezza-carta)) * ${frazione(turno)})`
  const passo = ALTEZZA_CARTA + GAP_CARTE

  return <div className="albero" style={{ '--larghezza-carta': `min(250px, calc(100% - ${46 * (turniTotali - 1)}px))`, height: nodi.length * passo - GAP_CARTE } as React.CSSProperties}>
    {nodi.filter((n) => n.turno < turniTotali).map((n) => {
      // Dal centro del lato destro della carta figlia, in orizzontale, poi in
      // verticale fino al bordo della carta del turno dopo.
      const rigaPadre = rigaDi.get(`${n.turno + 1}:${Math.floor(n.posizione / 2)}`) ?? 0
      const centro = n.riga * passo + ALTEZZA_CARTA / 2
      const sopra = n.riga < rigaPadre
      const bordoPadre = sopra ? rigaPadre * passo : rigaPadre * passo + ALTEZZA_CARTA
      const x = `calc(${sinistra(n.turno)} + var(--larghezza-carta))`
      return <span className="albero__linea" aria-hidden="true" key={`l-${n.turno}-${n.posizione}`} style={{
        left: x,
        top: Math.min(centro, bordoPadre),
        width: STACCO_CONNETTORE,
        height: Math.abs(bordoPadre - centro),
        borderTopWidth: sopra ? 2 : 0,
        borderBottomWidth: sopra ? 0 : 2,
      }} />
    })}
    {nodi.map((n) => (
      <div className="albero__posto" key={`${n.turno}-${n.posizione}`} style={{ top: n.riga * passo, left: sinistra(n.turno), height: ALTEZZA_CARTA }}>
        <CartaSfida tie={tieMap.get(`${n.turno}:${n.posizione}`)} turno={n.turno} turniTotali={turniTotali} dati={dati} />
      </div>
    ))}
  </div>
}

function CartaSfida({ tie, turno, turniTotali, dati, etichetta }: {
  tie: BracketTie | undefined
  turno: number
  turniTotali: number
  dati: DatiTabellone
  etichetta?: string
}) {
  const { teamById, fixturePerTie, matchPerFixture, crestUrls, onOpenMatch, attesaDi } = dati
  const alta = tie?.alta_team_id ? teamById.get(tie.alta_team_id) ?? null : null
  const bassa = tie?.bassa_team_id ? teamById.get(tie.bassa_team_id) ?? null : null
  const fx = tie ? fixturePerTie.get(tie.id) ?? [] : []
  const secca = !!tie?.gara_secca || fx.length === 1
  const colonne = secca ? ['RIS'] : ['A', 'R', 'TOT']

  const golDi = (team: Team | null, f: Fixture | undefined) => {
    const m = f ? matchPerFixture.get(f.id) : undefined
    if (!team || !f || !m) return null
    return f.home_team_id === team.id ? m.gol_home : m.gol_away
  }
  const rigoriDi = (team: Team | null) => {
    for (const f of fx) {
      const m = matchPerFixture.get(f.id)
      if (team && m && m.rigori_home != null) return f.home_team_id === team.id ? m.rigori_home : m.rigori_away
    }
    return null
  }
  const andata = fx.find((f) => f.mano === 1) ?? fx[0]
  const ritorno = secca ? undefined : fx.find((f) => f.mano === 2)

  const riga = (team: Team | null, seed: string | null, chiave: string) => {
    const attesa = !team && tie ? attesaDi?.(tie, chiave === 'alta' ? 'alta' : 'bassa') : null
    if (!team) return <div className="carta__riga carta__riga--vuota" key={chiave}><span>{attesa ?? (turno === 1 && tie && (alta || bassa) ? 'Passa senza giocare' : 'Da definire')}</span></div>
    const a = golDi(team, andata)
    const r = golDi(team, ritorno)
    const totale = a == null && r == null ? null : (a ?? 0) + (r ?? 0)
    const rig = rigoriDi(team)
    // Riga luminosa solo per chi ha passato il turno: a sfida aperta le due
    // righe restano neutre, altrimenti sembra che abbia gia' vinto qualcuno.
    const deciso = tie?.stato === 'concluso' && tie.vincitore_team_id != null
    const esito = deciso ? (tie!.vincitore_team_id === team.id ? 'is-vincitore is-luce' : 'is-eliminato') : ''
    const cella = (valore: number | null, f: Fixture | undefined, forte = false) => {
      const m = f ? matchPerFixture.get(f.id) : undefined
      const testo = <>{valore == null ? '–' : valore}{forte && rig != null && <sup title="Calci di rigore">{rig}</sup>}</>
      return m
        ? <button type="button" className={`carta__num ${forte ? 'is-forte' : ''}`} onClick={() => onOpenMatch(m.id)}>{testo}</button>
        : <span className={`carta__num ${forte ? 'is-forte' : ''}`}>{testo}</span>
    }
    return <div className={`carta__riga ${esito}`} key={chiave}>
      <span className="carta__stemma"><Crest value={team.stemma_url} stelle={team?.titoli_title} imageUrl={crestUrls.get(team.id)} size="small" /></span>
      <span className="carta__nome"><span>{team.nome}</span>{seed != null && <i>{seed}</i>}</span>
      {secca
        ? <>{cella(a, andata, true)}</>
        : <>{cella(a, andata)}{cella(r, ritorno)}{cella(totale, undefined, true)}</>}
    </div>
  }

  return <div className={`carta ${secca ? 'carta--secca' : ''}`}>
    <div className="carta__testa">
      <span>{etichetta ?? nomeTurno(turno, turniTotali)}{tie?.gara_secca && !tie.play_in ? ' · campo neutro' : ''}</span>
      {colonne.map((c) => <b key={c}>{c}</b>)}
    </div>
    {riga(alta, sigla(tie?.conferenza_alta, tie?.alta_seed), 'alta')}
    {riga(bassa, sigla(tie?.conferenza_bassa, tie?.bassa_seed), 'bassa')}
  </div>
}
