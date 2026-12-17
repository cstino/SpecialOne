-- Osservatore: i giovani (fino a 23 anni) che puo' trovare arrivano al massimo a 72 di overall, invece di 75
-- (decisione del committente, 17/12/2026). Un giovane da 75 ha in media potenziale 82, un esperto da 75 resta 75:
-- con lo stesso tetto conveniva cercare sempre giovani. Vale solo per la ricerca dell'osservatore, non per
-- l'estrazione giornaliera degli svincolati.

CREATE OR REPLACE FUNCTION private.osservatore_scegli(p_richiesta_id bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        -- i giovani (fino a 23 anni) al massimo 72: con lo stesso overall e il potenziale in piu' tutti avrebbero
        -- cercato solo loro (17/12/2026)
        and (eta_attuale > 23 or overall_attuale <= 72)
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
end $function$;
