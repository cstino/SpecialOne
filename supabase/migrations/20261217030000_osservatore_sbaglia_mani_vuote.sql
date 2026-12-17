-- Osservatore: quando la ricerca sbaglia (quanto dice il suo voto di ricerca) torna a mani vuote, invece di portare
-- un giocatore di un altro ruolo o di un'altra eta' (decisione del committente, 17/12/2026).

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
      -- gli esperti (dai 29 anni) fino a 76 (17/12/2026): compensano il potenziale che non hanno
      where overall_attuale <= case when eta_attuale >= 29 then 76 else 75 end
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

CREATE OR REPLACE FUNCTION private.osservatore_ritorni(p_league_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r public.osservatore_richieste;
  v_player bigint;
  v_fine timestamptz;
  v_nome text;
  v_utente uuid;
  v_n integer := 0;
begin
  v_fine := (((now() at time zone 'Europe/Rome')::date + time '21:30') at time zone 'Europe/Rome');
  while v_fine < now() + interval '20 hours' loop
    v_fine := v_fine + interval '1 day';
  end loop;
  for v_r in
    select r.* from public.osservatore_richieste r
    join public.leagues l on l.id = r.league_id
    where r.league_id = p_league_id and r.stato = 'in_viaggio'
      and not exists (select 1 from public.fixtures f join public.seasons s on s.id = f.season_id
                       where f.league_id = r.league_id and s.numero = l.stagione_corrente and f.bracket_tie_id is null
                         and f.giornata <= r.ritorno_giornata and f.stato = 'programmata')
    order by r.id
    for update of r
  loop
    v_player := private.osservatore_scegli(v_r.id);
    select t.user_id into v_utente from public.teams t where t.id = v_r.team_id;
    if v_player is null then
      update public.osservatore_richieste set stato = 'vuota' where id = v_r.id;
      perform private.notifica(v_utente, p_league_id, 'mercato_esito', 'L''osservatore è tornato a mani vuote',
        'Questa volta non ha trovato nessuno. Puoi rimandarlo subito a cercare.', jsonb_build_object('view', 'osservatore'));
    else
      update public.osservatore_richieste set stato = 'in_prelazione', player_id = v_player, prelazione_fino = v_fine where id = v_r.id;
      delete from private.rilasci_in_coda where league_id = p_league_id and player_id = v_player;
      delete from private.vetrina_fissa where league_id = p_league_id and player_id = v_player;
      select p.nome into v_nome from public.players p where p.id = v_player;
      perform private.notifica(v_utente, p_league_id, 'mercato_esito', 'L''osservatore è tornato',
        'Ti ha portato ' || v_nome || '. Puoi ingaggiarlo fino alle 21:30 di domani, poi va all''asta.', jsonb_build_object('view', 'osservatore'));
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;
