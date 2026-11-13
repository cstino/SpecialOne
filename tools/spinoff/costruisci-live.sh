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
sed -i '' "s#'\.\./\.\./\.\./motore-live/#'./motore-live/#g; s#'\.\./\.\./\.\./engine/#'./engine/#g" "$DEST/index.ts"
echo "ok: partita-live"
