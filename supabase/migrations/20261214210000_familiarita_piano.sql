-- Familiarita' col piano partita (14 dicembre 2026).
--
-- Nelle leghe con la partita live le vecchie tattiche di squadra (lo stile di gioco) non contano piu': la meta'
-- «stile» dell'indice FTSG diventa la meta' «piano», cioe' quante partite la squadra ha giocato con la stessa
-- coppia piano d'attacco + stile di difesa. Mentalita' e velocita' di manovra restano libere: si ritoccano anche
-- durante la partita e non costano familiarita'.
--
-- Stessa regola dello stile (stile_xp): ogni partita giocata con una coppia vale +1 per quella coppia, 5 partite
-- = 100%. Cambiare coppia non cancella niente: si riparte dal contatore che la coppia nuova ha gia'.
-- Il motore live (motore-live/motore.js) legge la media modulo + piano e toglie fino a 1,5 punti alle giocate
-- dei giocatori di movimento (CFG.FAM_MALUS), come il motore vecchio fa col malus di familiarita'.

create table if not exists public.piano_xp (
  team_id         bigint not null references public.teams(id) on delete cascade,
  league_id       bigint not null references public.leagues(id) on delete cascade,
  attacco         text not null,
  difesa          text not null,
  partite_giocate smallint not null default 0 check (partite_giocate >= 0),
  aggiornata_il   timestamptz not null default now(),
  primary key (team_id, attacco, difesa)
);

alter table public.piano_xp enable row level security;

-- Come formation_xp (20261004130000): la legge solo il proprietario della squadra. Il contatore dice con che piano
-- una squadra gioca da settimane, e gli avversari non devono saperlo prima della partita.
create policy "piano_xp_lettura" on public.piano_xp
  for select to authenticated
  using (exists (select 1 from public.teams t where t.id = piano_xp.team_id and t.user_id = (select auth.uid())));

grant select on public.piano_xp to anon;
grant select, insert, update, delete on public.piano_xp to authenticated, service_role;

-- Ogni partita registrata in una lega con la partita live: +1 alla coppia attacco + difesa che le due squadre
-- hanno nel piano in quel momento (senza piano salvato vale equilibrato + equilibrato, come nel motore).
create or replace function private.avanza_piano_xp()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_casa   bigint;
  v_ospite bigint;
begin
  if not exists (select 1 from public.leagues l where l.id = new.league_id and l.partita_live) then
    return new;
  end if;
  select f.home_team_id, f.away_team_id into v_casa, v_ospite from public.fixtures f where f.id = new.fixture_id;
  if v_casa is null then
    return new;
  end if;

  insert into public.piano_xp (team_id, league_id, attacco, difesa, partite_giocate)
  select t.id, new.league_id, coalesce(tp.attacco, 'equilibrato'), coalesce(tp.difesa, 'equilibrato'), 1
  from (values (v_casa), (v_ospite)) as t(id)
  left join public.team_piano tp on tp.team_id = t.id
  on conflict (team_id, attacco, difesa) do update set
    partite_giocate = least(32767, public.piano_xp.partite_giocate + 1),
    aggiornata_il = now();
  return new;
end;
$function$;

drop trigger if exists matches_avanza_piano_xp on public.matches;
create trigger matches_avanza_piano_xp
  after insert on public.matches
  for each row execute function private.avanza_piano_xp();

-- Partenza: la coppia di oggi vale le partite gia' giocate nella lega, fino a 5. Cosi' chi gioca da tempo non
-- perde niente all'accensione, e chi non ha ancora giocato parte da zero come per il modulo.
insert into public.piano_xp (team_id, league_id, attacco, difesa, partite_giocate)
select t.id, t.league_id, coalesce(tp.attacco, 'equilibrato'), coalesce(tp.difesa, 'equilibrato'),
       least(5, (select count(*) from public.fixtures f join public.matches m on m.fixture_id = f.id
                 where f.league_id = t.league_id and (f.home_team_id = t.id or f.away_team_id = t.id)))::smallint
from public.teams t
join public.leagues l on l.id = t.league_id and l.partita_live
left join public.team_piano tp on tp.team_id = t.id
on conflict (team_id, attacco, difesa) do nothing;
