// Misure della grafica dentro la pagina. Questa funzione viene passata a page.evaluate(): gira nel browser,
// non può importare niente e restituisce solo dati semplici. Niente screenshot: ogni difetto è un numero.
//
// Ogni problema: { tipo, gravita: 'grave' | 'medio' | 'lieve', dove, testo, dettaglio }
//   grave  = qualcosa che l'utente non riesce a vedere o a toccare (pagina che scorre di lato, finestra fuori
//            schermo, bottone coperto, video che si vede a metà)
//   medio  = si vede ma male (testo tagliato, testi che si sovrappongono, immagine deformata o tagliata molto)
//   lieve  = da sistemare con calma (bersagli piccoli, testo minuscolo)

export function misuraPagina(opzioni) {
  const { soglie, scorrimento, margini = {} } = opzioni
  const vw = document.documentElement.clientWidth
  const vh = window.innerHeight
  const problemi = []

  // --- Aiuti -----------------------------------------------------------------------------------------------------

  const stile = (el) => getComputedStyle(el)

  function visibile(el) {
    if (!(el instanceof Element)) return false
    if (el.closest('[aria-hidden="true"], .misura-schermo')) return false
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
    const r = el.getBoundingClientRect()
    // Larghe 1px: etichette nascoste apposta, lette solo dai lettori di schermo.
    if (r.width <= 1.5 || r.height <= 1.5) return false
    // Ritagliato del tutto da un antenato (es. le voci chiuse di una fisarmonica, alte 0 con overflow hidden).
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const ps = getComputedStyle(p)
      if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue
      const pr = p.getBoundingClientRect()
      if (pr.width < 0.5 || pr.height < 0.5) return false
      if (r.right <= pr.left || r.left >= pr.right || r.bottom <= pr.top || r.top >= pr.bottom) return false
    }
    return true
  }

  // Un nome leggibile per l'elemento: tag, classi principali e i due antenati con classe più vicini.
  function nome(el) {
    const pezzo = (e) => {
      let s = e.tagName.toLowerCase()
      if (e.id) s += '#' + e.id
      const classi = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter((c) => c && !c.includes(':') && !c.includes('[')).slice(0, 2) : []
      if (classi.length) s += '.' + classi.join('.')
      return s
    }
    const catena = [pezzo(el)]
    let p = el.parentElement
    while (p && catena.length < 3 && p !== document.body) {
      if (typeof p.className === 'string' && p.className.trim()) catena.unshift(pezzo(p))
      p = p.parentElement
    }
    return catena.join(' > ')
  }

  const testoDi = (el) => (el.getAttribute('aria-label') || el.innerText || el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 60)

  function aggiungi(tipo, gravita, el, dettaglio) {
    problemi.push({ tipo, gravita, dove: el ? nome(el) : 'pagina', testo: el ? testoDi(el) : '', dettaglio })
  }

  // L'antenato più vicino che ritaglia in orizzontale (overflow diverso da visible). Se scorre (auto/scroll) il
  // contenuto largo è raggiungibile; se è hidden/clip il contenuto oltre il bordo è perso.
  function ritaglioOrizzontale(el) {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const sp = stile(p)
      if (sp.overflowX !== 'visible') return { el: p, scorre: sp.overflowX === 'auto' || sp.overflowX === 'scroll' }
      // Un riquadro fisso si appoggia allo schermo: gli antenati sopra di lui non lo ritagliano (salvo trasformazioni).
      if (sp.position === 'fixed' && !fissoDentro(p)) return null
    }
    return null
  }

  // Vero se il riquadro fisso è racchiuso da un antenato con transform/filter/contain (allora non si appoggia allo schermo).
  function fissoDentro(el) {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = stile(p)
      if (s.transform !== 'none' || s.filter !== 'none' || s.perspective !== 'none' || /paint|layout|strict|content/.test(s.contain || '')) return true
    }
    return false
  }

  function inFisso(el) {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = stile(p).position
      if (pos === 'fixed' || pos === 'sticky') return p
    }
    return null
  }

  // Finestra aperta in primo piano: se c'è, i controlli di "coperto" valgono solo dentro di lei.
  const finestre = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')].filter(visibile)
  // Anche un riquadro fisso che copre tutto lo schermo (es. la cornice della partita live) è in primo piano, anche
  // se non si dichiara finestra: lo trovo da quello che c'è al centro dello schermo.
  let copertura = null
  for (let p = document.elementFromPoint(vw / 2, vh / 2); p && p !== document.body; p = p.parentElement) {
    const r = p.getBoundingClientRect()
    if (getComputedStyle(p).position === 'fixed' && r.width >= vw * 0.95 && r.height >= vh * 0.95) copertura = p
  }
  const finestraInPrimoPiano = copertura ?? (finestre.length ? finestre[finestre.length - 1] : null)

  const tutti = [...document.body.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR'].includes(el.tagName))
  const visibili = tutti.filter(visibile)

  // Elementi con testo proprio (non solo nei figli).
  const conTesto = visibili.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0))

  function rettangoloTesto(el) {
    const range = document.createRange()
    let unione = null
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) {
        if (r.width < 0.5 || r.height < 0.5) continue
        unione = unione ? { left: Math.min(unione.left, r.left), top: Math.min(unione.top, r.top), right: Math.max(unione.right, r.right), bottom: Math.max(unione.bottom, r.bottom) } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      }
    }
    if (!unione) return null
    // La misura del testo ignora i ritagli: un nome troncato coi puntini risulterebbe largo quanto il testo intero.
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const ps = stile(p)
      if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue
      const pr = p.getBoundingClientRect()
      if (ps.overflowX !== 'visible') { unione.left = Math.max(unione.left, pr.left); unione.right = Math.min(unione.right, pr.right) }
      if (ps.overflowY !== 'visible') { unione.top = Math.max(unione.top, pr.top); unione.bottom = Math.min(unione.bottom, pr.bottom) }
    }
    return unione.right - unione.left > 0.5 && unione.bottom - unione.top > 0.5 ? unione : null
  }

  // Le singole righe del testo (un testo che va a capo non è un rettangolo solo), ritagliate dagli antenati.
  function righeTesto(el) {
    const range = document.createRange()
    const righe = []
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) if (r.width >= 0.5 && r.height >= 0.5) righe.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
    }
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const ps = stile(p)
      if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue
      const pr = p.getBoundingClientRect()
      for (const u of righe) {
        if (ps.overflowX !== 'visible') { u.left = Math.max(u.left, pr.left); u.right = Math.min(u.right, pr.right) }
        if (ps.overflowY !== 'visible') { u.top = Math.max(u.top, pr.top); u.bottom = Math.min(u.bottom, pr.bottom) }
      }
    }
    return righe.filter((u) => u.right - u.left > 0.5 && u.bottom - u.top > 0.5)
  }

  // Il testo intero, senza ritagli: serve per capire quanto ne viene tagliato.
  function rettangoloTestoIntero(el) {
    const range = document.createRange()
    let unione = null
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) {
        if (r.width < 0.5 || r.height < 0.5) continue
        unione = unione ? { left: Math.min(unione.left, r.left), top: Math.min(unione.top, r.top), right: Math.max(unione.right, r.right), bottom: Math.max(unione.bottom, r.bottom) } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      }
    }
    return unione
  }

  // --- A. La pagina scorre di lato ---------------------------------------------------------------------------------

  const larghezzaDoc = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
  if (larghezzaDoc > vw + 1) {
    // Colpevoli: elementi che escono dallo schermo senza un contenitore che li ritagli o li faccia scorrere,
    // tenendo solo i più esterni (se esce il padre, il figlio non si ripete).
    const colpevoli = visibili.filter((el) => {
      const r = el.getBoundingClientRect()
      if (r.right <= vw + 1 && r.left >= -1) return false
      return !ritaglioOrizzontale(el)
    })
    const esterni = colpevoli.filter((el) => !colpevoli.includes(el.parentElement))
    aggiungi('pagina-scorre-di-lato', 'grave', esterni[0] ?? null, `la pagina è larga ${larghezzaDoc}px su ${vw}px di schermo` + (esterni.length > 1 ? ` (${esterni.length} elementi escono)` : ''))
    for (const el of esterni.slice(1, 4)) {
      const r = el.getBoundingClientRect()
      aggiungi('esce-dallo-schermo', 'grave', el, `da ${Math.round(r.left)} a ${Math.round(r.right)}px, schermo ${vw}px`)
    }
  }

  // --- B. Testo tagliato -------------------------------------------------------------------------------------------

  for (const el of conTesto) {
    const s = stile(el)
    // Troncamento voluto coi puntini: non è un difetto se il testo resta capibile; lo si segnala solo se ne resta
    // meno della metà.
    const puntini = s.textOverflow === 'ellipsis' || (s.webkitLineClamp && s.webkitLineClamp !== 'none')
    if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) {
      const quota = el.clientWidth / el.scrollWidth
      if (!puntini) aggiungi('testo-tagliato', 'medio', el, `si vede il ${Math.round(quota * 100)}% del testo in larghezza, senza puntini`)
      else if (quota < 0.5) aggiungi('testo-troncato-troppo', 'lieve', el, `coi puntini resta il ${Math.round(quota * 100)}% del testo`)
      continue
    }
    if ((s.overflowY === 'hidden' || s.overflowY === 'clip') && !puntini && el.scrollHeight > el.clientHeight + 2) {
      aggiungi('testo-tagliato', 'medio', el, `si vede il ${Math.round((el.clientHeight / el.scrollHeight) * 100)}% del testo in altezza`)
      continue
    }
    // Testo che esce dal suo riquadro e viene ritagliato da un antenato che non scorre.
    const rt = rettangoloTestoIntero(el)
    if (!rt) continue
    const rit = ritaglioOrizzontale(el)
    const ritStile = rit && stile(rit.el)
    const ritPuntini = ritStile && (ritStile.textOverflow === 'ellipsis' || (ritStile.webkitLineClamp && ritStile.webkitLineClamp !== 'none'))
    if (rit && !rit.scorre && !ritPuntini) {
      const rc = rit.el.getBoundingClientRect()
      const fuori = Math.max(0, rt.right - rc.right) + Math.max(0, rc.left - rt.left)
      if (fuori > 2 && rc.width > 0) aggiungi('testo-tagliato', 'medio', el, `${Math.round(fuori)}px di testo oltre il bordo di ${nome(rit.el).split(' > ').pop()}`)
    }
  }

  // --- C. Testi che si sovrappongono -------------------------------------------------------------------------------

  // Il riquadro di una riga di testo è più alto delle lettere (spazio per accenti e discendenti): lo stringo di un
  // quinto sopra e sotto, così due righe strette ma pulite non risultano sovrapposte.
  const soloLettere = (r) => ({ left: r.left, right: r.right, top: r.top + (r.bottom - r.top) * 0.2, bottom: r.bottom - (r.bottom - r.top) * 0.2 })
  const testiInVista = conTesto
    .map((el) => ({ el, righe: righeTesto(el).map(soloLettere) }))
    .filter((x) => x.righe.length && x.righe.some((r) => r.bottom > 0 && r.top < vh * 3))
    .slice(0, 900)
  // Un testo che si sta animando (es. un conto alla rovescia che pulsa a ogni secondo) ha la misura del momento:
  // le sovrapposizioni si giudicano solo da fermi.
  const inMovimento = (el) => {
    for (let p = el, n = 0; p && n < 6; p = p.parentElement, n++) {
      if (p.getAnimations().some((a) => a.playState === 'running')) return true
    }
    return false
  }
  const giaSegnalati = new Set()
  for (let i = 0; i < testiInVista.length; i++) {
    for (let j = i + 1; j < testiInVista.length; j++) {
      const a = testiInVista[i], b = testiInVista[j]
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue
      if (inMovimento(a.el) || inMovimento(b.el)) continue
      // Stessa logica per due livelli fissi diversi (menu aperto sopra la barra, presentazione sopra la pagina).
      if (inFisso(a.el) !== inFisso(b.el)) continue
      let peggiore = 0
      for (const ra of a.righe) for (const rb of b.righe) {
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
        if (w <= 2 || h <= 2) continue
        const areaMin = Math.min((ra.right - ra.left) * (ra.bottom - ra.top), (rb.right - rb.left) * (rb.bottom - rb.top))
        if (areaMin > 0) peggiore = Math.max(peggiore, (w * h) / areaMin)
      }
      if (peggiore < soglie.sovrapposizione) continue
      const chiave = nome(a.el) + '|' + nome(b.el)
      if (giaSegnalati.has(chiave)) continue
      giaSegnalati.add(chiave)
      aggiungi('testi-sovrapposti', 'medio', a.el, `sopra «${testoDi(b.el).slice(0, 30)}» (${nome(b.el).split(' > ').pop()}), ${Math.round(peggiore * 100)}%`)
    }
  }

  // --- D. Immagini e video -----------------------------------------------------------------------------------------

  for (const el of visibili.filter((e) => ['IMG', 'VIDEO', 'CANVAS', 'IFRAME'].includes(e.tagName))) {
    const r = el.getBoundingClientRect()
    const s = stile(el)
    const rit = ritaglioOrizzontale(el)
    if (r.width > vw + 1 && !(rit && rit.scorre) && !inFisso(el)) {
      aggiungi('media-piu-largo-dello-schermo', 'grave', el, `${Math.round(r.width)}px su ${vw}px`)
    }
    let natW = 0, natH = 0
    if (el.tagName === 'IMG') { natW = el.naturalWidth; natH = el.naturalHeight }
    if (el.tagName === 'VIDEO') { natW = el.videoWidth; natH = el.videoHeight }
    if (el.tagName === 'IMG' && el.complete && natW === 0 && el.currentSrc) aggiungi('immagine-non-caricata', 'medio', el, el.currentSrc.split('/').slice(-2).join('/'))
    if (!natW || !natH || r.width < 24 || r.height < 24) continue
    // Coperta da un'altra immagine o video (es. la foto di attesa sotto al filmato): quello che si vede è l'altro.
    const sopraMedia = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 1), vw - 1), Math.min(Math.max(r.top + r.height / 2, 1), vh - 1))
    if (sopraMedia && sopraMedia !== el && ['IMG', 'VIDEO', 'CANVAS'].includes(sopraMedia.tagName)) {
      const rs = sopraMedia.getBoundingClientRect()
      if (rs.left <= r.left + 1 && rs.top <= r.top + 1 && rs.right >= r.right - 1 && rs.bottom >= r.bottom - 1) continue
    }
    // Un'immagine SVG tiene da sola le proporzioni dentro il riquadro (preserveAspectRatio): né deformata né tagliata.
    if (el.tagName === 'IMG' && /\.svg(\?|#|$)|^data:image\/svg/i.test(el.currentSrc || el.src)) continue

    // Riquadro del contenuto vero dentro l'elemento, secondo object-fit (posizione centrata, il caso dell'app).
    const boxW = r.width, boxH = r.height
    let cw = boxW, ch = boxH
    const fit = s.objectFit
    if (fit === 'cover') { const k = Math.max(boxW / natW, boxH / natH); cw = natW * k; ch = natH * k }
    else if (fit === 'contain') { const k = Math.min(boxW / natW, boxH / natH); cw = natW * k; ch = natH * k }
    else if (fit === 'none') { cw = natW; ch = natH }
    else if (fit === 'scale-down') { const k = Math.min(1, boxW / natW, boxH / natH); cw = natW * k; ch = natH * k }
    // Il video, se non dice altro, si comporta come contain (barre nere), mai deformato.
    if (el.tagName === 'VIDEO' && fit === 'fill') { const k = Math.min(boxW / natW, boxH / natH); cw = natW * k; ch = natH * k }
    const cx = r.left + (boxW - cw) / 2, cy = r.top + (boxH - ch) / 2

    if (el.tagName === 'IMG' && fit === 'fill') {
      const deformazione = Math.abs(boxW / boxH / (natW / natH) - 1)
      if (deformazione > soglie.deformazione) aggiungi('immagine-deformata', 'medio', el, `proporzioni sbagliate del ${Math.round(deformazione * 100)}%`)
    }

    // Quanto del contenuto si vede davvero: ritagliato dal riquadro (cover), dagli antenati che ritagliano e
    // dallo schermo (per gli elementi fissi, che non si possono scorrere per vedere il resto).
    let vis = { left: Math.max(cx, r.left), top: Math.max(cy, r.top), right: Math.min(cx + cw, r.right), bottom: Math.min(cy + ch, r.bottom) }
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const ps = stile(p)
      // Dentro una fila che scorre la parte nascosta si raggiunge scorrendo: i ritagli più esterni non contano.
      if (['auto', 'scroll'].includes(ps.overflowX) || ['auto', 'scroll'].includes(ps.overflowY)) break
      if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') {
        const pr = p.getBoundingClientRect()
        if (ps.overflowX !== 'visible' && ps.overflowX !== 'auto' && ps.overflowX !== 'scroll') { vis.left = Math.max(vis.left, pr.left); vis.right = Math.min(vis.right, pr.right) }
        if (ps.overflowY !== 'visible' && ps.overflowY !== 'auto' && ps.overflowY !== 'scroll') { vis.top = Math.max(vis.top, pr.top); vis.bottom = Math.min(vis.bottom, pr.bottom) }
      }
      // Sopra un riquadro fisso appoggiato allo schermo non ritaglia più nessuno.
      if (ps.position === 'fixed' && !fissoDentro(p)) break
    }
    const fisso = inFisso(el)
    if (fisso) vis = { left: Math.max(vis.left, 0), top: Math.max(vis.top, 0), right: Math.min(vis.right, vw), bottom: Math.min(vis.bottom, vh) }
    const quota = Math.max(0, vis.right - vis.left) * Math.max(0, vis.bottom - vis.top) / (cw * ch)
    const tipoMedia = el.tagName === 'VIDEO' ? 'video' : 'immagine'
    const soglia = el.tagName === 'VIDEO' ? soglie.videoVisibile : soglie.immagineVisibile
    if (quota < soglia && quota > 0) {
      aggiungi(`${tipoMedia}-tagliato`, el.tagName === 'VIDEO' ? 'grave' : 'medio', el,
        `si vede il ${Math.round(quota * 100)}% del ${tipoMedia} (${natW}×${natH} in ${Math.round(boxW)}×${Math.round(boxH)}, object-fit ${fit})`)
    }
    // Video piccolo dentro tanto nero: contain su un riquadro di proporzioni molto diverse.
    if (el.tagName === 'VIDEO' && fit !== 'cover') {
      const occupato = (cw * ch) / (boxW * boxH)
      if (occupato < soglie.videoRiempie) aggiungi('video-con-bande', 'medio', el, `il video occupa il ${Math.round(occupato * 100)}% del suo riquadro (${natW}×${natH} in ${Math.round(boxW)}×${Math.round(boxH)})`)
    }
  }

  // --- E. Finestre (dialog) fuori schermo --------------------------------------------------------------------------

  for (const f of finestre) {
    const r = f.getBoundingClientRect()
    if (r.width > vw + 1 || r.left < -1 || r.right > vw + 1) aggiungi('finestra-fuori-schermo', 'grave', f, `larga ${Math.round(r.width)}px, da ${Math.round(r.left)} a ${Math.round(r.right)} su ${vw}px`)
    if (r.top < -1 || r.bottom > vh + 1) {
      // Va bene solo se la finestra stessa o un suo contenitore scorre in verticale.
      let scorre = false
      for (let p = f; p && p !== document.documentElement; p = p.parentElement) {
        const oy = stile(p).overflowY
        if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) { scorre = true; break }
      }
      if (!scorre && stile(f).position !== 'static') aggiungi('finestra-fuori-schermo', 'grave', f, `alta ${Math.round(r.height)}px su ${vh}px, da ${Math.round(r.top)} a ${Math.round(r.bottom)}, e non scorre`)
    }
  }

  // --- F. Elementi fissi ingombranti -------------------------------------------------------------------------------

  if (!finestraInPrimoPiano) {
    for (const el of visibili) {
      const s = stile(el)
      if (s.position !== 'fixed' && s.position !== 'sticky') continue
      if (inFisso(el.parentElement ?? document.body)) continue
      const r = el.getBoundingClientRect()
      const copreTutto = r.width >= vw * 0.95 && r.height >= vh * 0.95
      if (copreTutto) continue
      const visH = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0))
      if (visH / vh > soglie.fissoIngombrante && r.width > vw * 0.6) aggiungi('barra-fissa-ingombrante', 'medio', el, `occupa ${Math.round((visH / vh) * 100)}% dell'altezza dello schermo`)
    }
  }

  // --- G. Bersagli da toccare --------------------------------------------------------------------------------------

  const interattivi = visibili.filter((el) => el.matches('button, a[href], [role="button"], [role="tab"], [role="link"], [role="checkbox"], [role="switch"], input:not([type="hidden"]), select, textarea, summary, label[for]') && !el.matches(':disabled'))
  const piccoli = []
  for (const el of interattivi) {
    // Un collegamento dentro una frase segue la riga di testo: non è un bersaglio isolato.
    if (el.tagName === 'A' && stile(el).display === 'inline') continue
    const r = el.getBoundingClientRect()
    if (Math.min(r.width, r.height) < soglie.bersaglioMinimo) piccoli.push({ el, r })
  }
  for (const { el, r } of piccoli.slice(0, 8)) aggiungi('bersaglio-piccolo', 'lieve', el, `${Math.round(r.width)}×${Math.round(r.height)}px (minimo ${soglie.bersaglioMinimo})`)
  if (piccoli.length > 8) problemi.push({ tipo: 'bersaglio-piccolo', gravita: 'lieve', dove: 'pagina', testo: '', dettaglio: `e altri ${piccoli.length - 8}` })

  // --- O. Contenuto che esce dal bottone -----------------------------------------------------------------------
  // Un bottone o una scheda col testo più largo del bordo: non è tagliato (si vede) ma sborda sui vicini.
  for (const el of interattivi) {
    if (!el.matches('button, [role="tab"], [role="button"]')) continue
    const st = stile(el)
    if (st.overflowX !== 'visible' || st.display === 'contents') continue
    const r = el.getBoundingClientRect()
    // Il testo diretto del bottone è un nodo di testo, non un elemento: si misurano i suoi pezzi con un Range.
    let destra = r.left, sinistra = r.right
    const giro = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = giro.nextNode(); n; n = giro.nextNode()) {
      if (!n.textContent.trim() || !visibile(n.parentElement)) continue
      const pos = getComputedStyle(n.parentElement).position
      if (pos === 'absolute' || pos === 'fixed') continue
      // Testo che un contenitore interno taglia (puntini, overflow nascosto): non sborda, è già gestito altrove.
      let tagliato = false
      for (let q = n.parentElement; q && q !== el; q = q.parentElement) { if (getComputedStyle(q).overflowX !== 'visible') { tagliato = true; break } }
      if (tagliato) continue
      const rg = document.createRange(); rg.selectNodeContents(n)
      for (const q of rg.getClientRects()) { destra = Math.max(destra, q.right); sinistra = Math.min(sinistra, q.left) }
    }
    const fuori = Math.max(destra - r.right, r.left - sinistra)
    if (fuori > 2) aggiungi('contenuto-esce-dal-bottone', 'medio', el, `il contenuto sborda di ${Math.round(fuori)}px oltre il bordo`)
  }

  // --- N. Zona di stato -------------------------------------------------------------------------------------------
  // Sul display esterno dell'iPhone Duo (e su un iPhone girato) ora, batteria e rete stanno in una striscia di lato,
  // non in alto: un bottone lì sotto non si vede o non si tocca. Si controllano le strisce laterali con margine di
  // sicurezza grande (dati dello schermo in schermi.mjs), nei primi 200px dall'alto dove stanno le icone.
  for (const lato of ['right', 'left']) {
    const m = margini[lato] ?? 0
    if (m < 40) continue
    const dentroStriscia = (r) => lato === 'right' ? r.right > vw - m + 2 : r.left < m - 2
    for (const el of interattivi) {
      if (el.closest('.game-drawer, .game-mobilebar')) continue
      // Una fila che scorre di lato (carosello) passa sotto le icone apposta: il resto della fila resta toccabile.
      let inCarosello = false
      for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) { const o = getComputedStyle(q).overflowX; if ((o === 'auto' || o === 'scroll') && q.scrollWidth > q.clientWidth + 1) { inCarosello = true; break } }
      if (inCarosello) continue
      const r = el.getBoundingClientRect()
      if (r.top > 200 || r.bottom < 0 || !dentroStriscia(r)) continue
      const x = lato === 'right' ? Math.min(r.right - 2, vw - 2) : Math.max(r.left + 2, 2)
      const sopra = document.elementFromPoint(x, Math.max(1, Math.min(r.top + r.height / 2, vh - 1)))
      if (sopra && !el.contains(sopra) && !sopra.contains(el)) continue
      aggiungi('zona-di-stato', 'grave', el, `sotto ora e batteria: entra di ${Math.round(lato === 'right' ? r.right - (vw - m) : m - r.left)}px nella striscia di ${m}px a ${lato === 'right' ? 'destra' : 'sinistra'}`)
    }
  }

  // --- H. Bersagli coperti da altro --------------------------------------------------------------------------------

  const ambito = finestraInPrimoPiano ? interattivi.filter((el) => finestraInPrimoPiano.contains(el)) : interattivi
  for (const el of ambito) {
    const r = el.getBoundingClientRect()
    const x = Math.min(Math.max(r.left + r.width / 2, 1), vw - 1)
    const y = r.top + r.height / 2
    if (y < 1 || y > vh - 1 || r.left + r.width / 2 < 0 || r.left + r.width / 2 > vw) continue
    // Si prova il centro e, se è coperto, anche un punto a un quarto: basta che uno dei due sia libero.
    const libero = (px, py) => { const sopra = document.elementFromPoint(px, py); return !sopra || sopra === el || el.contains(sopra) || sopra.contains(el) || (sopra.closest('label') && sopra.closest('label').contains(el)) }
    if (libero(x, y) || libero(Math.min(r.left + r.width * 0.25, vw - 1), y) || libero(Math.min(r.left + r.width * 0.75, vw - 1), y)) continue
    const sopra = document.elementFromPoint(x, y)
    if (!visibile(sopra)) continue
    // Coperto da una barra fissa mentre si scorre: è normale, basta scorrere ancora. È un difetto solo se non si
    // può scorrere oltre: barra in alto con la pagina già in cima, barra in basso con la pagina già in fondo.
    const barra = inFisso(sopra)
    if (barra && !inFisso(el)) {
      const rb = barra.getBoundingClientRect()
      const inAlto = rb.top + rb.height / 2 < vh / 2
      const maxScroll = document.documentElement.scrollHeight - vh
      if (inAlto && window.scrollY > 1) continue
      if (!inAlto && window.scrollY < maxScroll - 1) continue
    }
    aggiungi('bersaglio-coperto', 'grave', el, `coperto da ${nome(sopra).split(' > ').slice(-2).join(' > ')}` + (scorrimento ? ` (scorrendo a ${scorrimento}px)` : ''))
  }

  // --- I. Testo minuscolo ------------------------------------------------------------------------------------------

  // Uno solo per pagina, il più piccolo, col conto degli altri: le etichette piccole sono spesso una scelta di stile.
  const minuscoli = conTesto.map((el) => ({ el, px: parseFloat(stile(el).fontSize) })).filter((x) => x.px < soglie.testoMinimo).sort((a, b) => a.px - b.px)
  if (minuscoli.length) aggiungi('testo-minuscolo', 'lieve', minuscoli[0].el, `${minuscoli[0].px.toFixed(2)}px` + (minuscoli.length > 1 ? `; in tutto ${minuscoli.length} testi sotto ${soglie.testoMinimo}px` : ''))

  // --- M. Bottoni dentro bottoni (HTML non valido: il tocco può finire al bottone sbagliato) ------------------------

  for (const el of document.querySelectorAll('button button, button a[href], a[href] button, a[href] a[href]')) {
    if (visibile(el)) aggiungi('bottone-dentro-bottone', 'medio', el, `dentro ${nome(el.parentElement.closest('button, a[href]')).split(' > ').pop()}`)
  }

  // --- L. Pagina vuota (di solito vuol dire che è andata in errore) ------------------------------------------------

  const testoPagina = document.body.innerText.replace(/\s+/g, ' ').trim()
  if (testoPagina.length < 15 && !document.querySelector('canvas, video')) aggiungi('pagina-vuota', 'grave', null, `testo visibile: «${testoPagina}»`)

  return {
    problemi,
    misure: { vw, vh, larghezzaDoc, altezzaDoc: document.documentElement.scrollHeight, elementi: visibili.length, finestra: finestraInPrimoPiano ? nome(finestraInPrimoPiano) : null },
  }
}
