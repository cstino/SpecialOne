// ============================================================
//  CAMPO 2D — LA REGIA
//
//  45 minuti di partita devono stare in due minuti e mezzo veri. La regia decide
//  come: le occasioni da gol si vedono quasi a velocita' vera, i tiri innocui
//  scorrono veloci, il gioco a centrocampo vola e i tempi morti spariscono.
//
//  Non cambia niente di quello che succede: sposta solo l'orologio.
//  t = secondi di partita (motore), r = secondi veri dall'inizio del tempo.
// ============================================================

export const REGIA = {
  SEC_TEMPO: 150,        // secondi veri per ogni tempo
  VEL_AZIONE: 1.5,       // le occasioni: una volta e mezza la velocita' vera
  VEL_MEZZA: 4,          // i tiri fuori o murati
  SEC_FESTA: 3.2,        // secondi veri dopo un gol, prima che si riparta
  PESO_MORTO: 0.2,       // un secondo a palla ferma dura un quinto di uno giocato
  PRIMA: 13,             // di quanti secondi di partita al massimo si torna indietro prima del tiro
  EVENTI_PRIMA: 5,       // ... e di quanti tocchi
  DOPO: 1.1,             // secondi di partita dopo che la palla e' arrivata
  QUOTA_MAX: 0.6,        // le occasioni non possono mangiarsi piu' di questa parte del tempo
};

const PRIO = { flusso: 0, morto: 1, festa: 2, mezza: 3, azione: 4 };
const TOCCHI = new Set(['passaggio', 'filtrante', 'lancio', 'conduzione', 'dribbling', 'cross', 'angolo', 'punizione', 'punizione_cross', 'rimessa', 'rinvio']);

export function creaRegia(reg, iTempo, opt = {}) {
  const C = { ...REGIA, ...opt };
  // opt.daT / opt.daR: si pianifica solo il resto del tempo, da quel secondo di partita e da quel secondo vero.
  // Serve nella diretta vera, dove tutti guardano con lo stesso orologio: dopo un ordine il futuro cambia ma
  // quello che e' gia' andato in onda no, e il tempo deve finire comunque a SEC_TEMPO.
  const tempo = reg.tempi[iTempo], da = Math.max(tempo.da, opt.daT ?? tempo.da), a = tempo.a, daR = opt.daR ?? 0;
  const budget = Math.max(1, C.SEC_TEMPO - daR);
  const evs = reg.eventi.filter((e) => e.tm === iTempo + 1 && e.t >= da && e.t <= a);
  const finestre = [];

  // palla ferma: sta in fondo a ogni azione del motore
  for (let i = 1; i < reg.quadri.length; i++) {
    const q = reg.quadri[i], prec = reg.quadri[i - 1];
    if (q.t <= da || prec.t >= a || q.morto < 2) continue;
    const gol = q.gol[0] + q.gol[1] > prec.gol[0] + prec.gol[1];
    finestre.push({ tipo: gol ? 'festa' : 'morto', t0: Math.max(da, q.t - q.morto), t1: Math.min(a, q.t) });
  }

  // i tiri: si torna indietro di qualche tocco per vedere come nasce l'occasione
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    if (e.tipo !== 'tiro' && e.tipo !== 'rigore') continue;
    const grande = e.tipo === 'rigore' || e.esito === 'gol' || e.esito === 'parata' || e.esito === 'palo';
    let t0 = e.t - 0.4, tocchi = 0;
    const indietro = grande ? C.PRIMA : 5, quanti = grande ? C.EVENTI_PRIMA : 2;
    for (let j = i - 1; j >= 0 && tocchi < quanti; j--) {
      const x = evs[j];
      if (e.t - x.t > indietro) break;
      if (!TOCCHI.has(x.tipo)) continue;
      if (x.l !== e.l) break;
      t0 = x.t - 0.3; tocchi++;
    }
    if (e.tipo === 'rigore') t0 = e.t - 1.5;
    const volo = (e.tipo === 'rigore' ? 1.3 : 0.25) + 0.9;
    finestre.push({ tipo: grande ? 'azione' : 'mezza', t0: Math.max(da, t0), t1: Math.min(a, e.t + volo + C.DOPO), ev: e });
  }

  // si taglia il tempo nei punti in cui cambia qualcosa e ogni pezzo prende il tipo piu' importante che lo copre
  const tagli = [...new Set([da, a, ...finestre.flatMap((f) => [f.t0, f.t1])])].filter((t) => t >= da && t <= a).sort((x, y) => x - y);
  const segmenti = [];
  for (let i = 0; i + 1 < tagli.length; i++) {
    const t0 = tagli[i], t1 = tagli[i + 1], m = (t0 + t1) / 2;
    if (t1 - t0 < 1e-6) continue;
    let tipo = 'flusso';
    for (const f of finestre) if (f.t0 <= m && m < f.t1 && PRIO[f.tipo] > PRIO[tipo]) tipo = f.tipo;
    const u = segmenti[segmenti.length - 1];
    if (u && u.tipo === tipo) u.t1 = t1; else segmenti.push({ tipo, t0, t1 });
  }

  // quanto dura davvero ogni pezzo
  let fisso = 0, mobile = 0;
  for (const s of segmenti) {
    const d = s.t1 - s.t0;
    if (s.tipo === 'azione') s.sec = d / C.VEL_AZIONE;
    else if (s.tipo === 'mezza') s.sec = d / C.VEL_MEZZA;
    else if (s.tipo === 'festa') s.sec = Math.min(C.SEC_FESTA, d);
    else { s.peso = d * (s.tipo === 'morto' ? C.PESO_MORTO : 1); mobile += s.peso; continue; }
    fisso += s.sec;
  }
  const tetto = budget * C.QUOTA_MAX;
  const stretta = fisso > tetto ? tetto / fisso : 1;
  const lambda = mobile > 0 ? (budget - fisso * stretta) / mobile : 0;
  let r = daR;
  for (const s of segmenti) {
    s.r0 = r;
    r += s.peso != null ? s.peso * lambda : s.sec * stretta;
    s.r1 = r;
  }

  const regia = { iTempo, da, a, durata: r, segmenti, i: 0 };
  return regia;
}

// Il pezzo di regia che contiene il secondo vero r
export function segmentoA(regia, r) {
  const S = regia.segmenti;
  let i = regia.i;
  if (i >= S.length || S[i].r0 > r) i = 0;
  while (i < S.length - 1 && S[i].r1 <= r) i++;
  regia.i = i;
  return S[i];
}

// Dal tempo vero al tempo di partita
export function tempoMotore(regia, r) {
  if (r <= 0) return regia.da;
  if (r >= regia.durata) return regia.a;
  const s = segmentoA(regia, r);
  return s.t0 + (s.t1 - s.t0) * ((r - s.r0) / Math.max(1e-9, s.r1 - s.r0));
}

// Quante volte piu' veloce del vero sta scorrendo la partita in quel momento
export function velocita(s) { return (s.t1 - s.t0) / Math.max(1e-9, s.r1 - s.r0); }

// Dove comincia la prossima occasione (per il tasto "prossima azione"); null se non ce ne sono piu'
export function prossimaAzione(regia, r) {
  for (const s of regia.segmenti) if (s.tipo === 'azione' && s.r0 > r + 0.05) return s.r0;
  return null;
}
