-- Le frasi veloci della partita live: quelle che l'allenatore ha scelto nel Prepartita (loot_equip.frasi, le 8 di
-- base se non ha scelto), invece delle otto di prova uguali per tutti (17/12/2026, segnalato da AC Arrosticini).
-- private.loot_frasi_squadra decide quali (solo quelle che possiede davvero); qui si aggiungono testo, verso, effetto
-- sulla pazienza dell'arbitro (barra) e rarita', nell'ordine scelto.

create or replace function private.frasi_live(p_league_id bigint, p_team_id bigint)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(jsonb_agg(x.f order by x.pos), '[]'::jsonb)
  from (
    select s.pos, coalesce(
      (select jsonb_build_object('id', b ->> 'id', 'nome', b ->> 'nome', 'verso', b ->> 'verso', 'barra', (b ->> 'barra')::numeric)
         from jsonb_array_elements(private.loot_frasi_base()) b where b ->> 'id' = s.id),
      (select jsonb_build_object('id', o.id, 'nome', o.nome, 'verso', o.dati ->> 'verso', 'barra', (o.dati ->> 'barra')::numeric, 'rarita', o.rarita)
         from public.loot_oggetti o where o.id = s.id and o.tipo = 'frase')) as f
    from unnest(private.loot_frasi_squadra(p_league_id, (select t.user_id from public.teams t where t.id = p_team_id), p_team_id))
         with ordinality as s(id, pos)
  ) x
  where x.f is not null
$function$;

-- Per la pagina della diretta: le frasi della mia squadra in quella partita ([] se la partita non e' mia).
create or replace function public.partita_live_mie_frasi(p_fixture_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v_fx public.fixtures; v_team bigint;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  select * into v_fx from public.fixtures where id = p_fixture_id;
  if not found then return '[]'::jsonb; end if;
  select t.id into v_team from public.teams t
  where t.user_id = auth.uid() and t.id in (v_fx.home_team_id, v_fx.away_team_id) limit 1;
  if v_team is null then return '[]'::jsonb; end if;
  return private.frasi_live(v_fx.league_id, v_team);
end $function$;
revoke all on function public.partita_live_mie_frasi(bigint) from public, anon;
grant execute on function public.partita_live_mie_frasi(bigint) to authenticated, service_role;

-- Per la funzione partita-live (solo il sistema): le frasi di una delle due squadre (lato 0 casa, 1 ospite).
create or replace function public.partita_live_frasi_lato(p_fixture_id bigint, p_lato integer)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select private.frasi_live(f.league_id, case when p_lato = 0 then f.home_team_id else f.away_team_id end)
  from public.fixtures f where f.id = p_fixture_id
$function$;
revoke all on function public.partita_live_frasi_lato(bigint, integer) from public, anon, authenticated;
grant execute on function public.partita_live_frasi_lato(bigint, integer) to service_role;
