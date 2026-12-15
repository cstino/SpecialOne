// Gli stadi della diretta (Season 4). Le immagini stanno sul magazzino dei file (media.specialonegame.com):
// /lootone/stadi/<id>.jpg e' la vista dall'alto su cui si gioca, <id>-aerea.jpg la ripresa che apre l'intro.
// box = il riquadro del campo sulla vista dall'alto: i quattro lati passano per le bandierine vere, trovate una per
// una (tools della grafica: misura-stadio.py da' il riquadro di partenza, angoli-stadio.py cerca gli angoli). Conta che
// tornino gli angoli e le linee di fondo: li' si battono i calci d'angolo e li' sta il portiere.
//
// 14/12/2026: l'arena base (n1) aveva il lato destro a 627, sulla pista color sabbia: la linea vera e' a 571 (la
// conferma il cerchio di centrocampo, centrato a 380 fra 189 e 571), e i giocatori sulla fascia destra uscivano dal campo.
//
// Chi non ha scelto un'arena dei PallOni (Gestione -> Stadio) gioca in casa nell'arena base, uguale per tutti e per
// ogni livello (19/11, decisione del committente): il livello dello Stadio serve solo a montare le arene piu' rare.
import { media } from '../lib/media';

export const STADI = [
  { id: 'n1', nome: "Di paese", rarita: 'comune', box: [189.0, 343.0, 571.0, 1021.5] },
  { id: 'n2', nome: "Universitario", rarita: 'comune', box: [231.0, 448.0, 541.0, 915.0] },
  { id: 'n3', nome: "Sul fiume", rarita: 'comune', box: [160.0, 329.0, 598.0, 1031.0] },
  { id: 'n4', nome: "Fra i palazzi popolari", rarita: 'comune', box: [223.0, 433.0, 547.0, 931.0] },
  { id: 'n5', nome: "Dell'oratorio", rarita: 'comune', box: [195.5, 394.0, 563.0, 965.0] },
  { id: 'n6', nome: "Dei ferrovieri", rarita: 'comune', box: [200.0, 389.0, 559.0, 970.0] },
  { id: 'n7', nome: "Del mercato", rarita: 'comune', box: [131.0, 310.5, 594.5, 1038.5] },
  { id: 'n8', nome: "Della fabbrica", rarita: 'comune', box: [209.0, 441.0, 566.5, 1002.0] },
  { id: 'n9', nome: "Fra le vigne", rarita: 'comune', box: [212.0, 414.0, 567.0, 953.5] },
  { id: 'n11', nome: "Nella cava", rarita: 'comune', box: [198.0, 383.0, 577.0, 1004.5] },
  { id: 'n12', nome: "Nel bosco", rarita: 'raro', box: [179.5, 348.0, 579.0, 1010.0] },
  { id: 'n13', nome: "Sulla scogliera", rarita: 'raro', box: [225.0, 417.0, 554.0, 946.0] },
  { id: 'n14', nome: "Nella neve", rarita: 'raro', box: [214.0, 434.0, 545.0, 929.0] },
  { id: 'n16', nome: "Nell'oasi", rarita: 'raro', box: [207.0, 404.0, 558.0, 963.0] },
  { id: 'n17', nome: "Sull'isola", rarita: 'raro', box: [210.0, 401.0, 549.0, 964.0] },
  { id: 'n19', nome: "Di ghiaccio", rarita: 'ultimate', box: [172.5, 371.0, 588.5, 1006.0] },
  { id: 'n20', nome: "Colosseo moderno", rarita: 'ultimate', box: [199.0, 408.0, 559.0, 958.0] },
  { id: 'n10', nome: "Sul lago", rarita: 'comune', box: [158.0, 333.0, 601.0, 1043.0] },
  { id: 'n15', nome: "Giapponese", rarita: 'raro', box: [158.0, 333.0, 601.0, 1043.0] },
  { id: 'n18', nome: "Nel castello", rarita: 'raro', box: [158.0, 333.0, 601.0, 1043.0] },
  { id: 'n21', nome: "Tempio", rarita: 'ultimate', box: [158.0, 332.5, 601.0, 1043.0] },
];
// quelli che hanno gia' il filmato d'ingresso (<id>-ingresso.mp4: il drone che si avvicina, 5 secondi, verticale)
const CON_FILMATO = new Set(['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9', 'n11', 'n12', 'n13', 'n14', 'n16', 'n17', 'n19', 'n20']);

export const ARENA_BASE = 'n1';
export function stadioBase() {
  const s = STADI.find((x) => x.id === ARENA_BASE);
  return { ...s, nome: 'Arena base', alto: media(`/lootone/stadi/${s.id}.jpg`), aerea: media(`/lootone/stadi/${s.id}-aerea.jpg`), filmato: CON_FILMATO.has(s.id) ? media(`/lootone/stadi/${s.id}-ingresso.mp4`) : null };
}
