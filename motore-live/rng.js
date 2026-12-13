// ============================================================
//  GENERATORE CASUALE CON LO STATO DENTRO LA PARTITA
//
//  engine/random.js tiene il seme in una variabile globale: va bene per una
//  partita giocata tutta d'un fiato, non per una che si ferma e riparte.
//  Qui il seme sta nell'oggetto partita (p.seme): salvando la partita si
//  salva anche il punto esatto della sequenza casuale, e riprendendola si
//  ottengono le stesse azioni. E' cio' che permette di applicare un ordine
//  al minuto 63 e rigiocare da li' senza toccare quello che e' gia' successo.
// ============================================================

// mulberry32: un intero a 32 bit di stato, niente dipendenze
export function rnd(p) {
  let t = (p.seme = (p.seme + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Un secondo flusso, solo per gli infortuni: cosi' finche' nessuno si fa male la partita resta identica, azione per
// azione, a quella senza infortuni (stesso seme = stessa partita).
export function rndInf(p) {
  let t = (p.semeInf = (p.semeInf + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Un terzo flusso, per il VAR (stessa ragione di quello degli infortuni)
export function rndVar(p) {
  let t = (p.semeVar = (p.semeVar + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const tra = (p, a, b) => a + rnd(p) * (b - a);

export function scegliPesato(p, pesi) {
  let tot = 0;
  for (const w of pesi) tot += w;
  if (tot <= 0) return Math.floor(rnd(p) * pesi.length);
  let r = rnd(p) * tot;
  for (let i = 0; i < pesi.length; i++) { r -= pesi[i]; if (r <= 0) return i; }
  return pesi.length - 1;
}
