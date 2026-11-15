-- Divise delle squadre (LootOne, docs/decisioni-lootone.md §8): casa, trasferta e portiere, create dall'allenatore.
-- Si salva solo cio' che si possiede: le fantasie e gli sponsor «di tutti» oppure quelli trovati nei PallOni.
-- Attive dove e' acceso LootOne.

create table if not exists public.team_divise (
  team_id bigint primary key references public.teams(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  divise jsonb not null,
  aggiornata_il timestamptz not null default now()
);
grant select on public.team_divise to anon;
grant select, insert, update, delete on public.team_divise to authenticated, service_role;
alter table public.team_divise enable row level security;
-- le divise si vedono in campo: le legge chiunque sia entrato; si scrivono solo dalla funzione
drop policy if exists team_divise_lettura on public.team_divise;
create policy team_divise_lettura on public.team_divise for select to authenticated using (true);

-- Cosa puo' usare l'allenatore: oggetti «di tutti» e quelli che possiede in questa lega.
create or replace function private.divise_possedute(p_league_id bigint, p_user uuid) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'fantasie', to_jsonb(array['tinta', 'righe-v', 'righe-o', 'maniche'] || coalesce((
        select array_agg(o.dati ->> 'fantasia') from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
         where s.league_id = p_league_id and s.user_id = p_user and o.tipo = 'fantasia'), '{}')),
    'principali', to_jsonb(array['specialone', 'pepsi'] || coalesce((
        select array_agg(o.dati ->> 'slug') from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
         where s.league_id = p_league_id and s.user_id = p_user and o.tipo = 'sponsor' and o.dati ->> 'ruolo' = 'principale'), '{}')),
    'tecnici', to_jsonb(array['lotto', 'umbro'] || coalesce((
        select array_agg(o.dati ->> 'slug') from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
         where s.league_id = p_league_id and s.user_id = p_user and o.tipo = 'sponsor' and o.dati ->> 'ruolo' = 'tecnico'), '{}')))
$$;

create or replace function public.divise_stato(p_league_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_team bigint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then return jsonb_build_object('attivo', false); end if;
  select t.id into v_team from public.teams t where t.league_id = p_league_id and t.user_id = v_utente and t.attiva limit 1;
  if v_team is null then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  return jsonb_build_object('attivo', true, 'team_id', v_team,
    'divise', (select d.divise from public.team_divise d where d.team_id = v_team),
    'possedute', private.divise_possedute(p_league_id, v_utente));
end $$;

create or replace function public.divise_salva(p_league_id bigint, p_divise jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_utente uuid := (select auth.uid()); v_team bigint; v_mie jsonb; v_lato text; d jsonb; v_pulite jsonb := '{}'::jsonb;
  v_principale text; v_tecnico text;
  -- distanza fra due colori principali: sotto 95 le due maglie si confondono in campo
  v_dist numeric;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then raise exception using errcode = '42501', message = 'Le divise non sono ancora aperte in questa lega.'; end if;
  select t.id into v_team from public.teams t where t.league_id = p_league_id and t.user_id = v_utente and t.attiva limit 1;
  if v_team is null then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  v_mie := private.divise_possedute(p_league_id, v_utente);
  v_principale := p_divise -> 'casa' ->> 'principale'; v_tecnico := p_divise -> 'casa' ->> 'tecnico';

  foreach v_lato in array array['casa', 'trasferta', 'portiere'] loop
    d := p_divise -> v_lato;
    if d is null or jsonb_typeof(d) <> 'object' then raise exception using errcode = '22023', message = format('Manca la divisa «%s».', v_lato); end if;
    if coalesce(d ->> 'c1', '') !~ '^#[0-9a-fA-F]{6}$' or coalesce(d ->> 'c2', '') !~ '^#[0-9a-fA-F]{6}$' or coalesce(d ->> 'c3', '') !~ '^#[0-9a-fA-F]{6}$' then
      raise exception using errcode = '22023', message = format('Colori non validi nella divisa «%s».', v_lato); end if;
    if coalesce(d ->> 'colletto', '') not in ('1', '2', '3') or coalesce(d ->> 'stemma', '') not in ('sinistra', 'destra') then
      raise exception using errcode = '22023', message = format('Colletto o stemma non validi nella divisa «%s».', v_lato); end if;
    if not (v_mie -> 'fantasie') ? coalesce(d ->> 'fantasia', '') then
      raise exception using errcode = '22023', message = format('La fantasia della divisa «%s» non è ancora tua: si trova nei PallOni.', v_lato); end if;
    -- uno sponsor principale e uno tecnico per squadra: uguali sulle tre divise
    if d ->> 'principale' is distinct from v_principale or d ->> 'tecnico' is distinct from v_tecnico then
      raise exception using errcode = '22023', message = 'Lo sponsor deve essere lo stesso sulle tre divise.'; end if;
    v_pulite := v_pulite || jsonb_build_object(v_lato, jsonb_build_object('fantasia', d ->> 'fantasia', 'c1', lower(d ->> 'c1'), 'c2', lower(d ->> 'c2'),
      'c3', lower(d ->> 'c3'), 'colletto', (d ->> 'colletto')::int, 'principale', v_principale, 'tecnico', v_tecnico, 'stemma', d ->> 'stemma'));
  end loop;
  if not (v_mie -> 'principali') ? coalesce(v_principale, '') then raise exception using errcode = '22023', message = 'Lo sponsor principale non è ancora tuo: si trova nei PallOni.'; end if;
  if not (v_mie -> 'tecnici') ? coalesce(v_tecnico, '') then raise exception using errcode = '22023', message = 'Lo sponsor tecnico non è ancora tuo: si trova nei PallOni.'; end if;

  for v_lato, v_dist in
    select x.coppia, sqrt(power(('x' || substr(x.a, 2, 2))::bit(8)::int - ('x' || substr(x.b, 2, 2))::bit(8)::int, 2)
                        + power(('x' || substr(x.a, 4, 2))::bit(8)::int - ('x' || substr(x.b, 4, 2))::bit(8)::int, 2)
                        + power(('x' || substr(x.a, 6, 2))::bit(8)::int - ('x' || substr(x.b, 6, 2))::bit(8)::int, 2))
      from (values ('casa e trasferta', v_pulite -> 'casa' ->> 'c1', v_pulite -> 'trasferta' ->> 'c1'),
                   ('portiere e casa', v_pulite -> 'portiere' ->> 'c1', v_pulite -> 'casa' ->> 'c1'),
                   ('portiere e trasferta', v_pulite -> 'portiere' ->> 'c1', v_pulite -> 'trasferta' ->> 'c1')) as x(coppia, a, b)
  loop
    if v_dist < 95 then raise exception using errcode = '22023', message = format('Le divise di %s sono troppo simili: cambia il colore principale di una delle due.', v_lato); end if;
  end loop;

  insert into public.team_divise (team_id, league_id, divise) values (v_team, p_league_id, v_pulite)
  on conflict (team_id) do update set divise = excluded.divise, aggiornata_il = now();
  return jsonb_build_object('divise', v_pulite);
end $$;

revoke all on function public.divise_stato(bigint), public.divise_salva(bigint, jsonb) from public, anon;
grant execute on function public.divise_stato(bigint), public.divise_salva(bigint, jsonb) to authenticated;
