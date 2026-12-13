// ============================================================
//  L'ANALISI DELLA PARTITA — numeri per chi guarda, non per il motore
//
//  Tutto qui si calcola da quello che il motore ha gia' scritto (eventi e statistiche dei giocatori): non cambia
//  la partita di una virgola. Lo usano il server (la fotografia, flusso.js) e la pagina (diretta.js).
//
//    mappe(eventi)        dove gioca ogni squadra: una griglia del campo coi palloni toccati, e da che parte attacca
//    votoLive(g, subiti)  il voto del giocatore fino a questo momento, da 3 a 10
//
//  Il campo del motore e' 105 x 68, la squadra di casa (lato 0) attacca verso x = 105. Vista con la porta avversaria
//  davanti, la fascia sinistra di casa e' y bassa, quella degli ospiti y alta.
// ============================================================
export const GRIGLIA = { colonne: 14, righe: 9 };
const LUNGO = 105, LARGO = 68;
// i gesti col pallone fra i piedi: il punto e' dove comincia il gesto
const COL_PALLONE = new Set(['passaggio', 'lancio', 'conduzione', 'dribbling', 'cross', 'filtrante', 'tiro', 'punizione_cross', 'angolo', 'rimessa']);
// i palloni presi all'avversario: il punto e' dove succede
const PRESI = new Set(['intercetto', 'contrasto', 'respinta']);
// i gesti che dicono da che parte si attacca: quelli giocati nella meta' campo avversaria. Il tiro non conta (parte
// quasi sempre dal centro e direbbe che tutti attaccano al centro). Le corsie: il centro e' largo quanto l'area
// piccola (da 24,85 a 43,15 metri), il resto sono le fasce. Su 20 partite vere le squadre vanno dal 20 al 60% al centro.
const D_ATTACCO = new Set(['passaggio', 'conduzione', 'dribbling', 'cross', 'lancio', 'filtrante']);
const CENTRO = [24.85, 43.15];

export function mappe(eventi) {
  const n = GRIGLIA.colonne * GRIGLIA.righe;
  const tocchi = [new Array(n).fill(0), new Array(n).fill(0)], attacchi = [[0, 0, 0], [0, 0, 0]];
  for (const e of eventi) {
    if (e.l !== 0 && e.l !== 1) continue;
    const dove = COL_PALLONE.has(e.tipo) ? (e.da ?? e.a) : PRESI.has(e.tipo) ? e.a : null;
    if (!dove) continue;
    const x = Math.min(LUNGO, Math.max(0, dove[0])), y = Math.min(LARGO, Math.max(0, dove[1]));
    const c = Math.min(GRIGLIA.colonne - 1, Math.floor((x / LUNGO) * GRIGLIA.colonne)), r = Math.min(GRIGLIA.righe - 1, Math.floor((y / LARGO) * GRIGLIA.righe));
    tocchi[e.l][r * GRIGLIA.colonne + c]++;
    if (!D_ATTACCO.has(e.tipo)) continue;
    const avanti = e.l === 0 ? x : LUNGO - x;   // metri dalla propria porta
    if (avanti < LUNGO / 2) continue;
    const corsia = y < CENTRO[0] ? 0 : y <= CENTRO[1] ? 1 : 2;   // 0 = y bassa
    attacchi[e.l][e.l === 0 ? corsia : 2 - corsia]++;   // per tutti: 0 sinistra, 1 centro, 2 destra, guardando la porta avversaria
  }
  return { tocchi, attacchi };
}

// Il voto in corsa. Parte da 6 e si muove con quello che il giocatore ha fatto: e' una lettura della partita per chi
// guarda, non la pagella ufficiale. subiti = i gol presi dalla sua squadra mentre era in campo (qui: fino adesso).
export function votoLive(g, subiti = 0) {
  const s = g.st ?? {};
  const rec = (s.contrasti ?? 0) + (s.intercetti ?? 0), passT = s.passT ?? 0;
  let v = 6
    + 1.0 * (s.gol ?? 0) + 0.6 * (s.assist ?? 0)
    + 0.15 * Math.max(0, (s.inPorta ?? 0) - (s.gol ?? 0)) + 0.04 * Math.max(0, (s.tiri ?? 0) - (s.inPorta ?? 0))
    + 0.12 * (s.chiave ?? 0)
    + 0.08 * (s.dribR ?? 0) - 0.04 * Math.max(0, (s.dribT ?? 0) - (s.dribR ?? 0))
    + 0.07 * rec + 0.2 * (s.parate ?? 0)
    - 0.08 * (s.falli ?? 0) - 0.3 * (g.gialli ? 1 : 0) - (g.espulso ? 1.5 : 0);
  // la precisione nei passaggi pesa quanto piu' si e' giocato il pallone (a regime da 25 passaggi in su)
  if (passT >= 4) v += ((s.passR ?? 0) / passT - 0.78) * 2 * Math.min(1, passT / 25);
  if (g.rep === 'GK') v -= 0.35 * subiti; else if (g.rep === 'DEF') v -= 0.15 * subiti;
  return Math.round(Math.min(10, Math.max(3, v)) * 10) / 10;
}
