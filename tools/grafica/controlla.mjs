#!/usr/bin/env node
// Controllo automatico della grafica: apre l'app in un browser senza finestra, su tanti schermi diversi (telefoni,
// iPhone Duo, tablet, PC), passa da tutte le sezioni di tutte le leghe dell'utente, apre le schede interne, il menu,
// la scheda giocatore e la partita animata, e misura i difetti (pagina che scorre di lato, testo tagliato, video
// che si vede a metà, bottoni coperti o troppo piccoli...). Niente screenshot: solo misure. Rapporto in
// tools/grafica/rapporto/rapporto.md.
//
// SOLA LETTURA. Entra con l'utente del committente (sessione creata dal server del Mac, nessuna password), ma niente
// di quello che fa resta nel database: le funzioni del database che possono scrivere si eseguono dentro una
// transazione annullata (l'app riceve la risposta vera, il database torna com'era); inserimenti e modifiche dirette
// alle tabelle, funzioni edge e caricamenti di file vengono fermati prima di partire. Tutto finisce nel rapporto.
//
// Uso (dalla cartella del progetto):
//   node tools/grafica/controlla.mjs                       schermi «rapido», tutte le sezioni, tutte le leghe
//   node tools/grafica/controlla.mjs --schermi=tutti       tutti gli schermi (lento)
//   node tools/grafica/controlla.mjs --schermi=duo --sezioni=table,squad --leghe=63
//   node tools/grafica/controlla.mjs --cartella=../SpecialOne-s4     prova il codice di un'altra worktree
//   node tools/grafica/controlla.mjs --url=http://127.0.0.1:5173     usa un server già acceso
// Altre opzioni: --ispeziona=<selettore css>  --valuta=<espressione js>  --foto=<cartella>  --finto=<rpc>=<json>  --utente=<email>  --senza-extra (niente menu/scheda/partita)  --senza-schede (niente schede interne)
// Esce con codice 1 se ci sono problemi gravi.

import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import { misuraPagina } from './misure.js'
import { GRUPPI, SCHERMI, SOGLIE } from './schermi.mjs'

const QUI = dirname(fileURLToPath(import.meta.url))
const RADICE = resolve(QUI, '../..')

// --- Opzioni -----------------------------------------------------------------------------------------------------

const arg = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true] }))
const UTENTE = arg.utente ?? 'cr.96bc@gmail.com'
if (!/^[^\s'"@]+@[^\s'"@]+$/.test(UTENTE)) throw new Error('email non valida')
const nomiSchermi = (GRUPPI[arg.schermi ?? 'rapido'] ?? String(arg.schermi).split(',')).filter((n) => { if (!SCHERMI[n]) console.warn(`schermo sconosciuto: ${n}`); return SCHERMI[n] })
const CARTELLA = resolve(arg.cartella ?? RADICE)
const PORTA = Number(arg.porta ?? 5199)

// Tutte le sezioni del gioco, lette dal tipo GameView in GameNav.tsx della cartella che si prova (così una sezione
// nuova entra nel controllo da sola), tranne draft e off-season che hanno senso solo in quelle fasi.
function sezioniDelCodice() {
  const testo = readFileSync(join(CARTELLA, 'src/components/GameNav.tsx'), 'utf8')
  const tipo = testo.match(/export type GameView\s*=([^\n]+)/)
  if (!tipo) throw new Error('tipo GameView non trovato in GameNav.tsx')
  return [...tipo[1].matchAll(/'([a-z0-9_-]+)'/g)].map((m) => m[1]).filter((v) => !['offseason', 'draft'].includes(v))
}
const SEZIONI_TUTTE = sezioniDelCodice()
const SEZIONI = arg.sezioni ? String(arg.sezioni).split(',') : SEZIONI_TUTTE

// --- Configurazione del database del Mac --------------------------------------------------------------------------

function leggiEnv(percorso) {
  const valori = {}
  for (const riga of readFileSync(percorso, 'utf8').split('\n')) {
    const m = riga.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) valori[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return valori
}
const anteprima = leggiEnv(join(homedir(), '.config/specialone/anteprima.env'))
const server = leggiEnv(join(homedir(), 'supabase-spinoff/project/.env'))
const URL_DB = anteprima.ANTEPRIMA_URL
const CHIAVE = anteprima.ANTEPRIMA_CHIAVE
const ADMIN = `http://localhost:${server.KONG_HTTP_PORT}`
if (!URL_DB || !CHIAVE || !server.SERVICE_ROLE_KEY) throw new Error('configurazione del database mancante (anteprima.env o .env del server)')

function sql(query) {
  return execFileSync('docker', ['exec', '-i', 'supabase-db', 'psql', '-U', 'postgres', '-At', '-F', '\t', '-c', query], { encoding: 'utf8' })
    .trim().split('\n').filter(Boolean).map((r) => r.split('\t'))
}

// Funzioni del database che si possono lasciar passare: solo quelle STABLE o IMMUTABLE, che Postgres stesso
// impedisce di scrivere. Tutte le altre vengono fermate.
const LETTURA = new Set(sql(`select proname from pg_proc where pronamespace = 'public'::regnamespace and provolatile in ('s','i')`).map((r) => r[0]))

// Tutte le altre si eseguono davvero, ma dentro una transazione che poi si annulla: l'app riceve la risposta vera
// (molte pagine chiamano funzioni «di stato» che scrivono qualcosa di passaggio) e nel database non resta niente.
// Anche le chiamate verso l'esterno partono solo a transazione confermata (pg_net), quindi non partono.
// Deciso col committente il 5/12/2026. Per ognuna: nomi e tipi dei parametri, e se restituisce un insieme di righe.
const FIRME = new Map()
for (const [nome, insieme, firma] of sql(`select proname, proretset, json_build_object('nomi', coalesce(to_json(proargnames), '[]'), 'modi', to_json(proargmodes), 'tipi', (select json_agg(format_type(t, null) order by o) from unnest(coalesce(proallargtypes, proargtypes::oid[])) with ordinality u(t, o))) from pg_proc where pronamespace = 'public'::regnamespace and provolatile = 'v'`)) {
  const f = JSON.parse(firma)
  const ingressi = (f.tipi ?? []).map((tipo, i) => ({ nome: f.nomi[i], tipo, modo: f.modi ? f.modi[i] : 'i' })).filter((a) => ['i', 'b', 'v'].includes(a.modo))
  if (!FIRME.has(nome)) FIRME.set(nome, [])
  FIRME.get(nome).push({ insieme: insieme === 't', ingressi })
}

function letterale(valore, tipo) {
  if (valore === null || valore === undefined) return `null::${tipo}`
  const etichetta = '$v' + Math.random().toString(36).slice(2, 8) + '$'
  const q = (t) => `${etichetta}${t}${etichetta}`
  if (tipo.endsWith('[]') && Array.isArray(valore)) {
    return `(select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(${q(JSON.stringify(valore))}::jsonb) x)::${tipo}`
  }
  if (typeof valore === 'object') return `${q(JSON.stringify(valore))}::jsonb::${tipo}`
  return `${q(String(valore))}::${tipo}`
}

function eseguiAnnullando(funzione, corpo) {
  const firme = FIRME.get(funzione) ?? []
  const chiavi = Object.keys(corpo ?? {}).filter((k) => /^[a-z_][a-z0-9_]*$/.test(k))
  const firma = firme.find((f) => chiavi.every((k) => f.ingressi.some((a) => a.nome === k))) ?? null
  if (!firma) return Promise.resolve(null)
  const argomenti = chiavi.map((k) => `${k} => ${letterale(corpo[k], firma.ingressi.find((a) => a.nome === k).tipo)}`).join(', ')
  let chiamata = firma.insieme
    ? `select coalesce(json_agg(t), '[]') from public.${funzione}(${argomenti}) t;`
    : `select to_json(public.${funzione}(${argomenti}));`
  // LootOne: i PallOni guadagnati li crea loot_stato quando si apre la pagina, ma qui ogni chiamata e' annullata e
  // all'apertura non esistono piu'. Nella stessa transazione si rifanno e si apre l'ultimo della stessa rarita'.
  if (funzione === 'loot_apri') {
    chiamata = `select public.loot_stato(t.league_id) from public.teams t where t.user_id = '${UID}' and t.league_id in (select league_id from public.loot_palloni where id = ${Number(corpo.p_pallone_id) || 0} union select l.id from public.leagues l where l.lootone_dal is not null) \\g /dev/null
select to_json(public.loot_apri(coalesce(
  (select id from public.loot_palloni where id = ${Number(corpo.p_pallone_id) || 0} and user_id = '${UID}'),
  (select id from public.loot_palloni where user_id = '${UID}' and aperto_il is null order by id desc limit 1))));`
  }
  const copione = [
    'begin;',
    'set local role authenticated;',
    `set local "request.jwt.claims" to '${JSON.stringify({ sub: UID, role: 'authenticated', email: UTENTE })}';`,
    `set local "request.jwt.claim.sub" to '${UID}';`,
    chiamata,
    'rollback;',
  ].join('\n')
  return new Promise((risolvi) => {
    const p = spawn('docker', ['exec', '-i', 'supabase-db', 'psql', '-U', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1'])
    let uscita = '', errore = ''
    p.stdout.on('data', (d) => { uscita += d })
    p.stderr.on('data', (d) => { errore += d })
    // Con ON_ERROR_STOP la transazione resta aperta e psql esce: la connessione si chiude e Postgres la annulla.
    p.on('close', (codice) => risolvi(codice === 0 ? { corpo: uscita.trim() || 'null' } : { errore: errore.trim().split('\n')[0] }))
    p.stdin.end(copione)
  })
}

// Leghe, squadra dell'utente, una partita già vista da più di un giorno e una squadra avversaria per ogni lega.
const [[UID]] = sql(`select id from auth.users where email = '${UTENTE}'`)
const filtroLeghe = arg.leghe ? String(arg.leghe).split(',').map(Number) : null
const LEGHE = sql(`select t.league_id, t.id, l.nome, l.stato from public.teams t join public.leagues l on l.id = t.league_id where t.user_id = '${UID}' and l.stato in ('stagione','conclusa') order by t.league_id`)
  .map(([lega, squadra, nome]) => ({ lega: Number(lega), squadra: Number(squadra), nome }))
  .filter((l) => !filtroLeghe || filtroLeghe.includes(l.lega))
  .map((l) => {
    const partita = sql(`select m.id from public.matches m join public.fixtures f on f.id = m.fixture_id where f.league_id = ${l.lega} and ${l.squadra} in (f.home_team_id, f.away_team_id) and m.simulata_il < now() - interval '1 day' order by m.simulata_il desc limit 1`)[0]?.[0]
    const avversaria = sql(`select id from public.teams where league_id = ${l.lega} and id <> ${l.squadra} order by id limit 1`)[0]?.[0]
    const live = sql(`select pl.fixture_id from public.partite_live pl join public.fixtures f on f.id = pl.fixture_id where pl.league_id = ${l.lega} and ${l.squadra} in (f.home_team_id, f.away_team_id) and pl.inizio < now() - interval '1 hour' order by pl.inizio desc limit 1`)[0]?.[0]
    return { ...l, partita: partita ? Number(partita) : null, avversaria: avversaria ? Number(avversaria) : null, live: live ? Number(live) : null }
  })

// --- Sessione dell'utente, senza password ---------------------------------------------------------------------------

async function creaSessione() {
  const intestazioni = { apikey: server.SERVICE_ROLE_KEY, Authorization: `Bearer ${server.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }
  const link = await (await fetch(`${ADMIN}/auth/v1/admin/generate_link`, { method: 'POST', headers: intestazioni, body: JSON.stringify({ type: 'magiclink', email: UTENTE }) })).json()
  if (!link.hashed_token) throw new Error('accesso non generato: ' + JSON.stringify(link).slice(0, 200))
  const s = await (await fetch(`${ADMIN}/auth/v1/verify`, { method: 'POST', headers: { apikey: server.ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'magiclink', token_hash: link.hashed_token }) })).json()
  if (!s.access_token) throw new Error('sessione non creata: ' + JSON.stringify(s).slice(0, 200))
  return { ...s, expires_at: s.expires_at ?? Math.floor(Date.now() / 1000) + (s.expires_in ?? 3600) }
}

async function chiudiSessione(sessione) {
  await fetch(`${ADMIN}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: server.ANON_KEY, Authorization: `Bearer ${sessione.access_token}` } }).catch(() => {})
}

// --- Server dell'app -------------------------------------------------------------------------------------------------

async function accendiServer() {
  if (arg.url) return { indirizzo: String(arg.url).replace(/\/$/, ''), spegni: () => {} }
  const processo = spawn('npx', ['vite', '--port', String(PORTA), '--strictPort', '--host', '127.0.0.1'], {
    cwd: CARTELLA, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    // L'app parla al database del Mac (le variabili già presenti vincono su .env.local). I file esterni (R2) restano
    // come li configura il codice provato: niente VITE_MEDIA_URL forzato.
    env: { ...process.env, VITE_SUPABASE_URL: URL_DB, VITE_SUPABASE_PUBLISHABLE_KEY: CHIAVE },
  })
  let uscita = ''
  processo.stdout.on('data', (d) => { uscita += d })
  processo.stderr.on('data', (d) => { uscita += d })
  const indirizzo = `http://127.0.0.1:${PORTA}`
  const spegni = () => { try { process.kill(-processo.pid, 'SIGTERM') } catch { /* già spento */ } }
  for (let i = 0; i < 120; i++) {
    if (processo.exitCode !== null) throw new Error('il server di sviluppo non parte:\n' + uscita)
    if (await fetch(indirizzo).then((r) => r.ok).catch(() => false)) return { indirizzo, spegni }
    await new Promise((r) => setTimeout(r, 500))
  }
  spegni()
  throw new Error('il server di sviluppo non risponde dopo 60 secondi')
}

// Il browser: quello di Playwright se c'è, altrimenti l'ultimo già scaricato sul Mac (evita un download).
function percorsoWebkit() {
  if (existsSync(webkit.executablePath())) return undefined
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  const wk = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith('webkit-')).sort().pop() : null
  return wk ? join(cache, wk, 'pw_run.sh') : undefined
}

function percorsoBrowser() {
  if (existsSync(chromium.executablePath())) return undefined
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  const shell = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop() : null
  return shell ? join(cache, shell, 'chrome-headless-shell-mac-arm64/chrome-headless-shell') : undefined
}

// --- Guardia: niente scritture ------------------------------------------------------------------------------------

const bloccate = new Map()
const annullate = new Map()

async function guardia(route) {
  const req = route.request()
  const url = new URL(req.url())
  const metodo = req.method()
  const percorso = url.pathname
  const blocca = (corpo, stato = 200) => {
    const chiave = `${metodo} ${percorso.replace(/\/rest\/v1\//, '').replace(/\/[0-9a-f-]{20,}/g, '/…')}`
    bloccate.set(chiave, (bloccate.get(chiave) ?? 0) + 1)
    return route.fulfill({ status: stato, contentType: 'application/json', body: corpo })
  }
  if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS') return route.continue()
  if (percorso.startsWith('/rest/v1/rpc/')) {
    const funzione = percorso.split('/').pop()
    // --finto=funzione=<json>: risposta di prova per una funzione (per vedere uno stato che il database non ha).
    const finta = String(arg.finto ?? '').startsWith(funzione + '=') ? String(arg.finto).slice(funzione.length + 1) : null
    if (finta !== null) return route.fulfill({ status: 200, contentType: 'application/json', body: finta })
    if (LETTURA.has(funzione)) return route.continue()
    let corpo = {}
    try { corpo = req.postDataJSON() ?? {} } catch { /* senza corpo */ }
    const esito = await eseguiAnnullando(funzione, corpo)
    if (!esito) return blocca('null')
    annullate.set(`rpc/${funzione}`, (annullate.get(`rpc/${funzione}`) ?? 0) + 1)
    // Un errore della funzione torna all'app come lo restituirebbe il server (400 col messaggio).
    if (esito.errore) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'P0001', message: esito.errore.replace(/^ERROR:\s*/, ''), details: null, hint: null }) })
    return route.fulfill({ status: 200, contentType: 'application/json', body: esito.corpo })
  }
  if (percorso.startsWith('/rest/v1/')) return blocca('[]', metodo === 'POST' ? 201 : 200)
  // Firme e liste dello spazio file sono letture, anche se viaggiano in POST.
  if (percorso.startsWith('/storage/v1/object/sign/') || percorso.startsWith('/storage/v1/object/list/')) return route.continue()
  if (percorso.startsWith('/storage/v1/')) return blocca('{}')
  if (percorso.startsWith('/functions/v1/')) return blocca('{}')
  if (percorso === '/auth/v1/token') return route.continue()
  if (percorso.startsWith('/auth/v1/')) return blocca('{}')
  return route.continue()
}

// --- Attese -------------------------------------------------------------------------------------------------------

function contaRichieste(page) {
  const stato = { inVolo: 0 }
  page.on('request', () => { stato.inVolo++ })
  const fine = () => { stato.inVolo = Math.max(0, stato.inVolo - 1) }
  page.on('requestfinished', fine)
  page.on('requestfailed', fine)
  return stato
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms))

// Pronta = nessuna richiesta in volo, nessun logo di caricamento, e la pagina non cambia più per mezzo secondo.
async function attendiPronta(page, rete, massimo = 12000) {
  const inizio = Date.now()
  let ferma = 0, impronta = ''
  while (Date.now() - inizio < massimo) {
    await pausa(200)
    const { ora, carica } = await page.evaluate(() => ({ ora: `${document.body.innerText.length}|${document.body.getElementsByTagName('*').length}`, carica: document.querySelectorAll('.loading-logo').length > 0 })).catch(() => ({ ora: '', carica: true }))
    if (ora && ora === impronta && rete.inVolo === 0 && !carica) ferma++
    else ferma = 0
    impronta = ora
    if (ferma >= 3) break
  }
  await page.evaluate(() => document.fonts?.ready).catch(() => {})
  await pausa(250)
}

// --- Navigazione: usa la cronologia dell'app (App.tsx ascolta popstate con un'«istantanea» della schermata) ----------

async function vai(page, rete, istantanea) {
  await chiudiFinestre(page, rete)
  await page.evaluate((ist) => {
    const indice = ((history.state && history.state.indice) || 0) + 1
    const state = { indice, istantanea: ist }
    history.pushState(state, '')
    dispatchEvent(new PopStateEvent('popstate', { state }))
    window.scrollTo(0, 0)
  }, { nelMenu: false, showOnboarding: false, modoOnboarding: 'choose', activeLeagueId: null, gameView: 'overview', openMatch: null, viewedTeamId: null, ...istantanea })
  await attendiPronta(page, rete)
  // Finestre che l'app apre da sola entrando (presentazione dell'ultima partita non vista, novità): si chiudono
  // per misurare la sezione. La presentazione della partita si misura a parte, nello scenario della partita.
  await chiudiFinestre(page, rete)
  await page.evaluate(() => window.scrollTo(0, 0))
}

async function chiudiFinestre(page, rete) {
  const aperta = () => page.locator('[aria-modal="true"]:visible, [role="dialog"]:visible, [role="alertdialog"]:visible')
  for (let tentativo = 0; tentativo < 2; tentativo++) {
    for (let i = 0; i < 4; i++) {
      const finestre = aperta()
      const n = await finestre.count().catch(() => 0)
      if (!n) return
      // Prima il bottone di chiusura della finestra (fa quello che farebbe l'utente: per la presentazione della
      // partita segna la partita come vista solo nella memoria della pagina, perché la scrittura è fermata).
      const chiudi = finestre.nth(n - 1).locator('button[aria-label*="hiudi" i]:visible, button[aria-label*="close" i]:visible, button[aria-label^="Torna" i]:visible')
      if (await chiudi.count().catch(() => 0)) await chiudi.first().click({ timeout: 2000 }).catch(() => {})
      else await page.keyboard.press('Escape').catch(() => {})
      await pausa(350)
    }
    // Se qualcosa resta aperto (finestre che non chiudono né col bottone né con Esc), si ricarica la pagina.
    if (!(await aperta().count().catch(() => 0))) return
    await page.reload()
    await attendiPronta(page, rete, 20000)
  }
}

// --- Misura -------------------------------------------------------------------------------------------------------

const risultati = []   // { schermo, scenario, problemi, misure }
const errori = new Map() // messaggio -> Set(scenari)
let scenarioCorrente = 'avvio'

// Le animazioni a durata finita (entrate, scorrimenti) vanno lasciate finire: a metà movimento un elemento può
// essere fuori schermo apposta. Quelle infinite (luci, pulsazioni) non si aspettano.
async function attendiAnimazioni(frame, massimo = 4000) {
  const inizio = Date.now()
  while (Date.now() - inizio < massimo) {
    const inCorso = await frame.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime !== Infinity).length).catch(() => 0)
    if (!inCorso) return
    await pausa(150)
  }
}

async function misura(page, scenario, ripetuta = false) {
  scenarioCorrente = scenario
  // Una pagina vuota può essere un istante di ricaricamento: si aspetta e si rimisura una volta prima di segnalarla.
  if (!ripetuta && await page.evaluate(() => document.body.innerText.trim().length < 15 && !document.querySelector('canvas, video, iframe')).catch(() => false)) {
    await pausa(3000)
    return misura(page, scenario, true)
  }
  for (const frame of page.frames()) await attendiAnimazioni(frame)
  const tutti = []
  let misure = null
  const { altezzaDoc, vh } = await page.evaluate(() => ({ altezzaDoc: document.documentElement.scrollHeight, vh: innerHeight }))
  // In cima e in fondo: i controlli su cosa copre cosa valgono solo per quello che è sullo schermo.
  const posizioni = altezzaDoc > vh * 1.3 ? [0, altezzaDoc - vh] : [0]
  for (const y of posizioni) {
    await page.evaluate((y) => window.scrollTo(0, y), y)
    await pausa(y ? 300 : 50)
    const r = await page.evaluate(misuraPagina, { soglie: SOGLIE, scorrimento: y, margini: SCHERMI[page.__schermo]?.margini ?? {} }).catch((e) => ({ problemi: [{ tipo: 'misura-fallita', gravita: 'medio', dove: 'pagina', testo: '', dettaglio: e.message.slice(0, 160) }], misure: null }))
    misure ??= r.misure
    tutti.push(...r.problemi)
    // Dentro gli iframe grandi (la partita live gira in un iframe): stesse misure, nel loro schermo.
    for (const frame of page.frames()) {
      if (frame === page.mainFrame()) continue
      const grande = await frame.frameElement().then((el) => el.evaluate((f) => { const q = f.getBoundingClientRect(); return q.width * q.height > innerWidth * innerHeight * 0.3 })).catch(() => false)
      if (!grande) continue
      const ri = await frame.evaluate(misuraPagina, { soglie: SOGLIE, scorrimento: 0, margini: SCHERMI[page.__schermo]?.margini ?? {} }).catch(() => null)
      if (ri) tutti.push(...ri.problemi.map((p) => ({ ...p, dove: `iframe › ${p.dove}` })))
    }
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  // --ispeziona=<selettore>: posizione, misure e stili principali dei primi elementi trovati (per correggere).
  if (arg.ispeziona) {
    const trovati = await page.evaluate((sel) => [...document.querySelectorAll(sel)].slice(0, 3).map((el) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el)
      const figli = [...el.children].slice(0, 8).map((c) => { const q = c.getBoundingClientRect(); return `${c.tagName.toLowerCase()}.${String(c.className).split(' ')[0]} x${Math.round(q.left)} y${Math.round(q.top)} ${Math.round(q.width)}×${Math.round(q.height)}` })
      return { el: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')}`, rett: `x${Math.round(r.left)} y${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`, display: s.display, griglia: s.gridTemplateColumns, posizione: s.position, overflow: s.overflow, testo: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 60), figli }
    }), String(arg.ispeziona)).catch(() => [])
    if (trovati.length) console.log(`\n[${page.__schermo}] ${scenario}\n` + JSON.stringify(trovati, null, 1))
  }
  // --valuta=<espressione>: un'espressione JavaScript calcolata nella pagina (puo' essere asincrona), stampata col risultato.
  if (arg.valuta) {
    const v = await page.evaluate((x) => (0, eval)(x), String(arg.valuta)).catch((e) => `errore: ${e.message.slice(0, 160)}`)
    console.log(`\n[${page.__schermo}] ${scenario} → ${JSON.stringify(v)}`)
  }
  // --foto=<cartella>: una foto della schermata (per farla vedere al committente; non serve alle misure).
  if (arg.foto && !scenario.includes('menu iniziale')) {
    const nome = `${page.__schermo}-${scenario.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`
    await page.screenshot({ path: join(String(arg.foto), nome) }).catch(() => {})
  }
  // Lo stesso difetto visto in cima e in fondo conta una volta.
  const visti = new Set()
  const problemi = tutti.filter((p) => { const k = `${p.tipo}|${p.dove}|${p.testo}`; if (visti.has(k)) return false; visti.add(k); return true })
  risultati.push({ schermo: page.__schermo, scenario, problemi, misure })
  const g = problemi.filter((p) => p.gravita === 'grave').length
  process.stdout.write(g ? '✗' : problemi.some((p) => p.gravita === 'medio') ? '·' : '✓')
}

// Un difetto che non è una misura della pagina (es. un gesto che non funziona): entra nel rapporto come gli altri.
function segnala(page, scenario, tipo, gravita, dove, dettaglio) {
  risultati.push({ schermo: page.__schermo, scenario, problemi: [{ tipo, gravita, dove, testo: '', dettaglio }], misure: null })
  process.stdout.write(gravita === 'grave' ? '✗' : '·')
}

// Trascina un dito da (x1,y) a (x2,y): sul telefono con eventi touch veri, sul PC col mouse.
async function trascinaDito(page, x1, x2, y, passi = 24) {
  if (SCHERMI[page.__schermo]?.telefono && arg.motore !== 'webkit') {
    const cdp = await page.context().newCDPSession(page)
    const punto = (x) => [{ x: Math.round(x), y: Math.round(y) }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punto(x1) })
    for (let i = 1; i <= passi; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punto(x1 + (x2 - x1) * i / passi) }); await pausa(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach().catch(() => {})
  } else {
    await page.mouse.move(x1, y); await page.mouse.down()
    for (let i = 1; i <= passi; i++) { await page.mouse.move(x1 + (x2 - x1) * i / passi, y); await pausa(16) }
    await page.mouse.up()
  }
}

// Apertura di un PallOne di LootOne: loot_apri gira nella transazione annullata (il premio torna vero, niente salvato).
// Si misura il filmato dell'apertura e poi il premio.
async function apriPallone(page, rete, l) {
  const scenario = `${l.nome} › apertura PallOne`
  await vai(page, rete, { activeLeagueId: l.lega, gameView: 'lootone' })
  const apri = page.locator('button.loot-apri:visible:not([disabled])')
  if (!await apri.count()) return // nessun PallOne da aprire, o LootOne spento in questa lega
  await apri.first().click({ timeout: 3000 }).catch(() => {})
  for (let i = 1; i <= 4; i++) {
    await pausa(1500)
    await misura(page, `${scenario}: filmato ${i * 1.5}s`)
  }
  await pausa(4000)
  await attendiPronta(page, rete, 6000)
  await misura(page, `${scenario}: premio`)
  // il premio resta a schermo finche' non si chiude, e intanto le schede di LootOne non rispondono
  const chiudi = page.locator('.loot-palco button:visible', { hasText: 'Chiudi' })
  if (await chiudi.count()) { await chiudi.first().click({ timeout: 3000 }).catch(() => {}); await attendiPronta(page, rete, 4000) }
}

// Scheda di uno stadio nella ColleziOne (prima uno animato, se c'e'), con ogni immagine della sua galleria.
async function apriStadio(page, rete, l) {
  const scenario = `${l.nome} › stadio in collezione`
  await vai(page, rete, { activeLeagueId: l.lega, gameView: 'lootone' })
  const scheda = page.locator('button:visible', { hasText: 'ColleziOne' })
  if (!await scheda.count()) return
  await scheda.first().click({ timeout: 3000 }).catch(() => {})
  await attendiPronta(page, rete, 6000)
  const animato = page.locator('button.col-tessera.is-stadio:visible:has(.col-tessera__anim)')
  const stadio = (await animato.count()) ? animato : page.locator('button.col-tessera.is-stadio:visible')
  if (!await stadio.count()) return
  await stadio.first().click({ timeout: 3000 }).catch(() => {})
  await attendiPronta(page, rete, 6000)
  await misura(page, scenario)
  const mini = page.locator('.col-galleria__mini button:visible')
  const quante = Math.min(await mini.count(), 6)
  for (let k = 1; k < quante; k++) {
    await mini.nth(k).click({ timeout: 3000 }).catch(() => {})
    await pausa(1200)
    await misura(page, `${scenario}: immagine ${k + 1}`)
  }
}

async function apriBustina(page, rete, l) {
  const scenario = `${l.nome} › apertura bustina`
  await vai(page, rete, { activeLeagueId: l.lega, gameView: 'album' })
  const compra = page.locator('.alb-compra:not(.alb-compra--piccola):visible:not([disabled])')
  if (!await compra.count()) return // album spento in questa lega o crediti finiti
  await compra.first().click({ timeout: 3000 }).catch(() => {})
  const bustina = page.locator('.alb-apertura .pk')
  if (!await bustina.waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    const msg = await page.locator('.bet-errore, [role="alert"]').first().innerText().catch(() => '')
    segnala(page, scenario, 'bustina-non-compare', 'grave', '.alb-apertura', msg || 'dopo «Compra» la bustina non compare entro 8 secondi')
    return
  }
  await attendiAnimazioni(page.mainFrame())
  await misura(page, `${scenario}: bustina chiusa`)
  // Cosa c'è sopra la saldatura da strappare: se non è la bustina, il dito non arriva.
  const r = await bustina.boundingBox()
  const y = r.y + r.height * 0.08
  const sopra = await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return el ? { dentro: !!el.closest('.pack-scena'), nome: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}` } : null }, [r.x + r.width * 0.15, y])
  if (sopra && !sopra.dentro) segnala(page, scenario, 'bustina-coperta', 'grave', sopra.nome, 'la saldatura da strappare è coperta da questo elemento')
  await trascinaDito(page, r.x + r.width * 0.1, r.x + r.width * 1.05, y)
  const aperta = await page.locator('.alb-carte').waitFor({ timeout: 4000 }).then(() => true).catch(() => false)
  if (!aperta) {
    const taglio = await page.locator('.pk__taglio i').evaluate((e) => e.style.width).catch(() => '?')
    segnala(page, scenario, 'bustina-non-si-apre', 'grave', '.pack-scena', `strappo col dito da sinistra a destra: la bustina non si apre (taglio arrivato a ${taglio})`)
    await page.locator('.alb-chiudi').click({ timeout: 2000 }).catch(() => {})
    return
  }
  await attendiAnimazioni(page.mainFrame())
  await misura(page, `${scenario}: figurine coperte`)
  await page.locator('.alb-apertura__azioni button', { hasText: 'Scopri tutte' }).click({ timeout: 3000 }).catch(() => {})
  await pausa(1500)
  await attendiAnimazioni(page.mainFrame())
  await misura(page, `${scenario}: figurine scoperte`)
  await page.locator('.alb-apertura__azioni button', { hasText: 'Chiudi' }).click({ timeout: 3000 }).catch(() => {})
}

// Le schede interne (role="tab") della pagina o della finestra aperta: le apre una per una e misura.
async function misuraSchede(page, rete, scenario, dentro = 'body') {
  if (arg['senza-schede']) return
  const fatte = new Set()
  for (let giro = 0; giro < 12; giro++) {
    const schede = page.locator(`${dentro} [role="tab"]:visible`)
    const n = await schede.count().catch(() => 0)
    let cliccata = false
    for (let i = 0; i < n; i++) {
      const s = schede.nth(i)
      const etichetta = ((await s.getAttribute('aria-label').catch(() => null)) || (await s.innerText().catch(() => '')) || `scheda ${i + 1}`).replace(/\s+/g, ' ').trim().slice(0, 40)
      if (fatte.has(etichetta)) continue
      fatte.add(etichetta)
      if ((await s.getAttribute('aria-selected').catch(() => null)) === 'true') continue
      await s.click({ timeout: 3000 }).catch(() => {})
      await attendiPronta(page, rete, 6000)
      await misura(page, `${scenario} › «${etichetta}»`)
      cliccata = true
      break
    }
    if (!cliccata) break
  }
}

// --- Il giro su uno schermo ----------------------------------------------------------------------------------------

async function giro(browser, indirizzo, sessione, nomeSchermo) {
  const s = SCHERMI[nomeSchermo]
  const contesto = await browser.newContext({
    viewport: { width: s.larghezza, height: s.altezza },
    isMobile: s.telefono, hasTouch: s.telefono, deviceScaleFactor: arg.foto ? 2 : 1,
    locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block',
  })
  const chiave = `sb-${new URL(URL_DB).hostname.split('.')[0]}-auth-token`
  await contesto.addInitScript(([k, v]) => { try { localStorage.setItem(k, v) } catch { /* niente */ } }, [chiave, JSON.stringify(sessione)])
  await contesto.route(/\/(rest|storage|functions|auth)\/v1\//, guardia)
  // Margini di sicurezza finti: Chromium e WebKit da Mac danno sempre 0 per env(safe-area-inset-*), quindi nei file
  // serviti dall'app (codice, stili, pagine come la live) li si sostituisce coi numeri dello schermo.
  const margini = s.margini ?? {}
  if (Object.keys(margini).length) {
    await contesto.route((u) => u.origin === new URL(indirizzo).origin && !/\.(png|jpe?g|webp|gif|svg|mp4|webm|woff2?|mp3|ogg|json)(\?|$)/.test(u.pathname), async (route) => {
      const risposta = await route.fetch().catch(() => null)
      if (!risposta) return route.continue()
      const tipo = risposta.headers()['content-type'] ?? ''
      if (!/javascript|css|html/.test(tipo)) return route.fulfill({ response: risposta })
      const corpo = (await risposta.text()).replace(/env\(\s*safe-area-inset-(top|right|bottom|left)\s*(?:,[^()]*(?:\([^()]*\)[^()]*)*)?\)/g, (_, lato) => `${margini[lato] ?? 0}px`)
      return route.fulfill({ response: risposta, body: corpo })
    })
  }
  const page = await contesto.newPage()
  page.__schermo = nomeSchermo
  const rete = contaRichieste(page)
  const annota = (msg) => { if (!errori.has(msg)) errori.set(msg, new Set()); errori.get(msg).add(`${nomeSchermo}: ${scenarioCorrente}`) }
  page.on('pageerror', (e) => { if (process.env.TRACCIA) console.log('TRACCIA', e.stack); annota(`errore: ${e.message.split('\n')[0].slice(0, 200)}`) })
  page.on('console', async (m) => {
    if (m.type() !== 'error' || /Failed to load resource|\[vite\]|Vite server|ws:\/\/127\.0\.0\.1/.test(m.text())) return
    // React scrive i messaggi come modelli con %s: li riempio coi valori veri.
    const valori = await Promise.all(m.args().slice(1).map((a) => a.jsonValue().catch(() => '?')))
    let i = 0
    const testo = m.text().replace(/%[sdo]/g, () => String(valori[i++] ?? '?'))
    annota(`console: ${testo.split('\n')[0].slice(0, 200)}`)
  })

  process.stdout.write(`\n${nomeSchermo} (${s.larghezza}×${s.altezza}) `)
  await page.goto(indirizzo)
  await attendiPronta(page, rete, 20000)
  await misura(page, 'menu iniziale')

  for (const l of LEGHE) {
    for (const sezione of SEZIONI) {
      const ist = { activeLeagueId: l.lega, gameView: sezione, viewedTeamId: sezione === 'team' ? l.squadra : null }
      const nome = `${l.nome} › ${sezione}`
      await vai(page, rete, ist)
      await misura(page, nome)
      await misuraSchede(page, rete, nome)
      // La sezione può aver aperto finestre o cambiato scheda: si riparte puliti alla prossima.
    }
    if (arg['senza-extra']) continue

    // Menu laterale (sul telefono si apre col bottone in alto).
    await vai(page, rete, { activeLeagueId: l.lega, gameView: 'overview' })
    const bottoneMenu = page.locator('button[aria-label="Apri menu"]:visible')
    if (await bottoneMenu.count()) {
      await bottoneMenu.first().click({ timeout: 3000 }).catch(() => {})
      await attendiPronta(page, rete, 4000)
      await misura(page, `${l.nome} › menu laterale`)
    }

    // Scheda giocatore, dalla rosa della propria squadra.
    await vai(page, rete, { activeLeagueId: l.lega, gameView: 'team', viewedTeamId: l.squadra })
    const giocatore = page.locator('button[aria-label^="Scheda di"]:visible')
    if (await giocatore.count()) {
      await giocatore.first().click({ timeout: 3000 }).catch(() => {})
      await attendiPronta(page, rete, 6000)
      await misura(page, `${l.nome} › scheda giocatore`)
      await misuraSchede(page, rete, `${l.nome} › scheda giocatore`, '[aria-modal="true"]')
    }

    // Apertura di una bustina dell'album: l'acquisto gira nella transazione annullata (le figurine e i crediti
    // restano com'erano), poi lo strappo col dito come sul telefono e le figurine scoperte.
    if (SEZIONI.includes('album')) await apriBustina(page, rete, l)
    if (SEZIONI.includes('lootone')) await apriPallone(page, rete, l)
    if (SEZIONI.includes('lootone')) await apriStadio(page, rete, l)

    // Partita live della Season 4 (solo dove esiste la sezione): «Rivedi la live» di una partita finita, campo 2D
    // durante l'intro e durante il gioco. È un replay: nessun ordine, niente da scrivere.
    if (SEZIONI_TUTTE.includes('live') && SEZIONI.includes('live')) {
      await vai(page, rete, { activeLeagueId: l.lega, gameView: 'live' })
      const rivedi = page.locator('.lv-tasto--primo:visible', { hasText: 'Rivedi la live' })
      let aperta = false
      if (await rivedi.count()) {
        await rivedi.first().click({ timeout: 3000 }).catch(() => {})
        aperta = true
      } else if (l.live) {
        // Replay dal seme e dagli ordini salvati (rivedi=1): stessa pagina che l'app apre nella cornice, niente comandi.
        await page.goto(`${indirizzo}/live.html?fixture=${l.live}&rivedi=1`)
        aperta = true
      }
      if (aperta) {
        await attendiPronta(page, rete, 8000)
        // L'intro passa per più scene (locandina, sfida, formazioni, stadio...): un campione ogni 4 secondi per
        // il primo minuto, così ogni scena viene misurata almeno una volta.
        const campioni = Number(arg['campioni-live'] ?? 15)
        for (let i = 1; i <= campioni; i++) {
          await pausa(4000)
          await misura(page, `${l.nome} › live: ${i * 4}s`)
        }
        // Poi la partita vera: un campione ogni 20 secondi (gol, cartellini, cronaca, cambi automatici, intervallo).
        const campioniGioco = Number(arg['campioni-gioco'] ?? 12)
        for (let i = 1; i <= campioniGioco; i++) {
          await pausa(20000)
          await misura(page, `${l.nome} › live: gioco ${i * 20}s`)
        }
        await page.goto(indirizzo)
        await attendiPronta(page, rete, 20000)
      }
    }

    // Una squadra avversaria.
    if (l.avversaria) {
      await vai(page, rete, { activeLeagueId: l.lega, gameView: 'team', viewedTeamId: l.avversaria })
      await misura(page, `${l.nome} › squadra avversaria`)
    }

    // Una partita: tabellino, poi «Rivedi la partita» (intro e partita animata).
    if (l.partita) {
      await vai(page, rete, { activeLeagueId: l.lega, gameView: 'matches', openMatch: { id: l.partita, from: 'matches' } })
      await misura(page, `${l.nome} › tabellino`)
      await misuraSchede(page, rete, `${l.nome} › tabellino`)
      const rivedi = page.locator('.match-detail-rivedi:visible')
      if (await rivedi.count()) {
        await rivedi.first().click({ timeout: 3000 }).catch(() => {})
        await attendiPronta(page, rete, 6000)
        // L'intro passa per più scene (locandina, strada, formazioni delle due squadre...): un campione ogni 3 secondi
        // finché dura. Sulle formazioni si controlla anche che ogni carta stia dentro il campo disegnato e nello schermo.
        const scene = new Set()
        for (let t = 0; t < 16; t++) {
          await pausa(t ? 3000 : 2500)
          const scena = await page.evaluate(() => {
            const el = document.querySelector('.match-intro [class*="match-intro__"][class*="--"], .match-intro__undici, .match-intro__locandina, .match-intro__strada')
            return el ? String(el.className).split(' ')[0].replace('match-intro__', '') : null
          }).catch(() => null)
          if (!scena) break
          const campo = await page.evaluate(() => {
            const c = document.querySelector('.match-intro__undici-campo')
            if (!c) return null
            const rc = c.getBoundingClientRect()
            const fuori = [...c.querySelectorAll('.match-intro__card')].filter((k) => !k.getAnimations().some((an) => an.playState === 'running')).map((k) => ({ k, r: k.getBoundingClientRect() }))
              .filter(({ r }) => r.bottom > Math.min(rc.bottom, innerHeight) + 4 || r.top < rc.top - 4)
              .map(({ k, r }) => `${k.querySelector('.match-intro__card-ruolo')?.textContent ?? '?'} ${Math.round(r.bottom - Math.min(rc.bottom, innerHeight))}px`)
            return fuori.length ? fuori.join(', ') : ''
          }).catch(() => null)
          if (campo) segnala(page, `${l.nome} › partita animata: intro ${scena}`, 'carta-fuori-dal-campo', 'grave', '.match-intro__undici-campo', `carte oltre il bordo del campo o dello schermo: ${campo}`)
          if (scene.has(scena)) continue
          scene.add(scena)
          await misura(page, `${l.nome} › partita animata: intro ${scena}`)
        }
        const salta = page.locator('.match-intro__salta:visible')
        if (await salta.count()) await salta.first().click({ timeout: 3000 }).catch(() => {})
        await pausa(5000)
        await misura(page, `${l.nome} › partita animata: in corso`)
        await page.reload()
        await attendiPronta(page, rete, 20000)
      }
    }
  }
  await contesto.close()
}

// --- Rapporto -----------------------------------------------------------------------------------------------------

function eccezioni() {
  const file = join(QUI, 'eccezioni.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
}

function scriviRapporto(durata) {
  const escluse = eccezioni()
  const esclusa = (scenario, p) => escluse.find((e) => (!e.tipo || e.tipo === p.tipo) && (!e.dove || p.dove.includes(e.dove)) && (!e.scenario || scenario.includes(e.scenario)))
  // Raggruppo: stesso scenario (senza la lega), stesso tipo, stesso elemento → una riga con l'elenco degli schermi.
  const gruppi = new Map()
  let contaEscluse = 0
  for (const r of risultati) {
    for (const p of r.problemi) {
      if (esclusa(r.scenario, p)) { contaEscluse++; continue }
      const sezione = r.scenario.replace(/^[^›]+› /, '')
      const k = `${sezione}|${p.tipo}|${p.dove}`
      if (!gruppi.has(k)) gruppi.set(k, { sezione, ...p, schermi: new Map(), leghe: new Set() })
      const g = gruppi.get(k)
      if (!g.schermi.has(r.schermo)) g.schermi.set(r.schermo, p.dettaglio)
      g.leghe.add(r.scenario.split(' › ')[0])
    }
  }
  const ordine = { grave: 0, medio: 1, lieve: 2 }
  const elenco = [...gruppi.values()].sort((a, b) => ordine[a.gravita] - ordine[b.gravita] || a.sezione.localeCompare(b.sezione) || a.tipo.localeCompare(b.tipo))
  const conta = (g) => elenco.filter((x) => x.gravita === g).length

  const righe = []
  righe.push(`# Controllo della grafica`, '')
  righe.push(`${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} · ${Math.round(durata / 60000)} minuti · cartella \`${CARTELLA}\``, '')
  righe.push(`**Schermi:** ${nomiSchermi.map((n) => `${n} (${SCHERMI[n].larghezza}×${SCHERMI[n].altezza})`).join(', ')}`, '')
  righe.push(`**Leghe:** ${LEGHE.map((l) => l.nome).join(', ')} · **schermate misurate:** ${risultati.length}`, '')
  righe.push(`**Problemi:** ${conta('grave')} gravi, ${conta('medio')} medi, ${conta('lieve')} lievi` + (contaEscluse ? ` · ${contaEscluse} esclusi da eccezioni.json` : ''), '')
  for (const [gravita, titolo] of [['grave', 'Gravi: non si vede o non si tocca'], ['medio', 'Medi: si vede ma male'], ['lieve', 'Lievi']]) {
    const parte = elenco.filter((x) => x.gravita === gravita)
    if (!parte.length) continue
    righe.push(`## ${titolo}`, '')
    let sezione = null
    for (const p of parte) {
      if (p.sezione !== sezione) { sezione = p.sezione; righe.push(`### ${sezione}`, '') }
      const schermi = [...p.schermi.keys()]
      const dettaglio = p.schermi.get(schermi[0])
      righe.push(`- **${p.tipo}** — \`${p.dove}\`${p.testo ? ` «${p.testo}»` : ''}: ${dettaglio}  \n  schermi: ${schermi.length === nomiSchermi.length ? 'tutti' : schermi.join(', ')}${p.leghe.size < LEGHE.length ? ` · solo ${[...p.leghe].join(', ')}` : ''}`)
    }
    righe.push('')
  }
  if (errori.size) {
    righe.push('## Errori dell\'app durante il giro', '')
    for (const [msg, dove] of errori) righe.push(`- ${msg}  \n  ${[...dove].slice(0, 4).join(' · ')}${dove.size > 4 ? ` · e altre ${dove.size - 4}` : ''}`)
    righe.push('')
  }
  righe.push('## Sola lettura', '')
  righe.push('Funzioni eseguite in una transazione annullata (risposta vera, niente salvato):', '')
  righe.push(annullate.size ? [...annullate].sort((a, b) => b[1] - a[1]).map(([k, n]) => `- \`${k}\` ×${n}`).join('\n') : '- nessuna')
  righe.push('', 'Scritture fermate (l\'app ha ricevuto una risposta finta):', '')
  righe.push(bloccate.size ? [...bloccate].sort((a, b) => b[1] - a[1]).map(([k, n]) => `- \`${k}\` ×${n}`).join('\n') : '- nessuna')
  righe.push('')

  const cartellaRapporto = join(QUI, 'rapporto')
  mkdirSync(cartellaRapporto, { recursive: true })
  writeFileSync(join(cartellaRapporto, 'rapporto.md'), righe.join('\n'))
  writeFileSync(join(cartellaRapporto, 'rapporto.json'), JSON.stringify({ schermi: nomiSchermi, leghe: LEGHE, risultati, errori: [...errori].map(([m, d]) => ({ messaggio: m, dove: [...d] })), bloccate: Object.fromEntries(bloccate), annullate: Object.fromEntries(annullate) }, null, 1))
  return { gravi: conta('grave'), medi: conta('medio'), lievi: conta('lieve') }
}

// --- Avvio --------------------------------------------------------------------------------------------------------

const inizio = Date.now()
console.log(`Controllo grafica: ${nomiSchermi.length} schermi, ${SEZIONI.length} sezioni, leghe ${LEGHE.map((l) => l.nome).join(' e ')}`)
console.log('✓ = a posto, · = difetti medi o lievi, ✗ = difetti gravi')
const { indirizzo, spegni } = await accendiServer()
const sessione = await creaSessione()
// --motore=webkit prova col motore di Safari (quello dell'iPhone, nella versione per Mac): serve per i difetti che
// compaiono solo su iPhone. Di base Chromium.
const browser = arg.motore === 'webkit'
  ? await webkit.launch({ executablePath: percorsoWebkit() })
  : await chromium.launch({ executablePath: percorsoBrowser(), args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
let esito
try {
  for (const n of nomiSchermi) await giro(browser, indirizzo, sessione, n)
} finally {
  await browser.close().catch(() => {})
  await chiudiSessione(sessione)
  spegni()
  esito = scriviRapporto(Date.now() - inizio)
}
console.log(`\n\n${esito.gravi} gravi, ${esito.medi} medi, ${esito.lievi} lievi → tools/grafica/rapporto/rapporto.md`)
process.exit(esito.gravi ? 1 : 0)
