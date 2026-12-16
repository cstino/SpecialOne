-- Osservatore (docs/decisioni-osservatore.md, 16/12/2026): sezione nuova del menu Gestione.
-- Tre livelli con stipendio fisso che pesa sul tetto ingaggi; giudizio sul potenziale dei giocatori non del vivaio
-- (mai il numero, sempre con un margine d'errore); una richiesta di svincolato ogni 4 giornate, con prelazione.
-- Le funzioni esistenti toccate (monte_ingaggi, capienza_squadra, estrai_svincolati_lega) sono riscritte dalla
-- definizione viva del 16/12/2026.

-- 1. Interruttore per lega --------------------------------------------------------------------------------------------
alter table public.leagues add column if not exists osservatore_attivo boolean not null default false;
update public.leagues set osservatore_attivo = true where id = 65;

-- 2. Tabelle ------------------------------------------------------------------------------------------------------------
create table if not exists public.osservatori (
  team_id      bigint primary key references public.teams(id) on delete cascade,
  league_id    bigint not null references public.leagues(id) on delete cascade,
  livello      smallint not null check (livello between 1 and 3),
  ingaggio     bigint not null check (ingaggio > 0),
  dal_stagione smallint not null,
  -- Il seme fissa gli errori: stesso osservatore, stesso giocatore, stesso giudizio. Cambia col livello.
  seme         integer not null default (floor(random() * 2147483647))::integer,
  creato_il    timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index if not exists osservatori_league_idx on public.osservatori (league_id);
alter table public.osservatori enable row level security;
drop policy if exists osservatori_lettura on public.osservatori;
create policy osservatori_lettura on public.osservatori for select to authenticated
  using (team_id in (select t.id from public.teams t where t.user_id = (select auth.uid())));
grant select on public.osservatori to anon;
grant select, insert, update, delete on public.osservatori to authenticated, service_role;

create table if not exists public.osservatore_richieste (
  id               bigint generated always as identity primary key,
  league_id        bigint not null references public.leagues(id) on delete cascade,
  team_id          bigint not null references public.teams(id) on delete cascade,
  stagione         smallint not null,
  giornata         integer not null,
  ruolo            text not null,
  fascia           text not null check (fascia in ('giovane', 'pieno', 'esperto')),
  player_id        bigint not null references public.players(id) on delete restrict,
  prelazione_fino  timestamptz not null,
  -- in_prelazione: solo chi l'ha cercato puo' firmarlo; firmata; al_mercato: entrato nell'estrazione delle 21:30;
  -- scaduta: nel frattempo non era piu' libero.
  stato            text not null default 'in_prelazione' check (stato in ('in_prelazione', 'firmata', 'al_mercato', 'scaduta')),
  creata_il        timestamptz not null default now()
);
create index if not exists osservatore_richieste_team_idx on public.osservatore_richieste (team_id, creata_il desc);
create index if not exists osservatore_richieste_attive_idx on public.osservatore_richieste (league_id) where stato = 'in_prelazione';
alter table public.osservatore_richieste enable row level security;
drop policy if exists osservatore_richieste_lettura on public.osservatore_richieste;
create policy osservatore_richieste_lettura on public.osservatore_richieste for select to authenticated
  using (team_id in (select t.id from public.teams t where t.user_id = (select auth.uid())));
grant select on public.osservatore_richieste to anon;
grant select, insert, update, delete on public.osservatore_richieste to authenticated, service_role;

-- 3. Parametri ----------------------------------------------------------------------------------------------------------
-- Stipendio: percentuale del tetto ingaggi (in Serie F, tetto 80 M€: 1 / 2,5 / 5 M€), arrotondato a 100.000 €.
create or replace function private.osservatore_ingaggio(p_league_id bigint, p_livello smallint)
returns bigint language sql stable set search_path to '' as $$
  select (round(l.tetto_ingaggi * case p_livello when 1 then 0.0125 when 2 then 0.03125 else 0.0625 end / 100000) * 100000)::bigint
  from public.leagues l where l.id = p_league_id
$$;

-- Quante volte su 10 sbaglia il giudizio (5, 3, 1) e quante volte rispetta la richiesta di svincolato (5, 7, 9).
create or replace function private.osservatore_errore(p_livello smallint)
returns numeric language sql immutable set search_path to '' as $$
  select case p_livello when 1 then 0.5 when 2 then 0.3 else 0.1 end
$$;

create or replace function private.osservatore_nome(p_livello smallint)
returns text language sql immutable set search_path to '' as $$
  select case p_livello when 1 then 'Economico' when 2 then 'Medio' else 'Top' end
$$;

-- Categoria del potenziale: 0 nulla di eccezionale (< 75), 1 nella media (75-79), 2 campione (80-85), 3 leggenda (86+).
create or replace function private.categoria_potenziale(p_potenziale integer)
returns smallint language sql immutable set search_path to '' as $$
  select case when p_potenziale >= 86 then 3 when p_potenziale >= 80 then 2 when p_potenziale >= 75 then 1 else 0 end::smallint
$$;

-- 4. Monte ingaggi: lo stipendio dell'osservatore pesa sul tetto come un giocatore -----------------------------------
CREATE OR REPLACE FUNCTION private.monte_ingaggi(p_team_id bigint, p_stagione smallint)
 RETURNS bigint
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce((
    select sum(ingaggio) from public.player_instances
    where team_id = p_team_id and not ritirato
      -- l'anno dell'opzione del giocatore conta: puo' esercitarla lui (quella della squadra conta se esercitata)
      and contratto_scadenza + case when opzione_contratto = 'giocatore' then 1 else 0 end >= p_stagione
  ), 0)::bigint
  + coalesce((
    select sum(ingaggio) from public.vivaio_prospetti where team_id = p_team_id
  ), 0)::bigint
  -- Svincolati che il club paga ancora: contano fino alla scadenza del loro
  -- contratto o finche' un'altra squadra non li prende (team_id torna valorizzato).
  -- Dalla stagione dopo lo svincolo pesano a meta' (contratti pluriennali, diario Season 3 §12).
  + coalesce((
    select sum(private.peso_svincolato(ingaggio, peso_stagione, p_stagione)) from public.player_instances
    where peso_team_id = p_team_id and team_id is null and not ritirato and contratto_scadenza >= p_stagione
  ), 0)::bigint
  -- Osservatore (16/12/2026): stipendio fisso, si rinnova da solo di stagione in stagione finche' non lo si licenzia.
  + coalesce((
    select o.ingaggio from public.osservatori o where o.team_id = p_team_id and o.dal_stagione <= p_stagione
  ), 0)::bigint
$function$;

CREATE OR REPLACE FUNCTION public.capienza_squadra(p_league_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_team public.teams;
  v_stagione smallint;
  v_monte bigint;
  v_tetto bigint;
  v_rosa integer;
begin
  select * into v_team from public.teams
  where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;

  select tetto_ingaggi into v_tetto from public.leagues where id = p_league_id;
  v_stagione := private.stagione_contratto(p_league_id);
  v_monte := private.monte_ingaggi(v_team.id, v_stagione);
  select count(*) into v_rosa from public.player_instances where team_id = v_team.id;

  return jsonb_build_object(
    'stagione', v_stagione,
    'tetto', v_tetto,
    'monte', v_monte,
    'capienza', v_tetto - v_monte - private.ingaggi_impegnati_aste(v_team.id, null),
    'rosa', v_rosa,
    'slot_liberi', private.rosa_massima() - v_rosa,
    'peso_svincolati', coalesce((
      select sum(private.peso_svincolato(ingaggio, peso_stagione, v_stagione)) from public.player_instances
      where peso_team_id = v_team.id and team_id is null and not ritirato and contratto_scadenza >= v_stagione
    ), 0)::bigint,
    'osservatore', coalesce((
      select o.ingaggio from public.osservatori o where o.team_id = v_team.id and o.dal_stagione <= v_stagione
    ), 0)::bigint
  );
end;
$function$;

-- 5. Ingaggio e licenziamento ---------------------------------------------------------------------------------------------
create or replace function public.osservatore_ingaggia(p_league_id bigint, p_livello smallint)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_attuale public.osservatori;
  v_ingaggio bigint;
  v_stagione smallint;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.archiviata or v_lega.stato not in ('stagione', 'conclusa') then
    raise exception using errcode = '55000', message = 'L''osservatore si ingaggia a stagione avviata.';
  end if;
  if p_livello not between 1 and 3 then
    raise exception using errcode = '22023', message = 'Livello inesistente.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;

  select * into v_attuale from public.osservatori where team_id = v_team.id for update;
  if found then
    if v_lega.fase_carriera <> 'offseason' then
      raise exception using errcode = '55000', message = 'L''osservatore si cambia solo in off-season.';
    end if;
    if v_attuale.livello = p_livello then
      raise exception using errcode = '22023', message = 'Hai già questo osservatore.';
    end if;
  end if;

  v_ingaggio := private.osservatore_ingaggio(p_league_id, p_livello);
  v_stagione := private.stagione_contratto(p_league_id);
  -- Conta solo la differenza con lo stipendio di oggi: chi passa a un osservatore meno caro libera spazio.
  perform private.verifica_capienza(v_team.id, v_ingaggio - coalesce(case when v_attuale.dal_stagione <= v_stagione then v_attuale.ingaggio end, 0), v_stagione);

  insert into public.osservatori (team_id, league_id, livello, ingaggio, dal_stagione)
  values (v_team.id, p_league_id, p_livello, v_ingaggio, v_stagione)
  on conflict (team_id) do update
    set livello = excluded.livello, ingaggio = excluded.ingaggio,
        dal_stagione = least(public.osservatori.dal_stagione, excluded.dal_stagione),
        seme = (floor(random() * 2147483647))::integer, aggiornato_il = now();

  insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
  values (p_league_id, v_team.id, 'osservatore_ingaggio', -v_ingaggio,
          'Osservatore ' || lower(private.osservatore_nome(p_livello)) || ': ' || private.in_milioni(v_ingaggio)
          || ' M€ di stipendio a stagione, dalla stagione ' || v_stagione, 0);

  return jsonb_build_object('livello', p_livello, 'ingaggio', v_ingaggio);
end $$;

create or replace function public.osservatore_licenzia(p_league_id bigint)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_attuale public.osservatori;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.fase_carriera <> 'offseason' then
    raise exception using errcode = '55000', message = 'L''osservatore si licenzia solo in off-season.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  delete from public.osservatori where team_id = v_team.id returning * into v_attuale;
  if v_attuale.team_id is null then
    raise exception using errcode = 'P0002', message = 'Non hai un osservatore.';
  end if;
  insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
  values (p_league_id, v_team.id, 'osservatore_licenziato', v_attuale.ingaggio,
          'Osservatore ' || lower(private.osservatore_nome(v_attuale.livello)) || ' licenziato: si liberano '
          || private.in_milioni(v_attuale.ingaggio) || ' M€ di stipendio', 0);
end $$;

-- 6. Giudizio sul potenziale ---------------------------------------------------------------------------------------------
-- Mai il numero. Solo la squadra che ha l'osservatore, solo giocatori non del vivaio.
create or replace function public.osservatore_giudizio(p_league_id bigint, p_player_id bigint)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  v_oss public.osservatori;
  v_vivaio boolean;
  v_overall integer;
  v_eta integer;
  v_pot integer;
  v_cat smallint;
  v_h bigint;
begin
  select o.* into v_oss from public.osservatori o
  join public.teams t on t.id = o.team_id
  join public.leagues l on l.id = o.league_id
  where o.league_id = p_league_id and t.user_id = (select auth.uid()) and l.osservatore_attivo;
  if not found then return null; end if;

  -- Del vivaio = ragazzo ancora in cantera o all'asta UNDER (nessuna istanza in lega): li valuta il vivaio.
  -- Chi e' stato promosso in prima squadra ha un'istanza e lo giudica l'osservatore come tutti.
  select coalesce(p.origine_vivaio, false) and pi.id is null, coalesce(pi.overall_corrente, fap.overall_corrente, p.overall),
         coalesce(pi.eta_corrente, fap.eta_corrente, p.eta)
    into v_vivaio, v_overall, v_eta
  from public.players p
  left join public.player_instances pi on pi.league_id = p_league_id and pi.player_id = p.id
  left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
  where p.id = p_player_id;
  if not found or coalesce(v_vivaio, false) then return null; end if;

  v_pot := private.potenziale(p_league_id, p_player_id);
  -- Dai 30 anni si cala soltanto: il massimo e' gia' stato dato.
  if v_overall >= v_pot or v_eta >= 30 then
    return jsonb_build_object('giudizio', 'raggiunto', 'livello', v_oss.livello);
  end if;

  v_cat := private.categoria_potenziale(v_pot);
  -- Errore fisso per la coppia (osservatore, giocatore): la cifra del hash decide se sbaglia, un'altra in che verso.
  v_h := abs(hashtextextended(v_oss.seme::text || ':' || p_player_id::text, 0));
  if (v_h % 1000000) / 1000000.0 < private.osservatore_errore(v_oss.livello) then
    if v_cat = 0 then v_cat := 1;
    elsif v_cat = 3 then v_cat := 2;
    elsif (v_h / 1000000) % 2 = 0 then v_cat := v_cat + 1;
    else v_cat := v_cat - 1;
    end if;
  end if;
  return jsonb_build_object(
    'giudizio', case v_cat when 0 then 'nulla' when 1 then 'media' when 2 then 'campione' else 'leggenda' end,
    'livello', v_oss.livello);
end $$;

-- 7. Ricerca di uno svincolato ------------------------------------------------------------------------------------------
create or replace function public.osservatore_cerca(p_league_id bigint, p_ruolo text, p_fascia text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_oss public.osservatori;
  v_prossima integer;
  v_ultima public.osservatore_richieste;
  v_ruolo text := p_ruolo;
  v_fascia text := p_fascia;
  v_k numeric;
  v_scelto record;
  v_fine timestamptz;
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_tentativo integer;
  v_ruoli text[] := array['GK','CB','LB','RB','CDM','CM','CAM','LM','RM','LW','RW','ST'];
  v_richiesta public.osservatore_richieste;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.stato <> 'stagione' or v_lega.fase_carriera = 'offseason' then
    raise exception using errcode = '55000', message = 'Le richieste all''osservatore si fanno a stagione in corso.';
  end if;
  if not (p_ruolo = any (v_ruoli)) then
    raise exception using errcode = '22023', message = 'Ruolo non valido.';
  end if;
  if p_fascia not in ('giovane', 'pieno', 'esperto') then
    raise exception using errcode = '22023', message = 'Fascia d''età non valida.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  select * into v_oss from public.osservatori where team_id = v_team.id;
  if not found then
    raise exception using errcode = '55000', message = 'Prima devi ingaggiare un osservatore.';
  end if;
  if not private.mercato_giocatori_aperto(p_league_id) then
    raise exception using errcode = '55000', message = 'Il mercato è chiuso: l''osservatore parte dalle 21:30 alle 19:00.';
  end if;

  -- Una richiesta ogni 4 giornate (per stagione).
  select min(f.giornata) into v_prossima from public.fixtures f where f.league_id = p_league_id and f.stato = 'programmata';
  if v_prossima is null then
    raise exception using errcode = '55000', message = 'Non ci sono più giornate da giocare in questa stagione.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('osservatore_cerca:' || v_team.id, 0));
  select * into v_ultima from public.osservatore_richieste
  where team_id = v_team.id and stagione = v_lega.stagione_corrente order by creata_il desc limit 1;
  if v_ultima.id is not null and v_prossima < v_ultima.giornata + 4 then
    raise exception using errcode = '55000', message = 'L''osservatore è ancora in giro: la prossima richiesta dalla giornata '
      || (v_ultima.giornata + 4) || '.';
  end if;

  -- Quanto rispetta la richiesta: 9 su 10 il top, 7 il medio, 5 l'economico. Quando sbaglia, sbaglia una cosa sola.
  if random() < private.osservatore_errore(v_oss.livello) then
    if random() < 0.5 then
      select r into v_ruolo from unnest(v_ruoli) r
      where private.macro_ruolo(array[r]) = private.macro_ruolo(array[p_ruolo]) and r <> p_ruolo
      order by random() limit 1;
      v_ruolo := coalesce(v_ruolo, p_ruolo);
    else
      v_fascia := case p_fascia when 'giovane' then 'pieno' when 'esperto' then 'pieno'
                                else (array['giovane', 'esperto'])[1 + floor(random() * 2)::int] end;
    end if;
  end if;
  -- Il bravo pesca piu' spesso chi ha margine di crescita: peso exp(k * margine), margine fino a 20.
  v_k := case v_oss.livello when 1 then 0 when 2 then 0.07 else 0.15 end;

  -- Tre tentativi: la richiesta (con l'eventuale errore), poi quella esatta, poi solo il ruolo.
  for v_tentativo in 1..3 loop
    with pool as (
      select p.id, coalesce(oi.posizioni_override, p.posizioni) as posizioni,
             coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
             coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
      from public.players p
      left join public.player_instances oi on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.disponibile_estrazione
        and not coalesce(p.origine_vivaio, false)
        and (p.elite_globale or p.campionato = any (v_lega.campionati_attivi))
        and not exists (select 1 from public.player_instances pi
                         where pi.league_id = p_league_id and pi.player_id = p.id and (pi.team_id is not null or pi.ritirato))
        and not exists (select 1 from public.player_instances pp
                         where pp.league_id = p_league_id and pp.player_id = p.id and pp.team_id is null
                           and pp.peso_team_id is not null and pp.contratto_scadenza >= private.stagione_contratto(p_league_id))
        and not exists (select 1 from public.retired_players rp where rp.league_id = p_league_id and rp.player_id = p.id)
        and not exists (select 1 from public.free_agent_auctions a
                         where a.league_id = p_league_id and a.player_id = p.id and a.stato = 'aperta')
        and not exists (select 1 from public.osservatore_richieste r
                         where r.league_id = p_league_id and r.player_id = p.id and r.stato = 'in_prelazione')
        and not private.giocatore_in_pool_aperto(p_league_id, p.id)
    ), filtrati as (
      select pool.*, private.potenziale(p_league_id, pool.id) as pot from pool
      where overall_attuale <= 75
        and (overall_attuale >= 70 or eta_attuale < 21)
        and posizioni[1] = case when v_tentativo = 1 then v_ruolo else p_ruolo end
        and (v_tentativo = 3 or case case when v_tentativo = 1 then v_fascia else p_fascia end
               when 'giovane' then eta_attuale <= 23
               when 'pieno' then eta_attuale between 24 and 28
               else eta_attuale >= 29 end)
    )
    select f.id, f.posizioni, f.overall_attuale, f.eta_attuale into v_scelto
    from filtrati f
    order by -ln(greatest(random(), 1e-9)) / exp(v_k * least(greatest(f.pot - f.overall_attuale, 0), 20))
    limit 1;
    exit when v_scelto.id is not null;
  end loop;
  if v_scelto.id is null then
    raise exception using errcode = 'P0002', message = 'L''osservatore non ha trovato nessuno libero in quel ruolo. La richiesta non è stata consumata.';
  end if;

  -- Prelazione: fino alla prima estrazione delle 21:30 che arrivi almeno 20 ore dopo. Poi entra nel mercato per tutti.
  v_fine := ((v_oggi + time '21:30') at time zone 'Europe/Rome');
  while v_fine < now() + interval '20 hours' loop
    v_fine := v_fine + interval '1 day';
  end loop;

  insert into public.osservatore_richieste (league_id, team_id, stagione, giornata, ruolo, fascia, player_id, prelazione_fino)
  values (p_league_id, v_team.id, v_lega.stagione_corrente, v_prossima, p_ruolo, p_fascia, v_scelto.id, v_fine)
  returning * into v_richiesta;

  -- Chi era in coda fra i rilasciati non deve uscire anche dall'estrazione mentre e' in prelazione.
  delete from private.rilasci_in_coda where league_id = p_league_id and player_id = v_scelto.id;
  delete from private.vetrina_fissa where league_id = p_league_id and player_id = v_scelto.id;

  return jsonb_build_object('richiesta_id', v_richiesta.id, 'player_id', v_scelto.id,
    'ingaggio', private.ingaggio_teorico(v_scelto.overall_attuale::smallint, v_scelto.eta_attuale::smallint),
    'prelazione_fino', v_fine);
end $$;

-- Firma in prelazione: all'ingaggio teorico, senza busta.
create or replace function public.osservatore_firma(p_richiesta_id bigint)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_r public.osservatore_richieste;
  v_team public.teams;
  v_lega public.leagues;
  v_overall smallint;
  v_eta smallint;
  v_ingaggio bigint;
  v_stagione smallint;
  v_prossima integer;
  v_rosa integer;
  v_slot integer;
  v_nome text;
  v_righe integer;
begin
  select * into v_r from public.osservatore_richieste where id = p_richiesta_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Richiesta inesistente.';
  end if;
  select * into v_team from public.teams where id = v_r.team_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non è una tua richiesta.';
  end if;
  if v_r.stato <> 'in_prelazione' or v_r.prelazione_fino <= now() then
    raise exception using errcode = '55000', message = 'La prelazione è finita: ora il giocatore passa dal mercato svincolati.';
  end if;
  select * into v_lega from public.leagues where id = v_r.league_id;
  if v_lega.fase_carriera = 'offseason' or not private.mercato_giocatori_aperto(v_r.league_id) then
    raise exception using errcode = '55000', message = 'Il mercato è chiuso: si firma dalle 21:30 alle 19:00.';
  end if;

  select count(*) into v_rosa from public.player_instances where team_id = v_team.id;
  v_slot := private.slot_impegnati(v_team.id, null);
  if v_rosa + v_slot + 1 > private.rosa_massima() then
    raise exception using errcode = '22023', message = 'Non hai più posti liberi: ' || v_rosa || ' giocatori in rosa e '
      || v_slot || ' offerte già in gioco, su un massimo di ' || private.rosa_massima() || ' giocatori.';
  end if;

  select coalesce(oi.overall_corrente, fap.overall_corrente, p.overall), coalesce(oi.eta_corrente, fap.eta_corrente, p.eta), p.nome
    into v_overall, v_eta, v_nome
  from public.players p
  left join public.player_instances oi on oi.league_id = v_r.league_id and oi.player_id = p.id and oi.team_id is null
  left join public.free_agent_progression fap on fap.league_id = v_r.league_id and fap.player_id = p.id
  where p.id = v_r.player_id;
  v_ingaggio := private.ingaggio_teorico(v_overall, v_eta);
  v_stagione := private.stagione_contratto(v_r.league_id);
  perform private.verifica_capienza(v_team.id, v_ingaggio, v_stagione);
  select min(f.giornata) into v_prossima from public.fixtures f where f.league_id = v_r.league_id and f.stato = 'programmata';

  -- Stesso inserimento di private.risolvi_aste_giorno: l'istanza orfana si riusa, overall ed eta' maturati restano.
  insert into public.player_instances as pi
    (league_id, player_id, team_id, overall_corrente, eta_corrente, ingaggio, contratto_scadenza, giornata_acquisizione)
  select v_r.league_id, p.id, v_team.id,
         coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta),
         v_ingaggio, v_stagione, v_prossima
  from public.players p
  left join public.free_agent_progression fap on fap.league_id = v_r.league_id and fap.player_id = p.id
  where p.id = v_r.player_id
  on conflict (league_id, player_id) do update
    set team_id = excluded.team_id,
        ingaggio = excluded.ingaggio,
        contratto_scadenza = excluded.contratto_scadenza,
        giornata_acquisizione = excluded.giornata_acquisizione,
        rinnovo_stagione = null,
        rinnovo_tentativi = 0,
        richiamato_stagione = null
    where pi.team_id is null and not pi.ritirato;
  get diagnostics v_righe = row_count;
  if v_righe <> 1 then
    update public.osservatore_richieste set stato = 'scaduta' where id = v_r.id;
    raise exception using errcode = '55000', message = 'Il giocatore non è più disponibile.';
  end if;

  delete from public.free_agent_progression where league_id = v_r.league_id and player_id = v_r.player_id;
  insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
  values (v_r.league_id, v_team.id, 'osservatore_firma', -v_ingaggio,
          'Firmato su segnalazione dell''osservatore: ' || v_nome || ' — ' || private.in_milioni(v_ingaggio)
          || ' M€ di ingaggio fino alla stagione ' || v_stagione, 0);
  update public.osservatore_richieste set stato = 'firmata' where id = v_r.id;
  return jsonb_build_object('ingaggio', v_ingaggio, 'nome', v_nome);
end $$;

-- Lasciarlo andare prima: entra nella prossima estrazione delle 21:30.
create or replace function public.osservatore_lascia(p_richiesta_id bigint)
returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.osservatore_richieste r set prelazione_fino = now()
  where r.id = p_richiesta_id and r.stato = 'in_prelazione'
    and r.team_id in (select t.id from public.teams t where t.user_id = (select auth.uid()));
  if not found then
    raise exception using errcode = 'P0002', message = 'Nessuna prelazione da lasciare.';
  end if;
end $$;

-- Tutto quello che serve alla pagina, in una chiamata.
create or replace function public.osservatore_stato(p_league_id bigint)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_oss public.osservatori;
  v_prossima integer;
  v_ultima public.osservatore_richieste;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if v_team.id is null then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  select * into v_oss from public.osservatori where team_id = v_team.id;
  select min(f.giornata) into v_prossima from public.fixtures f where f.league_id = p_league_id and f.stato = 'programmata';
  select * into v_ultima from public.osservatore_richieste
  where team_id = v_team.id and stagione = v_lega.stagione_corrente order by creata_il desc limit 1;

  return jsonb_build_object(
    'attivo', v_lega.osservatore_attivo,
    'offseason', v_lega.fase_carriera = 'offseason',
    'livelli', (select jsonb_agg(jsonb_build_object('livello', l, 'nome', private.osservatore_nome(l::smallint),
                       'ingaggio', private.osservatore_ingaggio(p_league_id, l::smallint),
                       'errore', private.osservatore_errore(l::smallint)) order by l)
                from generate_series(1, 3) l),
    'mio', case when v_oss.team_id is null then null else jsonb_build_object(
             'livello', v_oss.livello, 'nome', private.osservatore_nome(v_oss.livello), 'ingaggio', v_oss.ingaggio,
             'dal_stagione', v_oss.dal_stagione) end,
    'capienza', private.capienza_residua(v_team.id, private.stagione_contratto(p_league_id)),
    'giornata', v_prossima,
    'prossima_richiesta', case when v_ultima.id is null then v_prossima else greatest(v_prossima, v_ultima.giornata + 4) end,
    'richieste', coalesce((
      select jsonb_agg(x order by x.creata_il desc) from (
        select r.id, r.ruolo, r.fascia, r.stato, r.prelazione_fino, r.giornata, r.creata_il, r.player_id,
               p.nome, coalesce(pi.posizioni_override, p.posizioni) as posizioni,
               coalesce(pi.overall_corrente, fap.overall_corrente, p.overall) as overall,
               coalesce(pi.eta_corrente, fap.eta_corrente, p.eta) as eta,
               private.ingaggio_teorico(coalesce(pi.overall_corrente, fap.overall_corrente, p.overall)::smallint,
                                        coalesce(pi.eta_corrente, fap.eta_corrente, p.eta)::smallint) as ingaggio
        from public.osservatore_richieste r
        join public.players p on p.id = r.player_id
        left join public.player_instances pi on pi.league_id = r.league_id and pi.player_id = r.player_id
        left join public.free_agent_progression fap on fap.league_id = r.league_id and fap.player_id = r.player_id
        where r.team_id = v_team.id
        order by r.creata_il desc limit 6
      ) x), '[]'::jsonb)
  );
end $$;

revoke all on function public.osservatore_ingaggia(bigint, smallint), public.osservatore_licenzia(bigint),
  public.osservatore_giudizio(bigint, bigint), public.osservatore_cerca(bigint, text, text),
  public.osservatore_firma(bigint), public.osservatore_lascia(bigint), public.osservatore_stato(bigint) from public, anon;
grant execute on function public.osservatore_ingaggia(bigint, smallint), public.osservatore_licenzia(bigint),
  public.osservatore_giudizio(bigint, bigint), public.osservatore_cerca(bigint, text, text),
  public.osservatore_firma(bigint), public.osservatore_lascia(bigint), public.osservatore_stato(bigint) to authenticated;

-- 8. Estrazione delle 21:30 (definizione viva del 16/12/2026): prelazioni finite al mercato, prelazioni in corso fuori dal sorteggio.
CREATE OR REPLACE FUNCTION private.estrai_svincolati_lega(p_league_id bigint, p_giorno date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lega       public.leagues;
  v_per_ruolo  integer;
  v_tornata    integer;
  v_creati     integer := 0;
  v_dalla_coda integer := 0;
  v_asta       record;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Lega inesistente.';
  end if;
  select coalesce(max(a.tornata), 0) + 1 into v_tornata
  from public.free_agent_auctions a
  where a.league_id = p_league_id and a.giorno = p_giorno and a.origine = 'estrazione';
  v_per_ruolo := private.svincolati_per_ruolo(p_league_id);

  -- Bruciati (9/11/2026, decisione del committente): chi e' uscito dalla coda in una giornata precedente e nessuno
  -- ha preso sparisce dalla lega. Va fra i ritirati, che ogni estrazione, draft e pool delle scelte esclude gia'.
  insert into public.retired_players (league_id, player_id, stagione)
  select distinct a.league_id, a.player_id, v_lega.stagione_corrente
  from public.free_agent_auctions a
  where a.league_id = p_league_id and a.dalla_coda and a.giorno < p_giorno
    and not exists (select 1 from public.player_instances pi
                     where pi.league_id = a.league_id and pi.player_id = a.player_id and pi.team_id is not null)
    and not exists (select 1 from public.retired_players rp
                     where rp.league_id = a.league_id and rp.player_id = a.player_id);
  -- Il conto delle comparse riparte quando un giocatore trova squadra (Season 3, 8/11/2026).
  delete from private.vetrina_comparse vc
   where vc.league_id = p_league_id
     and exists (select 1 from public.player_instances pi
                  where pi.league_id = vc.league_id and pi.player_id = vc.player_id and pi.team_id is not null);

  -- Osservatore (16/12/2026): chi e' stato trovato dall'osservatore e non e' stato firmato entra ora, finita la
  -- prelazione, nel mercato per tutti. Prima del sorteggio, cosi' l'asta di oggi lo toglie dal pool.
  with finiti as (
    select r.id, r.player_id from public.osservatore_richieste r
    where r.league_id = p_league_id and r.stato = 'in_prelazione' and r.prelazione_fino <= now()
  ), liberi as (
    select f.id, f.player_id,
           coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
           coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
    from finiti f
    join public.players p on p.id = f.player_id
    left join public.player_instances oi on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
    left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
    where not exists (select 1 from public.player_instances pt where pt.league_id = p_league_id and pt.player_id = p.id
                        and (pt.team_id is not null or pt.ritirato))
      and not exists (select 1 from public.retired_players rp where rp.league_id = p_league_id and rp.player_id = p.id)
  ), inseriti as (
    insert into public.free_agent_auctions (league_id, giorno, player_id, ingaggio_teorico, origine, tornata)
    select p_league_id, p_giorno, l.player_id, private.ingaggio_teorico(l.overall_attuale, l.eta_attuale), 'estrazione', v_tornata
    from liberi l
    on conflict (league_id, giorno, player_id) do nothing
    returning player_id
  )
  update public.osservatore_richieste r
     set stato = case when r.player_id in (select player_id from liberi) then 'al_mercato' else 'scaduta' end
   where r.id in (select id from finiti);

  with disponibili as (
    select p.id, private.macro_ruolo(p.posizioni) as macro,
           coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
           coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
    from public.players p
    left join public.player_instances oi
      on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
    left join public.free_agent_progression fap
      on fap.league_id = p_league_id and fap.player_id = p.id
    where p.disponibile_estrazione
      -- decisioni-draft-picks §3.3: sopra 75 si passa dal mercato a scelte
      and coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) <= 75
      -- Minimo (14/12/2026, decisione del committente): almeno 70 di overall, a meno che non sia un under 21.
      and (coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) >= 70
           or coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) < 21)
      and (p.elite_globale or p.campionato = any(v_lega.campionati_attivi))
      and private.macro_ruolo(p.posizioni) in ('GK', 'DEF', 'MID', 'ATT')
      and not exists (
        select 1 from public.player_instances pi
        where pi.league_id = p_league_id and pi.player_id = p.id and pi.team_id is not null
      )
    and not private.giocatore_in_pool_aperto(p_league_id, p.id)
      and not exists (
        select 1 from public.retired_players rp
        where rp.league_id = p_league_id and rp.player_id = p.id
      )
      and not exists (
        select 1 from public.free_agent_auctions a
        where a.league_id = p_league_id and a.giorno = p_giorno and a.player_id = p.id
      )
      -- Gli svincolati che un club paga ancora entrano a parte, tutti.
      and not exists (
        select 1 from public.player_instances pp
        where pp.league_id = p_league_id and pp.player_id = p.id
          and pp.team_id is null and pp.peso_team_id is not null
          and pp.contratto_scadenza >= private.stagione_contratto(p_league_id)
      )
      -- In prelazione per chi l'ha fatto cercare dall'osservatore (16/12/2026).
      and not exists (
        select 1 from public.osservatore_richieste orr
        where orr.league_id = p_league_id and orr.player_id = p.id and orr.stato = 'in_prelazione'
      )
      -- I rilasci in coda non concorrono ai posti del sorteggio: entrano
      -- extra piu' sotto, garantiti.
      and not exists (
        select 1 from private.rilasci_in_coda rc
        where rc.league_id = p_league_id and rc.player_id = p.id
      )
  ), ranked as (
    select id, macro, overall_attuale, eta_attuale,
           row_number() over (partition by macro order by random()) as rn
    from disponibili
  ), scelti as (
    select id, overall_attuale, eta_attuale from ranked where rn <= v_per_ruolo
  )
  insert into public.free_agent_auctions
    (league_id, giorno, player_id, ingaggio_teorico, origine, tornata)
  select p_league_id, p_giorno, s.id,
         private.ingaggio_teorico(s.overall_attuale, s.eta_attuale), 'estrazione', v_tornata
  from scelti s;

  get diagnostics v_creati = row_count;

  -- Svincolati dalle squadre ancora a carico del vecchio club: ogni giorno,
  -- finche' qualcuno li prende o il contratto scade (poi tornano nel pool
  -- generico come tutti).
  insert into public.free_agent_auctions
    (league_id, giorno, player_id, ingaggio_teorico, origine, tornata)
  select p_league_id, p_giorno, pi.player_id,
         private.ingaggio_teorico(pi.overall_corrente, pi.eta_corrente), 'estrazione', v_tornata
  from public.player_instances pi
  where pi.league_id = p_league_id and pi.team_id is null and not pi.ritirato
    and pi.peso_team_id is not null
    and pi.contratto_scadenza >= private.stagione_contratto(p_league_id)
    and not exists (
      select 1 from private.rilasci_in_coda rc
      where rc.league_id = p_league_id and rc.player_id = pi.player_id and rc.sospeso
    )
    and not exists (
      select 1 from public.free_agent_auctions a
      where a.league_id = p_league_id and a.giorno = p_giorno and a.player_id = pi.player_id
    );
  get diagnostics v_dalla_coda = row_count;
  v_creati := v_creati + v_dalla_coda;

  -- LA CODA (9/11/2026, decisione del committente): rilasciati dalle squadre (contratti scaduti, tagli) e non scelti
  -- dei draft non entrano piu' tutti insieme ne' ogni giorno. Ogni giorno se ne estraggono 10 a caso, almeno uno per
  -- ruolo; chi non viene preso entro la chiusura del mercato sparisce (vedi i bruciati in cima). Gli svincolati
  -- ancora pagati dal vecchio club non passano di qui: sono in vetrina tutti i giorni (blocco sopra).
  delete from private.vetrina_fissa vf
   where vf.league_id = p_league_id
     and exists (select 1 from public.player_instances pi
                  where pi.league_id = vf.league_id and pi.player_id = vf.player_id and pi.team_id is not null);
  delete from private.rilasci_in_coda rc
   where rc.league_id = p_league_id
     and exists (select 1 from public.player_instances pi
                  where pi.league_id = rc.league_id and pi.player_id = rc.player_id and (pi.team_id is not null or pi.ritirato));

  with coda as (
    select rc.player_id
    from private.rilasci_in_coda rc
    join public.player_instances pi on pi.league_id = rc.league_id and pi.player_id = rc.player_id
    where rc.league_id = p_league_id and pi.team_id is null and not pi.ritirato
      and not rc.sospeso  -- svincolati in off-season: fermi in coda
      and not (pi.peso_team_id is not null and pi.contratto_scadenza >= private.stagione_contratto(p_league_id))
    union
    select vf.player_id from private.vetrina_fissa vf where vf.league_id = p_league_id
  ), candidati as (
    select c.player_id, private.macro_ruolo(p.posizioni) as macro,
           coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
           coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
    from coda c
    join public.players p on p.id = c.player_id
    left join public.player_instances oi
      on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
    left join public.free_agent_progression fap
      on fap.league_id = p_league_id and fap.player_id = p.id
    where not private.giocatore_in_pool_aperto(p_league_id, p.id)
      -- Stesso minimo per la coda (rilasciati e non scelti dei draft): 70 di overall o under 21. Chi non lo
      -- raggiunge resta in coda e non esce; i giocatori ancora pagati da un club escono comunque (blocco sopra).
      and (coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) >= 70
           or coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) < 21)
      and not exists (select 1 from public.player_instances pt
                       where pt.league_id = p_league_id and pt.player_id = p.id and pt.team_id is not null)
      and not exists (select 1 from public.retired_players rp where rp.league_id = p_league_id and rp.player_id = p.id)
      and not exists (select 1 from public.free_agent_auctions a
                       where a.league_id = p_league_id and a.giorno = p_giorno and a.player_id = p.id)
      and not exists (select 1 from public.osservatore_richieste orr
                       where orr.league_id = p_league_id and orr.player_id = p.id and orr.stato = 'in_prelazione')
  ), ordinati as (
    select *, row_number() over (partition by macro order by random()) as rn_ruolo, random() as sorte
    from candidati
  ), scelti as (
    -- Prima il primo estratto di ogni ruolo, poi tutti gli altri a caso.
    select * from ordinati
    order by (rn_ruolo = 1 and macro in ('GK', 'DEF', 'MID', 'ATT')) desc, sorte
    limit 10
  ), inseriti as (
    insert into public.free_agent_auctions
      (league_id, giorno, player_id, ingaggio_teorico, origine, tornata, dalla_coda)
    select p_league_id, p_giorno, s.player_id,
           private.ingaggio_teorico(s.overall_attuale, s.eta_attuale), 'estrazione', v_tornata, true
    from scelti s
    returning player_id
  ), fuori_dai_rilasci as (
    delete from private.rilasci_in_coda
    where league_id = p_league_id and player_id in (select player_id from inseriti)
  )
  delete from private.vetrina_fissa
  where league_id = p_league_id and player_id in (select player_id from inseriti);

  select count(*) into v_dalla_coda from public.free_agent_auctions a
   where a.league_id = p_league_id and a.giorno = p_giorno and a.tornata = v_tornata and a.dalla_coda;
  v_creati := v_creati + v_dalla_coda;

  -- Una comparsa in piu' per tutti quelli in vetrina oggi: dopo 30 giorni di mercato svincolati e non scelti escono
  -- dalla vetrina fissa (restano nel gioco: chi e' fino a 75 puo' tornare a sorte, i non scelti in un draft futuro).
  insert into private.vetrina_comparse (league_id, player_id, comparse)
  select a.league_id, a.player_id, 1 from public.free_agent_auctions a
   where a.league_id = p_league_id and a.giorno = p_giorno and a.tornata = v_tornata
  on conflict (league_id, player_id) do update set comparse = private.vetrina_comparse.comparse + 1, aggiornato_il = now();

  for v_asta in
    select a.id, a.ingaggio_teorico from public.free_agent_auctions a
    where a.league_id = p_league_id and a.giorno = p_giorno
  loop
    insert into private.auction_thresholds (auction_id, soglia)
    values (v_asta.id, round(v_asta.ingaggio_teorico * (0.90 + random() * 0.20)))
    on conflict (auction_id) do nothing;
  end loop;
  return v_creati;
end;
$function$;
