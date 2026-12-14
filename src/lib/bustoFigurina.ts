// Il mezzo busto in divisa delle figurine (decisione del 16/11/2026, docs/DIARIO-SEASON4.md): lo stesso disegno
// delle formazioni della partita live (src/live/figure.js), fatto una volta per giocatore e tenuto come immagine.
// Una tela per figurina costerebbe troppa memoria con centinaia di carte nell'album: si disegna, se ne fa un file
// in memoria e la carta mostra quello.
import { creaFigure, type DiviseSquadra } from '../live/figure.js'

export type DivisaFigurina = { divise: DiviseSquadra; stemma: string | null }

type Figure = Awaited<ReturnType<typeof creaFigure>>
const figurePerSquadra = new Map<string, Promise<Figure>>()
const immagini = new Map<string, Promise<string | null>>()

// Tela quadrata, come nelle formazioni della live: testa e spalle fino a meta' petto, cosi' nella carta il busto
// viene grande (la tela alta della bustina, con la maglia intera, lo rimpiccioliva).
const LARGO = 300, ALTO = 300

function figure(chiave: string, d: DivisaFigurina) {
  let f = figurePerSquadra.get(chiave)
  if (!f) {
    const sq = { stemma: d.stemma, divise: d.divise }
    f = creaFigure([sq, sq])
    figurePerSquadra.set(chiave, f)
  }
  return f
}

/** L'indirizzo (in memoria) del busto di un giocatore con la divisa data; null se non si puo' disegnare. */
export function bustoFigurina(chiaveSquadra: string, d: DivisaFigurina, playerId: number, portiere: boolean, volto: string | null): Promise<string | null> {
  const chiave = `${chiaveSquadra}|${playerId}|${portiere ? 'p' : 'c'}|t`
  let p = immagini.get(chiave)
  if (!p) {
    p = figure(chiaveSquadra, d).then(async (f) => {
      const tela = document.createElement('canvas'); tela.width = LARGO; tela.height = ALTO; tela.dataset.fuoriPagina = '1'
      await f.figura(tela, { id: playerId, slot: portiere ? 'GK' : 'ST' }, 0, volto)
      // Via i margini vuoti: la maglia e' larga 240 punti su 300 e la testa comincia verso 13. Il ritaglio 240x240
      // porta le spalle ai bordi dell'immagine, e nella carta il busto viene piu' grande.
      const taglio = document.createElement('canvas'); taglio.width = 240; taglio.height = 240
      // una foto arrivata senza permesso di lettura rende la tela illeggibile: la carta tiene la foto di prima
      return await new Promise<string | null>((ok) => { try { taglio.getContext('2d')!.drawImage(tela, 30, 6, 240, 240, 0, 0, 240, 240); taglio.toBlob((b) => ok(b ? URL.createObjectURL(b) : null), 'image/png') } catch { ok(null) } })
    }).catch(() => null)
    immagini.set(chiave, p)
  }
  return p
}
