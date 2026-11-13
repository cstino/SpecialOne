"""Da una texture in grigi + rosso puro ricava il file di servizio per le fantasie (720x720, JPEG):
canale R = tono (0 nero, 128 colore pieno della squadra, 255 bianco), canale G = quanto e' "secondo colore", canale B = luminosita' del secondo colore.
Uso: prepara-texture.py Tn.png uscita.jpg"""
import sys, cv2, numpy as np
im = cv2.resize(cv2.imread(sys.argv[1]), (720, 720), interpolation=cv2.INTER_AREA).astype(np.float32)
b, g, r = im[..., 0], im[..., 1], im[..., 2]
grigio = np.maximum(g, b)                                   # la parte senza rosso
rosso = np.clip((r - grigio) / np.maximum(r, 1) * 1.35 - 0.12, 0, 1) * np.clip(r / 90, 0, 1)   # quanto il punto e' rosso
# il tono si porta ad avere la mediana a meta': cosi' la maglia resta del colore della squadra, ne' piu' scura ne' piu' chiara
t = grigio / 255; med = float(np.median(t[rosso < 0.2]))
# Il tono deve avere la mediana a meta' (cosi' la maglia resta del colore della squadra) qualunque sia la texture:
# fondo bianco, fondo nero o grigio. Si mescolano una correzione morbida (gamma, con un limite) e la distribuzione
# uniforme dei livelli, che funziona anche quando quasi tutta l'immagine e' di un solo grigio.
gamma = float(np.clip(np.log(0.5) / np.log(max(0.02, min(0.98, med))), 0.45, 2.6))
morbido = np.clip(t, 0, 1) ** gamma
uniforme = cv2.equalizeHist(np.clip(grigio, 0, 255).astype(np.uint8)).astype(np.float32) / 255
tono = cv2.GaussianBlur(0.55 * uniforme + 0.45 * morbido, (0, 0), 0.6)
tono = np.clip(0.5 + (tono - np.median(tono[rosso < 0.2])) * 1.05, 0, 1)
# Texture "scure" (lava, neon, galassia, aurora): il fondo deve restare buio, quindi il tono resta quello dell'immagine
if len(sys.argv) > 3 and sys.argv[3] == 'scura': tono = np.clip(t, 0, 1) ** 0.85
sat = np.where(r > 1, (r - np.minimum(g, b)) / np.maximum(r, 1), 0)
altri = float((((np.abs(g - b) > 40) & (rosso < 0.3)).mean()))   # punti colorati che non sono ne' grigi ne' rossi
print(f"{sys.argv[1]}: mediana dei grigi {med:.2f} | rosso forte {float((rosso > 0.5).mean()):.3f} della superficie, rosso debole {float(((rosso > 0.1) & (rosso <= 0.5)).mean()):.3f} | altri colori {altri:.3f} | "
      f"contrasto del tono (5°-95° percentile) {np.percentile(tono, 5):.2f}-{np.percentile(tono, 95):.2f} | simmetria sinistra-destra {1 - float(np.abs(tono - tono[:, ::-1]).mean()):.2f}")
out = np.dstack([r / 255 * 255, rosso * 255, tono * 255]).astype(np.uint8)    # BGR: B = luce del rosso, G = rosso, R = tono
# senza sottocampionamento del colore: i tre canali portano dati diversi e non devono mescolarsi
cv2.imwrite(sys.argv[2], out, [cv2.IMWRITE_JPEG_QUALITY, 90, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
