// ============================================================
//  CAMPO 2D — LA DIRETTA (pagina di prova)
//
//  Tiene insieme motore, registro, regia e disegno, e muove il tabellone, la
//  cronaca breve e i numeri. In questa prova ogni tempo viene giocato dal
//  motore tutto in una volta e poi mostrato in due minuti e mezzo.
// ============================================================

import { creaPartita } from '../motore-live/motore.js';
import { creaRegistro, registraTempo } from './registro.js';
import { creaRegia, tempoMotore, segmentoA, prossimaAzione, velocita } from './regia.js';
import { scenaA } from './scena.js';
import { creaCampo, cognome } from './campo2d.js';

const SEC_INTERVALLO = 4;
const NUMERI = [['tiri', 'Tiri'], ['porta', 'In porta'], ['angoli', 'Angoli'], ['falli', 'Falli'], ['fuorigioco', 'Fuorigioco'], ['pass', 'Passaggi']];

export function avviaDiretta(radice, squadre, stemmi = [], foto = {}) {
  const el = (sel) => radice.querySelector(sel);
  const campo = creaCampo(el('#campo'));
  let p, reg, regia, seme = 0, iTempo = 0, r = 0, iF = 0, iE = 0;
  let fase = 'gioco', pausa = false, vel = 1, attesa = 0, salto = true, ultimo = 0;
  let gol = [0, 0], num = null, righe = [], marcatori = [[], []];
  const scritto = new Map();

  // scrive nel tabellone solo quando il testo cambia davvero
  const scrivi = (sel, testo) => { if (scritto.get(sel) !== testo) { scritto.set(sel, testo); el(sel).textContent = testo; } };
  const nome = (id) => cognome(reg.giocatori.get(id)?.nome ?? '');
  const minutoDi = (tm, s) => { const m = Math.floor(s / 60) + 1; return m > 45 ? `${tm * 45}+${m - 45}'` : `${(tm - 1) * 45 + m}'`; };
  const vuoti = () => Object.fromEntries(NUMERI.map(([k]) => [k, [0, 0]]));

  squadre.forEach((s, i) => {
    el(`#sigla${i}`).textContent = s.sigla; el(`#nome${i}`).textContent = s.nome;
    if (stemmi[i]) el(`#stemma${i}`).src = stemmi[i];
  });

  function nuova(nuovoSeme) {
    seme = nuovoSeme;
    p = creaPartita(squadre[0], squadre[1], { seme });
    reg = creaRegistro(p);
    campo.usaGiocatori(reg.giocatori); campo.azzera();
    iTempo = 0; gol = [0, 0]; num = vuoti(); righe = []; marcatori = [[], []]; iF = 0; iE = 0;
    iniziaTempo();
    el('#sipario').hidden = true; el('#gol').classList.remove('su'); el('#avviso').classList.remove('su');
    scrivi('#seme', `partita n. ${seme}`);
    cronaca("Calcio d'inizio", '');
  }

  function iniziaTempo() {
    registraTempo(reg);
    reg.effetti.sort((a, b) => a.t0 - b.t0);
    regia = creaRegia(reg, iTempo);
    r = 0; fase = 'gioco'; salto = true;
  }

  function cronaca(testo, minuto, tono = '') {
    righe.unshift({ testo, minuto, tono });
    righe.length = Math.min(righe.length, 4);
    el('#cronaca').replaceChildren(...righe.map((x, i) => {
      const li = document.createElement('li');
      li.className = `${x.tono} ${i === 0 ? 'nuova' : ''}`.trim();
      const m = document.createElement('span'); m.className = 'min'; m.textContent = x.minuto;
      const t = document.createElement('span'); t.textContent = x.testo;
      li.append(m, t);
      return li;
    }));
  }

  function avviso(testo, tono) {
    const a = el('#avviso');
    a.textContent = testo; a.className = `avviso ${tono}`;
    void a.offsetWidth;   // fa ripartire l'animazione
    a.classList.add('su');
  }

  // Un effetto del registro: sul campo (se non si sta saltando avanti) e sul tabellone
  function effetto(f, muto) {
    if (!muto) campo.effetto(f);
    if (f.tipo !== 'esito') return;
    const sq = squadre[f.l].sigla;
    if (f.esito === 'gol') {
      gol[f.l]++;
      marcatori[f.l].push(`${nome(f.g)} ${minutoA(f.t0)}`);
      cronaca(`GOL ${sq} — ${nome(f.g)}  ${gol[0]}-${gol[1]}`, minutoA(f.t0), `rete lato${f.l}`);
      if (!muto) cardGol(f);
    } else if (f.esito === 'parata') {
      cronaca(`Parata di ${nome(f.g2)} su ${nome(f.g)}`, minutoA(f.t0));
      if (!muto) avviso('PARATA', 'freddo');
    } else if (f.esito === 'palo') {
      cronaca(`Palo di ${nome(f.g)}`, minutoA(f.t0), 'forte');
      if (!muto) avviso('PALO', 'chiaro');
    }
  }

  const minutoA = (t) => minutoDi(iTempo + 1, t - regia.da);

  // La card del gol: la stessa della cronaca di oggi (testata, foto, cognome, risultato, squadra e minuto).
  // Entra un attimo dopo che la palla e' in rete e dura quanto la festa della regia.
  function cardGol(f) {
    const chi = nome(f.g), img = el('#golFoto'), g = el('#gol');
    el('#golFiligrana').textContent = chi; el('#golChi').textContent = chi;
    el('#golIniziale').textContent = chi.charAt(0);
    img.hidden = !foto[f.g]; el('#golIniziale').hidden = !!foto[f.g];
    if (foto[f.g]) img.src = foto[f.g];
    el('#golSigla0').textContent = squadre[0].sigla; el('#golSigla1').textContent = squadre[1].sigla;
    el('#golSigla0').className = f.l === 0 ? 'segna' : ''; el('#golSigla1').className = f.l === 1 ? 'segna' : '';
    el('#golNum0').textContent = String(gol[0]); el('#golNum1').textContent = String(gol[1]);
    el('#golStemma').hidden = !stemmi[f.l];
    if (stemmi[f.l]) el('#golStemma').src = stemmi[f.l];
    el('#golSquadra').textContent = squadre[f.l].nome;
    el('#golQuando').textContent = `${minutoA(f.t0)} · ${iTempo ? '2º tempo' : '1º tempo'}${f.rigore ? ' · su rigore' : ''}`;
    g.style.setProperty('--durata', `${(3 / vel).toFixed(2)}s`);
    g.classList.remove('su'); void g.offsetWidth; g.classList.add('su');   // fa ripartire l'animazione
  }

  // Un evento del motore: conta per i numeri e, se e' importante, va in cronaca
  function evento(e, muto) {
    const l = e.l, sq = l != null ? squadre[l].sigla : '', m = minutoDi(e.tm, e.s);
    if (e.tipo === 'tiro' || e.tipo === 'rigore') { num.tiri[l]++; if (e.esito === 'gol' || e.esito === 'parata') num.porta[l]++; }
    else if (e.tipo === 'angolo') num.angoli[l]++;
    else if (e.tipo === 'fallo') num.falli[l]++;
    else if (e.tipo === 'fuorigioco') { num.fuorigioco[l]++; if (!muto) avviso('FUORIGIOCO', 'giallo'); }
    else if (e.tipo === 'passaggio' || e.tipo === 'filtrante' || e.tipo === 'lancio') num.pass[l]++;
    if (e.tipo === 'rigore') { cronaca(`Rigore per ${sq}: tira ${nome(e.g)}`, m, 'forte'); if (!muto) avviso('RIGORE', 'chiaro'); }
    else if (e.tipo === 'giallo') cronaca(`Giallo a ${nome(e.g)} (${sq})`, m, 'giallo');
    else if (e.tipo === 'rosso') { cronaca(`Rosso a ${nome(e.g)} (${sq})`, m, 'rosso'); if (!muto) avviso('ROSSO', 'rosso'); }
    else if (e.tipo === 'cambio') cronaca(`Cambio ${sq}: entra ${nome(e.g)}, esce ${nome(e.g2)}`, m);
  }

  function sipario(titolo, finale) {
    el('#siparioTitolo').textContent = titolo;
    el('#siparioRis').textContent = `${squadre[0].sigla} ${gol[0]} – ${gol[1]} ${squadre[1].sigla}`;
    el('#siparioMarcatori').textContent = finale || gol[0] + gol[1] ? [marcatori[0].join(', '), marcatori[1].join(', ')].filter(Boolean).join('  ·  ') : '';
    el('#siparioTasti').hidden = !finale;
    el('#sipario').hidden = false;
  }

  function numeri(sc) {
    const tot = sc.pos[0] + sc.pos[1] || 1, q = Math.round((100 * sc.pos[0]) / tot);
    scrivi('#poss0', `${q}%`); scrivi('#poss1', `${100 - q}%`);
    el('#possBarra').style.width = `${q}%`;
    for (const [k] of NUMERI) { scrivi(`#n-${k}-0`, String(num[k][0])); scrivi(`#n-${k}-1`, String(num[k][1])); }
  }

  function fotogramma(ora) {
    requestAnimationFrame(fotogramma);
    const dt = Math.min(0.1, (ora - ultimo) / 1000 || 0);
    ultimo = ora;
    if (!reg) return;
    if (fase === 'intervallo' && !pausa) {
      attesa -= dt;
      if (attesa <= 0) { iTempo = 1; iniziaTempo(); el('#sipario').hidden = true; cronaca('Comincia il secondo tempo', "46'"); }
    }
    if (fase === 'gioco' && !pausa) r += dt * vel;
    if (fase === 'gioco' && r >= regia.durata) {
      r = regia.durata;
      passa(regia.a, salto);
      if (iTempo === 0) { fase = 'intervallo'; attesa = SEC_INTERVALLO; cronaca('Fine primo tempo', minutoA(regia.a)); sipario('INTERVALLO', false); }
      else { fase = 'fine'; cronaca('Fischio finale', minutoA(regia.a)); sipario('FINALE', true); }
    }
    const t = fase === 'gioco' ? tempoMotore(regia, r) : regia.a;
    const seg = segmentoA(regia, Math.min(r, regia.durata - 1e-6));
    if (fase === 'gioco') passa(t, salto);
    const sc = scenaA(reg, t);
    const azione = fase === 'gioco' && (seg.tipo === 'azione' || seg.tipo === 'festa');
    campo.disegna(sc, pausa ? 0 : dt, { azione, salto, vel: velocita(seg) * vel });
    salto = false;

    scrivi('#ris0', String(gol[0])); scrivi('#ris1', String(gol[1]));
    scrivi('#minuto', fase === 'fine' ? '90\'' : fase === 'intervallo' ? '45\'' : minutoDi(iTempo + 1, t - regia.da));
    const stato = fase === 'fine' ? 'FINALE' : fase === 'intervallo' ? 'INTERVALLO' : pausa ? 'IN PAUSA' : azione ? 'OCCASIONE' : 'IN DIRETTA';
    if (scritto.get('stato') !== stato) { scritto.set('stato', stato); const s = el('#stato'); s.textContent = stato; s.className = `stato ${azione ? 'occasione' : fase === 'gioco' && !pausa ? 'diretta' : ''}`; }
    scrivi('#ritmo', fase === 'gioco' ? `tempo ×${Math.max(1, Math.round(velocita(seg) * vel))}` : '');
    numeri(sc);
  }

  // fa passare tutto quello che e' successo fino al secondo t della partita
  function passa(t, muto) {
    while (iF < reg.effetti.length && reg.effetti[iF].t0 <= t) effetto(reg.effetti[iF++], muto);
    while (iE < reg.eventi.length && reg.eventi[iE].t <= t) evento(reg.eventi[iE++], muto);
  }

  // ---- i comandi di prova ----
  el('#pausa').addEventListener('click', () => { pausa = !pausa; el('#pausa').textContent = pausa ? 'Riprendi' : 'Pausa'; });
  for (const b of radice.querySelectorAll('[data-vel]')) {
    b.addEventListener('click', () => {
      vel = Number(b.dataset.vel);
      for (const x of radice.querySelectorAll('[data-vel]')) x.setAttribute('aria-pressed', String(x === b));
    });
  }
  el('#prossima').addEventListener('click', () => {
    if (fase !== 'gioco') return;
    const dove = prossimaAzione(regia, r);
    r = dove ?? regia.durata; salto = true;
  });
  const rigioca = () => nuova(seme), altra = () => nuova(1 + Math.floor(Math.random() * 999999));
  for (const b of radice.querySelectorAll('[data-fa="rigioca"]')) b.addEventListener('click', rigioca);
  for (const b of radice.querySelectorAll('[data-fa="nuova"]')) b.addEventListener('click', altra);

  const misura = () => { campo.ridimensiona(); salto = true; };
  if (typeof ResizeObserver === 'function') new ResizeObserver(misura).observe(el('#campo')); else addEventListener('resize', misura);

  el('#numeri').replaceChildren(...NUMERI.map(([k, etichetta]) => {
    const riga = document.createElement('div'); riga.className = 'numero';
    const a = document.createElement('b'); a.id = `n-${k}-0`; a.textContent = '0';
    const c = document.createElement('span'); c.textContent = etichetta;
    const b = document.createElement('b'); b.id = `n-${k}-1`; b.textContent = '0';
    riga.append(a, c, b);
    return riga;
  }));

  campo.ridimensiona();
  altra();
  requestAnimationFrame(fotogramma);
  return { nuova, stato: () => ({ fase, r, seme, gol }) };
}
