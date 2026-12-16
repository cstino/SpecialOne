-- Scheda giocatore (16/12/2026, committente): senza osservatore il potenziale si vede come «Sconosciuto».
-- Nelle leghe senza osservatore la riga non c'e' (null), come per i ragazzi del vivaio. Definizione viva riscritta.
CREATE OR REPLACE FUNCTION public.osservatore_giudizio(p_league_id bigint, p_player_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_oss public.osservatori;
  v_vivaio boolean;
  v_overall integer;
  v_eta integer;
  v_pot integer;
  v_cat smallint;
  v_h bigint;
begin
  -- Lega senza osservatore (o chi non vi gioca): nessuna riga nella scheda.
  if not exists (select 1 from public.leagues l join public.teams t on t.league_id = l.id
                  where l.id = p_league_id and l.osservatore_attivo and t.user_id = (select auth.uid())) then
    return null;
  end if;

  -- Del vivaio = ragazzo ancora in cantera o all'asta UNDER (nessuna istanza in lega): li valuta il vivaio.
  -- Chi e' stato promosso in prima squadra ha un'istanza e lo giudica l'osservatore come tutti.
  select coalesce(p.origine_vivaio, false) and pi.id is null, coalesce(pi.overall_corrente, fap.overall_corrente, p.overall),
         coalesce(pi.eta_corrente, fap.eta_corrente, p.eta)
    into v_vivaio, v_overall, v_eta
  from public.players p
  left join public.player_instances pi on pi.league_id = p_league_id and pi.player_id = p.id
  left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
  where p.id = p_player_id;
  if not found or coalesce(v_vivaio, false) then return null; end if;

  -- Senza osservatore in servizio (mai preso, o contratto scaduto e non rinnovato) il potenziale e' sconosciuto.
  select o.* into v_oss from public.osservatori o
  join public.teams t on t.id = o.team_id
  join public.leagues l on l.id = o.league_id
  where o.league_id = p_league_id and t.user_id = (select auth.uid()) and o.stagione >= l.stagione_corrente;
  if not found then return jsonb_build_object('giudizio', 'sconosciuto'); end if;

  v_pot := private.potenziale(p_league_id, p_player_id);
  -- Dai 30 anni si cala soltanto: il massimo e' gia' stato dato.
  if v_overall >= v_pot or v_eta >= 30 then
    return jsonb_build_object('giudizio', 'raggiunto', 'livello', v_oss.livello);
  end if;

  v_cat := private.categoria_potenziale(v_pot);
  -- Errore fisso per la coppia (osservatore, giocatore): la cifra del hash decide se sbaglia, un'altra in che verso.
  v_h := abs(hashtextextended(v_oss.seme::text || ':' || p_player_id::text, 0));
  if (v_h % 1000000) / 1000000.0 < private.osservatore_errore(v_oss.livello) then
    if v_cat = 0 then v_cat := 1;
    elsif v_cat = 3 then v_cat := 2;
    elsif (v_h / 1000000) % 2 = 0 then v_cat := v_cat + 1;
    else v_cat := v_cat - 1;
    end if;
  end if;
  return jsonb_build_object(
    'giudizio', case v_cat when 0 then 'nulla' when 1 then 'media' when 2 then 'campione' else 'leggenda' end,
    'livello', v_oss.livello);
end $function$;
