// ============================================================
//  PAGINA DI PROVA DEL CAMPO 2D — costruzione
//
//  Mette in un unico file HTML la pagina, il codice (motore + campo, impacchettati
//  con rolldown, che arriva insieme a vite), le due squadre di prova, i loro stemmi
//  e le foto dei giocatori (scaricate dall'archivio pubblico delle foto).
//
//  node campo-live/prova/costruisci.mjs /percorso/di/uscita.html
// ============================================================

import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULI } from '../../engine/config.js';

const qui = dirname(fileURLToPath(import.meta.url)), radice = join(qui, '..', '..');
const uscita = process.argv[2];
if (!uscita) { console.error('manca il percorso del file di uscita'); process.exit(1); }

// rolldown sta nei node_modules della cartella principale (le worktree non li hanno)
const rolldown = [join(radice, 'node_modules/.bin/rolldown'), process.env.ROLLDOWN].find((x) => x && existsSync(x));
if (!rolldown) { console.error('rolldown non trovato: indicarlo con ROLLDOWN=/percorso/rolldown'); process.exit(1); }

const lavoro = mkdtempSync(join(tmpdir(), 'campo-live-'));
// AVVIO=avvio-flusso.js costruisce la prova della diretta vera (la partita arriva a pezzi, vedi quel file)
execFileSync(rolldown, [join(qui, process.env.AVVIO ?? 'avvio.js'), '--format', 'iife', '--platform', 'browser', '--minify', '--file', join(lavoro, 'codice.js')], { stdio: ['ignore', 'ignore', 'inherit'] });
const codice = readFileSync(join(lavoro, 'codice.js'), 'utf8').replaceAll('</script', '<\\/script');

// le squadre: gli slot vengono dalla disposizione salvata o, se manca, dal modulo
const origine = JSON.parse(readFileSync(join(radice, 'motore-live/dati/squadre-prova.json'), 'utf8'));
const squadre = origine.map((s) => ({
  nome: s.nome, sigla: s.sigla, modulo: s.modulo, slots: s.disposizione ?? MODULI[s.modulo], titolari: s.titolari, panchina: s.panchina, stemma: s.stemma,
}));

// gli stemmi, rimpiccioliti e incorporati
const stemmi = squadre.map((s) => {
  const file = join(radice, 'public/stemmi-squadra/thumbs', `${String(s.stemma ?? '').replace('preset:', '')}.png`);
  if (!existsSync(file)) return null;
  const piccolo = join(lavoro, `${s.sigla}.png`);
  try { execFileSync('sips', ['-Z', '112', file, '--out', piccolo], { stdio: 'ignore' }); } catch { return null; }
  return `data:image/png;base64,${readFileSync(piccolo).toString('base64')}`;
});

// le foto dei giocatori (160x160, pochi KB l'una): servono alla card del gol
const ARCHIVIO_FOTO = process.env.FOTO ?? 'https://db.specialonegame.com/storage/v1/object/public/player-photos/';
const foto = {};
await Promise.all(origine.flatMap((s) => [...s.titolari, ...s.panchina]).filter((g) => g.foto).map(async (g) => {
  try {
    const r = await fetch(ARCHIVIO_FOTO + g.foto);
    if (!r.ok) return;
    foto[g.id] = `data:${r.headers.get('content-type') ?? 'image/webp'};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
  } catch { /* senza foto la card mostra l'iniziale */ }
}));

// prati da immagine in prova (facoltativi): PRATI=/cartella con prati.json = [{ file, box: [x0, y0, x1, y1] }]
const sfondi = [];
if (process.env.PRATI) {
  for (const x of JSON.parse(readFileSync(join(process.env.PRATI, 'prati.json'), 'utf8'))) {
    sfondi.push({ box: x.box, ...(x.sposta ? { sposta: x.sposta } : {}), src: `data:image/jpeg;base64,${readFileSync(join(process.env.PRATI, x.file)).toString('base64')}`,
      ...(x.video ? { video: process.env.FILMATI_FUORI ? x.video : `data:video/mp4;base64,${readFileSync(join(process.env.PRATI, x.video)).toString('base64')}` } : {}) });
  }
}

// suono del gol in casa in prova (facoltativo): CANZONE=/file.m4a, preparato con prepara-esultanza.py
const suoni = process.env.CANZONE ? { golCasa: `data:audio/mp4;base64,${readFileSync(process.env.CANZONE).toString('base64')}` } : {};
if (process.env.TIFO) suoni.tifo = `data:audio/mp4;base64,${readFileSync(process.env.TIFO).toString('base64')}`;
// sponsor di prova (facoltativi): SPONSOR=nome,nome,... presi da public/loghi-sponsor, resi bianchi e con una misura
// dichiarata (senza, alcuni browser non li disegnano sulla tela)
const loghi = (process.env.SPONSOR ?? '').split(',').filter(Boolean).map((n) => {
  const grezzo = readFileSync(join(radice, 'public/loghi-sponsor', `${n}.svg`), 'utf8'), col = /<svg fill="(#[0-9a-fA-F]{6})"/.exec(grezzo)?.[1] ?? '#888888';
  const svg = grezzo.replace(/<svg fill="[^"]*"/, '<svg fill="#ffffff" width="96" height="96"');
  return { col, src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` };
});
// divise di prova: quattro situazioni per far vedere la scelta automatica (campo-live/divise.js)
const D = (c1, c2, c3 = c2) => ({ c1, c2, c3 });
const casiDivise = [
  { nome: 'Caso 1', casa: { casa: D('#e0162b', '#111118'), trasferta: D('#ffffff', '#e0162b') }, ospite: { casa: D('#b3122a', '#ffb300'), trasferta: D('#ffb300', '#111118') } },
  { nome: 'Caso 2', casa: { casa: D('#e0162b', '#111118'), trasferta: D('#ffffff', '#e0162b') }, ospite: { casa: D('#1647c9', '#ffffff'), trasferta: D('#ffffff', '#1647c9') } },
  { nome: 'Caso 3', casa: { casa: D('#e0162b', '#111118'), trasferta: D('#ffffff', '#e0162b') }, ospite: { casa: D('#c8102e', '#ffffff'), trasferta: D('#ff3b1a', '#111118') } },
  { nome: 'Caso 4', casa: { casa: D('#111118', '#ffe14a'), trasferta: D('#ffe14a', '#111118') }, ospite: { casa: D('#1fa64a', '#ffffff'), trasferta: D('#ffffff', '#1fa64a') } },
];
// le otto frasi che l'allenatore ha portato (nel gioco arrivano dal Prepartita): quattro di base e una per rarita'
const frasi = [
  { nome: 'Buona partita!', verso: 'tutti', barra: -2 }, { nome: 'Bel gol.', verso: 'avversario', barra: -2 },
  { nome: 'Forza ragazzi!', verso: 'giocatori', barra: 0 }, { nome: 'Era fallo!', verso: 'arbitro', barra: 5 },
  { nome: 'Arbitro, sei cieco?', verso: 'arbitro', barra: 11, rarita: 'comune' }, { nome: 'Venduto!', verso: 'arbitro', barra: 17, rarita: 'rara' },
  { nome: 'Cazzo fischi?!', verso: 'arbitro', barra: 20, rarita: 'ultimate' }, { nome: 'Fischia sto cazzo!', verso: 'arbitro', barra: 26, rarita: 'special' },
];
const dati = JSON.stringify({ squadre, stemmi, foto, sfondi, suoni, loghi, casiDivise, frasi }).replaceAll('<', '\\u003c');
const pagina = readFileSync(join(qui, 'pagina.html'), 'utf8').replace('/*DATI*/', () => dati).replace('/*CODICE*/', () => codice);
writeFileSync(uscita, pagina);
console.log(`${uscita}: ${(pagina.length / 1024).toFixed(0)} KB (codice ${(codice.length / 1024).toFixed(0)} KB, dati ${(dati.length / 1024).toFixed(0)} KB, foto ${Object.keys(foto).length})`);
