-- Mercato: chi è stato preso con l'osservatore lo vedono tutti (19/12/2026).
-- Le richieste restano private (RLS): si mostrano solo quelle già firmate,
-- cioè giocatori che sono comunque in una rosa.
create or replace function public.osservatore_firmati(p_league_id bigint)
returns table (
  richiesta_id bigint, player_id bigint, nome text, foto_url text, posizioni text[],
  overall smallint, eta smallint, ingaggio bigint, team_id bigint, fascia text, firmata_il timestamptz
)
language sql stable security definer set search_path to ''
as $$
  select r.id, p.id, p.nome, p.foto_url,
         coalesce(pi.posizioni_override, p.posizioni),
         coalesce(pi.overall_corrente, p.overall)::smallint, coalesce(pi.eta_corrente, p.eta)::smallint,
         pi.ingaggio, r.team_id, r.fascia,
         (select max(t.creata_il) from public.transactions t
           where t.team_id = r.team_id and t.tipo = 'osservatore_firma'
             and t.descrizione like '%: ' || p.nome || ' —%')
  from public.osservatore_richieste r
  join public.players p on p.id = r.player_id
  left join public.player_instances pi on pi.league_id = r.league_id and pi.player_id = r.player_id
  where r.league_id = p_league_id and r.stato = 'firmata'
    and exists (select 1 from public.teams t where t.league_id = p_league_id and t.user_id = (select auth.uid()))
  order by r.id desc;
$$;
revoke all on function public.osservatore_firmati(bigint) from public, anon;
grant execute on function public.osservatore_firmati(bigint) to authenticated, service_role;
