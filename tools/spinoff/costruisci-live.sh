#!/bin/sh
# Porta la funzione partita-live (Season 4, solo da questa cartella di lavoro) nello stack Supabase del Mac.
# Come costruisci-funzioni.sh: copia dentro la funzione il motore live e il pezzo di engine/ che gli serve, e riscrive
# gli import relativi. Non tocca le altre funzioni. Poi: docker restart supabase-edge-functions
set -e
DEST="$HOME/supabase-spinoff/project/volumes/functions/partita-live"
rm -rf "$DEST"; mkdir -p "$DEST"
cp supabase/functions/partita-live/index.ts supabase/functions/partita-live/deno.json "$DEST/"
cp -R motore-live "$DEST/motore-live"; rm -rf "$DEST/motore-live/dati"
cp -R engine "$DEST/engine"; rm -rf "$DEST/engine/_reference"
mkdir -p "$DEST/campo-live"; cp campo-live/flusso.js campo-live/registro.js campo-live/regia.js campo-live/analisi.js campo-live/arbitro.js campo-live/piazzati.js "$DEST/campo-live/"
sed -i '' "s#'\.\./\.\./\.\./motore-live/#'./motore-live/#g; s#'\.\./\.\./\.\./engine/#'./engine/#g; s#'\.\./\.\./\.\./campo-live/#'./campo-live/#g" "$DEST/index.ts"
echo "ok: partita-live"

# La simulazione ufficiale della Season 4 (legge la partita live al posto di ricalcolarla) sta in una funzione a parte,
# simula-giornata-s4: la usano solo le leghe con la partita live (private.simula_giornata_notturna sceglie l'indirizzo).
# Quella di sempre, simula-giornata, resta quella del sito vero e non si tocca da qui.
DEST4="$HOME/supabase-spinoff/project/volumes/functions/simula-giornata-s4"
rm -rf "$DEST4"; mkdir -p "$DEST4"
cp supabase/functions/simula-giornata/index.ts supabase/functions/simula-giornata/deno.json "$DEST4/"
cp -R engine "$DEST4/engine"; rm -rf "$DEST4/engine/_reference"
sed -i '' "s#'\.\./\.\./\.\./engine/#'./engine/#g" "$DEST4/index.ts"
echo "ok: simula-giornata-s4"
