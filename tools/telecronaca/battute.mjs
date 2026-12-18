// Telecronaca a due voci: le battute di Giuseppe (G, voce Crux, telecronista) e Davìd (D, voce David, commento
// tecnico). Approvate dal committente il 18/12/2026 (docs/telecronaca-battute.md).
//
// Ogni scambio e' una lista di battute; ogni battuta e' "G: testo" o "D: testo". Tra [ ] le indicazioni di tono
// (non vengono lette). I segnaposto si montano in partita con i file a parte:
//   {GIOCATORE}  nome del giocatore, tono normale     {GIOCATORE!}  urlato
//   {SQUADRA}    squadra con l'articolo, Giuseppe     {SQUADRA!}    urlato
// Un segnaposto va sempre in fondo alla battuta: il testo prima diventa un file, il nome un altro.
// Le battute senza segnaposto sono un file intero.

export const SCAMBI = {
  inizio: [
    ['G: [energico] Si parte! Davìd, che partita ti aspetti stasera?', 'D: [sicuro] Una partita bloccata all\'inizio, Giuseppe. Chi sbaglia meno la porta a casa.'],
    ['G: [energico] Fischio d\'inizio! Amici mieiiii, mettetevi comodi!', 'D: [ironico] E chi ha ancora la formazione da sistemare... beh, ormai è tardi.'],
    ['G: [energico] E si comincia! Occhi sul campo.', 'D: Vediamo subito chi vuole fare la partita. E chi ha solo comprato bene al mercato.'],
    ['G: Pallone al centro... si gioca!', 'D: [calmo] Novanta minuti, Giuseppe. Non c\'è fretta. Tranne per chi sta perdendo la scommessa col cognato.'],
  ],
  // il gol: prima l'annuncio (uno a caso), poi a volte «Segna {SQUADRA!}», poi il commento di Davìd scelto per contesto
  gol_annuncio: [
    ['G: [urlando] GOOOL! Gol di {GIOCATORE!}'],
    ['G: [urlando] Amici mieiiii! GOOOL! Gol di {GIOCATORE!}'],
    ['G: [urlando] Amico mioooo! GOOOL! Segna {GIOCATORE!}'],
    ['G: [urlando] GOOOL! Rete di {GIOCATORE!}'],
  ],
  gol_squadra: [
    ['G: [urlando] Segna {SQUADRA!}'],
    ['G: [urlando] Passa in vantaggio {SQUADRA!}'],
  ],
  gol_commento: [
    ['D: [entusiasta] Che freddezza! Ha visto il portiere fuori dai pali e non ci ha pensato due volte.'],
    ['D: [ride] Giuseppe, ti ho sentito fino a qui! Ma aveva ragione: gol bellissimo.'],
    ['D: Azione costruita da manuale: tre passaggi e difesa tagliata in due.'],
    ['D: [colpito] Lì il difensore è arrivato tardi di un secondo. E a questi livelli un secondo è una vita.'],
    ['D: Se lo lasci calciare da lì, Giuseppe, prima o poi la mette.'],
    ['D: [entusiasta] Che conclusione! Imparabile, il portiere non l\'ha nemmeno vista.'],
    ['D: Tutto nasce da un recupero a centrocampo. Pressione alta e gol.'],
    ['D: [compiaciuto] Questo è il gol che stava cercando da inizio partita.'],
    ['D: Movimento perfetto senza palla. È lì che si vince, prima ancora del tiro.'],
    ['D: [ride] Che dire, Giuseppe? Applausi.'],
    ['D: [ironico] Ecco, adesso qualcuno a casa sta già scrivendo nel gruppo. Lo sento.'],
    ['D: [ride] Giuseppe, calmati, ti si è staccata una corda vocale.'],
  ],
  gol_pareggio: [
    ['D: E siamo di nuovo in parità! Si riparte da zero, Giuseppe.'],
    ['D: [entusiasta] Riaperta! Questa partita non è mai finita.'],
    ['D: Pareggio meritato, ci stavano provando da un pezzo.'],
    ['D: Tutto da rifare per chi era avanti. Che cambio di scenario.'],
  ],
  gol_rimonta: [
    ['D: [incredulo] Ribaltata! Giuseppe, l\'avevano data tutti per persa!'],
    ['D: Rimonta completata. Questa squadra non molla mai.'],
    ['D: [entusiasta] Da sotto a sopra! Che carattere.'],
  ],
  gol_finale: [
    ['G: [urlando] All\'ultimo respiro!', 'D: Gol pesantissimo, Giuseppe. Di quelli che valgono una stagione.'],
    ['G: [urlando] Proprio adesso, nel finale!', 'D: Chi pensava che fosse finita si deve ricredere.'],
    ['G: [urlando] A tempo quasi scaduto!', 'D: [ride] E adesso voglio vedere chi ha il coraggio di guardare l\'orologio.'],
  ],
  tiro: [ // l'attacco prima dell'esito: parata, palo, fuori
    ['G: Tiro di {GIOCATORE}'],
    ['G: [eccitato] Ci prova {GIOCATORE}'],
    ['G: Conclusione di {GIOCATORE}'],
  ],
  parata: [
    ['G: [sorpreso] Parata! Che parata!', 'D: Riflessi incredibili. Intervento decisivo.'],
    ['G: Respinge il portiere!', 'D: Bravo a restare in piedi fino all\'ultimo, Giuseppe.'],
    ['G: [eccitato] Si allunga... la prende!', 'D: Quella era già dentro. Miracolo.'],
    ['G: Blocca a terra il portiere.', 'D: Tiro centrale, compito facile.'],
    ['G: [sorpreso] Ancora il portiere!', 'D: Sta tenendo in piedi la sua squadra da solo.'],
    ['G: Ci arriva in due tempi!', 'D: Un po\' di brivido, ma alla fine la tiene.'],
  ],
  palo: [
    ['G: [urlando] Palo! Clamoroso!', 'D: [sospira] Centimetri, Giuseppe. Solo centimetri.'],
    ['G: [urlando] Traversa!', 'D: Il pallone ha tremato ancora sulla traversa. Che occasione!'],
    ['G: [sorpreso] Colpisce il legno!', 'D: Il portiere era battuto. Fortuna, stavolta.'],
    ['G: [urlando] Palo pieno!', 'D: Chi va vicino così, di solito, la prossima la mette.'],
  ],
  fuori: [
    ['G: Fuori! Di poco.', 'D: Buona l\'idea, meno l\'esecuzione.'],
    ['G: Alto sopra la traversa.', 'D: Troppo di fretta, Giuseppe. Aveva più tempo di quanto pensasse.'],
    ['G: [deluso] Largo!', 'D: Da lì poteva servire il compagno libero.'],
    ['G: Sul fondo.', 'D: Almeno ci prova. Serve coraggio.'],
  ],
  giallo: [
    ['G: Giallo per {GIOCATORE}', 'D: Ammonizione giusta, entrata in ritardo.'],
    ['G: Ammonito {GIOCATORE}', 'D: [serio] Adesso deve stare attento, Giuseppe. Un altro intervento così e sono guai.'],
    ['G: Cartellino giallo per {GIOCATORE}', 'D: Fallo tattico, l\'ha fatto apposta per fermare la ripartenza.'],
    ['G: Giallo per {GIOCATORE}', 'D: Proteste inutili, il giallo ci sta tutto.'],
  ],
  rosso: [
    ['G: [sorpreso] Rosso! Espulso {GIOCATORE}', 'D: [serio] Entrata pericolosa. Non si può, Giuseppe.'],
    ['G: [sorpreso] Cartellino rosso per {GIOCATORE}', 'D: Adesso è tutta in salita, in dieci uomini.'],
    ['G: [sorpreso] Rosso diretto! Fuori {GIOCATORE}', 'D: [sospira] Ha lasciato la squadra in inferiorità. Questo pesa sulla partita.'],
  ],
  rigore: [
    ['G: [eccitato] Rigore! L\'arbitro indica il dischetto!', 'D: Contatto netto, non ci sono dubbi.'],
    ['G: [sorpreso] Calcio di rigore!', 'D: Ingenuità grossa in area, Giuseppe.'],
    ['G: Rigore!', 'D: Adesso serve sangue freddo.'],
  ],
  rigore_gol: [
    ['G: [urlando] Gol! Trasforma {GIOCATORE!}', 'D: Portiere da una parte, pallone dall\'altra.'],
    ['G: [urlando] Gol! Non sbaglia {GIOCATORE!}', 'D: Rigore perfetto, angolato e forte.'],
  ],
  rigore_parato: [
    ['G: [urlando] Parato! Il portiere para il rigore!', 'D: [incredulo] Ha letto tutto, Giuseppe! Questo vale come un gol.'],
    ['G: [urlando] Parato! Che cosa ha fatto il portiere!', 'D: Rigore calciato male, ma bravissimo il portiere.'],
  ],
  fuorigioco: [
    ['G: Bandierina alzata, fuorigioco.', 'D: Partito un attimo prima, Giuseppe.'],
    ['G: Niente da fare, è in fuorigioco.', 'D: Questione di centimetri.'],
    ['G: Fuorigioco, si ferma tutto.', 'D: Deve aspettare il passaggio, ha fretta.'],
  ],
  var: [
    ['G: [teso] Un momento... c\'è un controllo al VAR.', 'D: Restiamo tutti col fiato sospeso.'],
    ['G: L\'arbitro va a rivedere l\'azione.', 'D: Vediamo cosa decide, Giuseppe.'],
    ['G: [teso] Il VAR sta controllando.', 'D: Nessuno esulta ancora.'],
  ],
  infortunio: [
    ['G: Resta a terra {GIOCATORE}', 'D: [preoccupato] Speriamo non sia niente di grave.'],
    ['G: Problema per {GIOCATORE}', 'D: Sembra un problema muscolare, Giuseppe. Non è un buon segno.'],
  ],
  cambio: [
    ['G: Cambio: entra {GIOCATORE}', 'D: Forze fresche, può cambiare la partita.'],
    ['G: Sostituzione, in campo {GIOCATORE}', 'D: Mossa dell\'allenatore, vediamo se paga.'],
  ],
  recupero: [
    ['G: Si va avanti ancora qualche minuto.', 'D: Minuti preziosi, Giuseppe. Può succedere di tutto.'],
    ['G: Siamo nel recupero!', 'D: Adesso conta solo la testa.'],
  ],
  intervallo_zero: [
    ['G: Fine primo tempo, ancora nessun gol. Davìd?', 'D: Tanto equilibrio, poche occasioni. Serve qualcosa di più nella ripresa.'],
  ],
  intervallo_vantaggio: [
    ['G: Squadre negli spogliatoi. Che primo tempo, Davìd!', 'D: Chi è sotto deve cambiare qualcosa, Giuseppe. Così non basta.'],
  ],
  intervallo: [
    ['G: Finisce il primo tempo. Ci vediamo tra poco.', 'D: Quindici minuti per sistemare le idee.'],
    ['G: Fischio di metà gara.', 'D: Partita apertissima, la ripresa sarà un\'altra storia.'],
  ],
  fine_pareggio: [
    ['G: Finisce qui! Un punto a testa.', 'D: Pareggio giusto, Giuseppe. Nessuno ha fatto abbastanza per vincerla.'],
  ],
  fine_misura: [
    ['G: [eccitato] Fischio finale! Vittoria sofferta!', 'D: Tre punti d\'oro, conquistati con i denti.'],
  ],
  fine_larga: [
    ['G: [entusiasta] È finita! Dominio totale!', 'D: Una prova di forza, Giuseppe. Non c\'è stata partita.'],
  ],
  fine: [
    ['G: Triplice fischio! Grazie a tutti, alla prossima!', 'D: [sorride] Alla prossima, Giuseppe. Buonanotte a tutti.'],
  ],
  fine_vince: [
    ['G: [urlando] Vince {SQUADRA!}', 'D: [ironico] E stanotte qualcuno dorme sereno. Qualcun altro riapre il mercato alle sette.'],
    ['G: [urlando] Vince {SQUADRA!}', 'D: Meritato, Giuseppe. Per chi ha perso: domani è un altro giorno. Peggiore, probabilmente.'],
  ],
  // le formazioni nell'intro: dopo la frase «{squadra} si presenta con il {modulo}» (FORMAZIONE_APERTURA)
  reparto_porta: [['G: In porta...'], ['G: Tra i pali...']],
  reparto_difesa: [['G: In difesa...'], ['G: Dietro...']],
  reparto_centrocampo: [['G: A centrocampo...'], ['G: In mezzo al campo...']],
  reparto_attacco: [['G: In attacco...'], ['G: Davanti...']],
  formazione_commento: [
    ['D: [ironico] Formazione interessante. Vediamo se l\'allenatore sa perché l\'ha scelta.'],
    ['D: Scelte chiare, Giuseppe. Vedremo se il campo darà ragione.'],
    ['D: [ironico] Undici giocatori, almeno quello è giusto.'],
  ],
  ospite: [['G: Di fronte, stasera, {SQUADRA}'], ['G: Dall\'altra parte {SQUADRA}']],
}

// per squadra di casa (S = squadra con articolo, STADIO = stadio): due presentazioni intere
export const PRESENTAZIONE = [
  ['G: [energico] Amici mieiiii, buonasera! Siamo a {STADIO}, casa di {S}! Al mio fianco, Davìd.',
   'D: [ironico] Buonasera Giuseppe. E buonasera a tutti quelli che ci seguono... che chiaramente hanno troppo tempo libero.'],
  ['G: [energico] Amici miei, che atmosfera stasera a {STADIO}! Gioca in casa {S}.',
   'D: Atmosfera, Giuseppe... diciamo che il pubblico è pronto. Più della squadra, spero.'],
]

// per squadra e modulo: frase intera
export const FORMAZIONE_APERTURA = 'G: [energico] Amici miei, {S} si presenta con il {MODULO}!'
export const MODULI = { '4-3-3': 'quattro tre tre', '4-4-2': 'quattro quattro due', '4-2-3-1': 'quattro due tre uno',
  '3-5-2': 'tre cinque due', '3-4-3': 'tre quattro tre', '5-3-2': 'cinque tre due', '4-2-4': 'quattro due quattro',
  '4-5-1': 'quattro cinque uno', '4-4-1-1': 'quattro quattro uno uno', '3-4-2-1': 'tre quattro due uno' }
