// ============================================================
//  PARTITA LIVE — LA TELECRONACA A DUE VOCI (18/12/2026)
//
//  Giuseppe (telecronista) e Davìd (commento tecnico) raccontano i momenti salienti. Le voci sono file gia' fatti
//  (ElevenLabs, tools/telecronaca/): battute, nomi dei giocatori, squadre, presentazioni negli stadi e aperture delle
//  formazioni. Qui si sceglie lo scambio giusto per l'evento, si montano i pezzi (battuta + nome) e si suonano uno
//  dopo l'altro. Niente si genera in partita.
//
//    creaTelecronaca({ base, giocatore, squadre, abbassa, contesto }) -> { evento(tipo, dati), intro(mancano, pres),
//                                                                    acceso(si?), sblocca(), ferma() }
//      base      indirizzo della cartella dei file (con manifesto.json)
//      giocatore (id in campo) -> id anagrafico (players.id), per il file del nome; null se non si sa
//      squadre   [id casa, id ospite] (teams.id)
//      abbassa   (si) -> abbassa o rialza tifo, sigla e canzone mentre si parla
//      contesto  () -> AudioContext da usare (quello dell'app, nato nel tocco: sull'iPhone e' l'unico che suona)
//
//  Regole: una cosa alla volta. Uno scambio che non riesce a partire entro la sua scadenza si salta (meglio
//  niente che raccontare un tiro di dieci secondi fa); uno piu' importante interrompe quello in corso.
// ============================================================

const PRIORITA = { azione: 1, tiro: 6, punzecchiata: 4, chiacchiera: 0, gol: 10, rigore_esito: 9, rigore: 9, rosso: 8, fine: 8, intervallo: 7, var: 6, palo: 5, parata: 5,
  presentazione: 5, formazione: 5, inizio: 5, infortunio: 4, giallo: 3, fuori: 3, cambio: 2, fuorigioco: 1, allenatore_espulso: 8 };
const SCADENZA = { azione: 600, tiro: 1500, punzecchiata: 1500, gol: 2500, rigore_esito: 6000, rosso: 2500, fine: 4000, intervallo: 4000, rigore: 2000, var: 2500, palo: 1200,
  parata: 1200, presentazione: 3000, formazione: 12000, inizio: 2500, infortunio: 3000, giallo: 2500, fuori: 900, cambio: 4000, fuorigioco: 900, allenatore_espulso: 4000 };
const PAUSA_STESSA_VOCE = 0.12, PAUSA_CAMBIO_VOCE = 0.3;   // secondi fra due pezzi

export function creaTelecronaca(o) {
  let manifesto = null, acceso = true, inOnda = null, coda = null, ctx = null, uscita = null, uscitaD = null;
  const buffer = new Map();   // indirizzo -> Promise<AudioBuffer|null>
  const usati = new Map();    // categoria -> indici usati di recente (per non ripetere sempre la stessa)
  const fatti = new Set();    // momenti dell'intro gia' raccontati
  let pronte = null;          // le due letture delle formazioni, preparate appena arrivano
  let ultimoParlato = Date.now(), punzecchiate = 0, israele = false, economia = 0, chiacchiere = 0;   // economia: sviolinate, al massimo 2   // Israele: al massimo una volta a partita
  let tiroDetto = 0, inAzione = null, fasciaDetta = false;   // la narrazione dell'azione in corso

  // Parla solo nelle partite di squadre che hanno le loro voci (per ora la Serie F): le altre restano senza.
  fetch(o.base + 'manifesto.json').then((r) => (r.ok ? r.json() : null))
    .then((m) => { if (m && o.squadre.every((id) => m.squadre?.[id])) manifesto = m; }).catch(() => {});

  function audio() {
    if (ctx && ctx.state !== 'closed') return ctx;
    try { ctx = o.contesto?.() ?? null; } catch { ctx = null; }
    if (!ctx) { const C = typeof window !== 'undefined' ? (window.AudioContext ?? window.webkitAudioContext) : null; if (!C) return null; ctx = new C(); }
    uscita = ctx.createGain(); uscita.gain.value = 1; uscita.connect(ctx.destination);
    // Davìd e' registrato ~3 dB sotto Giuseppe (mediana −21,3 contro −18,1 LUFS, misurata il 20/12/2026):
    // si alza di 3 dB, con un limitatore davanti perche' i suoi picchi arrivano gia' quasi a 0 dB.
    const limita = ctx.createDynamicsCompressor();
    limita.threshold.value = -2; limita.knee.value = 0; limita.ratio.value = 20; limita.attack.value = 0.002; limita.release.value = 0.12;
    limita.connect(uscita);
    uscitaD = ctx.createGain(); uscitaD.gain.value = 1.41; uscitaD.connect(limita);
    return ctx;
  }
  // al massimo 4 richieste insieme: una formazione intera chiesta tutta di colpo (25 file) intasava il server dei file
  let inVolo = 0;
  const attesa = [];
  function scarica(url) {
    return new Promise((ok) => {
      const via = () => { inVolo++; fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
        .then((ab) => { inVolo--; attesa.shift()?.(); ok(ab); }); };
      if (inVolo < 4) via(); else attesa.push(via);
    });
  }
  function carica(file) {
    if (!file) return Promise.resolve(null);
    const url = o.base + file;
    if (!buffer.has(url)) {
      const c = audio();
      buffer.set(url, !c ? Promise.resolve(null) : scarica(url)
        .then((ab) => (ab ? new Promise((ok) => c.decodeAudioData(ab, ok, () => ok(null))) : null)).catch(() => null)
        // chi e' arrivato in rosa da poche ore puo' non avere ancora il nome urlato: si usa quello normale
        .then((b) => (b || !/^nomi\/(urlato|sospeso)\//.test(file) ? b : carica(file.replace(/^nomi\/(urlato|sospeso)\//, 'nomi/normale/')))));
    }
    return buffer.get(url);
  }

  // Dove comincia e finisce la voce in un file (i file di ElevenLabs hanno un po' di silenzio in testa e in coda):
  // si suona solo quella parte, cosi' i pezzi montati stanno vicini come in una frase vera.
  const tagli = new WeakMap();
  function bordi(b) {
    if (tagli.has(b)) return tagli.get(b);
    const x = b.getChannelData(0), soglia = 0.012, n = x.length, sr = b.sampleRate;
    let a = 0, z = n - 1;
    while (a < n && Math.abs(x[a]) < soglia) a++;
    while (z > a && Math.abs(x[z]) < soglia) z--;
    const da = Math.max(0, a / sr - 0.015), fino = Math.min(b.duration, z / sr + 0.06);
    const out = fino - da > 0.1 ? { da, dur: fino - da } : { da: 0, dur: b.duration };
    tagli.set(b, out); return out;
  }

  // uno a caso fra quelli non usati di recente
  function scegli(cat) {
    const lista = manifesto?.scambi?.[cat]; if (!lista?.length) return null;
    const recenti = usati.get(cat) ?? [];
    const liberi = lista.map((_, i) => i).filter((i) => !recenti.includes(i));
    const i = (liberi.length ? liberi : lista.map((_, k) => k))[Math.floor(Math.random() * (liberi.length || lista.length))];
    usati.set(cat, [...recenti, i].slice(-Math.max(1, Math.floor(lista.length / 2))));
    return lista[i];
  }
  // tono: true o 'urlato', 'sospeso' («Tonali...», nelle catene), altrimenti normale
  const nomeGiocatore = (id, tono) => { const pid = id != null ? o.giocatore(id) : null; return pid ? `nomi/${tono === true || tono === 'urlato' ? 'urlato' : tono === 'sospeso' ? 'sospeso' : 'normale'}/${pid}.mp3` : null; };
  const nomeSquadra = (lato, urlato) => manifesto?.squadre?.[o.squadre[lato]]?.[urlato ? 'urlato' : 'normale'] ?? null;

  // uno scambio del manifesto -> pezzi da suonare [{ voce, file }]. Se manca un nome, la battuta col nome si salta.
  function pezzi(scambio, d = {}) {
    const out = [];
    for (const b of scambio ?? []) {
      let nome = null;
      if (b.slot === 'giocatore') { nome = nomeGiocatore(d.g, b.urlato ? 'urlato' : b.sospeso ? 'sospeso' : 'normale'); if (!nome) continue; }
      if (b.slot === 'squadra') { nome = nomeSquadra(d.l, b.urlato); if (!nome) continue; }
      // il nome in testa (b.prima) o in fondo; mai in mezzo a una frase lasciata a meta'
      if (nome && b.prima) out.push({ voce: b.voce, file: nome });
      if (b.file) out.push({ voce: b.voce, file: b.file, ...(nome && b.prima ? { attacca: true } : {}) });
      if (nome && !b.prima) out.push({ voce: b.voce, file: nome, attacca: true });
    }
    return out;
  }

  function manda(tipo, lista, scadenza, limite) {
    if (!acceso || !lista.length) return;
    // un pezzo d'azione che arriva mentre si parla si perde: la voce non deve restare indietro rispetto al campo
    if (tipo === 'azione' && inOnda?.tipo === 'chiacchiera') { interrompi(); coda = null; }
    if (tipo === 'azione' && (inOnda || coda)) return;
    const p = PRIORITA[tipo] ?? 1, voce = { tipo, p, lista, scade: Date.now() + (scadenza ?? SCADENZA[tipo] ?? 2000), ...(limite ? { limite } : {}) };
    for (const x of lista) carica(x.file);   // si comincia a scaricare subito
    if (typeof window !== 'undefined' && Array.isArray(window.__teleDiario)) window.__teleDiario.push({ ora: Date.now(), tipo: 'chiesto:' + tipo, file: [] });
    ultimoParlato = Date.now();
    // chi e' piu' importante interrompe; ma un pezzo d'azione quasi finito si lascia chiudere (il tiro aspetta)
    if (inOnda && p > inOnda.p && !(inOnda.tipo === 'azione' && (inOnda.fine ?? 0) - Date.now() < 900)) { interrompi(); coda = null; parti(voce); return; }
    if (inOnda && inOnda.tipo === 'azione') { voce.scade += 1000; coda = voce; return; }
    if (inOnda) { if (!coda || p >= coda.p) coda = voce; return; }
    parti(voce);
  }
  function interrompi() { if (!inOnda) return; inOnda.fermato = true; for (const s of inOnda.sorgenti) { try { s.stop(); } catch { /* gia' finita */ } } inOnda = null; o.abbassa?.(false); }

  async function parti(voce) {
    const c = audio(); if (!c) return;
    if (c.state === 'suspended') { try { await c.resume(); } catch { /* niente */ } }
    if (Date.now() > voce.scade) { prossimo(); return; }
    inOnda = { ...voce, sorgenti: [], fermato: false };
    const mio = inOnda;
    const bufs = await Promise.all(voce.lista.map((x) => carica(x.file)));
    if (mio.fermato || inOnda !== mio) return;
    if (Date.now() > voce.scade + 1500 && voce.p < 9) { inOnda = null; prossimo(); return; }   // e' arrivato troppo tardi
    o.abbassa?.(true);
    // per le prove: chi vuole sapere cosa e' andato in onda mette un array in window.__teleDiario
    if (typeof window !== 'undefined' && Array.isArray(window.__teleDiario)) window.__teleDiario.push({ ora: Date.now(), tipo: voce.tipo, file: voce.lista.map((x) => x.file) });
    // i pezzi da suonare, senza il silenzio in testa e in coda (bordi)
    let pz = voce.lista.map((x, i) => ({ ...x, b: bufs[i], ...(bufs[i] ? bordi(bufs[i]) : {}) })).filter((x) => x.b);
    const pausa = (x, prima) => (!prima ? 0 : x.attacca ? 0.06 : x.elenco ? 0.05 : (prima.voce === x.voce ? PAUSA_STESSA_VOCE : PAUSA_CAMBIO_VOCE));
    const durata = (l, v = 1) => l.reduce((a, x, i) => a + pausa(x, l[i - 1]) + x.dur / v, 0);
    // con un limite (le formazioni nell'intro, il gol prima che si riparta): se non ci sta, via i pezzi «taglia»
    // (reparti, commento) a partire dalla fine. Mai accelerare: anche il 10% in piu' alza le voci, che diventano
    // acute (committente, 18/12/2026). Se resta lungo, la voce finisce a gioco ripartito.
    const vel = 1;
    if (voce.limite) {
      const resta = (voce.limite - Date.now()) / 1000 - 0.1;
      for (let k = pz.length - 1; k >= 0 && durata(pz) > resta; k--) if (pz[k].taglia) pz = pz.filter((_, j) => j !== k);
    }
    let t = c.currentTime + 0.05;
    pz.forEach((x, i) => {
      t += pausa(x, pz[i - 1]);
      const s = c.createBufferSource(); s.buffer = x.b; s.playbackRate.value = vel; s.connect(x.voce === 'D' ? uscitaD : uscita); s.start(t, x.da, x.dur);
      mio.sorgenti.push(s); t += x.dur / vel;
    });
    const fine = (t - c.currentTime) * 1000;
    mio.fine = Date.now() + fine;
    if (typeof window !== 'undefined' && Array.isArray(window.__teleDiario)) { const u = window.__teleDiario[window.__teleDiario.length - 1]; if (u) { u.fine = mio.fine; u.n = pz.length; u.vel = vel; } }
    setTimeout(() => { ultimoParlato = Date.now(); if (inOnda !== mio) return; inOnda = null; o.abbassa?.(false); prossimo(); }, Math.max(0, fine) + 60);
  }
  function prossimo() { const v = coda; coda = null; if (v) parti(v); }

  const caso = (p) => Math.random() < p;
  // Davìd chiama il protagonista «il Dottor...» (scandendo «Dottor») prima del suo commento, una volta su tre.
  // Se il file non c'e' (giocatore arrivato da poco) il commento parte senza.
  // al posto del commento di Davìd, ogni tanto, un insulto (al giocatore che ha sbagliato o all'allenatore)
  function insulto(lista, cat, p) {
    if (!caso(p)) return lista;
    const ins = pezzi(scegli(cat)); if (!ins.length) return lista;
    return [...lista.filter((x) => x.voce !== 'D'), ...ins];
  }
  // dopo una sviolinata Giuseppe se la ride («Davìd, ma non dire cazzate! Ahahah»), e a volte Davìd risponde
  const ridi = (p = 0.5) => (caso(p) ? [...pezzi(scegli('risata2')), ...(caso(0.35) ? pezzi(scegli('risposta_risata')) : [])].map((x) => ({ ...x, taglia: true })) : []);
  // ogni tanto, al posto del commento, Davìd paragona il protagonista a un sistema economico europeo (sempre col «Dottor»)
  function economico(lista, g, cat, p) {
    const pid = g != null ? o.giocatore(g) : null;
    if (!pid || economia >= 2 || !caso(p)) return null;
    const sv = pezzi(scegli(cat)); if (!sv.length) return null;
    economia++;
    return [...lista.filter((x) => x.voce !== 'D'), { voce: 'D', file: `nomi/dottore/${pid}.mp3`, facoltativo: true }, ...sv, ...ridi()];
  }
  function dottore(lista, g) {
    const pid = g != null ? o.giocatore(g) : null, i = lista.findIndex((x) => x.voce === 'D');
    if (!pid || i < 0 || !caso(1 / 3)) return lista;
    return [...lista.slice(0, i), { voce: 'D', file: `nomi/dottore/${pid}.mp3`, facoltativo: true }, ...lista.slice(i)];
  }

  // Un momento della partita. dati: g (giocatore in campo), l (lato 0/1), gol [casa, ospite] dopo l'evento,
  // minuto, svantaggio (il lato che segna era stato sotto in questa partita), rigore
  function evento(tipo, d = {}) {
    if (!manifesto || !acceso) return;
    const S = (cat, dd = d) => pezzi(scegli(cat), dd);
    if (tipo === 'gol') {
      const gl = d.gol ?? [0, 0], pari = gl[0] === gl[1], avanti = gl[d.l] > gl[1 - d.l];
      let lista = d.rigore ? S('rigore_gol') : [...S('gol_annuncio'), ...(caso(0.5) ? S('gol_squadra').map((x) => ({ ...x, taglia: true })) : [])];
      if (!d.rigore) {
        if (d.minuto >= 85) lista.push(...S('gol_finale'));
        else if (!israele && caso(0.08)) { israele = true; lista.push(...S('sviolinata_gol'), ...ridi(0.4)); }
        else lista.push(...S(pari ? 'gol_pareggio' : avanti && d.svantaggio ? 'gol_rimonta' : 'gol_commento'));
      }
      // d.entro: i secondi prima che si riparta (la diretta li conta dalla fine della canzone): se non ci sta, via i pezzi «taglia»
      manda(d.rigore ? 'rigore_esito' : 'gol', economico(lista, d.g, 'commozione', 0.1) ?? dottore(lista, d.g), null, d.entro ? Date.now() + d.entro * 1000 : undefined); return;
    }
    if (tipo === 'parata' || tipo === 'palo' || tipo === 'fuori') {
      if (d.rigore) { if (tipo === 'parata') manda('rigore_esito', dottore(insulto(S('rigore_parato'), 'insulto_rigore', 0.5), d.g)); return; }
      // tiro gia' raccontato dalla narrazione dell'azione: Giuseppe urla l'esito, Davìd a volte commenta
      if (Date.now() - tiroDetto < 4000) {
        tiroDetto = 0;
        const commento = caso(tipo === 'fuori' ? 0.3 : 0.6) ? pezzi(scegli(tipo), d).filter((x) => x.voce === 'D') : [];
        let l2 = [...S(`az_${tipo}`), ...commento];
        if (tipo === 'fuori') l2 = insulto(l2, 'insulto_errore', 0.25);
        const chi = tipo === 'parata' ? d.g2 : d.g;
        manda(tipo, economico(l2, chi, tipo === 'parata' ? 'commozione' : 'commozione_errore', 0.1) ?? dottore(l2, chi), 3500); return;
      }
      if (tipo === 'fuori' && !caso(0.45)) return;
      const tiro = caso(tipo === 'fuori' ? 0.3 : 0.5) ? S('tiro') : [];
      const sc = scegli(tipo); if (!sc) return;
      const p = pezzi(sc, d), commento = tipo === 'fuori' ? caso(0.35) : caso(0.75);
      manda(tipo, dottore([...tiro, ...(commento ? p : p.filter((x) => x.voce === 'G'))], tipo === 'parata' ? d.g2 : d.g)); return;
    }
    if (tipo === 'fuorigioco') { if (caso(0.35)) manda(tipo, S('fuorigioco').filter((x, i) => i === 0 || caso(0.4))); return; }
    if (tipo === 'giallo') { manda(tipo, dottore(S(tipo), d.g)); return; }
    if (tipo === 'rosso') { manda(tipo, dottore(insulto(S(tipo), 'insulto_rosso', 0.4), d.g)); return; }
    if (tipo === 'var') { let l = S('var'); if (!israele && caso(0.5)) { israele = true; l = [...l.filter((x) => x.voce === 'G'), ...S('sviolinata_var'), ...ridi(0.4)]; } manda(tipo, l); return; }
    if (tipo === 'infortunio') {
      // «È una notizia drammatica, terribile, per la Prosecco»: frase intera di Davìd, per squadra
      const fr = manifesto.infortuni?.[o.squadre[d.l]];
      let l = S('infortunio');
      if (fr?.length && caso(0.7)) l = [...l.filter((x) => x.voce === 'G'), { voce: 'D', file: fr[Math.floor(Math.random() * fr.length)] }];
      manda(tipo, l); return;
    }
    if (tipo === 'rigore') { manda(tipo, S(tipo)); return; }
    if (tipo === 'cambio') {
      // «Si muove Caronte: cambio.» (frase per allenatore, tools/telecronaca/allenatori.json), chi entra, poi il
      // commento tecnico di Davìd (committente, 18/12/2026). Senza la frase dell'allenatore, come prima.
      const al = manifesto.allenatori?.[o.squadre[d.l]]?.cambio;
      if (!al?.length) { if (caso(0.5)) manda(tipo, insulto(S('cambio'), 'insulto_allenatore', 0.3)); return; }
      if (!caso(0.7)) return;
      const entra = pezzi(manifesto.scambi?.cambio?.[1], d).filter((x) => x.voce === 'G');
      manda(tipo, insulto([{ voce: 'G', file: al[Math.floor(Math.random() * al.length)] }, ...entra, ...S('cambio_tecnico')], 'insulto_allenatore', 0.25)); return;
    }
    if (tipo === 'allenatore_espulso') {
      const al = manifesto.allenatori?.[o.squadre[d.l]]?.espulso; if (!al?.length) return;
      manda(tipo, [{ voce: 'G', file: al[Math.floor(Math.random() * al.length)] }, ...(caso(0.6) ? S('espulsione_allenatore') : [])]); return;
    }
    if (tipo === 'inizio') { if (inOnda?.tipo === 'formazione' || inOnda?.tipo === 'presentazione') { interrompi(); coda = null; } manda(tipo, S('inizio')); return; }
    if (tipo === 'intervallo' && !israele && caso(0.3)) { israele = true; manda(tipo, [...S('sviolinata_intervallo'), ...ridi(0.4)]); return; }
    if (tipo === 'intervallo') { const gl = d.gol ?? [0, 0]; manda(tipo, S(gl[0] + gl[1] === 0 ? 'intervallo_zero' : gl[0] !== gl[1] && caso(0.5) ? 'intervallo_vantaggio' : 'intervallo')); return; }
    if (tipo === 'fine') {
      const gl = d.gol ?? [0, 0], scarto = Math.abs(gl[0] - gl[1]), vince = gl[0] > gl[1] ? 0 : 1;
      if (!scarto) { manda(tipo, S('fine_pareggio')); return; }
      // meta' delle volte Giuseppe dice chi ha vinto, l'altra meta' com'e' andata (di misura, larga)
      const lista = caso(0.5) ? S('fine_vince', { l: vince }) : [];
      if (!lista.length) lista.push(...S(scarto >= 3 ? 'fine_larga' : scarto === 1 ? 'fine_misura' : 'fine'));
      manda(tipo, lista);
    }
  }

  // La narrazione delle azioni (solo nelle occasioni: occasione = la stessa squadra tira entro pochi secondi, lo
  // decide la diretta guardando gli eventi gia' arrivati). e = evento del motore: passaggio, filtrante, lancio,
  // dribbling, conduzione, cross, tiro. Chi ha palla si nomina una volta; poi «per {chi riceve}».
  function azione(e, occasione) {
    if (!manifesto || !acceso) return;
    if (e.tipo === 'tiro') {
      if (e.pz) return;   // la punizione ha la sua scena
      const cat = e.testa ? 'az_testa' : (e.d ?? 0) >= 20 ? 'az_lontano' : 'az_tiro';
      const lista = pezzi(scegli(cat), { g: e.g });
      if (!lista.length) return;
      if (e.esito === 'respinto') lista.push(...pezzi(scegli('az_murato')));
      tiroDetto = Date.now(); inAzione = null; fasciaDetta = false;
      manda('tiro', lista); return;
    }
    if (!occasione) { inAzione = null; fasciaDetta = false; return; }
    const nomina = (g) => (inAzione === g ? [] : [{ voce: 'G', file: nomeGiocatore(g, 'sospeso') }].filter((x) => x.file));
    let lista = [];
    if ((e.tipo === 'passaggio' || e.tipo === 'filtrante' || e.tipo === 'lancio') && e.ok && e.g2 != null) {
      const cat = e.tipo === 'filtrante' ? 'az_filtrante' : e.tipo === 'lancio' ? 'az_lancio' : 'az_passa';
      lista = [...nomina(e.g), ...pezzi(scegli(cat), { g: e.g2 })];
      if (lista.length) inAzione = e.g2;
    } else if (e.tipo === 'dribbling' && e.ok) { lista = pezzi(scegli('az_dribbling'), { g: e.g }); inAzione = e.g; }
    else if (e.tipo === 'conduzione' && !fasciaDetta && e.da && e.a && (e.da[1] < 14 || e.da[1] > 54) && Math.abs(e.a[0] - e.da[0]) > 8) {
      lista = [...nomina(e.g), ...pezzi(scegli('az_fascia'))]; fasciaDetta = true; inAzione = e.g;
    } else if (e.tipo === 'cross') { const sc = scegli('az_cross') ?? []; lista = [...(sc.some((b) => b.slot) ? [] : nomina(e.g)), ...pezzi(sc, { g: e.g })]; inAzione = null; }
    if (lista.length) manda('azione', lista);
  }
  // Ogni tanto, nei momenti tranquilli della partita, Giuseppe punzecchia Davìd (al massimo due volte).
  function tick(inGioco) {
    if (!manifesto || !acceso || !inGioco || inOnda || coda) return;
    // le chiacchiere: dopo 20 secondi di silenzio, al massimo cinque a partita, una ogni tanto
    if (chiacchiere < 5 && Date.now() - ultimoParlato > 20000 && caso(0.02)) { chiacchiere++; manda('chiacchiera', pezzi(scegli('chiacchiera')), 1500); return; }
    if (punzecchiate >= 2 || Date.now() - ultimoParlato < 35000) return;
    if (!caso(0.5)) { ultimoParlato = Date.now() - 25000; return; }   // un'altra occasione fra dieci secondi
    punzecchiate++;
    if (!israele && caso(0.25)) { israele = true; manda('punzecchiata', pezzi(scegli('sviolinata_punzecchiata'))); return; }
    manda('punzecchiata', pezzi(scegli('punzecchiata')));
  }

  // L'intro (intro.js, 60 secondi): la presentazione nello stadio sulla locandina, poi le due formazioni lette
  // reparto per reparto mentre compaiono (scene undici0 e undici1). mancano = secondi al calcio d'inizio.
  function intro(mancano, pres) {
    if (!manifesto || !acceso || mancano == null || mancano <= 0) return;
    if (mancano <= 59.5 && mancano > 50 && !fatti.has('stadio')) {
      fatti.add('stadio');
      const sc = manifesto.presentazioni?.[o.squadre[0]];
      if (sc?.length) { const lista = sc[Math.floor(Math.random() * sc.length)].map((x) => ({ voce: x.voce, file: x.file })); lista.push(...pezzi(scegli('ospite'), { l: 1 }).map((x) => ({ ...x, taglia: true }))); manda('presentazione', lista, null, Date.now() + (mancano - 43.3) * 1000); }
    }
    // le formazioni arrivano 45 secondi prima del via: si preparano e si scaricano subito, cosi' partono in tempo
    if (!pronte && pres?.squadre?.every((x) => x?.undici?.length)) { pronte = [0, 1].map((l) => formazione(l, pres.squadre[l])); for (const x of pronte.flat()) carica(x.file); }
    for (const [lato, da, a] of [[0, 43, 24], [1, 23, 4]]) {   // le scene undici0 e undici1 di intro.js
      const chiave = `undici${lato}`;
      if (mancano <= da && mancano > a && !fatti.has(chiave) && pronte) {
        fatti.add(chiave);
        if (inOnda?.tipo === 'formazione' || inOnda?.tipo === 'presentazione') { interrompi(); coda = null; }   // ogni formazione nella sua scena
        manda('formazione', pronte[lato], null, Date.now() + (mancano - a) * 1000);
      }
    }
  }
  // «La Prosecco si presenta con il 3-5-2» + in porta... in difesa... a centrocampo... in attacco..., con i nomi
  function formazione(lato, sq) {
    const id = o.squadre[lato], modulo = String(sq.modulo ?? '').split(' ')[0];
    const apertura = manifesto.formazioni?.[id]?.[modulo];
    const lista = apertura ? [{ voce: 'G', file: apertura }] : pezzi(scegli('ospite'), { l: lato }).slice(-1);
    const REP = { GK: 'porta', CB: 'difesa', LB: 'difesa', RB: 'difesa', LWB: 'difesa', RWB: 'difesa', CDM: 'centrocampo', CM: 'centrocampo',
      LM: 'centrocampo', RM: 'centrocampo', CAM: 'centrocampo', LW: 'attacco', RW: 'attacco', CF: 'attacco', ST: 'attacco' };
    for (const rep of ['porta', 'difesa', 'centrocampo', 'attacco']) {
      const chi = sq.undici.filter((g) => (REP[g.slot] ?? 'centrocampo') === rep).map((g) => (g.pid ? `nomi/sospeso/${g.pid}.mp3` : nomeGiocatore(g.id, 'sospeso'))).filter(Boolean);
      if (!chi.length) continue;
      lista.push(...pezzi(scegli(`reparto_${rep}`)).map((x) => ({ ...x, taglia: true })));
      for (const f of chi) lista.push({ voce: 'G', file: f, elenco: true });
    }
    if (lato === 1 && caso(0.35)) lista.push(...pezzi(scegli('formazione_commento')).map((x) => ({ ...x, taglia: true })));
    return lista;
  }

  return {
    evento, intro, azione, tick,
    pronta: () => !!manifesto && acceso,   // ha le voci di questa partita e l'audio e' acceso
    acceso(si) { if (si === undefined) return acceso; acceso = !!si; if (!acceso) { interrompi(); coda = null; } return acceso; },
    sblocca() { const c = audio(); if (c?.state === 'suspended') c.resume().catch(() => {}); },
    ferma() { interrompi(); coda = null; },
  };
}
