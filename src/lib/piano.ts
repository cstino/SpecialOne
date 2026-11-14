// Il piano partita della Season 4 (partita live): due scelte, una per fase. Le chiavi sono quelle di PIANI e DIFESE
// in motore-live/base.js e dei controlli di team_piano (sincronizzate a mano).
export type Voce = { chiave: string; nome: string; cosa: string; serve: string; rischio?: string }

export const PIANI_ATTACCO: Voce[] = [
  { chiave: 'equilibrato', nome: 'Equilibrato', cosa: 'Nessuna preferenza: la squadra gioca quello che vede.', serve: 'Va bene con qualunque rosa.' },
  { chiave: 'cross', nome: 'Cross', cosa: 'Cerca le fasce e mette tanti palloni in mezzo.', serve: 'Esterni che crossano bene, punte alte e forti di testa.' },
  { chiave: 'tiri', nome: 'Tiri da fuori', cosa: 'Conclude appena vede la porta, anche da lontano.', serve: 'Tiro da lontano e potenza di tiro.' },
  { chiave: 'area', nome: 'Palla in area', cosa: 'Aspetta l’occasione pulita: meno tiri, ma più vicini alla porta.', serve: 'Passaggio corto, visione di gioco, finalizzazione.' },
  { chiave: 'uno', nome: 'Uno contro uno', cosa: 'Punta l’uomo e rientra per tirare. Si crossa meno.', serve: 'Dribbling, agilità, controllo di palla.', rischio: 'Chi difende se lo aspetta: con giocatori poco tecnici si perde palla.' },
  { chiave: 'lanci', nome: 'Lanci lunghi', cosa: 'Salta il centrocampo e cerca subito la punta.', serve: 'Passaggio lungo dietro, punte forti e veloci davanti.' },
]

export const STILI_DIFESA: Voce[] = [
  { chiave: 'equilibrato', nome: 'Equilibrato', cosa: 'Nessuna preferenza.', serve: 'Va bene con qualunque rosa.' },
  { chiave: 'attendista', nome: 'Attendista', cosa: 'Linea bassa, si aspetta l’avversario, contrasti puliti.', serve: 'Marcatura e piazzamento.', rischio: 'Concedi campo e possesso.' },
  { chiave: 'aggressivo', nome: 'Aggressivo', cosa: 'Pressing alto e contrasti duri: si recuperano più palloni.', serve: 'Resistenza, contrasto, aggressività.', rischio: 'Più falli e cartellini, e la squadra si stanca prima.' },
  { chiave: 'fuorigioco', nome: 'Fuorigioco', cosa: 'Linea alta che sale insieme per lasciare le punte in fuorigioco.', serve: 'Difensori veloci e attenti.', rischio: 'Quando la trappola non scatta, la punta avversaria è sola davanti al portiere.' },
]
