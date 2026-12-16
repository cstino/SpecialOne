import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Osservatore (docs/decisioni-osservatore.md): il giudizio sul potenziale, mai il numero. Lo calcola il server
// (public.osservatore_giudizio), con l'errore del livello gia' dentro: qui si traduce in parole e basta.

export type Giudizio = 'nulla' | 'media' | 'campione' | 'leggenda' | 'raggiunto' | 'sconosciuto'

export const GIUDIZIO_LABEL: Record<Giudizio, string> = {
  nulla: 'Nulla di eccezionale',
  media: 'Nella media',
  campione: 'Potenziale campione',
  leggenda: 'Potenziale leggenda',
  raggiunto: 'Ha già raggiunto il suo potenziale',
  sconosciuto: 'Sconosciuto',
}

export const GIUDIZIO_FASCIA: Record<Giudizio, string> = {
  nulla: 'non arriverà a 75',
  media: 'può arrivare fra 75 e 79',
  campione: 'può arrivare fra 80 e 85',
  leggenda: 'può arrivare a 86 e oltre',
  raggiunto: 'non crescerà più',
  sconosciuto: 'serve un osservatore',
}

export const ORDINE_GIUDIZI: Giudizio[] = ['leggenda', 'campione', 'media', 'nulla', 'raggiunto']

/** Giudizio dell'osservatore della mia squadra su un giocatore: «sconosciuto» senza osservatore; null nelle leghe
 *  senza osservatore e per i ragazzi del vivaio (la riga non si mostra). */
export function useGiudizioOsservatore(leagueId: number | undefined, playerId: number | undefined) {
  const [giudizio, setGiudizio] = useState<{ giudizio: Giudizio; livello: number } | null>(null)
  useEffect(() => {
    setGiudizio(null)
    if (!leagueId || !playerId) return
    let vivo = true
    void supabase.rpc('osservatore_giudizio', { p_league_id: leagueId, p_player_id: playerId }).then(({ data, error }) => {
      if (vivo && !error && data) setGiudizio(data as { giudizio: Giudizio; livello: number })
    })
    return () => { vivo = false }
  }, [leagueId, playerId])
  return giudizio
}
