import { useEffect, useState } from 'react'

// Aspetta che un gruppo di immagini sia scaricato e pronto da disegnare, per mostrare una pagina gia' completa
// invece di vederle comparire una alla volta. Non aspetta all'infinito: oltre `attesaMax` millisecondi si va avanti
// comunque (un'immagine lenta o rotta non deve tenere ferma la pagina).
//   indirizzi: le immagini da aspettare;  attivo: false finche' non si sa ancora quali sono
export function useImmaginiPronte(indirizzi: string[], attivo: boolean, attesaMax = 1500): boolean {
  const chiave = attivo ? indirizzi.join('|') : null
  const [pronteFino, setPronteFino] = useState<string | null>(null)
  useEffect(() => {
    if (chiave == null) return
    let vivo = true
    const fatto = () => { if (vivo) setPronteFino(chiave) }
    const una = (src: string) => new Promise<void>((ok) => {
      const img = new Image()
      img.onload = () => { (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => ok()) }
      img.onerror = () => ok()
      img.src = src
    })
    const tempo = window.setTimeout(fatto, attesaMax)
    void Promise.all(indirizzi.map(una)).then(() => { window.clearTimeout(tempo); fatto() })
    return () => { vivo = false; window.clearTimeout(tempo) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chiave, attesaMax])
  return chiave != null && pronteFino === chiave
}
