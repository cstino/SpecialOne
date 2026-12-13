-- Partita live: tempi supplementari e serie dei rigori (Season 4).
--
-- Finora ogni live durava due tempi fissi. Le eliminatorie possono andare ai supplementari (due tempi piu' corti) e
-- ai rigori (una serie lunga quanto serve): la durata non e' piu' la stessa per tutte.
--   opzioni : con cosa e' stata giocata la partita ({ supplementari, scartoAndata }); serve a rigiocarla uguale.
--   orario  : per ogni tempo, quando comincia e quanto dura in secondi veri dal calcio d'inizio
--             ([{ da, dur, rigori? }]). null = i due tempi di sempre. Lo scrive la funzione partita-live a ogni
--             ricalcolo (un ordine puo' aggiungere o togliere i supplementari).
-- Il telefono riceve l'orario un tempo alla volta: i primi due sempre, gli altri solo quando il precedente e' finito,
-- cosi' non sa in anticipo se la partita andra' oltre il novantesimo.

alter table public.partite_live
  add column if not exists opzioni jsonb,
  add column if not exists orario jsonb;

-- l'orario di una partita: quello scritto, oppure i due tempi di sempre
create or replace function private.partita_live_orario(p_orario jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  select coalesce(nullif(p_orario, 'null'::jsonb), (
    select jsonb_build_array(
      jsonb_build_object('da', 0, 'dur', (t->>'tempo')::numeric),
      jsonb_build_object('da', (t->>'tempo')::numeric + (t->>'intervallo')::numeric, 'dur', (t->>'tempo')::numeric))
    from (select private.partita_live_tempi() as t) x))
$$;

-- quanti secondi veri dura tutta la partita
create or replace function private.partita_live_durata(p_orario jsonb)
returns numeric language sql immutable set search_path to '' as $$
  select max((e->>'da')::numeric + (e->>'dur')::numeric) from jsonb_array_elements(private.partita_live_orario(p_orario)) e
$$;

create or replace function public.partita_live_guarda(p_fixture_id bigint, p_da_tm integer default 0, p_da_k integer default 0)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_pl public.partite_live;
  v_t jsonb := private.partita_live_tempi();
  v_o jsonb;
  v_durata numeric;
  v_passati numeric;
  v_pezzi jsonb;
  v_bloccato boolean;
  v_lato integer;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Devi essere autenticato.';
  end if;
  select * into v_pl from public.partite_live where fixture_id = p_fixture_id;
  if not found then
    return jsonb_build_object('stato', 'assente');
  end if;
  if not exists (select 1 from public.teams t where t.league_id = v_pl.league_id and t.user_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'Non fai parte di questa lega.';
  end if;
  if v_pl.inizio is null then
    return jsonb_build_object('stato', 'assente');
  end if;

  v_o := private.partita_live_orario(v_pl.orario);
  v_durata := private.partita_live_durata(v_pl.orario);
  v_passati := extract(epoch from (clock_timestamp() - v_pl.inizio));
  -- prima del calcio d'inizio le formazioni restano coperte: si sa solo quando comincia
  if v_passati < -(v_t->>'orizzonte')::numeric then
    return jsonb_build_object('stato', 'attesa', 'inizio', v_pl.inizio, 'ora', clock_timestamp(), 'tempi', v_t, 'intro', 40,
      'presentazione', case when v_passati >= -45 then v_pl.presentazione end);
  end if;

  -- da che parte sta chi guarda: 0 casa, 1 ospite, null se la partita non e' sua (serve al pannello degli ordini)
  select case when f.home_team_id = t.id then 0 else 1 end into v_lato
  from public.fixtures f join public.teams t on t.id in (f.home_team_id, f.away_team_id)
  where f.id = p_fixture_id and t.user_id = auth.uid() limit 1;

  v_bloccato := v_pl.blocco_tm is not null and v_pl.blocco_il > clock_timestamp() - interval '20 seconds';
  -- un pezzo si consegna quando manca meno dell'orizzonte al suo inizio: l'inizio del suo tempo piu' k pezzi
  select coalesce(jsonb_agg(z.dati order by z.tm, z.k), '[]'::jsonb) into v_pezzi
  from public.partite_live_pezzi z
  where z.fixture_id = p_fixture_id
    and (z.tm > p_da_tm or (z.tm = p_da_tm and z.k >= p_da_k))
    and z.tm < jsonb_array_length(v_o)
    and (v_o->z.tm->>'da')::numeric + z.k * (v_t->>'pezzo')::numeric <= v_passati + (v_t->>'orizzonte')::numeric
    and not (v_bloccato and (z.tm > v_pl.blocco_tm or (z.tm = v_pl.blocco_tm and z.k >= v_pl.blocco_k)));

  return jsonb_build_object(
    'stato', case when v_passati >= v_durata then 'finita' else 'in_corso' end,
    'inizio', v_pl.inizio, 'ora', clock_timestamp(), 'tempi', v_t, 'versione', v_pl.versione,
    -- l'orario, un tempo alla volta: i due regolamentari sempre, i successivi solo quando il precedente e' finito
    'orario', (select jsonb_agg(e order by o) from jsonb_array_elements(v_o) with ordinality as x(e, o)
               where o <= 2 or v_passati >= (v_o->(o - 2)::int->>'da')::numeric + (v_o->(o - 2)::int->>'dur')::numeric),
    -- la partita puo' andare oltre il novantesimo (eliminatorie): finito un tempo, il telefono aspetta il verdetto
    'prolungabile', coalesce((v_pl.opzioni->>'supplementari')::boolean, false),
    'giocatori', v_pl.giocatori,
    'squadre', (select jsonb_agg(jsonb_build_object('nome', s->>'nome', 'sigla', s->>'sigla') order by o) from jsonb_array_elements(v_pl.squadre) with ordinality as x(s, o)),
    'lato', v_lato,
    -- le frasi veloci: a tutti le ultime dette (la pagina mostra solo quelle che non ha ancora visto); a ogni
    -- allenatore lo stato del suo arbitro, mai quello dell'avversario
    'frasi', (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from (select x, o from jsonb_array_elements(v_pl.frasi) with ordinality as t(x, o) order by o desc limit 6) u),
    'arbitro', case when v_lato is not null then v_pl.arbitro -> v_lato end,
    -- a partita finita si riconsegna anche la presentazione: serve a chi la rivede dall'intro
    'presentazione', case when v_passati >= v_durata then v_pl.presentazione end,
    'pezzi', v_pezzi
  );
end;
$function$;

create or replace function public.partita_live_elenco(p_league_id bigint)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Devi essere autenticato.';
  end if;
  if not exists (select 1 from public.teams t where t.league_id = p_league_id and t.user_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'Non fai parte di questa lega.';
  end if;
  -- ogni partita dura quanto dice il suo orario: due tempi, oppure anche supplementari e rigori
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'fixture_id', f.id, 'giornata', f.giornata, 'casa', f.home_team_id, 'ospite', f.away_team_id, 'inizio', pl.inizio,
      'stato', case when clock_timestamp() < pl.inizio then 'attesa'
                    when clock_timestamp() < pl.inizio + make_interval(secs => private.partita_live_durata(pl.orario)) then 'in_corso' else 'finita' end,
      'gol', case when clock_timestamp() >= pl.inizio + make_interval(secs => private.partita_live_durata(pl.orario)) then pl.riepilogo->'gol' end,
      'rigori', case when clock_timestamp() >= pl.inizio + make_interval(secs => private.partita_live_durata(pl.orario)) then pl.riepilogo->'rigori' end
    ) order by pl.inizio desc, f.id)
    from public.partite_live pl
    join public.fixtures f on f.id = pl.fixture_id
    where pl.league_id = p_league_id and pl.inizio is not null and pl.inizio > clock_timestamp() - interval '24 hours'
  ), '[]'::jsonb);
end;
$function$;

-- La registrazione ufficiale aspetta che le live della giornata siano finite davvero (definizione riletta dal
-- database il 15/11 e cambiata solo nella condizione d'attesa).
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
          -- e nessuna partita live di quella giornata e' ancora in corso: con i supplementari e i rigori una
          -- partita puo' durare qualche minuto in piu', e va registrata solo a fischio finale (piu' un margine)
          and not exists (
            select 1 from public.partite_live pl
            join public.fixtures g on g.id = pl.fixture_id
            where g.league_id = l.id and g.giornata = f.giornata and g.season_id = f.season_id and pl.inizio is not null
              and pl.inizio + make_interval(secs => private.partita_live_durata(pl.orario) + 20) > now()
          )
      )
    order by l.id
  loop
    perform net.http_post(
      -- Season 4: le leghe con la partita live registrano la partita giocata dal vivo (funzione simula-giornata-s4)
      url := 'http://api-gw:8000/functions/v1/' || case when (select l.partita_live from public.leagues l where l.id = v_lega) then 'simula-giornata-s4' else 'simula-giornata' end,
      body := jsonb_build_object('league_id', v_lega),
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
      timeout_milliseconds := 120000
    );
    v_lanciate := v_lanciate + 1;
  end loop;
  return v_lanciate;
end;
$function$;
