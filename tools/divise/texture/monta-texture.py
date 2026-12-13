"""Collega al creatore di divise tutte le texture presenti (tN.jpg): le fantasie corrispondenti passano dal disegno
in codice all'immagine. Si puo' rilanciare quante volte si vuole."""
import os, re, shutil, glob
qui = os.path.dirname(os.path.abspath(__file__)); mag = os.path.join(qui, '..', 'maglie'); f = os.path.join(mag, 'creatore-divise.html')
# numero della texture -> (id della fantasia, nome, rarita')
MAPPA = {1: ('fulmini', 'Fulmini', 'ultimate'), 2: ('fiamme', 'Fiamme', 'ultimate'), 3: ('triangoli', 'Geometrica', 'ultimate'), 4: ('tigre', 'Tigrata', 'ultimate'),
         5: ('pennellate', 'Pennellate', 'ultimate'), 6: ('marmo', 'Marmo', 'ultimate'), 7: ('circuito', 'Circuito', 'ultimate'), 8: ('onde', 'Onde', 'ultimate'), 9: ('camo', 'Mimetica', 'ultimate'),
         10: ('lava', 'Lava', 'special'), 11: ('neon', 'Neon', 'special'), 12: ('galassia', 'Galassia', 'special'), 13: ('aurora', 'Aurora', 'special'),
         14: ('oro', 'Metallo prezioso', 'special'), 15: ('olografica', 'Cromata', 'special'), 16: ('drago', 'Drago', 'special'), 17: ('cristallo', 'Cristallo', 'special')}
SCURE = {10, 11, 12, 13}   # fondo buio: il colore della squadra accende i dettagli, il secondo tinge le luci del fondo
t = open(f).read(); fatte = []
for n, (idf, nome, rar) in MAPPA.items():
    if not os.path.exists(os.path.join(qui, f't{n}.jpg')): continue
    shutil.copy(os.path.join(qui, f't{n}.jpg'), mag)
    riga = f"  {{ id:'{idf}', nome:'{nome}', r:'{rar}', tex:{n}, f:(g,a,b) => daTexture(g, {n}, a, b{', 2' if n == 12 else ', true' if n in SCURE else ''}) }},"
    i = t.find(f"  {{ id:'{idf}',")
    if i >= 0:
        j = t.find("\n  { id:", i + 5); k = t.find("\n];", i)
        fine = j if 0 <= j < k else k
        t = t[:i] + riga + t[fine:]
    else:
        k = t.index("\n];\nconst ORDINE"); t = t[:k] + "\n" + riga + t[k:]
    fatte.append(n)
open(f, 'w').write(t); print('texture montate:', fatte)
