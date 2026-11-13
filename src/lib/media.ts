// File pesanti (filmati, immagini, basi delle divise) serviti da Cloudflare R2 invece che da Vercel:
// cosi' ogni deploy resta leggero. I percorsi restano quelli di sempre ("/lootone/..."), sia nel codice
// sia nel database: qui si aggiunge solo l'indirizzo davanti.
const BASE = ((import.meta.env.VITE_MEDIA_URL as string | undefined) ?? 'https://media.specialonegame.com').replace(/\/$/, '')

export function media(percorso: string): string {
  return percorso.startsWith('/lootone/') ? BASE + percorso : percorso
}
