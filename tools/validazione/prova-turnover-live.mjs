// ============================================================
//  TURNOVER E CONDIZIONE NEL MOTORE LIVE — solo test (15/12/2026)
//
//  Stagioni intere con le rose vere della Serie F (rose-serie-f-65.json, 20 squadre, andata e ritorno). Meta' delle
//  squadre schiera SEMPRE lo stesso undici (cambia solo chi e' infortunato), l'altra meta' fa il turnover: a ogni
//  giornata sceglie gli undici che rendono di piu' adesso (overall nel ruolo x fattore condizione). Poi le meta' si
//  scambiano, cosi' ogni squadra gioca una stagione per tipo e la forza delle rose si annulla.
//
//  Si confrontano le regole di prima (recupero +36, condizione d'ingresso che non conta, niente affaticamenti) con
//  quelle nuove (+27, condizione che conta in campo, affaticamenti). Quello che si vuole vedere con le nuove:
//  chi non ruota perde punti in modo netto, chi ruota cambia in media 3-4 giocatori a partita.
//    node tools/validazione/prova-turnover-live.mjs        S=2 (stagioni per verso)   REC=27   AFF=0.09
// ============================================================
import { readFileSync } from 'node:fs';
import { creaPartita, avanza } from '../../motore-live/motore.js';
import { dopoPartita, AFFATICAMENTO } from '../../motore-live/ufficiale.js';
import { fattoreCondizione } from '../../engine/engine.js';
import { MODULI, penalitaRuolo } from '../../engine/config.js';

const S = Number(process.env.S || 2);
// come ruota chi ruota: 'turnover' = i piu' in forma ogni volta; 'soglia' = i suoi titolari, riposa solo chi e' sotto SOGLIA
const POL = process.env.POL || 'turnover', SOGLIA = Number(process.env.SOGLIA || 70);
const ROSE = JSON.parse(readFileSync(new URL('./rose-serie-f-65.json', import.meta.url)));
const AFF_NUOVO = Number(process.env.AFF ?? AFFATICAMENTO.base), REC_NUOVO = Number(process.env.REC ?? 27);

// quanto rende un giocatore in uno slot: overall x adattamento al ruolo (il portiere solo in porta)
function resa(g, slot) {
  const gk = g.posizioni[0] === 'GK';
  if (slot === 'GK') return gk ? g.ovr : g.ovr * 0.3;
  if (gk) return g.ovr * 0.3;
  return g.ovr * (penalitaRuolo(g.posizioni, slot) ?? 0.65);
}

// calendario col metodo del cerchio, andata e ritorno
function calendario(n) {
  const giri = [], idx = [...Array(n).keys()];
  for (let r = 0; r < n - 1; r++) {
    const g = [];
    for (let i = 0; i < n / 2; i++) { const a = idx[i], b = idx[n - 1 - i]; g.push(r % 2 ? [b, a] : [a, b]); }
    giri.push(g); idx.splice(1, 0, idx.pop());
  }
  return [...giri, ...giri.map((g) => g.map(([a, b]) => [b, a]))];
}

function stagione(regole, turnover, seme) {
  const { rec, condConta, aff } = regole;
  AFFATICAMENTO.base = aff;
  const sq = ROSE.map((t) => ({
    ...t, slots: t.disposizione?.length === 11 ? t.disposizione : MODULI[t.modulo],
    stato: new Map(t.rosa.map((g) => [g.id, { cond: 100, fuori: 0 }])), prima: null,
    pt: 0, partite: 0, cambi: 0, riposo: 0, condTit: 0, sotto60: 0, infortuni: 0, affaticati: 0,
  }));
  const cal = calendario(sq.length);
  for (let r = 0; r < cal.length; r++) {
    for (const [ia, ib] of cal[r]) {
      const lati = [sq[ia], sq[ib]], squadre = [];
      for (const [k, t] of lati.entries()) {
        const disp = t.rosa.filter((g) => t.stato.get(g.id).fuori === 0);
        const val = (g, s) => resa(g, s) * fattoreCondizione(t.stato.get(g.id).cond);
        let undici;
        const ruota = turnover[k === 0 ? ia : ib];
        if (!ruota || POL === 'soglia') {
          // sempre gli stessi: la formazione salvata, rimpiazzando solo chi non c'e' (con 'soglia' anche chi e' stanco)
          const perId = new Map(t.rosa.map((g) => [g.id, g])), usati = new Set(t.titolari);
          const tiene = (g) => g && t.stato.get(g.id).fuori === 0 && (!ruota || g.posizioni[0] === 'GK' || t.stato.get(g.id).cond >= SOGLIA);
          undici = t.titolari.map((id) => { const g = perId.get(id); return tiene(g) ? g : null; });
          const usatiQui = new Set(undici.filter(Boolean).map((x) => x.id));
          undici = undici.map((g, i) => {
            if (g) return g;
            const c = disp.filter((x) => !usati.has(x.id) && (!ruota || t.stato.get(x.id).cond >= SOGLIA || x.posizioni[0] === 'GK')).sort((x, y) => val(y, t.slots[i]) - val(x, t.slots[i]))[0];
            const inCampo = new Set(undici.filter(Boolean).map((x) => x.id));
            const scelto = c ?? disp.filter((x) => !usati.has(x.id)).sort((x, y) => val(y, t.slots[i]) - val(x, t.slots[i]))[0]
              ?? disp.filter((x) => !inCampo.has(x.id) && !usatiQui.has(x.id)).sort((x, y) => val(y, t.slots[i]) - val(x, t.slots[i]))[0];
            usatiQui.add(scelto.id);
            usati.add(scelto.id); return scelto;
          });
        } else {
          // turnover: le coppie giocatore-slot che rendono di piu' adesso, come la formazione automatica
          const coppie = [];
          for (const g of disp) for (let i = 0; i < 11; i++) coppie.push({ g, i, v: val(g, t.slots[i]) });
          coppie.sort((x, y) => y.v - x.v);
          undici = Array(11).fill(null); const usati = new Set();
          for (const c of coppie) if (!undici[c.i] && !usati.has(c.g.id)) { undici[c.i] = c.g; usati.add(c.g.id); }
        }
        const ids = new Set(undici.map((g) => g.id));
        const panchina = disp.filter((g) => !ids.has(g.id)).sort((x, y) => y.ovr * fattoreCondizione(t.stato.get(y.id).cond) - x.ovr * fattoreCondizione(t.stato.get(x.id).cond)).slice(0, 9);
        if (t.prima) t.cambi += undici.filter((g) => !t.prima.has(g.id)).length;
        t.riposo += t.titolari.filter((id) => !ids.has(id)).length;
        t.prima = ids;
        for (const g of undici) { const c = t.stato.get(g.id).cond; t.condTit += c; if (c < 60 && g.posizioni[0] !== 'GK') t.sotto60++; }
        const conCond = (g) => ({ ...g, condizione: t.stato.get(g.id).cond });
        squadre.push({ nome: t.nome, sigla: 'XXX', slots: t.slots, titolari: undici.map(conCond), panchina: panchina.map(conCond), pilota: true, condConta });
      }
      const p = creaPartita(squadre[0], squadre[1], { seme: seme * 100003 + r * 101 + ia });
      avanza(p);
      const dopo = dopoPartita(p);
      lati[0].pt += p.gol[0] > p.gol[1] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0;
      lati[1].pt += p.gol[1] > p.gol[0] ? 3 : p.gol[0] === p.gol[1] ? 1 : 0;
      for (const [k, t] of lati.entries()) {
        t.partite++;
        for (const g of t.rosa) {
          const s = t.stato.get(g.id), d = dopo.get(g.id);
          if (d?.giornateFuori) { s.cond = Math.max(0, s.cond - d.consumo); s.fuori = d.giornateFuori; t.infortuni++; continue; }
          if (s.fuori > 0) { s.fuori--; if (s.fuori === 0) s.cond = 65; continue; }
          if (d?.giocato) { s.cond = Math.min(100, Math.max(0, s.cond - d.consumo) + rec); if (d.affaticato) t.affaticati++; }
          else s.cond = Math.min(100, s.cond + (d ? 40 : 45));
        }
      }
    }
  }
  return sq;
}

const REGOLE = {
  prima: { rec: 36, condConta: false, aff: 0 },
  nuove: { rec: REC_NUOVO, condConta: true, aff: AFF_NUOVO },
};
const t0 = Date.now();
console.log(`\n  Chi ruota: ${POL === 'soglia' ? `tiene i suoi titolari e fa riposare chi e' sotto ${SOGLIA}` : 'schiera ogni volta i piu\' in forma'}`);
console.log(`  Serie F vera, ${ROSE.length} squadre, ${S} stagioni per verso (ogni squadra ne gioca ${S} fissa e ${S} col turnover)`);
for (const [nome, reg] of Object.entries(REGOLE)) {
  const tot = { fisso: { pt: 0, partite: 0, condTit: 0, sotto60: 0, infortuni: 0, aff: 0, stagioni: 0 }, turnover: { pt: 0, partite: 0, cambi: 0, condTit: 0, sotto60: 0, infortuni: 0, aff: 0, stagioni: 0 } };
  for (let s = 0; s < S; s++) for (const verso of [0, 1]) {
    const turnover = ROSE.map((_, i) => (i + verso) % 2 === 0);
    const res = stagione(reg, turnover, s * 2 + verso + 1);
    res.forEach((t, i) => {
      const x = tot[turnover[i] ? 'turnover' : 'fisso'];
      x.pt += t.pt; x.partite += t.partite; x.condTit += t.condTit; x.sotto60 += t.sotto60; x.infortuni += t.infortuni; x.aff += t.affaticati; x.stagioni++;
      if (turnover[i]) x.cambi += t.cambi;
      x.riposo = (x.riposo ?? 0) + t.riposo;
    });
  }
  console.log(`\n  Regole ${nome === 'prima' ? 'di prima (recupero +36, condizione che non conta in campo)' : `nuove (recupero +${reg.rec}, condizione che conta, affaticamenti ${reg.aff})`}`);
  for (const [k, x] of Object.entries(tot)) {
    console.log(`    ${k.padEnd(9)} ${(x.pt / x.partite * 38).toFixed(1).padStart(5)} pt su 38   condizione media titolari ${(x.condTit / x.partite / 11).toFixed(0)}`
      + `   titolari sotto 60 a partita ${(x.sotto60 / x.partite).toFixed(2)}   infortuni a stagione ${(x.infortuni / x.stagioni).toFixed(1)}`
      + `   affaticamenti a partita ${(x.aff / x.partite).toFixed(2)}` + `   titolari abituali fuori a partita ${(x.riposo / x.partite).toFixed(2)}` + (k === 'turnover' ? `   cambi rispetto alla partita prima ${(x.cambi / (x.partite - x.stagioni)).toFixed(2)}` : ''));
  }
  const diff = (tot.turnover.pt / tot.turnover.partite - tot.fisso.pt / tot.fisso.partite) * 38;
  console.log(`    il turnover vale ${(diff >= 0 ? '+' : '') + diff.toFixed(1)} punti a stagione (errore circa ${(1.3 * Math.sqrt(2 / (tot.fisso.partite)) * 38).toFixed(1)})`);
}
console.log(`\n  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
