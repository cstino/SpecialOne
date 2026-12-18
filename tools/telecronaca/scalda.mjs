// Telecronaca: «scalda» la cache di Cloudflare prima della partita. Chiede dall'indirizzo pubblico, due alla volta,
// tutti i file che la diretta puo' usare stasera (battute, squadre, presentazioni, formazioni, nomi delle rose in
// tutti i toni). Cosi' in partita i telefoni li prendono da Cloudflare e il server dei file sul Mac (che per ogni
// file interroga il database) non viene toccato. Lo lancia giro-mattina.sh; si puo' lanciare a mano.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const BASE = 'https://db.specialonegame.com/storage/v1/object/public/telecronaca/'
const LOCALE = join(homedir(), 'SpecialOne-telecronaca')
const m = JSON.parse(readFileSync(join(LOCALE, 'manifesto.json'), 'utf8'))
const file = new Set(['manifesto.json'])
const giro = (x) => { if (typeof x === 'string' && x.endsWith('.mp3')) file.add(x); else if (x && typeof x === 'object') for (const v of Object.values(x)) giro(v) }
giro(m)
const elenco = JSON.parse(readFileSync(join(LOCALE, 'nomi', 'elenco.json'), 'utf8'))
const { execFileSync } = await import('node:child_process')
const rose = execFileSync('docker', ['exec', '-i', 'supabase-db', 'psql', '-U', 'postgres', '-At', '-c',
  'select distinct player_id from player_instances where league_id = 65 and team_id is not null'], { encoding: 'utf8' }).trim().split('\n')
for (const pid of rose) if (elenco[pid]) for (const t of ['normale', 'urlato', 'sospeso', 'dottore']) file.add(`nomi/${t}/${pid}.mp3`)
const coda = [...file]
let ok = 0, hit = 0, ko = 0
await Promise.all([0, 1].map(async () => {
  for (let f; (f = coda.shift());) {
    try { const r = await fetch(BASE + f); await r.arrayBuffer(); if (r.ok) { ok++; if (r.headers.get('cf-cache-status') === 'HIT') hit++ } else ko++ } catch { ko++ }
  }
}))
console.log(`file ${file.size}: ok ${ok} (gia' in cache ${hit}), errori ${ko}`)
