-- Osservatore: apertura in Serie F il 16/12/2026 alle 21:30, dopo la partita (decisione del committente).
-- Fino ad allora spento; alle 21:30 (20:30 UTC: pg_cron gira in GMT) si accende e ogni allenatore riceve la notifica
-- che porta alla pagina per scegliere l'osservatore. Il job si cancella da solo.
update public.leagues set osservatore_attivo = false where id = 65;

create or replace function private.osservatore_apri(p_league_id bigint)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_utente uuid;
  v_n integer := 0;
begin
  if not exists (select 1 from public.leagues where id = p_league_id and osservatore_attivo) then
    update public.leagues set osservatore_attivo = true where id = p_league_id;
    for v_utente in
      select distinct t.user_id from public.teams t where t.league_id = p_league_id and t.user_id is not null
    loop
      perform private.notifica(v_utente, p_league_id, 'sistema', 'Scegli il tuo osservatore',
        'Da stasera c''è l''osservatore: ti dà un giudizio sul potenziale dei giocatori e ti cerca chi vuoi fra gli svincolati. Sceglilo in Gestione → Osservatore.',
        jsonb_build_object('view', 'osservatore'));
      v_n := v_n + 1;
    end loop;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'osservatore-apertura-' || p_league_id;
  return v_n;
end $$;

select cron.schedule('osservatore-apertura-65', '30 20 16 12 *', 'select private.osservatore_apri(65)');
