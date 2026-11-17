// @ts-nocheck
import { media } from './media'
// Il disegno delle divise (LootOne, docs/decisioni-lootone.md §8): portato tale e quale dal creatore di prova approvato
// il 12/11/2026 (tools/divise/creatore-divise.html). Le fantasie Comuni e Rare sono disegnate qui; le Ultimate e le
// Special ricolorano una texture. Niente tipi: e' codice di disegno su tela, tenuto identico alla versione approvata.

export const TECNICI_RAR = [["libera", ["lotto", "umbro"]], ["comune", ["asics", "mizuno", "newbalance"]], ["rara", ["puma", "underarmour"]], ["ultimate", ["adidas", "nike"]], ["special", ["jordan"]]];
export const SPONSOR_RAR = [["libera", ["specialone", "pepsi"]], ["comune", ["fiat", "ryanair", "ikea", "lidl", "dhl", "revolut", "toyota", "xiaomi"]], ["rara", ["cocacola", "redbull", "monster", "playstation", "samsung", "sisal", "admiral"]], ["ultimate", ["apple", "leagueoflegends", "openai", "anthropic"]], ["special", ["spacex", "pokemon", "dragonball"]]];
export const PAGA = {"specialone": {"paga": "60 $One a vittoria", "u": "vinci con 4 gol di scarto", "s": "vinci 5-0 o più"}, "pepsi": {"paga": "20 $One a gol", "u": "5 gol segnati", "s": "6 gol segnati"}, "fiat": {"paga": "250 $One a vittoria in casa", "u": "vinci in casa con 3 gol di scarto", "s": "vinci in casa con 4 gol di scarto"}, "ryanair": {"paga": "350 $One a vittoria in trasferta", "u": "vinci fuori casa con 2 gol di scarto", "s": "vinci fuori casa con 3 gol di scarto"}, "ikea": {"paga": "1 $One ogni 7 passaggi riusciti", "u": "500 passaggi riusciti", "s": "550 passaggi riusciti"}, "lidl": {"paga": "200 $One a porta inviolata", "u": "vinci 3-0 o più", "s": "vinci 5-0 o più"}, "dhl": {"paga": "50 $One ad assist", "u": "un giocatore con 2 assist", "s": "un giocatore con 3 assist"}, "revolut": {"paga": "5 $One a dribbling riuscito", "u": "15 dribbling riusciti", "s": "17 dribbling riusciti"}, "toyota": {"paga": "12 $One a tiro in porta", "u": "9 tiri in porta", "s": "11 tiri in porta"}, "xiaomi": {"paga": "4 $One a tiro", "u": "22 tiri", "s": "27 tiri"}, "cocacola": {"paga": "50 $One a gol", "u": "4 gol segnati", "s": "5 gol segnati"}, "redbull": {"paga": "6 $One a tiro", "u": "20 tiri", "s": "25 tiri"}, "monster": {"paga": "5 $One a contrasto vinto", "u": "22 contrasti vinti", "s": "25 contrasti vinti"}, "playstation": {"paga": "200 $One a vittoria", "u": "vinci con 3 gol di scarto", "s": "vinci con 4 gol di scarto"}, "samsung": {"paga": "300 $One se chiudi col possesso dal 55% in su", "u": "possesso dal 60% in su", "s": "possesso dal 65% in su"}, "sisal": {"paga": "150 $One se segnano tutte e due le squadre", "u": "vinci segnando almeno 3 gol e subendone almeno 1", "s": "vinci subendo almeno 2 gol"}, "admiral": {"paga": "130 $One se non perdi", "u": "vinci segnando almeno 4 gol", "s": "vinci segnando almeno 5 gol"}, "apple": {"paga": "370 $One a porta inviolata", "u": "vinci 3-0 o più", "s": "vinci 4-0 o più"}, "leagueoflegends": {"paga": "85 $One ad assist", "u": "3 assist di squadra", "s": "3 assist dello stesso giocatore"}, "openai": {"paga": "65 $One a gol", "u": "una doppietta", "s": "una tripletta"}, "anthropic": {"paga": "1 $One ogni 4 passaggi riusciti", "u": "85% di passaggi riusciti", "s": "88% di passaggi riusciti"}, "spacex": {"paga": "26 $One a tiro in porta", "u": "8 tiri in porta", "s": "10 tiri in porta"}, "pokemon": {"paga": "100 $One per ogni marcatore diverso", "u": "3 marcatori diversi", "s": "4 marcatori diversi"}, "dragonball": {"paga": "360 $One a vittoria", "u": "vinci con almeno 7 tiri in porta", "s": "7 gol in totale nella partita"}, "lotto": {"paga": "20 $One a partita giocata"}, "umbro": {"paga": "30 $One a vittoria"}, "asics": {"paga": "2 $One a tiro"}, "mizuno": {"paga": "3 $One a dribbling riuscito"}, "newbalance": {"paga": "60 $One a porta inviolata"}, "puma": {"paga": "25 $One a gol"}, "underarmour": {"paga": "2 $One a contrasto vinto"}, "adidas": {"paga": "90 $One a vittoria"}, "nike": {"paga": "10 $One a tiro in porta"}, "jordan": {"paga": "50 $One a gol"}};
export const NOME_SPONSOR = {"lotto": "Lotto", "umbro": "Umbro", "asics": "Asics", "mizuno": "Mizuno", "newbalance": "New Balance", "puma": "Puma", "underarmour": "Under Armour", "adidas": "Adidas", "nike": "Nike", "jordan": "Jordan", "specialone": "SpecialOne", "pepsi": "Pepsi", "fiat": "Fiat", "ryanair": "Ryanair", "ikea": "IKEA", "lidl": "Lidl", "dhl": "DHL", "revolut": "Revolut", "toyota": "Toyota", "xiaomi": "Xiaomi", "cocacola": "Coca-Cola", "redbull": "Red Bull", "monster": "Monster", "playstation": "PlayStation", "samsung": "Samsung", "sisal": "Sisal", "admiral": "Admiral", "apple": "Apple", "leagueoflegends": "League of Legends", "openai": "OpenAI", "anthropic": "Anthropic", "spacex": "SpaceX", "pokemon": "Pokémon", "dragonball": "Dragon Ball"};
// dove sta il file di ogni logo e se e' a piu' colori (in quel caso non si tinge)
export const LOGO_INFO = {"lotto": {"ext": "png", "colori": false}, "umbro": {"ext": "png", "colori": false}, "asics": {"ext": "png", "colori": false}, "mizuno": {"ext": "png", "colori": false}, "newbalance": {"ext": "svg"}, "puma": {"ext": "svg"}, "underarmour": {"ext": "svg"}, "adidas": {"ext": "svg"}, "nike": {"ext": "svg"}, "jordan": {"ext": "svg"}, "specialone": {"ext": "svg"}, "pepsi": {"ext": "png", "colori": true}, "fiat": {"ext": "svg"}, "ryanair": {"ext": "svg"}, "ikea": {"ext": "svg"}, "lidl": {"ext": "svg"}, "dhl": {"ext": "svg"}, "revolut": {"ext": "svg"}, "toyota": {"ext": "svg"}, "xiaomi": {"ext": "svg"}, "cocacola": {"ext": "svg"}, "redbull": {"ext": "svg"}, "monster": {"ext": "png", "colori": true}, "playstation": {"ext": "svg"}, "samsung": {"ext": "svg"}, "sisal": {"ext": "png", "colori": true}, "admiral": {"ext": "svg"}, "apple": {"ext": "svg"}, "leagueoflegends": {"ext": "svg"}, "openai": {"ext": "svg"}, "anthropic": {"ext": "svg"}, "spacex": {"ext": "svg"}, "pokemon": {"ext": "svg"}, "dragonball": {"ext": "png", "colori": true}};
export const RARITA = { libera: ['Di tutti', '#a59bbd'], comune: ['Comune', '#d9dbe3'], rara: ['Rara', '#58b6ff'], ultimate: ['Ultimate', '#d07bff'], special: ['Special', '#ffcf5a'] };
export const TAVOLOZZA = ['#ffffff','#e8e8ee','#9aa0ad','#3a3d48','#111118','#e0162b','#8f0f24','#ff6a1a','#ffb300','#ffe14a','#1fa64a','#0c5f37','#19c9c0','#2fa3ff','#1647c9','#0d1f52','#6a35d6','#b78bff','#ff4fa3','#7a4a22','#d9b98a','#c9a227','#5a0f3c','#8fd3ff'];
export const DIVISE_INIZIALI = {
  casa:      { fantasia:'righe-v', c1:'#e0162b', c2:'#111118', c3:'#111118', colletto:1, principale:'specialone', tecnico:'lotto', stemma:'destra' },
  trasferta: { fantasia:'tinta',   c1:'#ffffff', c2:'#e0162b', c3:'#e0162b', colletto:3, principale:'specialone', tecnico:'lotto', stemma:'destra' },
  portiere:  { fantasia:'tinta',   c1:'#c8f03c', c2:'#111118', c3:'#111118', colletto:1, principale:'specialone', tecnico:'lotto', stemma:'destra' },
};

const S = 720, CX = 360;
// ---------- le fantasie: ognuna disegna sul foglio 720x720 con i due colori ----------
const hex = (c) => [parseInt(c.slice(1,3),16), parseInt(c.slice(3,5),16), parseInt(c.slice(5,7),16)];
const mix = (a, b, t) => { const x = hex(a), y = hex(b); return `rgb(${x.map((v,i) => Math.round(v + (y[i]-v)*t)).join(',')})`; };
const piena = (g, c) => { g.fillStyle = c; g.fillRect(0, 0, S, S); };
function casuale(seme) { let s = seme; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }
// grana a puntini (maglie «sabbiate»): n puntini di un colore, sempre uguali a parita' di seme
const grana = (g, col, n, seme, alfa = 0.5) => { const r = casuale(seme); g.fillStyle = col; g.globalAlpha = alfa; for (let i = 0; i < n; i++) { const d = 1 + r() * 2.4; g.fillRect(r() * S, r() * S, d, d); } g.globalAlpha = 1; };
// toni dello stesso colore (k<0 piu' scuro, k>0 piu' chiaro): le fantasie dalle Rare in su lavorano tono su tono, come le maglie vere
const tono = (c, k) => mix(c, k < 0 ? '#000000' : '#ffffff', Math.abs(k));
// trama fine del tessuto, quasi invisibile: toglie l'aria di disegno piatto
function trama(g) { g.save(); g.globalAlpha = 0.055; g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); for (let k = -S; k < S; k += 7) { g.moveTo(k, 0); g.lineTo(k + S, S); } g.stroke(); g.globalAlpha = 0.05; g.strokeStyle = '#000000'; g.beginPath(); for (let k = 0; k < S * 2; k += 7) { g.moveTo(k, 0); g.lineTo(k - S, S); } g.stroke(); g.restore(); }
// Fantasie da texture (Ultimate e Special): immagini preparate da prepara-texture.py, ricolorate qui punto per punto.
// R = tono (meta' = colore pieno della squadra), G = quanto e' secondo colore, B = luce del secondo colore.
const TEX = {};
function daTexture(g, id, a, b, scura) {
  const tx = TEX[id]; if (!tx) { piena(g, a); return; }
  const A = hex(a), B = hex(b), im = g.createImageData(S, S), q = im.data, p = tx.data;
  const scuro = A.map((v) => v * 0.16), chiaro = A.map((v) => v + (255 - v) * 0.82);
  for (let i = 0; i < q.length; i += 4) {
    const t = p[i] / 255, k = p[i + 1] / 255, l = p[i + 2] / 255, lampo = Math.max(0, l - 0.8) * 1.6;
    if (scura) {   // fondo buio: i grigi restano scuri e prendono appena il secondo colore, il rosso della texture si accende del colore principale
      const tt = Math.pow(t, 1.15);
      // scura === 2 (galassia): i ruoli si scambiano, le nubi grigie prendono il colore principale e il rosso il secondo
      const X = scura === 2 ? A : B, Y = scura === 2 ? B : A, forza = scura === 2 ? 0.85 : 0.5;
      for (let c = 0; c < 3; c++) { const base = 8 + (X[c] * forza + (1 - forza) * 236 - 8) * tt + 70 * Math.max(0, tt - 0.75) * 4 * (1 - X[c] / 255), acc = Y[c] * (0.35 + 0.65 * l) + (255 - Y[c]) * lampo; q[i + c] = Math.min(255, base + (acc - base) * k); }
      q[i + 3] = 255; continue;
    }
    for (let c = 0; c < 3; c++) {
      const base = t < 0.5 ? scuro[c] + (A[c] - scuro[c]) * t * 2 : A[c] + (chiaro[c] - A[c]) * (t - 0.5) * 2;
      const acc = B[c] * (0.3 + 0.7 * l) + (255 - B[c]) * lampo;
      q[i + c] = base + (acc - base) * k;
    }
    q[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}
const FANTASIE = [
  { id:'tinta', nome:'Tinta unita', r:'libera', f:(g,a) => piena(g,a) },
  { id:'righe-v', nome:'Righe verticali', r:'libera', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (let x = CX - 22 - 88*4; x < S; x += 88) g.fillRect(x, 0, 44, S); } },
  { id:'righe-o', nome:'Righe orizzontali', r:'libera', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (let y = 96; y < S; y += 96) g.fillRect(0, y, S, 48); } },
  { id:'maniche', nome:'Maniche a contrasto', r:'libera', maniche:true, f:(g,a) => piena(g,a) },
  { id:'palo', nome:'Palo', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(CX - 62, 0, 124, S); } },
  { id:'sbarra', nome:'Sbarra', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.beginPath(); g.moveTo(140, 20); g.lineTo(250, 20); g.lineTo(600, 700); g.lineTo(490, 700); g.fill(); } },
  { id:'gessato', nome:'Gessato', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (let x = CX - 3 - 34*12; x < S; x += 34) g.fillRect(x, 0, 6, S); } },
  { id:'meta', nome:'Metà e metà', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(CX, 0, S, S); } },
  { id:'quarti', nome:'Quarti', r:'rara', f:(g,a,b) => { const sa = g.createLinearGradient(0, 0, 0, S); sa.addColorStop(0, tono(a, 0.08)); sa.addColorStop(1, tono(a, -0.18)); piena(g, sa); const sb = g.createLinearGradient(0, 0, 0, S); sb.addColorStop(0, tono(b, 0.08)); sb.addColorStop(1, tono(b, -0.18)); g.fillStyle = sb; g.fillRect(CX, 0, S, 372); g.fillRect(0, 372, CX, S); trama(g); } },
  { id:'sfumatura', nome:'Sfumatura a punti', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 120, 0, 700); s.addColorStop(0, a); s.addColorStop(0.45, a); s.addColorStop(1, tono(a, -0.18)); piena(g, s); g.fillStyle = b; const q = 20; for (let j = 0; j * q < S; j++) for (let i = -1; i * q < S + q; i++) { const y = j * q, forza = Math.min(1, Math.max(0, (y - 230) / 330)), rr = forza * forza * q * 0.78; if (rr > 0.5) { g.beginPath(); g.arc(i * q + (j % 2 ? q / 2 : 0), y, rr, 0, 6.3); g.fill(); } } trama(g); } },
  { id:'zigzag', nome:'Zigzag', r:'rara', f:(g,a,b) => { piena(g, a); g.lineJoin = 'miter'; const linea = (y, larg, col, alfa) => { g.strokeStyle = col; g.lineWidth = larg; g.globalAlpha = alfa; g.beginPath(); for (let x = -40, k = 0; x <= S + 40; x += 60, k++) g.lineTo(x, y + (k % 2 ? -30 : 30)); g.stroke(); }; for (let y = 60; y < 760; y += 30) linea(y, 7, tono(a, y % 60 ? -0.22 : 0.16), 0.9); linea(300, 30, b, 1); linea(338, 7, b, 1); linea(262, 7, b, 1); g.globalAlpha = 1; trama(g); } },
  { id:'scacchi', nome:'Scacchi', r:'rara', f:(g,a,b) => { piena(g, a); const q = 64, r = casuale(17); for (let i = -7; i < 7; i++) for (let j = 0; j < 12; j++) if ((i + j) % 2 === 0) { const s = g.createLinearGradient(0, j * q, 0, j * q + q); s.addColorStop(0, tono(b, 0.1 * r())); s.addColorStop(1, tono(b, -0.22 * r())); g.fillStyle = s; g.fillRect(CX + i * q, j * q, q, q); } else { g.fillStyle = tono(a, -0.1 * r()); g.fillRect(CX + i * q, j * q, q, q); } trama(g); } },
  { id:'onde', nome:'Onde', r:'ultimate', tex:8, f:(g,a,b) => daTexture(g, 8, a, b) },
  { id:'fulmini', nome:'Fulmini', r:'ultimate', tex:1, f:(g,a,b) => daTexture(g, 1, a, b) },
  { id:'camo', nome:'Mimetica', r:'ultimate', tex:9, f:(g,a,b) => daTexture(g, 9, a, b) },
  { id:'galassia', nome:'Galassia', r:'special', tex:12, f:(g,a,b) => daTexture(g, 12, a, b, 2) },
  { id:'olografica', nome:'Cromata', r:'special', tex:15, f:(g,a,b) => daTexture(g, 15, a, b) },
  { id:'fascia', nome:'Fascia sul petto', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(0, 250, S, 110); } },
  { id:'doppia', nome:'Doppia riga', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(CX - 86, 0, 40, S); g.fillRect(CX + 46, 0, 40, S); } },
  { id:'spalle', nome:'Spalle a contrasto', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.beginPath(); g.moveTo(0, 0); g.lineTo(S, 0); g.lineTo(S, 210); g.quadraticCurveTo(CX, 110, 0, 210); g.fill(); } },
  { id:'fianchi', nome:'Fianchi a contrasto', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.beginPath(); g.moveTo(190, 250); g.quadraticCurveTo(262, 470, 236, S); g.lineTo(0, S); g.lineTo(0, 250); g.fill(); g.beginPath(); g.moveTo(530, 250); g.quadraticCurveTo(458, 470, 484, S); g.lineTo(S, S); g.lineTo(S, 250); g.fill(); } },
  { id:'vu', nome:'Scaglione', r:'comune', f:(g,a,b) => { piena(g,a); g.strokeStyle = b; g.lineWidth = 58; g.beginPath(); g.moveTo(150, 120); g.lineTo(CX, 330); g.lineTo(570, 120); g.stroke(); } },
  { id:'diagonali', nome:'Scia diagonale', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, S, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); const riga = (x, larg, col, alfa) => { g.globalAlpha = alfa; g.fillStyle = col; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + larg, 0); g.lineTo(x + larg - 330, S); g.lineTo(x - 330, S); g.fill(); }; for (let k = 0; k < 16; k++) riga(-140 + k * 70, 26, tono(a, k % 2 ? -0.16 : 0.12), 0.7); riga(430, 78, b, 1); riga(524, 26, b, 1); riga(566, 10, b, 1); riga(398, 10, b, 0.85); g.globalAlpha = 1; trama(g); } },
  { id:'croce', nome:'Croce', r:'rara', f:(g,a,b) => { const s = g.createRadialGradient(CX, 278, 40, CX, 278, 560); s.addColorStop(0, tono(a, 0.1)); s.addColorStop(1, tono(a, -0.22)); piena(g, s); g.fillStyle = tono(b, -0.25); g.fillRect(CX - 56, 0, 112, S); g.fillRect(0, 222, S, 112); g.fillStyle = b; g.fillRect(CX - 44, 0, 88, S); g.fillRect(0, 234, S, 88); trama(g); } },
  { id:'tre-bande', nome:'Tre bande', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); g.fillStyle = tono(a, -0.3); g.fillRect(0, 214, S, 206); g.fillStyle = b; g.fillRect(0, 232, S, 30); g.fillRect(0, 282, S, 70); g.fillRect(0, 372, S, 30); g.fillStyle = tono(b, 0.35); g.fillRect(0, 282, S, 5); trama(g); } },
  { id:'righe-sfumate', nome:'Righe che svaniscono', r:'rara', f:(g,a,b) => { const sa = g.createLinearGradient(0, 0, 0, S); sa.addColorStop(0, tono(a, -0.12)); sa.addColorStop(1, tono(a, 0.05)); piena(g, sa); for (let x = CX - 20 - 80 * 5; x < S; x += 80) { const s = g.createLinearGradient(0, 90, 0, 600); s.addColorStop(0, b); s.addColorStop(1, mix(b, a, 1)); g.fillStyle = s; g.fillRect(x, 0, 40, S); g.fillStyle = tono(b, 0.3); g.globalAlpha = 0.5; g.fillRect(x, 0, 3, 380); g.globalAlpha = 1; } trama(g); } },
  { id:'spina', nome:'Spina di pesce', r:'rara', f:(g,a,b) => { piena(g, a); g.lineWidth = 11; for (let c = 0; c < 13; c++) for (let y = -40; y < S + 40; y += 30) { const x = c * 60 - 30; g.strokeStyle = tono(a, c % 2 ? -0.24 : 0.14); g.beginPath(); g.moveTo(x, y + (c % 2 ? 30 : 0)); g.lineTo(x + 60, y + (c % 2 ? 0 : 30)); g.stroke(); } g.fillStyle = b; g.fillRect(CX - 150, 0, 14, S); g.fillRect(CX + 136, 0, 14, S); trama(g); } },
  { id:'pixel', nome:'Pixel', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.06)); s.addColorStop(1, tono(a, -0.12)); piena(g, s); const r = casuale(21), q = 24; for (let y = 0; y < S; y += q) for (let x = 0; x < S; x += q) { const p = r(), forza = Math.max(0, (y - 150) / 520); if (p < forza * forza * 1.1) { g.fillStyle = mix(a, b, 0.55 + r() * 0.45); g.fillRect(x, y, q - 1, q - 1); } else if (p > 0.82) { g.fillStyle = tono(a, r() < 0.5 ? -0.14 : 0.1); g.fillRect(x, y, q - 1, q - 1); } } trama(g); } },
  { id:'pois', nome:'Rombi', r:'rara', f:(g,a,b) => { piena(g, a); const lx = 96, ly = 132; for (let j = -1; j < 7; j++) for (let i = -1; i < 9; i++) { const x = i * lx + (j % 2 ? lx / 2 : 0), y = j * ly / 2 + 40; g.fillStyle = tono(a, (i + j) % 2 ? -0.2 : 0.1); g.beginPath(); g.moveTo(x, y - ly / 2); g.lineTo(x + lx / 2, y); g.lineTo(x, y + ly / 2); g.lineTo(x - lx / 2, y); g.fill(); } g.strokeStyle = b; g.lineWidth = 2.5; g.globalAlpha = 0.9; g.beginPath(); for (let k = -8; k < 16; k++) { g.moveTo(k * lx, -40); g.lineTo(k * lx + S * lx / ly, S - 40); g.moveTo(k * lx, -40); g.lineTo(k * lx - S * lx / ly, S - 40); } g.stroke(); g.globalAlpha = 1; trama(g); } },
  { id:'fiamme', nome:'Fiamme', r:'ultimate', tex:2, f:(g,a,b) => daTexture(g, 2, a, b) },
  { id:'triangoli', nome:'Geometrica', r:'ultimate', tex:3, f:(g,a,b) => daTexture(g, 3, a, b) },
  { id:'tigre', nome:'Tigrata', r:'ultimate', tex:4, f:(g,a,b) => daTexture(g, 4, a, b) },
  { id:'pennellate', nome:'Pennellate', r:'ultimate', tex:5, f:(g,a,b) => daTexture(g, 5, a, b) },
  { id:'marmo', nome:'Marmo', r:'ultimate', tex:6, f:(g,a,b) => daTexture(g, 6, a, b) },
  { id:'circuito', nome:'Circuito', r:'ultimate', tex:7, f:(g,a,b) => daTexture(g, 7, a, b) },
  { id:'lava', nome:'Lava', r:'special', tex:10, f:(g,a,b) => daTexture(g, 10, a, b, true) },
  { id:'aurora', nome:'Aurora', r:'special', tex:13, f:(g,a,b) => daTexture(g, 13, a, b, true) },
  { id:'oro', nome:'Metallo prezioso', r:'special', tex:14, f:(g,a,b) => daTexture(g, 14, a, b) },
  { id:'neon', nome:'Neon', r:'special', tex:11, f:(g,a,b) => daTexture(g, 11, a, b, true) },
  { id:'drago', nome:'Drago', r:'special', tex:16, f:(g,a,b) => daTexture(g, 16, a, b) },
  { id:'cristallo', nome:'Cristallo', r:'special', tex:17, f:(g,a,b) => daTexture(g, 17, a, b) },
  // ---- ispirate alle divise storiche (17/11/2026): premi dei drop futuri ----
  { id:'righe-fitte', nome:'Righe fitte', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (let x = CX - 15 - 60*7; x < S; x += 60) g.fillRect(x, 0, 30, S); } },
  { id:'taglio', nome:'Taglio diagonale', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.beginPath(); g.moveTo(86, 0); g.lineTo(S, 0); g.lineTo(S, S); g.lineTo(612, S); g.fill(); } },
  { id:'banda-filetti', nome:'Banda e filetti', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(CX - 70, 0, 140, S); g.fillRect(CX - 104, 0, 14, S); g.fillRect(CX + 90, 0, 14, S); } },
  { id:'barre', nome:'Codice a barre', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(CX - 22, 0, 44, S); for (const [o, w] of [[44, 8], [72, 26], [118, 8], [146, 40], [206, 10], [236, 24], [280, 8], [308, 36]]) { g.fillRect(CX + o, 0, w, S); g.fillRect(CX - o - w, 0, w, S); } } },
  { id:'mezza-gessata', nome:'Mezza gessata', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (let x = CX + 9; x < S; x += 26) g.fillRect(x, 0, 8, S); } },
  { id:'nastro', nome:'Nastro sul petto', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); g.lineJoin = 'miter'; g.lineCap = 'butt'; g.lineWidth = 31;
      [[tono(b, -0.45), 0], [b, 30], [tono(b, 0.4), 60]].forEach(([col, dy]) => { g.strokeStyle = col; g.beginPath(); [[-40, 250], [70, 250], [150, 170], [300, 170], [380, 250], [500, 250], [580, 170], [760, 170]].forEach(([x, y]) => g.lineTo(x, y + dy)); g.stroke(); }); } },
  { id:'frecce', nome:'Frecce', r:'rara', f:(g,a,b) => { piena(g, tono(a, -0.1)); const lx = 96, ly = 64; for (let j = -1; j < 13; j++) for (let i = -1; i < 9; i++) { const x = i * lx + (j % 2 ? lx / 2 : 0), y = j * ly, v = (i * 3 + j * 5) % 7, accento = v === 0;
      const s = g.createLinearGradient(x, y, x + lx, y + ly); s.addColorStop(0, accento ? tono(b, 0.1) : tono(a, 0.3)); s.addColorStop(1, accento ? tono(b, -0.3) : tono(a, -0.28)); g.fillStyle = s; g.globalAlpha = accento ? 0.75 : 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + lx * 0.62, y); g.lineTo(x + lx, y + ly / 2); g.lineTo(x + lx * 0.62, y + ly); g.lineTo(x, y + ly); g.lineTo(x + lx * 0.38, y + ly / 2); g.fill(); } g.globalAlpha = 1; } },
  { id:'stelle', nome:'Stelle sulle spalle', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, -0.22)); s.addColorStop(0.5, a); s.addColorStop(1, tono(a, 0.06)); piena(g, s);
      const stella = (x, y, r) => { g.beginPath(); for (let k = 0; k < 10; k++) { const q = k % 2 ? r * 0.42 : r, t = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(x + q * Math.cos(t), y + q * Math.sin(t)); } g.fill(); };
      for (const [x, y, r] of [[96, 140, 40], [206, 122, 34], [40, 214, 30], [150, 226, 26], [256, 196, 20], [92, 300, 20]]) { g.fillStyle = tono(b, -0.3); stella(x + 3, y + 4, r); stella(S - x + 3, y + 4, r); g.fillStyle = b; stella(x, y, r); stella(S - x, y, r); } } },
  { id:'petto-rigato', nome:'Petto rigato', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.1)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); g.fillStyle = b; g.fillRect(0, 206, S, 7); g.fillRect(0, 222, S, 44); g.fillRect(0, 300, S, 7); g.fillStyle = tono(b, -0.4); g.fillRect(0, 274, S, 18); } },
  { id:'argyle', nome:'Losanghe sul petto', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); const y0 = 196, h = 150, lx = 90; g.save(); g.beginPath(); g.rect(0, y0, S, h); g.clip(); piena(g, tono(a, -0.32));
      for (let i = -1; i < 9; i++) { const x = i * lx; g.fillStyle = i % 2 ? tono(b, -0.3) : b; g.beginPath(); g.moveTo(x, y0 + h / 2); g.lineTo(x + lx / 2, y0); g.lineTo(x + lx, y0 + h / 2); g.lineTo(x + lx / 2, y0 + h); g.fill(); }
      g.strokeStyle = tono(a, 0.6); g.lineWidth = 2; g.globalAlpha = 0.7; g.beginPath(); for (let i = -2; i < 10; i++) { const x = i * lx + lx / 2; g.moveTo(x, y0); g.lineTo(x + lx, y0 + h); g.moveTo(x + lx, y0); g.lineTo(x, y0 + h); } g.stroke(); g.restore(); } },
  { id:'saetta', nome:'Saetta', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, S, S); s.addColorStop(0, tono(a, 0.1)); s.addColorStop(1, tono(a, -0.22)); piena(g, s); const p = [[140, 30], [236, 30], [432, 318], [372, 318], [606, 700], [506, 700], [286, 376], [346, 376]];
      const forma = (dx, dy, col) => { g.fillStyle = col; g.beginPath(); p.forEach(([x, y]) => g.lineTo(x + dx, y + dy)); g.fill(); }; forma(10, 8, tono(a, -0.5)); forma(0, 0, b); } },
  // ---- seconda serie storica (17/11/2026) ----
  { id:'marinara', nome:'Marinara', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (let y = 22; y < S; y += 34) g.fillRect(0, y, S, 10); } },
  { id:'spalle-bande', nome:'Bande sulle spalle', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(0, 96, S, 56); g.fillRect(0, 168, S, 20); } },
  { id:'doppia-sbarra', nome:'Doppia sbarra', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (const x of [112, 206]) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 62, 20); g.lineTo(x + 412, 700); g.lineTo(x + 350, 700); g.fill(); } } },
  { id:'pali-larghi', nome:'Pali larghi', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (let x = CX - 48 - 192*2; x < S; x += 192) g.fillRect(x, 0, 96, S); } },
  { id:'doppio-cerchio', nome:'Doppio cerchio', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; g.fillRect(0, 222, S, 46); g.fillRect(0, 296, S, 46); } },
  { id:'ghiacciolo', nome:'Ghiacciolo', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.06)); s.addColorStop(1, tono(a, -0.2)); piena(g, s);
      [[300, tono(b, -0.42)], [244, b], [188, tono(b, 0.45)]].forEach(([y, col]) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.lineTo(S, 0); g.lineTo(S, y + 40); g.quadraticCurveTo(CX, y - 70, 0, y + 40); g.fill(); }); } },
  { id:'ali', nome:'Ali sul petto', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); g.lineCap = 'butt';
      for (let k = 3; k >= 0; k--) for (const v of [-1, 1]) { g.strokeStyle = k % 2 ? tono(b, -0.35) : b; g.lineWidth = 26; g.beginPath(); g.moveTo(CX + v * 4, 236 + k * 30); g.quadraticCurveTo(CX + v * 190, 250 + k * 34, CX + v * 400, 96 + k * 52); g.stroke(); }
      g.fillStyle = b; g.beginPath(); g.moveTo(CX, 196); g.lineTo(CX + 30, 236); g.lineTo(CX, 372); g.lineTo(CX - 30, 236); g.fill(); } },
  { id:'rombi-fila', nome:'Rombi in fila', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s);
      [[420, b], [462, tono(b, -0.4)], [504, b]].forEach(([x, col], c) => { g.fillStyle = col; for (let y = -20 + (c % 2) * 24; y < S + 40; y += 48) { g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x + 15, y); g.lineTo(x, y + 22); g.lineTo(x - 15, y); g.fill(); } }); } },
  { id:'righe-ondulate', nome:'Righe ondulate', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.06)); s.addColorStop(1, tono(a, -0.16)); piena(g, s); const sb = g.createLinearGradient(0, 0, 0, S); sb.addColorStop(0, tono(b, 0.08)); sb.addColorStop(1, tono(b, -0.25)); g.fillStyle = sb;
      for (let x = CX - 15 - 72 * 6; x < S + 40; x += 72) { g.beginPath(); for (let y = 0; y <= S; y += 8) g.lineTo(x + 15 * Math.sin(y / 34), y); for (let y = S; y >= 0; y -= 8) g.lineTo(x + 30 + 15 * Math.sin(y / 34), y); g.fill(); } } },
  { id:'scacchi-spalla', nome:'Scacchi sulla spalla', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); const q = 52;
      for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) if ((i + j) % 2 === 0) { const x = i * q - 4, y = j * q, forza = Math.max(0, Math.min(1, (700 - ((S - x - q / 2) * 0.9 + y + q / 2)) / 260)); if (!forza) continue; const m = q * (0.3 + 0.7 * forza); g.globalAlpha = 0.25 + 0.75 * forza; g.fillStyle = j % 2 ? b : tono(b, -0.2); g.fillRect(x + (q - m) / 2, y + (q - m) / 2, m, m); } g.globalAlpha = 1; } },
  { id:'tre-barre', nome:'Tre barre sulla spalla', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s);
      const barra = (x, dx, dy, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x + dx, 30 + dy); g.lineTo(x + 48 + dx, 30 + dy); g.lineTo(x + 240 + dx, 446 + dy); g.lineTo(x + 192 + dx, 446 + dy); g.fill(); }; for (const x of [372, 448, 524]) { barra(x, 7, 6, tono(a, -0.5)); barra(x, 0, 0, b); } } },
  { id:'scaglioni-maniche', nome:'Scaglioni sulle maniche', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s); g.lineJoin = 'miter'; g.lineWidth = 19;
      for (let k = 0; k < 5; k++) for (const v of [0, 1]) { g.strokeStyle = k % 2 ? tono(b, -0.35) : b; g.beginPath(); [[14, 96], [100, 150], [186, 96]].forEach(([x, y]) => g.lineTo(v ? S - x : x, y + k * 40)); g.stroke(); } } },
  { id:'tripla-sbarra', nome:'Fascia a tre toni', r:'rara', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, S, S); s.addColorStop(0, tono(a, 0.08)); s.addColorStop(1, tono(a, -0.2)); piena(g, s);
      [tono(b, -0.45), b, tono(b, 0.45)].forEach((col, k) => { const x = 118 + k * 42; g.fillStyle = col; g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 43, 20); g.lineTo(x + 393, 700); g.lineTo(x + 350, 700); g.fill(); }); } },
  // ---- dai riferimenti del committente (17/11/2026) ----
  { id:'filetti-interrotti', nome:'Filetti interrotti', r:'comune', f:(g,a,b) => { piena(g,a); g.fillStyle = b; for (const x of [-172, -62, 56, 166]) { g.fillRect(CX + x, 118, 6, 146); g.fillRect(CX + x, 376, 6, S); } } },
  { id:'righe-diagonali', nome:'Righe e diagonali', r:'rara', f:(g,a,b) => { const q = 80; for (let i = -1; i < 10; i++) { const x = CX - q / 2 + (i - 4) * q, chiara = i % 2 === 0; g.fillStyle = tono(a, chiara ? 0.16 : -0.24); g.fillRect(x, 0, q, S); g.save(); g.beginPath(); g.rect(x, 0, q, S); g.clip(); grana(g, tono(a, chiara ? -0.3 : 0.4), 1300, 31 + i, 0.5);
      g.strokeStyle = b; g.lineWidth = 7; g.beginPath(); for (let y = -200 + (chiara ? 0 : 74); y < S + 60; y += 150) { g.moveTo(x - 4, y); g.lineTo(x + q + 4, y + 150); } g.stroke(); g.restore(); } } },
  { id:'saette-verticali', nome:'Saette verticali', r:'rara', f:(g,a,b) => { piena(g, a); grana(g, tono(a, 0.45), 9000, 5, 0.5); grana(g, tono(a, -0.4), 7000, 9, 0.45); g.lineJoin = 'miter'; g.miterLimit = 8;
      const saetta = (xc) => { g.beginPath(); for (let y = -120; y < S + 140; y += 104) { g.lineTo(xc + 34, y); g.lineTo(xc - 34, y + 128); } };
      for (let xc = CX - 124 * 4; xc < S + 60; xc += 124) { saetta(xc); g.strokeStyle = b; g.lineWidth = 30; g.stroke(); saetta(xc); g.strokeStyle = tono(a, -0.62); g.lineWidth = 21; g.stroke(); } } },
  { id:'spicchi', nome:'Trame a spicchi', r:'rara', f:(g,a,b) => { piena(g, a); const r = casuale(44), q = 240, scuro = tono(a, -0.2), chiaro = tono(a, 0.14);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const x = i * q, y = j * q, X = x + q, Y = y + q;
        const tri = (i + j) % 2 ? [[[x, y], [X, y], [X, Y]], [[x, y], [X, Y], [x, Y]]] : [[[x, y], [X, y], [x, Y]], [[X, y], [X, Y], [x, Y]]];
        for (const p of tri) { g.save(); g.beginPath(); p.forEach(([px, py]) => g.lineTo(px, py)); g.closePath(); g.clip(); g.fillStyle = r() > 0.5 ? scuro : chiaro; g.globalAlpha = 0.35; g.fillRect(x, y, q, q); g.globalAlpha = 1;
          g.translate(x + q / 2, y + q / 2); g.rotate([0, Math.PI / 2, Math.PI / 4, -Math.PI / 4, Math.PI / 3, -Math.PI / 6][Math.floor(r() * 6)]);
          const passo = 14 + Math.floor(r() * 3) * 7; g.fillStyle = r() > 0.4 ? scuro : chiaro; for (let t = -q; t < q; t += passo) g.fillRect(-q, t, q * 2, passo * 0.45); g.restore(); } } } },
  { id:'acquerello', nome:'Acquerello', r:'ultimate', f:(g,a,b) => { piena(g, tono(a, 0.08)); const r = casuale(73), col = [b, tono(a, -0.2), b, '#ffffff', b, tono(a, -0.3), b, tono(b, -0.25), b, '#ffffff', b];
      col.forEach((c, k) => { const x = 60 + r() * 600, y = 40 + r() * 640, rg = 70 + r() * 70; g.save(); g.translate(x, y); g.rotate(-0.55 + (r() - 0.5) * 0.3); g.scale(1, 3.2 + r() * 1.6); const s = g.createRadialGradient(0, 0, 0, 0, 0, rg); const [R, G, B] = c.startsWith('#') ? hex(c) : c.match(/\d+/g).map(Number);
        s.addColorStop(0, `rgba(${R},${G},${B},${c === '#ffffff' ? 0.6 : 0.85})`); s.addColorStop(0.55, `rgba(${R},${G},${B},${c === '#ffffff' ? 0.4 : 0.62})`); s.addColorStop(1, `rgba(${R},${G},${B},0)`); g.fillStyle = s; g.fillRect(-rg, -rg, rg * 2, rg * 2); g.restore(); }); } },
  { id:'fiamme-vive', nome:'Fiamme vive', r:'ultimate', f:(g,a,b) => { const s = g.createLinearGradient(0, 0, 0, S); s.addColorStop(0, tono(a, 0.06)); s.addColorStop(1, tono(a, -0.16)); piena(g, s); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = tono(b, 0.5); g.fillStyle = b;
      const fila = (base, v, seme, lmin, lmax) => { const r = casuale(seme), q = 112; g.beginPath(); g.moveTo(-60, v > 0 ? -10 : S + 10); g.lineTo(-60, base); for (let x = -60; x < S + 60; x += q) { const l = (lmin + r() * (lmax - lmin)) * v, o = (r() - 0.5) * 44, tx = x + q * 0.62 + o;
        g.bezierCurveTo(x + q * 0.3, base + l * 0.3, x - q * 0.06, base + l * 0.72, tx, base + l); g.bezierCurveTo(tx - q * 0.12, base + l * 0.62, x + q * 0.92, base + l * 0.5, x + q * 0.74, base + l * 0.12); g.quadraticCurveTo(x + q * 0.8, base - l * 0.04, x + q, base); } g.lineTo(S + 60, v > 0 ? -10 : S + 10); g.closePath(); g.fill(); g.stroke(); };
      fila(112, 1, 12, 110, 250); fila(640, -1, 29, 90, 240); } },
  { id:'greca', nome:'Greca', r:'ultimate', f:(g,a,b) => { piena(g, a); const larg = 92, passo = 150; g.lineJoin = 'miter'; g.lineCap = 'butt';
      for (let k = -2; k <= 2; k++) { const x0 = CX - larg / 2 + k * passo; g.fillStyle = tono(b, -0.72); g.fillRect(x0, 0, larg, S); g.fillStyle = b; g.fillRect(x0, 0, 6, S); g.fillRect(x0 + larg - 6, 0, 6, S); g.strokeStyle = b; g.fillStyle = b;
        if (k % 2 === 0) { g.lineWidth = 7; for (let y = -10, n = 0; y < S; y += 76, n++) { const m = n % 2 ? -1 : 1, cx = x0 + larg / 2, p = [[-30, 62], [-30, 0], [30, 0], [30, 50], [-17, 50], [-17, 13], [17, 13], [17, 37], [-3, 37]]; g.beginPath(); p.forEach(([px, py]) => g.lineTo(cx + px * m, y + py)); g.stroke(); } }
        else { for (let y = 34; y < S + 40; y += 110) { const cx = x0 + larg / 2; g.lineWidth = 6; g.beginPath(); g.arc(cx, y, 27, 0, 7); g.stroke(); g.beginPath(); g.arc(cx, y, 14, 0, 7); g.stroke(); g.beginPath(); g.arc(cx, y, 5, 0, 7); g.fill();
          for (let t = 0; t < 5; t++) { const an = -Math.PI / 2 + (t - 2) * 0.42; for (const v of [1, -1]) { g.beginPath(); g.ellipse(cx + Math.cos(an) * 16 * 1, y + v * (55 + Math.sin(an) * 14 + 14), 4.5, 15, v * (t - 2) * 0.36, 0, 7); g.fill(); } } } } }
      grana(g, a, 2600, 61, 0.55); } },
  { id:'pitone', nome:'Pitone', r:'ultimate', tex:18, f:(g,a,b) => daTexture(g, 18, a, b) },
  { id:'leopardata', nome:'Leopardata', r:'ultimate', tex:19, f:(g,a,b) => daTexture(g, 19, a, b) },
  { id:'zebrata', nome:'Zebrata', r:'ultimate', tex:20, f:(g,a,b) => daTexture(g, 20, a, b) },
  { id:'graffiti', nome:'Graffiti', r:'ultimate', tex:21, f:(g,a,b) => daTexture(g, 21, a, b) },
  { id:'vetro-rotto', nome:'Vetro rotto', r:'ultimate', tex:22, f:(g,a,b) => daTexture(g, 22, a, b) },
  { id:'fumo', nome:'Fumo', r:'ultimate', tex:23, f:(g,a,b) => daTexture(g, 23, a, b) },
  { id:'carbonio', nome:'Carbonio', r:'ultimate', tex:24, f:(g,a,b) => daTexture(g, 24, a, b) },
  { id:'tribale', nome:'Tribale', r:'ultimate', tex:25, f:(g,a,b) => daTexture(g, 25, a, b) },
  { id:'onda-giapponese', nome:'Onda giapponese', r:'ultimate', tex:26, f:(g,a,b) => daTexture(g, 26, a, b) },
  { id:'glitch', nome:'Glitch', r:'ultimate', tex:27, f:(g,a,b) => daTexture(g, 27, a, b) },
  { id:'mosaico', nome:'Mosaico', r:'ultimate', tex:30, f:(g,a,b) => daTexture(g, 30, a, b) },
  { id:'labirinto', nome:'Labirinto', r:'ultimate', tex:31, f:(g,a,b) => daTexture(g, 31, a, b) },
  { id:'ghiaccio', nome:'Ghiaccio', r:'special', tex:33, f:(g,a,b) => daTexture(g, 33, a, b) },
  { id:'kintsugi', nome:'Kintsugi', r:'special', tex:'34s', f:(g,a,b) => daTexture(g, '34s', a, b, true) },
  { id:'vetrata', nome:'Vetrata', r:'special', tex:35, f:(g,a,b) => daTexture(g, 35, a, b) },
  { id:'samurai', nome:'Samurai', r:'special', tex:36, f:(g,a,b) => daTexture(g, 36, a, b) },
  { id:'broccato', nome:'Broccato', r:'special', tex:39, f:(g,a,b) => daTexture(g, 39, a, b) },
  // ---- texture storiche T42-T54 (17/11/2026) ----
  { id:'banana', nome:'Banana', r:'ultimate', tex:42, f:(g,a,b) => daTexture(g, 42, a, b) },
  { id:'fiocchi', nome:'Fiocchi', r:'ultimate', tex:43, f:(g,a,b) => daTexture(g, 43, a, b) },
  { id:'denim', nome:'Denim stellato', r:'ultimate', tex:45, f:(g,a,b) => daTexture(g, 45, a, b) },
  { id:'geo90', nome:'Geometrica anni Novanta', r:'ultimate', tex:46, f:(g,a,b) => daTexture(g, 46, a, b) },
  { id:'rombi-cascata', nome:'Rombi a cascata', r:'ultimate', tex:47, f:(g,a,b) => daTexture(g, 47, a, b) },
  { id:'coriandoli', nome:'Coriandoli', r:'ultimate', tex:49, f:(g,a,b) => daTexture(g, 49, a, b) },
  { id:'tartan', nome:'Tartan', r:'ultimate', tex:50, f:(g,a,b) => daTexture(g, 50, a, b) },
  { id:'ombre', nome:'Ombre intrecciate', r:'ultimate', tex:51, f:(g,a,b) => daTexture(g, 51, a, b) },
  { id:'pietra-sole', nome:'Pietra del sole', r:'special', tex:52, f:(g,a,b) => daTexture(g, 52, a, b) },
  { id:'portiere90', nome:'Portiere anni Novanta', r:'special', tex:53, f:(g,a,b) => daTexture(g, 53, a, b) },
  { id:'scacchi-sciolti', nome:'Scacchi che si sciolgono', r:'special', tex:54, f:(g,a,b) => daTexture(g, 54, a, b) },
];

const ORDINE = ['libera', 'comune', 'rara', 'ultimate', 'special']; FANTASIE.sort((x, y) => ORDINE.indexOf(x.r) - ORDINE.indexOf(y.r));
export { FANTASIE, hex };

// ---------- immagini ----------
const carica = (src) => new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const datiBase = {}, loghi = {}, testoSvg = {};
let avvisa = () => {};   // chi mostra le divise si fa avvisare quando arriva un'immagine, per ridisegnare
export function quandoArrivaUnImmagine(f) { avvisa = f; }
export const figuraLogo = (n) => media(`/lootone/sponsor/${n}.${LOGO_INFO[n]?.ext ?? 'svg'}?v=2`);
function logo(nome, colore) {
  const L = LOGO_INFO[nome]; if (!L) return null;
  const aColori = L.ext === 'png' && L.colori, k = nome + (aColori ? '' : colore); if (loghi[k]) return loghi[k];
  // un logo vettoriale si ricolora cambiando il suo colore di riempimento; uno a punti si tinge dopo
  const origine = L.ext === 'svg'
    ? (testoSvg[nome] ??= fetch(figuraLogo(nome)).then((r) => r.text())).then((t) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t.replace('<svg fill="#fff"', `<svg fill="${colore}" width="256" height="256"`)))
    : Promise.resolve(figuraLogo(nome));
  return loghi[k] = origine.then(carica).then((img) => {
    let i = img;
    if (img && L.ext === 'png' && !L.colori) { i = document.createElement('canvas'); i.width = img.naturalWidth || img.width; i.height = img.naturalHeight || img.height; const g = i.getContext('2d'); g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = colore; g.fillRect(0, 0, i.width, i.height); }
    // i loghi stanno in un riquadro piu' grande del disegno: si misura il disegno vero, cosi' poi riempie lo spazio sulla maglia
    if (i) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, 128, 128); const p = g.getImageData(0, 0, 128, 128).data; let x0 = 128, y0 = 128, x1 = -1, y1 = -1;
      for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (p[(y * 128 + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      i.riquadro = x1 < 0 ? [0, 0, 1, 1] : [x0 / 128, y0 / 128, (x1 - x0 + 1) / 128, (y1 - y0 + 1) / 128]; }
    loghi[k] = i; avvisa(); return i; });
}

// le tre basi (girocollo, polo, scollo a V) e le texture: si caricano una volta, poi restano in memoria
let basiPronte = null;
export function caricaBasi() {
  return basiPronte ??= Promise.all([1, 2, 3].map((n) => carica(media(`/lootone/divise/base${n}d.png`)))).then((imgs) => {
    imgs.forEach((img, k) => { if (!img) return; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.drawImage(img, 0, 0, S, S); datiBase[k + 1] = g.getImageData(0, 0, S, S); });
    avvisa();
  });
}
const textureChieste = new Set();
export function caricaTexture(id) {
  const f = FANTASIE.find((x) => x.id === id); if (!f?.tex || textureChieste.has(f.tex)) return;
  textureChieste.add(f.tex);
  carica(media(`/lootone/divise/t${f.tex}.jpg`)).then((img) => { if (!img) return; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.drawImage(img, 0, 0, S, S); TEX[f.tex] = g.getImageData(0, 0, S, S); avvisa(); });
}
export const texturePronta = (id) => { const f = FANTASIE.find((x) => x.id === id); return !f?.tex || !!TEX[f.tex]; };

// ---------- il disegno ----------
let foglio = null, gf = null;
export function componi(d, uscita, stemma = null, conLoghi = true) {
  if (!foglio) { foglio = document.createElement('canvas'); foglio.width = foglio.height = S; gf = foglio.getContext('2d', { willReadFrequently: true }); }
  const base = datiBase[d.colletto]; if (!base || !uscita) return false;
  const fant = FANTASIE.find((x) => x.id === d.fantasia) ?? FANTASIE[0];
  if (fant.tex) caricaTexture(fant.id);
  gf.globalAlpha = 1; gf.globalCompositeOperation = 'source-over'; gf.shadowBlur = 0; gf.clearRect(0, 0, S, S); gf.save(); fant.f(gf, d.c1, d.c2); gf.restore();
  if (conLoghi) {
    // sul petto il colore del logo sceglie da solo fra chiaro e scuro, guardando il tessuto sotto
    const sotto = (x, y) => { const p = gf.getImageData(x - 12, y - 12, 24, 24).data; let s = 0; for (let i = 0; i < p.length; i += 4) s += 0.3*p[i] + 0.59*p[i+1] + 0.11*p[i+2]; return s / (p.length / 4) / 255; };
    const metti = (nome, x, y, maxL, maxA) => { if (!nome) return; const col = sotto(x, y) > 0.56 ? '#14121c' : '#ffffff', i = logo(nome, col); if (!(i && i.width)) return; const [rx, ry, rw, rh] = i.riquadro ?? [0, 0, 1, 1], lw = rw * i.width, lh = rh * i.height, k = Math.min(maxL / lw, maxA / lh), w = lw * k, h = lh * k; gf.drawImage(i, rx * i.width, ry * i.height, lw, lh, x - w / 2, y - h / 2, w, h); };
    const xs = d.stemma === 'destra' ? 446 : 274, xt = d.stemma === 'destra' ? 274 : 446;
    if (stemma) { const k = 60 / Math.max(stemma.width, stemma.height); gf.drawImage(stemma, xs - stemma.width * k / 2, 176 - stemma.height * k / 2, stemma.width * k, stemma.height * k); }
    metti(d.tecnico, xt, 176, 54, 40); metti(d.principale, CX, 318, 196, 104);
  }
  const p = gf.getImageData(0, 0, S, S), q = p.data, b = base.data, s2 = hex(d.c2), s3 = hex(d.c3), man = fant.maniche;
  for (let i = 0; i < q.length; i += 4) {
    const a = b[i+3]; if (!a) { q[i+3] = 0; continue; }
    let r = q[i], g = q[i+1], bl = q[i+2];
    if (man) { const m = b[i+1] / 255; r += (s2[0]-r)*m; g += (s2[1]-g)*m; bl += (s2[2]-bl)*m; }
    const dt = b[i+2] / 255; if (dt) { r += (s3[0]-r)*dt; g += (s3[1]-g)*dt; bl += (s3[2]-bl)*dt; }
    const o = Math.min(1.1, b[i] / 255 / 0.79), k = Math.min(1.12, Math.pow(o, 2.2)), luce = Math.max(0, o - 1) * 120 + Math.max(0, 1 - k) * 12;   // pieghe piu' fonde, un filo di luce sui tessuti scuri
    q[i] = Math.min(255, r*k + luce); q[i+1] = Math.min(255, g*k + luce); q[i+2] = Math.min(255, bl*k + luce); q[i+3] = a;
  }
  const u = uscita.getContext('2d');
  if (uscita.width === S) u.putImageData(p, 0, 0);
  else { gf.putImageData(p, 0, 0); u.clearRect(0, 0, uscita.width, uscita.height); u.imageSmoothingQuality = 'high'; u.drawImage(foglio, 0, 0, uscita.width, uscita.height); }
  return true;
}
