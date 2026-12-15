-- Sala stampa meno presente (15/12/2026, deciso dal committente; DIARIO-SEASON4 §10).
--
-- 1. Una domanda ogni tre giornate per squadra, prima o dopo la partita. Le giornate si dividono in blocchi di tre
--    (1-3, 4-6, ...) e in ogni blocco la stampa sceglie per ogni squadra UNA giornata e UN momento (prima o dopo la
--    partita), con un sorteggio fisso per squadra, stagione e blocco: nessuno sa in anticipo quando arriva. Le domande
--    di replica (chi viene attaccato da un altro allenatore) restano come prima, una per partita al massimo.
-- 2. Una dichiarazione spontanea a giornata: l'allenatore parla quando vuole, la valuta la stessa AI delle risposte e
--    ha gli stessi effetti (morale, pubblico, rivalita', replica). E' una riga di conferenze_domande con tipo
--    'dichiarazione', legata alla partita in programma della squadra (fixture_id, ordine 2: la domanda prima della
--    partita usa l'ordine 1), cosi' l'indice unico ne permette una sola a giornata.

alter table public.conferenze_domande drop constraint conferenze_domande_tipo_check;
alter table public.conferenze_domande add constraint conferenze_domande_tipo_check
  check (tipo = any (array['pre'::text, 'dopo'::text, 'dichiarazione'::text]));

-- Il turno della stampa: 'pre', 'dopo' o null. Lo legge solo il server (niente accesso agli utenti: chi sapesse il
-- sorteggio saprebbe quando arriva la domanda).
create or replace function private.turno_stampa(p_team_id bigint, p_season_id bigint, p_giornata integer)
returns text
language sql
stable
set search_path to ''
as $function$
  with s as (
    select ((p_giornata - 1) / 3) as blocco,
           abs(hashtext('stampa:' || p_team_id || ':' || p_season_id || ':' || ((p_giornata - 1) / 3))) % 6 as sorteggio
  )
  select case when p_giornata = s.blocco * 3 + 1 + s.sorteggio / 2
              then case when s.sorteggio % 2 = 0 then 'pre' else 'dopo' end end
  from s
$function$;

create or replace function public.turno_stampa(p_team_id bigint, p_season_id bigint, p_giornata integer)
returns text
language sql
stable
security definer
set search_path to ''
as $function$ select private.turno_stampa(p_team_id, p_season_id, p_giornata) $function$;
revoke all on function public.turno_stampa(bigint, bigint, integer) from public, anon, authenticated;
grant execute on function public.turno_stampa(bigint, bigint, integer) to service_role;

CREATE OR REPLACE FUNCTION private.lancia_conferenze_stampa()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_chiave text;
  v_match bigint;
  v_lanciate integer := 0;
begin
  select decrypted_secret into v_chiave from vault.decrypted_secrets where name = 'chiave_simulazione';
  if v_chiave is null then return 0; end if;

  for v_match in
    select m.id
    from public.matches m
    join public.fixtures f on f.id = m.fixture_id
    join public.leagues l on l.id = f.league_id and l.conferenze_stampa
    where m.simulata_il > now() - interval '20 hours'
      -- Basta che UNA squadra con un allenatore umano non abbia ancora le sue domande (ordine 1-2): se l'AI e'
      -- fallita per una sola squadra, si riprova solo per quella (genera salta chi ha gia' le domande).
      and exists (select 1 from public.teams t
                  where t.id in (f.home_team_id, f.away_team_id) and t.user_id is not null and not t.controllata_da_pc
                    -- una domanda ogni tre giornate (15/12/2026): solo chi ha il turno dopo questa partita
                    and private.turno_stampa(t.id, f.season_id, f.giornata) = 'dopo'
                    and not exists (select 1 from public.conferenze_domande d where d.match_id = m.id and d.team_id = t.id and d.ordine < 3))
      -- Nuovo tentativo dopo 3 minuti (quote al minuto dell'AI), fino a 8 volte.
      and not exists (select 1 from private.conferenze_richieste r
                      where r.match_id = m.id and (r.richiesta_il > now() - interval '3 minutes' or r.tentativi >= 8))
    order by m.id
    limit 1
  loop
    insert into private.conferenze_richieste (match_id) values (v_match)
    on conflict (match_id) do update set richiesta_il = now(), tentativi = private.conferenze_richieste.tentativi + 1;
    perform net.http_post(
      url := 'http://api-gw:8000/functions/v1/conferenza-stampa',
      body := jsonb_build_object('azione', 'genera', 'match_id', v_match),
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
      timeout_milliseconds := 60000
    );
    v_lanciate := v_lanciate + 1;
  end loop;
  return v_lanciate;
end;
$function$;

CREATE OR REPLACE FUNCTION private.lancia_conferenze_pre()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_chiave text;
  v_fx bigint;
  v_lanciate integer := 0;
begin
  select decrypted_secret into v_chiave from vault.decrypted_secrets where name = 'chiave_simulazione';
  if v_chiave is null then return 0; end if;

  for v_fx in
    select f.id
    from public.fixtures f
    join public.leagues l on l.id = f.league_id and l.conferenze_stampa and l.stato = 'stagione' and l.fase_carriera = 'normale'
    where f.stato = 'programmata'
      -- Orario della domanda: per ogni partita un momento fisso tra 10 e 5 ore prima della simulazione
      -- (12:00-17:00 per le 22:00), a scatti di 5 minuti, cosi' i giornalisti arrivano a orari diversi.
      and f.data_sim - interval '10 hours' + (abs(hashtext('pre' || f.id::text)) % 61) * interval '5 minutes' <= now()
      and f.data_sim > now() + interval '30 minutes'
      and exists (select 1 from public.teams t
                  where t.id in (f.home_team_id, f.away_team_id) and t.user_id is not null and not t.controllata_da_pc
                    -- una domanda ogni tre giornate (15/12/2026): solo chi ha il turno prima di questa partita; la
                    -- dichiarazione spontanea della stessa giornata non conta come domanda gia' fatta
                    and private.turno_stampa(t.id, f.season_id, f.giornata) = 'pre'
                    and not exists (select 1 from public.conferenze_domande d where d.fixture_id = f.id and d.team_id = t.id and d.tipo = 'pre'))
      and not exists (select 1 from private.conferenze_pre_richieste r
                      where r.fixture_id = f.id and (r.richiesta_il > now() - interval '3 minutes' or r.tentativi >= 8))
    order by f.id
    limit 1
  loop
    insert into private.conferenze_pre_richieste (fixture_id) values (v_fx)
    on conflict (fixture_id) do update set richiesta_il = now(), tentativi = private.conferenze_pre_richieste.tentativi + 1;
    perform net.http_post(
      url := 'http://api-gw:8000/functions/v1/conferenza-stampa',
      body := jsonb_build_object('azione', 'genera_pre', 'fixture_id', v_fx),
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
      timeout_milliseconds := 60000
    );
    v_lanciate := v_lanciate + 1;
  end loop;
  return v_lanciate;
end $function$;

CREATE OR REPLACE FUNCTION private.lancia_risposte_claude()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_chiave text;
  v_tipo text;
  v_id bigint;
begin
  select decrypted_secret into v_chiave from vault.decrypted_secrets where name = 'chiave_simulazione';
  if v_chiave is null then return 0; end if;

  -- 1) domande dei giornalisti: prima 'dopo' (partita passata), poi 'pre' solo se non restano 'dopo' aperte
  select 'domanda', d.id into v_tipo, v_id
  from public.conferenze_domande d
  join public.teams t on t.id = d.team_id and t.gestita_da_claude
  where d.risposta is null and d.scade_il > now() and d.tipo <> 'dichiarazione'
    and d.creata_il + (3 + abs(hashtext(d.id::text)) % 38) * interval '1 minute' <= now()
    and (d.tipo = 'dopo' or not exists (
           select 1 from public.conferenze_domande x
            where x.team_id = d.team_id and x.tipo = 'dopo' and x.risposta is null and x.scade_il > now()))
    and not exists (select 1 from private.risposte_claude_tentativi r
                     where r.tipo = 'domanda' and r.rif_id = d.id and (r.ultimo_il > now() - interval '3 minutes' or r.tentativi >= 6))
  order by (d.tipo = 'dopo') desc, d.id
  limit 1;

  -- 2) richieste dei giocatori
  if v_id is null then
    select 'richiesta', q.id into v_tipo, v_id
    from public.richieste_giocatori q
    join public.teams t on t.id = q.team_id and t.gestita_da_claude
    where q.stato = 'aperta' and q.scade_il > now()
      and q.creata_il + (3 + abs(hashtext(q.id::text)) % 38) * interval '1 minute' <= now()
      and not exists (select 1 from private.risposte_claude_tentativi r
                       where r.tipo = 'richiesta' and r.rif_id = q.id and (r.ultimo_il > now() - interval '3 minutes' or r.tentativi >= 6))
    order by q.id
    limit 1;
  end if;

  if v_id is null then return 0; end if;

  insert into private.risposte_claude_tentativi (tipo, rif_id) values (v_tipo, v_id)
  on conflict (tipo, rif_id) do update set ultimo_il = now(), tentativi = private.risposte_claude_tentativi.tentativi + 1;
  perform net.http_post(
    url := 'http://api-gw:8000/functions/v1/conferenza-stampa',
    body := jsonb_build_object('azione', 'rispondi_claude', 'tipo', v_tipo, 'id', v_id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
    timeout_milliseconds := 90000
  );
  return 1;
end $function$;
