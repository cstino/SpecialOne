#!/usr/bin/env python3
# Rigenera live.html (la pagina della diretta dentro l'app) da campo-live/prova/pagina.html: stessi stili e stessa
# struttura, senza i comandi di prova. Le frasi veloci ci sono, ma per ora le vede solo chi le dice (non passano dal server).
#   python3 tools/live/costruisci-pagina.py        dalla radice del progetto
import re
s = open('campo-live/prova/pagina.html').read()
stile = s[s.index('<style>'):s.index('</style>') + 8]
caratteri = re.search(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com[^"]+)"', s).group(1)
corpo = s[s.index('<div id="diretta">'):s.index('<script type="application/json"')]

def togli(c, inizio, fine):
    i = c.index(inizio); j = c.index(fine, i) + len(fine); return c[:i] + c[j:]

i = corpo.index('    <div class="comandi">'); j = corpo.index('    <div class="comandi" id="suoni"'); corpo = corpo[:i] + corpo[j:]
corpo = corpo.replace("      <button data-senti>Senti l’esultanza</button>\n", "")
corpo = togli(corpo, '    <p class="nota">', '</p>\n')
corpo = togli(corpo, '      <div id="siparioTasti" hidden>', '</div>\n')
assert 'id="pausa"' not in corpo and 'data-prato' not in corpo, 'sono rimasti comandi di prova'

open('live.html', 'w').write(f"""<!doctype html>
<html lang="it">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#0a0812" />
    <title>Partita live · SpecialOne</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="stylesheet" href="{caratteri}" />
    <!-- La diretta della partita (Season 4). Pagina a se', aperta dentro l'app in una cornice: cosi' i suoi stili non
         toccano quelli dell'app. NON modificare a mano: stili e struttura vengono da campo-live/prova/pagina.html,
         la rigenera tools/live/costruisci-pagina.py. Il codice e' src/live/avvio.js. -->
    {stile}
    <style>
      .liveMessaggio {{ position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; padding: 24px; text-align: center; font: 600 16px/1.4 var(--carattere-card); color: var(--tenue); background: rgba(10, 8, 18, .72); }}
      .ordini {{ grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); grid-auto-flow: column; }}
      .liveMessaggio b {{ display: block; color: var(--testo); font-size: 20px; margin-bottom: 6px; }}
      /* nell'app i numeri stanno nell'Analisi, l'audio e' il tasto sul campo, e il ritmo della regia non si mostra */
      #numeri, #ritmo, #suoni {{ display: none !important; }}
    </style>
  </head>
  <body>
{corpo}    <script type="module" src="/src/live/avvio.js"></script>
  </body>
</html>
""")
print('live.html rigenerata')
