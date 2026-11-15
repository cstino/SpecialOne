"""Da una maglia bianca su nero ricava l'immagine di servizio per il creatore di divise (720x720, PNG):
R = luci e ombre, G = maniche, B = dettagli (colletto e bordi delle maniche), A = sagoma.
Uso: prepara-maglia.py mgN.png uscita.png"""
import sys, cv2, numpy as np
im = cv2.resize(cv2.imread(sys.argv[1]), (900, 900), interpolation=cv2.INTER_AREA)
g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
sag = (g > 40).astype(np.uint8)
alfa = cv2.GaussianBlur(np.clip((g - 22) / 30, 0, 1), (0, 0), 0.7)
ombre = np.clip(g / np.percentile(g[sag > 0], 92), 0, 1.06) / 1.06
yy, xx = np.mgrid[0:900, 0:900]
# maniche: a sinistra della cucitura, specchiata a destra. Maglia stesa: (198,128)-(232,336); maglia indossata
# (terzo argomento 'busto'): le maniche scendono, la cucitura va da (205,125) a (243,440)
BUSTO = len(sys.argv) > 3 and sys.argv[3] == 'busto'
(cx0, cy0, cx1, cy1, fine, orlo_x) = (205, 125, 243, 440, 455, 238) if BUSTO else (198, 128, 232, 336, 430, 152)
cuc = cx0 + (yy - cy0) * (cx1 - cx0) / (cy1 - cy0)
man = sag.astype(bool) & (yy < fine) & ((xx < cuc) | (xx > 899 - cuc))
# bordi delle maniche: i 13 punti sopra l'orlo (bordo della sagoma con lo sfondo sotto, nella parte esterna della manica)
sotto = np.zeros_like(sag); sotto[:-1] = (sag[:-1] == 1) & (sag[1:] == 0)
orlo = sotto.astype(bool) & (yy > 300) & ((xx < orlo_x) | (xx > 899 - orlo_x)) & man
bordo = cv2.dilate(orlo.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (27, 27))).astype(bool) & man
# colletto: le zone della sagoma chiuse dai bordi forti attorno al collo (non collegate al busto)
e = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3))
zona = np.zeros_like(sag); zona[20:330, 280:620] = 1
forte = cv2.dilate(((e > 62) & (sag > 0)).astype(np.uint8), np.ones((3, 3), np.uint8))
libero = ((sag > 0) & (zona > 0) & (forte == 0)).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(libero, 4)
collo = np.zeros_like(sag); aree = []
for i in range(1, n):
    x, y, w, h, a = st[i]
    tocca = y + h >= 329 or x <= 281 or x + w >= 619
    if not tocca and a > 30: collo[lab == i] = 1; aree.append(int(a))
collo = cv2.morphologyEx(collo, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) & sag
ys = np.flatnonzero(collo.any(axis=1)); xs = np.flatnonzero(collo.any(axis=0))
print(sys.argv[1], '| maniche', int(man.sum()), '| bordi maniche', int(bordo.sum()), '| colletto', int(collo.sum()), 'in', len(aree), 'pezzi', sorted(aree, reverse=True)[:6],
      '| colletto x', (int(xs.min()), int(xs.max())) if len(xs) else None, 'y', (int(ys.min()), int(ys.max())) if len(ys) else None,
      '| simmetria colletto', round(float((collo == collo[:, ::-1]).mean()), 4))
det = cv2.GaussianBlur(((collo > 0) | bordo).astype(np.float32), (0, 0), 0.8)
out = np.dstack([det * 255, cv2.GaussianBlur(man.astype(np.float32), (0, 0), 0.8) * 255, ombre * 255, alfa * 255]).astype(np.uint8)   # BGRA: B=dettagli G=maniche R=ombre
cv2.imwrite(sys.argv[2], cv2.resize(out, (720, 720), interpolation=cv2.INTER_AREA))
