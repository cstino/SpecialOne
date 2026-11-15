-- Prepartita (13/11/2026, richiesta del committente): un posto solo dove scegliere cosa si porta nella partita live:
-- lo stadio, la canzone del gol e le frasi veloci. Stadio e canzone restano in loot_equip (loot_equipaggia); qui si
-- aggiungono le frasi: se ne portano al massimo 8, scelte fra la dozzina di base (di tutti) e quelle trovate nei PallOni.

alter table public.loot_equip add column if not exists frasi text[] not null default '{}';

-- La dozzina di base (docs/decisioni-lootone.md §13): non sta nel catalogo, non esce dai PallOni, ce l'hanno tutti.
create or replace function private.loot_frasi_base() returns jsonb language sql immutable set search_path to '' as $$
  select '[
    {"id": "base-01", "nome": "Buona partita!",       "verso": "tutti",      "barra": -2},
    {"id": "base-02", "nome": "Bel gol.",             "verso": "avversario", "barra": -2},
    {"id": "base-03", "nome": "Complimenti.",         "verso": "avversario", "barra": -2},
    {"id": "base-04", "nome": "Bravo!",               "verso": "giocatori",  "barra": -1},
    {"id": "base-05", "nome": "Peccato.",             "verso": "tutti",      "barra": 0},
    {"id": "base-06", "nome": "Forza ragazzi!",       "verso": "giocatori",  "barra": 0},
    {"id": "base-07", "nome": "Dai, dai, dai!",       "verso": "giocatori",  "barra": 0},
    {"id": "base-08", "nome": "Era fallo!",           "verso": "arbitro",    "barra": 5},
    {"id": "base-09", "nome": "Giochiamo!",           "verso": "tutti",      "barra": 1},
    {"id": "base-10", "nome": "Scusa.",               "verso": "avversario", "barra": -3},
    {"id": "base-11", "nome": "Arbitro, tutto bene?", "verso": "arbitro",    "barra": 4},
    {"id": "base-12", "nome": "Bella partita.",       "verso": "tutti",      "barra": -2}
  ]'::jsonb
$$;

-- Le frasi che una squadra porta in partita: quelle scelte, tolte le non piu' valide; se non ha scelto, le prime 8 di base.
-- La usera' anche la partita live.
create or replace function private.loot_frasi_squadra(p_league_id bigint, p_user uuid, p_team_id bigint) returns text[]
language sql stable set search_path to '' as $$
  with scelte as (
    select f.id, f.pos from public.loot_equip e, unnest(e.frasi) with ordinality as f(id, pos)
     where e.team_id = p_team_id
       and (exists (select 1 from jsonb_array_elements(private.loot_frasi_base()) b where b ->> 'id' = f.id)
         or exists (select 1 from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                     where s.league_id = p_league_id and s.user_id = p_user and s.oggetto_id = f.id and o.tipo = 'frase'))
  )
  select case when exists (select 1 from scelte) then (select array_agg(id order by pos) from scelte)
              else (select array_agg(b ->> 'id' order by pos) from jsonb_array_elements(private.loot_frasi_base()) with ordinality as x(b, pos) where pos <= 8) end
$$;

create or replace function public.prepartita_stato(p_league_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_team bigint; v_livello smallint; v_reg jsonb := private.loot_regole();
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then return jsonb_build_object('attivo', false); end if;
  select t.id into v_team from public.teams t where t.league_id = p_league_id and t.user_id = v_utente and t.attiva;
  if v_team is null then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  select coalesce(livello_stadio, 0) into v_livello from public.team_risorse where team_id = v_team;
  return jsonb_build_object(
    'attivo', true, 'livello_stadio', coalesce(v_livello, 0), 'max_frasi', 8,
    'stadi', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'img', o.dati ->> 'img',
                          'serve', (v_reg -> 'livello_stadio' ->> o.rarita)::integer)
                          order by array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita) desc, o.nome)
                         from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                        where s.league_id = p_league_id and s.user_id = v_utente and o.tipo = 'stadio' and o.attivo), '[]'::jsonb),
    'canzoni', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'file', o.dati ->> 'file')
                          order by array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita) desc, o.nome)
                         from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                        where s.league_id = p_league_id and s.user_id = v_utente and o.tipo = 'canzone' and o.attivo), '[]'::jsonb),
    'frasi', (select jsonb_agg(b || jsonb_build_object('rarita', null, 'base', true) order by pos)
                from jsonb_array_elements(private.loot_frasi_base()) with ordinality as x(b, pos))
          || coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'base', false,
                          'verso', o.dati ->> 'verso', 'barra', (o.dati ->> 'barra')::integer)
                          order by array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita) desc, o.nome)
                         from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                        where s.league_id = p_league_id and s.user_id = v_utente and o.tipo = 'frase' and o.attivo), '[]'::jsonb),
    'totali', (select jsonb_object_agg(tipo, n) from (select tipo, count(*) as n from public.loot_oggetti
                where attivo and tipo in ('stadio', 'canzone', 'frase') group by tipo) c),
    'equip', jsonb_build_object(
      'stadio', (select stadio_id from public.loot_equip where team_id = v_team),
      'canzone', (select canzone_id from public.loot_equip where team_id = v_team),
      'frasi', to_jsonb(private.loot_frasi_squadra(p_league_id, v_utente, v_team))));
end $$;

create or replace function public.prepartita_frasi(p_league_id bigint, p_frasi text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_team bigint; v_id text; v_n integer := coalesce(cardinality(p_frasi), 0);
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then raise exception using errcode = '42501', message = 'LootOne non è aperto in questa lega.'; end if;
  select t.id into v_team from public.teams t where t.league_id = p_league_id and t.user_id = v_utente and t.attiva;
  if v_team is null then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  if v_n < 1 then raise exception using errcode = '22023', message = 'Porta almeno una frase.'; end if;
  if v_n > 8 then raise exception using errcode = '22023', message = 'Puoi portare al massimo 8 frasi.'; end if;
  if v_n <> (select count(distinct x) from unnest(p_frasi) x) then raise exception using errcode = '22023', message = 'Hai scelto due volte la stessa frase.'; end if;
  foreach v_id in array p_frasi loop
    if not exists (select 1 from jsonb_array_elements(private.loot_frasi_base()) b where b ->> 'id' = v_id)
       and not exists (select 1 from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                        where s.league_id = p_league_id and s.user_id = v_utente and s.oggetto_id = v_id and o.tipo = 'frase' and o.attivo) then
      raise exception using errcode = '42501', message = 'Non possiedi una di queste frasi.';
    end if;
  end loop;
  insert into public.loot_equip (team_id, league_id, frasi) values (v_team, p_league_id, p_frasi)
  on conflict (team_id) do update set frasi = excluded.frasi, aggiornato_il = now();
  return jsonb_build_object('frasi', to_jsonb(p_frasi));
end $$;

revoke all on function public.prepartita_stato(bigint), public.prepartita_frasi(bigint, text[]) from public, anon;
grant execute on function public.prepartita_stato(bigint), public.prepartita_frasi(bigint, text[]) to authenticated;
