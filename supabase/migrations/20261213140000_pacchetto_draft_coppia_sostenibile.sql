begin;

-- ============================================================
--  PACCHETTO DRAFT: OGNI CARTA «INGAGGIABILE» DEVE STARE IN COPPIA
--
--  13/12/2026, Serie F nuova: Real Paupiedad (20 giocatori su 24, 2,6M
--  rimasti) ha aperto un pacchetto con 5 carte segnate ingaggiabili
--  (0,8M - 1,1M) ma nessuna coppia prendibile: la piu' economica
--  (0,8M + 0,9M = 1,7M) lasciava 0,9M per gli ultimi 2 posti, che ne
--  chiedono 1,0M. Draft bloccato senza reroll.
--
--  Causa: l'apertura del pacchetto e i segni «ingaggiabile» controllavano
--  ogni carta da sola (private.pick_sostenibile: lei + il minimo per gli
--  altri posti), ma nel pacchetto se ne prendono sempre DUE insieme.
--
--  Ora una carta e' ingaggiabile se due carte come lei ci stanno insieme:
--    budget - speso - 2 x ingaggio >= posti liberi dopo il turno x 0,5M
--  Cosi' due carte ingaggiabili qualsiasi si possono sempre prendere
--  insieme, e il ripescaggio automatico (almeno 2 ingaggiabili) torna a
--  garantire che il draft si chiuda. Le carte da 0,5M passano sempre.
--  Cambia qualcosa solo a fine budget; la scelta finale resta controllata
--  esattamente sulla coppia (draft_scegli_pacchetto_2_of_4_impl).
--  Il draft BY ROLE (un giocatore alla volta) non cambia.
-- ============================================================

create or replace function private.carta_pacchetto_sostenibile(
  p_tetto_ingaggi bigint, p_speso bigint, p_slot_rosa smallint,
  p_giocatori_attuali integer, p_overall smallint, p_eta smallint
) returns boolean
language sql
immutable parallel safe
set search_path = ''
as $$
  select
    p_tetto_ingaggi - p_speso - 2 * private.ingaggio_teorico(p_overall, p_eta)
      >= greatest(0, p_slot_rosa - p_giocatori_attuali - 2) * 500000
$$;

revoke all on function private.carta_pacchetto_sostenibile(bigint, bigint, smallint, integer, smallint, smallint)
  from public, anon, authenticated;
grant execute on function private.carta_pacchetto_sostenibile(bigint, bigint, smallint, integer, smallint, smallint)
  to service_role;

CREATE OR REPLACE FUNCTION public.draft_apri_pacchetto_2_of_4_impl(p_league_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_league  public.leagues;
  v_global  public.draft_state;
  v_team    public.teams;
  v_state   public.draft_team_state;
  v_gk bigint; v_def1 bigint; v_def2 bigint; v_mid1 bigint; v_mid2 bigint; v_att1 bigint; v_att2 bigint;
  v_picked integer;
  v_speso bigint;
  v_ok_gk boolean; v_ok_def1 boolean; v_ok_def2 boolean;
  v_ok_mid1 boolean; v_ok_mid2 boolean; v_ok_att1 boolean; v_ok_att2 boolean;
  v_n_ok integer;
  v_tentativi int := 0;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Devi accedere prima di aprire un pacchetto.';
  end if;
  select * into v_league from public.leagues where id = p_league_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Lega non trovata.';
  end if;

  select * into v_global from public.draft_state where league_id = p_league_id for update;
  if not found then
    raise exception using errcode = '55000', message = 'Il draft non è attivo.';
  end if;

  select * into v_team from public.teams
  where league_id = p_league_id and user_id = v_user_id and attiva;
  if not found then
    raise exception using errcode = '42501', message = 'Non hai una squadra attiva in questa lega.';
  end if;

  select * into v_state from public.draft_team_state
  where team_id = v_team.id and league_id = p_league_id for update;
  if not found or v_state.stato <> 'in_corso'
     or not (v_league.stato = 'draft'
             or (v_league.fase_carriera = 'offseason' and v_team.entrata_stagione = v_league.stagione_corrente + 1)) then
    raise exception using errcode = '55000', message = 'Il tuo draft non è attivo.';
  end if;

  if v_state.carta_gk is not null then
    return private.pacchetto_payload(p_league_id, v_team.id);
  end if;

  select count(*) into v_picked
  from public.player_instances where league_id = p_league_id and team_id = v_team.id;
  v_speso := private.spesa_draft(v_team.id);

  v_gk := null; v_def1 := null; v_def2 := null; v_mid1 := null; v_mid2 := null; v_att1 := null; v_att2 := null;
  loop
    v_tentativi := v_tentativi + 1;
    if v_tentativi > 40 then
      raise exception using errcode = '55000',
        message = 'Il pool attivo non ha più abbastanza giocatori sostenibili per completare un pacchetto.';
    end if;

    if v_gk is null then
      v_gk := private.pesca_carta_ruolo(v_league, 'GK');
      if v_gk is null then
        raise exception using errcode = '55000', message = 'Nessun portiere disponibile nel pool attivo.';
      end if;
    end if;
    if v_def1 is null then
      v_def1 := private.pesca_carta_ruolo(v_league, 'DEF', array_remove(array[v_def2], null));
      if v_def1 is null then
        raise exception using errcode = '55000', message = 'Nessun difensore disponibile nel pool attivo.';
      end if;
    end if;
    if v_def2 is null then
      v_def2 := private.pesca_carta_ruolo(v_league, 'DEF', array_remove(array[v_def1], null));
      if v_def2 is null then
        raise exception using errcode = '55000', message = 'Non ci sono abbastanza difensori disponibili nel pool attivo.';
      end if;
    end if;
    if v_mid1 is null then
      v_mid1 := private.pesca_carta_ruolo(v_league, 'MID', array_remove(array[v_mid2], null));
      if v_mid1 is null then
        raise exception using errcode = '55000', message = 'Nessun centrocampista disponibile nel pool attivo.';
      end if;
    end if;
    if v_mid2 is null then
      v_mid2 := private.pesca_carta_ruolo(v_league, 'MID', array_remove(array[v_mid1], null));
      if v_mid2 is null then
        raise exception using errcode = '55000', message = 'Non ci sono abbastanza centrocampisti disponibili nel pool attivo.';
      end if;
    end if;
    if v_att1 is null then
      v_att1 := private.pesca_carta_ruolo(v_league, 'ATT', array_remove(array[v_att2], null));
      if v_att1 is null then
        raise exception using errcode = '55000', message = 'Nessun attaccante disponibile nel pool attivo.';
      end if;
    end if;
    if v_att2 is null then
      v_att2 := private.pesca_carta_ruolo(v_league, 'ATT', array_remove(array[v_att1], null));
      if v_att2 is null then
        raise exception using errcode = '55000', message = 'Non ci sono abbastanza attaccanti disponibili nel pool attivo.';
      end if;
    end if;

    select private.carta_pacchetto_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_gk
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_gk;
    select private.carta_pacchetto_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_def1
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_def1;
    select private.carta_pacchetto_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_def2
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_def2;
    select private.carta_pacchetto_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_mid1
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_mid1;
    select private.carta_pacchetto_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_mid2
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_mid2;
    select private.carta_pacchetto_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_att1
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_att1;
    select private.carta_pacchetto_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_att2
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_att2;

    v_n_ok := (case when v_ok_gk then 1 else 0 end) + (case when v_ok_def1 then 1 else 0 end)
            + (case when v_ok_def2 then 1 else 0 end) + (case when v_ok_mid1 then 1 else 0 end)
            + (case when v_ok_mid2 then 1 else 0 end) + (case when v_ok_att1 then 1 else 0 end)
            + (case when v_ok_att2 then 1 else 0 end);

    exit when v_n_ok >= 2;

    update public.draft_team_state set spin_a_vuoto = spin_a_vuoto + 1 where team_id = v_team.id;
    if not v_ok_gk   then v_gk   := null; end if;
    if not v_ok_def1 then v_def1 := null; end if;
    if not v_ok_def2 then v_def2 := null; end if;
    if not v_ok_mid1 then v_mid1 := null; end if;
    if not v_ok_mid2 then v_mid2 := null; end if;
    if not v_ok_att1 then v_att1 := null; end if;
    if not v_ok_att2 then v_att2 := null; end if;
  end loop;

  update public.draft_team_state
  set carta_gk = v_gk, carta_def1 = v_def1, carta_def2 = v_def2,
      carta_mid1 = v_mid1, carta_mid2 = v_mid2, carta_att1 = v_att1, carta_att2 = v_att2,
      aggiornato_il = now()
  where team_id = v_team.id;

  return private.pacchetto_payload(p_league_id, v_team.id);
end;
$function$

;

CREATE OR REPLACE FUNCTION private.pacchetto_payload(p_league_id bigint, p_team_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_league public.leagues;
  v_team public.teams;
  v_state public.draft_team_state;
  v_picked integer;
  v_speso bigint;
  v_carte jsonb;
begin
  select * into v_league from public.leagues where id = p_league_id;
  select * into v_team from public.teams where id = p_team_id and league_id = p_league_id;
  select * into v_state from public.draft_team_state where team_id = p_team_id and league_id = p_league_id;

  select count(*) into v_picked
  from public.player_instances where league_id = p_league_id and team_id = p_team_id;
  v_speso := private.spesa_draft(v_team.id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'ruolo', c.ruolo,
    'id', p.id, 'nome', p.nome, 'club', p.club, 'campionato', p.campionato,
    'overall', coalesce(fap.overall_corrente, p.overall), 'eta', coalesce(fap.eta_corrente, p.eta),
    'posizioni', p.posizioni, 'foto_url', p.foto_url,
    'ingaggio', private.ingaggio_teorico(coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta)),
    'ingaggiabile', private.carta_pacchetto_sostenibile(
      v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
      coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta)
    )
  ) order by c.ordine), '[]'::jsonb)
  into v_carte
  from (values
    (0, 'GK',  v_state.carta_gk),
    (1, 'DEF', v_state.carta_def1),
    (2, 'DEF', v_state.carta_def2),
    (3, 'MID', v_state.carta_mid1),
    (4, 'MID', v_state.carta_mid2),
    (5, 'ATT', v_state.carta_att1),
    (6, 'ATT', v_state.carta_att2)
  ) as c(ordine, ruolo, player_id)
  join public.players p on p.id = c.player_id
  left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id;

  return jsonb_build_object(
    'league_id', p_league_id,
    'team_id', p_team_id,
    'pick_numero', v_state.pick_numero,
    'stato', v_state.stato,
    'reroll_rimasti', v_team.reroll_rimasti,
    'speso', v_speso,
    'slot_occupati', v_picked,
    'carte', v_carte
  );
end;
$function$

;

-- Real Paupiedad: il pacchetto aperto non ha una coppia prendibile.
-- Lo si svuota senza toccare i reroll: alla prossima apertura ne esce
-- uno nuovo con la regola giusta.
update public.draft_team_state
set carta_gk = null, carta_def1 = null, carta_def2 = null,
    carta_mid1 = null, carta_mid2 = null, carta_att1 = null, carta_att2 = null,
    aggiornato_il = now()
where team_id = 329 and league_id = 65 and stato = 'in_corso' and pick_numero = 20
  and carta_gk = 5054;

commit;
