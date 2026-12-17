// Genera la guida di Claudio (il bot di WhatsApp, ~/SpecialOne-whatsapp/conoscenza/guida.md) dalla guida dell'app
// (src/components/Help.tsx, ARGOMENTI_AIUTO): la stessa guida pubblica che i giocatori leggono nell'app, in markdown.
//   node tools/whatsapp/genera-guida.mjs [uscita]     (predefinita: ~/SpecialOne-whatsapp/conoscenza/guida.md)
import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const help = readFileSync(new URL('../../src/components/Help.tsx', import.meta.url), 'utf8');
const inizio = help.indexOf('ARGOMENTI_AIUTO: Argomento[] = [');
const elenco = help.slice(inizio, help.indexOf('\n]', inizio));
// titolo fra apici singoli o doppi («Albo d'oro»)
const voci = [...elenco.matchAll(/titolo: (?:'((?:[^'\\]|\\.)*)'|"([^"]*)"),\s*corpo: <>([\s\S]*?)<\/>,?\s*\n\s*},/g)]
  .map((m) => [null, m[1] ?? m[2], m[3]]);

const pulisci = (t) => t.replace(/\{' '\}/g, ' ').replace(/\s+/g, ' ').trim();
function md(jsx) {
  let s = jsx
    .replace(/<strong>\s*/g, ' **').replace(/\s*<\/strong>/g, '** ')
    .replace(/<em>/g, '_').replace(/<\/em>/g, '_')
    .replace(/<tr>/g, '\n|').replace(/<td>/g, ' ').replace(/<\/td>/g, ' |').replace(/<\/tr>/g, '')
    .replace(/<li>/g, '\n- ').replace(/<\/li>/g, '')
    .replace(/<p>/g, '\n\n').replace(/<\/p>/g, '\n\n')
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ');
  // dentro un paragrafo gli a capo del codice diventano spazi; restano solo per le righe di tabella ed elenco
  const sistema = (r) => pulisci(r).replace(/\*\* ([,.;:)])/g, '**$1').replace(/\( \*\*/g, '(**');
  return s.split(/\n\n+/).map((par) => {
    const righe = par.split('\n').map(sistema).filter(Boolean);
    return /^\||^- /m.test(righe.join('\n')) ? righe.join('\n') : righe.join(' ');
  }).filter(Boolean).join('\n\n');
}

const oggi = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
let out = `# Guida di SpecialOne\n\nGenerata il ${oggi} dalla guida dell'app (src/components/Help.tsx). È la guida pubblica: quello che c'è qui i giocatori lo possono leggere nell'app.\n`;
for (const [, titolo, corpo] of voci) out += `\n## ${titolo.replace(/\\'/g, "'")}\n\n${md(corpo)}\n`;

const dest = process.argv[2] ?? join(homedir(), 'SpecialOne-whatsapp/conoscenza/guida.md');
if (existsSync(dest)) copyFileSync(dest, dest + '.prima');
writeFileSync(dest, out);
console.log(`${voci.length} voci -> ${dest}`);
