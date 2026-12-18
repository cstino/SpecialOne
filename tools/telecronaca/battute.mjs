// Telecronaca a due voci: le battute di Giuseppe (G, voce Crux, telecronista) e Davìd (D, voce David, opinionista).
// Prima versione approvata il 18/12/2026 (docs/telecronaca-battute.md); seconda il 18/12/2026 col nuovo Davìd
// (lecchino del Dottor Cairo, querele tramite l'avvocato dottor Cinetto, quattro figli che lo hanno ridotto sul
// lastrico, la Serie F e' «la Disgraziata competizione»), le punzecchiate e la narrazione delle azioni
// (docs/telecronaca-battute-v2.md).
//
// Ogni scambio e' una lista di battute; ogni battuta e' "G: testo" o "D: testo". Tra [ ] le indicazioni di tono
// (non vengono lette). I segnaposto si montano in partita con i file a parte:
//   {GIOCATORE}  nome del giocatore, tono normale     {GIOCATORE!}  urlato     {GIOCATORE...}  sospeso
//   {SQUADRA}    squadra con l'articolo, Giuseppe     {SQUADRA!}    urlato
// Un segnaposto sta in fondo o in testa alla battuta: il testo diventa un file, il nome un altro.
// Regola (18/12/2026, committente): il nome non chiude mai una frase lasciata a meta' («Segna...», «Gol di...»):
// lo stacco si sente proprio li'. Il nome viene per primo, oppure da solo dopo una frase gia' finita.
// Le battute senza segnaposto sono un file intero.

export const SCAMBI = {
  inizio: [
    ['G: [energico] Si parte! Davìd, che partita ti aspetti stasera?', 'D: [sospira] Mi aspetto il bonifico, Giuseppe. La partita è un dettaglio.'],
    ['G: [energico] Fischio d\'inizio! Amici mieiiii, mettetevi comodi!', 'D: [ironico] Comodi, sì. Io dopo ho uno spettacolo a Rovigo, quindi vediamo di non andare ai supplementari.'],
    ['G: [energico] E si comincia! Occhi sul campo.', 'D: Comincia la Disgraziata competizione. Che Dio ce la mandi buona.'],
    ['G: Pallone al centro... si gioca!', 'D: Novanta minuti, Giuseppe. Pagati a gettone, ma li faccio tutti. Sono un professionista.'],
  ],
  // il gol: prima l'annuncio (uno a caso), poi a volte «Segna {SQUADRA!}», poi il commento di Davìd scelto per contesto
  gol_annuncio: [
    ['G: [urlando] GOOOL! GOOOL! {GIOCATORE!}'],
    ['G: [urlando] Amici mieiiii! GOOOL! {GIOCATORE!}'],
    ['G: [urlando] Beeehh, amico mioooo! GOOOL! {GIOCATORE!}'],
    ['G: [urlando] RETE! RETE! {GIOCATORE!}'],
  ],
  gol_squadra: [
    ['G: {SQUADRA!} [urlando] passa!'],
    ['G: {SQUADRA!} [urlando] in festa!'],
  ],
  gol_commento: [
    ['D: [entusiasta] Che freddezza! Questo gol lo dedico ai miei quattro figli, che stasera mangiano grazie a lui.'],
    ['D: [ride] Giuseppe, ti ho sentito fino a qui! E l\'otorino non te lo pago io, sia chiaro.'],
    ['D: Azione da manuale. Il Dottor Cairo l\'avrebbe già messa in prima pagina.'],
    ['D: Il difensore è arrivato tardi di un secondo. Come il mio compenso, del resto.'],
    ['D: Gol bellissimo. Peccato che la Disgraziata competizione non paghi i diritti d\'immagine.'],
    ['D: [compiaciuto] Questo è calcio vero. Altro che le lezioni di tennis di mia figlia: quaranta euro l\'ora!'],
    ['D: Movimento perfetto senza palla. Lo scriverei sul Corriere, se il Dottor Cairo mi rispondesse al telefono.'],
    ['D: [ironico] Adesso qualcuno a casa sta già scrivendo nel gruppo. Attenti a cosa scrivete: l\'avvocato dottor Cinetto legge tutto.'],
    ['D: Che conclusione! Imparabile. Come la retta del corso di danza.'],
    ['D: [ride] Applausi. Anche da Confindustria, immagino.'],
    ['D: Gol pesante, Giuseppe. Pesante come il mio mutuo.'],
    ['D: Pressione alta, recupero e gol. Semplice. Più semplice che pagare quattro corsi d\'inglese.'],
  ],
  gol_pareggio: [
    ['D: E siamo di nuovo in parità! Si riparte da zero. Come il mio conto in banca.'],
    ['D: [entusiasta] Riaperta! La Disgraziata competizione non finisce mai di stupire.'],
    ['D: Pareggio meritato, ci stavano provando da un pezzo.'],
    ['D: Tutto da rifare per chi era avanti. Benvenuti nel mio mondo.'],
  ],
  gol_rimonta: [
    ['D: [incredulo] Ribaltata! Giuseppe, l\'avevano data tutti per persa! Come me, del resto.'],
    ['D: Rimonta completata. Questa squadra non molla mai. Prendete esempio, figli miei.'],
    ['D: [entusiasta] Da sotto a sopra! Che carattere.'],
  ],
  gol_finale: [
    ['G: [urlando] All\'ultimo respiro!', 'D: Gol pesantissimo. Di quelli che valgono una stagione. E un rinnovo, spero.'],
    ['G: [urlando] Proprio adesso, nel finale!', 'D: Chi pensava che fosse finita si deve ricredere.'],
    ['G: [urlando] A tempo quasi scaduto!', 'D: [ride] E adesso voglio vedere chi ha il coraggio di guardare l\'orologio. Io sì: ho il treno per Bari alle undici.'],
  ],
  tiro: [ // l'attacco prima dell'esito, quando l'azione non e' stata raccontata
    ['G: {GIOCATORE...} [eccitato] tira!'],
    ['G: {GIOCATORE...} [eccitato] ci prova!'],
    ['G: {GIOCATORE...} calcia!'],
  ],
  parata: [
    ['G: [sorpreso] Parata! Che parata!', 'D: Riflessi incredibili. Intervento decisivo.'],
    ['G: Respinge il portiere!', 'D: Bravo a restare in piedi fino all\'ultimo. Io invece non ci resto più, economicamente.'],
    ['G: [eccitato] Si allunga... la prende!', 'D: Quella era già dentro. Miracolo.'],
    ['G: Blocca a terra il portiere.', 'D: Tiro centrale, compito facile. Anche mio figlio la prendeva. Quello del corso di tennis.'],
    ['G: [sorpreso] Ancora il portiere!', 'D: Sta tenendo in piedi la sua squadra da solo. Come me con la mia famiglia.'],
    ['G: Ci arriva in due tempi!', 'D: Un po\' di brivido, ma alla fine la tiene.'],
  ],
  palo: [
    ['G: [urlando] Palo! Clamoroso!', 'D: [sospira] Centimetri, Giuseppe. Solo centimetri.'],
    ['G: [urlando] Traversa!', 'D: Il pallone ha tremato sulla traversa. Io tremo quando arriva l\'estratto conto.'],
    ['G: [sorpreso] Colpisce il legno!', 'D: Il portiere era battuto. Fortuna, stavolta.'],
    ['G: [urlando] Palo pieno!', 'D: Chi va vicino così, di solito, la prossima la mette.'],
  ],
  fuori: [
    ['G: Fuori! Di poco.', 'D: Buona l\'idea, meno l\'esecuzione.'],
    ['G: Alto sopra la traversa.', 'D: Troppo di fretta. Aveva più tempo di quanto pensasse.'],
    ['G: [deluso] Largo!', 'D: Da lì poteva servire il compagno libero.'],
    ['G: Sul fondo.', 'D: Almeno ci prova. Serve coraggio. Lo stesso che serve a me per aprire la posta.'],
  ],
  giallo: [
    ['G: {GIOCATORE...} cartellino giallo.', 'D: Ammonizione giusta, entrata in ritardo.'],
    ['G: {GIOCATORE...} ammonito.', 'D: [serio] Adesso deve stare attento. Un altro intervento così e sono guai.'],
    ['G: {GIOCATORE...} finisce sul taccuino dell\'arbitro.', 'D: Fallo tattico, l\'ha fatto apposta. Io lo segnalerei all\'avvocato dottor Cinetto.'],
    ['G: {GIOCATORE...} giallo.', 'D: Proteste inutili, il giallo ci sta tutto.'],
  ],
  rosso: [
    ['G: [sorpreso] Rosso! Rosso! {GIOCATORE...}', 'G: è espulso!', 'D: [serio] Entrata pericolosa. Non si può, Giuseppe.'],
    ['G: {GIOCATORE...} [sorpreso] cartellino rosso!', 'D: Adesso è tutta in salita, in dieci uomini.'],
    ['G: [sorpreso] Rosso diretto! {GIOCATORE...}', 'G: fuori!', 'D: Espulsione sacrosanta. E se protesta, gli arriva la querela tramite l\'avvocato dottor Cinetto.'],
  ],
  rigore: [
    ['G: [eccitato] Rigore! L\'arbitro indica il dischetto!', 'D: Contatto netto, non ci sono dubbi.'],
    ['G: [sorpreso] Calcio di rigore!', 'D: Ingenuità grossa in area.'],
    ['G: Rigore!', 'D: Adesso serve sangue freddo.'],
  ],
  rigore_gol: [
    ['G: {GIOCATORE!} [urlando] non sbaglia! GOL!', 'D: Portiere da una parte, pallone dall\'altra.'],
    ['G: [urlando] GOL! Dal dischetto! {GIOCATORE!}', 'D: Rigore perfetto, angolato e forte.'],
  ],
  rigore_parato: [
    ['G: [urlando] Parato! Il portiere para il rigore!', 'D: [incredulo] Ha letto tutto! Questo vale come un gol.'],
    ['G: [urlando] Parato! Che cosa ha fatto il portiere!', 'D: Rigore calciato male, ma bravissimo il portiere.'],
  ],
  fuorigioco: [
    ['G: Bandierina alzata, fuorigioco.', 'D: Partito un attimo prima.'],
    ['G: Niente da fare, è in fuorigioco.', 'D: Questione di centimetri.'],
    ['G: Fuorigioco, si ferma tutto.', 'D: Deve aspettare il passaggio, ha fretta. Come i miei creditori.'],
  ],
  var: [
    ['G: [teso] Un momento... c\'è un controllo al VAR.', 'D: Restiamo tutti col fiato sospeso.'],
    ['G: L\'arbitro va a rivedere l\'azione.', 'D: Vediamo cosa decide.'],
    ['G: [teso] Il VAR sta controllando.', 'D: Nessuno esulta ancora.'],
  ],
  infortunio: [
    ['G: {GIOCATORE...} resta a terra.', 'D: [preoccupato] Speriamo non sia niente di grave.'],
    ['G: {GIOCATORE...} si tocca la coscia. Problema muscolare.', 'D: Sembra un problema serio. E qui la mutua non copre niente.'],
  ],
  cambio: [
    ['G: Cambio. {GIOCATORE...}', 'G: entra in campo.', 'D: Forze fresche, può cambiare la partita.'],
    ['G: {GIOCATORE...} entra in campo.', 'D: Mossa dell\'allenatore, vediamo se paga. Qualcuno che paga, finalmente.'],
  ],
  // commento tecnico di Davìd dopo un cambio (il nome dell'allenatore lo dice Giuseppe, frase per squadra)
  cambio_tecnico: [
    ['D: Cambio logico. Serve gamba in mezzo al campo, e lui l\'ha capito.'],
    ['D: [ironico] Cambio coraggioso. O disperato. Con questi allenatori la differenza è sottile.'],
    ['D: Mossa giusta, Giuseppe. Forze fresche e più equilibrio. Lo dico da tecnico.'],
    ['D: Non lo capisco, questo cambio. Toglie l\'unico che stava giocando.'],
    ['D: Cambio per gestire. Si accontenta, e la Disgraziata competizione premia chi si accontenta.'],
  ],
  espulsione_allenatore: [
    ['D: [sbotta] Giusto così. In panchina ci vuole educazione, maledetto idiota.'],
    ['D: [ironico] Un uomo di carattere, Giuseppe. Peccato che il carattere non faccia gol.'],
    ['D: Se lo facesse in Confindustria, lo accompagnerebbero alla porta. E infatti.'],
  ],
  recupero: [
    ['G: Si va avanti ancora qualche minuto.', 'D: Minuti preziosi. Può succedere di tutto.'],
    ['G: Siamo nel recupero!', 'D: Adesso conta solo la testa.'],
  ],
  intervallo_zero: [
    ['G: Fine primo tempo, ancora nessun gol. Davìd?', 'D: Tanto equilibrio, poche occasioni. Io intanto vado a vendere due copie del mio libro al bar.'],
  ],
  intervallo_vantaggio: [
    ['G: Squadre negli spogliatoi. Che primo tempo, Davìd!', 'D: Chi è sotto deve cambiare qualcosa. Così non basta.'],
  ],
  intervallo: [
    ['G: Finisce il primo tempo. Ci vediamo tra poco.', 'D: Quindici minuti per sistemare le idee. E per chiamare la banca.'],
    ['G: Fischio di metà gara.', 'D: Partita apertissima. La ripresa sarà un\'altra storia.'],
  ],
  fine_pareggio: [
    ['G: Finisce qui! Un punto a testa.', 'D: Pareggio giusto. Nessuno ha fatto abbastanza per vincerla. Io invece devo correre: spettacolo a Bari.'],
  ],
  fine_misura: [
    ['G: [eccitato] Fischio finale! Vittoria sofferta!', 'D: Tre punti d\'oro, conquistati con i denti.'],
  ],
  fine_larga: [
    ['G: [entusiasta] È finita! Dominio totale!', 'D: Una prova di forza. Non c\'è stata partita.'],
  ],
  fine: [
    ['G: Triplice fischio! Grazie a tutti, alla prossima!', 'D: [sorride] Alla prossima, Giuseppe. Buonanotte a tutti. E ricordate: Disgraziata competizione.'],
  ],
  fine_vince: [
    ['G: {SQUADRA!} [urlando] vince la partita!', 'D: [ironico] E stanotte qualcuno dorme sereno. Qualcun altro riapre il mercato alle sette.'],
    ['G: [urlando] È finita! {SQUADRA!}', 'G: [urlando] porta a casa i tre punti!', 'D: Meritato. Per chi ha perso: domani è un altro giorno. Peggiore, probabilmente.'],
  ],
  // le formazioni nell'intro: dopo la frase «{squadra} si presenta con il {modulo}» (FORMAZIONE_APERTURA)
  reparto_porta: [['G: In porta...'], ['G: Tra i pali...']],
  reparto_difesa: [['G: In difesa...'], ['G: Dietro...']],
  reparto_centrocampo: [['G: A centrocampo...'], ['G: In mezzo al campo...']],
  reparto_attacco: [['G: In attacco...'], ['G: Davanti...']],
  formazione_commento: [
    ['D: [ironico] Formazione interessante. Vediamo se l\'allenatore sa perché l\'ha scelta.'],
    ['D: Scelte chiare. Vedremo se il campo darà ragione.'],
    ['D: [ironico] Undici giocatori. Almeno quello è giusto.'],
  ],
  ospite: [['G: {SQUADRA} gli avversari di stasera.'], ['G: {SQUADRA} dall\'altra parte.']],

  // le punzecchiate: Giuseppe lo prende in giro, Davìd lo manda a quel paese (al massimo due a partita)
  punzecchiata: [
    ['G: Davìd, il Dottor Cairo ti ha poi risposto al telefono?', 'D: [irritato] Vaffanculo, Giuseppe. Ne parliamo con l\'avvocato dottor Cinetto.'],
    ['G: Davìd, come va il corso di danza dei bambini?', 'D: [sospira] Duecento euro al mese. Vaffanculo, Giuseppe.'],
    ['G: [ride] Davìd, stasera la cena la offro io!', 'D: Non si scherza su queste cose. Vaffanculo.'],
    ['G: Davìd, ti vedo elegante stasera. Giacca nuova?', 'D: Prestata. Come tutto, ormai. Vaffanculo, Giuseppe.'],
    ['G: Davìd, dicono che Confindustria ti stia cercando...', 'D: [speranzoso] Davvero? ... No, mi stai prendendo in giro. Vaffanculo.'],
    ['G: Davìd, quante date hai questo mese? Rovigo, Bari...', 'D: Undici. E tutte in seconda classe. Vaffanculo, Giuseppe.'],
  ],

  // gli insulti di Davìd (committente, 18/12/2026): «ammasso di merda», «stronzo galleggiante», «maledetto idiota»,
  // ai giocatori dopo un errore e agli allenatori dopo un cambio. Ogni tanto, non sempre.
  insulto_errore: [
    ['D: [sbotta] Maledetto idiota! L\'aveva lì, Giuseppe, l\'aveva lì!'],
    ['D: Ammasso di merda. Scusate, ma ci vuole.'],
    ['D: [disgustato] Stronzo galleggiante. Non ho altre parole.'],
  ],
  insulto_rosso: [
    ['D: Espulso, e giustamente. Maledetto idiota.'],
    ['D: [sbotta] Un ammasso di merda in mezzo al campo. Fuori!'],
  ],
  insulto_rigore: [
    ['D: [sbotta] Sbagliare un rigore così. Stronzo galleggiante!'],
    ['D: Maledetto idiota. Quattro figli ho, e mi tocca vedere questo.'],
  ],
  insulto_allenatore: [
    ['D: L\'allenatore cambia. Troppo tardi, maledetto idiota.'],
    ['D: [ironico] Questo allenatore è un ammasso di merda, Giuseppe. Lo dico con stima.'],
    ['D: Ma chi l\'ha messo in panchina, questo stronzo galleggiante?'],
  ],
  // Israele (committente, 18/12/2026): Davìd, ebreo, fa le sue sviolinate a Israele. Al massimo una volta a partita,
  // in un momento a caso fra VAR, intervallo, punzecchiata e (raramente) gol.
  sviolinata_var: [
    ['D: Il VAR, Giuseppe. Tecnologia, trasparenza. Roba da Israele, che in queste cose è avanti anni luce.'],
    ['D: La tecnologia al servizio della giustizia. In Israele lo fanno da vent\'anni, e infatti è una [scandendo] GRANDE DEMOCRAZIA.'],
    ['D: Fiducia nelle istituzioni, Giuseppe. Come in Israele, l\'unica vera democrazia del Medio Oriente.'],
  ],
  sviolinata_intervallo: [
    ['G: Fine primo tempo. Davìd, un pensiero?', 'D: Un saluto affettuoso ai miei amici in Israele. Un Paese straordinario, Giuseppe. Poi parliamo di calcio.'],
    ['G: Intervallo. Davìd, a cosa pensi?', 'D: [sognante] Penso a Tel Aviv, Giuseppe. Il mare, le start-up, la libertà. Qui invece la Disgraziata competizione.'],
    ['G: Squadre negli spogliatoi. Davìd?', 'D: A questa squadra servirebbe un po\' di organizzazione israeliana. Efficienza, innovazione, merito.'],
  ],
  sviolinata_punzecchiata: [
    ['G: Davìd, e Israele come sta?', 'D: Benissimo, grazie. Una [scandendo] GRANDE DEMOCRAZIA, Giuseppe. Vaffanculo.'],
    ['G: Davìd, quest\'estate di nuovo a Tel Aviv?', 'D: Ovviamente. La città più viva del Mediterraneo. Tu resta pure a Rovigo. Vaffanculo.'],
    ['G: Davìd, ma non ti stanchi mai di parlare di Israele?', 'D: Mai, Giuseppe. Un Paese che ha fatto fiorire il deserto. Tu non fai fiorire neanche una piantina. Vaffanculo.'],
  ],
  sviolinata_gol: [
    ['D: Un gol pieno di inventiva. Sembra una start-up di Tel Aviv.'],
    ['D: Che genialità. Questo ragazzo in Israele lo avrebbero già fatto ministro dell\'innovazione.'],
  ],

  // le sviolinate economiche (committente, 18/12/2026): dopo «il Dottor...» Davìd si commuove, con la voce rotta e
  // quasi piangendo (per finta), e paragona il giocatore a un sistema economico o finanziario europeo. Ogni tanto.
  commozione: [
    ['D: [con la voce rotta, quasi piangendo] Mi commuove. Sì, Giuseppe, fammelo dire... è proprio come il Bund tedesco. Meraviglioso.'],
    ['D: [commosso, con la voce rotta] Scusate, mi emoziono... è la Bundesbank fatta persona. Solida. Meravigliosa.'],
    ['D: [quasi piangendo] Fammelo dire, Giuseppe... è la BCE di questa squadra. Quando tocca palla lui, i mercati respirano.'],
    ['D: [con la voce che trema] Guardatelo... ha la disciplina fiscale dei Paesi Bassi. Io... io non ce la faccio.'],
    ['D: [commosso] È il franco svizzero. Tutto crolla, e lui resta lì. Bellissimo... bellissimo.'],
    ['D: [con la voce rotta] È il Lussemburgo del calcio, Giuseppe. Piccolo, ma che capitali... mi viene da piangere.'],
    ['D: [quasi piangendo] Fammelo dire... è un sistema scandinavo. Welfare, efficienza, bellezza. Scusate.'],
    ['D: [commosso, con la voce rotta] Elegante come la Borsa di Francoforte in un giorno di rialzo. Meraviglioso, Giuseppe... meraviglioso.'],
  ],
  commozione_errore: [
    ['D: [con la voce rotta] È come un BTP italiano. Ti fa soffrire, Giuseppe... ma io lo amo lo stesso.'],
    ['D: [quasi piangendo] È lo spread. Sale, scende... e mi spezza il cuore.'],
    ['D: [commosso] È la Grecia del duemiladieci. Ma anche la Grecia si è rialzata, Giuseppe... anche lui ce la farà.'],
  ],

  // Giuseppe se la ride dopo le sviolinate di Davìd (committente, 18/12/2026), e a volte Davìd gli risponde
  risata2: [
    ['G: [ride] Davìd, ma non dire cazzate! Ahah.'],
    ['G: [ride] Ma che stai dicendo, Davìd? Ahah.'],
    ['G: [ride] Davìd, ma ti pagano per dire queste cose?'],
    ['G: [ride] Ma basta, Davìd, basta!'],
  ],
  risposta_risata: [
    ['D: Ridi, ridi. Intanto io ho quattro figli da mantenere.'],
    ['D: [irritato] Vaffanculo, Giuseppe.'],
    ['D: Ridi pure. Ne parliamo con l\'avvocato dottor Cinetto.'],
  ],

  // le chiacchiere (committente, 18/12/2026): scambi brevi nei momenti tranquilli della partita, sul piu' e sul meno,
  // curiosita' di calcio vere, la vita disgraziata di Davìd. Al massimo cinque a partita; ogni evento le interrompe.
  chiacchiera: [
    ['G: Davìd, ma tu la Serie F la segui anche quando non lavori?', 'D: Giuseppe, io la Disgraziata competizione la seguo per contratto. Per piacere, mai.', 'G: [ride] Beeehh, almeno sei sincero!'],
    ['D: Sai che stamattina mio figlio mi ha chiesto i soldi per un altro corso? Di scherma, stavolta.', 'G: E tu?', 'D: Gli ho detto di fare il telecronista, come papà. Così impara la povertà.'],
    ['G: Curiosità, amici: lo sapete che i primi palloni da calcio erano fatti con vesciche di maiale?', 'D: Come certi difensori di stasera, Giuseppe.'],
    ['G: Davìd, che tempo fa a Rovigo?', 'D: Non lo so, ci vado solo per gli spettacoli. Pagano poco, ma pagano.'],
    ['D: Giuseppe, posso dire una cosa? Questa partita la vince chi ha il centrocampo.', 'G: E chi ce l\'ha il centrocampo?', 'D: Nessuno. Per questo non la sta vincendo nessuno.'],
    ['G: Amici, lo sapete che il fuorigioco esiste dal milleottocentosessantatré?', 'D: E ancora qualcuno qui non l\'ha capito.'],
    ['D: Ho un aneddoto sul Dottor Cairo.', 'G: Vai, Davìd!', 'D: No, meglio di no. L\'avvocato dottor Cinetto me l\'ha sconsigliato.'],
    ['G: Davìd, ma quanto ti pagano per questa telecronaca?', 'D: Giuseppe, sono domande che non si fanno.', 'G: Quindi niente.', 'D: Quasi niente. Vaffanculo.'],
    ['G: Curiosità: il gol più veloce della storia è arrivato dopo due secondi e qualcosa.', 'D: Qui invece c\'è gente che in novanta minuti non ha ancora toccato palla.'],
    ['D: Giuseppe, ti confesso una cosa. A volte sogno di commentare la Champions League.', 'G: E invece?', 'D: E invece mi sveglio. E c\'è la Disgraziata competizione.'],
    ['G: Amici mieiiii, che atmosfera stasera!', 'D: Atmosfera... ci sono tre persone in tribuna, Giuseppe. Una è mia moglie, e mi sta chiedendo i soldi della retta.'],
    ['G: Davìd, il tuo prossimo spettacolo dov\'è?', 'D: Bari. Poi Foggia, poi Campobasso. Una tournée internazionale.', 'G: [ride] Internazionale?', 'D: Il Molise per me è estero, Giuseppe.'],
    ['G: Curiosità: il calcio moderno è nato in Inghilterra, nel milleottocentosessantatré, in una taverna di Londra.', 'D: Ecco. Anche questa lega sembra nata in una taverna.'],
    ['D: Giuseppe, guarda quel terzino. Ha la postura di un dirigente di Confindustria.', 'G: Cioè?', 'D: Fermo, elegante, e non fa niente. Lo stimo.'],
    ['G: Davìd, ma i tuoi figli guardano la partita?', 'D: No, stasera hanno inglese, tennis, danza e scherma. In contemporanea.', 'G: E come fanno?', 'D: Non lo so. Ma pago tutto io.'],
    ['G: Amici, curiosità: lo sapete che un calciatore corre in media dieci, undici chilometri a partita?', 'D: Qui siamo a undici in tutta la squadra, Giuseppe. Sommati.'],
    ['D: Giuseppe, un pensiero per i nostri ascoltatori.', 'G: Prego.', 'D: Andate a dormire. Davvero. Avete un lavoro, domani.'],
    ['G: Davìd, lo sai che ci ascoltano anche dalla Svizzera?', 'D: [commosso] La Svizzera... il franco svizzero... scusate, mi emoziono.', 'G: [ride] Ma basta, Davìd!'],
    ['G: Curiosità: la prima partita trasmessa in televisione in Italia è del millenovecentocinquanta.', 'D: E settantasei anni dopo siamo arrivati a questo. Il progresso, Giuseppe.'],
    ['D: Giuseppe, che ne dici se nell\'intervallo facciamo una colletta per me?', 'G: Davìd, ma sei in diretta!', 'D: Appunto. Più gente sente, meglio è.'],
  ],

  // la narrazione delle azioni (solo nelle occasioni): pezzi corti di Giuseppe da attaccare ai nomi.
  // az_nome: si dice prima il nome di chi ha palla, poi questi pezzi e il nome di chi riceve.
  // chi riceve si nomina da solo, sospeso («Tonali...»): la catena di nomi e' il modo dei telecronisti veri
  az_passa: [['G: {GIOCATORE...}']],
  az_filtrante: [['G: [eccitato] palla filtrante! {GIOCATORE...}'], ['G: [eccitato] in profondità! {GIOCATORE...}']],
  az_lancio: [['G: lancio lungo! {GIOCATORE...}']],
  az_dribbling: [['G: {GIOCATORE...} [eccitato] salta l\'uomo!'], ['G: {GIOCATORE...} [eccitato] va via!'], ['G: {GIOCATORE...} [eccitato] che finta!']],
  az_fascia: [['G: va via sulla fascia...'], ['G: se ne va sull\'esterno...']],
  az_cross: [['G: la mette in mezzo...'], ['G: {GIOCATORE...} cross!'], ['G: palla in area...']],
  az_testa: [['G: [urlando] IL COLPO DI TESTA! {GIOCATORE!}'], ['G: [urlando] DI TESTA! {GIOCATORE!}']],
  az_tiro: [['G: {GIOCATORE!} [urlando] TIRA!'], ['G: [urlando] IL TIRO! {GIOCATORE!}']],
  az_lontano: [['G: [urlando] CI PROVA DA FUORI! {GIOCATORE!}'], ['G: {GIOCATORE!} [urlando] DALLA DISTANZA!']],
  az_volo: [['G: [urlando] AL VOLO! {GIOCATORE!}']],
  az_fuori: [['G: [urlando] FUORI DI NULLA!'], ['G: [urlando] ALTO!'], ['G: [urlando] LARGO DI POCO!']],
  az_parata: [['G: [urlando] PARATA!'], ['G: [urlando] RESPINGE IL PORTIERE!']],
  az_palo: [['G: [urlando] PALO!'], ['G: [urlando] TRAVERSA!']],
  az_murato: [['G: [urlando] MURATO!'], ['G: [urlando] RESPINTO DALLA DIFESA!']],
}

// per squadra di casa (S = squadra con articolo, STADIO = stadio): due presentazioni intere
export const PRESENTAZIONE = [
  ['G: [energico] Amici mieiiii, buonasera! Siamo a {STADIO}, casa di {S}! Al mio fianco, Davìd.',
   'D: [ironico] Buonasera Giuseppe. E buonasera a tutti quelli che ci seguono... che chiaramente hanno troppo tempo libero.'],
  ['G: [energico] Amici miei, che atmosfera stasera a {STADIO}! Gioca in casa {S}.',
   'D: [sospira] Buonasera a tutti. Benvenuti alla Disgraziata competizione. Io sono qui per i miei quattro figli, ricordatevelo.'],
]

// per squadra (S = squadra con articolo): Davìd sugli infortuni, frase intera (committente, 18/12/2026)
export const INFORTUNIO_SQUADRA = [
  'D: [drammatico] È una notizia drammatica, terribile, per {S}.',
  'D: [con la voce rotta] Una notizia drammatica. Terribile. Per {S}, e per tutti noi.',
]

// per squadra (A = come si chiama l'allenatore, tools/telecronaca/allenatori.json): Giuseppe sui cambi e sulle
// espulsioni degli allenatori, frase intera (committente, 18/12/2026)
export const ALLENATORE_CAMBIO = ['G: Si muove {A}: cambio.', 'G: {A} mette mano alla panchina.', 'G: Cambio deciso da {A}.']
export const ALLENATORE_ESPULSO = ['G: [urlando] Espulso {A}! L\'arbitro lo manda negli spogliatoi!', 'G: [concitato] {A} cacciato dall\'arbitro! Fuori!']

// per squadra e modulo: frase intera
export const FORMAZIONE_APERTURA = 'G: [energico] Amici miei, {S} si presenta con il {MODULO}!'
export const MODULI = { '4-3-3': 'quattro tre tre', '4-4-2': 'quattro quattro due', '4-2-3-1': 'quattro due tre uno',
  '3-5-2': 'tre cinque due', '3-4-3': 'tre quattro tre', '5-3-2': 'cinque tre due', '4-2-4': 'quattro due quattro',
  '4-5-1': 'quattro cinque uno', '4-4-1-1': 'quattro quattro uno uno', '3-4-2-1': 'tre quattro due uno' }
