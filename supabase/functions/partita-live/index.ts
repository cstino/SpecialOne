import '@supabase/functions-js/edge-runtime.d.ts'
import { withSupabase } from '@supabase/server'
import { riepilogo } from '../../../motore-live/motore.js'
import { risultatoUfficiale, cronacaUfficiale, dopoPartita } from '../../../motore-live/ufficiale.js'
import { pagelleLive } from '../../../motore-live/pagelle.js'
import { jwtVerify } from 'jose'
import { giocaConOrdini, taglia, fotografia, pezziPerTempo, orarioDi, FLUSSO } from '../../../campo-live/flusso.js'
import { ARBITRO, FRASI_PROVA, carattereDi, nuovoStato, avanza as avanzaArbitro, diFrase } from '../../../campo-live/arbitro.js'
import { REGIA } from '../../../campo-live/regia.js'
import { MODULI } from '../../../engine/config.js'
import { ovrEfficace } from '../../../engine/engine.js'

// ============================================================
//  PARTITA LIVE — il server gioca la partita azione per azione
//
//  Tappa 2, primo passo (docs/DIARIO-SEASON4.md §1). Per ogni partita di una giornata
//  legge le formazioni salvate, costruisce le due squadre come le vuole motore-live,
//  gioca la partita intera col pilota automatico e la conserva in partite_live.
//  NON decide i risultati: gira in parallelo alla simulazione di oggi, solo nelle
//  leghe con leagues.partita_live acceso. Si chiama solo con la chiave di sistema.
//
//  POST { azione: 'prepara', league_id, giornata }   (giornata: anche una gia' giocata)
//       fixture_id: solo quella partita;  inizio: ISO del calcio d'inizio (per le prove; di norma l'orario della giornata)
//  POST { azione: 'stato', fixture_id }             (con il gettone dell'allenatore) la partita com'e' adesso
//  POST { azione: 'frase', fixture_id, indice }      (con il gettone dell'allenatore) una frase veloce; senza indice
//       rifa' solo i conti dell'arbitro. Regole in campo-live/arbitro.js
//  POST { azione: 'ordina', fixture_id, ordine }    (con il gettone dell'allenatore) cambio, tattica, o ridare la
//       squadra al secondo. Vale dal primo pezzo che nessun telefono ha ancora ricevuto; il passato non cambia.
//  La partita viene anche tagliata in pezzi (campo-live/flusso.js) e messa in partite_live_pezzi: e' da li' che
//  il telefono la guarda, un pezzo alla volta, con public.partita_live_guarda.
// ============================================================

const CHIAVE_SEGRETA = Deno.env.get('CHIAVE_SEGRETA_PROGETTO') ?? ''
const SEGRETO_JWT = Deno.env.get('JWT_SECRET') ?? ''
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (stato: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status: stato, headers: { ...CORS, 'Content-Type': 'application/json' } })

// L'allenatore lo riconosce la funzione stessa dalla firma del suo gettone (come conferenza-stampa: dal passaggio
// al Mac la verifica "user" di @supabase/server rifiuta i gettoni senza kid).
async function utenteDalToken(req: Request): Promise<string | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token || !SEGRETO_JWT) return null
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(SEGRETO_JWT), { algorithms: ['HS256'] })
    return payload.role === 'authenticated' && typeof payload.sub === 'string' ? payload.sub : null
  } catch { return null }
}

const TEMPO = REGIA.SEC_TEMPO as number, INTERVALLO = FLUSSO.INTERVALLO as number, PEZZO = FLUSSO.PEZZO as number, ORIZZONTE = FLUSSO.ORIZZONTE as number
const SEC_FRA_TATTICHE = 15
// L'orario di una partita: quando comincia e quanto dura ogni tempo, in secondi veri dal calcio d'inizio. Due tempi
// per tutte; i supplementari e la serie dei rigori solo per le eliminatorie che ci arrivano (partite_live.orario,
// riscritto a ogni ricalcolo: un ordine dato in corsa puo' aggiungerli o toglierli).
type Tempo = { da: number; dur: number; rigori?: number }
const DUE_TEMPI: Tempo[] = [{ da: 0, dur: TEMPO }, { da: TEMPO + INTERVALLO, dur: TEMPO }]
// a che punto e' la diretta, dall'orologio del server
function adesso(inizio: string, secondi: number | null = null, orario: Tempo[] | null = null) {
  // secondi: a che punto e' chi sta rivedendo la partita (null = la diretta, con l'orologio vero)
  const s = secondi ?? (Date.now() - Date.parse(inizio)) / 1000, T = orario?.length ? orario : DUE_TEMPI
  if (s < 0) return { s, dove: 'attesa', tm: 0, r: 0 }
  for (let i = 0; i < T.length; i++) {
    if (s < T[i].da) return { s, dove: 'intervallo', tm: i - 1, r: T[i - 1].dur }
    if (s < T[i].da + T[i].dur) return { s, dove: 'gioco', tm: i, r: s - T[i].da }
  }
  return { s, dove: 'fine', tm: T.length - 1, r: T[T.length - 1].dur }
}
// Da quale pezzo puo' valere un ordine dato adesso: il primo che nessun telefono puo' avere gia' ricevuto
// (si ricevono i pezzi che cominciano entro ORIZZONTE secondi). null: la partita e' finita o sta finendo, oppure si e'
// ai rigori (li' non si danno ordini).
function primoPezzoLibero(s: number, orario: Tempo[] | null = null): { tm: number; k: number } | null {
  const T = orario?.length ? orario : DUE_TEMPI
  for (let i = 0; i < T.length; i++) {
    if (T[i].rigori) return null
    const n = pezziPerTempo(i, T[i].dur) as number, r = s - T[i].da
    const k = r + ORIZZONTE < 0 ? 0 : Math.floor((r + ORIZZONTE) / PEZZO) + 1
    if (k < n) return { tm: i, k: Math.max(0, k) }
  }
  return null
}
// le opzioni con cui la partita e' stata giocata: vanno ripassate uguali a ogni ricalcolo
// deno-lint-ignore no-explicit-any
const opzioniDi = (pl: any, campoNeutro: boolean) => ({ campoNeutro, supplementari: !!pl.opzioni?.supplementari, scartoAndata: Number(pl.opzioni?.scartoAndata ?? 0) | 0 })

type Ordine = { tm: number; k: number; lato: number; ordine: Riga; quando: number }
// deno-lint-ignore no-explicit-any
async function partitaDi(db: any, userId: string, fixtureId: number) {
  const { data: pl } = await db.from('partite_live').select('fixture_id, league_id, seme, squadre, ordini, inizio, versione, arbitro, orario, opzioni').eq('fixture_id', fixtureId).maybeSingle()
  if (!pl || !pl.inizio) return { errore: json(404, { errore: 'Per questa partita non c’è una diretta.' }) }
  const { data: fx } = await db.from('fixtures').select('home_team_id, away_team_id, campo_neutro').eq('id', fixtureId).single()
  const { data: mie } = await db.from('teams').select('id').eq('league_id', pl.league_id).eq('user_id', userId)
  const mia = (mie ?? []).map((t: Riga) => t.id)
  if (!mia.length) return { errore: json(403, { errore: 'Non fai parte di questa lega.' }) }
  const lato = mia.includes(fx.home_team_id) ? 0 : mia.includes(fx.away_team_id) ? 1 : null
  return { pl, lato, campoNeutro: !!fx.campo_neutro, opz: opzioniDi(pl, !!fx.campo_neutro), orario: (pl.orario ?? null) as Tempo[] | null }
}

// Le frasi veloci (campo-live/arbitro.js). indice = quale delle frasi dell'allenatore; senza indice si chiede solo di
// rifare i conti dell'arbitro (la pagina lo fa quando vede scadere il tempo in zona rossa). Chi viene espulso perde
// la squadra: torna al secondo, con un ordine come gli altri.
// deno-lint-ignore no-explicit-any
async function frase(db: any, userId: string, fixtureId: number, indice: unknown, idFrase: unknown = null) {
  const x = await partitaDi(db, userId, fixtureId)
  if (x.errore) return x.errore
  if (x.lato == null) return json(403, { errore: 'Questa partita non è della tua squadra.' })
  const ora = adesso(x.pl.inizio, null, x.orario), ms = Date.now(), lato = x.lato as number
  if (ora.dove === 'attesa') return json(409, { errore: 'La partita non è ancora cominciata.' })
  const carattere = carattereDi(x.pl.seme)
  const prima = ((x.pl.arbitro as Riga[] | null)?.[lato] ?? nuovoStato(ms)) as ReturnType<typeof nuovoStato>
  const eraEspulso = !!prima.espulso
  let stato = avanzaArbitro(prima, ms), detta: Riga | null = null, giallo = false
  // chi e' gia' fuori (anche solo perche' il tempo in zona rossa e' scaduto adesso) non parla: si registra l'espulsione
  const fuori = stato.espulso
  if (indice != null && !fuori) {
    if (ora.dove === 'fine') return json(409, { errore: 'La partita è finita.' })
    // Le frasi scelte nel Prepartita (17/12/2026): public.partita_live_frasi_lato, le 8 di base se non ne ha scelte.
    // La pagina manda anche l'id, cosi' un cambio di frasi a partita in corso non fa dire una frase per un'altra.
    const { data: proprie } = await db.rpc('partita_live_frasi_lato', { p_fixture_id: fixtureId, p_lato: lato })
    const lista = (Array.isArray(proprie) && proprie.length ? proprie : FRASI_PROVA) as Riga[]
    const f = typeof idFrase === 'string' ? lista.find((x) => x.id === idFrase) : lista[Number(indice)]
    if (!f) return json(400, { errore: 'Frase sconosciuta.' })
    const r = diFrase(prima, f as typeof FRASI_PROVA[number], carattere, ms)
    if (r.rifiuto) return json(409, { errore: r.rifiuto, arbitro: { ...r.stato, carattere }, ora: new Date(ms).toISOString() })
    stato = r.stato; giallo = !!r.giallo
    detta = { lato, nome: f.nome, verso: f.verso, rarita: (f as Riga).rarita ?? null, il: ms }
  }
  const { error } = await db.rpc('partita_live_scrivi_arbitro', { p_fixture_id: fixtureId, p_lato: lato, p_arbitro: { ...stato, carattere }, p_frase: detta })
  if (error) throw error
  if (stato.espulso && !eraEspulso && ora.dove !== 'fine') await daiOrdine(db, userId, fixtureId, { tipo: 'pilota', attivo: true, espulso: true }, true)
  if (indice != null && fuori) return json(409, { errore: 'Sei stato espulso: non puoi più parlare.', arbitro: { ...stato, carattere }, ora: new Date(ms).toISOString() })
  return json(200, { ok: true, arbitro: { ...stato, carattere }, frase: detta, giallo, espulso: stato.espulso, ora: new Date(ms).toISOString(), regole: ARBITRO })
}

// deno-lint-ignore no-explicit-any
async function statoPartita(db: any, userId: string, fixtureId: number, rivediS: number | null = null) {
  const x = await partitaDi(db, userId, fixtureId)
  if (x.errore) return x.errore
  // il replay vale solo a partita finita: prima si vedrebbe il futuro
  const finita = adesso(x.pl.inizio, null, x.orario).dove === 'fine'
  const ora = adesso(x.pl.inizio, finita && rivediS != null && Number.isFinite(rivediS) ? rivediS : null, x.orario)
  if (ora.dove === 'attesa') return json(409, { errore: 'La partita non è ancora cominciata.' })
  const foto = fotografia(x.pl.squadre, x.pl.seme, x.pl.ordini, ora.tm, ora.r, ora.dove, x.opz)
  const ultima = (x.pl.ordini as Ordine[]).filter((o) => o.lato === x.lato && o.ordine.tipo === 'tattica').reduce((m, o) => Math.max(m, o.quando ?? 0), 0)
  // chi guida la mia squadra: l'ultimo ordine dato, anche se deve ancora entrare in vigore
  const mioPilota = (x.pl.ordini as Ordine[]).filter((o) => o.lato === x.lato && o.ordine.tipo === 'pilota').pop()
  if (x.lato != null && mioPilota) foto.sq[x.lato].pilota = !!mioPilota.ordine.attivo
  // pilotaScelto: l'allenatore ha deciso lui chi guida (interruttore, o un ordine). Gli ordini «auto» sono quelli che
  // la pagina manda da sola: prende la guida quando l'allenatore entra nella live, la rida' al secondo quando esce.
  if (x.lato != null) foto.sq[x.lato].pilotaScelto = !!mioPilota && !mioPilota.ordine.auto && !!mioPilota.ordine.attivo
  return json(200, { ...foto, lato: x.lato, dove: ora.dove, tattica_fra: Math.max(0, Math.ceil(SEC_FRA_TATTICHE - (Date.now() - ultima) / 1000)) })
}

// deno-lint-ignore no-explicit-any
async function daiOrdine(db: any, userId: string, fixtureId: number, grezzo: Riga, diSistema = false, soloSeGuido = false) {
  // l'ordine, ripulito: si tiene solo quello che il motore capisce
  let ordine: Riga | null = null
  if (grezzo?.tipo === 'tattica') {
    ordine = { tipo: 'tattica' }
    // mentalita' e velocita' di manovra a decimi (la scala del piano), pressing e linea a gradini interi
    for (const k of ['mentalita', 'velocita', 'pressing', 'linea']) if (typeof grezzo[k] === 'number' && Number.isFinite(grezzo[k])) ordine[k] = k === 'mentalita' || k === 'velocita' ? Math.round((grezzo[k] as number) * 10) / 10 : Math.round(grezzo[k] as number)
    if (Object.keys(ordine).length === 1) ordine = null
  } else if (grezzo?.tipo === 'cambio' && Number.isInteger(grezzo.esce) && Number.isInteger(grezzo.entra)) ordine = { tipo: 'cambio', esce: grezzo.esce, entra: grezzo.entra }
  else if (grezzo?.tipo === 'cambi' && Array.isArray(grezzo.lista) && grezzo.lista.length <= 5
    && (grezzo.lista as Riga[]).every((x) => Number.isInteger(x?.esce) && Number.isInteger(x?.entra))
    && (grezzo.scambi == null || (Array.isArray(grezzo.scambi) && grezzo.scambi.length <= 5 && (grezzo.scambi as Riga[]).every((x) => Number.isInteger(x?.a) && Number.isInteger(x?.b) && x.a !== x.b)))) {
    // piu' cambi confermati insieme dalla live (18/11): entrano tutti alla stessa palla ferma. Dal 14/12 anche gli
    // scambi di posto fra due giocatori in campo, che entrano subito dopo i cambi (chi entra si puo' gia' spostare)
    const lista = (grezzo.lista as Riga[]).map((x) => ({ esce: x.esce as number, entra: x.entra as number }))
    const scambi = ((grezzo.scambi ?? []) as Riga[]).map((x) => ({ a: x.a as number, b: x.b as number }))
    const coinvolti = scambi.flatMap((x) => [x.a, x.b])
    if ((lista.length || scambi.length) && new Set(lista.map((x) => x.esce)).size === lista.length && new Set(lista.map((x) => x.entra)).size === lista.length
      && new Set(coinvolti).size === coinvolti.length) ordine = scambi.length ? { tipo: 'cambi', lista, scambi } : { tipo: 'cambi', lista }
  }
  else if (grezzo?.tipo === 'sostituto' && Number.isInteger(grezzo.entra)) ordine = { tipo: 'sostituto', entra: grezzo.entra }   // chi entra al posto dell'infortunato
  else if (grezzo?.tipo === 'pilota' && typeof grezzo.attivo === 'boolean') ordine = { tipo: 'pilota', attivo: grezzo.attivo, ...(grezzo.auto === true ? { auto: true } : {}), ...(diSistema && grezzo.espulso === true ? { espulso: true } : {}) }   // espulso: il gioco si ferma (flusso.js)
  if (!ordine) return json(400, { errore: 'Ordine non valido.' })

  for (let giro = 0; giro < 3; giro++) {
    const x = await partitaDi(db, userId, fixtureId)
    if (x.errore) return x.errore
    if (x.lato == null) return json(403, { errore: 'Questa partita non è della tua squadra.' })
    const ora = adesso(x.pl.inizio, null, x.orario)
    if (ora.dove === 'attesa') return json(409, { errore: 'La partita non è ancora cominciata.' })
    const da = ora.dove === 'fine' ? null : primoPezzoLibero(ora.s, x.orario)
    if (!da) return json(409, { errore: 'Troppo tardi: la partita è finita.' })
    const fatti = x.pl.ordini as Ordine[], lato = x.lato as number
    // «solo se guido»: la pagina che si chiude rida' la squadra al secondo solo se la stava guidando l'allenatore
    if (soloSeGuido) { const u = fatti.filter((o) => o.lato === lato && o.ordine.tipo === 'pilota').pop(); if (!u || u.ordine.attivo) return json(200, { ok: true, niente: true }) }
    // l'allenatore espulso non da' piu' ordini (l'unico che passa e' ridare la squadra al secondo: lo manda il server)
    const arb = (x.pl.arbitro as Riga[] | null)?.[lato]
    if (!diSistema && arb && avanzaArbitro(arb, Date.now()).espulso) {
      if (!arb.espulso) await frase(db, userId, fixtureId, null)   // scaduto adesso: si registra e la squadra torna al secondo
      return json(403, { errore: 'Sei stato espulso: la squadra la guida il secondo.' })
    }
    const foto = fotografia(x.pl.squadre, x.pl.seme, fatti, ora.tm, ora.r, ora.dove, x.opz), sq = foto.sq[lato]

    if (ordine.tipo === 'tattica') {
      const ultima = fatti.filter((o) => o.lato === lato && o.ordine.tipo === 'tattica').reduce((m, o) => Math.max(m, o.quando ?? 0), 0)
      const manca = Math.ceil(SEC_FRA_TATTICHE - (Date.now() - ultima) / 1000)
      if (manca > 0) return json(429, { errore: `Aspetta ${manca} secondi prima di un altro ordine tattico.` })
    } else if (ordine.tipo === 'cambio' || ordine.tipo === 'cambi') {
      // gli ordini di cambio non ancora entrati contano: quelli gia' in coda nel motore e quelli dati negli ultimi
      // secondi, che valgono da un pezzo che deve ancora andare in onda (un ordine «cambi» vale per ognuno dei suoi)
      const singoli = (o: Riga): Riga[] => (o.tipo === 'cambi' ? (o.lista as Riga[]) : o.tipo === 'cambio' ? [o] : [])
      const inAttesa = [...sq.ordini.filter((o: Riga) => o.tipo === 'cambio'), ...fatti.filter((o) => o.lato === lato && (o.tm > ora.tm || (o.tm === ora.tm && o.k * PEZZO > ora.r))).flatMap((o) => singoli(o.ordine))]
      const nuoviCambi = singoli(ordine)
      if (sq.cambi + inAttesa.length + nuoviCambi.length > 5) return json(409, { errore: sq.cambi + inAttesa.length >= 5 ? 'Hai finito i cambi.' : 'Non ti restano abbastanza cambi.' })
      for (const c of nuoviCambi) {
        if (inAttesa.some((o: Riga) => o.esce === c.esce || o.entra === c.entra)) return json(409, { errore: 'Per uno di questi giocatori c’è già un cambio in attesa.' })
        if (!sq.inCampo.some((g: Riga) => g.id === c.esce)) return json(409, { errore: 'Chi deve uscire non è in campo.' })
        if (!sq.panchina.some((g: Riga) => g.id === c.entra)) return json(409, { errore: 'Chi deve entrare non è in panchina.' })
      }
      // gli scambi di posto: fra chi sara' in campo dopo i cambi (chi resta, o chi entra con questo ordine), mai il portiere
      const esconoOra = new Set([...inAttesa, ...nuoviCambi].map((c: Riga) => c.esce))
      const postoDi = (id: number): string | null => {
        const c = nuoviCambi.find((x) => x.entra === id)
        const g = sq.inCampo.find((x: Riga) => x.id === (c ? c.esce : id))
        return g && (c || !esconoOra.has(id)) ? ((g.rep as string | null) ?? 'MID') : null
      }
      for (const x of ((ordine.scambi ?? []) as Riga[])) {
        const ra = postoDi(x.a as number), rb = postoDi(x.b as number)
        if (!ra || !rb) return json(409, { errore: 'Uno dei giocatori da spostare non sarà in campo.' })
        if (ra === 'GK' || rb === 'GK') return json(409, { errore: 'Il portiere non si sposta: si può solo cambiare.' })
      }
    }
    // Il sostituto di un infortunato: vale solo durante la sosta dell'infortunio della propria squadra, finche' il
    // conto alla rovescia e' aperto. L'ordine si mette DENTRO la sosta (il motore lo legge prima dell'azione in cui
    // entra il cambio) e si riscrivono i pezzi dalla fine della sosta, che nessun telefono ha ancora: li trattiene
    // il cancello (nonPrima, vedi flusso.js e partita_live_guarda).
    let daOrd = da, daTagl = da
    if (ordine.tipo === 'sostituto') {
      if (ora.dove !== 'gioco') return json(409, { errore: 'Non c’è nessun infortunio da sostituire.' })
      const piano = giocaConOrdini(x.pl.squadre, x.pl.seme, fatti, x.opz)
      const sosta = ((piano.regie[ora.tm]?.segmenti ?? []) as Riga[]).find((s) => s.tipo === 'infortunio' && s.scelta && s.lato === lato && (s.r0 as number) <= ora.r + 0.5 && ora.r <= (s.scade as number) + 0.6)
      if (!sosta) return json(409, { errore: 'Troppo tardi: il cambio è già deciso.' })
      if (!sq.panchina.some((g: Riga) => g.id === ordine!.entra)) return json(409, { errore: 'Chi deve entrare non è in panchina.' })
      daOrd = { tm: ora.tm, k: Math.ceil(((sosta.r0 as number) + 0.01) / PEZZO) }
      daTagl = { tm: ora.tm, k: Math.floor((sosta.r1 as number) / PEZZO) }
    }

    // si blocca il seguito (nessun telefono lo riceve finche' non e' riscritto); se qualcun altro sta gia'
    // ricalcolando questa partita si riprova fra un attimo
    const vecchio = new Date(Date.now() - 20000).toISOString()
    const { data: presa } = await db.from('partite_live').update({ blocco_tm: daTagl.tm, blocco_k: daTagl.k, blocco_il: new Date().toISOString() })
      .eq('fixture_id', fixtureId).eq('versione', x.pl.versione).or(`blocco_tm.is.null,blocco_il.lt.${vecchio}`).select('fixture_id')
    if (!presa?.length) { await new Promise((r) => setTimeout(r, 150)); continue }

    const quando = Date.now(), nuovi: Ordine[] = [...fatti]
    // al primo ordine la squadra passa all'allenatore: il secondo non fa piu' cambi ne' tattica finche' non gliela si ridà
    // (chi guida si legge dall'ultimo ordine dato, anche se non e' ancora entrato in vigore)
    const ultimoPilota = fatti.filter((o) => o.lato === lato && o.ordine.tipo === 'pilota').pop()
    const guidaIlSecondo = ultimoPilota ? !!ultimoPilota.ordine.attivo : !!sq.pilota
    if (ordine.tipo !== 'pilota' && ordine.tipo !== 'sostituto' && guidaIlSecondo) nuovi.push({ ...da, lato, ordine: { tipo: 'pilota', attivo: false }, quando })
    nuovi.push({ ...daOrd, lato, ordine, quando })
    const g = giocaConOrdini(x.pl.squadre, x.pl.seme, nuovi, x.opz)
    const pezzi = (taglia(g, daTagl) as Riga[]).map((z) => ({ fixture_id: fixtureId, tm: z.tm, k: z.k, dati: z }))
    // L'ordine puo' aver cambiato come finisce la partita: supplementari che spariscono o compaiono, una serie dei
    // rigori piu' corta. I pezzi di tempi che non esistono piu' si tolgono (nessuno li ha ancora ricevuti: stanno
    // dopo il punto da cui vale l'ordine).
    const orarioNuovo = orarioDi(g.regie) as Tempo[], ultimoTm = orarioNuovo.length - 1
    { const { error } = await db.from('partite_live_pezzi').delete().eq('fixture_id', fixtureId).gt('tm', Math.max(ultimoTm, da.tm)); if (error) throw error }
    if (ultimoTm > da.tm) { const { error } = await db.from('partite_live_pezzi').delete().eq('fixture_id', fixtureId).eq('tm', ultimoTm).gte('k', pezziPerTempo(ultimoTm, orarioNuovo[ultimoTm].dur) as number); if (error) throw error }
    for (let i = 0; i < pezzi.length; i += 300) { const { error } = await db.from('partite_live_pezzi').upsert(pezzi.slice(i, i + 300)); if (error) throw error }
    const { error } = await db.from('partite_live').update({ ordini: nuovi, riepilogo: riepilogo(g.p), orario: orarioNuovo, versione: x.pl.versione + 1, blocco_tm: null, blocco_k: null, blocco_il: null, calcolata_il: new Date().toISOString() }).eq('fixture_id', fixtureId)
    if (error) throw error
    const fra = (orarioNuovo[da.tm]?.da ?? 0) + da.k * PEZZO - (Date.now() - Date.parse(x.pl.inizio)) / 1000
    return json(200, { ok: true, vale_da: da, fra_secondi: Math.max(0, Math.round(fra * 10) / 10) })
  }
  return json(409, { errore: 'La partita si sta aggiornando: riprova fra un attimo.' })
}

type Riga = Record<string, unknown>
type Formazione = { team_id: number; modulo: string; titolari: number[]; panchina: number[]; tribuna: number[] | null; disposizione: string[] | null; ruoli: (string | null)[] | null; compiti: (string | null)[] | null; linea_difensiva: string | null }
type Giocatore = { id: number; pid?: number; nome: string; posizioni: string[]; ovr: number; a: Record<string, number>; fuori: boolean; altezza?: number | null; eta?: number | null; condizione?: number | null }

// il seme della partita: fisso per partita e versione, cosi' la stessa partita si rigioca identica
const semeDi = (fixtureId: number, versione: number) => (fixtureId * 7919 + versione * 104729) % 2147483647

// Stessa regola della simulazione di oggi (simula-giornata, buildLineup): chi e' infortunato, squalificato o non piu'
// in rosa viene rimpiazzato dal migliore nel ruolo, cercato prima in panchina, poi fra chi non sta in nessun elenco;
// la tribuna si tocca solo se altrimenti non si arriva a undici. La panchina si completa fino a 9 senza la tribuna.
// L'indice FTSG (familiarita'), come lo mostra la schermata Formazione (src/components/SchemaTattico.tsx,
// quotaDisposizioneDi): meta' modulo e meta' piano. Il modulo conta le partite con questa disposizione, o eredita dalla
// piu' simile (stessa formula di private.avanza_familiarita); il piano conta le partite con la stessa coppia
// attacco + difesa (tabella piano_xp, dal 14/12/2026). 5 partite = pieno.
const FAM_PIENA = 5
const resaFamiliarita = (distanza: number) => Math.max(0, Math.min(1, 1 - 1.6 * Math.max(0, Math.min(1, distanza))))
function quotaModulo(xp: Riga[], schema: string[]): number {
  const uguali = (a: string[]) => a.reduce((n, s, i) => n + (s === schema[i] ? 1 : 0), 0)
  const righe = xp.filter((r) => Array.isArray(r.disposizione) && (r.disposizione as string[]).length === 11)
  const esatta = righe.find((r) => uguali(r.disposizione as string[]) === 11)
  if (esatta) return Math.min(1, (esatta.partite_giocate as number) / FAM_PIENA)
  let migliore = 0
  for (const r of righe) migliore = Math.max(migliore, Math.min(1, (r.partite_giocate as number) / FAM_PIENA) * resaFamiliarita(1 - uguali(r.disposizione as string[]) / 11))
  return Math.min(1, Math.round(migliore * FAM_PIENA) / FAM_PIENA)
}
function familiaritaDi(xpModulo: Riga[], xpPiano: Riga[], slots: string[], piano: Riga | null): number {
  const attacco = (piano?.attacco as string | undefined) ?? 'equilibrato', difesa = (piano?.difesa as string | undefined) ?? 'equilibrato'
  const riga = xpPiano.find((r) => r.attacco === attacco && r.difesa === difesa)
  const quotaPiano = Math.min(1, ((riga?.partite_giocate as number | undefined) ?? 0) / FAM_PIENA)
  return Math.round(((quotaModulo(xpModulo, slots) + quotaPiano) / 2) * 100) / 100
}

function squadra(nome: string, sigla: string | null, f: Formazione, rosa: Giocatore[], battitori: Riga | null = null, piano: Riga | null = null, xpModulo: Riga[] = [], xpPiano: Riga[] = []) {
  const slots = f.disposizione && f.disposizione.length === 11 ? f.disposizione : (MODULI as Record<string, string[]>)[f.modulo]
  if (!slots || slots.length !== 11 || f.titolari.length !== 11) throw new Error(`formazione non valida (modulo ${f.modulo})`)
  const perId = new Map(rosa.map((g) => [g.id, g]))
  const riserve = f.panchina.map((id) => perId.get(id)).filter((g): g is Giocatore => Boolean(g))
  const inTribuna = new Set(f.tribuna ?? []), inElenco = new Set([...f.titolari, ...f.panchina])
  const fuoriElenco = rosa.filter((g) => !inTribuna.has(g.id) && !inElenco.has(g.id))
  const undici: Array<Giocatore | undefined> = f.titolari.map((id) => perId.get(id))
  const rimpiazzi: Array<{ esce: string; entra: string }> = []
  for (let i = 0; i < undici.length; i++) {
    const attuale = undici[i]
    if (attuale && !attuale.fuori) continue
    const inCampo = new Set(undici.filter(Boolean).map((g) => g!.id))
    const libero = (g: Giocatore) => !g.fuori && !inCampo.has(g.id)
    const candidati = [riserve.filter(libero), fuoriElenco.filter(libero), rosa.filter(libero)].find((gruppo) => gruppo.length > 0) ?? []
    if (candidati.length === 0) continue
    let migliore = candidati[0]
    for (const c of candidati) if (ovrEfficace(c, slots[i]) > ovrEfficace(migliore, slots[i])) migliore = c
    rimpiazzi.push({ esce: attuale ? attuale.nome : 'giocatore non piu’ in rosa', entra: migliore.nome })
    undici[i] = migliore
  }
  if (undici.some((g) => !g)) throw new Error('rosa insufficiente per arrivare a undici')
  const titolari = undici as Giocatore[], inCampo = new Set(titolari.map((g) => g.id))
  const panchina: Giocatore[] = [], inPanchina = new Set<number>()
  const siede = (g: Giocatore) => { if (panchina.length >= 9 || g.fuori || inCampo.has(g.id) || inPanchina.has(g.id)) return; panchina.push(g); inPanchina.add(g.id) }
  riserve.forEach(siede); [...fuoriElenco].sort((a, b) => b.ovr - a.ovr).forEach(siede)
  const pulito = ({ fuori: _f, ...g }: Giocatore) => g
  return {
    nome, sigla: sigla ?? nome.slice(0, 3).toUpperCase(), slots, titolari: titolari.map(pulito), panchina: panchina.map(pulito), rimpiazzi,
    medicoAff: 0,   // il reparto medico sugli affaticamenti (in %): lo mette chi prepara la partita
    medicoInf: 0,   // il reparto medico sugli infortuni in partita (in %): idem
    // il piano partita (tabella team_piano): piano d'attacco, stile di difesa (che decide linea e pressing),
    // mentalita' da -5 a +5 e velocita' di manovra da 0 a 10. Le vecchie tattiche della formazione (stile, linea,
    // ampiezza, velocita') non contano piu' dal 14/12/2026: restano solo ruoli e compiti.
    piano: (piano?.attacco as string | undefined) ?? 'equilibrato', difesa: (piano?.difesa as string | undefined) ?? 'equilibrato',
    mentalita: (piano?.mentalita as number | undefined) ?? 0, velocita: (piano?.velocita as number | undefined) ?? 5,
    // l'indice FTSG prima della partita (0..1): sotto il pieno i giocatori di movimento rendono un po' meno
    familiarita: familiaritaDi(xpModulo, xpPiano, slots, piano),
    // la condizione con cui ognuno arriva alla partita pesa sul rendimento (15/12/2026)
    condConta: true,
    ruoli: f.ruoli && f.ruoli.length === 11 ? f.ruoli : null,
    compiti: f.compiti && f.compiti.length === 11 ? f.compiti : null,
    pilota: true,
    // chi batte punizioni, angoli e rigori, se l'allenatore l'ha scelto (tabella team_battitori)
    battitori: battitori ? { rigori: battitori.rigori ?? null, punizioni: battitori.punizioni ?? null, angoli: battitori.angoli ?? null } : null,
  }
}

// La partita finita, tradotta per la simulazione ufficiale (motore-live/ufficiale.js) e salvata in
// partite_live.ufficiale. Si rigioca dagli ordini registrati: stesso seme e stessi ordini = stessa partita che gli
// allenatori hanno visto. Le Map diventano elenchi di coppie, per stare in un JSON.
// deno-lint-ignore no-explicit-any
async function scriviUfficiale(db: any, fixtureId: number) {
  const { data: pl } = await db.from('partite_live').select('fixture_id, seme, squadre, ordini, inizio, orario, opzioni').eq('fixture_id', fixtureId).maybeSingle()
  if (!pl) return json(404, { errore: 'Questa partita non ha una live.' })
  if (adesso(pl.inizio, null, pl.orario).dove !== 'fine') return json(409, { errore: 'La partita non è ancora finita.' })
  const { data: fx } = await db.from('fixtures').select('home_team_id, away_team_id, campo_neutro').eq('id', fixtureId).single()
  const g = giocaConOrdini(pl.squadre, pl.seme, pl.ordini, opzioniDi(pl, !!fx.campo_neutro))
  const r = risultatoUfficiale(g.p) as Riga
  const piatto = (o: Riga) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v instanceof Map ? [...v] : v]))
  const perGiocatore = r.perGiocatore as Record<string, Riga>
  const pg = pagelleLive(g.p)
  const ufficiale = {
    v: 1,
    risultato: { ...r, perGiocatore: { casa: piatto(perGiocatore.casa), ospite: piatto(perGiocatore.ospite) } },
    cronaca: cronacaUfficiale(g.p, [fx.home_team_id, fx.away_team_id]),
    pagelle: [...pg.voti].map(([id, x]) => ({ id, ...(x as Riga) })), migliore: pg.migliore,
    dopo: [...dopoPartita(g.p)].map(([id, x]) => ({ id, ...(x as Riga) })),
    titolari: { casa: (pl.squadre[0].titolari as Riga[]).map((x) => x.id), ospite: (pl.squadre[1].titolari as Riga[]).map((x) => x.id) },
  }
  const { error } = await db.from('partite_live').update({ ufficiale, ufficiale_il: new Date().toISOString() }).eq('fixture_id', fixtureId)
  if (error) throw error
  return json(200, { ok: true, fixture_id: fixtureId, gol: [r.golC, r.golO], eventi: ufficiale.cronaca.length, voti: ufficiale.pagelle.length })
}

export default {
  fetch: withSupabase({ auth: ['secret', 'none'], env: { secretKeys: CHIAVE_SEGRETA ? { default: CHIAVE_SEGRETA } : {} } }, async (req, ctx) => {
    try {
      if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
      if (req.method !== 'POST') return Response.json({ error: 'Metodo non consentito.' }, { status: 405 })
      const body = await req.json().catch(() => ({})) as { azione?: string; league_id?: number; giornata?: number; fixture_id?: number; inizio?: string; ordine?: Riga; come_utente?: string; indice?: number; id_frase?: string; rivedi_s?: number; seme?: number; solo_se_guido?: boolean }
      if (body.azione === 'stato' || body.azione === 'ordina' || body.azione === 'frase') {
        // il sistema puo' agire per conto di un allenatore (prove automatiche, squadre guidate da un programma)
        const userId = ctx.authMode === 'secret' && typeof body.come_utente === 'string' ? body.come_utente : await utenteDalToken(req)
        if (!userId) return json(401, { errore: 'Accedi per guardare la partita.' })
        const fixtureId = Number(body.fixture_id)
        if (!Number.isInteger(fixtureId)) return json(400, { errore: 'Manca la partita.' })
        if (body.azione === 'frase') return await frase(ctx.supabaseAdmin, userId, fixtureId, body.indice, body.id_frase ?? null)
        return body.azione === 'stato' ? await statoPartita(ctx.supabaseAdmin, userId, fixtureId, typeof body.rivedi_s === 'number' ? body.rivedi_s : null) : await daiOrdine(ctx.supabaseAdmin, userId, fixtureId, body.ordine ?? {}, false, body.solo_se_guido === true)
      }
      if (ctx.authMode !== 'secret') return Response.json({ error: 'Solo il sistema.' }, { status: 403 })
      if (body.azione === 'ufficiale') return await scriviUfficiale(ctx.supabaseAdmin, Number(body.fixture_id))
      if (body.azione !== 'prepara') return Response.json({ error: 'Azione sconosciuta.' }, { status: 400 })
      const leagueId = Number(body.league_id), giornata = Number(body.giornata)
      if (!Number.isInteger(leagueId) || !Number.isInteger(giornata)) return Response.json({ error: 'Servono league_id e giornata.' }, { status: 400 })
      const db = ctx.supabaseAdmin

      const { data: lega } = await db.from('leagues').select('id, partita_live').eq('id', leagueId).single()
      if (!lega || !(lega as Riga).partita_live) return Response.json({ error: 'In questa lega la partita live non e’ accesa.' }, { status: 409 })
      const { data: stagione } = await db.from('seasons').select('id').eq('league_id', leagueId).order('id', { ascending: false }).limit(1).single()
      const { data: tutte, error: e1 } = await db.from('fixtures').select('id, home_team_id, away_team_id, campo_neutro, stato, data_sim, bracket_tie_id, mano')
        .eq('league_id', leagueId).eq('season_id', (stagione as Riga).id).eq('giornata', giornata).order('id')
      if (e1) throw e1
      const partite = (tutte ?? []).filter((p) => !body.fixture_id || p.id === Number(body.fixture_id))
      const inizioChiesto = body.inizio && !Number.isNaN(Date.parse(body.inizio)) ? new Date(body.inizio).toISOString() : null
      if (!partite?.length) return Response.json({ league_id: leagueId, giornata, partite: [] })
      const idSquadre = [...new Set(partite.flatMap((p) => [p.home_team_id, p.away_team_id]))]
      // Supplementari e rigori: solo nelle partite di tabellone che devono dare un vincitore, cioe' il ritorno (se
      // la somma con l'andata e' pari) e la finale in gara secca, che parte da zero. Stessa regola della simulazione
      // ufficiale (simula-giornata): nell'andata i ruoli erano invertiti, quindi lo scarto di chi ora gioca in casa
      // e' gol_away meno gol_home. In campionato mai.
      // deno-lint-ignore no-explicit-any
      const decisive: any[] = partite.filter((f: any) => f.bracket_tie_id != null && f.mano === 2)
      const scartoAndata = new Map<number, number>()
      if (decisive.length) {
        const { data: andate, error: eA } = await db.from('fixtures').select('bracket_tie_id, matches(gol_home, gol_away)').in('bracket_tie_id', decisive.map((f) => f.bracket_tie_id)).eq('mano', 1)
        if (eA) throw eA
        const perTie = new Map<number, { gol_home: number; gol_away: number }>()
        // deno-lint-ignore no-explicit-any
        for (const r of (andate ?? []) as any[]) { const m = Array.isArray(r.matches) ? r.matches[0] : r.matches; if (m) perTie.set(r.bracket_tie_id, m) }
        for (const f of decisive) { const a = perTie.get(f.bracket_tie_id as number); scartoAndata.set(f.id, a ? a.gol_away - a.gol_home : 0) }
      }

      // Formazione della giornata; se una squadra non l'ha salvata vale l'ultima precedente (prima quelle fatte a mano),
      // come nella simulazione di oggi. La rosa si legge intera: serve per rimpiazzare gli indisponibili.
      const CAMPI = 'team_id, giornata, modulo, titolari, panchina, tribuna, disposizione, ruoli, compiti, linea_difensiva'
      const [{ data: squadre }, { data: formazioni, error: e2 }, { data: precedenti, error: e2b }, { data: istanze, error: e3 }] = await Promise.all([
        db.from('teams').select('id, nome, sigla').in('id', idSquadre),
        db.from('lineups').select(CAMPI).eq('league_id', leagueId).eq('giornata', giornata).in('team_id', idSquadre),
        db.from('lineups').select(CAMPI).eq('league_id', leagueId).lt('giornata', giornata).in('team_id', idSquadre).order('automatica', { ascending: true }).order('giornata', { ascending: false }),
        db.from('player_instances').select('id, team_id, player_id, overall_corrente, eta_corrente, condizione, posizioni_override, infortunato_fino_a, squalificato_fino_a, numero_maglia').eq('league_id', leagueId).in('team_id', idSquadre).is('prestito_id', null),
      ])
      if (e2) throw e2; if (e2b) throw e2b; if (e3) throw e3
      const perSquadra = new Map<number, Formazione>()
      for (const f of [...(formazioni ?? []), ...(precedenti ?? [])]) if (!perSquadra.has(f.team_id as number)) perSquadra.set(f.team_id as number, f as unknown as Formazione)
      const [{ data: anagrafe, error: e4 }, { data: attributi, error: e5 }] = await Promise.all([
        db.from('players').select('id, nome, posizioni, overall, foto_url, altezza').in('id', [...new Set((istanze ?? []).map((i) => i.player_id))]),
        db.rpc('attributi_correnti', { p_instance_ids: (istanze ?? []).map((i) => i.id) }),
      ])
      if (e4) throw e4; if (e5) throw e5
      const perAnagrafe = new Map((anagrafe ?? []).map((p) => [p.id as number, p]))
      const perAttributi = new Map(((attributi ?? []) as Array<{ instance_id: number; attributi: Record<string, number> }>).map((r) => [r.instance_id, r.attributi]))
      const rose = new Map<number, Giocatore[]>()
      const fotoDi = new Map<number, string>()   // per la card del gol: l'indirizzo della foto nel catalogo (pubblico)
      const magliaDi = new Map<number, number>() // il numero di maglia, per la presentazione delle formazioni
      for (const i of istanze ?? []) {
        const p = perAnagrafe.get(i.player_id), a = perAttributi.get(i.id)
        if (!p || !a) continue
        const g = { id: i.id, pid: i.player_id as number, nome: p.nome, posizioni: (i.posizioni_override ?? p.posizioni) as string[], ovr: i.overall_corrente ?? p.overall, a, altezza: (p.altezza as number | null) ?? null, eta: (i.eta_corrente as number | null) ?? null, condizione: (i.condizione as number | null) ?? null, fuori: (i.infortunato_fino_a ?? 0) > 0 || (i.squalificato_fino_a ?? 0) > 0 }
        rose.set(i.team_id, [...(rose.get(i.team_id) ?? []), g])
        if (p.foto_url) fotoDi.set(i.id, p.foto_url as string)
        if (i.numero_maglia != null) magliaDi.set(i.id, i.numero_maglia as number)
      }
      const nomi = new Map((squadre ?? []).map((s) => [s.id as number, s]))
      const { data: scelte } = await db.from('team_battitori').select('team_id, rigori, punizioni, angoli').in('team_id', idSquadre)
      const battitoriDi = new Map(((scelte ?? []) as Riga[]).map((b) => [b.team_id as number, b]))
      // Reparto medico (18/12/2026): sugli affaticamenti del dopo-partita. Stessa formula di private.effetti_ramo:
      // riduzione_affaticamenti_pct = ((livello + 1) / 2, intero) x 10, sale ai livelli dispari, fino al 50%.
      const { data: risorse } = await db.from('team_risorse').select('team_id, livello_medico').in('team_id', idSquadre)
      const medicoAffDi = new Map(((risorse ?? []) as Riga[]).map((r) => [r.team_id as number, Math.floor(((r.livello_medico as number ?? 0) + 1) / 2) * 10]))
      const { data: piani } = await db.from('team_piano').select('team_id, attacco, difesa, mentalita, velocita').in('team_id', idSquadre)
      // e sugli infortuni in partita (20/12/2026): riduzione_infortuni_pct = (livello / 2, intero) x 6, ai livelli pari, fino al 30%.
      const medicoInfDi = new Map(((risorse ?? []) as Riga[]).map((r) => [r.team_id as number, Math.floor((r.livello_medico as number ?? 0) / 2) * 6]))
      const pianoDi = new Map(((piani ?? []) as Riga[]).map((b) => [b.team_id as number, b]))
      const [{ data: xpMod, error: eXm }, { data: xpPia, error: eXp }] = await Promise.all([
        db.from('formation_xp').select('team_id, disposizione, partite_giocate').in('team_id', idSquadre),
        db.from('piano_xp').select('team_id, attacco, difesa, partite_giocate').in('team_id', idSquadre),
      ])
      if (eXm) throw eXm
      if (eXp) throw eXp
      const xpModuloDi = (id: number) => ((xpMod ?? []) as Riga[]).filter((r) => r.team_id === id)
      const xpPianoDi = (id: number) => ((xpPia ?? []) as Riga[]).filter((r) => r.team_id === id)
      const { data: giaFatte } = await db.from('partite_live').select('fixture_id, versione').in('fixture_id', partite.map((p) => p.id))
      const versioni = new Map((giaFatte ?? []).map((r) => [r.fixture_id as number, r.versione as number]))

      const esiti: Riga[] = [], righe: Riga[] = [], pezzi: Riga[] = []
      for (const fx of partite) {
        try {
          const fc = perSquadra.get(fx.home_team_id), fo = perSquadra.get(fx.away_team_id)
          if (!fc || !fo) throw new Error('manca la formazione di una delle due squadre')
          const casa = squadra(nomi.get(fx.home_team_id)?.nome ?? 'Casa', nomi.get(fx.home_team_id)?.sigla ?? null, fc, rose.get(fx.home_team_id) ?? [], battitoriDi.get(fx.home_team_id) ?? null, pianoDi.get(fx.home_team_id) ?? null, xpModuloDi(fx.home_team_id), xpPianoDi(fx.home_team_id))
          const ospite = squadra(nomi.get(fx.away_team_id)?.nome ?? 'Ospite', nomi.get(fx.away_team_id)?.sigla ?? null, fo, rose.get(fx.away_team_id) ?? [], battitoriDi.get(fx.away_team_id) ?? null, pianoDi.get(fx.away_team_id) ?? null, xpModuloDi(fx.away_team_id), xpPianoDi(fx.away_team_id))
          casa.medicoAff = medicoAffDi.get(fx.home_team_id) ?? 0; ospite.medicoAff = medicoAffDi.get(fx.away_team_id) ?? 0
          casa.medicoInf = medicoInfDi.get(fx.home_team_id) ?? 0; ospite.medicoInf = medicoInfDi.get(fx.away_team_id) ?? 0
          // body.seme (solo prove di sistema): un seme scelto a mano, per rigiocare una partita in cui succede una certa cosa
          const versione = (versioni.get(fx.id) ?? 0) + 1, seme = Number.isInteger(body.seme) && body.fixture_id ? (body.seme as number) : semeDi(fx.id, versione)
          const inizio = performance.now()
          const opzioni = { supplementari: scartoAndata.has(fx.id), scartoAndata: scartoAndata.get(fx.id) ?? 0 }
          const g = giocaConOrdini([casa, ospite], seme, [], { campoNeutro: !!fx.campo_neutro, ...opzioni })
          const p = g.p, r = riepilogo(p)
          for (const z of taglia(g)) pezzi.push({ fixture_id: fx.id, tm: z.tm, k: z.k, dati: z })
          // la presentazione prima del calcio d'inizio: gli undici di partenza, col posto, il numero e la foto. Il
          // telefono la riceve 45 secondi prima (partita_live_guarda), non prima: fino ad allora le formazioni restano coperte
          // deno-lint-ignore no-explicit-any
          const presentazione = { squadre: [[casa, fc], [ospite, fo]].map(([s, f]: any[]) => ({ modulo: f.modulo ?? null,
            undici: s.titolari.map((t: Riga, k: number) => ({ id: t.id, pid: t.pid ?? null, nome: t.nome, slot: s.slots[k], ovr: t.ovr, numero: magliaDi.get(t.id as number) ?? null, foto: fotoDi.get(t.id as number) ?? null })) })) }
          righe.push({ fixture_id: fx.id, league_id: leagueId, seme, squadre: [casa, ospite], ordini: [], riepilogo: r, versione, arbitro: [null, null], frasi: [], presentazione, opzioni, orario: orarioDi(g.regie),
            inizio: inizioChiesto ?? fx.data_sim, giocatori: [...g.reg.giocatori.values()].map((x) => ({ ...(x as Riga), foto: fotoDi.get((x as Riga).id as number) ?? null })), calcolata_il: new Date().toISOString() })
          esiti.push({ fixture_id: fx.id, gol: r.gol, azioni: p.eventi.length, rimpiazzi: casa.rimpiazzi.length + ospite.rimpiazzi.length, ms: Math.round(performance.now() - inizio) })
        } catch (e) { esiti.push({ fixture_id: fx.id, saltata: e instanceof Error ? e.message : String(e) }) }
      }
      if (righe.length) { const { error } = await db.from('partite_live').upsert(righe); if (error) throw error }
      // i pezzi: via quelli della versione prima, dentro i nuovi (a blocchi, sono 150 per partita)
      if (righe.length) { const { error } = await db.from('partite_live_pezzi').delete().in('fixture_id', righe.map((x) => x.fixture_id)); if (error) throw error }
      for (let i = 0; i < pezzi.length; i += 300) { const { error } = await db.from('partite_live_pezzi').insert(pezzi.slice(i, i + 300)); if (error) throw error }
      return Response.json({ league_id: leagueId, giornata, partite: esiti })
    } catch (e) {
      console.error('partita-live', e)
      return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
    }
  }),
}
