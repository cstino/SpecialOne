// L'indirizzo di un'immagine da disegnare su una tela (canvas), che va letta col permesso CORS.
//
// Gli stemmi caricati dagli allenatori stanno nello Storage (db.specialonegame.com), che risponde senza
// «Vary: Origin» e con 4 ore di cache. Lo stesso indirizzo firmato si usa anche nei normali <img> (senza CORS):
// il browser tiene quella copia e la ridà anche alla richiesta col permesso, che allora fallisce, e lo stemma sulla
// divisa resta vuoto (Piacenza Calcio, 14/12/2026). Con un parametro in piu' l'indirizzo e' diverso, quindi una
// copia a parte; lo Storage lo ignora. Gli altri indirizzi (le immagini del sito) restano come sono.
// Vale anche per gli indirizzi pubblici (/object/public/): le foto dei giocatori usate nel mezzo busto delle
// figurine. Chi aveva gia' visto il ritratto altrove (rosa, mercato) si ritrovava la figurina con la foto del club
// vero invece del busto in divisa (F. Ivanovic, 16/12/2026).
export function perTela<T extends string | null | undefined>(src: T): T {
  if (!src || !src.includes('/storage/v1/object/')) return src
  return `${src}${src.includes('?') ? '&' : '?'}cors=1` as T
}
