// Telecronaca: genera con ElevenLabs le battute (battute.mjs), le squadre, le presentazioni negli stadi e le
// aperture delle formazioni, e scrive il manifesto che la diretta usa per montarle.
//
//   node tools/telecronaca/genera-battute.mjs [--solo=battute|squadre|presentazioni|formazioni] [--prova=N] [--squadra=330]
//
// Salta i file che esistono gia'. Uscita in ~/SpecialOne-telecronaca/. Mai fra le 20:45 e le 23:00.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCAMBI, PRESENTAZIONE, FORMAZIONE_APERTURA, MODULI, INFORTUNIO_SQUADRA, ALLENATORE_CAMBIO, ALLENATORE_ESPULSO } from './battute.mjs'

const QUI = dirname(fileURLToPath(import.meta.url))
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1]
const SOLO = arg('solo', '')
const PROVA = Number(arg('prova', 0))
const SOLO_SQUADRA = arg('squadra', '')
const VOCI = { G: 'QVqImibhx24x8ZOnOSUF', D: 'yVh5b2XZar1L9h7H3UTp' }
const BASE = join(homedir(), 'SpecialOne-telecronaca')

const ora = new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false })
const [hh, mm] = ora.split(':').map(Number)
if (hh * 60 + mm >= 20 * 60 + 45 && hh < 23) { console.error('Fermo: siamo vicini alla partita.'); process.exit(1) }
const CHIAVE = readFileSync(join(homedir(), '.config/specialone/elevenlabs.env'), 'utf8').match(/ELEVENLABS_API_KEY=(\S+)/)[1]

const ALLENATORI = JSON.parse(readFileSync(join(QUI, 'allenatori.json'), 'utf8'))
const SQUADRE = Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(QUI, 'squadre.json'), 'utf8'))).filter(([k]) => !k.startsWith('_')))
// «casa di» + articolo: della, del, dei, dell', dello, degli
function di(detto) {
  const [art, ...resto] = detto.split(' '), nome = resto.join(' ')
  if (detto.startsWith("l'")) return `dell'${detto.slice(2)}`
  return ({ il: 'del', la: 'della', i: 'dei', lo: 'dello', gli: 'degli', le: 'delle' }[art] ?? `di ${art}`) + ' ' + nome
}

// battuta "G: testo {SLOT}" -> { voce, testo, slot }
function scomponi(b) {
  const voce = b[0], resto = b.slice(3)
  const tono = (x) => (x === '!' ? { urlato: true } : x === '...' ? { sospeso: true } : {})
  const fine = resto.match(/^(.*?)\s*\{(GIOCATORE|SQUADRA)(!|\.\.\.)?\}\s*$/)
  if (fine) return { voce, testo: fine[1], slot: fine[2].toLowerCase(), ...tono(fine[3]) }
  // il nome in testa: prima il nome, poi il testo
  const testa = resto.match(/^\{(GIOCATORE|SQUADRA)(!|\.\.\.)?\}\s*(.*)$/)
  if (testa) return { voce, testo: testa[3], slot: testa[1].toLowerCase(), prima: true, ...tono(testa[2]) }
  return { voce, testo: resto }
}

const lavori = [], manifesto = { scambi: {}, squadre: {}, presentazioni: {}, formazioni: {}, infortuni: {}, allenatori: {}, moduli: Object.keys(MODULI) }
const aggiungi = (file, voce, testo) => { if (testo && !existsSync(join(BASE, file))) lavori.push({ file, voce, testo }) }

if (!SOLO || SOLO === 'battute') for (const [cat, lista] of Object.entries(SCAMBI)) {
  manifesto.scambi[cat] = lista.map((scambio, n) => scambio.map((b, i) => {
    const s = scomponi(b), file = s.testo ? `battute-v3/${cat}/${n}_${i}.mp3` : null
    if (file) aggiungi(file, s.voce, s.testo)
    return { voce: s.voce, file, ...(s.slot ? { slot: s.slot, urlato: !!s.urlato, ...(s.sospeso ? { sospeso: true } : {}), ...(s.prima ? { prima: true } : {}) } : {}) }
  }))
}
for (const [id, sq] of Object.entries(SQUADRE)) {
  if (SOLO_SQUADRA && id !== SOLO_SQUADRA) continue
  if (!SOLO || SOLO === 'squadre') {
    aggiungi(`squadre/normale/${id}.mp3`, 'G', `${sq.detto}.`)
    aggiungi(`squadre/urlato/${id}.mp3`, 'G', `[urlando] ${sq.detto}!`)
    manifesto.squadre[id] = { normale: `squadre/normale/${id}.mp3`, urlato: `squadre/urlato/${id}.mp3` }
  }
  if (!SOLO || SOLO === 'presentazioni') manifesto.presentazioni[id] = PRESENTAZIONE.map((scambio, n) => scambio.map((b, i) => {
    const testo = b.slice(3).replaceAll('{STADIO}', sq.stadio).replaceAll('casa di {S}', `casa ${di(sq.detto)}`).replaceAll('{S}', sq.detto)
    const file = `presentazioni-v2/${id}/${n}_${i}.mp3`
    aggiungi(file, b[0], testo)
    return { voce: b[0], file }
  }))
  if (!SOLO || SOLO === 'infortuni') manifesto.infortuni[id] = INFORTUNIO_SQUADRA.map((b, n) => {
    const file = `infortuni/${id}/${n}.mp3`
    aggiungi(file, b[0], b.slice(3).replace('{S}', sq.detto))
    return file
  })
  if ((!SOLO || SOLO === 'allenatori') && ALLENATORI[id]) {
    const fai = (lista, tipo) => lista.map((b, n) => {
      const file = `allenatori/${id}/${tipo}_${n}.mp3`
      aggiungi(file, b[0], b.slice(3).replace('{A}', ALLENATORI[id]))
      return file
    })
    manifesto.allenatori[id] = { cambio: fai(ALLENATORE_CAMBIO, 'cambio'), espulso: fai(ALLENATORE_ESPULSO, 'espulso') }
  }
  if (!SOLO || SOLO === 'formazioni') {
    manifesto.formazioni[id] = {}
    for (const [modulo, detto] of Object.entries(MODULI)) {
      const file = `formazioni/${id}/${modulo}.mp3`
      aggiungi(file, 'G', FORMAZIONE_APERTURA.slice(3).replace('{S}', sq.detto).replace('{MODULO}', detto))
      manifesto.formazioni[id][modulo] = file
    }
  }
}

const daFare = PROVA ? lavori.slice(0, PROVA) : lavori
console.log(`file mancanti ${lavori.length}, ora ne genero ${daFare.length}, caratteri ~${daFare.reduce((s, l) => s + l.testo.length, 0)}`)

async function genera(l, tentativo = 1) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOCI[l.voce]}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': CHIAVE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: l.testo, model_id: 'eleven_v4', voice_settings: { stability: 0.5, similarity_boost: 1.0 } }),
  })
  if (!res.ok) {
    const t = (await res.text()).slice(0, 200)
    if (tentativo < 4 && (res.status === 429 || res.status >= 500)) { await new Promise(r => setTimeout(r, 3000 * tentativo)); return genera(l, tentativo + 1) }
    throw new Error(`${l.file}: HTTP ${res.status} ${t}`)
  }
  mkdirSync(dirname(join(BASE, l.file)), { recursive: true })
  writeFileSync(join(BASE, l.file), Buffer.from(await res.arrayBuffer()))
}
let fatti = 0, errori = 0
const coda = [...daFare]
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let l; (l = coda.shift());) {
    try { await genera(l); fatti++ } catch (e) { errori++; console.error(e.message) }
    if ((fatti + errori) % 50 === 0) console.log(`${fatti + errori}/${daFare.length}`)
  }
}))
if (!SOLO && !SOLO_SQUADRA && !PROVA) writeFileSync(join(BASE, 'manifesto.json'), JSON.stringify(manifesto, null, 1))
console.log(`fatti ${fatti}, errori ${errori}`)
