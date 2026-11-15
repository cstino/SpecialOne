-- LootOne: PallOni come premio di fine stagione e coppe in bacheca (docs/decisioni-lootone.md §12, confermato il 12/11/2026).
-- I premi si sommano (regular season + playoff + individuali). Si assegnano da soli, una volta, appena la stagione
-- risulta conclusa: li matura la prima apertura di LootOne da parte di un allenatore della lega, come i premi partita.
-- Valgono solo per le stagioni finite dopo l'accensione di LootOne nella lega.

create table if not exists public.loot_premi_stagione (
  season_id bigint not null references public.seasons(id) on delete cascade,
  team_id bigint not null references public.teams(id) on delete cascade,
  motivo text not null,
  special smallint not null default 0, ultimate smallint not null default 0, rara smallint not null default 0, comune smallint not null default 0,
  user_id uuid,                      -- a chi sono andati i PallOni (null: squadra senza allenatore, nessun PallOne)
  creato_il timestamptz not null default now(),
  primary key (season_id, team_id, motivo)
);
grant select on public.loot_premi_stagione to anon;
grant select, insert, update, delete on public.loot_premi_stagione to authenticated, service_role;
alter table public.loot_premi_stagione enable row level security;
drop policy if exists loot_premi_stagione_lettura on public.loot_premi_stagione;
create policy loot_premi_stagione_lettura on public.loot_premi_stagione for select to authenticated using (user_id = (select auth.uid()));

-- I premi di una stagione conclusa. Rilanciabile: il registro impedisce di dare due volte lo stesso premio.
create or replace function private.loot_premi_stagione(p_season_id bigint) returns integer
language plpgsql security definer set search_path to '' as $$
declare v_s public.seasons; v_dal timestamptz; r record; v_n integer := 0; v_rar text; v_quanti integer;
begin
  select * into v_s from public.seasons where id = p_season_id;
  if not found or v_s.stato <> 'conclusa' then return 0; end if;
  select lootone_dal into v_dal from public.leagues where id = v_s.league_id;
  if v_dal is null or v_s.data_fine is null or v_s.data_fine < (v_dal at time zone 'Europe/Rome')::date then return 0; end if;

  for r in
    with premi(team_id, motivo, special, ultimate, rara, comune) as (
      -- regular season: il pacchetto dipende dal piazzamento (nella propria conferenza, dove ci sono)
      select st.team_id, 'regular',
             case when st.posizione = 1 then 1 else 0 end,
             case st.posizione when 1 then 1 when 2 then 2 when 3 then 1 when 4 then 1 else 0 end,
             case when st.posizione in (1, 2, 4) then 1 when st.posizione = 3 then 2 when st.posizione <= 6 then 2 else 1 end,
             case when st.posizione <= 3 then 1 when st.posizione <= 10 then 2 else 1 end
        from public.standings st where st.season_id = p_season_id and st.posizione is not null
      union all   -- playoff per il titolo
      select b.vincitore_team_id, 'title_campione', 3, 0, 0, 0 from public.brackets b
       where b.season_id = p_season_id and b.tipo = 'title' and b.stato = 'concluso' and b.vincitore_team_id is not null
      union all
      select b.finalista_team_id, 'title_finalista', 2, 0, 0, 0 from public.brackets b
       where b.season_id = p_season_id and b.tipo = 'title' and b.stato = 'concluso' and b.finalista_team_id is not null
      union all   -- eliminati nei turni prima della finale: semifinale 1 Special, quarti 2 Ultimate, play-in 1 Ultimate
      select case when t.vincitore_team_id = t.alta_team_id then t.bassa_team_id else t.alta_team_id end,
             case u.ultimo - t.turno when 1 then 'title_semifinale' when 2 then 'title_quarti' else 'title_playin' end,
             case when u.ultimo - t.turno = 1 then 1 else 0 end,
             case u.ultimo - t.turno when 2 then 2 when 3 then 1 else 0 end, 0, 0
        from public.brackets b
        join public.bracket_ties t on t.bracket_id = b.id and t.vincitore_team_id is not null
        cross join lateral (select max(x.turno) as ultimo from public.bracket_ties x where x.bracket_id = b.id) u
       where b.season_id = p_season_id and b.tipo = 'title' and b.stato = 'concluso' and u.ultimo - t.turno between 1 and 3
      union all   -- Draft Playoff
      select b.vincitore_team_id, 'draft_vincitore', 0, 1, 0, 0 from public.brackets b
       where b.season_id = p_season_id and b.tipo = 'draft' and b.stato = 'concluso' and b.vincitore_team_id is not null
      union all
      select b.finalista_team_id, 'draft_finalista', 0, 0, 2, 0 from public.brackets b
       where b.season_id = p_season_id and b.tipo = 'draft' and b.stato = 'concluso' and b.finalista_team_id is not null
    )
    select p.team_id, p.motivo, p.special, p.ultimate, p.rara, p.comune, t.user_id
      from premi p join public.teams t on t.id = p.team_id
     where p.team_id is not null
  loop
    insert into public.loot_premi_stagione (season_id, team_id, motivo, special, ultimate, rara, comune, user_id)
    values (p_season_id, r.team_id, r.motivo, r.special, r.ultimate, r.rara, r.comune, r.user_id)
    on conflict do nothing;
    continue when not found or r.user_id is null;
    foreach v_rar in array array['special', 'ultimate', 'rara', 'comune'] loop
      v_quanti := case v_rar when 'special' then r.special when 'ultimate' then r.ultimate when 'rara' then r.rara else r.comune end;
      if v_quanti > 0 then
        insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine)
        select v_s.league_id, r.user_id, r.team_id, v_rar, 'traguardo' from generate_series(1, v_quanti);
        v_n := v_n + v_quanti;
      end if;
    end loop;
  end loop;

  -- Capocannoniere della stagione: 1 Ultimate alla sua squadra. Il premio individuale si legge dalla stessa funzione
  -- dell'albo (public.premi_individuali_lega), che vuole un allenatore della lega: se chi apre non lo e', si salta.
  begin
    for r in
      select distinct pi.team_id, t.user_id from public.premi_individuali_lega(v_s.league_id) pi
        join public.teams t on t.id = pi.team_id where pi.season_id = p_season_id and pi.premio = 'marcatore'
    loop
      insert into public.loot_premi_stagione (season_id, team_id, motivo, ultimate, user_id)
      values (p_season_id, r.team_id, 'capocannoniere', 1, r.user_id) on conflict do nothing;
      continue when not found or r.user_id is null;
      insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine) values (v_s.league_id, r.user_id, r.team_id, 'ultimate', 'traguardo');
      v_n := v_n + 1;
    end loop;
  exception when insufficient_privilege then null;
  end;
  return v_n;
end $$;

-- Tutte le stagioni concluse della lega che non hanno ancora avuto i premi.
create or replace function private.loot_premi_stagioni(p_league_id bigint) returns integer
language plpgsql security definer set search_path to '' as $$
declare v_dal timestamptz; r record; v_n integer := 0;
begin
  select lootone_dal into v_dal from public.leagues where id = p_league_id;
  if v_dal is null then return 0; end if;
  for r in
    select s.id from public.seasons s
     where s.league_id = p_league_id and s.stato = 'conclusa' and s.data_fine >= (v_dal at time zone 'Europe/Rome')::date
       and not exists (select 1 from public.loot_premi_stagione x where x.season_id = s.id and x.motivo = 'regular')
     order by s.numero
  loop
    perform pg_advisory_xact_lock(hashtextextended('loot_premi_stagione:' || r.id, 0));
    v_n := v_n + private.loot_premi_stagione(r.id);
  end loop;
  return v_n;
end $$;

-- Le coppe di una squadra: non escono dai PallOni, le ha solo chi le vince. Si leggono dai risultati, di ogni stagione.
create or replace function private.loot_coppe(p_league_id bigint, p_team_id bigint) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', c.tipo, 'stagione', c.stagione, 'conferenza', c.conferenza) order by c.stagione desc, c.ordine), '[]'::jsonb)
    from (
      select case b.tipo when 'title' then 'titolo' else 'draft' end as tipo, s.numero as stagione, null::text as conferenza,
             case b.tipo when 'title' then 0 else 2 end as ordine
        from public.brackets b join public.seasons s on s.id = b.season_id
       where b.league_id = p_league_id and b.stato = 'concluso' and b.vincitore_team_id = p_team_id and b.tipo in ('title', 'draft')
      union all
      select 'regular', s.numero, st.conferenza, 1
        from public.standings st join public.seasons s on s.id = st.season_id
       where st.league_id = p_league_id and st.team_id = p_team_id and st.posizione = 1 and s.stato = 'conclusa'
    ) c
$$;

CREATE OR REPLACE FUNCTION public.loot_stato(p_league_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_reg jsonb := private.loot_regole(); v_team bigint; v_livello smallint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then return jsonb_build_object('attivo', false); end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);   -- matura anche i premi partita
  perform private.loot_palloni_partita(p_league_id, v_utente);
  perform private.loot_premi_stagioni(p_league_id);   -- i PallOni di fine stagione, appena una stagione si conclude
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
    'coppe', private.loot_coppe(p_league_id, v_team),
    'equip', (select jsonb_build_object('stadio', stadio_id, 'canzone', canzone_id) from public.loot_equip where team_id = v_team));
end $function$;
