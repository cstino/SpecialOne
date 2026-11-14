// La presentazione delle formazioni in divisa (decisioni-lootone.md §8, prototipo tools/divise/formazione approvato):
// il volto del giocatore sopra il busto con la maglia della squadra. Le fantasie sono quelle di LootOne
// (src/lib/divisaDisegno); i busti «indossati» stanno sul magazzino dei file.
//
// La divisa: quella creata dalla squadra (tabella team_divise) se c'e'; altrimenti una di ripiego coi due colori
// dominanti dello stemma, cosi' ogni squadra ha comunque i suoi colori.
import { FANTASIE, hex, DIVISE_INIZIALI, LOGO_INFO, figuraLogo } from '../lib/divisaDisegno';
import { media } from '../lib/media';

const S = 720;
const carica = (src, cors = true) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const esa = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const distanza = (a, b) => { const x = hex(a), y = hex(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

// i due colori che contano in uno stemma: si contano i punti per tinta, ignorando trasparenze, bianchi e neri
async function coloriDelloStemma(src) {
  const img = await carica(src); if (!img) return null;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 48);
    const p = g.getImageData(0, 0, 48, 48).data, cesti = new Map();
    for (let i = 0; i < p.length; i += 4) {
      if (p[i + 3] < 200) continue;
      const mx = Math.max(p[i], p[i + 1], p[i + 2]), mn = Math.min(p[i], p[i + 1], p[i + 2]);
      if (mx < 40 || (mn > 215 && mx - mn < 25)) continue;   // nero e bianco non fanno una divisa riconoscibile
      const k = `${p[i] >> 5},${p[i + 1] >> 5},${p[i + 2] >> 5}`, x = cesti.get(k) ?? [0, 0, 0, 0];
      const peso = 1 + (mx - mn) / 64;   // i colori vivi contano di piu' dei grigi
      x[0] += p[i] * peso; x[1] += p[i + 1] * peso; x[2] += p[i + 2] * peso; x[3] += peso; cesti.set(k, x);
    }
    const ord = [...cesti.values()].sort((a, b) => b[3] - a[3]).map((x) => esa(x[0] / x[3], x[1] / x[3], x[2] / x[3]));
    if (!ord.length) return null;
    return [ord[0], ord.find((x) => distanza(x, ord[0]) > 90) ?? '#111118'];
  } catch { return null; }   // stemma caricato da un altro sito senza permesso di lettura
}

export async function creaFigure(squadre) {
  // squadre: [{ stemma, divise? }]. Ritorna { figura(tela, giocatore, lato), colori: [c1 casa, c1 ospite], pronte }
  const basi = {}, maglie = [{}, {}], foto = new Map(), inAttesa = new Map();
  // stemma e sponsor sul petto, come nel creatore delle divise: stemma da una parte, sponsor tecnico dall'altra,
  // sponsor principale al centro. Si caricano una volta; un'immagine che non si puo' leggere si salta.
  const stemmi = await Promise.all(squadre.map((s) => carica(s.stemma)));
  const loghi = new Map();
  const logo = (nome) => {
    if (!nome || !LOGO_INFO[nome]) return Promise.resolve(null);
    if (!loghi.has(nome)) loghi.set(nome, LOGO_INFO[nome].ext === 'svg'
      // un logo vettoriale: si legge il testo e gli si da' una misura, come fa il creatore delle divise (senza, Safari non lo disegna)
      ? fetch(figuraLogo(nome)).then((r) => r.text()).then((t) => carica('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t.replace('<svg ', '<svg width="256" height="256" ')), false)).catch(() => null)
      : carica(figuraLogo(nome)));
    return loghi.get(nome);
  };
  // il logo tinto di chiaro o di scuro (quelli a colori restano com'e'), ritagliato sul disegno vero
  function tinto(img, nome, colore) {
    const L = LOGO_INFO[nome], c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 256, 256);
    if (!(L.ext === 'png' && L.colori)) { g.globalCompositeOperation = 'source-in'; g.fillStyle = colore; g.fillRect(0, 0, 256, 256); }
    const p = g.getImageData(0, 0, 256, 256).data; let x0 = 256, y0 = 256, x1 = -1, y1 = -1;
    for (let y = 0; y < 256; y += 2) for (let x = 0; x < 256; x += 2) if (p[(y * 256 + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { c, x0, y0, w: x1 - x0 + 2, h: y1 - y0 + 2 };
  }
  const basiPronte = Promise.all([1, 2, 3].map((n) => carica(media(`/lootone/divise/busto${n}.png`)))).then((imgs) => {
    imgs.forEach((img, k) => { if (!img) return; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, S, S); basi[k + 1] = g.getImageData(0, 0, S, S); });
  });
  const kit = await Promise.all(squadre.map(async (s, l) => {
    if (s.divise?.casa) return s.divise;
    const c = await coloriDelloStemma(s.stemma), c1 = c?.[0] ?? (l ? '#1647c9' : '#e0162b'), c2 = c?.[1] ?? '#111118';
    return { casa: { ...DIVISE_INIZIALI.casa, fantasia: 'maniche', c1, c2, c3: c2 }, trasferta: { ...DIVISE_INIZIALI.trasferta, fantasia: 'maniche', c1: c2 === '#111118' ? '#ffffff' : c2, c2: c1, c3: c1 }, portiere: DIVISE_INIZIALI.portiere };
  }));
  // l'ospite gioca con quella delle sue due che si distingue di piu' dalla maglia di casa
  const casa = kit[0].casa, ospite = distanza(kit[1].casa.c1, casa.c1) >= distanza(kit[1].trasferta.c1, casa.c1) ? kit[1].casa : kit[1].trasferta;
  const scelte = [{ campo: casa, porta: kit[0].portiere }, { campo: ospite, porta: { ...kit[1].portiere, c1: distanza(kit[1].portiere.c1, kit[0].portiere.c1) < 60 ? '#ff7a1a' : kit[1].portiere.c1 } }];

  const pronti = new Map();
  const loghiPronti = Promise.all([...new Set(scelte.flatMap((x) => [x.campo.principale, x.campo.tecnico, x.porta.principale, x.porta.tecnico]))].map((n) => logo(n).then((img) => { if (img) pronti.set(n, img); })));
  const pronte = Promise.all([basiPronte, loghiPronti]);
  // la maglia: la fantasia coi colori della squadra, stesa sul busto (le sue luci e le sue pieghe)
  function componi(d, l) {
    const base = basi[d.colletto] ?? basi[1]; if (!base) return null;
    const f = document.createElement('canvas'); f.width = f.height = S; const g = f.getContext('2d', { willReadFrequently: true });
    const fant = FANTASIE.find((x) => x.id === d.fantasia && !x.tex) ?? FANTASIE[0];
    g.save(); fant.f(g, d.c1, d.c2); g.restore();
    try {
      // chiaro o scuro lo decide il tessuto sotto
      const sotto = (x, y) => { const q = g.getImageData(x - 12, y - 12, 24, 24).data; let t = 0; for (let i = 0; i < q.length; i += 4) t += 0.3 * q[i] + 0.59 * q[i + 1] + 0.11 * q[i + 2]; return t / (q.length / 4) / 255; };
      const metti = (nome, x, y, maxL, maxA) => { const img = pronti.get(nome); if (!img) return; const t = tinto(img, nome, sotto(x, y) > 0.56 ? '#14121c' : '#ffffff'); if (!t) return; const k = Math.min(maxL / t.w, maxA / t.h); g.drawImage(t.c, t.x0, t.y0, t.w, t.h, x - t.w * k / 2, y - t.h * k / 2, t.w * k, t.h * k); };
      const xs = d.stemma === 'destra' ? 446 : 274, xt = d.stemma === 'destra' ? 274 : 446, st = stemmi[l];
      if (st) { const k = 66 / Math.max(st.width, st.height); g.drawImage(st, xs - st.width * k / 2, 176 - st.height * k / 2, st.width * k, st.height * k); }
      metti(d.tecnico, xt, 176, 58, 42); metti(d.principale, 360, 318, 200, 104);
    } catch { /* un'immagine arrivata senza permesso di lettura: la maglia resta senza scritte */ }
    const p = g.getImageData(0, 0, S, S), q = p.data, b = base.data, s2 = hex(d.c2), s3 = hex(d.c3), man = fant.maniche;
    for (let i = 0; i < q.length; i += 4) {
      const a = b[i + 3]; if (!a) { q[i + 3] = 0; continue; }
      let r = q[i], gg = q[i + 1], bl = q[i + 2];
      if (man) { const m = b[i + 1] / 255; r += (s2[0] - r) * m; gg += (s2[1] - gg) * m; bl += (s2[2] - bl) * m; }
      const dt = b[i + 2] / 255; if (dt) { r += (s3[0] - r) * dt; gg += (s3[1] - gg) * dt; bl += (s3[2] - bl) * dt; }
      const o = Math.min(1.1, b[i] / 255 / 0.79), k = Math.min(1.12, Math.pow(o, 2.2)), luce = Math.max(0, o - 1) * 120 + Math.max(0, 1 - k) * 12;
      q[i] = Math.min(255, r * k + luce); q[i + 1] = Math.min(255, gg * k + luce); q[i + 2] = Math.min(255, bl * k + luce); q[i + 3] = a;
    }
    g.putImageData(p, 0, 0); return f;
  }
  const maglia = (l, gk) => (maglie[l][gk ? 'porta' : 'campo'] ??= componi(scelte[l][gk ? 'porta' : 'campo'], l));

  // stesse misure del prototipo approvato: tela 300x300, maglia al 40%, testa a scala unica col mento subito sopra il colletto
  function disegna(tela, g, l) {
    const c = tela.getContext('2d'), W = tela.width, H = tela.height, m = maglia(l, g.slot === 'GK'); c.clearRect(0, 0, W, H);
    const k = 0.4 * (W / 300), mx = (W - 600 * k) / 2, my = 112 * (W / 300); c.imageSmoothingQuality = 'high';
    if (m) c.drawImage(m, 60, 16, 600, 444, mx, my, 600 * k, 444 * k);
    const img = foto.get(g.id); if (!img) return;
    const s = 0.84 * (W / 300), cx = W / 2, MENTO = 119, COLLO = 22, colloX = g.collo_x ?? 79, colloL = g.collo_l ?? 62;
    const k160 = 160 / Math.max(img.naturalWidth || 160, 1);   // le foto del catalogo sono quadrate: si ragiona su 160 punti
    const x0 = cx - colloX * s, y0 = my + 1 - MENTO * s, fine = y0 + (MENTO + COLLO) * s;
    c.save(); c.beginPath(); c.rect(0, 0, W, fine); c.ellipse(cx, fine, Math.min(colloL * s * 0.5, 26 * (W / 300)), 8 * (W / 300), 0, 0, Math.PI); c.clip();
    c.drawImage(img, x0, y0, 160 * s, 160 * s * ((img.naturalHeight || 160) * k160 / 160)); c.restore();
  }
  return {
    pronte, colori: [casa.c1, ospite.c1],
    // le due divise con cui si gioca questa partita e il colore dei due portieri: la diretta ci colora pedine, nomi e barra
    divise: [casa, ospite], portieri: [scelte[0].porta.c1, scelte[1].porta.c1],
    // disegna subito quello che c'e' e ridisegna quando arrivano busti e foto
    figura(tela, g, l, urlFoto) {
      const rifai = () => { if (tela.isConnected !== false) disegna(tela, g, l); };
      pronte.then(rifai);
      if (urlFoto && !foto.has(g.id)) { const p = inAttesa.get(g.id) ?? carica(urlFoto, false).then((img) => { if (img) foto.set(g.id, img); }); inAttesa.set(g.id, p); p.then(rifai); }
      rifai();
    },
  };
}
