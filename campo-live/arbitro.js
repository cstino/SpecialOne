// ============================================================
//  PARTITA LIVE — LE FRASI VELOCI E LA PAZIENZA DELL'ARBITRO
//
//  Le regole in un posto solo, uguali per il server (che decide) e per la pagina (che disegna la barra fra una
//  risposta del server e l'altra). Le frasi non toccano mai la partita: muovono solo la pazienza dell'arbitro.
//
//  Lo stato di un allenatore: { paz, inRosso, ammonito, espulso, il, ultima }
//    paz       la barra, da 0 a 100: sale a ogni frase, scende da sola di CALO punti al secondo
//    inRosso   secondi passati nella zona rossa (si smaltiscono a meta' velocita' quando se ne esce)
//    il        l'istante (millisecondi) a cui lo stato e' aggiornato;  ultima = l'istante dell'ultima frase
//
//    avanza(stato, adesso)                  lo stato portato a un istante successivo, senza frasi nel mezzo
//    diFrase(stato, frase, carattere, adesso) -> { stato, rifiuto?, giallo?, rosso? }
// ============================================================
export const ARBITRO = { attesa: 5, giallo: 60, rosso: 80, secRosso: 10, calo: 0.5, calma: 0.5 };

// Le otto frasi di prova, uguali per tutti finche' non ci sara' LootOne (poi arriveranno dal Prepartita): quattro di
// base e una per rarita'. barra = di quanto muove la pazienza (sotto zero la calma).
export const FRASI_PROVA = [
  { nome: 'Buona partita!', verso: 'tutti', barra: -2 }, { nome: 'Bel gol.', verso: 'avversario', barra: -2 },
  { nome: 'Forza ragazzi!', verso: 'giocatori', barra: 0 }, { nome: 'Era fallo!', verso: 'arbitro', barra: 5 },
  { nome: 'Arbitro, sei cieco?', verso: 'arbitro', barra: 11, rarita: 'comune' }, { nome: 'Venduto!', verso: 'arbitro', barra: 17, rarita: 'rara' },
  { nome: 'Cazzo fischi?!', verso: 'arbitro', barra: 20, rarita: 'ultimate' }, { nome: 'Fischia sto cazzo!', verso: 'arbitro', barra: 26, rarita: 'special' },
];

// ogni partita ha il suo arbitro: da permissivo (0,8) a permaloso (1,3), deciso dal seme
export const carattereDi = (seme) => 0.8 + (Math.abs(Number(seme) || 0) % 6) / 10;
export const nuovoStato = (adesso) => ({ paz: 0, inRosso: 0, ammonito: false, espulso: false, il: adesso, ultima: 0 });

export function avanza(a, adesso) {
  const dt = Math.max(0, (adesso - a.il) / 1000);
  if (a.espulso || dt === 0) return { ...a, il: Math.max(a.il, adesso) };
  // quanto di questo tempo si passa ancora in zona rossa, mentre la barra scende
  const rosso = Math.min(dt, Math.max(0, (a.paz - ARBITRO.rosso) / ARBITRO.calo));
  const espulso = a.inRosso + rosso >= ARBITRO.secRosso;
  return { ...a, il: adesso, espulso,
    paz: espulso ? 100 : Math.max(0, a.paz - ARBITRO.calo * dt),
    inRosso: espulso ? ARBITRO.secRosso : Math.max(0, a.inRosso + rosso - (dt - rosso) / 2) };
}

export function diFrase(a, frase, carattere, adesso) {
  const ora = avanza(a, adesso);
  if (ora.espulso) return { stato: ora, rifiuto: 'Sei stato espulso: non puoi più parlare.' };
  const manca = ARBITRO.attesa - (adesso - ora.ultima) / 1000;
  if (manca > 0) return { stato: ora, rifiuto: `Puoi parlare di nuovo fra ${Math.ceil(manca)} second${Math.ceil(manca) === 1 ? 'o' : 'i'}.` };
  const paz = Math.min(100, Math.max(0, ora.paz + (frase.barra > 0 ? frase.barra * carattere : frase.barra * ARBITRO.calma)));
  const rosso = paz >= 100, giallo = !rosso && !ora.ammonito && paz >= ARBITRO.giallo;
  return { stato: { ...ora, paz, ultima: adesso, ammonito: ora.ammonito || giallo || rosso, espulso: rosso }, giallo, rosso };
}
