// Gli stadi della diretta (Season 4). Le immagini stanno sul magazzino dei file (media.specialonegame.com):
// /lootone/stadi/<id>.jpg e' la vista dall'alto su cui si gioca, <id>-aerea.jpg la ripresa che apre l'intro.
// box = il riquadro del campo misurato sulla vista dall'alto (tools della grafica: misura-stadio.py).
//
// PROVVISORIO: finche' non c'e' LootOne (lo stadio si trova nei PallOni e si monta nel Prepartita) ogni squadra ha
// uno stadio fisso scelto dal suo numero, cosi' in prova la partita si vede in uno stadio vero.
import { media } from '../lib/media';

export const STADI = [
  { id: 'n1', nome: "Di paese", rarita: 'comune', box: [189.5, 343.0, 627.0, 1021.5] },
  { id: 'n2', nome: "Universitario", rarita: 'comune', box: [231.0, 447.5, 541.5, 915.5] },
  { id: 'n3', nome: "Sul fiume", rarita: 'comune', box: [160.0, 328.5, 612.0, 1031.5] },
  { id: 'n4', nome: "Fra i palazzi popolari", rarita: 'comune', box: [223.5, 433.5, 547.5, 931.0] },
  { id: 'n5', nome: "Dell'oratorio", rarita: 'comune', box: [195.5, 393.5, 563.5, 964.5] },
  { id: 'n6', nome: "Dei ferrovieri", rarita: 'comune', box: [200.5, 389.5, 579.5, 970.5] },
  { id: 'n7', nome: "Del mercato", rarita: 'comune', box: [131.0, 310.5, 594.5, 1038.5] },
  { id: 'n8', nome: "Della fabbrica", rarita: 'comune', box: [209.5, 441.5, 566.5, 1002.5] },
  { id: 'n9', nome: "Fra le vigne", rarita: 'comune', box: [211.5, 413.5, 567.5, 954.0] },
  { id: 'n11', nome: "Nella cava", rarita: 'comune', box: [198.5, 383.0, 600.0, 1004.5] },
  { id: 'n12', nome: "Nel bosco", rarita: 'raro', box: [161.0, 348.0, 579.5, 1010.5] },
  { id: 'n13', nome: "Sulla scogliera", rarita: 'raro', box: [202.0, 417.0, 553.5, 945.5] },
  { id: 'n14', nome: "Nella neve", rarita: 'raro', box: [214.5, 434.0, 544.5, 929.0] },
  { id: 'n16', nome: "Nell'oasi", rarita: 'raro', box: [206.5, 404.5, 574.0, 963.5] },
  { id: 'n17', nome: "Sull'isola", rarita: 'raro', box: [191.5, 400.5, 549.0, 964.5] },
  { id: 'n19', nome: "Di ghiaccio", rarita: 'ultimate', box: [172.5, 370.5, 588.5, 1005.5] },
  { id: 'n20', nome: "Colosseo moderno", rarita: 'ultimate', box: [199.5, 407.5, 558.5, 957.5] },
  { id: 'n10', nome: "Sul lago", rarita: 'comune', box: [158.0, 332.5, 600.5, 1043.5] },
  { id: 'n15', nome: "Giapponese", rarita: 'raro', box: [158.0, 332.5, 600.5, 1043.5] },
  { id: 'n18', nome: "Nel castello", rarita: 'raro', box: [158.5, 332.5, 600.5, 1043.5] },
  { id: 'n21', nome: "Tempio", rarita: 'ultimate', box: [157.5, 332.5, 600.5, 1043.5] },
];
// quelli che hanno gia' il filmato d'ingresso (<id>-ingresso.mp4: il drone che si avvicina, 5 secondi, verticale)
const CON_FILMATO = new Set(['n1', 'n3', 'n4', 'n5', 'n6', 'n7', 'n9', 'n11', 'n13']);

export function stadioDi(teamId) {
  // in prova si pesca fra quelli col filmato, cosi' l'intro si vede completa
  const scelta = STADI.filter((x) => CON_FILMATO.has(x.id)), lista = scelta.length ? scelta : STADI;
  const s = lista[Math.abs(Number(teamId) * 7 + 3) % lista.length];
  return { ...s, alto: media(`/lootone/stadi/${s.id}.jpg`), aerea: media(`/lootone/stadi/${s.id}-aerea.jpg`), filmato: CON_FILMATO.has(s.id) ? media(`/lootone/stadi/${s.id}-ingresso.mp4`) : null };
}
