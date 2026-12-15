import type { Pagina } from './NovitaBenvenuto'

// Il giro guidato per chi prova la Season 4 in anteprima (LegaBot e le leghe con la partita live accesa): compare la
// prima volta che si entra nella lega, una pagina per novita', e dice dove andare a trovarla. Stesso aspetto del
// benvenuto alle novita' (NovitaBenvenuto), con una chiave sua in hint_visti: cambiandola il giro torna a tutti.
export const HINT_GIRO_S4 = 'giro-season4-prova-1'

export const PAGINE_GIRO_S4: Pagina[] = [
  {
    fase: 'regular', sfondo: '/sfondi-fase/regular_season.png', marchio: true,
    occhiello: 'Anteprima · Season 4',
    titolo: 'Benvenuto fra chi la prova per primo.',
    punti: [
      <>Questa è una <strong>lega di prova</strong>: qui dentro c’è la Season 4 prima che esca. La squadra che trovi era guidata dal computer, da adesso è <strong>tua</strong>.</>,
      <>Gli altri non l’hanno ancora vista: <strong>tienila per te</strong>, niente spoiler sul gruppo.</>,
      <>In sei pagine ti dico cosa c’è di nuovo e dove trovarlo.</>,
    ],
  },
  {
    fase: 'title', sfondo: '/sfondi-fase/title_playoffs.png',
    occhiello: '1 · Partita live',
    titolo: 'La partita si guarda dal vivo.',
    punti: [
      <>Ogni sera alle <strong>21:00</strong> la tua partita si gioca davvero, sul campo, in poco meno di sei minuti. Prima c’è l’intro con lo stadio e le formazioni.</>,
      <>Ci entri dalla <strong>dashboard</strong>, nella scheda «La tua partita», oppure da <strong>Risultati → Partite</strong>.</>,
      <>Arbitro, <strong>VAR</strong>, rigori, cartellini e infortuni: succede tutto mentre guardi.</>,
    ],
  },
  {
    fase: 'title', sfondo: '/sfondi-fase/title_playoffs.png',
    occhiello: '2 · Ordini dal telefono',
    titolo: 'In panchina ci sei tu.',
    punti: [
      <>Sotto il campo hai quattro tasti: <strong>Cambi</strong>, <strong>Tattica</strong>, <strong>Analisi</strong> e <strong>Talk</strong>.</>,
      <>Cambi e tattica valgono <strong>dopo qualche secondo</strong>, come un ordine urlato dalla panchina. Un cambio fatto bene può girare la partita.</>,
      <>Con <strong>Talk</strong> dici la tua ad avversario e arbitro. Occhio: l’arbitro ha una pazienza, e se la finisci ti butta fuori.</>,
    ],
  },
  {
    fase: 'regular', sfondo: '/sfondi-fase/regular_season.png',
    occhiello: '3 · Dopo il fischio finale',
    titolo: 'Il risultato resta coperto.',
    punti: [
      <>Se non c’eri alle 21:00, sulla scheda trovi <strong>«? – ?»</strong>: nessuno ti rovina la sorpresa.</>,
      <>Scegli tu come riviverla: <strong>Rivedi la live</strong> dall’intro, la <strong>Cronaca veloce</strong>, oppure le <strong>Statistiche</strong> una volta vista.</>,
    ],
  },
  {
    fase: 'draft', sfondo: '/sfondi-fase/draft_playoffs.png',
    occhiello: '4 · Stadio e divise',
    titolo: 'Casa tua, coi tuoi colori.',
    punti: [
      <>In <strong>Gestione → Stadio</strong> scegli l’<strong>Arena</strong> in cui giochi in casa e l’<strong>Inno</strong> che suona ai tuoi gol. Le arene più rare hanno un lucchetto: si aprono alzando lo Stadio nelle Risorse.</>,
      <>In <strong>Gestione → Divise</strong> disegni maglia di casa, trasferta e portiere, e scegli gli <strong>sponsor</strong>, che pagano a ogni partita.</>,
    ],
  },
  {
    fase: 'draft', sfondo: '/sfondi-fase/draft_playoffs.png',
    occhiello: '5 · LootOne',
    titolo: 'Hai quattro PallOni da aprire.',
    punti: [
      <>In <strong>Altro → LootOne</strong> ti aspettano quattro <strong>PallOni</strong>, uno per rarità: dentro trovi arene, inni, fantasie per le maglie, sponsor e frasi.</>,
      <>Altri PallOni si vincono giocando, oppure si comprano nello <strong>ShopOne</strong> con i $One.</>,
    ],
  },
  {
    fase: 'regular', sfondo: '/sfondi-fase/regular_season.png', marchio: true,
    occhiello: '6 · Cosa ci serve da te',
    titolo: 'Rompila, e diccelo.',
    punti: [
      <>Gioca come faresti di solito. Tutto quello che ti sembra <strong>strano, brutto o sbagliato</strong> è utile: una scritta tagliata, un’azione che non torna, un tasto che non risponde.</>,
      <>Scrivilo a chi ti ha invitato, meglio con <strong>una schermata</strong> e l’ora in cui è successo.</>,
    ],
  },
]
