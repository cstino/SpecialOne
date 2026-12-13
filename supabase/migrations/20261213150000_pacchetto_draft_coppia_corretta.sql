begin;

-- ============================================================
--  PACCHETTO DRAFT: CORREZIONE DELLA CORREZIONE (20261213140000)
--
--  La regola «una carta e' ingaggiabile se due come lei stanno nel
--  budget» era troppo rigida: Sporting Genziana (8/24, 27,3M spendibili
--  nel turno) non poteva prendere Bellingham da 16M, perche' due
--  Bellingham non ci stanno, anche se Bellingham + una carta da 0,6M si'.
--
--  Regola giusta:
--  - una carta e' ingaggiabile se regge da sola (private.pick_sostenibile,
--    com'era prima) E se ci sta insieme alla carta piu' economica fra le
--    altre del pacchetto;
--  - all'apertura, oltre ad avere almeno 2 carte ingaggiabili, le due
--    piu' economiche devono stare insieme; se no si tiene solo la piu'
--    economica e il resto si ripesca. Cosi' il caso Real Paupiedad non
--    si ripete e nessuna carta buona viene spenta per niente.
--  La scelta della coppia resta controllata dal server
--  (draft_scegli_pacchetto_2_of_4_impl), che rifiuta due carte che
--  insieme superano il massimo del turno.
-- ============================================================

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
  v_ord bigint[];
  v_ord_w bigint[];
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

    select private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_gk
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_gk;
    select private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_def1
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_def1;
    select private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_def2
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_def2;
    select private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_mid1
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_mid1;
    select private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_mid2
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_mid2;
    select private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_att1
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_att1;
    select private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked,
        coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta))
      into v_ok_att2
      from public.players p
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.id = v_att2;

    v_n_ok := (case when v_ok_gk then 1 else 0 end) + (case when v_ok_def1 then 1 else 0 end)
            + (case when v_ok_def2 then 1 else 0 end) + (case when v_ok_mid1 then 1 else 0 end)
            + (case when v_ok_mid2 then 1 else 0 end) + (case when v_ok_att1 then 1 else 0 end)
            + (case when v_ok_att2 then 1 else 0 end);

    if v_n_ok >= 2 then
      -- Le due carte ingaggiabili piu' economiche devono stare insieme nel
      -- budget del turno: se no si tiene solo la piu' economica e il resto
      -- si ripesca (le carte da 0,5M ci stanno sempre).
      select array_agg(x.id order by x.w, x.id), array_agg(x.w order by x.w, x.id)
        into v_ord, v_ord_w
      from (
        select p.id, private.ingaggio_teorico(coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta)) as w
        from public.players p
        left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
        where p.id = any(array_remove(array[
          case when v_ok_gk then v_gk end, case when v_ok_def1 then v_def1 end, case when v_ok_def2 then v_def2 end,
          case when v_ok_mid1 then v_mid1 end, case when v_ok_mid2 then v_mid2 end,
          case when v_ok_att1 then v_att1 end, case when v_ok_att2 then v_att2 end], null))
      ) x;
      exit when v_ord_w[1] + v_ord_w[2]
        <= v_league.budget_draft - v_speso - greatest(0, v_league.slot_rosa - v_picked - 2) * 500000;

      update public.draft_team_state set spin_a_vuoto = spin_a_vuoto + 1 where team_id = v_team.id;
      if v_gk   is distinct from v_ord[1] then v_gk   := null; end if;
      if v_def1 is distinct from v_ord[1] then v_def1 := null; end if;
      if v_def2 is distinct from v_ord[1] then v_def2 := null; end if;
      if v_mid1 is distinct from v_ord[1] then v_mid1 := null; end if;
      if v_mid2 is distinct from v_ord[1] then v_mid2 := null; end if;
      if v_att1 is distinct from v_ord[1] then v_att1 := null; end if;
      if v_att2 is distinct from v_ord[1] then v_att2 := null; end if;
      continue;
    end if;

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

  -- Una carta e' ingaggiabile se regge da sola (private.pick_sostenibile) e se
  -- ci sta insieme alla carta piu' economica fra le altre del pacchetto:
  -- nel pacchetto se ne prendono sempre due.
  with carte as (
    select c.ordine, c.ruolo, p.id, p.nome, p.club, p.campionato, p.posizioni, p.foto_url,
      coalesce(fap.overall_corrente, p.overall) as ovr,
      coalesce(fap.eta_corrente, p.eta) as eta,
      private.ingaggio_teorico(coalesce(fap.overall_corrente, p.overall), coalesce(fap.eta_corrente, p.eta)) as w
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
    left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'ruolo', k.ruolo,
    'id', k.id, 'nome', k.nome, 'club', k.club, 'campionato', k.campionato,
    'overall', k.ovr, 'eta', k.eta,
    'posizioni', k.posizioni, 'foto_url', k.foto_url,
    'ingaggio', k.w,
    'ingaggiabile',
      private.pick_sostenibile(v_league.budget_draft, v_speso, v_league.slot_rosa, v_picked, k.ovr, k.eta)
      and k.w + coalesce((select min(o.w) from carte o where o.ordine <> k.ordine), 0)
        <= v_league.budget_draft - v_speso - greatest(0, v_league.slot_rosa - v_picked - 2) * 500000
  ) order by k.ordine), '[]'::jsonb)
  into v_carte
  from carte k;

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

drop function private.carta_pacchetto_sostenibile(bigint, bigint, smallint, integer, smallint, smallint);

commit;
