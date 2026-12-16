-- Osservatore, terza versione (16/12/2026, decisioni del committente):
-- * il contratto vale una stagione ed e' bloccato: a fine stagione se ne va, a meno di rinnovarlo in off-season;
--   a stagione in corso se ne puo' prendere un altro, ma lo stipendio del vecchio pesa fino a fine stagione;
-- * la ricerca dura 3 giornate: si parte, si gioca, al ritorno (estrazione delle 21:30) porta un nome, che si firma
--   entro le 21:30 del giorno dopo o va all'asta; poi si puo' ripartire subito. Cambiando osservatore la ricerca si perde.
-- Nessun dato da migrare: nessuno ha ancora un osservatore.

-- 1. Contratti: uno per stagione e per osservatore. Il monte ingaggi somma quelli della stagione.
create table if not exists public.osservatore_contratti (
  id        bigint generated always as identity primary key,
  team_id   bigint not null references public.teams(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  livello   smallint not null check (livello between 1 and 9),
  ingaggio  bigint not null check (ingaggio > 0),
  stagione  smallint not null,
  creato_il timestamptz not null default now()
);
create index if not exists osservatore_contratti_team_idx on public.osservatore_contratti (team_id, stagione);
alter table public.osservatore_contratti enable row level security;
drop policy if exists osservatore_contratti_lettura on public.osservatore_contratti;
create policy osservatore_contratti_lettura on public.osservatore_contratti for select to authenticated
  using (team_id in (select t.id from public.teams t where t.user_id = (select auth.uid())));
grant select on public.osservatore_contratti to anon;
grant select, insert, update, delete on public.osservatore_contratti to authenticated, service_role;

-- L'osservatore in servizio: stagione = ultima stagione coperta dal contratto. Scaduto se < stagione corrente.
alter table public.osservatori add column if not exists stagione smallint;
update public.osservatori set stagione = dal_stagione where stagione is null;
alter table public.osservatori alter column stagione set not null;

-- 2. Richieste: si parte senza nome, il nome arriva al ritorno.
alter table public.osservatore_richieste alter column player_id drop not null;
alter table public.osservatore_richieste alter column prelazione_fino drop not null;
alter table public.osservatore_richieste add column if not exists ritorno_giornata integer;
alter table public.osservatore_richieste add column if not exists livello smallint;
alter table public.osservatore_richieste drop constraint if exists osservatore_richieste_stato_check;
alter table public.osservatore_richieste add constraint osservatore_richieste_stato_check
  check (stato in ('in_viaggio', 'in_prelazione', 'firmata', 'al_mercato', 'scaduta', 'vuota', 'persa'));
alter table public.osservatore_richieste alter column stato set default 'in_viaggio';
create index if not exists osservatore_richieste_viaggio_idx on public.osservatore_richieste (league_id) where stato = 'in_viaggio';

-- 3. Monte ingaggi e capienza: gli stipendi degli osservatori della stagione (anche quelli sostituiti).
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
  -- Osservatori (16/12/2026): tutti i contratti della stagione, anche di chi e' stato sostituito a stagione in corso.
  + coalesce((
    select sum(c.ingaggio) from public.osservatore_contratti c where c.team_id = p_team_id and c.stagione = p_stagione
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
      select sum(c.ingaggio) from public.osservatore_contratti c where c.team_id = v_team.id and c.stagione = v_stagione
    ), 0)::bigint
  );
end;
$function$;

-- 4. Ingaggio. In stagione: un osservatore nuovo subito (il vecchio contratto resta e pesa). In off-season: la scelta
--    per la stagione che viene (rinnovo dello stesso o uno nuovo), modificabile fino alla fine dell'off-season.
create or replace function public.osservatore_ingaggia(p_league_id bigint, p_livello smallint)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_attuale public.osservatori;
  v_attivo boolean;
  v_prossimo public.osservatore_contratti;
  v_ingaggio bigint;
  v_stagione smallint;
  v_offseason boolean;
  v_nome text;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.archiviata or v_lega.stato not in ('stagione', 'conclusa') then
    raise exception using errcode = '55000', message = 'L''osservatore si ingaggia a stagione avviata.';
  end if;
  if p_livello not between 1 and 9 then
    raise exception using errcode = '22023', message = 'Osservatore inesistente.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('osservatore_ingaggia:' || v_team.id, 0));

  v_offseason := v_lega.fase_carriera = 'offseason';
  v_stagione := private.stagione_contratto(p_league_id);
  v_ingaggio := private.osservatore_ingaggio(p_league_id, p_livello);
  v_nome := private.osservatore_nome_squadra(v_team.id, p_livello);
  select * into v_attuale from public.osservatori where team_id = v_team.id for update;
  v_attivo := v_attuale.team_id is not null and v_attuale.stagione >= v_lega.stagione_corrente;

  if v_offseason then
    -- La scelta per la stagione che viene sostituisce quella gia' fatta in questa off-season.
    select * into v_prossimo from public.osservatore_contratti
    where team_id = v_team.id and stagione = v_stagione order by id desc limit 1;
    if v_prossimo.id is not null and v_prossimo.livello = p_livello then
      raise exception using errcode = '22023', message = 'Hai già scelto ' || v_nome || ' per la prossima stagione.';
    end if;
    perform private.verifica_capienza(v_team.id, v_ingaggio - coalesce(v_prossimo.ingaggio, 0), v_stagione);
    delete from public.osservatore_contratti where team_id = v_team.id and stagione = v_stagione;
  else
    if v_attivo and v_attuale.livello = p_livello then
      raise exception using errcode = '22023', message = v_nome || ' è già il tuo osservatore.';
    end if;
    perform private.verifica_capienza(v_team.id, v_ingaggio, v_stagione);
    -- Il vecchio se ne va con la sua ricerca.
    update public.osservatore_richieste set stato = 'persa' where team_id = v_team.id and stato = 'in_viaggio';
  end if;

  insert into public.osservatore_contratti (team_id, league_id, livello, ingaggio, stagione)
  values (v_team.id, p_league_id, p_livello, v_ingaggio, v_stagione);
  insert into public.osservatori (team_id, league_id, livello, ingaggio, dal_stagione, stagione)
  values (v_team.id, p_league_id, p_livello, v_ingaggio, v_stagione, v_stagione)
  on conflict (team_id) do update
    set ingaggio = excluded.ingaggio, stagione = excluded.stagione,
        -- Rinnovo dello stesso osservatore: i suoi giudizi restano quelli. Uno nuovo li rifa'.
        seme = case when public.osservatori.livello = excluded.livello then public.osservatori.seme
                    else (floor(random() * 2147483647))::integer end,
        livello = excluded.livello,
        dal_stagione = case when public.osservatori.livello = excluded.livello then public.osservatori.dal_stagione
                            else excluded.dal_stagione end,
        aggiornato_il = now();

  insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
  values (p_league_id, v_team.id, 'osservatore_ingaggio', -v_ingaggio,
          'Osservatore ' || v_nome || ': ' || private.in_milioni(v_ingaggio) || ' M€ di stipendio per la stagione ' || v_stagione, 0);

  return jsonb_build_object('livello', p_livello, 'ingaggio', v_ingaggio, 'nome', v_nome, 'stagione', v_stagione);
end $$;

-- In off-season: annulla la scelta per la stagione che viene (l'osservatore se ne andra' a fine contratto).
create or replace function public.osservatore_licenzia(p_league_id bigint)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_stagione smallint;
  v_tolto public.osservatore_contratti;
  v_resta public.osservatore_contratti;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.fase_carriera <> 'offseason' then
    raise exception using errcode = '55000', message = 'Il contratto è bloccato fino a fine stagione.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  v_stagione := private.stagione_contratto(p_league_id);
  delete from public.osservatore_contratti where team_id = v_team.id and stagione = v_stagione returning * into v_tolto;
  if v_tolto.id is null then
    raise exception using errcode = 'P0002', message = 'Non hai scelto nessun osservatore per la prossima stagione.';
  end if;
  -- Torna in servizio l'ultimo osservatore della stagione che finisce, fino alla sua scadenza.
  select * into v_resta from public.osservatore_contratti
  where team_id = v_team.id and stagione = v_lega.stagione_corrente order by id desc limit 1;
  if v_resta.id is null then
    delete from public.osservatori where team_id = v_team.id;
  else
    update public.osservatori
       set seme = case when livello = v_resta.livello then seme else (floor(random() * 2147483647))::integer end,
           livello = v_resta.livello, ingaggio = v_resta.ingaggio, stagione = v_resta.stagione, aggiornato_il = now()
     where team_id = v_team.id;
  end if;
  insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
  values (p_league_id, v_team.id, 'osservatore_annullato', v_tolto.ingaggio,
          'Osservatore ' || private.osservatore_nome_squadra(v_team.id, v_tolto.livello) || ' non confermato per la stagione '
          || v_stagione || ': si liberano ' || private.in_milioni(v_tolto.ingaggio) || ' M€', 0);
end $$;

-- 5. Giudizio: solo con l'osservatore in servizio.
CREATE OR REPLACE FUNCTION public.osservatore_giudizio(p_league_id bigint, p_player_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  where o.league_id = p_league_id and t.user_id = (select auth.uid()) and l.osservatore_attivo
    and o.stagione >= l.stagione_corrente;  -- contratto scaduto e non rinnovato: niente giudizi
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
end $function$;

-- 6. Ricerca: si parte, il nome arriva dopo 3 giornate.
create or replace function public.osservatore_cerca(p_league_id bigint, p_ruolo text, p_fascia text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_oss public.osservatori;
  v_prossima integer;
  v_ultima integer;
  v_richiesta public.osservatore_richieste;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.stato <> 'stagione' or v_lega.fase_carriera = 'offseason' or private.fase_mercato(p_league_id) <> 'stagione' then
    raise exception using errcode = '55000', message = 'L''osservatore va in giro solo durante il campionato.';
  end if;
  if not (p_ruolo = any (array['GK','CB','LB','RB','CDM','CM','CAM','LM','RM','LW','RW','ST'])) then
    raise exception using errcode = '22023', message = 'Ruolo non valido.';
  end if;
  if p_fascia not in ('giovane', 'pieno', 'esperto') then
    raise exception using errcode = '22023', message = 'Fascia d''età non valida.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  select * into v_oss from public.osservatori where team_id = v_team.id and stagione >= v_lega.stagione_corrente;
  if not found then
    raise exception using errcode = '55000', message = 'Prima devi ingaggiare un osservatore.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('osservatore_cerca:' || v_team.id, 0));
  if exists (select 1 from public.osservatore_richieste where team_id = v_team.id and stato in ('in_viaggio', 'in_prelazione')) then
    raise exception using errcode = '55000', message = 'L''osservatore ha già una ricerca in corso.';
  end if;

  -- Giornate di campionato (senza tabellone) della stagione in corso: deve tornare prima dell'ultima, a mercato aperto.
  select min(f.giornata) filter (where f.stato = 'programmata'), max(f.giornata) into v_prossima, v_ultima
  from public.fixtures f join public.seasons s on s.id = f.season_id
  where f.league_id = p_league_id and s.numero = v_lega.stagione_corrente and f.bracket_tie_id is null;
  if v_prossima is null or v_prossima + 3 > v_ultima then
    raise exception using errcode = '55000', message = 'Mancano troppe poche giornate: l''osservatore non tornerebbe prima della fine del campionato.';
  end if;

  insert into public.osservatore_richieste (league_id, team_id, stagione, giornata, ritorno_giornata, ruolo, fascia, livello, stato)
  values (p_league_id, v_team.id, v_lega.stagione_corrente, v_prossima, v_prossima + 2, p_ruolo, p_fascia, v_oss.livello, 'in_viaggio')
  returning * into v_richiesta;
  return jsonb_build_object('richiesta_id', v_richiesta.id, 'ritorno_giornata', v_richiesta.ritorno_giornata);
end $$;

-- Sceglie il giocatore per una richiesta (stesso pool e stessi pesi della versione precedente). Null se non trova nessuno.
create or replace function private.osservatore_scegli(p_richiesta_id bigint)
returns bigint language plpgsql security definer set search_path to '' as $$
declare
  v_r public.osservatore_richieste;
  v_lega public.leagues;
  v_ruolo text;
  v_fascia text;
  v_k numeric;
  v_scelto record;
  v_tentativo integer;
  v_ruoli text[] := array['GK','CB','LB','RB','CDM','CM','CAM','LM','RM','LW','RW','ST'];
begin
  select * into v_r from public.osservatore_richieste where id = p_richiesta_id;
  select * into v_lega from public.leagues where id = v_r.league_id;
  v_ruolo := v_r.ruolo;
  v_fascia := v_r.fascia;
  -- Quanto rispetta la richiesta: dal voto di ricerca (8 = 8 volte su 10). Quando sbaglia, sbaglia una cosa sola.
  if random() < private.osservatore_errore_ricerca(v_r.livello) then
    if random() < 0.5 then
      select r into v_ruolo from unnest(v_ruoli) r
      where private.macro_ruolo(array[r]) = private.macro_ruolo(array[v_r.ruolo]) and r <> v_r.ruolo
      order by random() limit 1;
      v_ruolo := coalesce(v_ruolo, v_r.ruolo);
    else
      v_fascia := case v_r.fascia when 'giovane' then 'pieno' when 'esperto' then 'pieno'
                                else (array['giovane', 'esperto'])[1 + floor(random() * 2)::int] end;
    end if;
  end if;
  -- Chi ha un buon voto di ricerca pesca piu' spesso chi ha margine di crescita: peso exp(k * margine), margine fino
  -- a 20; k = 0 fino a ricerca 4, poi 0,04 per punto (ricerca 8: 0,16).
  v_k := (select greatest(0, ricerca - 4) * 0.04 from private.osservatore_profilo(v_r.livello));

  -- Tre tentativi: la richiesta (con l'eventuale errore), poi quella esatta, poi solo il ruolo.
  for v_tentativo in 1..3 loop
    with pool as (
      select p.id, coalesce(oi.posizioni_override, p.posizioni) as posizioni,
             coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
             coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
      from public.players p
      left join public.player_instances oi on oi.league_id = v_r.league_id and oi.player_id = p.id and oi.team_id is null
      left join public.free_agent_progression fap on fap.league_id = v_r.league_id and fap.player_id = p.id
      where p.disponibile_estrazione
        and not coalesce(p.origine_vivaio, false)
        and (p.elite_globale or p.campionato = any (v_lega.campionati_attivi))
        and not exists (select 1 from public.player_instances pi
                         where pi.league_id = v_r.league_id and pi.player_id = p.id and (pi.team_id is not null or pi.ritirato))
        and not exists (select 1 from public.player_instances pp
                         where pp.league_id = v_r.league_id and pp.player_id = p.id and pp.team_id is null
                           and pp.peso_team_id is not null and pp.contratto_scadenza >= private.stagione_contratto(v_r.league_id))
        and not exists (select 1 from public.retired_players rp where rp.league_id = v_r.league_id and rp.player_id = p.id)
        and not exists (select 1 from public.free_agent_auctions a
                         where a.league_id = v_r.league_id and a.player_id = p.id and a.stato = 'aperta')
        and not exists (select 1 from public.osservatore_richieste r
                         where r.league_id = v_r.league_id and r.player_id = p.id and r.stato = 'in_prelazione')
        and not private.giocatore_in_pool_aperto(v_r.league_id, p.id)
    ), filtrati as (
      select pool.*, private.potenziale(v_r.league_id, pool.id) as pot from pool
      where overall_attuale <= 75
        and (overall_attuale >= 70 or eta_attuale < 21)
        and posizioni[1] = case when v_tentativo = 1 then v_ruolo else v_r.ruolo end
        and (v_tentativo = 3 or case case when v_tentativo = 1 then v_fascia else v_r.fascia end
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
  return v_scelto.id;
end $$;

-- Ritorni: chiamata dall'estrazione delle 21:30. Chi ha visto giocare tutte le sue 3 giornate torna con un nome,
-- riservato fino alle 21:30 del giorno dopo; a mani vuote se non c'era nessuno libero.
create or replace function private.osservatore_ritorni(p_league_id bigint)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_r public.osservatore_richieste;
  v_player bigint;
  v_fine timestamptz;
  v_nome text;
  v_utente uuid;
  v_n integer := 0;
begin
  v_fine := (((now() at time zone 'Europe/Rome')::date + time '21:30') at time zone 'Europe/Rome');
  while v_fine < now() + interval '20 hours' loop
    v_fine := v_fine + interval '1 day';
  end loop;
  for v_r in
    select r.* from public.osservatore_richieste r
    join public.leagues l on l.id = r.league_id
    where r.league_id = p_league_id and r.stato = 'in_viaggio'
      and not exists (select 1 from public.fixtures f join public.seasons s on s.id = f.season_id
                       where f.league_id = r.league_id and s.numero = l.stagione_corrente and f.bracket_tie_id is null
                         and f.giornata <= r.ritorno_giornata and f.stato = 'programmata')
    order by r.id
    for update of r
  loop
    v_player := private.osservatore_scegli(v_r.id);
    select t.user_id into v_utente from public.teams t where t.id = v_r.team_id;
    if v_player is null then
      update public.osservatore_richieste set stato = 'vuota' where id = v_r.id;
      perform private.notifica(v_utente, p_league_id, 'mercato_esito', 'L''osservatore è tornato a mani vuote',
        'Non ha trovato nessuno libero per quella richiesta. Puoi rimandarlo subito a cercare.', jsonb_build_object('view', 'osservatore'));
    else
      update public.osservatore_richieste set stato = 'in_prelazione', player_id = v_player, prelazione_fino = v_fine where id = v_r.id;
      delete from private.rilasci_in_coda where league_id = p_league_id and player_id = v_player;
      delete from private.vetrina_fissa where league_id = p_league_id and player_id = v_player;
      select p.nome into v_nome from public.players p where p.id = v_player;
      perform private.notifica(v_utente, p_league_id, 'mercato_esito', 'L''osservatore è tornato',
        'Ti ha portato ' || v_nome || '. Puoi ingaggiarlo fino alle 21:30 di domani, poi va all''asta.', jsonb_build_object('view', 'osservatore'));
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- 7. Estrazione delle 21:30 (definizione viva): prima i ritorni, poi come prima.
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

  -- Osservatore, ritorni (16/12/2026): chi e' partito e ha visto passare le sue 3 giornate torna con un nome.
  perform private.osservatore_ritorni(p_league_id);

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

-- 8. Stato della pagina.
create or replace function public.osservatore_stato(p_league_id bigint)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_oss public.osservatori;
  v_prossima integer;
  v_ultima integer;
  v_stagione smallint;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if v_team.id is null then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  v_stagione := private.stagione_contratto(p_league_id);
  select * into v_oss from public.osservatori where team_id = v_team.id and stagione >= v_lega.stagione_corrente;
  select min(f.giornata) filter (where f.stato = 'programmata'), max(f.giornata) into v_prossima, v_ultima
  from public.fixtures f join public.seasons s on s.id = f.season_id
  where f.league_id = p_league_id and s.numero = v_lega.stagione_corrente and f.bracket_tie_id is null;

  return jsonb_build_object(
    'attivo', v_lega.osservatore_attivo,
    'offseason', v_lega.fase_carriera = 'offseason',
    'stagione_corrente', v_lega.stagione_corrente,
    'stagione_contratto', v_stagione,
    'livelli', (select jsonb_agg(jsonb_build_object('livello', l, 'nome', private.osservatore_nome_squadra(v_team.id, l::smallint),
                       'ingaggio', private.osservatore_ingaggio(p_league_id, l::smallint),
                       'valutazione', pr.valutazione, 'ricerca', pr.ricerca) order by l)
                from generate_series(1, 9) l, lateral private.osservatore_profilo(l::smallint) pr),
    'mio', case when v_oss.team_id is null then null else jsonb_build_object(
             'livello', v_oss.livello, 'nome', private.osservatore_nome_squadra(v_team.id, v_oss.livello), 'ingaggio', v_oss.ingaggio,
             'valutazione', (select valutazione from private.osservatore_profilo(v_oss.livello)),
             'ricerca', (select ricerca from private.osservatore_profilo(v_oss.livello)),
             'stagione', v_oss.stagione) end,
    -- Contratti che pesano sulla stagione del tetto (quella in corso, o la prossima in off-season).
    'contratti', coalesce((select jsonb_agg(jsonb_build_object('livello', c.livello,
                    'nome', private.osservatore_nome_squadra(v_team.id, c.livello), 'ingaggio', c.ingaggio, 'stagione', c.stagione) order by c.id)
                  from public.osservatore_contratti c where c.team_id = v_team.id and c.stagione = v_stagione), '[]'::jsonb),
    'capienza', private.capienza_residua(v_team.id, v_stagione),
    'giornata', v_prossima,
    'puo_partire', v_prossima is not null and v_prossima + 3 <= v_ultima,
    'richieste', coalesce((
      select jsonb_agg(x order by x.creata_il desc) from (
        select r.id, r.ruolo, r.fascia, r.stato, r.prelazione_fino, r.giornata, r.ritorno_giornata, r.creata_il, r.player_id,
               p.nome, coalesce(pi.posizioni_override, p.posizioni) as posizioni,
               coalesce(pi.overall_corrente, fap.overall_corrente, p.overall) as overall,
               coalesce(pi.eta_corrente, fap.eta_corrente, p.eta) as eta,
               case when p.id is null then null else private.ingaggio_teorico(
                 coalesce(pi.overall_corrente, fap.overall_corrente, p.overall)::smallint,
                 coalesce(pi.eta_corrente, fap.eta_corrente, p.eta)::smallint) end as ingaggio
        from public.osservatore_richieste r
        left join public.players p on p.id = r.player_id
        left join public.player_instances pi on pi.league_id = r.league_id and pi.player_id = r.player_id
        left join public.free_agent_progression fap on fap.league_id = r.league_id and fap.player_id = r.player_id
        where r.team_id = v_team.id
        order by r.creata_il desc limit 6
      ) x), '[]'::jsonb)
  );
end $$;
