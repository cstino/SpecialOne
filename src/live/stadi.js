// Gli stadi della diretta (Season 4). Le immagini stanno sul magazzino dei file (media.specialonegame.com):
// /lootone/stadi/<id>.jpg e' la vista dall'alto su cui si gioca, <id>-aerea.jpg la ripresa che apre l'intro.
// box = il riquadro del campo misurato sulla vista dall'alto (tools della grafica: misura-stadio.py), spostato di
// quel poco che serve perche' il suo centro cada sulla linea di meta' campo dell'immagine.
//
// PROVVISORIO: finche' non c'e' LootOne (lo stadio si trova nei PallOni e si monta nel Prepartita) ogni squadra ha
// uno stadio fisso scelto dal suo numero, cosi' in prova la partita si vede in uno stadio vero.
import { media } from '../lib/media';

export const STADI = [
  { id: 'n1', nome: "Di paese", rarita: 'comune', box: [189.5, 341.1, 627.0, 1019.6] },
  { id: 'n2', nome: "Universitario", rarita: 'comune', box: [231.0, 446.6, 541.5, 914.6] },
  { id: 'n3', nome: "Sul fiume", rarita: 'comune', box: [160.0, 329.2, 612.0, 1032.2] },
  { id: 'n4', nome: "Fra i palazzi popolari", rarita: 'comune', box: [223.5, 431.6, 547.5, 929.1] },
  { id: 'n5', nome: "Dell'oratorio", rarita: 'comune', box: [195.5, 395.1, 563.5, 966.1] },
  { id: 'n6', nome: "Dei ferrovieri", rarita: 'comune', box: [200.5, 390.1, 579.5, 971.1] },
  { id: 'n7', nome: "Del mercato", rarita: 'comune', box: [131.0, 316.7, 594.5, 1044.7] },
  { id: 'n8', nome: "Della fabbrica", rarita: 'comune', box: [209.5, 435.1, 566.5, 996.1] },
  { id: 'n9', nome: "Fra le vigne", rarita: 'comune', box: [211.5, 410.4, 567.5, 950.9] },
  { id: 'n11', nome: "Nella cava", rarita: 'comune', box: [198.5, 380.0, 600.0, 1001.5] },
  { id: 'n12', nome: "Nel bosco", rarita: 'raro', box: [161.0, 349.3, 579.5, 1011.8] },
  { id: 'n13', nome: "Sulla scogliera", rarita: 'raro', box: [202.0, 416.5, 553.5, 945.0] },
  { id: 'n14', nome: "Nella neve", rarita: 'raro', box: [214.5, 433.1, 544.5, 928.1] },
  { id: 'n16', nome: "Nell'oasi", rarita: 'raro', box: [206.5, 400.8, 574.0, 959.8] },
  { id: 'n17', nome: "Sull'isola", rarita: 'raro', box: [191.5, 398.4, 549.0, 962.4] },
  { id: 'n19', nome: "Di ghiaccio", rarita: 'ultimate', box: [172.5, 363.2, 588.5, 998.2] },
  { id: 'n20', nome: "Colosseo moderno", rarita: 'ultimate', box: [199.5, 405.4, 558.5, 955.4] },
  { id: 'n10', nome: "Sul lago", rarita: 'comune', box: [158.0, 333.2, 600.5, 1044.2] },
  { id: 'n15', nome: "Giapponese", rarita: 'raro', box: [158.0, 333.2, 600.5, 1044.2] },
  { id: 'n18', nome: "Nel castello", rarita: 'raro', box: [158.5, 333.2, 600.5, 1044.2] },
  { id: 'n21', nome: "Tempio", rarita: 'ultimate', box: [157.5, 333.2, 600.5, 1044.2] },
];
// quelli che hanno gia' il filmato d'ingresso (<id>-ingresso.mp4: il drone che si avvicina, 5 secondi, verticale)
const CON_FILMATO = new Set(['n1', 'n3', 'n4', 'n5', 'n6', 'n7', 'n9', 'n11', 'n13']);

export function stadioDi(teamId) {
  // in prova si pesca fra quelli col filmato, cosi' l'intro si vede completa
  const scelta = STADI.filter((x) => CON_FILMATO.has(x.id)), lista = scelta.length ? scelta : STADI;
  const s = lista[Math.abs(Number(teamId) * 7 + 3) % lista.length];
  return { ...s, alto: media(`/lootone/stadi/${s.id}.jpg`), aerea: media(`/lootone/stadi/${s.id}-aerea.jpg`), filmato: CON_FILMATO.has(s.id) ? media(`/lootone/stadi/${s.id}-ingresso.mp4`) : null };
}
