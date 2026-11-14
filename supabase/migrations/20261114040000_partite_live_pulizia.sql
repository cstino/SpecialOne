-- Partita live: i pezzi di una partita servono solo mentre la si guarda (e per rivedere il finale il giorno dopo).
-- Ogni partita ne ha 150: senza pulizia crescerebbero di un migliaio a sera per lega. Il lavoro che prepara le
-- partite, prima di lanciarle, butta i pezzi di quelle cominciate da piu' di due giorni. La riga di partite_live
-- (squadre, seme, ordini, riepilogo) resta: con quella la partita si rigioca identica quando serve.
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
  delete from public.partite_live_pezzi z
  using public.partite_live pl
  where pl.fixture_id = z.fixture_id and pl.inizio < now() - interval '2 days';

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
