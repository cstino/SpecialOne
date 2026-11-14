-- Partita live: l'elenco delle partite che si possono guardare in una lega (quelle con un calcio d'inizio nelle
-- ultime 24 ore o in arrivo). Solo chi gioca, orario e stato: niente formazioni, niente risultato prima della fine.
create or replace function public.partita_live_elenco(p_league_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t jsonb := private.partita_live_tempi();
  v_durata numeric := 2 * (v_t->>'tempo')::numeric + (v_t->>'intervallo')::numeric;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Devi essere autenticato.';
  end if;
  if not exists (select 1 from public.teams t where t.league_id = p_league_id and t.user_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'Non fai parte di questa lega.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'fixture_id', f.id, 'giornata', f.giornata, 'casa', f.home_team_id, 'ospite', f.away_team_id, 'inizio', pl.inizio,
      'stato', case when clock_timestamp() < pl.inizio then 'attesa'
                    when clock_timestamp() < pl.inizio + make_interval(secs => v_durata) then 'in_corso' else 'finita' end,
      'gol', case when clock_timestamp() >= pl.inizio + make_interval(secs => v_durata) then pl.riepilogo->'gol' end
    ) order by pl.inizio desc, f.id)
    from public.partite_live pl
    join public.fixtures f on f.id = pl.fixture_id
    where pl.league_id = p_league_id and pl.inizio is not null and pl.inizio > clock_timestamp() - interval '24 hours'
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.partita_live_elenco(bigint) from public, anon;
grant execute on function public.partita_live_elenco(bigint) to authenticated;
