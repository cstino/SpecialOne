#!/bin/sh
# Telecronaca: i nomi dei giocatori arrivati nelle rose (mercato, aste, vivaio) e le versioni urlate di chi e'
# arrivato dal bacino, poi il caricamento nel bucket. Lo lancia launchd (com.specialone.telecronaca) alle 10:17 e
# alle 19:47: dopo la chiusura del mercato delle 19, prima della partita. Gli script si fermano da soli fra le
# 20:45 e le 23:00.
cd /Users/cristianobraccili/SpecialOne || exit 1
echo "== $(date '+%d/%m %H:%M')"
NODE=/Users/cristianobraccili/.nvm/versions/node/v24.19.0/bin/node
$NODE tools/telecronaca/genera-nomi.mjs && $NODE tools/telecronaca/carica.mjs && $NODE tools/telecronaca/scalda.mjs
