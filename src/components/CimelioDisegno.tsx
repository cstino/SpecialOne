import { useEffect, useRef } from 'react'
import { coloriStemma } from '../lib/coloriStemma'
import { stemmaPresetDaValore } from '../lib/teamCrests'
import type { Team } from '../types'
import { media } from '../lib/media'
import { perTela } from '../lib/perTela'

// I cimeli della bacheca (LootOne, docs/decisioni-lootone.md §11): li disegna l'app su una tela, partendo da tre basi
// bianche (gagliardetto, spilla, sciarpa: public/lootone/cimeli) che prendono i colori e lo stemma della squadra.
// Il biglietto della partita e' disegnato per intero, senza base. I due colori si leggono dallo stemma, come per le
// figurine. Le misure delle basi vengono dalla prova approvata il 12/11/2026.

export type Cimelio = {
  tipo: 'gagliardetto' | 'spilla' | 'sciarpa' | 'biglietto'; rarita: 'comune' | 'rara' | 'ultimate' | 'special'; quantita: number; nome: string
  team_id?: number; squadra?: string
  fixture_id?: number; giornata?: number; stagione?: number; data?: string; playoff?: boolean; stadio?: string | null; lega?: string
  casa_id?: number; casa?: string; ospite_id?: number; ospite?: string; gol_casa?: number | null; gol_ospite?: number | null
}

const L = 720
const GEO = {
  gagliardetto: { cx: 0.5299, alto: 0.1375, punta: 0.9806, sx: 0.2125, dx: 0.8472 },
  spilla: { largo: 0.9469 },
  sciarpa: { x0: 0.0264, x1: 0.9722, alto: 0.3653, basso: 0.6292, cy: 0.4972 },
}
const MOTIVI = ['pieno', 'bande', 'blocchi', 'diagonali', 'scacchi', 'meta'] as const
const ESTREMITA = ['righe', 'pieno', 'scacchi', 'frecce'] as const
const CARATTERE = '"Bai Jamjuree", ui-sans-serif, system-ui, sans-serif'

const immagini = new Map<string, Promise<HTMLImageElement | null>>()
function carica(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  let p = immagini.get(src)
  if (!p) {
    p = new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = perTela(src) })
    immagini.set(src, p)
  }
  return p
}

function luminanza(c: string) {
  const n = parseInt(c.slice(1), 16), k = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * k(n >> 16) + 0.7152 * k((n >> 8) & 255) + 0.0722 * k(n & 255)
}
function contrasto(a: string, b: string) { const x = luminanza(a), y = luminanza(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
// il colore di una scritta sul primo colore: il secondo se stacca abbastanza, se no chiaro o scuro
function scritta(c1: string, c2: string) { return contrasto(c1, c2) >= 3 ? c2 : contrasto(c1, '#ffffff') >= contrasto(c1, '#141414') ? '#ffffff' : '#141414' }

function scrivi(g: CanvasRenderingContext2D, testo: string, x: number, y: number, larghezzaMax: number, corpo: number) {
  let c = corpo; g.font = `700 ${c}px ${CARATTERE}`
  while (g.measureText(testo).width > larghezzaMax && c > 12) { c -= 2; g.font = `700 ${c}px ${CARATTERE}` }
  g.fillText(testo, x, y)
}
function stemmaIn(g: CanvasRenderingContext2D, img: HTMLImageElement | null, cx: number, cy: number, lato: number, iniziale: string, colore: string) {
  if (!img) {   // senza stemma (squadra non piu' in lega, immagine non raggiungibile): l'iniziale
    g.save(); g.fillStyle = colore; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${lato * 0.7}px ${CARATTERE}`; g.fillText(iniziale, cx, cy); g.restore(); return
  }
  const k = lato / Math.max(img.width, img.height)
  g.drawImage(img, cx - img.width * k / 2, cy - img.height * k / 2, img.width * k, img.height * k)
}
// pieghe e ombre della stoffa sopra il disegno, poi la sagoma
function stoffa(g: CanvasRenderingContext2D, base: HTMLImageElement | null) {
  if (!base) return
  g.globalCompositeOperation = 'multiply'; g.drawImage(base, 0, 0, L, L)
  g.globalCompositeOperation = 'destination-in'; g.drawImage(base, 0, 0, L, L)
  g.globalCompositeOperation = 'source-over'
}

type Squadra = { id: number; nome: string; stemma: HTMLImageElement | null; c1: string; c2: string }

// Con uno stemma chiaro (colore principale quasi bianco) la stoffa non puo' essere di quel colore: lo stemma
// sparirebbe, bianco su bianco (Disonesti FC, 20/12/2026). Come per la sciarpa: fondo scuro, il chiaro fa da accento.
function tinte(sq: Squadra): Squadra {
  if (luminanza(sq.c1) <= 0.7) return sq
  return { ...sq, c1: luminanza(sq.c2) < 0.4 ? sq.c2 : '#1d1a24', c2: sq.c1 }
}

function gagliardetto(g: CanvasRenderingContext2D, squadra: Squadra, base: HTMLImageElement | null) {
  const sq = tinte(squadra)
  const B = GEO.gagliardetto, cx = B.cx * L, alto = B.alto * L, h = (B.punta - B.alto) * L, largo = (B.dx - B.sx) * L
  g.fillStyle = sq.c1; g.fillRect(0, 0, L, L)
  g.fillStyle = sq.c2; g.fillRect(0, 0, L, alto + h * 0.15); g.fillRect(0, alto + h * 0.17, L, h * 0.014)
  stemmaIn(g, sq.stemma, cx, alto + h * 0.43, largo * 0.44, sq.nome.slice(0, 1), scritta(sq.c1, sq.c2))
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = scritta(sq.c1, sq.c2)
  scrivi(g, sq.nome, cx, alto + h * 0.665, largo * 0.62, 34)
  stoffa(g, base)
}

function spilla(g: CanvasRenderingContext2D, squadra: Squadra, base: HTMLImageElement | null) {
  const sq = tinte(squadra)
  const r = GEO.spilla.largo * L / 2 * 0.85   // lo smalto sta dentro il bordo di metallo
  const smalto = document.createElement('canvas'); smalto.width = smalto.height = L
  const s = smalto.getContext('2d')
  if (!s) return
  s.fillStyle = sq.c1; s.fillRect(0, 0, L, L)
  s.strokeStyle = sq.c2; s.lineWidth = r * 0.07; s.beginPath(); s.arc(L / 2, L / 2, r * 0.88, 0, 7); s.stroke()
  stemmaIn(s, sq.stemma, L / 2, L / 2, r * 1.15, sq.nome.slice(0, 1), scritta(sq.c1, sq.c2))
  if (base) g.drawImage(base, 0, 0, L, L)
  g.save(); g.beginPath(); g.arc(L / 2, L / 2, r, 0, 7); g.clip()
  g.globalCompositeOperation = 'multiply'; g.drawImage(smalto, 0, 0); g.restore()
  g.globalCompositeOperation = 'source-over'
  if (base) { g.globalCompositeOperation = 'destination-in'; g.drawImage(base, 0, 0, L, L); g.globalCompositeOperation = 'source-over' }
}

// La sciarpa: ogni squadra ha la sua. Dal numero della squadra escono, sempre uguali per quella squadra, la fantasia
// di fondo e il disegno delle estremita'. Un solo stemma, al centro, appoggiato sulla lana; nessuna scritta.
// Con lo stemma chiaro la sciarpa e' scura, in tinta unita, con le sole righe ai lati (deciso dal committente).
function sciarpa(g: CanvasRenderingContext2D, sq: Squadra, base: HTMLImageElement | null) {
  const B = GEO.sciarpa, x0 = B.x0 * L, x1 = B.x1 * L, lungo = x1 - x0, cy = B.cy * L, su = B.alto * L, giu = B.basso * L, alta = giu - su, cx = (x0 + x1) / 2
  const scambia = luminanza(sq.c1) > 0.7, c1 = scambia ? sq.c2 : sq.c1, c2 = scambia ? sq.c1 : sq.c2
  const motivo = scambia ? 'pieno' : MOTIVI[sq.id % 6], estremita = scambia ? 'righe' : ESTREMITA[(sq.id * 7) % 4]
  const X = (k: number) => x0 + lungo * k
  g.fillStyle = c1; g.fillRect(0, 0, L, L)
  g.fillStyle = c2
  if (motivo === 'bande') { g.fillRect(0, su, L, alta * 0.2); g.fillRect(0, giu - alta * 0.2, L, alta * 0.2) }
  else if (motivo === 'blocchi') { for (let k = 0; k < 6; k += 2) g.fillRect(X(0.2 + k * 0.1), 0, lungo * 0.1, L) }
  else if (motivo === 'diagonali') { g.save(); g.translate(cx, cy); g.rotate(-0.5); for (let x = -L; x < L; x += 64) g.fillRect(x, -L, 22, 2 * L); g.restore() }
  else if (motivo === 'scacchi') {
    const q = alta * 0.13
    for (let x = x0, n = 0; x < x1; x += q, n++) {
      g.fillRect(x, n % 2 ? su : su + q, q, q); g.fillRect(x, n % 2 ? giu - 2 * q : giu - q, q, q)
    }
  } else if (motivo === 'meta') g.fillRect(cx, 0, L, L)
  for (const lato of [0, 1]) {
    const da = (k: number) => lato ? X(1 - k) : X(k), verso = lato ? -1 : 1, w = lungo * 0.11
    g.fillStyle = motivo === 'meta' && lato ? c1 : c2
    if (estremita === 'pieno') g.fillRect(Math.min(da(0.04), da(0.04) + verso * w), 0, w, L)
    else if (estremita === 'righe') for (const k of [0.045, 0.075, 0.105]) g.fillRect(Math.min(da(k), da(k) + verso * lungo * 0.016), 0, lungo * 0.016, L)
    else if (estremita === 'scacchi') {
      const q = alta / 6
      for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) if ((r + c) % 2) g.fillRect(Math.min(da(0.04) + verso * c * q, da(0.04) + verso * (c + 1) * q), su + r * q, q, q)
    } else {
      for (let n = 0; n < 3; n++) {
        const px = da(0.05 + n * 0.035), s = lungo * 0.018
        g.beginPath(); g.moveTo(px, su); g.lineTo(px + verso * alta * 0.3, cy); g.lineTo(px, giu); g.lineTo(px + verso * s, giu)
        g.lineTo(px + verso * (alta * 0.3 + s), cy); g.lineTo(px + verso * s, su); g.fill()
      }
    }
  }
  stemmaIn(g, sq.stemma, cx, cy, alta * 0.74, sq.nome.slice(0, 1), c2)
  stoffa(g, base)
}

// Il biglietto: tutto disegnato dall'app, nei colori della squadra di casa. A destra la matrice con lo strappo.
function biglietto(g: CanvasRenderingContext2D, c: Cimelio, casa: Squadra, ospite: Squadra, nomeRarita: string) {
  const W = 720, H = 340, c1 = casa.c1, c2 = casa.c2, carta = '#f3ecdc', inchiostro = '#1d1608', strappo = W * 0.76
  const forma = new Path2D(); forma.roundRect(8, 8, W - 16, H - 16, 18)
  g.save(); g.clip(forma)
  g.fillStyle = carta; g.fillRect(0, 0, W, H)
  g.fillStyle = c1; g.fillRect(0, 0, W, 62); g.fillStyle = c2; g.fillRect(0, 62, W, 6)
  g.fillStyle = c1; g.fillRect(strappo, 68, W - strappo, H)
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = scritta(c1, c2)
  scrivi(g, `${c.lega ?? 'SpecialOne'} · Season ${c.stagione ?? ''}`, 30, 36, strappo - 60, 26)
  g.textAlign = 'right'; scrivi(g, c.playoff ? 'Playoff' : `Giornata ${c.giornata ?? ''}`, W - 30, 36, 200, 24)
  const yS = 150, lato = 92, xC = strappo * 0.2, xO = strappo * 0.8
  stemmaIn(g, casa.stemma, xC, yS, lato, casa.nome.slice(0, 1), inchiostro); stemmaIn(g, ospite.stemma, xO, yS, lato, ospite.nome.slice(0, 1), inchiostro)
  g.fillStyle = inchiostro; g.textAlign = 'center'
  scrivi(g, `${c.gol_casa ?? ''} – ${c.gol_ospite ?? ''}`, strappo / 2, yS, strappo * 0.3, 76)
  scrivi(g, casa.nome, xC, yS + 72, strappo * 0.36, 22); scrivi(g, ospite.nome, xO, yS + 72, strappo * 0.36, 22)
  g.font = `600 17px ${CARATTERE}`; g.fillStyle = '#5b5140'
  g.fillText([c.stadio, c.data].filter(Boolean).join(' · '), strappo / 2, H - 46)
  // codice a barre ricavato dal numero della partita: sempre uguale per la stessa partita
  let s = ((c.fixture_id ?? 1) * 2654435761) % 4294967296
  const caso = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  g.fillStyle = scritta(c1, c2)
  for (let x = strappo + 26; x < W - 30;) { const w = 2 + Math.floor(caso() * 5); g.fillRect(x, 96, w, 120); x += w + 2 + Math.floor(caso() * 4) }
  g.font = `700 20px ${CARATTERE}`; g.fillText(`N. ${String(c.fixture_id ?? 0).padStart(6, '0')}`, (strappo + W) / 2, 244)
  g.font = `600 15px ${CARATTERE}`; g.fillText(nomeRarita, (strappo + W) / 2, 272)
  g.restore()
  g.globalCompositeOperation = 'destination-out'
  for (const y of [8, H - 8]) { g.beginPath(); g.arc(strappo, y, 13, 0, 7); g.fill() }
  g.globalCompositeOperation = 'source-over'
  g.strokeStyle = 'rgba(29,22,8,.45)'; g.setLineDash([7, 7]); g.lineWidth = 2; g.beginPath(); g.moveTo(strappo, 26); g.lineTo(strappo, H - 26); g.stroke(); g.setLineDash([])
}

const NOME_RARITA: Record<string, string> = { comune: 'Comune', rara: 'Raro', ultimate: 'Ultimate', special: 'Special' }

export function CimelioDisegno({ cimelio, teams, crestUrls }: { cimelio: Cimelio; teams: Team[]; crestUrls: Map<number, string> }) {
  const tela = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let vivo = true
    const squadra = async (id: number | undefined, nome: string | undefined): Promise<Squadra> => {
      const t = teams.find((x) => x.id === id)
      const src = t ? (crestUrls.get(t.id) ?? stemmaPresetDaValore(t.stemma_url ?? null)?.src ?? null) : null
      const [stemma, col] = await Promise.all([carica(src), src ? coloriStemma(src) : Promise.resolve(null)])
      return { id: id ?? 0, nome: nome ?? t?.nome ?? '', stemma, c1: col?.primo ?? '#3b2a6b', c2: col?.secondo ?? '#f0ecfa' }
    }
    void (async () => {
      await document.fonts?.load(`700 34px ${CARATTERE}`).catch(() => {})
      const c = tela.current, g = c?.getContext('2d')
      if (!c || !g) return
      if (cimelio.tipo === 'biglietto') {
        const [casa, ospite] = await Promise.all([squadra(cimelio.casa_id, cimelio.casa), squadra(cimelio.ospite_id, cimelio.ospite)])
        if (!vivo) return
        c.width = 720; c.height = 340; biglietto(g, cimelio, casa, ospite, NOME_RARITA[cimelio.rarita] ?? '')
        return
      }
      const [sq, base] = await Promise.all([squadra(cimelio.team_id, cimelio.squadra), carica(media(`/lootone/cimeli/${cimelio.tipo}.png`))])
      if (!vivo) return
      if (cimelio.tipo === 'sciarpa') {
        // la sciarpa occupa solo la fascia centrale del quadrato: si disegna su una tela d'appoggio e se ne mostra quella fascia
        const appoggio = document.createElement('canvas'); appoggio.width = appoggio.height = L
        const a = appoggio.getContext('2d'); if (!a) return
        sciarpa(a, sq, base)
        const su = Math.round(GEO.sciarpa.alto * L - 40), giu = Math.round(GEO.sciarpa.basso * L + 40)
        c.width = L; c.height = giu - su; g.drawImage(appoggio, 0, su, L, giu - su, 0, 0, L, giu - su)
        return
      }
      c.width = c.height = L
      if (cimelio.tipo === 'gagliardetto') gagliardetto(g, sq, base); else spilla(g, sq, base)
    })()
    return () => { vivo = false }
  }, [cimelio, teams, crestUrls])
  return <canvas ref={tela} className={`loot-cimelio loot-cimelio--${cimelio.tipo}`} role="img" aria-label={cimelio.nome} />
}
