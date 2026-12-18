// Telecronaca: genera con ElevenLabs il nome di ogni giocatore delle rose della Serie F,
// detto da Giuseppe (voce Crux) in due toni: normale (cronaca, formazioni) e urlato (gol).
//
//   node tools/telecronaca/genera-nomi.mjs [--lega=65] [--prova=5]
//   node tools/telecronaca/genera-nomi.mjs --bacino   (solo tono normale: svincolati estraibili, mercato a scelte, under)
//
// Il bacino copre in anticipo chi puo' arrivare in una rosa; l'urlato lo aggiunge il giro senza --bacino
// quando il giocatore entra davvero in squadra.
// Salta i file che esistono gia': rilanciarlo genera solo i giocatori arrivati dopo.
// Chiave in ~/.config/specialone/elevenlabs.env (mai stampata). Uscita in ~/SpecialOne-telecronaca/nomi/.
// Gira solo di giorno: mai fra le 20:45 e le 23:00 (partita).
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'

const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1]
const LEGA = Number(arg('lega', 65))
const PROVA = Number(arg('prova', 0))
const BACINO = process.argv.includes('--bacino')
const VOCE_GIUSEPPE = 'QVqImibhx24x8ZOnOSUF', VOCE_DAVID = 'yVh5b2XZar1L9h7H3UTp'
const USCITA = join(homedir(), 'SpecialOne-telecronaca', 'nomi')

const ora = new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hour12: false })
const [hh, mm] = ora.split(':').map(Number)
if (hh * 60 + mm >= 20 * 60 + 45 && hh < 23) { console.error('Fermo: siamo vicini alla partita.'); process.exit(1) }

const env = readFileSync(join(homedir(), '.config/specialone/elevenlabs.env'), 'utf8')
const CHIAVE = env.match(/ELEVENLABS_API_KEY=(\S+)/)[1]

// stessa regola di src/lib/nomi.ts: quello che si legge sullo schermo
function cognome(nome) {
  const parti = nome.trim().split(/\s+/)
  while (parti.length > 1 && /^\p{L}\.$/u.test(parti[0])) parti.shift()
  if (parti.length > 1 && !nome.includes('.')) return parti[parti.length - 1]
  return parti.join(' ')
}

const SQL_ROSE = `select p.id, p.nome from player_instances pi join players p on p.id = pi.player_id
  where pi.league_id = ${LEGA} and pi.team_id is not null and not coalesce(pi.ritirato, false) order by p.id`
// stesse condizioni di private.estrai_svincolati_lega (18/12/2026), piu' il mercato a scelte e gli under
const SQL_BACINO = `with l as (select * from public.leagues where id = ${LEGA}),
sv as (select p.id from public.players p cross join l
  left join public.player_instances oi on oi.league_id = l.id and oi.player_id = p.id and oi.team_id is null
  left join public.free_agent_progression fap on fap.league_id = l.id and fap.player_id = p.id
  where p.disponibile_estrazione
    and coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) <= 75
    and (coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) >= 70 or coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) < 21)
    and (p.elite_globale or p.campionato = any(l.campionati_attivi))
    and not exists (select 1 from public.player_instances pi where pi.league_id = l.id and pi.player_id = p.id and (pi.team_id is not null or pi.ritirato))
    and not exists (select 1 from public.retired_players rp where rp.league_id = l.id and rp.player_id = p.id)
  union select player_id from public.scelte_pool where league_id = ${LEGA}
  union select player_id from private.under_in_lega(${LEGA}))
select p.id, p.nome from public.players p join sv on sv.id = p.id order by p.id`
const sql = BACINO ? SQL_BACINO : SQL_ROSE
const righe = execFileSync('docker', ['exec', '-i', 'supabase-db', 'psql', '-U', 'postgres', '-At', '-F', '\t', '-c', sql], { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean).map(r => { const [id, nome] = r.split('\t'); return { id, detto: cognome(nome) } })

const TONI = { normale: t => `${t}.`, urlato: t => `[urlando] ${t}!`, sospeso: t => `${t}...`,   // sospeso: nelle catene di passaggi
  // Davìd chiama i giocatori «il Dottor...», scandendo bene la parola (committente, 18/12/2026)
  dottore: t => `[scandendo bene] Il Dottor... ${t}.` }
const VOCE_DEL_TONO = { dottore: VOCE_DAVID }
for (const tono of Object.keys(TONI)) mkdirSync(join(USCITA, tono), { recursive: true })

const lavori = []
for (const r of righe) for (const tono of (BACINO ? ['normale'] : Object.keys(TONI))) {
  const file = join(USCITA, tono, `${r.id}.mp3`)
  if (!existsSync(file)) lavori.push({ ...r, tono, file })
}
const daFare = PROVA ? lavori.slice(0, PROVA) : lavori
console.log(`giocatori ${righe.length}, file mancanti ${lavori.length}, ora ne genero ${daFare.length}`)

async function genera(l, tentativo = 1) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOCE_DEL_TONO[l.tono] ?? VOCE_GIUSEPPE}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': CHIAVE, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: TONI[l.tono](l.detto), model_id: 'eleven_v4', voice_settings: { stability: 0.5, similarity_boost: 1.0 } }),
  })
  if (!res.ok) {
    const testo = (await res.text()).slice(0, 200)
    if (tentativo < 4 && (res.status === 429 || res.status >= 500)) { await new Promise(r => setTimeout(r, 3000 * tentativo)); return genera(l, tentativo + 1) }
    throw new Error(`${l.id} ${l.tono}: HTTP ${res.status} ${testo}`)
  }
  writeFileSync(l.file, Buffer.from(await res.arrayBuffer()))
}

let fatti = 0, errori = 0
const coda = [...daFare]
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let l; (l = coda.shift());) {
    try { await genera(l); fatti++ } catch (e) { errori++; console.error(e.message) }
    if ((fatti + errori) % 50 === 0) console.log(`${fatti + errori}/${daFare.length}`)
  }
}))
const fileElenco = join(USCITA, 'elenco.json')
const elenco = existsSync(fileElenco) ? JSON.parse(readFileSync(fileElenco, 'utf8')) : {}
for (const r of righe) elenco[r.id] = r.detto
writeFileSync(fileElenco, JSON.stringify(elenco, null, 1))
console.log(`fatti ${fatti}, errori ${errori}`)
