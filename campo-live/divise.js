// Le divise in partita (docs/decisioni-lootone.md §8): chi gioca in casa usa la divisa di casa; l'ospite usa quella
// delle sue due che si distingue di piu'. Se tutte e due somigliano a quella di casa, l'ospite gioca con una terza
// divisa neutra (bianca o nera) che il gioco gli da' per quella partita. Nessuna dipendenza: gira anche nel database
// se un giorno la scelta si fa li'.

const rgb = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const esa = (v) => '#' + v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
export const mescola = (a, b, t) => { const x = rgb(a), y = rgb(b); return esa(x.map((v, i) => v + (y[i] - v) * t)); };
export const luminosita = (c) => { const [r, g, b] = rgb(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

// Da sRGB a CIE Lab: e' lo spazio in cui la distanza fra due colori somiglia a quella che vede l'occhio
function lab(c) {
  const [r, g, b] = rgb(c).map((v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; });
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** Quanto si distinguono due colori: 0 = identici, sopra 100 = opposti. Sotto SOGLIA in campo si confondono. */
export function distanza(a, b) { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
export const SOGLIA = 32;

// Una divisa a due colori (righe, meta', scacchi...) si riconosce da tutti e due: conta soprattutto il principale,
// ma due squadre col principale diverso e tutto il resto uguale restano un po' piu' vicine.
export function distanzaDivise(a, b) { return 0.75 * distanza(a.c1, b.c1) + 0.25 * Math.min(distanza(a.c2, b.c2), distanza(a.c1, b.c1)); }

/**
 * casa, ospite = { casa: { c1, c2, c3 }, trasferta: { c1, c2, c3 } }
 * Restituisce { casa, ospite, quale: 'casa' | 'trasferta' | 'terza', distanza, scartate: [...] }
 */
export function scegliDivise(casa, ospite) {
  const dc = casa.casa;
  const prove = ['casa', 'trasferta'].map((q) => ({ quale: q, divisa: ospite[q], d: distanzaDivise(dc, ospite[q]) })).sort((u, v) => v.d - u.d);
  if (prove[0].d >= SOGLIA) return { casa: dc, ospite: prove[0].divisa, quale: prove[0].quale, distanza: prove[0].d, scartate: prove.slice(1).filter((p) => p.d < SOGLIA).map((p) => p.quale) };
  // terza divisa: bianca o nera, quella piu' lontana dalla divisa di casa, col colore dell'ospite nei bordi
  const neutri = ['#f4f4f6', '#15141c'].map((c) => ({ c, d: distanza(dc.c1, c) })).sort((u, v) => v.d - u.d)[0];
  const terza = { c1: neutri.c, c2: ospite.casa.c1, c3: ospite.casa.c1 };
  return { casa: dc, ospite: terza, quale: 'terza', distanza: distanzaDivise(dc, terza), scartate: ['casa', 'trasferta'] };
}

const PORTIERI = ['#35e0c2', '#ff6b93', '#c8f03c', '#ff8a1e', '#8d93a6', '#7a5cff', '#ffe14a'];
/** I colori delle pedine delle due squadre, portieri compresi (diversi da tutte e due le divise e fra loro). */
export function coloriPedine(divisaCasa, divisaOspite) {
  const presi = [divisaCasa.c1, divisaOspite.c1];
  const portiere = () => { const c = PORTIERI.map((p) => ({ p, d: Math.min(...presi.map((x) => distanza(p, x))) })).sort((u, v) => v.d - u.d)[0].p; presi.push(c); return c; };
  const pedine = [divisaCasa, divisaOspite].map((d) => {
    const gk = portiere(), scuro = luminosita(d.c1) < 0.55;
    // il bordo e' il secondo colore; se e' quasi uguale al primo (tinta unita) si usa il terzo o un tono piu' scuro
    const bordo = distanza(d.c1, d.c2) > 18 ? d.c2 : distanza(d.c1, d.c3) > 18 ? d.c3 : mescola(d.c1, scuro ? '#ffffff' : '#000000', 0.45);
    return {
      base: d.c1, chiaro: mescola(d.c1, '#ffffff', scuro ? 0.3 : 0.55), testo: scuro ? '#ffffff' : '#14121c', bordo,
      gk, gkChiaro: mescola(gk, '#ffffff', 0.6), gkTesto: luminosita(gk) < 0.55 ? '#ffffff' : '#14121c',
      // per le scritte su fondo scuro (tabellone, cronaca): il colore della divisa, schiarito se non si leggerebbe
      scritta: luminosita(d.c1) > 0.28 ? d.c1 : luminosita(d.c2) > 0.4 && distanza(d.c1, d.c2) > 18 ? d.c2 : mescola(d.c1, '#ffffff', 0.5),
    };
  });
  // anche le due scritte del tabellone devono distinguersi: se no l'ospite prende il suo secondo colore, o un grigio
  if (distanza(pedine[0].scritta, pedine[1].scritta) < 25) {
    const altre = [divisaOspite.c2, divisaOspite.c3, '#9aa0ad', '#ffbe55'].filter((c) => luminosita(c) > 0.28 && distanza(c, pedine[0].scritta) >= 25);
    pedine[1].scritta = altre[0] ?? '#9aa0ad';
  }
  return pedine;
}
