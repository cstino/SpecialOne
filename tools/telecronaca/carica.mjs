// Telecronaca: carica i file di ~/SpecialOne-telecronaca nel bucket pubblico «telecronaca» del database sul Mac.
// Carica solo quelli nuovi o cambiati (registro in ~/SpecialOne-telecronaca/.caricati.json).
//
//   node tools/telecronaca/carica.mjs
//
// Chiave di servizio da ~/supabase-spinoff/project/.env (mai stampata). Passa da localhost:8000: niente giro su internet.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'

const BASE = join(homedir(), 'SpecialOne-telecronaca')
const env = readFileSync(join(homedir(), 'supabase-spinoff/project/.env'), 'utf8')
const CHIAVE = env.match(/^SERVICE_ROLE_KEY=(\S+)/m)[1]
const URL = 'http://localhost:8000/storage/v1/object/telecronaca/'
const fileRegistro = join(BASE, '.caricati.json')
const registro = existsSync(fileRegistro) ? JSON.parse(readFileSync(fileRegistro, 'utf8')) : {}

const tutti = []
const giro = (d) => { for (const n of readdirSync(d)) { if (n.startsWith('.')) continue; const p = join(d, n); if (statSync(p).isDirectory()) giro(p); else if (/\.(mp3|json)$/.test(n)) tutti.push(p) } }
giro(BASE)
const daFare = tutti.filter((p) => registro[relative(BASE, p)] !== statSync(p).mtimeMs)
console.log(`file ${tutti.length}, da caricare ${daFare.length}`)

let fatti = 0, errori = 0
const coda = [...daFare]
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let p; (p = coda.shift());) {
    const nome = relative(BASE, p)
    const res = await fetch(URL + nome, {
      method: 'POST',
      headers: { Authorization: `Bearer ${CHIAVE}`, apikey: CHIAVE, 'x-upsert': 'true',
        'Content-Type': p.endsWith('.json') ? 'application/json' : 'audio/mpeg',
        // il manifesto cambia quando si aggiungono battute; i file audio no (si rifanno solo con un nome nuovo)
        'Cache-Control': p.endsWith('.json') ? 'max-age=300' : 'max-age=604800' },
      body: readFileSync(p),
    })
    if (res.ok) { registro[nome] = statSync(p).mtimeMs; fatti++ } else { errori++; console.error(nome, res.status, (await res.text()).slice(0, 150)) }
    if ((fatti + errori) % 250 === 0) { console.log(`${fatti + errori}/${daFare.length}`); writeFileSync(fileRegistro, JSON.stringify(registro)) }
  }
}))
writeFileSync(fileRegistro, JSON.stringify(registro))
console.log(`caricati ${fatti}, errori ${errori}`)
