// Tipi minimi del disegnatore dei mezzi busti in divisa (figure.js), per usarlo anche dall'app.
export type DiviseSquadra = Record<string, unknown> | null
export function creaFigure(squadre: Array<{ stemma: string | null; divise?: DiviseSquadra }>): Promise<{
  pronte: Promise<unknown>
  colori: string[]
  figura(tela: HTMLCanvasElement, giocatore: { id: number | string; slot?: string; collo_x?: number; collo_l?: number }, lato: number, urlFoto?: string | null): Promise<void>
}>
