import '@supabase/functions-js/edge-runtime.d.ts'
import { withSupabase } from '@supabase/server'
import { riepilogo } from '../../../motore-live/motore.js'
import { giocaConOrdini, taglia } from '../../../campo-live/flusso.js'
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
//  La partita viene anche tagliata in pezzi (campo-live/flusso.js) e messa in partite_live_pezzi: e' da li' che
//  il telefono la guarda, un pezzo alla volta, con public.partita_live_guarda.
// ============================================================

const CHIAVE_SEGRETA = Deno.env.get('CHIAVE_SEGRETA_PROGETTO') ?? ''
const LINEA: Record<string, number> = { bassa: -1, media: 0, alta: 1 }

type Riga = Record<string, unknown>
type Formazione = { team_id: number; modulo: string; titolari: number[]; panchina: number[]; tribuna: number[] | null; disposizione: string[] | null; ruoli: (string | null)[] | null; compiti: (string | null)[] | null; linea_difensiva: string | null }
type Giocatore = { id: number; nome: string; posizioni: string[]; ovr: number; a: Record<string, number>; fuori: boolean }

// il seme della partita: fisso per partita e versione, cosi' la stessa partita si rigioca identica
const semeDi = (fixtureId: number, versione: number) => (fixtureId * 7919 + versione * 104729) % 2147483647

// Stessa regola della simulazione di oggi (simula-giornata, buildLineup): chi e' infortunato, squalificato o non piu'
// in rosa viene rimpiazzato dal migliore nel ruolo, cercato prima in panchina, poi fra chi non sta in nessun elenco;
// la tribuna si tocca solo se altrimenti non si arriva a undici. La panchina si completa fino a 9 senza la tribuna.
function squadra(nome: string, sigla: string | null, f: Formazione, rosa: Giocatore[]) {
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
    tattica: { linea: LINEA[f.linea_difensiva ?? 'media'] ?? 0 },
    ruoli: f.ruoli && f.ruoli.length === 11 ? f.ruoli : null,
    compiti: f.compiti && f.compiti.length === 11 ? f.compiti : null,
    pilota: true,
  }
}

export default {
  fetch: withSupabase({ auth: ['secret'], env: { secretKeys: CHIAVE_SEGRETA ? { default: CHIAVE_SEGRETA } : {} } }, async (req, ctx) => {
    try {
      if (req.method !== 'POST') return Response.json({ error: 'Metodo non consentito.' }, { status: 405 })
      const body = await req.json().catch(() => ({})) as { azione?: string; league_id?: number; giornata?: number; fixture_id?: number; inizio?: string }
      if (body.azione !== 'prepara') return Response.json({ error: 'Azione sconosciuta.' }, { status: 400 })
      const leagueId = Number(body.league_id), giornata = Number(body.giornata)
      if (!Number.isInteger(leagueId) || !Number.isInteger(giornata)) return Response.json({ error: 'Servono league_id e giornata.' }, { status: 400 })
      const db = ctx.supabaseAdmin

      const { data: lega } = await db.from('leagues').select('id, partita_live').eq('id', leagueId).single()
      if (!lega || !(lega as Riga).partita_live) return Response.json({ error: 'In questa lega la partita live non e’ accesa.' }, { status: 409 })
      const { data: stagione } = await db.from('seasons').select('id').eq('league_id', leagueId).order('id', { ascending: false }).limit(1).single()
      const { data: tutte, error: e1 } = await db.from('fixtures').select('id, home_team_id, away_team_id, campo_neutro, stato, data_sim')
        .eq('league_id', leagueId).eq('season_id', (stagione as Riga).id).eq('giornata', giornata).order('id')
      if (e1) throw e1
      const partite = (tutte ?? []).filter((p) => !body.fixture_id || p.id === Number(body.fixture_id))
      const inizioChiesto = body.inizio && !Number.isNaN(Date.parse(body.inizio)) ? new Date(body.inizio).toISOString() : null
      if (!partite?.length) return Response.json({ league_id: leagueId, giornata, partite: [] })
      const idSquadre = [...new Set(partite.flatMap((p) => [p.home_team_id, p.away_team_id]))]

      // Formazione della giornata; se una squadra non l'ha salvata vale l'ultima precedente (prima quelle fatte a mano),
      // come nella simulazione di oggi. La rosa si legge intera: serve per rimpiazzare gli indisponibili.
      const CAMPI = 'team_id, giornata, modulo, titolari, panchina, tribuna, disposizione, ruoli, compiti, linea_difensiva'
      const [{ data: squadre }, { data: formazioni, error: e2 }, { data: precedenti, error: e2b }, { data: istanze, error: e3 }] = await Promise.all([
        db.from('teams').select('id, nome, sigla').in('id', idSquadre),
        db.from('lineups').select(CAMPI).eq('league_id', leagueId).eq('giornata', giornata).in('team_id', idSquadre),
        db.from('lineups').select(CAMPI).eq('league_id', leagueId).lt('giornata', giornata).in('team_id', idSquadre).order('automatica', { ascending: true }).order('giornata', { ascending: false }),
        db.from('player_instances').select('id, team_id, player_id, overall_corrente, posizioni_override, infortunato_fino_a, squalificato_fino_a').eq('league_id', leagueId).in('team_id', idSquadre).is('prestito_id', null),
      ])
      if (e2) throw e2; if (e2b) throw e2b; if (e3) throw e3
      const perSquadra = new Map<number, Formazione>()
      for (const f of [...(formazioni ?? []), ...(precedenti ?? [])]) if (!perSquadra.has(f.team_id as number)) perSquadra.set(f.team_id as number, f as unknown as Formazione)
      const [{ data: anagrafe, error: e4 }, { data: attributi, error: e5 }] = await Promise.all([
        db.from('players').select('id, nome, posizioni, overall').in('id', [...new Set((istanze ?? []).map((i) => i.player_id))]),
        db.rpc('attributi_correnti', { p_instance_ids: (istanze ?? []).map((i) => i.id) }),
      ])
      if (e4) throw e4; if (e5) throw e5
      const perAnagrafe = new Map((anagrafe ?? []).map((p) => [p.id as number, p]))
      const perAttributi = new Map(((attributi ?? []) as Array<{ instance_id: number; attributi: Record<string, number> }>).map((r) => [r.instance_id, r.attributi]))
      const rose = new Map<number, Giocatore[]>()
      for (const i of istanze ?? []) {
        const p = perAnagrafe.get(i.player_id), a = perAttributi.get(i.id)
        if (!p || !a) continue
        const g = { id: i.id, nome: p.nome, posizioni: (i.posizioni_override ?? p.posizioni) as string[], ovr: i.overall_corrente ?? p.overall, a, fuori: (i.infortunato_fino_a ?? 0) > 0 || (i.squalificato_fino_a ?? 0) > 0 }
        rose.set(i.team_id, [...(rose.get(i.team_id) ?? []), g])
      }
      const nomi = new Map((squadre ?? []).map((s) => [s.id as number, s]))
      const { data: giaFatte } = await db.from('partite_live').select('fixture_id, versione').in('fixture_id', partite.map((p) => p.id))
      const versioni = new Map((giaFatte ?? []).map((r) => [r.fixture_id as number, r.versione as number]))

      const esiti: Riga[] = [], righe: Riga[] = [], pezzi: Riga[] = []
      for (const fx of partite) {
        try {
          const fc = perSquadra.get(fx.home_team_id), fo = perSquadra.get(fx.away_team_id)
          if (!fc || !fo) throw new Error('manca la formazione di una delle due squadre')
          const casa = squadra(nomi.get(fx.home_team_id)?.nome ?? 'Casa', nomi.get(fx.home_team_id)?.sigla ?? null, fc, rose.get(fx.home_team_id) ?? [])
          const ospite = squadra(nomi.get(fx.away_team_id)?.nome ?? 'Ospite', nomi.get(fx.away_team_id)?.sigla ?? null, fo, rose.get(fx.away_team_id) ?? [])
          const versione = (versioni.get(fx.id) ?? 0) + 1, seme = semeDi(fx.id, versione)
          const inizio = performance.now()
          const g = giocaConOrdini([casa, ospite], seme, [], { campoNeutro: !!fx.campo_neutro })
          const p = g.p, r = riepilogo(p)
          for (const z of taglia(g)) pezzi.push({ fixture_id: fx.id, tm: z.tm, k: z.k, dati: z })
          righe.push({ fixture_id: fx.id, league_id: leagueId, seme, squadre: [casa, ospite], ordini: [], riepilogo: r, versione,
            inizio: inizioChiesto ?? fx.data_sim, giocatori: [...g.reg.giocatori.values()], calcolata_il: new Date().toISOString() })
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
