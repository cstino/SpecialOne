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

// La mentalita' (-5..+5) e la velocita' di manovra (0..10) del piano (14/12/2026). Nel motore live diventano
// tattica.mentalita = valore / 2,5 e tattica.velocita = (valore - 5) / 5 (preparaSquadra in motore-live/motore.js).
export type Gradino = { nome: string; cosa: string; pro: string; contro: string }

export const MENTALITA_MIN = -5, MENTALITA_MAX = 5, VELOCITA_MIN = 0, VELOCITA_MAX = 10

export function gradinoMentalita(v: number): Gradino {
  if (v <= -5) return { nome: 'Ultra difensiva', cosa: 'Tutti dietro la palla: punte e centrocampo rientrano davanti alla propria area, i difensori non salgono mai.',
    pro: 'Pochissimo spazio fra le linee e tanti uomini addosso a chi tira: si subisce poco.', contro: 'Si tira pochissimo e si riparte da lontanissimo: segnare diventa difficile.' }
  if (v <= -3) return { nome: 'Difensiva', cosa: 'Squadra corta e bassa: i terzini restano dietro e le punte aiutano a coprire.',
    pro: 'Meno contropiedi subiti e area più protetta.', contro: 'Meno uomini in attacco: si tira meno e si lascia il pallino all’avversario.' }
  if (v <= -1) return { nome: 'Prudente', cosa: 'Un uomo in meno sopra la palla: si attacca senza scoprirsi.',
    pro: 'Un po’ più coperti quando si perde palla.', contro: 'Un po’ meno pericolosi davanti.' }
  if (v === 0) return { nome: 'Equilibrata', cosa: 'Nessuna preferenza: la squadra attacca e difende con il suo numero di uomini.',
    pro: 'Va bene con qualunque rosa.', contro: 'Nessuno.' }
  if (v <= 2) return { nome: 'Propositiva', cosa: 'La squadra accompagna l’azione: difensori un po’ più alti quando si ha palla.',
    pro: 'Qualche tiro in più e più uomini vicino all’area.', contro: 'Un po’ più di campo alle spalle quando si perde palla.' }
  if (v <= 4) return { nome: 'Offensiva', cosa: 'Difesa alta in possesso e punte che restano su anche senza palla.',
    pro: 'Più tiri, più palloni giocati in avanti, più uomini in area.', contro: 'Squadra lunga: quando si perde palla gli avversari ripartono con spazio. Ci si stanca un po’ di più.' }
  return { nome: 'Ultra offensiva', cosa: 'Tutti avanti: si gioca sempre verso la porta e si tira appena si può.',
    pro: 'Il massimo di tiri e di uomini in area: serve quando bisogna rimontare.', contro: 'Dietro resta pochissimo: i contropiedi avversari arrivano in campo aperto, e si fatica di più.' }
}

export function gradinoVelocita(v: number): Gradino {
  if (v <= 1) return { nome: 'Possesso paziente', cosa: 'Passaggi corti e sicuri, si tiene palla a lungo prima di cercare la porta.',
    pro: 'Tanto possesso e pochissimi palloni persi: l’avversario attacca meno.', contro: 'La difesa avversaria ha sempre il tempo di risistemarsi: creare occasioni è più difficile.' }
  if (v <= 3) return { nome: 'Ragionata', cosa: 'Si costruisce con calma e si verticalizza solo quando c’è lo spazio.',
    pro: 'Passaggi più precisi e più possesso.', contro: 'Azioni più lente, meno palle dietro la linea.' }
  if (v <= 6) return { nome: 'Normale', cosa: 'Ritmo normale: si alterna il palleggio alla giocata in avanti.',
    pro: 'Va bene con qualunque rosa.', contro: 'Nessuno.' }
  if (v <= 8) return { nome: 'Veloce', cosa: 'Si verticalizza presto e si cerca la profondità.',
    pro: 'La difesa avversaria si trova più spesso scoperta, più filtranti.', contro: 'Più passaggi sbagliati e meno possesso; ci si stanca di più.' }
  return { nome: 'Verticale', cosa: 'Pochi tocchi e via verso la porta: ogni pallone va giocato in avanti.',
    pro: 'Azioni rapidissime e tanti filtranti: punisce le difese lente a ripiegare.', contro: 'Si perdono molti palloni e si lascia il possesso all’avversario; la fatica si sente.' }
}
