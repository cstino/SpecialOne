-- LootOne, fase 1 (docs/decisioni-lootone.md): catalogo degli oggetti, PallOni, estrazione, acquisto, equipaggiamento.
-- Spento ovunque finche' leagues.lootone_dal resta vuoto. Non tocca nessuna funzione esistente: i PallOni delle
-- partite nascono dalle righe di casino_premi_partita (che esistono solo dopo che l'allenatore ha visto la partita).

alter table public.leagues add column if not exists lootone_dal timestamptz;

create table public.loot_oggetti (
  id text primary key,
  tipo text not null check (tipo in ('stadio', 'canzone', 'frase', 'fantasia', 'sponsor')),
  rarita text not null check (rarita in ('comune', 'rara', 'ultimate', 'special')),
  nome text not null,
  dati jsonb not null default '{}'::jsonb,
  attivo boolean not null default true,
  creato_il timestamptz not null default now()
);

create table public.loot_possesso (
  league_id bigint not null references public.leagues(id) on delete cascade,
  user_id uuid not null,
  oggetto_id text not null references public.loot_oggetti(id),
  ottenuto_il timestamptz not null default now(),
  primary key (league_id, user_id, oggetto_id)
);

create table public.loot_palloni (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  user_id uuid not null,
  team_id bigint not null,
  rarita text not null check (rarita in ('comune', 'rara', 'ultimate', 'special')),
  origine text not null check (origine in ('partita', 'shop', 'sponsor', 'traguardo', 'regalo')),
  match_id bigint,
  prezzo integer not null default 0,
  creato_il timestamptz not null default now(),
  aperto_il timestamptz,
  premio jsonb
);
create unique index loot_palloni_partita on public.loot_palloni (user_id, match_id) where match_id is not null;
create index loot_palloni_utente on public.loot_palloni (league_id, user_id, aperto_il);

create table public.loot_equip (
  team_id bigint primary key references public.teams(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  stadio_id text references public.loot_oggetti(id),
  canzone_id text references public.loot_oggetti(id),
  aggiornato_il timestamptz not null default now()
);

grant select on public.loot_oggetti, public.loot_possesso, public.loot_palloni, public.loot_equip to anon;
grant select, insert, update, delete on public.loot_oggetti, public.loot_possesso, public.loot_palloni, public.loot_equip to authenticated, service_role;

alter table public.loot_oggetti enable row level security;
alter table public.loot_possesso enable row level security;
alter table public.loot_palloni enable row level security;
alter table public.loot_equip enable row level security;
-- Si legge soltanto: ogni scrittura passa dalle funzioni qui sotto.
create policy loot_oggetti_lettura on public.loot_oggetti for select to authenticated using (true);
create policy loot_possesso_lettura on public.loot_possesso for select to authenticated using (user_id = (select auth.uid()));
create policy loot_palloni_lettura on public.loot_palloni for select to authenticated using (user_id = (select auth.uid()));
-- Lo stadio equipaggiato lo vedono tutti quelli della lega: e' lo sfondo della partita.
create policy loot_equip_lettura on public.loot_equip for select to authenticated
  using (exists (select 1 from public.teams t where t.league_id = loot_equip.league_id and t.user_id = (select auth.uid())));

-- Tutti i numeri di LootOne in un punto solo (docs/decisioni-lootone.md §2, §3, §4).
create or replace function private.loot_regole() returns jsonb language sql immutable set search_path to '' as $$
  select '{
    "prezzi": {"comune": 400, "rara": 1200},
    "limite_giorno": 5,
    "fasce": {
      "comune":   {"comune": 82, "rara": 15, "ultimate": 2.7, "special": 0.3},
      "rara":     {"rara": 88, "ultimate": 11, "special": 1},
      "ultimate": {"ultimate": 93, "special": 7},
      "special":  {"special": 100}
    },
    "premi": {
      "comune":   {"monete": 55, "bustine": 15, "oggetto": 30, "monete_da": 50,  "monete_a": 150, "bustine_n": 1},
      "rara":     {"monete": 35, "bustine": 20, "oggetto": 45, "monete_da": 300, "monete_a": 600, "bustine_n": 2},
      "ultimate": {"monete": 0,  "bustine": 0,  "oggetto": 100},
      "special":  {"monete": 0,  "bustine": 0,  "oggetto": 100}
    },
    "rimborso": {"comune": 50, "rara": 200, "ultimate": 800, "special": 3000},
    "livello_stadio": {"comune": 0, "rara": 3, "ultimate": 6, "special": 9}
  }'::jsonb
$$;

create or replace function private.loot_attivo(p_league_id bigint) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select lootone_dal <= now() from public.leagues where id = p_league_id), false)
$$;

-- I PallOni maturati dalle partite: vittoria = Raro, pareggio = Comune. Uno per partita, mai due volte.
create or replace function private.loot_palloni_partita(p_league_id bigint, p_user uuid) returns integer
language plpgsql security definer set search_path to '' as $$
declare v_n integer;
begin
  insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine, match_id)
  select p.league_id, p.user_id, p.team_id, case p.esito when 'vittoria' then 'rara' else 'comune' end, 'partita', p.match_id
    from public.casino_premi_partita p
    join public.leagues l on l.id = p.league_id
   where p.league_id = p_league_id and p.user_id = p_user and p.esito in ('vittoria', 'pareggio')
     and l.lootone_dal is not null and p.creato_il >= l.lootone_dal
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Estrae una chiave da un oggetto JSON di pesi, es. {"comune": 82, "rara": 15}.
create or replace function private.loot_estrai(p_pesi jsonb) returns text language plpgsql volatile set search_path to '' as $$
declare v_tot numeric; v_r numeric; r record;
begin
  select sum(value::numeric) into v_tot from jsonb_each_text(p_pesi) where value::numeric > 0;
  v_r := random() * v_tot;
  for r in select key, value::numeric as peso from jsonb_each_text(p_pesi) where value::numeric > 0 order by key loop
    v_r := v_r - r.peso;
    if v_r < 0 then return r.key; end if;
  end loop;
  return (select key from jsonb_each_text(p_pesi) where value::numeric > 0 order by key desc limit 1);
end $$;

-- Per il menu: la voce LootOne compare solo nelle leghe dove e' acceso.
create or replace function public.loot_attivo(p_league_id bigint) returns boolean language sql stable security definer set search_path to '' as $$
  select private.loot_attivo(p_league_id)
$$;
revoke all on function public.loot_attivo(bigint) from public, anon;
grant execute on function public.loot_attivo(bigint) to authenticated;

create or replace function public.loot_stato(p_league_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_reg jsonb := private.loot_regole(); v_team bigint; v_livello smallint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then return jsonb_build_object('attivo', false); end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);   -- matura anche i premi partita
  perform private.loot_palloni_partita(p_league_id, v_utente);
  v_team := v_saldo.team_id;
  select livello_stadio into v_livello from public.team_risorse where team_id = v_team;
  return jsonb_build_object(
    'attivo', true,
    'dollarone', (select crediti from public.casino_saldi where league_id = p_league_id and user_id = v_utente),
    'regole', jsonb_build_object('prezzi', v_reg -> 'prezzi', 'limite_giorno', v_reg -> 'limite_giorno', 'livello_stadio', v_reg -> 'livello_stadio'),
    'comprati_oggi', (select count(*) from public.loot_palloni where league_id = p_league_id and user_id = v_utente and origine = 'shop'
                        and (creato_il at time zone 'Europe/Rome')::date = (now() at time zone 'Europe/Rome')::date),
    'livello_stadio', coalesce(v_livello, 0),
    'palloni', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'rarita', rarita, 'origine', origine, 'creato_il', creato_il) order by creato_il)
                           from public.loot_palloni where league_id = p_league_id and user_id = v_utente and aperto_il is null), '[]'::jsonb),
    'oggetti', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'tipo', o.tipo, 'rarita', o.rarita, 'nome', o.nome, 'dati', o.dati,
                           'mio', exists (select 1 from public.loot_possesso s where s.league_id = p_league_id and s.user_id = v_utente and s.oggetto_id = o.id))
                           order by o.tipo, array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita), o.nome)
                           from public.loot_oggetti o where o.attivo), '[]'::jsonb),
    'equip', (select jsonb_build_object('stadio', stadio_id, 'canzone', canzone_id) from public.loot_equip where team_id = v_team));
end $$;

create or replace function public.loot_compra(p_league_id bigint, p_rarita text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_reg jsonb := private.loot_regole(); v_prezzo integer; v_oggi integer; v_id bigint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then raise exception using errcode = '55000', message = 'LootOne non è attivo in questa lega.'; end if;
  v_prezzo := (v_reg -> 'prezzi' ->> p_rarita)::integer;
  if v_prezzo is null then raise exception using errcode = '22023', message = 'Questo PallOne non si può comprare.'; end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);   -- blocca la riga del saldo: due acquisti insieme si mettono in fila
  select count(*) into v_oggi from public.loot_palloni where league_id = p_league_id and user_id = v_utente and origine = 'shop'
     and (creato_il at time zone 'Europe/Rome')::date = (now() at time zone 'Europe/Rome')::date;
  if v_oggi >= (v_reg ->> 'limite_giorno')::integer then
    raise exception using errcode = '22023', message = 'Hai già comprato 5 PallOni oggi. Torna domani.';
  end if;
  if v_saldo.crediti < v_prezzo then raise exception using errcode = '22023', message = 'DollarOne insufficienti.'; end if;
  update public.casino_saldi set crediti = crediti - v_prezzo, aggiornato_il = now() where league_id = p_league_id and user_id = v_utente;
  insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine, prezzo)
  values (p_league_id, v_utente, v_saldo.team_id, p_rarita, 'shop', v_prezzo) returning id into v_id;
  return jsonb_build_object('pallone', v_id, 'dollarone', v_saldo.crediti - v_prezzo);
end $$;

create or replace function public.loot_apri(p_pallone_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_utente uuid := (select auth.uid()); v_p public.loot_palloni; v_reg jsonb := private.loot_regole();
  v_fascia text; v_tipo text; v_regola jsonb; v_ogg public.loot_oggetti; v_premio jsonb; v_monete integer := 0; v_bustine integer := 0;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  select * into v_p from public.loot_palloni where id = p_pallone_id and user_id = v_utente for update;
  if not found then raise exception using errcode = '42501', message = 'Questo PallOne non è tuo.'; end if;
  if v_p.aperto_il is not null then return v_p.premio || jsonb_build_object('gia_aperto', true); end if;
  perform private.casino_saldo(v_p.league_id, v_utente);

  v_fascia := private.loot_estrai(v_reg -> 'fasce' -> v_p.rarita);
  v_regola := v_reg -> 'premi' -> v_fascia;
  v_tipo := private.loot_estrai(jsonb_build_object('monete', v_regola -> 'monete', 'bustine', v_regola -> 'bustine', 'oggetto', v_regola -> 'oggetto'));
  -- le bustine solo dove c'e' l'album
  if v_tipo = 'bustine' and not private.album_attivo(v_p.league_id) then v_tipo := 'monete'; end if;

  if v_tipo = 'oggetto' then
    -- un oggetto della fascia, a caso: prima fra quelli che mancano, se no un doppione (che diventa DollarOne)
    select o.* into v_ogg from public.loot_oggetti o
     where o.attivo and o.rarita = v_fascia
     order by exists (select 1 from public.loot_possesso s where s.league_id = v_p.league_id and s.user_id = v_utente and s.oggetto_id = o.id), random()
     limit 1;
    if v_ogg.id is null then
      v_tipo := 'monete';   -- catalogo vuoto in questa fascia
    elsif exists (select 1 from public.loot_possesso s where s.league_id = v_p.league_id and s.user_id = v_utente and s.oggetto_id = v_ogg.id) then
      v_monete := (v_reg -> 'rimborso' ->> v_fascia)::integer;
      v_premio := jsonb_build_object('tipo', 'doppione', 'fascia', v_fascia, 'monete', v_monete,
        'oggetto', jsonb_build_object('id', v_ogg.id, 'tipo', v_ogg.tipo, 'rarita', v_ogg.rarita, 'nome', v_ogg.nome, 'dati', v_ogg.dati));
    else
      insert into public.loot_possesso (league_id, user_id, oggetto_id) values (v_p.league_id, v_utente, v_ogg.id);
      v_premio := jsonb_build_object('tipo', 'oggetto', 'fascia', v_fascia,
        'oggetto', jsonb_build_object('id', v_ogg.id, 'tipo', v_ogg.tipo, 'rarita', v_ogg.rarita, 'nome', v_ogg.nome, 'dati', v_ogg.dati));
    end if;
  end if;
  if v_tipo = 'monete' then
    if coalesce((v_regola ->> 'monete_a')::integer, 0) > 0 then
      v_monete := (v_regola ->> 'monete_da')::integer
        + 10 * floor(random() * (((v_regola ->> 'monete_a')::integer - (v_regola ->> 'monete_da')::integer) / 10 + 1))::integer;
    else
      v_monete := (v_reg -> 'rimborso' ->> v_fascia)::integer;   -- fascia alta senza oggetti in catalogo
    end if;
    v_premio := jsonb_build_object('tipo', 'monete', 'fascia', v_fascia, 'monete', v_monete);
  elsif v_tipo = 'bustine' then
    v_bustine := (v_regola ->> 'bustine_n')::integer;
    v_premio := jsonb_build_object('tipo', 'bustine', 'fascia', v_fascia, 'bustine', v_bustine);
  end if;

  if v_monete > 0 or v_bustine > 0 then
    update public.casino_saldi set crediti = crediti + v_monete, bustine_gratis = bustine_gratis + v_bustine, aggiornato_il = now()
     where league_id = v_p.league_id and user_id = v_utente;
  end if;
  update public.loot_palloni set aperto_il = now(), premio = v_premio where id = v_p.id;
  return v_premio || jsonb_build_object('pallone', v_p.rarita,
    'dollarone', (select crediti from public.casino_saldi where league_id = v_p.league_id and user_id = v_utente));
end $$;

-- Equipaggia (o toglie, con p_oggetto_id vuoto) lo stadio o la canzone della propria squadra.
create or replace function public.loot_equipaggia(p_league_id bigint, p_tipo text, p_oggetto_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_team bigint; v_ogg public.loot_oggetti; v_livello smallint; v_serve smallint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if p_tipo not in ('stadio', 'canzone') then raise exception using errcode = '22023', message = 'Tipo non valido.'; end if;
  select t.id into v_team from public.teams t where t.league_id = p_league_id and t.user_id = v_utente and t.attiva;
  if v_team is null then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  if p_oggetto_id is not null then
    select * into v_ogg from public.loot_oggetti where id = p_oggetto_id and tipo = p_tipo and attivo;
    if not found or not exists (select 1 from public.loot_possesso s where s.league_id = p_league_id and s.user_id = v_utente and s.oggetto_id = p_oggetto_id) then
      raise exception using errcode = '42501', message = 'Non possiedi questo oggetto.';
    end if;
    if p_tipo = 'stadio' then
      select coalesce(livello_stadio, 0) into v_livello from public.team_risorse where team_id = v_team;
      v_serve := (private.loot_regole() -> 'livello_stadio' ->> v_ogg.rarita)::smallint;
      if coalesce(v_livello, 0) < v_serve then
        raise exception using errcode = '22023', message = format('Per questo stadio serve il livello %s della voce Stadio.', v_serve);
      end if;
    end if;
  end if;
  insert into public.loot_equip (team_id, league_id, stadio_id, canzone_id)
  values (v_team, p_league_id, case when p_tipo = 'stadio' then p_oggetto_id end, case when p_tipo = 'canzone' then p_oggetto_id end)
  on conflict (team_id) do update set
    stadio_id = case when p_tipo = 'stadio' then excluded.stadio_id else public.loot_equip.stadio_id end,
    canzone_id = case when p_tipo = 'canzone' then excluded.canzone_id else public.loot_equip.canzone_id end,
    aggiornato_il = now();
  return (select jsonb_build_object('stadio', stadio_id, 'canzone', canzone_id) from public.loot_equip where team_id = v_team);
end $$;

revoke all on function public.loot_stato(bigint), public.loot_compra(bigint, text), public.loot_apri(bigint), public.loot_equipaggia(bigint, text, text) from public, anon;
grant execute on function public.loot_stato(bigint), public.loot_compra(bigint, text), public.loot_apri(bigint), public.loot_equipaggia(bigint, text, text) to authenticated;
