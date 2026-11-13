-- Partita live, tappa 2: il server gioca in parallelo le partite di una giornata tre minuti prima dell'orario.
-- Vale solo per le leghe con leagues.partita_live acceso (oggi LegaBot). Non decide nessun risultato: la
-- simulazione di sempre parte all'orario come prima; qui si riempie soltanto partite_live per confrontare.
create or replace function private.prepara_partite_live()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chiave text;
  r record;
  v_lanciate integer := 0;
begin
  select decrypted_secret into v_chiave from vault.decrypted_secrets where name = 'chiave_simulazione';
  if v_chiave is null then return 0; end if;

  for r in
    select f.league_id, f.giornata
    from public.fixtures f
    join public.leagues l on l.id = f.league_id
    where l.partita_live
      and l.stato = 'stagione'
      and f.stato = 'programmata'
      and f.data_sim > now()
      and f.data_sim <= now() + interval '3 minutes'
      and not exists (select 1 from public.partite_live p where p.fixture_id = f.id)
    group by f.league_id, f.giornata
  loop
    perform net.http_post(
      url := 'http://api-gw:8000/functions/v1/partita-live',
      body := jsonb_build_object('azione', 'prepara', 'league_id', r.league_id, 'giornata', r.giornata),
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
      timeout_milliseconds := 60000
    );
    v_lanciate := v_lanciate + 1;
  end loop;
  return v_lanciate;
end;
$$;

revoke all on function private.prepara_partite_live() from public, anon, authenticated;

select cron.schedule('prepara-partite-live', '* * * * *', 'select private.prepara_partite_live();');
