-- Season 4, partita live: nelle leghe con la partita live la giornata «vera» (risultati, cronaca, classifica) esce
-- solo a diretta finita. La diretta parte a data_sim e dura due tempi piu' l'intervallo (5 minuti e 20 secondi):
-- la simulazione si lancia 6 minuti dopo data_sim, cosi' nessuno legge il risultato mentre la partita e' in onda.
-- Le altre leghe non cambiano di un secondo.
CREATE OR REPLACE FUNCTION private.simula_giornata_notturna()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_chiave text;
  v_lega bigint;
  v_lanciate integer := 0;
begin
  select decrypted_secret into v_chiave
  from vault.decrypted_secrets
  where name = 'chiave_simulazione';

  if v_chiave is null then
    raise exception using errcode = '55000',
      message = 'Manca il segreto chiave_simulazione nel vault: il cron non puo'' autenticarsi.';
  end if;

  for v_lega in
    select l.id
    from public.leagues l
    where l.stato = 'stagione'
      and l.fase_carriera = 'normale'
      and exists (
        select 1 from public.fixtures f
        where f.league_id = l.id
          and f.stato = 'programmata'
          and f.data_sim <= now() - case when l.partita_live then interval '6 minutes' else interval '0' end
      )
    order by l.id
  loop
    perform net.http_post(
      url := 'http://api-gw:8000/functions/v1/simula-giornata',
      body := jsonb_build_object('league_id', v_lega),
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
      timeout_milliseconds := 120000
    );
    v_lanciate := v_lanciate + 1;
  end loop;
  return v_lanciate;
end;
$function$;
