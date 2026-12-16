import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { etichettaMorale } from './FaccinaMorale'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from 'recharts'
import { PopupSpiegazione } from './PopupSpiegazione'
import { Progress } from './ui/progress'
import { Icona } from './Icona'
import { AzioneScheda, AzioniOfferta, BarraSoddisfazione, richiestaContratto } from './Trattativa'
import type { FaseSquadra } from '../lib/faseSquadra'
import { fasciaVoto, formatoVoto } from '../lib/voti'
import { idoneitaRuolo, PROFILI_RUOLI, RUOLI_SLOT, segnoIdoneita } from '../lib/tattica'
import { RUOLO_LABEL } from '../lib/ruoliTattici'
import { nomeSuDueRighe } from '../lib/nomi'
import { GRADINI_MINUTAGGIO, nomeConSoglia, percentuale as percentualeMinuti, statoMinuti, type GradinoMinutaggio } from '../lib/minutaggio'
import { ruoloIt, ruoliIt, ruoloEsteso } from '../lib/ruoli'
import { NOME_OPZIONE, testoOpzione, type OpzioneContratto } from '../lib/contratti'
import { GIUDIZIO_LABEL, useGiudizioOsservatore } from '../lib/osservatore'

export type StatsStagione = {
  presenze: number
  minuti: number
  gol: number
  assist: number
  porteInviolate: number
  tiri: number
  tiriPorta: number
  passaggiTentati: number
  passaggiRiusciti: number
  contrastiVinti: number
  dribbling: number
  // Pagelle (registro tattico, punto 31): media dei voti della stagione,
  // quante volte migliore in campo, gli ultimi voti dal piu' recente.
  mediaVoto: number | null
  migliore: number
  ultimiVoti: number[]
}

export type DatiScheda = {
  nome: string
  /** Nome completo dal dataset (long_name), se c'e': si mostra piccolo sopra il cognome. */
  nomeEsteso?: string | null
  club?: string | null
  nazionalita?: string | null
  posizioni: string[]
  overall: number
  eta: number
  piede?: string | null
  altezza?: number | null
  condizione?: number
  infortunatoFinoA?: number
  squalificatoFinoA?: number
  /** Ingaggio annuo in euro (design §5.1: la scala e' annuale). */
  ingaggio?: number
  /** Ultima stagione coperta dal contratto, con la stagione in corso per il confronto. */
  contrattoScadenza?: number
  /** Opzione +1 del contratto (contratti pluriennali). */
  opzioneContratto?: OpzioneContratto | null
  stagioneCorrente?: number
  /** Ha annunciato il ritiro a inizio stagione: gioca ancora, ma non e' cedibile. */
  ritiroAnnunciato?: boolean
  /** Numero di maglia (Season 4, docs/decisioni-lootone.md §10). */
  numeroMaglia?: number | null
  /** Morale 0-100 (design §11), ricalcolato a ogni quarto di stagione. */
  morale?: number
  /** Mentalita': i tre rami sommano sempre 100, dicono cosa viene prima. */
  mentalita?: { bandiera: number; economia: number; vittorie: number }
  /** Minutaggio promesso (docs/decisioni-minutaggio.md): gradino, se trattato al rinnovo, richiamo e cessione. */
  minutaggio?: { gradino: GradinoMinutaggio; trattato: boolean; richiamo: boolean; cessione: boolean; richiesto?: GradinoMinutaggio | null; minutiPct?: number | null }
  /** Per chi non e' in rosa (mercato): il minutaggio che chiede per firmare. */
  minutaggioRichiesto?: GradinoMinutaggio | null
  attributi: Record<string, number | null>
}


/** Proposta di rinnovo a stagione in corso, come la restituisce la RPC. */
// «lo spazio di un titolare fisso / un turnover / uno sporadico / una promessa futura»
const ARTICOLO_GRADINO: Record<GradinoMinutaggio, string> = { titolare: 'un', turnover: 'un', sporadico: 'uno', promessa: 'una' }

export type PropostaRinnovo = {
  /** Mentalita' e morale del giocatore (public.proposta_rinnovo): si mostrano nella trattativa. */
  mentalita?: { bandiera: number; economia: number; vittorie: number }
  morale?: number
  richiesta: number
  durata: number
  ingaggio_attuale: number
  nuova_scadenza: number
  tentativi_usati: number
  tentativi_totali: number
  trattativa_chiusa: boolean
  gia_rinnovato: boolean
  /** Minutaggio: assente nelle leghe senza tattiche. */
  gradino_attuale?: GradinoMinutaggio | null
  gradino_richiesto?: GradinoMinutaggio | null
  gradino_trattato?: boolean
  gradini?: { chiave: GradinoMinutaggio; richiesta: number; rifiuto: string | null }[] | null
  /** Contratti pluriennali (diario Season 3 §12): assenti o false finche' la lega non li ha. */
  stagione_corrente?: number
  pluriennali?: boolean
  solo_un_anno?: boolean
  /** Quanto si sposta la richiesta per ogni durata (1-3) e opzione. */
  moltiplicatori?: { durata: number; opzione: OpzioneContratto | null; moltiplicatore: number }[] | null
  /** Nessun ingaggio oltre questo (private.ingaggio_massimo). */
  ingaggio_massimo?: number
}

/** Risposta del giocatore a un'offerta: mai la cifra esatta, solo quanto si è lontani. */
export type EsitoRinnovo = {
  esito: 'accettato' | 'rifiutato' | 'chiusa' | 'gradino_rifiutato' | 'durata_rifiutata'
  messaggio: string
  /** Perche' ha rifiutato il gradino (solo con esito gradino_rifiutato). */
  motivo?: string
  minutaggio?: GradinoMinutaggio
  tentativi_usati: number
  contratto_scadenza?: number
  ingaggio?: number
  durata?: number
  opzione?: OpzioneContratto | null
}

/** Allenamento (cambio ruolo o specializzazione) in corso: stessa forma per entrambi i rami. */
type AllenamentoInCorso = { etichettaPrima: string | null; etichettaDopo: string; avviatoGiornata: number; completaGiornata: number }

type Props = {
  /** Colore della scheda: la fase della squadra di chi la guarda (default: stagione regolare). */
  fase?: FaseSquadra
  /** La lega simula con le tattiche della season 2 (portiere libero compreso). */
  tatticheAttive?: boolean
  /** Solo per il popup di spiegazione della pagina Training (hint_visti). */
  userId?: string
  giocatore: DatiScheda
  /** Osservatore (16/12/2026): lega e giocatore per chiedere il giudizio sul potenziale. Senza, la riga non c'e'. */
  osservatore?: { leagueId: number; playerId: number }
  fotoUrl?: string
  stagione?: StatsStagione
  /** Cambio del numero di maglia, solo sulla propria squadra: i numeri gia' presi (con chi li ha) e la chiamata al server,
   *  che se il numero e' occupato fa lo scambio e dice con chi. */
  maglia?: {
    occupati: { numero: number; nome: string }[]
    onScegli: (numero: number) => Promise<{ numero: number; scambio: { nome: string; numero: number | null } | null }>
  }
  /** Fascia di capitano (prova in LegaBot): i quattro requisiti, e la nomina con il suo costo. */
  capitano?: {
    requisiti: { bandiera: boolean; esperienza: boolean; anzianita: boolean; titolare: boolean; punti: number }
    effettivo: boolean
    designato: boolean
    /** Chi perderebbe la fascia nominando questo giocatore, se c'e' un capitano designato. */
    exCapitano: string | null
    inCorso?: boolean
    errore?: string | null
    onNomina: () => void
  }
  azionePericolosa?: {
    etichetta: string
    descrizione: string
    inCorso?: boolean
    errore?: string | null
    onConferma: () => void
  }
  rinnovo?: {
    nomeAllenatore?: string | null
    /** Legge la proposta dal server: e' il giocatore a fare la prima cifra. */
    onCarica: () => Promise<PropostaRinnovo>
    /** Manda una controproposta. La soglia la valuta il server, mai il browser. Durata 1 finche' la lega non ha i pluriennali. */
    onOffri: (ingaggio: number, minutaggio: GradinoMinutaggio | null, durata: number, opzione: OpzioneContratto | null) => Promise<EsitoRinnovo>
    /** Se valorizzato, il bottone e' disabilitato e questo e' il motivo. */
    bloccato?: string
  }
  /** Opzione a favore della squadra all'ultima stagione: l'allenatore la esercita o ci rinuncia. */
  opzioneSquadra?: {
    scadenza: number
    ingaggio: number
    onDecidi: (esercita: boolean) => Promise<string>
  }
  listaMercato?: {
    inLista: boolean
    onCambia: (valore: boolean) => Promise<void>
  }
  /** Giocatore di un'altra squadra: porta al mercato scambi con lui gia' selezionato. */
  proponiScambio?: { onClick: () => void }
  /** Prestiti (Season 3): club = dove gioca adesso (null se e' in rosa); bloccato = perche' non puo' partire. */
  prestito?: {
    club: { nome: string; logo: string } | null
    allenamento?: string | null
    bloccato?: string
    rimasti: number
    onManda: () => Promise<void>
    onRichiama: () => Promise<void>
  }
  cambioRuolo?: {
    /** pronto: il training e' finito e il cambio aspetta la conferma dell'allenatore. */
    inCorso: { ruoloPrecedente: string; ruoloTarget: string; avviatoGiornata: number; completaGiornata: number; pronto?: boolean } | null
    /** Conferma il cambio a training finito: il giocatore prende il ruolo e gli attributi si trasformano. Torna gli spostamenti. */
    onConferma?: () => Promise<Record<string, number>>
    /** Giornata di riferimento per il conto alla rovescia: solo indicativa, il server decide davvero. */
    prossimaGiornata: number | null
    onCaricaTarget: () => Promise<string[]>
    onAvvia: (ruoloTarget: string) => Promise<void>
    onAnnulla: () => Promise<void>
  }
  specializzazione?: {
    /** Etichetta della specializzazione gia' attiva, se nessun allenamento e' in corso. */
    attiva: string | null
    inCorso: { specializzazionePrecedente: string | null; specializzazioneTarget: string; avviatoGiornata: number; completaGiornata: number } | null
    prossimaGiornata: number | null
    /** crescita: [attributo, % di crescita in piu' o in meno], dal piu' spinto. Tutte le abilita'. */
    onCaricaOpzioni: () => Promise<Array<{ chiave: string; etichetta: string; attivo: boolean; crescita: Array<[string, number]> }>>
    onAvvia: (specializzazione: string) => Promise<void>
    onAnnulla: () => Promise<void>
  }
  onClose: () => void
}

// I 6 valori del radar, stessa forma delle card FIFA/FM: pace/shooting/
// passing/dribbling/defending/physic sono i macro-voti gia' importati,
// composti a loro volta dai sotto-attributi qui sotto.
const MACRO_RADAR: Array<[string, string]> = [
  ['pace', 'RIT'], ['shooting', 'TIR'], ['passing', 'PAS'], ['dribbling_generale', 'DRI'], ['defending', 'DIF'], ['physic', 'FIS'],
]

// Tutti i sotto-attributi importati (normalizza.py, 2 settembre 2026),
// raggruppati per macro-categoria. "Portiere" compare solo per chi gioca
// GK: gli altri hanno comunque un valore (bassa media FC26), ma mostrarlo
// sarebbe solo rumore.
type Attributo = { chiave: string; etichetta: string }
type GruppoAttributi = { titolo: string; soloGk?: boolean; voci: Attributo[] }

const GRUPPI_ATTRIBUTI: GruppoAttributi[] = [
  { titolo: 'Ritmo', voci: [
    { chiave: 'movement_acceleration', etichetta: 'Accelerazione' },
    { chiave: 'movement_sprint_speed', etichetta: 'Velocità di scatto' },
  ] },
  { titolo: 'Tiro', voci: [
    { chiave: 'finishing', etichetta: 'Finalizzazione' },
    { chiave: 'power_shot_power', etichetta: 'Potenza di tiro' },
    { chiave: 'power_long_shots', etichetta: 'Tiri da lontano' },
    { chiave: 'attacking_volleys', etichetta: 'Volée' },
    { chiave: 'mentality_penalties', etichetta: 'Rigori' },
    { chiave: 'mentality_positioning', etichetta: 'Attacco alla porta' },
  ] },
  { titolo: 'Passaggio', voci: [
    { chiave: 'short_passing', etichetta: 'Passaggi corti' },
    { chiave: 'skill_long_passing', etichetta: 'Passaggi lunghi' },
    { chiave: 'attacking_crossing', etichetta: 'Cross' },
    { chiave: 'skill_curve', etichetta: 'Effetto' },
    { chiave: 'skill_fk_accuracy', etichetta: 'Punizioni' },
    { chiave: 'mentality_vision', etichetta: 'Visione di gioco' },
  ] },
  { titolo: 'Dribbling', voci: [
    { chiave: 'dribbling', etichetta: 'Dribbling' },
    { chiave: 'skill_ball_control', etichetta: 'Controllo palla' },
    { chiave: 'movement_agility', etichetta: 'Agilità' },
    { chiave: 'movement_balance', etichetta: 'Equilibrio' },
    { chiave: 'movement_reactions', etichetta: 'Reattività' },
    { chiave: 'mentality_composure', etichetta: 'Compostezza' },
  ] },
  { titolo: 'Difesa', voci: [
    { chiave: 'standing_tackle', etichetta: 'Contrasti' },
    { chiave: 'defending_sliding_tackle', etichetta: 'Scivolate' },
    { chiave: 'defending_marking_awareness', etichetta: 'Marcatura' },
    { chiave: 'mentality_interceptions', etichetta: 'Intercetti' },
    { chiave: 'mentality_aggression', etichetta: 'Aggressività' },
  ] },
  { titolo: 'Fisico', voci: [
    { chiave: 'stamina', etichetta: 'Resistenza' },
    { chiave: 'power_strength', etichetta: 'Forza' },
    { chiave: 'power_jumping', etichetta: 'Elevazione' },
  ] },
  { titolo: 'Portiere', soloGk: true, voci: [
    { chiave: 'gk_diving', etichetta: 'Tuffo' },
    { chiave: 'gk_handling', etichetta: 'Presa' },
    { chiave: 'gk_kicking', etichetta: 'Rinvio' },
    { chiave: 'gk_positioning', etichetta: 'Posizionamento' },
    { chiave: 'gk_reflexes', etichetta: 'Riflessi' },
    { chiave: 'goalkeeping_speed', etichetta: 'Rapidità in uscita' },
  ] },
]

// Etichetta italiana di ogni sotto-attributo (per l'esito del cambio di ruolo).
const ETICHETTA_ATTRIBUTO = new Map(GRUPPI_ATTRIBUTI.flatMap((g) => g.voci.map((v) => [v.chiave, v.etichetta] as [string, string])))

// Lookup piatta derivata dai gruppi qui sopra: usata per le etichette nel
// confronto prima/dopo dell'allenamento (le uniche 5 chiave che il motore
// legge vivono tutte in uno dei gruppi, niente elenco separato da tenere
// allineato a mano).
const ETICHETTE_ATTRIBUTI: Array<[string, string]> = GRUPPI_ATTRIBUTI.flatMap((gruppo) =>
  gruppo.voci.map((voce) => [voce.chiave, voce.etichetta] as [string, string]))

function reparto(slot = '') {
  if (slot === 'GK') return 'GK'
  if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(slot)) return 'DEF'
  if (['CDM', 'CM', 'CAM', 'LM', 'RM'].includes(slot)) return 'MID'
  return 'ATT'
}

function AnonymousPlayer() {
  return <span className="anonymous-player" aria-hidden="true"><svg viewBox="0 0 100 110" focusable="false"><circle cx="50" cy="33" r="22" /><path d="M12 108c2-31 16-48 38-48s36 17 38 48H12Z" /></svg></span>
}

function percentuale(parte: number, totale: number) {
  if (totale <= 0) return '—'
  return `${Math.round(parte / totale * 100)}%`
}

const milioni = (euro: number) => `${(euro / 1_000_000).toFixed(1).replace('.', ',')} M€`
const stagioni = (n: number) => `${n} ${n === 1 ? 'stagione' : 'stagioni'}`

// I tre rami sommano 100: il dominante e' il tratto che definisce il giocatore.
const RAMI_MENTALITA: Array<[keyof NonNullable<DatiScheda['mentalita']>, string, string]> = [
  ['bandiera', 'Bandiera', 'Prima la maglia: soldi e vittorie vengono dopo.'],
  ['economia', 'Economia', 'Prima il contratto: punta sempre all’ingaggio più alto.'],
  ['vittorie', 'Vittorie', 'Prima i risultati: vuole vincere, il resto conta meno.'],
]

// I tre rami della mentalita' con il dominante in evidenza (scheda e trattativa di rinnovo).
function MentalitaRami({ mentalita }: { mentalita: NonNullable<DatiScheda['mentalita']> }) {
  const rami = RAMI_MENTALITA.map(([chiave, nome, descrizione]) => ({ chiave, nome, descrizione, valore: mentalita[chiave] }))
  const dominante = rami.reduce((piuAlto, ramo) => ramo.valore > piuAlto.valore ? ramo : piuAlto)
  return <>
    <p className="player-modal__mentalita-nota"><b>{dominante.nome}</b> — {dominante.descrizione}</p>
    <div className="player-modal__mentalita">
      {rami.map((ramo) => <div className={ramo.chiave === dominante.chiave ? 'is-dominante' : ''} key={ramo.chiave}>
        <span>{ramo.nome}</span>
        <i><span style={{ width: `${ramo.valore}%` }} /></i>
        <b>{ramo.valore}</b>
      </div>)}
    </div>
  </>
}

function etichettaAttributo(chiave: string) {
  return ETICHETTE_ATTRIBUTI.find(([k]) => k === chiave)?.[1] ?? chiave
}

// Percentuale di avanzamento di un allenamento (cambio ruolo o
// specializzazione): quante giornate sono gia' passate rispetto alla durata
// totale. prossimaGiornata e' solo un'indicazione lato client (il server
// decide davvero quando completare), quindi in sua assenza si mostra la
// barra vuota invece di indovinare.
function progressoAllenamento(a: { avviatoGiornata: number; completaGiornata: number }, prossimaGiornata: number | null) {
  const durata = a.completaGiornata - a.avviatoGiornata
  if (durata <= 0 || prossimaGiornata == null) return { percent: 0, mancano: Math.max(0, a.completaGiornata - (prossimaGiornata ?? a.avviatoGiornata)) }
  const fatte = Math.max(0, Math.min(durata, prossimaGiornata - a.avviatoGiornata))
  return { percent: Math.round((fatte / durata) * 100), mancano: Math.max(0, a.completaGiornata - prossimaGiornata) }
}

// Anteprima di un piano di sviluppo, stile FC 26: tutte le abilita' del
// giocatore raggruppate come nella scheda, ognuna col valore di oggi e con
// quanto crescera' in piu' (+75%) o in meno (−17%) rispetto alla crescita
// naturale. Il piano pesa tutte le abilita', non un elenco chiuso.
//
// Prima questa vista mostrava "90 → 98": un bonus da incassare subito che
// il nuovo modello non da' piu' (migrazione 20260927010000). Il piano non
// aggiunge punti, sposta la crescita che il giocatore fa comunque.
function RigaPianoAttributo({ etichetta, valore, pct }: { etichetta: string; valore: number; pct: number }) {
  return <div className="player-training-riga-attributo">
    <span>{etichetta}</span>
    <b className={pct > 0 ? 'is-cambiato' : undefined}>
      {valore}{pct !== 0 && <> <em className={pct > 0 ? 'is-dopo' : 'is-meno'}>{pct > 0 ? '+' : '−'}{Math.abs(pct)}%</em></>}
    </b>
  </div>
}

function AnteprimaPiano({ crescita, attributi, soloGk, haPiano }: { crescita: Array<[string, number]>; attributi: Record<string, number | null>; soloGk: boolean; haPiano: boolean }) {
  const mappa = new Map(crescita)
  const neutro = crescita.every(([, pct]) => pct === 0)
  return <>
    <p className="field-help">
      {neutro
        ? <>Crescita naturale: ogni abilità cresce (o cala) insieme all'overall, senza spingerne nessuna.
          {haPiano && <> Il piano attuale smette di spingere le sue abilità; quello che ha già guadagnato resta.</>}</>
        : <>Non aggiunge punti subito. Da qui in avanti, quando il giocatore cresce, ogni abilità cresce della
          percentuale indicata in più o in meno rispetto al normale. L'overall resta quello che sarebbe stato
          comunque. Se il giocatore cala, le abilità del piano calano meno.</>}
    </p>
    <div className="player-training-confronto">
      {GRUPPI_ATTRIBUTI.filter((gruppo) => !gruppo.soloGk || soloGk).map((gruppo) => {
        const voci = gruppo.voci.filter((voce) => typeof attributi[voce.chiave] === 'number')
        if (voci.length === 0) return null
        return <div className="player-training-confronto__gruppo" key={gruppo.titolo}>
          <h5>{gruppo.titolo}</h5>
          {voci.map((voce) => <RigaPianoAttributo
            etichetta={voce.etichetta}
            valore={Math.max(0, Math.min(99, Math.round(attributi[voce.chiave] ?? 0)))}
            pct={mappa.get(voce.chiave) ?? 0}
            key={voce.chiave} />)}
        </div>
      })}
    </div>
  </>
}

// Radar delle 6 macro-categorie FIFA, stile card FIFA/Football Manager.
// Per quali ruoli e' adatto: gli stessi segnalini delle magliette in
// Formazione (segnoIdoneita), calcolati dalle abilita' e dall'overall, quindi
// validi anche per chi non e' ancora in rosa (mercato, scambi, vetrina).
// Deciso col committente il 4 ottobre 2026: chi compra deve poter capire se
// il giocatore va bene per la sua tattica. I ruoli "base" (centrale, terzino,
// mediano, esterno, punta) non hanno un profilo: sono l'assenza di indicazione.
function RuoliAdatti({ posizioni, attributi, overall }: { posizioni: string[]; attributi: Record<string, number | null>; overall: number }) {
  const gruppi: { posizioni: string[]; ruoli: string[] }[] = []
  for (const posizione of posizioni) {
    const ruoli = (RUOLI_SLOT[posizione] ?? []).filter((ruolo) => PROFILI_RUOLI[ruolo])
    if (!ruoli.length) continue
    const uguale = gruppi.find((g) => g.ruoli.join() === ruoli.join())
    if (uguale) uguale.posizioni.push(posizione)
    else gruppi.push({ posizioni: [posizione], ruoli })
  }
  if (!gruppi.length) return null
  return <div className="player-ruoli">
    <h3>Ruoli in campo</h3>
    <p className="player-ruoli__nota">Quanto rende in ogni ruolo, come i segnalini della formazione.</p>
    {gruppi.map((gruppo) => {
      const voci = gruppo.ruoli
        .map((ruolo) => ({ ruolo, valore: idoneitaRuolo(attributi, overall, ruolo) }))
        .sort((a, b) => b.valore - a.valore)
      return <div className="player-ruoli__gruppo" key={gruppo.posizioni.join()}>
        {gruppi.length > 1 && <small className="player-ruoli__posizioni">{ruoliIt(gruppo.posizioni)}</small>}
        <ul>
          {voci.map(({ ruolo, valore }) => {
            const segno = segnoIdoneita(valore)
            return <li key={ruolo}>
              <span><strong>{RUOLO_LABEL[ruolo]?.nome ?? ruolo}</strong><small>{RUOLO_LABEL[ruolo]?.detto}</small></span>
              <b className={`player-ruoli__segno ${segno ? `is-${segno.tono}` : 'is-medio'}`}>{segno?.segno ?? '='}</b>
            </li>
          })}
        </ul>
      </div>
    })}
    <p className="player-ruoli__legenda"><b className="is-piu">++</b><b className="is-piu">+</b> rende di più · <b className="is-medio">=</b> nella media · <b className="is-meno">−</b><b className="is-meno">−−</b> rende di meno</p>
  </div>
}

function RadarAbilita({ attributi }: { attributi: Record<string, number | null> }) {
  const dati = MACRO_RADAR.map(([chiave, etichetta]) => ({ etichetta, valore: typeof attributi[chiave] === 'number' ? attributi[chiave] as number : 0 }))
  return <ResponsiveContainer width="100%" height={210}>
    <RadarChart data={dati} outerRadius="72%">
      <PolarGrid stroke="#332c3e" />
      <PolarAngleAxis dataKey="etichetta" tick={{ fill: '#c6bfce', fontSize: 11, fontWeight: 800 }} />
      <PolarRadiusAxis domain={[0, 99]} tick={false} axisLine={false} />
      <Radar dataKey="valore" stroke="#a354e8" strokeWidth={2} fill="#a354e8" fillOpacity={0.35} isAnimationActive={false} />
    </RadarChart>
  </ResponsiveContainer>
}

// Un gruppo di sotto-attributi (Tiro, Passaggio, ...): barre shadcn/Radix,
// solo le chiavi che il giocatore ha davvero (il portiere non compare per
// chi non gioca GK, vedi GruppoAttributi.soloGk).
function GruppoAbilita({ gruppo, attributi }: { gruppo: GruppoAttributi; attributi: Record<string, number | null> }) {
  const voci = gruppo.voci.filter((voce) => typeof attributi[voce.chiave] === 'number')
  if (voci.length === 0) return null
  return <div className="player-abilita-gruppo">
    <h4>{gruppo.titolo}</h4>
    {voci.map((voce) => {
      const valore = attributi[voce.chiave] as number
      return <div className="player-abilita-riga" key={voce.chiave}>
        <span>{voce.etichetta}</span>
        <Progress value={(valore / 99) * 100} className="player-abilita-barra" />
        <b>{valore}</b>
      </div>
    })}
  </div>
}

// Riquadro comune a cambio ruolo e specializzazione: stato in corso con
// barra di avanzamento, o picker a schede quando non c'e' nulla in corso.
function PannelloAllenamento({
  titolo, attuale, inCorso, prossimaGiornata, opzioni, opzioniCaricamento, scelta, onScegli, onAvvia, onRimuovi, onAnnulla, inviando, errore, descrizioneScelta, confrontoScelta, bloccatoDa, pronto, esito,
}: {
  titolo: string
  attuale: string | null
  inCorso: AllenamentoInCorso | null
  prossimaGiornata: number | null
  opzioni: Array<{ chiave: string; etichetta: string; sottotesto?: string; attuale?: boolean }> | null
  opzioniCaricamento: boolean
  scelta: string
  onScegli: (chiave: string) => void
  onAvvia: () => void
  /** Con un piano attivo il bottone diventa "Annulla allenamento": toglie il piano e torna alla crescita naturale. */
  onRimuovi?: () => void
  onAnnulla: () => void
  inviando: boolean
  errore: string | null
  descrizioneScelta?: string
  /** Confronto grafico prima/dopo per l'opzione selezionata (solo specializzazione: il cambio ruolo non tocca stat). */
  confrontoScelta?: React.ReactNode
  /** Nome dell'altro allenamento gia' in corso: sono mutuamente esclusivi, un giocatore ne fa uno alla volta. */
  bloccatoDa?: string | null
  /** Allenamento finito che aspetta la conferma (solo cambio ruolo): testo e bottone al posto della barra. */
  pronto?: { testo: string; bottone: string; onConferma: () => void } | null
  /** Esito appena confermato, mostrato in cima al riquadro. */
  esito?: React.ReactNode
}) {
  // Il bottone sta accanto al titolo, cosi' non si perde in fondo a una lista
  // lunga di abilita'. Spento se non c'e' niente di scelto o se l'opzione
  // scelta e' gia' quella attiva (si avvia solo qualcosa di nuovo).
  const opzioneScelta = opzioni?.find((o) => o.chiave === scelta)
  const giaAttivo = Boolean(opzioneScelta?.attuale)
  // Con un piano attivo e nessun altro piano scelto, il bottone toglie il piano.
  const modoAnnulla = Boolean(onRimuovi) && Boolean(opzioni?.some((o) => o.attuale)) && (!opzioneScelta || giaAttivo)
  const puoScegliere = !inCorso && !bloccatoDa && !opzioniCaricamento && Boolean(opzioni?.length)
  return <section className="player-training-sezione">
    <header className="player-training-testa">
      <h3>{titolo}</h3>
      {puoScegliere && (modoAnnulla
        ? <button className="button player-training-avvia is-annulla" type="button" disabled={inviando} onClick={onRimuovi}
          title="Toglie il piano: il giocatore torna alla crescita naturale">
          {inviando ? 'Attendi…' : 'Annulla allenamento'}
        </button>
        : <button className="button button--primary player-training-avvia" type="button" disabled={inviando || !scelta || giaAttivo} onClick={onAvvia}>
          {inviando ? 'Avvio…' : 'Avvia allenamento'}
        </button>)}
    </header>

    {esito}
    {inCorso && pronto ? <div className="player-training-corso player-training-corso--pronto">
      <div className="player-training-corso__frecce">
        {inCorso.etichettaPrima && <span>{inCorso.etichettaPrima}</span>}
        <i aria-hidden="true">→</i>
        <b>{inCorso.etichettaDopo}</b>
      </div>
      <p className="field-help">{pronto.testo}</p>
      {errore && <p className="notice notice--error">{errore}</p>}
      <button className="button button--primary" type="button" disabled={inviando} onClick={pronto.onConferma}>
        {inviando ? 'Attendi…' : pronto.bottone}
      </button>
      <button className="button button--danger-ghost" type="button" disabled={inviando} onClick={onAnnulla}>
        {inviando ? 'Attendi…' : 'Rinuncia al cambio'}
      </button>
    </div> : inCorso ? <div className="player-training-corso">
      <div className="player-training-corso__frecce">
        {inCorso.etichettaPrima && <span>{inCorso.etichettaPrima}</span>}
        <i aria-hidden="true">→</i>
        <b>{inCorso.etichettaDopo}</b>
      </div>
      {(() => {
        const { percent, mancano } = progressoAllenamento(inCorso, prossimaGiornata)
        return <>
          <div className="player-training-barra"><i style={{ '--percent': percent / 100 } as React.CSSProperties} /></div>
          <p className="field-help">
            {prossimaGiornata == null
              ? `Entra in vigore alla giornata ${inCorso.completaGiornata}, poi resta finché non lo cambi.`
              : mancano === 0
                // Zero giornate mancanti vuol dire che l'allenamento e' gia'
                // dovuto e sta per essere chiuso dal job che gira al minuto.
                // Scrivere "pronto tra 0 giornate" mentre la riga risulta
                // ancora in corso e' una frase che si contraddice, e il
                // giocatore sembra bloccato senza motivo.
                ? 'Completato: entra in vigore a momenti.'
                : `Entra in vigore tra ${mancano} ${mancano === 1 ? 'giornata' : 'giornate'}, poi resta finché non lo cambi.`}
          </p>
        </>
      })()}
      {errore && <p className="notice notice--error">{errore}</p>}
      <button className="button button--danger-ghost" type="button" disabled={inviando} onClick={onAnnulla}>
        {inviando ? 'Attendi…' : 'Annulla allenamento'}
      </button>
    </div> : bloccatoDa ? <div className="player-training-scelta">
      {attuale && <p className="field-help">Attuale: <b>{attuale}</b></p>}
      <p className="season-empty">Non disponibile: {bloccatoDa} già in corso. Un giocatore segue un solo allenamento alla volta.</p>
    </div> : <div className="player-training-scelta">
      {attuale && <p className="field-help">Attuale: <b>{attuale}</b></p>}
      {errore && <p className="notice notice--error">{errore}</p>}
      {opzioniCaricamento ? <p className="season-empty">Carico le opzioni…</p>
        : !opzioni ? null
        : opzioni.length === 0 ? <p className="season-empty">Nessuna opzione disponibile per questo giocatore.</p>
        : <>
            <div className="player-training-opzioni" role="radiogroup" aria-label={titolo}>
              {opzioni.map((opzione) => (
                <button
                  className={`player-training-opzioni__voce ${scelta === opzione.chiave ? 'is-active' : ''} ${opzione.attuale ? 'is-attuale' : ''}`}
                  type="button" role="radio" aria-checked={scelta === opzione.chiave} key={opzione.chiave}
                  disabled={opzione.attuale}
                  onClick={() => onScegli(opzione.chiave)}
                >
                  <i className="player-training-opzioni__pallino" aria-hidden="true">{(scelta === opzione.chiave || opzione.attuale) && '✓'}</i>
                  <span>
                    <strong>{opzione.etichetta}{opzione.attuale && <em className="player-training-opzioni__badge">Attuale</em>}</strong>
                    {opzione.sottotesto && <small>{opzione.sottotesto}</small>}
                  </span>
                </button>
              ))}
            </div>
            {descrizioneScelta && <p className="field-help">{descrizioneScelta}</p>}
            {confrontoScelta}
          </>}
    </div>}
  </section>
}

// La scheda si monta direttamente sul body, fuori dalla pagina: cosi' nessun contenitore (trasformazioni, filtri,
// sfocature, impilamenti) puo' spostarla o tagliarla. Su iPhone, aperta dentro Club e Scambi, finiva in cima alla
// pagina, senza oscurare il resto (8 ottobre 2026).
export function SchedaGiocatore(props: Props) {
  return createPortal(<SchedaGiocatoreInterna {...props} />, document.body)
}

function SchedaGiocatoreInterna({ fase = 'regular', tatticheAttive = false, userId, giocatore, osservatore, fotoUrl, stagione, maglia, capitano, azionePericolosa, rinnovo, opzioneSquadra, listaMercato, proponiScambio, prestito, cambioRuolo, specializzazione, onClose }: Props) {
  const [confermaAperta, setConfermaAperta] = useState(false)
  const giudizio = useGiudizioOsservatore(osservatore?.leagueId, osservatore?.playerId)
  const [prestitoConferma, setPrestitoConferma] = useState(false)
  const [prestitoInCorso, setPrestitoInCorso] = useState(false)
  const [prestitoErrore, setPrestitoErrore] = useState<string | null>(null)
  async function eseguiPrestito() {
    if (!prestito) return
    setPrestitoInCorso(true); setPrestitoErrore(null)
    try {
      await (prestito.club ? prestito.onRichiama() : prestito.onManda())
      setPrestitoConferma(false)
    } catch (errore) {
      setPrestitoErrore(errore instanceof Error ? errore.message : 'Operazione non riuscita.')
    }
    setPrestitoInCorso(false)
  }
  const [confermaCapitano, setConfermaCapitano] = useState(false)
  const [vistaRinnovo, setVistaRinnovo] = useState(false)
  const [proposta, setProposta] = useState<PropostaRinnovo | null>(null)
  const [rinnovoErrore, setRinnovoErrore] = useState<string | null>(null)
  const [rinnovoInCorso, setRinnovoInCorso] = useState(false)
  const [esito, setEsito] = useState<EsitoRinnovo | null>(null)
  // Ogni risposta (o errore) del giocatore: la nuvoletta si rianima e la scheda ci scorre sopra, perche' arriva
  // mentre si e' in fondo sul pulsante Proponi (segnalato l'8/11/2026: in cima non la si vedeva).
  const [nRisposta, setNRisposta] = useState(0)
  const rispostaRef = useRef<HTMLDivElement | null>(null)
  // Offerta in M€ come stringa: l'utente digita "3,4" e non deve combattere
  // con l'arrotondamento mentre scrive.
  const [offertaM, setOffertaM] = useState('')
  const [gradinoOfferto, setGradinoOfferto] = useState<GradinoMinutaggio | null>(null)
  const [durataOfferta, setDurataOfferta] = useState(1)
  const [magliaAperta, setMagliaAperta] = useState(false)
  const [magliaScelta, setMagliaScelta] = useState<number | null>(null)
  const [magliaEsito, setMagliaEsito] = useState<string | null>(null)
  const [magliaInCorso, setMagliaInCorso] = useState(false)
  const [opzioneOfferta, setOpzioneOfferta] = useState<OpzioneContratto | null>(null)
  const [opzioneInCorso, setOpzioneInCorso] = useState(false)
  const [opzioneEsito, setOpzioneEsito] = useState<string | null>(null)
  const [opzioneErrore, setOpzioneErrore] = useState<string | null>(null)
  const [infoOpzione, setInfoOpzione] = useState(false)
  const [inLista, setInLista] = useState(listaMercato?.inLista ?? false)
  const [listaInCorso, setListaInCorso] = useState(false)
  const [listaEsito, setListaEsito] = useState<string | null>(null)
  const [listaErrore, setListaErrore] = useState<string | null>(null)

  // Pagina "Training" (cambio ruolo + specializzazione): esiste solo se c'e'
  // almeno uno dei due rami, altrimenti la scheda resta a pagina singola
  // (es. profilo di un avversario, dove queste azioni non sono disponibili).
  const haTraining = Boolean(cambioRuolo || specializzazione)
  // Pagina "Mercato" (8/11/2026): rinnovo, opzione, prestito, lista, scambio e svincolo, separati dalla scheda.
  const haMercato = Boolean(prestito || opzioneSquadra || azionePericolosa || rinnovo || listaMercato || proponiScambio)
  const pagine = (['scheda', 'training', 'mercato'] as const).filter((p) => p === 'scheda' || (p === 'training' ? haTraining : haMercato))
  const [pagina, setPagina] = useState<'scheda' | 'training' | 'mercato'>('scheda')
  const pagerRef = useRef<HTMLDivElement>(null)
  // Cognomi lunghi: si rimpicciolisce il font finche' la parola non entra nella sua colonna
  const cognomeRef = useRef<HTMLHeadingElement>(null)
  const cognome = nomeSuDueRighe(giocatore.nome, giocatore.nomeEsteso).cognome
  useLayoutEffect(() => {
    const el = cognomeRef.current
    if (!el) return
    const adatta = () => {
      el.style.fontSize = ''
      let px = parseFloat(getComputedStyle(el).fontSize)
      while (el.scrollWidth > el.clientWidth + 1 && px > 14) { px -= 1; el.style.fontSize = `${px}px` }
    }
    adatta()
    const ro = new ResizeObserver(adatta)
    ro.observe(el.parentElement ?? el)
    return () => ro.disconnect()
  }, [cognome])
  const modaleRef = useRef<HTMLElement>(null)
  // Altezza fissa: cambiando scheda il contenuto riparte dall'alto.
  useEffect(() => { modaleRef.current?.scrollTo({ top: 0 }) }, [pagina])
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null)

  // Si cambia pagina solo con uno swipe chiaramente ORIZZONTALE: uno scorrimento veloce in su o in giu' sposta
  // sempre un po' il dito di lato, e prima bastavano 60 px per finire su Training (8 ottobre 2026).
  function onTouchStart(evento: React.TouchEvent) {
    const t = evento.touches[0]
    touchStart.current = t && evento.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: Date.now() } : null
  }
  function onTouchEnd(evento: React.TouchEvent) {
    const inizio = touchStart.current
    touchStart.current = null
    if (!inizio || pagine.length < 2) return
    const fine = evento.changedTouches[0]
    if (!fine) return
    const dx = fine.clientX - inizio.x, dy = fine.clientY - inizio.y
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - inizio.t > 800) return
    const prossima = pagine[pagine.indexOf(pagina) + (dx < 0 ? 1 : -1)]
    if (prossima) setPagina(prossima)
  }

  const [cambioTarget, setCambioTarget] = useState<string[] | null>(null)
  const [cambioScelto, setCambioScelto] = useState('')
  const [cambioInCorso, setCambioInCorso] = useState(false)
  const [cambioErrore, setCambioErrore] = useState<string | null>(null)
  const [cambioEsito, setCambioEsito] = useState<{ ruolo: string; voci: Array<[string, number]> } | null>(null)
  const [cambioCaricamento, setCambioCaricamento] = useState(false)
  const [specOpzioni, setSpecOpzioni] = useState<Array<{ chiave: string; etichetta: string; attivo: boolean; crescita: Array<[string, number]> }> | null>(null)
  const [specScelta, setSpecScelta] = useState('')
  const [specInCorso, setSpecInCorso] = useState(false)
  const [specErrore, setSpecErrore] = useState<string | null>(null)
  const [specCaricamento, setSpecCaricamento] = useState(false)

  // Le opzioni si caricano una volta sola, quando si entra nella pagina
  // Training e non c'e' gia' un allenamento in corso da mostrare — cosi'
  // il picker e' gia' pronto appena si scorre, niente bottone "Cambia
  // ruolo" separato da premere prima.
  useEffect(() => {
    if (pagina !== 'training' || !cambioRuolo || cambioRuolo.inCorso || cambioTarget !== null) return
    setCambioCaricamento(true)
    setCambioErrore(null)
    cambioRuolo.onCaricaTarget()
      .then((target) => { setCambioTarget(target); setCambioScelto(target[0] ?? '') })
      .catch((errore) => setCambioErrore(errore instanceof Error ? errore.message : 'Ruoli raggiungibili non disponibili.'))
      .finally(() => setCambioCaricamento(false))
  }, [pagina, cambioRuolo, cambioTarget])

  useEffect(() => {
    if (pagina !== 'training' || !specializzazione || specializzazione.inCorso || specOpzioni !== null) return
    setSpecCaricamento(true)
    setSpecErrore(null)
    specializzazione.onCaricaOpzioni()
      .then((opzioni) => { setSpecOpzioni(opzioni); setSpecScelta('') })
      .catch((errore) => setSpecErrore(errore instanceof Error ? errore.message : 'Specializzazioni non disponibili.'))
      .finally(() => setSpecCaricamento(false))
  }, [pagina, specializzazione, specOpzioni])

  async function avviaCambioRuolo() {
    if (!cambioRuolo || !cambioScelto) return
    setCambioInCorso(true)
    setCambioErrore(null)
    try {
      await cambioRuolo.onAvvia(cambioScelto)
    } catch (errore) {
      setCambioErrore(errore instanceof Error ? errore.message : 'Cambio ruolo non riuscito.')
    }
    setCambioInCorso(false)
  }

  async function confermaCambioRuolo() {
    if (!cambioRuolo?.inCorso || !cambioRuolo.onConferma) return
    const ruolo = cambioRuolo.inCorso.ruoloTarget
    setCambioInCorso(true)
    setCambioErrore(null)
    try {
      const variazioni = await cambioRuolo.onConferma()
      const voci = Object.entries(variazioni)
        .filter(([chiave]) => ETICHETTA_ATTRIBUTO.has(chiave))
        .map(([chiave, d]) => [ETICHETTA_ATTRIBUTO.get(chiave)!, d] as [string, number])
        .sort((a, b) => b[1] - a[1])
      setCambioEsito({ ruolo, voci })
      setCambioTarget(null)
    } catch (errore) {
      setCambioErrore(errore instanceof Error ? errore.message : 'Conferma non riuscita.')
    }
    setCambioInCorso(false)
  }

  async function annullaCambioRuolo() {
    if (!cambioRuolo) return
    setCambioInCorso(true)
    setCambioErrore(null)
    try {
      await cambioRuolo.onAnnulla()
      setCambioTarget(null)
    } catch (errore) {
      setCambioErrore(errore instanceof Error ? errore.message : 'Annullamento non riuscito.')
    }
    setCambioInCorso(false)
  }

  // `chiave` e' il piano da avviare; "bilanciato" toglie il piano (crescita naturale).
  async function avviaSpecializzazione(chiave: string = specScelta) {
    if (!specializzazione || !chiave) return
    setSpecInCorso(true)
    setSpecErrore(null)
    try {
      await specializzazione.onAvvia(chiave)
      // Il piano e' cambiato: le opzioni si ricaricano, cosi' quella appena
      // avviata risulta "Attuale" e il bottone resta spento.
      setSpecOpzioni(null)
    } catch (errore) {
      setSpecErrore(errore instanceof Error ? errore.message : 'Allenamento non riuscito.')
    }
    setSpecInCorso(false)
  }

  async function annullaSpecializzazione() {
    if (!specializzazione) return
    setSpecInCorso(true)
    setSpecErrore(null)
    try {
      await specializzazione.onAnnulla()
      setSpecOpzioni(null)
    } catch (errore) {
      setSpecErrore(errore instanceof Error ? errore.message : 'Annullamento non riuscito.')
    }
    setSpecInCorso(false)
  }

  // Notifica di successo: sparisce da sola dopo un secondo. Il cleanup annulla
  // il timer se nel frattempo arriva un altro esito o si chiude la scheda,
  // altrimenti il vecchio timer spegnerebbe il messaggio nuovo.
  useEffect(() => {
    if (!listaEsito) return
    const timer = window.setTimeout(() => setListaEsito(null), 1000)
    return () => window.clearTimeout(timer)
  }, [listaEsito])

  async function cambiaLista() {
    if (!listaMercato) return
    const prossimo = !inLista
    setListaInCorso(true)
    setListaErrore(null)
    setListaEsito(null)
    try {
      await listaMercato.onCambia(prossimo)
      setInLista(prossimo)
      setListaEsito(prossimo ? 'Giocatore inserito in lista' : 'Giocatore rimosso dalla lista')
    } catch (errore) {
      setListaErrore(errore instanceof Error ? errore.message : 'Operazione non riuscita.')
    }
    setListaInCorso(false)
  }

  // Stessa formula del server (public.offri_rinnovo): richiesta del gradino x moltiplicatore, al passo di 0,1 M€,
  // mai oltre l'ingaggio massimo.
  function richiestaPer(dati: PropostaRinnovo, gradino: GradinoMinutaggio | null, durata: number, opzione: OpzioneContratto | null) {
    const base = dati.gradini?.find((g) => g.chiave === gradino)?.richiesta ?? dati.richiesta
    return richiestaContratto(base, dati.moltiplicatori, dati.pluriennali, durata, opzione, dati.ingaggio_massimo)
  }

  function scegliTermini(dati: PropostaRinnovo, gradino: GradinoMinutaggio | null, durata: number, opzione: OpzioneContratto | null) {
    setGradinoOfferto(gradino)
    setDurataOfferta(durata)
    setOpzioneOfferta(opzione)
    setOffertaM((richiestaPer(dati, gradino, durata, opzione) / 1_000_000).toFixed(1).replace('.', ','))
  }

  async function decidiOpzione(esercita: boolean) {
    if (!opzioneSquadra) return
    setOpzioneInCorso(true)
    setOpzioneErrore(null)
    try {
      setOpzioneEsito(await opzioneSquadra.onDecidi(esercita))
    } catch (errore) {
      setOpzioneErrore(errore instanceof Error ? errore.message : 'Operazione non riuscita.')
    }
    setOpzioneInCorso(false)
  }

  async function apriRinnovo() {
    if (!rinnovo) return
    setVistaRinnovo(true)
    setProposta(null)
    setRinnovoErrore(null)
    setEsito(null)
    try {
      const dati = await rinnovo.onCarica()
      setProposta(dati)
      // Si parte dal gradino che ha gia', se non lo rifiuta; altrimenti dal primo accettabile.
      const accettabili = (dati.gradini ?? []).filter((g) => !g.rifiuto)
      const iniziale = accettabili.find((g) => g.chiave === dati.gradino_richiesto) ?? accettabili.find((g) => g.chiave === dati.gradino_attuale) ?? accettabili[0] ?? null
      scegliTermini(dati, iniziale?.chiave ?? null, 1, null)
    } catch (errore) {
      setRinnovoErrore(errore instanceof Error ? errore.message : 'Proposta non disponibile.')
    }
  }

  // 0,1 M€ è il passo della scala ingaggi (design §5.1): si arrotonda lì.
  const offertaEuro = Math.round(parseFloat(offertaM.replace(',', '.')) * 10) * 100_000
  const offertaValida = Number.isFinite(offertaEuro) && offertaEuro >= 500_000

  async function inviaOfferta() {
    if (!rinnovo || !proposta || !offertaValida) return
    setRinnovoInCorso(true)
    setRinnovoErrore(null)
    try {
      const risposta = await rinnovo.onOffri(offertaEuro, gradinoOfferto, durataOfferta, opzioneOfferta)
      setEsito(risposta)
      setProposta({ ...proposta, tentativi_usati: risposta.tentativi_usati, trattativa_chiusa: risposta.esito === 'chiusa' })
    } catch (errore) {
      setRinnovoErrore(errore instanceof Error ? errore.message : 'Offerta non riuscita.')
    }
    setRinnovoInCorso(false)
    setNRisposta((n) => n + 1)
  }

  useEffect(() => {
    if (nRisposta === 0) return
    // Chiude la tastiera e porta la risposta al centro dello schermo.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const t = window.setTimeout(() => rispostaRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80)
    return () => window.clearTimeout(t)
  }, [nRisposta])

  // La risposta del giocatore, subito sopra i pulsanti: dove si guarda dopo aver premuto Proponi.
  const nuvolettaRisposta = proposta && (esito || rinnovoErrore) && <div ref={rispostaRef} key={nRisposta}
    className={`rinnovo-replica rinnovo-replica--${rinnovoErrore ? 'errore' : esito!.esito === 'chiusa' ? 'chiusa' : 'rifiutato'}`} role="status" aria-live="polite">
    <i aria-hidden="true">{rinnovoErrore ? '!' : '✕'}</i>
    <div>
      <span>{rinnovoErrore ? 'Offerta non inviata'
        : esito!.esito === 'chiusa' ? `${giocatore.nome} chiude la trattativa`
        : esito!.esito === 'gradino_rifiutato' || esito!.esito === 'durata_rifiutata' ? `${giocatore.nome} non accetta questi termini`
        : `${giocatore.nome} rifiuta · tentativo ${esito!.tentativi_usati} di ${proposta.tentativi_totali}`}</span>
      <p>{rinnovoErrore ?? <>«{esito!.messaggio}»</>}</p>
      {!rinnovoErrore && esito!.motivo && <small>{esito!.motivo}</small>}
    </div>
  </div>

  useEffect(() => {
    const chiudiConEsc = (evento: KeyboardEvent) => { if (evento.key === 'Escape') onClose() }
    document.addEventListener('keydown', chiudiConEsc)
    return () => document.removeEventListener('keydown', chiudiConEsc)
  }, [onClose])

  // La tastiera del telefono: SOLO mentre si scrive in un campo della scheda (offerta di rinnovo) la scheda segue
  // l'area davvero visibile (visualViewport), cosi' resta sopra la tastiera. Negli altri casi usa tutto lo schermo:
  // su iPhone l'altezza visibile a volte restava quella "con tastiera" anche a tastiera chiusa (dopo aver cercato
  // un giocatore), e la scheda si apriva troncata a meta' (segnalato l'11 ottobre 2026).
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const radice = document.documentElement.style
    const pulisci = () => { radice.removeProperty('--vv-h'); radice.removeProperty('--vv-top') }
    const aggiorna = () => {
      const attivo = document.activeElement
      const scrivendo = attivo instanceof HTMLInputElement || attivo instanceof HTMLTextAreaElement
      const nellaScheda = scrivendo && Boolean(attivo.closest('.player-modal'))
      if (!nellaScheda || vv.height >= window.innerHeight - 40) { pulisci(); return }
      radice.setProperty('--vv-h', `${Math.round(vv.height)}px`); radice.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`)
    }
    pulisci()
    const dopo = () => window.setTimeout(aggiorna, 60)
    vv.addEventListener('resize', aggiorna); vv.addEventListener('scroll', aggiorna)
    document.addEventListener('focusin', dopo); document.addEventListener('focusout', dopo)
    return () => {
      vv.removeEventListener('resize', aggiorna); vv.removeEventListener('scroll', aggiorna)
      document.removeEventListener('focusin', dopo); document.removeEventListener('focusout', dopo)
      pulisci()
    }
  }, [])

  // Pagina ferma sotto la scheda, nel modo che funziona anche su iPhone: il body viene fissato alla posizione
  // in cui si era (top negativo) e alla chiusura si torna esattamente li'. Con il solo overflow: hidden, in
  // Safari la scheda finiva in cima alla pagina, fuori dallo schermo, mentre si restava in fondo alla lista
  // (segnalato l'8 ottobre 2026). Una volta sola per apertura: onClose cambia a ogni render del genitore.
  useEffect(() => {
    const y = window.scrollY
    const corpo = document.body.style
    // Niente overflow sul body: in WebKit un body che ritaglia taglia anche la scheda (fissa), che restava visibile
    // solo per la striscia in cui il body copriva ancora lo schermo.
    const prima = { position: corpo.position, top: corpo.top, left: corpo.left, right: corpo.right, width: corpo.width, overflowX: corpo.overflowX }
    Object.assign(corpo, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', width: '100%', overflowX: 'visible' })
    return () => {
      Object.assign(corpo, prima)
      window.scrollTo(0, y)
    }
  }, [])

  const rep = reparto(giocatore.posizioni[0])

  if (vistaRinnovo) return <div className="player-modal-backdrop" role="presentation" onPointerDown={(evento) => { if (evento.target === evento.currentTarget) onClose() }}>
    <section className="player-modal player-modal--rinnovo" role="dialog" aria-modal="true" aria-label={`Rinnovo di ${giocatore.nome}`}>
      <button className="player-modal__close" type="button" onClick={() => setVistaRinnovo(false)} aria-label="Torna alla scheda">←</button>
      <div className={`rinnovo-ritratto player-modal__photo--${rep} ${fotoUrl ? 'has-photo' : ''}`}>
        <AnonymousPlayer />
        {fotoUrl && <img src={fotoUrl} alt={giocatore.nome} onError={(evento) => { evento.currentTarget.hidden = true; evento.currentTarget.parentElement?.classList.remove('has-photo') }} />}
      </div>
      <p className="kicker rinnovo-kicker">Trattativa · {giocatore.nome}</p>

      {rinnovoErrore && !proposta && <p className="notice notice--error" role="alert">{rinnovoErrore}</p>}

      {!proposta && !rinnovoErrore && <p className="season-empty">Sto ascoltando la sua richiesta…</p>}

      {proposta && esito?.esito !== 'accettato' && <>
        <blockquote className="rinnovo-lettera">
          <p>Buongiorno mister{rinnovo?.nomeAllenatore ? ` ${rinnovo.nomeAllenatore}` : ''},</p>
          <p>questa è la mia proposta per il mio nuovo ingaggio{proposta.gradino_richiesto ? <>, e vorrei avere lo spazio di {ARTICOLO_GRADINO[proposta.gradino_richiesto]} <strong>{nomeConSoglia(proposta.gradino_richiesto).toLowerCase()}</strong></> : null}.</p>
          <p className="rinnovo-lettera__firma">— {giocatore.nome}, {giocatore.eta} anni</p>
        </blockquote>
        {(() => {
          const richiesta = richiestaPer(proposta, gradinoOfferto, durataOfferta, opzioneOfferta)
          const aumento = proposta.ingaggio_attuale > 0 ? Math.round((richiesta / proposta.ingaggio_attuale - 1) * 100) : 0
          return <div className="rinnovo-attuale">
            <span>Prende ora</span>
            <strong>{milioni(proposta.ingaggio_attuale)}</strong>
            <em className={aumento > 0 ? 'is-su' : aumento < 0 ? 'is-giu' : ''}>{aumento === 0 ? 'chiede lo stesso' : `chiede ${aumento > 0 ? '+' : '−'}${Math.abs(aumento)}%`}</em>
          </div>
        })()}
        <div className="rinnovo-cifre">
          <div><span>Ingaggio richiesto</span><strong>{milioni(richiestaPer(proposta, gradinoOfferto, durataOfferta, opzioneOfferta))}</strong><small>{gradinoOfferto ? `da ${GRADINI_MINUTAGGIO[gradinoOfferto].nome.toLowerCase()}` : 'a stagione'}</small></div>
          {proposta.pluriennali && proposta.stagione_corrente != null
            ? <div><span>Durata</span><strong>{stagioni(durataOfferta)}</strong><small>fino alla stagione {proposta.stagione_corrente + durataOfferta}{opzioneOfferta ? ` ${testoOpzione(opzioneOfferta, proposta.stagione_corrente + durataOfferta)}` : ''}</small></div>
            : <div><span>Durata</span><strong>{stagioni(proposta.durata)}</strong><small>fino alla stagione {proposta.nuova_scadenza}</small></div>}
        </div>
        {(proposta.mentalita ?? giocatore.mentalita) && <section className="rinnovo-carattere">
          <div className="rinnovo-carattere__testa">
            <p className="kicker">Carattere</p>
            {typeof (proposta.morale ?? giocatore.morale) === 'number' && <span>Morale <b>{etichettaMorale((proposta.morale ?? giocatore.morale)!).testo}</b></span>}
          </div>
          <MentalitaRami mentalita={(proposta.mentalita ?? giocatore.mentalita)!} />
        </section>}

        {proposta.gia_rinnovato ? <>
          <p className="rinnovo-nota">Ha rinnovato in questa stagione: se ne potrà ritrattare dalla prossima.</p>
          <div className="rinnovo-azioni"><button className="button button--secondary" type="button" onClick={() => setVistaRinnovo(false)}>Torna alla scheda</button></div>
        </> : proposta.trattativa_chiusa ? <>
          {nuvolettaRisposta}
          <p className="rinnovo-nota">La trattativa è chiusa: andrà a scadenza e lascerà la squadra a fine stagione.</p>
          <div className="rinnovo-azioni"><button className="button button--secondary" type="button" onClick={() => setVistaRinnovo(false)}>Torna alla scheda</button></div>
        </> : <>
          {proposta.gradini && proposta.gradini.length > 0 && <div className="rinnovo-gradini">
            <p className="kicker">Minutaggio promesso</p>
            <div className="rinnovo-gradini__scelte" role="radiogroup" aria-label="Minutaggio promesso">
              {proposta.gradini.map((g) => <button key={g.chiave} type="button" role="radio" aria-checked={gradinoOfferto === g.chiave}
                className={`rinnovo-gradino${gradinoOfferto === g.chiave ? ' is-scelto' : ''}${g.rifiuto ? ' is-rifiutato' : ''}`}
                disabled={Boolean(g.rifiuto) || rinnovoInCorso}
                onClick={() => scegliTermini(proposta, g.chiave, durataOfferta, opzioneOfferta)}>
                <strong>{GRADINI_MINUTAGGIO[g.chiave].nome} <em>(min. {GRADINI_MINUTAGGIO[g.chiave].soglia}%)</em></strong>
                <small>{g.rifiuto ?? GRADINI_MINUTAGGIO[g.chiave].detto}</small>
                {!g.rifiuto && <b>{milioni(richiestaPer(proposta, g.chiave, durataOfferta, opzioneOfferta))}</b>}
              </button>)}
            </div>
            <p className="rinnovo-nota">Più minuti prometti, meno chiede; un gradino sotto la sua richiesta costa di più, due non li accetta. Se poi non lo fai giocare come promesso, prima ti richiama, poi chiede la cessione e non rinnova più.</p>
          </div>}
          {proposta.pluriennali && proposta.stagione_corrente != null && <div className="rinnovo-gradini rinnovo-durata">
            <p className="kicker">Durata del contratto</p>
            <div className="rinnovo-durata__scelte" role="radiogroup" aria-label="Durata del contratto">
              {[1, 2, 3].map((d) => <button key={d} type="button" role="radio" aria-checked={durataOfferta === d}
                className={`rinnovo-gradino${durataOfferta === d ? ' is-scelto' : ''}${proposta.solo_un_anno && d > 1 ? ' is-rifiutato' : ''}`}
                disabled={rinnovoInCorso || (proposta.solo_un_anno && d > 1)}
                onClick={() => scegliTermini(proposta, gradinoOfferto, d, opzioneOfferta)}>
                <strong>{stagioni(d)}</strong>
                <small>fino alla {proposta.stagione_corrente! + d}</small>
                {!(proposta.solo_un_anno && d > 1) && <b>{milioni(richiestaPer(proposta, gradinoOfferto, d, opzioneOfferta))}</b>}
              </button>)}
            </div>
            <p className="kicker">Opzione +1</p>
            <div className="rinnovo-durata__scelte" role="radiogroup" aria-label="Opzione per una stagione in più">
              {([null, 'squadra', 'giocatore'] as const).map((o) => <button key={o ?? 'nessuna'} type="button" role="radio" aria-checked={opzioneOfferta === o}
                className={`rinnovo-gradino${opzioneOfferta === o ? ' is-scelto' : ''}${proposta.solo_un_anno && o ? ' is-rifiutato' : ''}`}
                disabled={rinnovoInCorso || Boolean(proposta.solo_un_anno && o)}
                onClick={() => scegliTermini(proposta, gradinoOfferto, durataOfferta, o)}>
                <strong>{o ? NOME_OPZIONE[o][0].toUpperCase() + NOME_OPZIONE[o].slice(1) : 'Nessuna'}</strong>
                <small>{o === 'squadra' ? 'Decidi tu se tenerlo' : o === 'giocatore' ? 'Decide lui se restare' : 'Contratto secco'}</small>
                {!(proposta.solo_un_anno && o) && <b>{milioni(richiestaPer(proposta, gradinoOfferto, durataOfferta, o))}</b>}
              </button>)}
            </div>
            <p className="rinnovo-nota">{proposta.solo_un_anno
              ? 'È troppo scontento per legarsi: firma solo per una stagione, senza opzione.'
              : "Lo stesso ingaggio per tutta la durata. Un giovane che sa di crescere chiede di più per legarsi a lungo, chi ha passato i 30 si accontenta di meno in cambio della sicurezza; il morale alto fa sconto. Con l'opzione squadra decidi tu, entro fine stagione, se tenerlo un anno in più (non decisa vale come rifiutata): chiede l'8% in più. Con l'opzione giocatore decide lui a fine stagione: fa il 5% di sconto."}</p>
          </div>}
          <div className="rinnovo-offerta">
            <p className="kicker">La tua offerta</p>
            <div>
              <label>
                <span>Ingaggio</span>
                <input type="text" inputMode="decimal" value={offertaM} onChange={(evento) => setOffertaM(evento.target.value)} aria-label="Ingaggio offerto in milioni"
                  onFocus={(evento) => { const campo = evento.currentTarget; window.setTimeout(() => campo.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320) }} />
                <small>M€ a stagione</small>
              </label>
            </div>
            {offertaValida && <BarraSoddisfazione offerta={offertaEuro} richiesta={richiestaPer(proposta, gradinoOfferto, durataOfferta, opzioneOfferta)} />}
          </div>
          {!proposta.pluriennali && <p className="rinnovo-nota">
            La durata non si negozia: un rinnovo estende sempre il contratto di una stagione.
            {' '}Il nuovo ingaggio decorre dalla prossima stagione — questa è già stata pagata.
          </p>}
          {nuvolettaRisposta}
          <AzioniOfferta inCorso={rinnovoInCorso} disabilitato={!offertaValida} tentativiRimasti={proposta.tentativi_totali - proposta.tentativi_usati}
            tentativiTotali={proposta.tentativi_totali} onProponi={() => void inviaOfferta()} onAnnulla={() => setVistaRinnovo(false)} />
        </>}
      </>}

      {esito?.esito === 'accettato' && <>
        <blockquote className="rinnovo-lettera rinnovo-lettera--firmata">
          <p>{esito.messaggio}</p>
          <p className="rinnovo-lettera__firma">— {giocatore.nome}</p>
        </blockquote>
        <p className="rinnovo-nota">Contratto rinnovato: {milioni(esito.ingaggio ?? 0)} a stagione fino alla stagione {esito.contratto_scadenza}{esito.opzione && esito.contratto_scadenza != null ? `, ${testoOpzione(esito.opzione, esito.contratto_scadenza)}` : ''}{esito.minutaggio ? `, da ${GRADINI_MINUTAGGIO[esito.minutaggio].nome.toLowerCase()}` : ''}.</p>
        <div className="rinnovo-azioni"><button className="button button--primary" type="button" onClick={onClose}>Chiudi</button></div>
      </>}
    </section>
  </div>

  return <div className="player-modal-backdrop" role="presentation" onPointerDown={(evento) => { if (evento.target === evento.currentTarget) onClose() }}>
    <section ref={modaleRef} className={`player-modal scheda-broadcast formazione-broadcast formazione-broadcast--${fase}`} role="dialog" aria-modal="true" aria-labelledby="player-modal-title">
      <button className="player-modal__close" type="button" onClick={onClose} aria-label="Chiudi dettagli giocatore"><Icona nome="chiudi" /></button>

      {/* Testata fissa: la stessa su Scheda, Training e Mercato. */}
      <div className="player-modal__hero">
        <div className={`player-modal__photo player-modal__photo--${rep} ${fotoUrl ? 'has-photo' : ''}`}>
          <AnonymousPlayer />
          {fotoUrl && <img src={fotoUrl} alt={giocatore.nome} onError={(evento) => { evento.currentTarget.hidden = true; evento.currentTarget.parentElement?.classList.remove('has-photo') }} />}
        </div>
        <div>
          <p className="kicker">Scheda giocatore</p>
          {nomeSuDueRighe(giocatore.nome, giocatore.nomeEsteso).nome && <span className="player-modal__nome-proprio">{nomeSuDueRighe(giocatore.nome, giocatore.nomeEsteso).nome}</span>}
          <div className="player-modal__nome-riga">
            <h2 id="player-modal-title" ref={cognomeRef}>{cognome}</h2>
            {giocatore.posizioni[0] && <span className={`role-pill role-pill--${rep.toLowerCase()}`}>{ruoloIt(giocatore.posizioni[0])}</span>}
          </div>
          <p>{giocatore.eta} anni · {giocatore.nazionalita || '—'}</p>
        </div>
        <strong className="player-modal__overall"><span>OVR</span>{giocatore.overall}</strong>
      </div>

      {pagine.length > 1 && <div className="player-modal__tabs formazione-schede" role="tablist" aria-label="Pagine della scheda">
        {pagine.map((p) => (
          <button type="button" role="tab" aria-selected={pagina === p} key={p}
            className={`formazione-scheda${pagina === p ? ' is-attiva' : ''}`} onClick={() => setPagina(p)}>
            <span>{p === 'scheda' ? 'Scheda' : p === 'training' ? 'Training' : 'Mercato'}</span>
          </button>
        ))}
      </div>}

      {giocatore.ritiroAnnunciato && <p className="player-modal__ritiro">Si ritira a fine stagione — non può essere ceduto.</p>}

      <div className="player-modal__pager" ref={pagerRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className={`player-modal__page ${pagina !== 'scheda' ? 'is-nascosta' : ''}`}>
          <dl className="player-modal__facts">
            <div><dt>Età</dt><dd>{giocatore.eta}</dd></div>
            <div><dt>Ruoli secondari</dt><dd>{ruoliIt(giocatore.posizioni.slice(1)) || 'Nessuno'}</dd></div>
            <div><dt>Piede</dt><dd>{giocatore.piede ?? '—'}</dd></div>
            <div><dt>Altezza</dt><dd>{giocatore.altezza ? `${giocatore.altezza} cm` : '—'}</dd></div>
            {giudizio && <div className={`fatto-osservatore oss-giudizio--${giudizio.giudizio}`}>
              <dt>Potenziale</dt>
              <dd>
                {GIUDIZIO_LABEL[giudizio.giudizio]}
                <small>{giudizio.giudizio === 'sconosciuto' ? 'Serve un osservatore' : 'Secondo il tuo osservatore'}</small>
              </dd>
            </div>}
            {typeof giocatore.numeroMaglia === 'number' && <div className="fatto-maglia">
              <dt>Maglia</dt>
              <dd>
                <b>{giocatore.numeroMaglia}</b>
                {maglia && <button type="button" className="fatto-maglia__cambia" onClick={() => { setMagliaAperta((v) => !v); setMagliaScelta(null); setMagliaEsito(null) }} aria-expanded={magliaAperta}>{magliaAperta ? 'Chiudi' : 'Cambia'}</button>}
              </dd>
            </div>}
            {!giocatore.minutaggio && giocatore.minutaggioRichiesto && <div className="fatto-minutaggio">
              <dt>Chiede</dt>
              <dd>
                {nomeConSoglia(giocatore.minutaggioRichiesto)}
                <small>Chi lo prende firma con questa promessa</small>
              </dd>
            </div>}
            {giocatore.minutaggio && <div className="fatto-minutaggio">
              <dt>Minutaggio</dt>
              <dd>
                {nomeConSoglia(giocatore.minutaggio.gradino)}
                <small>{giocatore.minutaggio.trattato ? 'Promesso nel contratto' : 'Dalla gerarchia della rosa · si tratta al rinnovo'}</small>
                {giocatore.minutaggio.minutiPct != null && <small className={`minuti-${statoMinuti(giocatore.minutaggio.minutiPct, giocatore.minutaggio.gradino)}`}>Minuti finora: {percentualeMinuti(giocatore.minutaggio.minutiPct)}</small>}
                {giocatore.minutaggio.richiesto && giocatore.minutaggio.richiesto !== giocatore.minutaggio.gradino && <small>Al rinnovo chiederà: {nomeConSoglia(giocatore.minutaggio.richiesto).toLowerCase()}</small>}
              </dd>
            </div>}
            {typeof giocatore.ingaggio === 'number' && <div className="fatto-ingaggio">
              <dt>Ingaggio</dt>
              <dd>
                {(giocatore.ingaggio / 1_000_000).toFixed(1).replace('.', ',')} M€<small>/stagione</small>
                {/* Righe corte, una per informazione: nel riquadro a mezza larghezza la frase lunga veniva tagliata. */}
                {typeof giocatore.contrattoScadenza === 'number' && typeof giocatore.stagioneCorrente === 'number' && (() => {
                  const residue = giocatore.contrattoScadenza - giocatore.stagioneCorrente
                  return <span className="fatto-contratto" title={residue > 0 ? `Contratto fino alla stagione ${giocatore.contrattoScadenza}` : undefined}>
                    <small>{residue <= 0 ? 'In scadenza a fine stagione' : `Ancora ${stagioni(residue)}`}</small>
                  </span>
                })()}
                {giocatore.opzioneContratto && <small className="fatto-ingaggio__opzione">+opzione</small>}
              </dd>
              {giocatore.opzioneContratto && <button type="button" className="fatto-ingaggio__info" aria-label="Quale opzione ha e come funziona" onClick={() => setInfoOpzione(true)}>i</button>}
            </div>}
          </dl>
          {maglia && magliaAperta && (() => {
            const preso = (n: number) => maglia.occupati.find((o) => o.numero === n)
            const altro = magliaScelta != null ? preso(magliaScelta) : undefined
            return <div className="maglia-scelta">
              <div className="maglia-scelta__griglia" role="group" aria-label="Numeri di maglia">
                {Array.from({ length: 99 }, (_, i) => i + 1).map((n) => <button key={n} type="button"
                  className={`${n === giocatore.numeroMaglia ? 'is-mio' : preso(n) ? 'is-preso' : ''} ${n === magliaScelta ? 'is-scelto' : ''}`.trim()}
                  disabled={n === giocatore.numeroMaglia || magliaInCorso} title={preso(n)?.nome}
                  onClick={() => { setMagliaScelta(n); setMagliaEsito(null) }}>{n}</button>)}
              </div>
              <p className="maglia-scelta__nota" aria-live="polite">
                {magliaEsito ?? (magliaScelta == null ? 'Scegli un numero. Quelli sbiaditi sono già di un compagno: se ne scegli uno, vi scambiate i numeri.'
                  : altro ? `Il ${magliaScelta} è di ${altro.nome}: se confermi vi scambiate i numeri, e ${altro.nome} prende il ${giocatore.numeroMaglia}.`
                  : `Il ${magliaScelta} è libero.`)}
              </p>
              <button type="button" className="maglia-scelta__ok" disabled={magliaScelta == null || magliaInCorso}
                onClick={async () => {
                  if (magliaScelta == null) return
                  setMagliaInCorso(true)
                  try {
                    const r = await maglia.onScegli(magliaScelta)
                    setMagliaEsito(r.scambio ? `Fatto: scambio con ${r.scambio.nome}, che ora ha il ${r.scambio.numero ?? '—'}.` : `Fatto: ora ha il ${r.numero}.`)
                    setMagliaScelta(null)
                  } catch (errore) { setMagliaEsito(errore instanceof Error ? errore.message : 'Non è stato possibile cambiare il numero.') }
                  finally { setMagliaInCorso(false) }
                }}>{magliaInCorso ? 'Un attimo…' : altro ? 'Scambia i numeri' : 'Conferma'}</button>
            </div>
          })()}

          {/* Bottone info del riquadro ingaggio (20/11/2026): quale opzione ha il contratto e come funziona. Sopra la
              scheda (z-index 100), quindi in un portal con un livello piu' alto. */}
          {infoOpzione && giocatore.opzioneContratto && createPortal(<div className="popup-spiegazione-sfondo popup-spiegazione-sfondo--sopra-scheda" role="dialog" aria-modal="true" aria-label="Come funziona l'opzione del contratto" onClick={() => setInfoOpzione(false)}>
            <div className="popup-spiegazione" onClick={(e) => e.stopPropagation()}>
              <h2>{giocatore.opzioneContratto === 'squadra' ? 'Opzione squadra' : 'Opzione giocatore'}</h2>
              <div className="popup-spiegazione__corpo">
                {giocatore.opzioneContratto === 'squadra'
                  ? <>
                    <p>Quando il contratto di <strong>{giocatore.nome}</strong> sta per finire, <strong>decidi tu</strong> se tenerlo per un'altra stagione, allo stesso ingaggio, oppure lasciarlo andare.</p>
                    <p>La scelta la fai durante l'ultima stagione del contratto, dalla pagina Mercato della sua scheda. Se non scegli niente, l'opzione salta e il contratto scade.</p>
                  </>
                  : <>
                    <p>Il giocatore può scegliere in autonomia di prolungare il suo contratto per un'ulteriore stagione, alla stessa cifra, anche se la squadra non è interessata.</p>
                  </>}
              </div>
              <button className="button button--primary" type="button" onClick={() => setInfoOpzione(false)}>Ho capito</button>
            </div>
          </div>, document.body)}

          {giocatore.minutaggio?.cessione
            ? <p className="player-minutaggio-avviso is-cessione"><b>Ha chiesto la cessione.</b> Non ha avuto lo spazio promesso: non rinnoverà il contratto.</p>
            : giocatore.minutaggio?.richiamo && <p className="player-minutaggio-avviso"><b>Chiede più spazio.</b> Non sta giocando quanto promesso: se non cambia, al prossimo controllo chiederà la cessione.</p>}

          {typeof giocatore.condizione === 'number' && <section className={`player-modal__fitness ${(giocatore.infortunatoFinoA ?? 0) > 0 ? 'is-injured' : (giocatore.squalificatoFinoA ?? 0) > 0 ? 'is-suspended' : ''}`}>
            <div>
              <span>Forma fisica</span>
              {(giocatore.infortunatoFinoA ?? 0) > 0
                ? <strong>Infortunato</strong>
                : (giocatore.squalificatoFinoA ?? 0) > 0
                  ? <strong>Squalificato</strong>
                  : <strong>{giocatore.condizione}%</strong>}
            </div>
            {(giocatore.infortunatoFinoA ?? 0) > 0
              ? <p>Rientro previsto tra {giocatore.infortunatoFinoA} {giocatore.infortunatoFinoA === 1 ? 'giornata' : 'giornate'}.</p>
              : (giocatore.squalificatoFinoA ?? 0) > 0
                ? <p>Salta ancora {giocatore.squalificatoFinoA} {giocatore.squalificatoFinoA === 1 ? 'giornata' : 'giornate'}.</p>
                : <><div className="player-modal__fitness-bar"><i style={{ width: `${giocatore.condizione}%` }} /></div><p>{giocatore.condizione >= 75 ? 'Pronto per giocare.' : giocatore.condizione >= 55 ? 'Condizione da gestire.' : 'Rischio elevato di sostituzione.'}</p></>}
          </section>}

          {typeof giocatore.morale === 'number' && <section className={`player-modal__morale morale--${etichettaMorale(giocatore.morale).classe}`}>
            <div>
              <span>Morale</span>
              <strong>{etichettaMorale(giocatore.morale).testo}</strong>
            </div>
            <div className="player-modal__morale-bar"><i style={{ width: `${giocatore.morale}%` }} /></div>
            {giocatore.mentalita && <MentalitaRami mentalita={giocatore.mentalita} />}
          </section>}

          {capitano && <section className="player-modal__capitano">
            <div className="player-modal__capitano-testa">
              <span>Fascia di capitano</span>
              <strong>{capitano.effettivo ? (capitano.designato ? 'È il tuo capitano' : 'Capitano automatico') : `${capitano.requisiti.punti} requisiti su 4`}</strong>
            </div>
            <ul className="player-modal__capitano-requisiti">
              {([
                ['bandiera', 'Bandiera come ramo principale'],
                ['esperienza', 'Esperienza: più di 25 anni'],
                ['anzianita', 'Fra i 5 da più tempo nel club'],
                ['titolare', 'Centrale nel progetto (titolare)'],
              ] as const).map(([chiave, testo]) => <li className={capitano.requisiti[chiave] ? 'is-ok' : ''} key={chiave}>
                <i aria-hidden="true">{capitano.requisiti[chiave] ? '✓' : '–'}</i>{testo}
              </li>)}
            </ul>
            <p className="player-modal__capitano-nota">Un capitano completo tiene su lo spogliatoio: attenua il malcontento dei compagni. Se è lui lo scontento, lo peggiora.</p>
            {!capitano.designato && !confermaCapitano && <button className="button button--secondary" type="button" onClick={() => setConfermaCapitano(true)}>Nomina capitano</button>}
            {!capitano.designato && confermaCapitano && <div className="player-modal__capitano-conferma">
              <p>{capitano.exCapitano
                ? <><b>{capitano.exCapitano}</b> perderà la fascia e ne risentirà: morale da −12 a −24 (di più se è un bandiera).</>
                : 'Oggi la fascia è automatica: nominarlo non ha costi.'}</p>
              {capitano.errore && <p className="notice notice--error">{capitano.errore}</p>}
              <button className="button button--primary" type="button" disabled={capitano.inCorso} onClick={capitano.onNomina}>{capitano.inCorso ? 'Nomino…' : 'Conferma'}</button>
              <button className="button button--secondary" type="button" onClick={() => setConfermaCapitano(false)}>Annulla</button>
            </div>}
          </section>}

          {stagione && <div className="player-modal__stats">
            <h3>Stagione</h3>
            {stagione.presenze === 0
              ? <p className="season-empty">Non ha ancora giocato in questa stagione.</p>
              : <>
                <div className="scheda-numeri">
                  <div><b>{stagione.presenze}</b><span>Presenze</span></div>
                  <div><b>{stagione.minuti}</b><span>Minuti</span></div>
                  <div><b>{stagione.gol}</b><span>Gol</span></div>
                  <div><b>{stagione.assist}</b><span>Assist</span></div>
                  <div><b>{stagione.porteInviolate}</b><span>Porta inviolata</span></div>
                  <div><b>{stagione.minuti > 0 ? ((stagione.gol + stagione.assist) * 90 / stagione.minuti).toFixed(2) : '—'}</b><span>G+A ogni 90&#39;</span></div>
                </div>
                {stagione.mediaVoto !== null && <div className="scheda-voti">
                  <div className="scheda-voti__media">
                    <span>Media voto</span>
                    <b className={`voto voto--${fasciaVoto(stagione.mediaVoto)}`}>{formatoVoto(stagione.mediaVoto)}</b>
                    {stagione.migliore > 0 && <small>{stagione.migliore === 1 ? '1 volta' : `${stagione.migliore} volte`} migliore in campo</small>}
                  </div>
                  <div className="scheda-voti__ultimi">
                    <span>Ultime partite</span>
                    <div>{stagione.ultimiVoti.map((v, i) => <b key={i} className={`voto voto--${fasciaVoto(v)}`}>{formatoVoto(v)}</b>)}</div>
                  </div>
                </div>}
                <div className="scheda-quote">
                  <div><span>Tiri in porta</span><b>{percentuale(stagione.tiriPorta, stagione.tiri)}</b><small>{stagione.tiriPorta} su {stagione.tiri}</small></div>
                  <div><span>Passaggi riusciti</span><b>{percentuale(stagione.passaggiRiusciti, stagione.passaggiTentati)}</b><small>{stagione.passaggiRiusciti} su {stagione.passaggiTentati}</small></div>
                  <div><span>Contrasti vinti</span><b>{stagione.contrastiVinti}</b><small>totali</small></div>
                  <div><span>Dribbling riusciti</span><b>{stagione.dribbling}</b><small>totali</small></div>
                </div>
              </>}
          </div>}

          {tatticheAttive && rep !== 'GK' && Object.keys(giocatore.attributi).length > 0 &&
            <RuoliAdatti posizioni={giocatore.posizioni} attributi={giocatore.attributi} overall={giocatore.overall} />}

          <div className="player-modal__stats">
            <h3>Abilità</h3>
            <RadarAbilita attributi={giocatore.attributi} />
            <div className="player-abilita-gruppi">
              {GRUPPI_ATTRIBUTI.filter((gruppo) => !gruppo.soloGk || rep === 'GK').map((gruppo) => (
                <GruppoAbilita gruppo={gruppo} attributi={giocatore.attributi} key={gruppo.titolo} />
              ))}
            </div>
          </div>
        </div>

        {haMercato && <div className={`player-modal__page player-modal__page--mercato ${pagina !== 'mercato' ? 'is-nascosta' : ''}`}>
          {typeof giocatore.ingaggio === 'number' && <p className="player-training-intro">
            Contratto: <b>{(giocatore.ingaggio / 1_000_000).toFixed(1)} M€</b> a stagione
            {typeof giocatore.contrattoScadenza === 'number' && typeof giocatore.stagioneCorrente === 'number' &&
              (giocatore.contrattoScadenza <= giocatore.stagioneCorrente ? ', in scadenza a fine stagione' : `, fino alla stagione ${giocatore.contrattoScadenza}`)}.
          </p>}

          {opzioneSquadra && <div className="player-opzione">
            {opzioneEsito
              ? <p className="player-opzione__esito" role="status">{opzioneEsito}</p>
              : <>
                  <p><b>Opzione squadra da decidere.</b> Puoi tenerlo anche nella stagione {opzioneSquadra.scadenza + 1} a {(opzioneSquadra.ingaggio / 1_000_000).toFixed(1)} M€. Se non decidi entro fine stagione, l'opzione vale come rifiutata.</p>
                  {opzioneErrore && <p className="notice notice--error" role="alert">{opzioneErrore}</p>}
                  <div className="player-opzione__azioni">
                    <button className="button button--primary" type="button" disabled={opzioneInCorso} onClick={() => void decidiOpzione(true)}>Esercita l'opzione</button>
                    <button className="button button--secondary" type="button" disabled={opzioneInCorso} onClick={() => void decidiOpzione(false)}>Rinuncia</button>
                  </div>
                </>}
          </div>}

          {(rinnovo || listaMercato || proponiScambio) && <div className="player-azioni">
            {rinnovo && <AzioneScheda icona="contratto" titolo="Rinnova contratto" sotto={rinnovo.bloccato ?? 'Tratta ingaggio e durata'}
              disabled={Boolean(rinnovo.bloccato)} onClick={apriRinnovo} />}
            {proponiScambio && <AzioneScheda icona="cambio" titolo="Proponi scambio" sotto="Apri una trattativa con la sua squadra" primaria onClick={proponiScambio.onClick} />}
            {listaMercato && <AzioneScheda icona="mercato" titolo={listaInCorso ? 'Attendi…' : inLista ? 'Rimuovi dal mercato' : 'Metti sul mercato'}
              sotto={inLista ? 'Ora è in vetrina per gli altri allenatori' : 'Gli altri allenatori potranno fargli offerte'}
              primaria={!inLista} disabled={listaInCorso} onClick={cambiaLista} />}
            {listaEsito && <p className="player-modal__lista-esito" role="status">{listaEsito}</p>}
            {listaErrore && <p className="notice notice--error player-modal__lista-esito" role="alert">{listaErrore}</p>}
          </div>}

          {prestito && <div className={`player-prestito ${prestito.club ? 'is-fuori' : ''}`}>
            {prestito.club
              ? <div className="player-prestito__club"><img src={prestito.club.logo} alt="" /><div><small>In prestito</small><strong>{prestito.club.nome}</strong>{prestito.allenamento && <span>{prestito.allenamento}</span>}</div></div>
              : <div className="player-prestito__club"><div><small>Prestito</small><strong>Mandalo a giocare altrove</strong><span>{prestito.bloccato ?? `Ti restano ${prestito.rimasti} ${prestito.rimasti === 1 ? 'prestito' : 'prestiti'} in questa stagione.`}</span></div></div>}
            {!prestitoConferma
              ? <AzioneScheda icona={prestito.club ? 'richiama' : 'prestito'} titolo={prestito.club ? 'Richiama' : 'Manda in prestito'}
                  sotto={prestito.club ? 'Torna subito in rosa' : 'Fino a fine stagione, in un club scelto dal sistema'}
                  disabled={!prestito.club && Boolean(prestito.bloccato)} onClick={() => { setPrestitoErrore(null); setPrestitoConferma(true) }} />
              : <div className="player-prestito__conferma">
                  <p>{prestito.club
                    ? `Torna subito in rosa e potrai schierarlo dalla prossima giornata. In questa stagione non potrà più andare in prestito.`
                    : `Va in un club scelto dal sistema fino a fine stagione. Cresce come chi gioca più di metà delle partite e l'allenamento lo decide il club che lo ospita. Resta sul tuo tetto ingaggi e in rosa, ma non puoi schierarlo, scambiarlo né svincolarlo finché non lo richiami.`}</p>
                  {prestitoErrore && <p className="notice notice--error">{prestitoErrore}</p>}
                  <div>
                    <button className="button button--primary" type="button" disabled={prestitoInCorso} onClick={() => void eseguiPrestito()}>{prestitoInCorso ? 'Attendi…' : prestito.club ? 'Richiama adesso' : 'Conferma il prestito'}</button>
                    <button className="button button--secondary" type="button" disabled={prestitoInCorso} onClick={() => setPrestitoConferma(false)}>Annulla</button>
                  </div>
                </div>}
          </div>}

          {/* Lo svincolo sta in fondo, da solo e staccato dalle altre azioni: non si preme per sbaglio. */}
          {azionePericolosa && <div className="player-modal__danger">
            {!confermaAperta
              ? <AzioneScheda icona="svincola" titolo={azionePericolosa.etichetta} sotto="Esce subito dalla rosa" pericolo onClick={() => setConfermaAperta(true)} />
              : <div className="player-modal__confirm">
                  <div><strong>Confermi lo svincolo?</strong><p>{azionePericolosa.descrizione}</p></div>
                  {azionePericolosa.errore && <p className="notice notice--error">{azionePericolosa.errore}</p>}
                  <div>
                    <button className="button button--danger" type="button" disabled={azionePericolosa.inCorso} onClick={azionePericolosa.onConferma}>{azionePericolosa.inCorso ? 'Svincolo…' : 'Svincola definitivamente'}</button>
                    <button className="button button--secondary" type="button" disabled={azionePericolosa.inCorso} onClick={() => setConfermaAperta(false)}>Annulla</button>
                  </div>
                </div>}
          </div>}
        </div>}

        {haTraining && <div className={`player-modal__page player-modal__page--training ${pagina !== 'training' ? 'is-nascosta' : ''}`}>
          {/* Chiave nuova (v2) per mostrarlo di nuovo a tutti dopo il passaggio
              dalle specializzazioni ai piani di sviluppo: chi aveva chiuso
              la versione vecchia non avrebbe mai visto le differenze. */}
          {userId && <PopupSpiegazione userId={userId} hintKey="training-giocatore-v2" titolo="Training: cosa è cambiato">
            <p><strong>Prima</strong> la specializzazione regalava punti: alzava tre abilità più un piccolo bonus
              di overall, sommandosi alla crescita normale. <strong>Ora</strong> c'è il <strong>piano di sviluppo</strong>,
              come in EA FC: non regala niente, ma decide <strong>dove</strong> va la crescita che il giocatore fa comunque.</p>
            <p>Ogni giocatore cresce (o cala) a ogni giornata in base a età, potenziale e minuti. Con un piano, le
              abilità chiave dell'archetipo scelto crescono fino al 75% in più e quelle lontane un po' meno:
              l'overall resta lo stesso, il giocatore diventa forte dove serve a te.</p>
            <p>Puoi scegliere i piani del suo ruolo e dei ruoli vicini (un terzino può puntare su terzino offensivo,
              ala di fascia, marcatore...). Rende molto su un giovane che crescerà tanto, poco su chi è già arrivato;
              su un veterano che cala protegge le abilità del piano. Cambiare piano non toglie quello che ha già
              maturato, e {tatticheAttive ? '"Annulla allenamento" lo rimette senza piano' : '"Torna alla crescita naturale" lo rimette senza piano'}.</p>
            <p><strong>Cambio ruolo</strong>: porta il giocatore in un ruolo vicino (un DC può diventare terzino o
              mediano, non ala). A fine training confermi tu il cambio, e lì il giocatore si trasforma: salgono le
              abilità che servono nel nuovo ruolo e calano un po' quelle del vecchio, con l'overall che resta lo stesso.
              {tatticheAttive
                ? ' Il piano vale subito e può andare insieme al cambio ruolo: se a fine cambio il piano non vale per il nuovo ruolo, il giocatore torna alla crescita naturale (tenendo quello che ha già maturato) e ti avvisiamo.'
                : ' Piano e cambio ruolo restano alternativi: un allenamento alla volta per giocatore.'}</p>
          </PopupSpiegazione>}
          <p className="player-training-intro">Allenamento di {giocatore.nome}: cambio di ruolo e piano di sviluppo, dal ramo TRAINING di Gestione risorse.</p>

          {/* Un portiere non ha ruoli raggiungibili (il database ne restituisce zero):
              il riquadro non ha senso, nemmeno per dire "non disponibile". */}
          {cambioRuolo && giocatore.posizioni[0] !== 'GK' && <PannelloAllenamento
            titolo="Cambio ruolo"
            attuale={null}
            inCorso={cambioRuolo.inCorso ? {
              etichettaPrima: ruoloIt(cambioRuolo.inCorso.ruoloPrecedente), etichettaDopo: ruoloIt(cambioRuolo.inCorso.ruoloTarget),
              avviatoGiornata: cambioRuolo.inCorso.avviatoGiornata, completaGiornata: cambioRuolo.inCorso.completaGiornata,
            } : null}
            pronto={cambioRuolo.inCorso?.pronto ? {
              testo: `Training finito: ${giocatore.nome} è pronto a giocare da ${ruoloEsteso(cambioRuolo.inCorso.ruoloTarget)}. Confermando, le sue caratteristiche si adattano al nuovo ruolo: salgono quelle che servono da ${ruoloEsteso(cambioRuolo.inCorso.ruoloTarget)}, calano un po' quelle del vecchio ruolo, e l'overall resta lo stesso.`,
              bottone: 'Conferma il cambio di ruolo',
              onConferma: () => void confermaCambioRuolo(),
            } : null}
            esito={cambioEsito && <div className="player-training-esito" role="status">
              <p><b>Cambio di ruolo fatto.</b> Ora gioca da {ruoloEsteso(cambioEsito.ruolo)}.</p>
              {cambioEsito.voci.length > 0 && <ul>{cambioEsito.voci.map(([etichetta, d]) =>
                <li key={etichetta} className={d > 0 ? 'is-su' : 'is-giu'}><span>{etichetta}</span><b>{d > 0 ? `+${d}` : `−${-d}`}</b></li>)}</ul>}
            </div>}
            prossimaGiornata={cambioRuolo.prossimaGiornata}
            opzioni={cambioTarget?.map((r) => ({ chiave: r, etichetta: ruoloIt(r) }))
              ?? (cambioCaricamento ? null : [])}
            opzioniCaricamento={cambioCaricamento}
            scelta={cambioScelto}
            onScegli={setCambioScelto}
            onAvvia={avviaCambioRuolo}
            onAnnulla={annullaCambioRuolo}
            inviando={cambioInCorso}
            errore={cambioErrore}
            bloccatoDa={specializzazione?.inCorso ? 'un cambio di piano di sviluppo' : null}
          />}

          {specializzazione && <PannelloAllenamento
            titolo="Piano di sviluppo"
            attuale={specializzazione.attiva}
            inCorso={specializzazione.inCorso ? {
              etichettaPrima: specializzazione.inCorso.specializzazionePrecedente ?? 'Crescita naturale', etichettaDopo: specializzazione.inCorso.specializzazioneTarget,
              avviatoGiornata: specializzazione.inCorso.avviatoGiornata, completaGiornata: specializzazione.inCorso.completaGiornata,
            } : null}
            prossimaGiornata={specializzazione.prossimaGiornata}
            // "Torna alla crescita naturale" non e' piu' una voce: si toglie il
            // piano col bottone "Annulla allenamento" (onRimuovi).
            opzioni={specOpzioni?.filter((o) => o.chiave !== 'bilanciato').map((o) => ({
              chiave: o.chiave,
              etichetta: o.etichetta,
              attuale: o.attivo,
              // Le quattro abilita' che il piano spinge di piu': l'elenco
              // completo sta nell'anteprima qui sotto.
              sottotesto: o.crescita.every(([, pct]) => pct === 0)
                ? 'Crescita naturale, nessuna abilità spinta'
                : o.crescita.slice(0, 4).map(([chiave]) => etichettaAttributo(chiave)).join(' · '),
            })) ?? (specCaricamento ? null : [])}
            opzioniCaricamento={specCaricamento}
            scelta={specScelta}
            onScegli={setSpecScelta}
            onAvvia={() => void avviaSpecializzazione()}
            onRimuovi={() => void avviaSpecializzazione('bilanciato')}
            onAnnulla={annullaSpecializzazione}
            inviando={specInCorso}
            errore={specErrore}
            // Con le tattiche accese il piano vale subito e convive con il cambio ruolo.
            bloccatoDa={!tatticheAttive && cambioRuolo?.inCorso ? 'un cambio ruolo' : null}
            confrontoScelta={(() => {
              const opzione = specOpzioni?.find((o) => o.chiave === specScelta)
              if (!opzione) return null
              return <>
                {/* Il motore misura il portiere col solo overall, che il piano
                    non cambia: oggi "Fuori dai pali" sposta solo le abilita'
                    in scheda. Contera' col ruolo portiere-libero dello schema
                    tattico (deciso con l'utente il 28 settembre 2026). */}
                {opzione.chiave === 'fuori_dai_pali' && (tatticheAttive
                  ? <p className="field-help">
                    <strong>Per il portiere libero:</strong> alza velocità, posizionamento e rinvio, le abilità che servono a uscire dall'area.
                    Conta in partita se in Schema tattico → Squadra imposti il portiere libero con la linea difensiva alta.
                  </p>
                  : <p className="field-help">
                    <strong>Attenzione:</strong> per ora cambia solo le abilità del portiere, non il rendimento in partita: conterà quando saranno
                    attive le tattiche, con il ruolo di portiere-libero e la difesa alta.
                  </p>)}
                <AnteprimaPiano crescita={opzione.crescita} attributi={giocatore.attributi} soloGk={rep === 'GK'} haPiano={Boolean(specializzazione?.attiva)} />
              </>
            })()}
          />}
        </div>}
      </div>
    </section>
  </div>
}
