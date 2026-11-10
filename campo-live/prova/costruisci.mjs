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
execFileSync(rolldown, [join(qui, 'avvio.js'), '--format', 'iife', '--platform', 'browser', '--minify', '--file', join(lavoro, 'codice.js')], { stdio: ['ignore', 'ignore', 'inherit'] });
const codice = readFileSync(join(lavoro, 'codice.js'), 'utf8').replaceAll('</script', '<\\/script');

// le squadre: gli slot vengono dalla disposizione salvata o, se manca, dal modulo
const origine = JSON.parse(readFileSync(join(radice, 'motore-live/dati/squadre-prova.json'), 'utf8'));
const squadre = origine.map((s) => ({
  nome: s.nome, sigla: s.sigla, slots: s.disposizione ?? MODULI[s.modulo], titolari: s.titolari, panchina: s.panchina, stemma: s.stemma,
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

const dati = JSON.stringify({ squadre, stemmi, foto }).replaceAll('<', '\\u003c');
const pagina = readFileSync(join(qui, 'pagina.html'), 'utf8').replace('/*DATI*/', () => dati).replace('/*CODICE*/', () => codice);
writeFileSync(uscita, pagina);
console.log(`${uscita}: ${(pagina.length / 1024).toFixed(0)} KB (codice ${(codice.length / 1024).toFixed(0)} KB, dati ${(dati.length / 1024).toFixed(0)} KB, foto ${Object.keys(foto).length})`);
