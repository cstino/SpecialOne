-- Il mercato apre a orario fisso, le 21:30 (Europe/Rome) del giorno dell'ultima partita (committente, 20/12/2026).
-- Prima apriva 30 minuti dopo la registrazione dell'ultima partita (alle 21:38 o 21:40 a seconda della sera).
-- Se a quell'ora la partita non e' ancora registrata (supplementari, rigori, ritardi), apre appena lo e':
-- non si fa mercato a partita in corso. La chiusura resta 2 ore prima della partita successiva.
CREATE OR REPLACE FUNCTION private.mercato_aperto_lega(p_league_id bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with ciclo as (
    select
      (select max(m.simulata_il)
       from public.matches m
       join public.fixtures f on f.id = m.fixture_id
       where f.league_id = p_league_id) as ultima_partita_il,
      (select min(f.data_sim)
       from public.fixtures f
       where f.league_id = p_league_id and f.stato = 'programmata') as prossima_partita_il
  )
  select not coalesce((select l.mercato_bloccato from public.leagues l where l.id = p_league_id), false)
  and (
    exists (
      select 1 from private.mercato_override_admin o
      where o.league_id = p_league_id
        and o.giorno = (now() at time zone 'Europe/Rome')::date
    ) or coalesce(
      (select now() >= greatest(
                 ultima_partita_il,
                 (((ultima_partita_il at time zone 'Europe/Rome')::date + time '21:30') at time zone 'Europe/Rome'))
               and now() < prossima_partita_il - interval '2 hours'
       from ciclo
       where ultima_partita_il is not null and prossima_partita_il is not null),
      (now() at time zone 'Europe/Rome')::time >= time '21:30'
        or (now() at time zone 'Europe/Rome')::time < time '19:00'
    )
  );
$function$;
