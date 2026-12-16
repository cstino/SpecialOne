export type League = {
  id: number
  // Il flag della season 2: tattiche (ruoli, linea, portiere libero...) attive nella simulazione.
  tattiche_attive?: boolean
  // Conferenze stampa post partita (prova in LegaBot).
  conferenze_stampa?: boolean
  // Season 4: il server gioca anche la partita azione per azione e la si puo' guardare in diretta (in prova)
  partita_live?: boolean
  // Lo stadio (Season 3): quarto ramo delle risorse, acceso da quando parte la nuova stagione della lega.
  stadio_attivo?: boolean
  // Osservatore (16/12/2026, docs/decisioni-osservatore.md): voce in Gestione, giudizi sul potenziale e ricerca svincolati.
  osservatore_attivo?: boolean
  // Contratti pluriennali con opzione +1 (diario Season 3 §12): attivi da questa stagione della lega in poi.
  contratti_pluriennali_dalla?: number
  nome: string
  admin_id: string
  codice_invito: string
  n_squadre: number
  n_gironi: number
  conferenze_attive?: boolean
  budget_iniziale: number
  budget_draft: number
  tetto_ingaggi: number
  reroll_draft: number
  slot_rosa: number
  portieri_minimi: number
  modalita_draft: '2_of_4' | 'by_role'
  campionati_attivi: string[]
  partite_per_squadra: number
  giornate_totali: number
  stato: 'setup' | 'draft' | 'stagione' | 'conclusa'
  stagione_corrente: number
  reveal_dalla_giornata: number
  fase_carriera: 'normale' | 'offseason' | 'sorteggio' | 'terminata'
  offseason_fine: string | null
  // Lega in archivio (13/12/2026: Serie F stagioni 1-3): solo da guardare.
  archiviata?: boolean
}

export type Team = {
  id: number
  // Umore del pubblico, 0-100 (prova in LegaBot): muove il bonus casa. Visibile a tutta la lega.
  pubblico?: number | null
  // La squadra rivale dichiarata (derby fisso), con la stagione in cui e' stata scelta: si cambia una volta a stagione.
  rivale_id?: number | null
  rivale_stagione?: number | null
  // Nome dello stadio (max 25 caratteri): mai vuoto, il database ne assegna uno di default.
  nome_stadio?: string | null
  // False finche' l'allenatore non ha confermato il nome (battesimo dello stadio al primo ingresso).
  nome_stadio_scelto?: boolean
  league_id: number
  // Le squadre PC arrivano dal database senza utente; il client le normalizza
  // a stringa vuota prima di usarle nei componenti che indicizzano per user id.
  user_id: string
  nome: string
  // 3 caratteri, unica nella lega, calcolata dal database (trigger teams_sigla).
  sigla: string
  stemma_url: string | null
  reroll_rimasti: number
  ordine_draft: number | null
  attiva: boolean
  controllata_da_pc: boolean
  entrata_stagione: number
  uscita_stagione: number | null
  // Quando la squadra e' entrata nella lega (la visita guidata parte da sola solo per le nuove).
  creata_il?: string
  // Title Playoff vinti, assegnati all'ingresso in off-season: una stella sullo stemma ciascuno.
  titoli_title?: number
  // Vincitore del Title Playoff piu' recente: cornice dorata sullo stemma.
  campione_in_carica?: boolean
}

// notifiche_scelta: quali notifiche ricevere in questa lega (21/10/2026)
export type Membership = Team & { league?: League; notifiche_scelta?: 'tutte' | 'calcio' | 'betone' }

export type Season = {
  id: number
  league_id: number
  numero: number
  stato: 'preparazione' | 'in_corso' | 'conclusa'
  data_inizio: string | null
  data_fine: string | null
  creata_il: string
  // Giornate di stagione REGOLARE, fissate alla creazione del calendario.
  // Da preferire sempre a league.giornate_totali, che e' una colonna generata
  // da squadre e gironi e cambia anche per le stagioni gia' concluse.
  giornate_totali: number | null
}

export type Transaction = {
  id: number
  league_id: number
  team_id: number
  tipo: string
  importo: number
  descrizione: string
  saldo_dopo: number
  creata_il: string
}

export type Fixture = {
  id: number
  season_id: number
  league_id: number
  giornata: number
  home_team_id: number
  away_team_id: number
  data_sim: string
  stato: 'programmata' | 'in_corso' | 'simulata' | 'annullata'
  campo_neutro: boolean
  // Valorizzati solo per le partite di Title/Draft Playoff (docs/decisioni-draft-picks.md §1).
  bracket_tie_id: number | null
  mano: 1 | 2 | null
}

export type RigoreTiro = { numero: number; lato: 'casa' | 'ospite'; tiratoreId: number | null; tiratore: string; segnato: boolean }

export type SceltaDraft = {
  id: number
  league_id: number
  team_origine_id: number
  team_proprietario_id: number
  stagione: number
  finestra: 'on' | 'off'
  posizione: number | null
  stato: 'futura' | 'determinata' | 'usata' | 'vuota'
  player_instance_id: number | null
}

export type Bracket = {
  id: number
  league_id: number
  season_id: number
  tipo: 'title' | 'draft'
  stato: 'in_corso' | 'concluso'
  vincitore_team_id: number | null
  finalista_team_id: number | null
  // 'conferenze' = formato B (Title Playoff + Draft Playoffs con play-in East/West), 21/10/2026
  formato?: 'classico' | 'conferenze'
}

export type BracketTie = {
  id: number
  bracket_id: number
  league_id: number
  turno: number
  posizione: number
  alta_team_id: number | null
  bassa_team_id: number | null
  alta_seed: number | null
  bassa_seed: number | null
  gara_secca: boolean
  vincitore_team_id: number | null
  stato: 'in_attesa' | 'in_corso' | 'concluso'
  // formato B: il quarto aspetta la vincente di questo play-in; conference delle due squadre ('est' / 'ovest')
  da_tie_id?: number | null
  // conference da 14: il quarto aspetta due vincenti, questa e' quella che fa da prima squadra
  da_tie_alta_id?: number | null
  conferenza_alta?: string | null
  conferenza_bassa?: string | null
  // play-in delle leghe da 20 (14/12/2026): primo turno in gara secca in casa della meglio classificata
  play_in?: boolean
}

export type Match = {
  id: number
  fixture_id: number
  league_id: number
  gol_home: number
  gol_away: number
  modulo_home: string
  modulo_away: string
  titolari_home: number[]
  titolari_away: number[]
  stats_squadra: {
    home: MatchTeamStats
    away: MatchTeamStats
  }
  blocchi: EventoPartita[]
  simulata_il: string
  // Parziale dei 90': valorizzato solo se si sono giocati i supplementari.
  gol_home_90: number | null
  gol_away_90: number | null
  rigori_home: number | null
  rigori_away: number | null
  rigori_serie: RigoreTiro[] | null
}

// Minuto e assist sono un'attribuzione della Edge Function: il motore decide
// gol e marcatori, non il singolo passaggio.
type EventoBase = {
  minuto: number
  blocco: number
  lato: 'casa' | 'ospite'
  team_id: number
}

export type EventoGol = EventoBase & {
  // Le partite giocate prima della cronaca estesa non hanno `tipo`: restano
  // gol legacy e devono continuare a comparire nel tabellino.
  tipo?: 'gol'
  marcatore: number
  assist: number | null
  // Gol da calcio piazzato: angolo_dx, angolo_sx, punizione_corta, punizione_lunga.
  piazzato?: string
}

export type EventoTiro = EventoBase & {
  tipo: 'tiro_parato' | 'tiro_fuori'
  giocatore: number
}

export type EventoSostituzione = EventoBase & {
  tipo: 'sostituzione'
  esce: number
  entra: number
  // Solo per i cambi dove il mister toglie chi gioca male (anche se e' fresco).
  motivo?: 'rendimento'
}

export type EventoInfortunio = EventoBase & {
  tipo: 'infortunio'
  esce: number
  entra: number
}

export type EventoCartellino = EventoBase & {
  tipo: 'cartellino'
  giocatore: number
  colore: 'giallo' | 'rosso_diretto' | 'doppio_giallo'
}

export type EventoPartita = EventoGol | EventoTiro | EventoSostituzione | EventoInfortunio | EventoCartellino

export function isEventoGol(evento: EventoPartita): evento is EventoGol {
  return evento.tipo === 'gol' || 'marcatore' in evento
}

export type MatchTeamStats = {
  possesso: number
  tiri: number
  inPorta: number
  passaggiT: number
  passaggiR: number
  passaggiPct: number
  contrasti: number
  dribbling: number
  gol: number
}

export type MatchPlayerStat = {
  id: number
  match_id: number
  league_id: number
  team_id: number
  player_instance_id: number
  minuti: number
  gol: number
  assist: number
  tiri: number
  tiri_porta: number
  passaggi_tentati: number
  passaggi_riusciti: number
  contrasti_vinti: number
  contrasti_persi: number
  dribbling: number
}

export type Standing = {
  season_id: number
  league_id: number
  team_id: number
  punti: number
  vittorie: number
  pareggi: number
  sconfitte: number
  gol_fatti: number
  gol_subiti: number
  differenza_reti: number
  giocate: number
  posizione: number | null
  // East/West: assegnata dal sorteggio a inizio stagione (null nelle leghe senza conferenze).
  conferenza?: 'est' | 'ovest' | null
}

export type RpcResult = {
  league_id: number
  team_id: number
  codice_invito: string
}

export type CrestChoice =
  | { type: 'preset'; value: string }
  | { type: 'upload'; file: File; previewUrl: string }
  | { type: 'existing'; value: string; previewUrl: string }
