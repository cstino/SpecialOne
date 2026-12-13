-- LootOne: cimeli della bacheca, doppioni da bruciare e serie (docs/decisioni-lootone.md §11, deciso il 12/11/2026).
--  * i cimeli sono della lega stessa e non stanno nel catalogo: gagliardetto e spilla di una squadra, biglietto di una
--    partita gia' giocata, e la sciarpa (aggiunta il 12/11 sera, approvata la base). Un premio-oggetto su tre e' un cimelio.
--  * la pesca e' a caso: non si danno piu' prima gli oggetti mancanti, quindi i doppioni esistono e si contano;
--  * niente piu' rimborso in DollarOne: cinque doppioni della stessa rarita' si bruciano per un PallOne di quella rarita';
--  * ogni oggetto del catalogo porta la serie in cui e' uscito (lancio = 1).

alter table public.loot_oggetti add column if not exists serie smallint not null default 1;
alter table public.loot_possesso add column if not exists quantita integer not null default 1;
alter table public.loot_possesso drop constraint if exists loot_possesso_quantita_check;
alter table public.loot_possesso add constraint loot_possesso_quantita_check check (quantita >= 1);

alter table public.loot_palloni drop constraint loot_palloni_origine_check;
alter table public.loot_palloni add constraint loot_palloni_origine_check
  check (origine = any (array['partita', 'shop', 'sponsor', 'traguardo', 'regalo', 'doppioni']));

create table if not exists public.loot_cimeli (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  user_id uuid not null,
  tipo text not null check (tipo in ('gagliardetto', 'spilla', 'sciarpa', 'biglietto')),
  team_id bigint references public.teams(id) on delete cascade,
  fixture_id bigint references public.fixtures(id) on delete cascade,
  rarita text not null check (rarita in ('comune', 'rara', 'ultimate', 'special')),
  quantita integer not null default 1 check (quantita >= 1),
  ottenuto_il timestamptz not null default now(),
  -- il biglietto e' di una partita, gli altri cimeli di una squadra
  check ((tipo = 'biglietto') = (fixture_id is not null)),
  check ((tipo = 'biglietto') = (team_id is null))
);
create unique index if not exists loot_cimeli_squadra on public.loot_cimeli (league_id, user_id, tipo, team_id) where team_id is not null;
create unique index if not exists loot_cimeli_partita on public.loot_cimeli (league_id, user_id, fixture_id) where fixture_id is not null;

grant select on public.loot_cimeli to anon;
grant select, insert, update, delete on public.loot_cimeli to authenticated, service_role;
alter table public.loot_cimeli enable row level security;
-- si legge solo la propria bacheca; si scrive solo dalle funzioni
drop policy if exists loot_cimeli_lettura on public.loot_cimeli;
create policy loot_cimeli_lettura on public.loot_cimeli for select to authenticated using (user_id = (select auth.uid()));

-- La rarita' di un biglietto: campionato Comune; nel tabellone del titolo la finale e' Special e la semifinale
-- Ultimate; ogni altra partita di playoff (play-in, quarti, Draft Playoff) e' Rara.
create or replace function private.loot_rarita_biglietto(p_tie_id bigint) returns text language sql stable set search_path to '' as $$
  select case
    when p_tie_id is null then 'comune'
    else coalesce((select case when b.tipo = 'title' and t.turno = u.ultimo then 'special'
                               when b.tipo = 'title' and t.turno = u.ultimo - 1 then 'ultimate'
                               else 'rara' end
                     from public.bracket_ties t
                     join public.brackets b on b.id = t.bracket_id
                     cross join lateral (select max(x.turno) as ultimo from public.bracket_ties x where x.bracket_id = t.bracket_id) u
                    where t.id = p_tie_id), 'rara')
  end
$$;

-- Un cimelio a caso di quella rarita' nella lega: prima il genere (ognuno con lo stesso peso, cosi' i biglietti, che
-- sono centinaia, non sommergono gagliardetti e spille), poi l'oggetto. I biglietti sono solo di partite giocate da
-- piu' di 24 ore: un premio non deve svelare un risultato che l'allenatore non ha ancora visto.
create or replace function private.loot_cimelio(p_league_id bigint, p_fascia text)
returns table (tipo text, team_id bigint, fixture_id bigint) language sql volatile set search_path to '' as $$
  with candidati as materialized (
    select 'spilla'::text as tipo, t.id as team_id, null::bigint as fixture_id
      from public.teams t where t.league_id = p_league_id and t.attiva and p_fascia = 'comune'
    union all
    select 'sciarpa', t.id, null::bigint
      from public.teams t where t.league_id = p_league_id and t.attiva and p_fascia = 'comune'
    union all
    select 'gagliardetto', t.id, null::bigint
      from public.teams t where t.league_id = p_league_id and t.attiva
       and p_fascia = case when t.campione_in_carica then 'ultimate' else 'rara' end
    union all
    select 'biglietto', null::bigint, f.id
      from public.fixtures f where f.league_id = p_league_id and f.stato = 'simulata'
       and f.data_sim < now() - interval '24 hours' and private.loot_rarita_biglietto(f.bracket_tie_id) = p_fascia
  ), genere as materialized (
    select g.tipo from (select distinct c.tipo from candidati c) g order by random() limit 1
  )
  select c.tipo, c.team_id, c.fixture_id from candidati c where c.tipo = (select g.tipo from genere g) order by random() limit 1
$$;

-- Come si racconta un cimelio all'app: la squadra, oppure la partita con squadre, risultato e giornata.
create or replace function private.loot_cimelio_json(p_tipo text, p_team_id bigint, p_fixture_id bigint, p_rarita text, p_quantita integer)
returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('tipo', p_tipo, 'rarita', p_rarita, 'quantita', p_quantita) || case
    when p_fixture_id is null then
      (select jsonb_build_object('team_id', t.id, 'squadra', t.nome,
              'nome', case p_tipo when 'gagliardetto' then 'Gagliardetto' when 'spilla' then 'Spilla' else 'Sciarpa' end || ' · ' || t.nome)
         from public.teams t where t.id = p_team_id)
    else
      (select jsonb_build_object('fixture_id', f.id, 'giornata', f.giornata, 'stagione', s.numero,
              'data', to_char(f.data_sim at time zone 'Europe/Rome', 'DD/MM/YYYY'),
              'casa_id', th.id, 'casa', th.nome, 'ospite_id', ta.id, 'ospite', ta.nome,
              'stadio', th.nome_stadio, 'lega', (select l.nome from public.leagues l where l.id = f.league_id),
              'gol_casa', m.gol_home, 'gol_ospite', m.gol_away, 'playoff', f.bracket_tie_id is not null,
              'nome', th.nome || ' ' || m.gol_home || '–' || m.gol_away || ' ' || ta.nome)
         from public.fixtures f
         join public.seasons s on s.id = f.season_id
         join public.teams th on th.id = f.home_team_id
         join public.teams ta on ta.id = f.away_team_id
         left join public.matches m on m.fixture_id = f.id
        where f.id = p_fixture_id)
  end
$$;

-- Quanti doppioni ha l'allenatore, per rarita': oggetti del catalogo e cimeli insieme.
create or replace function private.loot_doppioni(p_league_id bigint, p_user uuid) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_object_agg(r.rarita, coalesce(d.n, 0))
    from unnest(array['comune', 'rara', 'ultimate', 'special']) as r(rarita)
    left join (
      select x.rarita, sum(x.n)::integer as n from (
        select o.rarita, s.quantita - 1 as n from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
         where s.league_id = p_league_id and s.user_id = p_user
        union all
        select c.rarita, c.quantita - 1 from public.loot_cimeli c where c.league_id = p_league_id and c.user_id = p_user
      ) x group by x.rarita
    ) d on d.rarita = r.rarita
$$;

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
    'regole', jsonb_build_object('prezzi', v_reg -> 'prezzi', 'limite_giorno', v_reg -> 'limite_giorno', 'livello_stadio', v_reg -> 'livello_stadio',
                                 'doppioni_per_pallone', 5),
    'comprati_oggi', (select count(*) from public.loot_palloni where league_id = p_league_id and user_id = v_utente and origine = 'shop'
                        and (creato_il at time zone 'Europe/Rome')::date = (now() at time zone 'Europe/Rome')::date),
    'livello_stadio', coalesce(v_livello, 0),
    'palloni', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'rarita', rarita, 'origine', origine, 'creato_il', creato_il) order by creato_il)
                           from public.loot_palloni where league_id = p_league_id and user_id = v_utente and aperto_il is null), '[]'::jsonb),
    'oggetti', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'tipo', o.tipo, 'rarita', o.rarita, 'nome', o.nome, 'dati', o.dati, 'serie', o.serie,
                           'mio', s.oggetto_id is not null, 'quantita', coalesce(s.quantita, 0))
                           order by o.tipo, array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita), o.nome)
                           from public.loot_oggetti o
                           left join public.loot_possesso s on s.league_id = p_league_id and s.user_id = v_utente and s.oggetto_id = o.id
                          where o.attivo), '[]'::jsonb),
    'cimeli', coalesce((select jsonb_agg(private.loot_cimelio_json(c.tipo, c.team_id, c.fixture_id, c.rarita, c.quantita) order by c.ottenuto_il desc)
                          from public.loot_cimeli c where c.league_id = p_league_id and c.user_id = v_utente), '[]'::jsonb),
    'doppioni', private.loot_doppioni(p_league_id, v_utente),
    'equip', (select jsonb_build_object('stadio', stadio_id, 'canzone', canzone_id) from public.loot_equip where team_id = v_team));
end $$;

create or replace function public.loot_apri(p_pallone_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_utente uuid := (select auth.uid()); v_p public.loot_palloni; v_reg jsonb := private.loot_regole();
  v_fascia text; v_tipo text; v_regola jsonb; v_ogg public.loot_oggetti; v_premio jsonb; v_monete integer := 0; v_bustine integer := 0;
  v_ctipo text; v_cteam bigint; v_cfix bigint; v_q integer;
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
    -- Prima il tipo, poi l'oggetto: un premio-oggetto su tre e' un cimelio della lega, gli altri due un oggetto del
    -- catalogo. Dentro il tipo si pesca a caso: se c'e' gia', e' un doppione e si conta (si brucia con loot_brucia).
    if random() < 1.0 / 3 then
      select c.tipo, c.team_id, c.fixture_id into v_ctipo, v_cteam, v_cfix from private.loot_cimelio(v_p.league_id, v_fascia) c;
    end if;
    if v_ctipo is not null then
      if v_cfix is not null then
        insert into public.loot_cimeli (league_id, user_id, tipo, fixture_id, rarita) values (v_p.league_id, v_utente, v_ctipo, v_cfix, v_fascia)
        on conflict (league_id, user_id, fixture_id) where fixture_id is not null do update set quantita = public.loot_cimeli.quantita + 1
        returning quantita into v_q;
      else
        insert into public.loot_cimeli (league_id, user_id, tipo, team_id, rarita) values (v_p.league_id, v_utente, v_ctipo, v_cteam, v_fascia)
        on conflict (league_id, user_id, tipo, team_id) where team_id is not null do update set quantita = public.loot_cimeli.quantita + 1
        returning quantita into v_q;
      end if;
      v_tipo := 'cimelio';
      v_premio := jsonb_build_object('tipo', 'cimelio', 'fascia', v_fascia, 'doppione', v_q > 1,
        'cimelio', private.loot_cimelio_json(v_ctipo, v_cteam, v_cfix, v_fascia, v_q));
    else
      select o.* into v_ogg from public.loot_oggetti o where o.attivo and o.rarita = v_fascia order by random() limit 1;
      if v_ogg.id is null then
        v_tipo := 'monete';   -- catalogo vuoto in questa fascia
      else
        insert into public.loot_possesso (league_id, user_id, oggetto_id) values (v_p.league_id, v_utente, v_ogg.id)
        on conflict (league_id, user_id, oggetto_id) do update set quantita = public.loot_possesso.quantita + 1
        returning quantita into v_q;
        v_premio := jsonb_build_object('tipo', 'oggetto', 'fascia', v_fascia, 'doppione', v_q > 1,
          'oggetto', jsonb_build_object('id', v_ogg.id, 'tipo', v_ogg.tipo, 'rarita', v_ogg.rarita, 'nome', v_ogg.nome, 'dati', v_ogg.dati,
                                        'serie', v_ogg.serie, 'quantita', v_q));
      end if;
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
    'dollarone', (select crediti from public.casino_saldi where league_id = v_p.league_id and user_id = v_utente),
    'doppioni', private.loot_doppioni(v_p.league_id, v_utente));
end $$;

-- Brucia cinque doppioni di una rarita' (oggetti del catalogo e cimeli insieme) e da' un PallOne di quella rarita'.
-- Si consumano prima le righe con piu' copie; la prima copia di ogni oggetto non si tocca mai.
create or replace function public.loot_brucia(p_league_id bigint, p_rarita text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_servono integer := 5; v_ha integer; v_tolti integer := 0; r record; v_n integer; v_id bigint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then raise exception using errcode = '42501', message = 'LootOne non è aperto in questa lega.'; end if;
  if p_rarita is null or p_rarita not in ('comune', 'rara', 'ultimate', 'special') then raise exception using errcode = '22023', message = 'Rarità non valida.'; end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);
  -- un solo bruciatore alla volta per allenatore: due richieste insieme non devono spendere gli stessi doppioni
  perform pg_advisory_xact_lock(hashtextextended('loot_brucia:' || p_league_id || ':' || v_utente, 0));
  v_ha := coalesce((private.loot_doppioni(p_league_id, v_utente) ->> p_rarita)::integer, 0);
  if v_ha < v_servono then
    raise exception using errcode = '22023', message = format('Servono %s doppioni di questa rarità: ne hai %s.', v_servono, v_ha);
  end if;
  for r in
    select 'oggetto' as dove, s.oggetto_id as chiave, null::bigint as id, s.quantita from public.loot_possesso s
      join public.loot_oggetti o on o.id = s.oggetto_id
     where s.league_id = p_league_id and s.user_id = v_utente and o.rarita = p_rarita and s.quantita > 1
    union all
    select 'cimelio', null, c.id, c.quantita from public.loot_cimeli c
     where c.league_id = p_league_id and c.user_id = v_utente and c.rarita = p_rarita and c.quantita > 1
    order by 4 desc
  loop
    exit when v_tolti >= v_servono;
    v_n := least(r.quantita - 1, v_servono - v_tolti);
    if r.dove = 'oggetto' then
      update public.loot_possesso set quantita = quantita - v_n where league_id = p_league_id and user_id = v_utente and oggetto_id = r.chiave;
    else
      update public.loot_cimeli set quantita = quantita - v_n where id = r.id;
    end if;
    v_tolti := v_tolti + v_n;
  end loop;
  insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine) values (p_league_id, v_utente, v_saldo.team_id, p_rarita, 'doppioni')
  returning id into v_id;
  return jsonb_build_object('pallone_id', v_id, 'rarita', p_rarita, 'bruciati', v_tolti, 'doppioni', private.loot_doppioni(p_league_id, v_utente));
end $$;

revoke all on function public.loot_brucia(bigint, text) from public, anon;
grant execute on function public.loot_brucia(bigint, text) to authenticated;
