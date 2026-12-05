-- Riposo delle squadre ferme: il registro private.riposo_applicato era per (lega, giornata, squadra), senza la
-- stagione. Una squadra che aveva riposato alla giornata 27 della stagione prima risultava "già riposata" anche alla
-- giornata 27 della stagione nuova, e non recuperava niente (5/12/2026: ACL NotFound, Hage No Dūche e
-- Ho chi minh city in Serie F, giornate 27 e 28 della Season 3, i turni prima dei quarti).
-- Ora il registro tiene la stagione. Le righe vecchie ricevono la stagione in cui sono state scritte.

alter table private.riposo_applicato add column season_id bigint references public.seasons(id) on delete cascade;

update private.riposo_applicato r
set season_id = (
  select s.id from public.seasons s
  where s.league_id = r.league_id and s.creata_il <= r.applicato_il
  order by s.creata_il desc limit 1)
where r.season_id is null;

-- Righe che non si possono attribuire a nessuna stagione (non dovrebbero esistere): senza stagione non servono più.
delete from private.riposo_applicato where season_id is null;

alter table private.riposo_applicato alter column season_id set not null;
alter table private.riposo_applicato drop constraint riposo_applicato_pkey;
alter table private.riposo_applicato add primary key (league_id, season_id, giornata, team_id);

create or replace function public.applica_riposo_squadre(p_league_id bigint, p_giornata integer)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_valori jsonb;
  v_squadre integer;
  v_stagione bigint;
begin
  select id into v_stagione from public.seasons where league_id = p_league_id and stato = 'in_corso' order by numero desc limit 1;
  if v_stagione is null then return 0; end if;

  -- Solo se la lega ha davvero una giornata con quel numero (altrimenti nessuno "riposa", e' solo una giornata che non esiste).
  if not exists (select 1 from public.fixtures f where f.season_id = v_stagione and f.giornata = p_giornata) then
    return 0;
  end if;

  with riposano as (
    select t.id
    from public.teams t
    where t.league_id = p_league_id and t.attiva
      and not exists (
        select 1 from public.fixtures f
        where f.season_id = v_stagione and f.giornata = p_giornata
          and (f.home_team_id = t.id or f.away_team_id = t.id))
  ), nuovi as (
    insert into private.riposo_applicato (league_id, season_id, giornata, team_id)
    select p_league_id, v_stagione, p_giornata, r.id from riposano r
    on conflict do nothing
    returning team_id
  )
  select count(*)::int,
         jsonb_agg(jsonb_build_object(
           'id', pi.id,
           'condizione', case
              when pi.infortunato_fino_a > 0 then (case when pi.infortunato_fino_a = 1 then 65 else pi.condizione end)
              else least(100, pi.condizione + 45) end,
           'infortunato_fino_a', greatest(0, pi.infortunato_fino_a - 1)))
  into v_squadre, v_valori
  from nuovi n join public.player_instances pi on pi.team_id = n.team_id and not pi.ritirato;

  if v_valori is not null then
    perform public.aggiorna_condizione_rosa(p_league_id, v_valori);
  end if;
  return coalesce(jsonb_array_length(v_valori), 0);
end
$function$;
