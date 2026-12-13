-- Season 4: la partita live diventa il risultato ufficiale. Primo pezzo: a partita finita la funzione partita-live
-- (azione di sistema «ufficiale») scrive qui la partita tradotta nella forma che la simulazione ufficiale registra:
-- risultato, statistiche, cronaca con i minuti veri, pagelle, condizione spesa e durata degli infortuni.
-- La simulazione la leggera' da qui invece di ricalcolare la partita col motore di oggi.
alter table public.partite_live add column if not exists ufficiale jsonb;
alter table public.partite_live add column if not exists ufficiale_il timestamptz;
