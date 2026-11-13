import '@supabase/functions-js/edge-runtime.d.ts'
import { withSupabase } from '@supabase/server'
import { creaPartita, avanza, riepilogo } from '../../../motore-live/motore.js'
import { MODULI } from '../../../engine/config.js'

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
// ============================================================

const CHIAVE_SEGRETA = Deno.env.get('CHIAVE_SEGRETA_PROGETTO') ?? ''
const LINEA: Record<string, number> = { bassa: -1, media: 0, alta: 1 }

type Riga = Record<string, unknown>
type Formazione = { team_id: number; modulo: string; titolari: number[]; panchina: number[]; disposizione: string[] | null; ruoli: (string | null)[] | null; compiti: (string | null)[] | null; linea_difensiva: string | null }
type Giocatore = { id: number; nome: string; posizioni: string[]; ovr: number; a: Record<string, number> }

// il seme della partita: fisso per partita e versione, cosi' la stessa partita si rigioca identica
const semeDi = (fixtureId: number, versione: number) => (fixtureId * 7919 + versione * 104729) % 2147483647

function squadra(nome: string, sigla: string | null, f: Formazione, giocatori: Map<number, Giocatore>) {
  const slots = f.disposizione && f.disposizione.length === 11 ? f.disposizione : (MODULI as Record<string, string[]>)[f.modulo]
  if (!slots || slots.length !== 11) throw new Error(`modulo sconosciuto: ${f.modulo}`)
  const titolari = f.titolari.map((id) => giocatori.get(id))
  if (titolari.length !== 11 || titolari.some((g) => !g)) throw new Error('un titolare non e’ piu’ in rosa')
  return {
    nome, sigla: sigla ?? nome.slice(0, 3).toUpperCase(), slots, titolari,
    panchina: f.panchina.map((id) => giocatori.get(id)).filter(Boolean),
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
      const body = await req.json().catch(() => ({})) as { azione?: string; league_id?: number; giornata?: number }
      if (body.azione !== 'prepara') return Response.json({ error: 'Azione sconosciuta.' }, { status: 400 })
      const leagueId = Number(body.league_id), giornata = Number(body.giornata)
      if (!Number.isInteger(leagueId) || !Number.isInteger(giornata)) return Response.json({ error: 'Servono league_id e giornata.' }, { status: 400 })
      const db = ctx.supabaseAdmin

      const { data: lega } = await db.from('leagues').select('id, partita_live').eq('id', leagueId).single()
      if (!lega || !(lega as Riga).partita_live) return Response.json({ error: 'In questa lega la partita live non e’ accesa.' }, { status: 409 })
      const { data: stagione } = await db.from('seasons').select('id').eq('league_id', leagueId).order('id', { ascending: false }).limit(1).single()
      const { data: partite, error: e1 } = await db.from('fixtures').select('id, home_team_id, away_team_id, campo_neutro, stato')
        .eq('league_id', leagueId).eq('season_id', (stagione as Riga).id).eq('giornata', giornata).order('id')
      if (e1) throw e1
      if (!partite?.length) return Response.json({ league_id: leagueId, giornata, partite: [] })
      const idSquadre = [...new Set(partite.flatMap((p) => [p.home_team_id, p.away_team_id]))]

      const [{ data: squadre }, { data: formazioni, error: e2 }] = await Promise.all([
        db.from('teams').select('id, nome, sigla').in('id', idSquadre),
        db.from('lineups').select('team_id, modulo, titolari, panchina, disposizione, ruoli, compiti, linea_difensiva').eq('giornata', giornata).in('team_id', idSquadre),
      ])
      if (e2) throw e2
      const perSquadra = new Map((formazioni ?? []).map((f) => [f.team_id as number, f as Formazione]))
      const idGiocatori = [...new Set((formazioni ?? []).flatMap((f) => [...(f.titolari as number[]), ...(f.panchina as number[])]))]
      const { data: istanze, error: e3 } = await db.from('player_instances').select('id, player_id, overall_corrente, posizioni_override').in('id', idGiocatori)
      if (e3) throw e3
      const [{ data: anagrafe, error: e4 }, { data: attributi, error: e5 }] = await Promise.all([
        db.from('players').select('id, nome, posizioni, overall').in('id', [...new Set((istanze ?? []).map((i) => i.player_id))]),
        db.rpc('attributi_correnti', { p_instance_ids: (istanze ?? []).map((i) => i.id) }),
      ])
      if (e4) throw e4; if (e5) throw e5
      const perAnagrafe = new Map((anagrafe ?? []).map((p) => [p.id as number, p]))
      const perAttributi = new Map(((attributi ?? []) as Array<{ instance_id: number; attributi: Record<string, number> }>).map((r) => [r.instance_id, r.attributi]))
      const giocatori = new Map<number, Giocatore>()
      for (const i of istanze ?? []) {
        const p = perAnagrafe.get(i.player_id), a = perAttributi.get(i.id)
        if (!p || !a) continue
        giocatori.set(i.id, { id: i.id, nome: p.nome, posizioni: (i.posizioni_override ?? p.posizioni) as string[], ovr: i.overall_corrente ?? p.overall, a })
      }
      const nomi = new Map((squadre ?? []).map((s) => [s.id as number, s]))
      const { data: giaFatte } = await db.from('partite_live').select('fixture_id, versione').in('fixture_id', partite.map((p) => p.id))
      const versioni = new Map((giaFatte ?? []).map((r) => [r.fixture_id as number, r.versione as number]))

      const esiti: Riga[] = [], righe: Riga[] = []
      for (const fx of partite) {
        try {
          const fc = perSquadra.get(fx.home_team_id), fo = perSquadra.get(fx.away_team_id)
          if (!fc || !fo) throw new Error('manca la formazione di una delle due squadre')
          const casa = squadra(nomi.get(fx.home_team_id)?.nome ?? 'Casa', nomi.get(fx.home_team_id)?.sigla ?? null, fc, giocatori)
          const ospite = squadra(nomi.get(fx.away_team_id)?.nome ?? 'Ospite', nomi.get(fx.away_team_id)?.sigla ?? null, fo, giocatori)
          const versione = (versioni.get(fx.id) ?? 0) + 1, seme = semeDi(fx.id, versione)
          const inizio = performance.now()
          const p = creaPartita(casa, ospite, { seme, campoNeutro: !!fx.campo_neutro })
          avanza(p)
          const r = riepilogo(p)
          righe.push({ fixture_id: fx.id, league_id: leagueId, seme, squadre: [casa, ospite], ordini: [], riepilogo: r, versione, calcolata_il: new Date().toISOString() })
          esiti.push({ fixture_id: fx.id, gol: r.gol, azioni: p.eventi.length, ms: Math.round(performance.now() - inizio) })
        } catch (e) { esiti.push({ fixture_id: fx.id, saltata: e instanceof Error ? e.message : String(e) }) }
      }
      if (righe.length) { const { error } = await db.from('partite_live').upsert(righe); if (error) throw error }
      return Response.json({ league_id: leagueId, giornata, partite: esiti })
    } catch (e) {
      console.error('partita-live', e)
      return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
    }
  }),
}
