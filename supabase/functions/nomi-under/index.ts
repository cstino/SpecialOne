import '@supabase/functions-js/edge-runtime.d.ts'
import { withSupabase } from '@supabase/server'

// ============================================================
//  NOMI DEGLI UNDER SCRITTI DALL'AI (richiesta del committente del 17/11/2026)
//
//  I giovani del mercato Under nascevano con un nome pescato da 70 nomi x 70 cognomi, senza legame con la
//  nazionalita' («Tiago Fonseca», russo). Ora ogni nazionalita' ha una scorta di nomi inventati dall'AI e
//  adatti a quel paese (private.nomi_under): chi genera i giovani ne consuma uno alla volta e non lo riusa mai;
//  questa funzione, chiamata dal cron quando una scorta scende sotto meta', la riempie di nuovo.
//  Se l'AI non risponde non succede niente: i giovani tornano per quel giorno ai nomi di riserva di prima.
//  Solo il sistema puo' chiamarla (chiave segreta).
// ============================================================

const CHIAVE_SEGRETA = Deno.env.get('CHIAVE_SEGRETA_PROGETTO') ?? ''

// AI gratuite: Gemini (Google AI Studio) prima, Groq come riserva se Gemini
// e' irraggiungibile o ha finito la quota del giorno. Le chiavi stanno solo
// nel .env del Mac, mai nel codice.
// Una o piu' chiavi (separate da virgola, account Google diversi): si usano a turno, cosi' le quote al minuto si sommano.
const CHIAVI_GEMINI = (Deno.env.get('GEMINI_API_KEY') ?? '').split(',').map((k) => k.trim()).filter(Boolean)
let giroChiave = 0
// Il modello che ha scritto l'ultimo testo (si salva con domande e valutazioni, per capire da dove arrivano gli errori).
let ultimoModello = ''
// Provati il 16 ottobre 2026: 3.5 Flash scrive le domande migliori (col
// ragionamento al minimo risponde in 2-10 s); se e' sovraccarico (503) si passa
// al 2.5 Flash, poi a Groq. La Lite usava testate vere: scartata.
const MODELLI_GEMINI = (Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash,gemini-2.5-flash').split(',').map((m) => m.trim()).filter(Boolean)
const CHIAVE_GROQ = Deno.env.get('GROQ_API_KEY') ?? ''
const MODELLO_GROQ = Deno.env.get('GROQ_MODEL') ?? 'openai/gpt-oss-120b'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (stato: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status: stato, headers: { ...CORS, 'Content-Type': 'application/json' } })

type Strumento = { name: string; description: string; input_schema: Record<string, unknown> }

// Lo schema in formato Gemini: tipi in maiuscolo, senza minimum/maximum (i
// limiti li applica comunque il server).
function schemaGemini(nodo: unknown): unknown {
  if (Array.isArray(nodo)) return nodo.map(schemaGemini)
  if (!nodo || typeof nodo !== 'object') return nodo
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(nodo)) {
    if (k === 'minimum' || k === 'maximum') continue
    out[k] = k === 'type' && typeof v === 'string' ? v.toUpperCase() : schemaGemini(v)
  }
  return out
}

async function chiediGemini<T>(modello: string, chiave: string, system: string, messaggio: string, strumento: Strumento): Promise<T> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modello}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': chiave, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: messaggio }] }],
      generationConfig: {
        responseMimeType: 'application/json', responseSchema: schemaGemini(strumento.input_schema), temperature: 1.0,
        // I Gemini 3 ragionano prima di rispondere: al minimo bastano e sono molto piu' rapidi.
        ...(modello.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
      },
    }),
  })
  if (!r.ok) throw new Error(`Gemini ${modello} ${r.status}: ${(await r.text()).slice(0, 300)}`)
  const corpo = await r.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  const testo = corpo.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  return JSON.parse(testo) as T
}

async function chiediGroq<T>(system: string, messaggio: string, strumento: Strumento): Promise<T> {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${CHIAVE_GROQ}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODELLO_GROQ,
      temperature: 1.0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${system}\n\nRispondi SOLO con un oggetto JSON che rispetta questo schema (${strumento.description}):\n${JSON.stringify(strumento.input_schema)}` },
        { role: 'user', content: messaggio },
      ],
    }),
  })
  if (!r.ok) throw new Error(`Groq ${r.status}: ${(await r.text()).slice(0, 300)}`)
  const corpo = await r.json() as { choices?: Array<{ message?: { content?: string } }> }
  return JSON.parse(corpo.choices?.[0]?.message?.content ?? '') as T
}

// La risposta arriva gia' come oggetto con lo schema richiesto, niente testo
// libero da interpretare. Gemini prima, Groq se Gemini fallisce.
async function chiediAI<T>(system: string, messaggio: string, strumento: Strumento): Promise<T> {
  const errori: string[] = []
  // Due giri: se tutti i modelli sono sovraccarichi (429/503, quote al minuto) si aspetta qualche secondo e si
  // riprova una volta, utile quando molti allenatori rispondono insieme.
  for (let giro = 0; giro < 2; giro++) {
    if (giro > 0) {
      if (!errori.some((e) => /\b(429|503)\b/.test(e))) break
      await new Promise((r) => setTimeout(r, 9000))
    }
    if (CHIAVI_GEMINI.length) {
      // Per ogni modello si provano tutte le chiavi, partendo da una diversa a ogni chiamata: Gemini 3.5 resta il
      // primo finche' almeno una chiave ha quota, si scende al 2.5 e poi a Groq solo se sono esaurite tutte.
      for (const modello of MODELLI_GEMINI) {
        const partenza = giroChiave++ % CHIAVI_GEMINI.length
        for (let k = 0; k < CHIAVI_GEMINI.length; k++) {
          const chiave = CHIAVI_GEMINI[(partenza + k) % CHIAVI_GEMINI.length]
          try { const out = await chiediGemini<T>(modello, chiave, system, messaggio, strumento); ultimoModello = modello; return out } catch (e) { errori.push(String(e)) }
        }
      }
    }
    if (CHIAVE_GROQ) {
      try { const out = await chiediGroq<T>(system, messaggio, strumento); ultimoModello = 'groq:' + MODELLO_GROQ; return out } catch (e) { errori.push(String(e)) }
    }
  }
  throw new Error(errori.length ? errori.join(' | ') : 'Nessuna chiave AI (GEMINI_API_KEY / GROQ_API_KEY) nelle funzioni.')
}

type Richiesta = { nazionalita: string; quanti: number }
type Volto = { foto_url: string; nome: string; nazionalita: string }
type Admin = { rpc: (f: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }

// Le origini con cui si abbinano nome e volto (richiesta del 17/11: un francese bianco difficilmente si chiama Diallo).
// Sono famiglie di nomi, non etichette sulle persone: servono solo a dare a un giovane inventato un volto plausibile.
const ORIGINI = ['europea', 'africana', 'mediorientale', 'asiatica', 'sudasiatica'] as const
const SPIEGA_ORIGINI = `Cultural origin of a name, one of:
- "europea": European names, including Spanish, Portuguese and Latin American names of Iberian origin;
- "africana": Sub-Saharan African names (West, Central, East, Southern Africa) and names typical of African-Caribbean communities;
- "mediorientale": Arabic, North African (Maghreb), Turkish, Persian, Kurdish names;
- "asiatica": East and South-East Asian names (Japanese, Korean, Chinese, Vietnamese, Indonesian...);
- "sudasiatica": South Asian names (Indian, Pakistani, Bangladeshi, Sri Lankan).`

const SISTEMA = `You invent names for fictional youth football players (15 years old) in a football manager game.
For every country in the request, return realistic full names (first name + surname) of boys born in that country today.
Keep the real proportions of each country's young population: names of the majority background are the large majority.
Minority names only in the share they really have: around 25-35% in France, England, Belgium, the Netherlands, Germany, Sweden, Switzerland; around 10-15% in Italy, Spain, Portugal, Norway, Denmark, Austria, Ireland, Scotland; almost none in Eastern Europe, the Balkans, Latin America, Africa, Asia and the Middle East, where names follow the local majority.
Pick minorities that really live in that country (France: Maghrebi and West African; England: South Asian, Caribbean, West African; Germany and Austria: Turkish, Balkan, Arab; Netherlands: Moroccan, Turkish, Surinamese).
First name and surname of the same person must come from the same background (no "Léo Diallo": either "Léo Dubois" or "Mamadou Diallo").
For every name also give its origin.
${SPIEGA_ORIGINI}
Rules:
- always first name + surname, 2 or 3 words, at most 28 characters; never a single nickname;
- Latin alphabet only (transliterate other scripts); local diacritics are fine;
- never the name of a real footballer or of a famous person;
- avoid repeating the same surname inside a country; be varied and fresh;
- no titles, no numbers, no quotes.
Use exactly the country label you were given in the field "nazionalita".`

const STRUMENTO: Strumento = {
  name: 'nomi', description: 'I nomi inventati, paese per paese, ognuno con la sua origine.',
  input_schema: { type: 'object', required: ['paesi'], properties: { paesi: { type: 'array', items: {
    type: 'object', required: ['nazionalita', 'nomi'], properties: { nazionalita: { type: 'string' }, nomi: { type: 'array', items: {
      type: 'object', required: ['nome', 'origine'], properties: { nome: { type: 'string' }, origine: { type: 'string', enum: [...ORIGINI] } } } } } } } } },
}

const SISTEMA_VOLTI = `You receive a list of footballers, each with a number, a name and a nationality.
For each one tell only the cultural origin of the NAME (first name and surname together), considering the nationality as context.
${SPIEGA_ORIGINI}
If unsure, choose the most likely one. Answer for every number.`

const STRUMENTO_VOLTI: Strumento = {
  name: 'origini', description: "L'origine del nome di ogni giocatore.",
  input_schema: { type: 'object', required: ['voci'], properties: { voci: { type: 'array', items: {
    type: 'object', required: ['n', 'origine'], properties: { n: { type: 'integer' }, origine: { type: 'string', enum: [...ORIGINI] } } } } } },
}

const valida = (o: unknown) => (ORIGINI as readonly string[]).includes(String(o)) ? String(o) : null

// Prima i volti ancora senza origine (una volta sola: sono i ~390 giocatori che prestano la foto), poi i nomi.
async function classificaVolti(admin: Admin): Promise<number> {
  const { data, error } = await admin.rpc('volti_under_da_classificare')
  if (error) throw new Error(error.message)
  const volti = (data ?? []) as Volto[]
  if (!volti.length) return 0
  const messaggio = volti.map((v, k) => `${k + 1}. ${v.nome} (${v.nazionalita})`).join('\n')
  const out = await chiediAI<{ voci?: { n?: number; origine?: string }[] }>(SISTEMA_VOLTI, messaggio, STRUMENTO_VOLTI)
  const voci = (out.voci ?? []).map((v) => ({ foto_url: volti[Number(v.n) - 1]?.foto_url, origine: valida(v.origine) }))
    .filter((v) => v.foto_url && v.origine)
  const { data: messi, error: e2 } = await admin.rpc('volti_under_origine_salva', { p_voci: voci })
  if (e2) throw new Error(e2.message)
  return Number(messi ?? 0)
}

async function rifornisci(admin: Admin): Promise<Response> {
  const volti = await classificaVolti(admin)
  if (volti) return json(200, { volti, modello: ultimoModello })
  const { data, error } = await admin.rpc('nomi_under_richiesti')
  if (error) throw new Error(error.message)
  const richieste = (data ?? []) as Richiesta[]
  if (!richieste.length) return json(200, { richieste: 0, aggiunti: 0 })
  const messaggio = 'Countries and how many names each:\n' + richieste.map((r) => `- ${r.nazionalita}: ${r.quanti} names`).join('\n')
  const out = await chiediAI<{ paesi?: { nazionalita?: string; nomi?: { nome?: string; origine?: string }[] }[] }>(SISTEMA, messaggio, STRUMENTO)
  // Quello che torna dall'AI e' testo non fidato: il database tiene solo le nazionalita' chieste, i nomi puliti e le origini note.
  const chieste = new Set(richieste.map((r) => r.nazionalita))
  const puliti = (out.paesi ?? []).filter((p) => p && chieste.has(String(p.nazionalita)))
    .map((p) => ({ nazionalita: String(p.nazionalita), nomi: (Array.isArray(p.nomi) ? p.nomi : []).slice(0, 40)
      .map((n) => ({ nome: String(n?.nome ?? '').replace(/\s+/g, ' ').trim(), origine: valida(n?.origine) })).filter((n) => n.nome && n.origine) }))
  const { data: aggiunti, error: e2 } = await admin.rpc('nomi_under_aggiungi', { p_nomi: puliti })
  if (e2) throw new Error(e2.message)
  return json(200, { richieste: richieste.length, aggiunti, modello: ultimoModello })
}

export default {
  fetch: withSupabase({
    auth: ['secret'],
    env: { secretKeys: CHIAVE_SEGRETA ? { default: CHIAVE_SEGRETA } : {} },
  }, async (req, ctx) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
    if (req.method !== 'POST') return json(405, { errore: 'Metodo non ammesso.' })
    if (ctx.authMode !== 'secret') return json(403, { errore: 'Solo il sistema.' })
    try { return await rifornisci(ctx.supabaseAdmin as unknown as Admin) }
    catch (errore) { console.error('nomi-under', errore); return json(502, { errore: String(errore).slice(0, 300) }) }
  }),
}
