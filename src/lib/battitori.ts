// Chi batte i calci piazzati (Season 4, partita live). I pesi sono gli stessi del motore (motore-live/base.js, PESI):
// se cambiano li', vanno cambiati anche qui, altrimenti la pagina consiglia un giocatore e il motore ne sceglie un altro.

export type Piazzato = 'punizioni' | 'angoli' | 'rigori'
export type Battitori = Record<Piazzato, number | null>

export const PIAZZATI: { chiave: Piazzato; nome: string; conta: string; pesi: Record<string, number> }[] = [
  { chiave: 'punizioni', nome: 'Punizioni', conta: 'Contano precisione su punizione, effetto e potenza di tiro. Batte anche quelle messe in mezzo.',
    pesi: { skill_fk_accuracy: 0.55, skill_curve: 0.25, power_shot_power: 0.20 } },
  { chiave: 'angoli', nome: 'Calci d’angolo', conta: 'Contano cross, visione di gioco ed effetto.',
    pesi: { attacking_crossing: 0.60, mentality_vision: 0.25, skill_curve: 0.15 } },
  { chiave: 'rigori', nome: 'Rigori', conta: 'Contano i rigori e la freddezza.',
    pesi: { mentality_penalties: 0.70, mentality_composure: 0.30 } },
]

/** Il voto di un giocatore in quel gesto, sulla scala 1-99 degli attributi (come lo calcola il motore). */
export function votoPiazzato(attributi: Record<string, number | null | undefined>, pesi: Record<string, number>): number {
  let somma = 0
  for (const k in pesi) somma += (attributi[k] ?? 40) * pesi[k]
  return Math.round(somma)
}
