import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Tre pagine: l'app (index.html), la versione per gli occhiali Ray-Ban Display (occhiali.html) e la diretta (live.html).
  build: {
    rollupOptions: {
      input: {
        // La chiave 'index' tiene il file dell'app con il nome index-*.js: l'aggiornamento automatico
        // (lib/aggiornamentoAutomatico.ts) delle app gia' aperte riconosce le versioni nuove da quel nome.
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        occhiali: fileURLToPath(new URL('./occhiali.html', import.meta.url)),
        // la diretta della partita (Season 4): pagina a se', aperta dall'app in una cornice
        live: fileURLToPath(new URL('./live.html', import.meta.url)),
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    // Permette di testare da reti diverse da quella di casa tramite un
    // tunnel cloudflared temporaneo (sottodominio nuovo ogni volta).
    allowedHosts: ['.trycloudflare.com'],
  },
})
