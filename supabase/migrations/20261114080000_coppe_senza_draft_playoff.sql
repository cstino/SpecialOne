-- Bacheca di LootOne: i Draft Playoff non danno un trofeo (correzione del committente, 14/11/2026). Le coppe sono
-- due: il titolo e il primo posto in regular season. Il premio in PallOni per chi vince i Draft Playoff resta.
CREATE OR REPLACE FUNCTION private.loot_coppe(p_league_id bigint, p_team_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', c.tipo, 'stagione', c.stagione, 'conferenza', c.conferenza) order by c.stagione desc, c.ordine), '[]'::jsonb)
    from (
      select 'titolo' as tipo, s.numero as stagione, null::text as conferenza, 0 as ordine
        from public.brackets b join public.seasons s on s.id = b.season_id
       where b.league_id = p_league_id and b.stato = 'concluso' and b.vincitore_team_id = p_team_id and b.tipo = 'title'
      union all
      select 'regular', s.numero, st.conferenza, 1
        from public.standings st join public.seasons s on s.id = st.season_id
       where st.league_id = p_league_id and st.team_id = p_team_id and st.posizione = 1 and s.stato = 'conclusa'
    ) c
$function$;
