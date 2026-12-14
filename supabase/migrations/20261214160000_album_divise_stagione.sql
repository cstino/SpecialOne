begin;

-- ============================================================
--  FIGURINE COI MEZZI BUSTI IN DIVISA: LA COPIA DI FINE STAGIONE
--
--  Decisione del 16/11/2026 (docs/DIARIO-SEASON4.md): le figurine mostrano il
--  mezzo busto in divisa delle formazioni della live, disegnato sul momento.
--  Finche' la stagione e' aperta si usa la divisa attuale della squadra della
--  figurina (team_divise, sponsor compresi) e il suo stemma; quando la
--  stagione si chiude se ne salva una copia, e l'album di quella stagione
--  resta cosi' per sempre.
--
--  La copia la fa un trigger sul passaggio di seasons.stato a 'conclusa',
--  cosi' vale qualunque sia la funzione che chiude la stagione.
--  Le stagioni chiuse prima di oggi non hanno la copia: i loro album
--  restano con le foto di prima.
-- ============================================================

create table public.album_divise_stagione (
  league_id  bigint not null references public.leagues (id) on delete cascade,
  stagione   smallint not null,
  team_id    bigint not null references public.teams (id) on delete cascade,
  divise     jsonb,
  stemma_url text,
  salvata_il timestamptz not null default now(),
  primary key (league_id, stagione, team_id)
);

comment on table public.album_divise_stagione is
  'Divise e stemma di ogni squadra alla chiusura di una stagione: le figurine di quell''album si disegnano con questi per sempre.';

alter table public.album_divise_stagione enable row level security;
create policy album_divise_stagione_lettura on public.album_divise_stagione for select using (true);

grant select on public.album_divise_stagione to anon;
grant select, insert, update, delete on public.album_divise_stagione to authenticated, service_role;

create or replace function private.album_copia_divise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.album_divise_stagione (league_id, stagione, team_id, divise, stemma_url)
  select new.league_id, new.numero, t.id, d.divise, t.stemma_url
  from public.teams t
  left join public.team_divise d on d.team_id = t.id
  where t.league_id = new.league_id
  on conflict do nothing;
  return new;
end;
$$;

revoke all on function private.album_copia_divise() from public, anon, authenticated;

create trigger seasons_album_copia_divise
  after update of stato on public.seasons
  for each row
  when (new.stato = 'conclusa' and old.stato is distinct from 'conclusa')
  execute function private.album_copia_divise();

commit;
