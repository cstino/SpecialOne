-- Partita live, tappa 2 (docs/DIARIO-SEASON4.md §1): la partita giocata sul server col motore azione per azione.
-- Primo passo: gira IN PARALLELO alla simulazione di oggi, solo nelle leghe con l'interruttore acceso, e non decide
-- nessun risultato. Qui si conserva la partita calcolata: le due squadre com'erano, il seme, gli ordini degli
-- allenatori e il riepilogo. Con squadre + seme + ordini la partita si rigioca identica quando serve.

alter table public.leagues add column if not exists partita_live boolean not null default false;
comment on column public.leagues.partita_live is 'Partita live (Season 4): il server gioca anche la partita azione per azione. Per ora in parallelo, senza decidere i risultati.';

create table if not exists public.partite_live (
  fixture_id bigint primary key references public.fixtures(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  seme bigint not null,
  squadre jsonb not null,                    -- [casa, ospite] cosi' come le vuole il motore (formazioni comprese)
  ordini jsonb not null default '[]'::jsonb, -- [{ t, lato, ordine }] dati dagli allenatori durante la diretta
  riepilogo jsonb not null,                  -- gol, numeri delle squadre e dei giocatori (motore-live: riepilogo)
  inizio timestamptz,                        -- calcio d'inizio della diretta; null finche' gira solo in parallelo
  versione integer not null default 1,       -- sale a ogni ricalcolo
  calcolata_il timestamptz not null default now()
);
create index if not exists partite_live_lega on public.partite_live (league_id);

grant select on public.partite_live to anon;
grant select, insert, update, delete on public.partite_live to authenticated, service_role;
-- Dentro ci sono le formazioni delle due squadre: dal telefono non si legge niente direttamente. Nessuna policy:
-- ci passa solo il server (funzione partita-live), che decide cosa mostrare e quando.
alter table public.partite_live enable row level security;
