// Gli schermi su cui si prova la grafica. Misure in punti CSS (quelli che usa il browser, non i pixel fisici).
// telefono: true = schermo touch senza mouse (attiva le regole @media (hover: none) come su un telefono vero).
//
// margini = margini di sicurezza (ora, batteria, tacca, barra in basso) in punti: il browser automatico li dà sempre
// a 0, quindi il controllo riscrive env(safe-area-inset-*) nei file serviti con questi numeri.
// iPhone Duo: misure dalle specifiche (pixel/3) e margini dalle foto del committente (dalla sessione Rift Vault, 5/12/2026):
// chiuso in verticale iOS tiene circa 80 punti a destra per ora/batteria/rete, aperto e girato 119 a sinistra.

export const SCHERMI = {
  'telefono-piccolo':      { larghezza: 360,  altezza: 640,  telefono: true,  margini: { top: 24 }, nota: 'Android piccolo, iPhone vecchi' },
  'iphone-se':             { larghezza: 375,  altezza: 667,  telefono: true,  margini: { top: 20 }, nota: 'iPhone SE / 8' },
  'iphone':                { larghezza: 393,  altezza: 852,  telefono: true,  margini: { top: 59, bottom: 34 }, nota: 'iPhone 15/16' },
  'iphone-max':            { larghezza: 440,  altezza: 956,  telefono: true,  margini: { top: 62, bottom: 34 }, nota: 'iPhone 16 Pro Max' },
  'iphone-orizzontale':    { larghezza: 852,  altezza: 393,  telefono: true,  margini: { left: 59, right: 59, bottom: 21 }, nota: 'iPhone girato' },
  'duo-chiuso':            { larghezza: 466,  altezza: 678,  telefono: true,  margini: { top: 24, right: 80 }, nota: 'iPhone Duo chiuso: ora e batteria in colonna a destra' },
  'duo-chiuso-orizzontale':{ larghezza: 678,  altezza: 466,  telefono: true,  margini: { left: 47, bottom: 20 }, nota: 'iPhone Duo chiuso e girato' },
  'duo-aperto':            { larghezza: 669,  altezza: 951,  telefono: true,  margini: { top: 24, bottom: 20 }, nota: 'iPhone Duo aperto in verticale' },
  'duo-aperto-orizzontale':{ larghezza: 951,  altezza: 669,  telefono: true,  margini: { left: 119, bottom: 20 }, nota: 'iPhone Duo aperto in orizzontale: ora e batteria a sinistra' },
  'tablet':                { larghezza: 820,  altezza: 1180, telefono: true,  margini: { top: 24, bottom: 20 }, nota: 'iPad Air in verticale' },
  'tablet-orizzontale':    { larghezza: 1180, altezza: 820,  telefono: true,  margini: { top: 24, bottom: 20 }, nota: 'iPad Air in orizzontale' },
  'pc-piccolo':            { larghezza: 1280, altezza: 720,  telefono: false, nota: 'portatile' },
  'pc':                    { larghezza: 1440, altezza: 900,  telefono: false, nota: 'portatile grande' },
  'pc-grande':             { larghezza: 1920, altezza: 1080, telefono: false, nota: 'monitor Full HD' },
}

// Gruppi pronti per --schermi.
export const GRUPPI = {
  rapido: ['telefono-piccolo', 'iphone', 'duo-chiuso', 'duo-aperto', 'duo-aperto-orizzontale', 'pc'],
  telefoni: ['telefono-piccolo', 'iphone-se', 'iphone', 'iphone-max', 'iphone-orizzontale', 'duo-chiuso', 'duo-chiuso-orizzontale', 'duo-aperto', 'duo-aperto-orizzontale'],
  duo: ['duo-chiuso', 'duo-chiuso-orizzontale', 'duo-aperto', 'duo-aperto-orizzontale'],
  tutti: Object.keys(SCHERMI),
}

// Soglie dei controlli: cambiarle qui, in un punto solo.
export const SOGLIE = {
  bersaglioMinimo: 28,        // px: sotto, un bottone è difficile da prendere col dito (Apple consiglia 44)
  testoMinimo: 9,             // px
  sovrapposizione: 0.3,       // quota dell'area del testo più piccolo coperta dall'altro
  deformazione: 0.08,         // differenza di proporzioni oltre la quale un'immagine sembra schiacciata
  immagineVisibile: 0.4,      // sotto questa quota visibile un'immagine è tagliata troppo (ritagliare un po' è normale)
  videoVisibile: 0.8,         // il video si taglia meno volentieri: è il contenuto principale
  videoRiempie: 0.55,         // video «contain» che occupa meno di così del riquadro: troppe bande
  fissoIngombrante: 0.35,     // barre fisse oltre questa quota dell'altezza dello schermo
}
