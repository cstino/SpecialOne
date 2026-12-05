// Gli schermi su cui si prova la grafica. Misure in punti CSS (quelli che usa il browser, non i pixel fisici).
// telefono: true = schermo touch senza mouse (attiva le regole @media (hover: none) come su un telefono vero).
//
// iPhone Duo: le misure vengono dai commenti di styles.css (aperto in verticale ~700px di larghezza, aperto in
// orizzontale ~670px di altezza). Per averle esatte: aprire l'app sul Duo, toccare 5 volte «S1 · BETA» o il nome
// della lega, e copiare qui le righe «finestra» di ogni posizione (chiuso, aperto verticale, aperto orizzontale).
// Il browser automatico non sa simulare i margini di sicurezza laterali del display esterno: quelli vanno
// guardati sul telefono.

export const SCHERMI = {
  'telefono-piccolo':      { larghezza: 360,  altezza: 640,  telefono: true,  nota: 'Android piccolo, iPhone vecchi' },
  'iphone-se':             { larghezza: 375,  altezza: 667,  telefono: true,  nota: 'iPhone SE / 8' },
  'iphone':                { larghezza: 393,  altezza: 852,  telefono: true,  nota: 'iPhone 15/16' },
  'iphone-max':            { larghezza: 440,  altezza: 956,  telefono: true,  nota: 'iPhone 16 Pro Max' },
  'iphone-orizzontale':    { larghezza: 852,  altezza: 393,  telefono: true,  nota: 'iPhone girato' },
  'duo-chiuso':            { larghezza: 393,  altezza: 780,  telefono: true,  nota: 'iPhone Duo, display esterno (misura da confermare)' },
  'duo-aperto':            { larghezza: 700,  altezza: 860,  telefono: true,  nota: 'iPhone Duo aperto in verticale (misura da confermare)' },
  'duo-aperto-orizzontale':{ larghezza: 860,  altezza: 670,  telefono: true,  nota: 'iPhone Duo aperto in orizzontale (misura da confermare)' },
  'tablet':                { larghezza: 820,  altezza: 1180, telefono: true,  nota: 'iPad Air in verticale' },
  'tablet-orizzontale':    { larghezza: 1180, altezza: 820,  telefono: true,  nota: 'iPad Air in orizzontale' },
  'pc-piccolo':            { larghezza: 1280, altezza: 720,  telefono: false, nota: 'portatile' },
  'pc':                    { larghezza: 1440, altezza: 900,  telefono: false, nota: 'portatile grande' },
  'pc-grande':             { larghezza: 1920, altezza: 1080, telefono: false, nota: 'monitor Full HD' },
}

// Gruppi pronti per --schermi.
export const GRUPPI = {
  rapido: ['telefono-piccolo', 'iphone', 'duo-aperto', 'duo-aperto-orizzontale', 'pc'],
  telefoni: ['telefono-piccolo', 'iphone-se', 'iphone', 'iphone-max', 'iphone-orizzontale', 'duo-chiuso', 'duo-aperto', 'duo-aperto-orizzontale'],
  duo: ['duo-chiuso', 'duo-aperto', 'duo-aperto-orizzontale'],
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
