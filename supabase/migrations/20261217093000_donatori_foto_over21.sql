-- Volti in prestito: piu' donatori (committente, 17/12/2026). Oltre a chi ha overall fino a 55, anche i giocatori reali
-- sopra i 21 anni sotto 67 di overall, con la loro foto vera: non escono negli svincolati (70-75 o under 21) ne' con
-- l'osservatore. Restano esclusi chi e' (o e' stato) in una rosa, nelle scelte, ritirato o gia' donatore.
create or replace function private.donatore_foto_libero()
returns bigint
language sql
stable
set search_path to ''
as $function$
  select p.id
  from public.players p
  where p.foto_url is not null
    and not exists (select 1 from private.foto_prestate f where f.player_id = p.id or f.donatore_id = p.id)
    and not exists (select 1 from public.player_instances x where x.player_id = p.id)
    and not exists (select 1 from public.scelte_pool x where x.player_id = p.id)
    and not exists (select 1 from public.retired_players x where x.player_id = p.id)
    and not exists (select 1 from public.vivaio_prospetti x where x.player_id = p.id)
    and (
      (p.overall <= 55 and not exists (select 1 from public.free_agent_progression x where x.player_id = p.id))
      or (not p.origine_vivaio and p.foto_url = 'players/' || p.fc_id || '.webp'
          and coalesce((select max(x.eta_corrente) from public.free_agent_progression x where x.player_id = p.id), p.eta) > 21
          and coalesce((select max(x.overall_corrente) from public.free_agent_progression x where x.player_id = p.id), p.overall) < 67)
    )
  order by p.overall, p.id
  limit 1
$function$;
