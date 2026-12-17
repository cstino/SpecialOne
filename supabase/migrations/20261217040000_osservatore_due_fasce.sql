-- Osservatore: due fasce d'eta' invece di tre (decisione del committente, 17/12/2026). Giovani fino a 24 anni, al
-- massimo 72 di overall; esperti dai 25 anni, fino a 76. Le richieste gia' partite come «nel pieno» diventano
-- «esperto» (stessa ricerca dai 25 in su).

update public.osservatore_richieste set fascia = 'esperto' where fascia = 'pieno';
alter table public.osservatore_richieste drop constraint if exists osservatore_richieste_fascia_check;
alter table public.osservatore_richieste add constraint osservatore_richieste_fascia_check check (fascia in ('giovane', 'esperto'));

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
  -- Quanto rispetta la richiesta: dal voto di ricerca (8 = 8 volte su 10). Quando sbaglia torna a mani vuote,
  -- invece di portare un giocatore diverso da quello chiesto (17/12/2026).
  if random() < private.osservatore_errore_ricerca(v_r.livello) then
    return null;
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
      -- due fasce (17/12/2026): i giovani (fino a 24 anni) al massimo 72, gli esperti (dai 25) fino a 76. Con lo
      -- stesso tetto e il potenziale in piu' tutti avrebbero cercato solo giovani.
      where overall_attuale <= case when eta_attuale <= 24 then 72 else 76 end
        and (overall_attuale >= 70 or eta_attuale < 21)
        and posizioni[1] = case when v_tentativo = 1 then v_ruolo else v_r.ruolo end
        and (v_tentativo = 3 or case case when v_tentativo = 1 then v_fascia else v_r.fascia end
               when 'giovane' then eta_attuale <= 24
               else eta_attuale >= 25 end)
    )
    select f.id, f.posizioni, f.overall_attuale, f.eta_attuale into v_scelto
    from filtrati f
    order by -ln(greatest(random(), 1e-9)) / exp(v_k * least(greatest(f.pot - f.overall_attuale, 0), 20))
    limit 1;
    exit when v_scelto.id is not null;
  end loop;
  return v_scelto.id;
end $function$;

CREATE OR REPLACE FUNCTION public.osservatore_cerca(p_league_id bigint, p_ruolo text, p_fascia text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_oss public.osservatori;
  v_prossima integer;
  v_ultima integer;
  v_richiesta public.osservatore_richieste;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.stato <> 'stagione' or v_lega.fase_carriera = 'offseason' or private.fase_mercato(p_league_id) <> 'stagione' then
    raise exception using errcode = '55000', message = 'L''osservatore va in giro solo durante il campionato.';
  end if;
  if not (p_ruolo = any (array['GK','CB','LB','RB','CDM','CM','CAM','LM','RM','LW','RW','ST'])) then
    raise exception using errcode = '22023', message = 'Ruolo non valido.';
  end if;
  if p_fascia not in ('giovane', 'esperto') then
    raise exception using errcode = '22023', message = 'Fascia d''età non valida.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  select * into v_oss from public.osservatori where team_id = v_team.id and stagione >= v_lega.stagione_corrente;
  if not found then
    raise exception using errcode = '55000', message = 'Prima devi ingaggiare un osservatore.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('osservatore_cerca:' || v_team.id, 0));
  if exists (select 1 from public.osservatore_richieste where team_id = v_team.id and stato in ('in_viaggio', 'in_prelazione')) then
    raise exception using errcode = '55000', message = 'L''osservatore ha già una ricerca in corso.';
  end if;

  -- Giornate di campionato (senza tabellone) della stagione in corso: deve tornare prima dell'ultima, a mercato aperto.
  select min(f.giornata) filter (where f.stato = 'programmata'), max(f.giornata) into v_prossima, v_ultima
  from public.fixtures f join public.seasons s on s.id = f.season_id
  where f.league_id = p_league_id and s.numero = v_lega.stagione_corrente and f.bracket_tie_id is null;
  if v_prossima is null or v_prossima + 3 > v_ultima then
    raise exception using errcode = '55000', message = 'Mancano troppe poche giornate: l''osservatore non tornerebbe prima della fine del campionato.';
  end if;

  insert into public.osservatore_richieste (league_id, team_id, stagione, giornata, ritorno_giornata, ruolo, fascia, livello, stato)
  values (p_league_id, v_team.id, v_lega.stagione_corrente, v_prossima, v_prossima + 2, p_ruolo, p_fascia, v_oss.livello, 'in_viaggio')
  returning * into v_richiesta;
  return jsonb_build_object('richiesta_id', v_richiesta.id, 'ritorno_giornata', v_richiesta.ritorno_giornata);
end $function$;
