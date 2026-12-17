-- Crescita: la curva del 13/12/2026 (private.crescita_annua_giovane) resta solo per i ragazzi usciti dal vivaio; i
-- giocatori reali, in rosa e svincolati, tornano alla formula di prima (decisione del committente, 17/12/2026: «la
-- crescita dei giocatori reali andava bene, erano quelli del vivaio a essere sbroccati»). Resta corretto il
-- denominatore (private.giornate_crescita, playoff compresi), che nelle stagioni passate gonfiava la crescita di
-- circa 1,8 volte in Serie F.

CREATE OR REPLACE FUNCTION public.applica_progressione_trimestrale(p_league_id bigint, p_giornata smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lega record;
  v_stagione_id bigint;
  v_player record;
  v_delta numeric;
  v_moltiplicatore numeric;
  v_valore numeric;
  v_ovr smallint;
  v_residuo numeric;
  v_giocatori_aggiornati integer := 0;
  v_giornate numeric;
  v_quota numeric;
  v_f numeric;
begin
  select l.id, l.stagione_corrente, l.giornate_totali, s.id season_id
  into v_lega
  from public.leagues l
  join public.seasons s on s.league_id = l.id and s.numero = l.stagione_corrente and s.stato = 'in_corso'
  where l.id = p_league_id and l.stato = 'stagione';

  if not found then
    raise exception using errcode = '55000', message = 'Non esiste una stagione in corso per la progressione overall.';
  end if;
  if p_giornata < 1 then
    raise exception using errcode = '22023', message = 'Giornata non valida per la progressione overall.';
  end if;
  v_stagione_id := v_lega.season_id;
  v_giornate := private.giornate_crescita(v_stagione_id);

  -- 10 settembre 2026, richiesta dell'utente: da qui non si aggiorna piu'
  -- una volta a quarto di stagione ma una volta per ogni giornata REALE
  -- (giornate_totali quote invece di 4), cosi' il badge di crescita nella
  -- rosa si muove sera dopo sera invece che a scatti ogni ~7-8 giornate.
  -- La formula annuale e le fasce d'eta' restano identiche: cambia solo il
  -- denominatore, da 4.0 a giornate_totali, e la cadenza con cui viene
  -- consumata. La tabella dei checkpoint resta la stessa
  -- (season_progression_checkpoints): la chiave "checkpoint" prima era il
  -- numero del quarto (1-4), ora e' il numero della giornata. Nessuna
  -- collisione possibile con i quarti gia' registrati per le stagioni in
  -- corso: la UNIQUE e' per (season_id, checkpoint), e una giornata gia'
  -- passata (dove viveva un vecchio "1", "2", "3" o "4") non torna mai
  -- indietro. Le prime giornate di ogni stagione gia' avviata hanno quindi
  -- ricevuto la crescita del vecchio schema in un'unica soluzione grossa
  -- (al raggiungimento del quarto), quelle successive la ricevono a fette
  -- quotidiane: e' una cucitura visibile una tantum nel passaggio, non un
  -- bug — la stagione non riparte e non raddoppia nulla.
  --
  -- Le giornate di playoff/playout stanno OLTRE la stagione regolare: la
  -- crescita annua e' distribuita per intero sulle giornate_totali della
  -- stagione regolare, quindi oltre quel punto non c'e' piu' nulla da
  -- applicare (senza questo controllo, il cron notturno che chiama questa
  -- funzione anche in playoff avrebbe provato a scrivere un checkpoint per
  -- giornate che non esistono nel monte crescita della stagione).
  -- 27/10/2026: niente piu' stop oltre giornate_totali. Nei playoff ogni giornata applica la stessa quota giornaliera
  -- (il denominatore resta giornate_totali): i giocatori si allenano anche nei playoff, al solito ritmo.

  insert into public.season_progression_checkpoints(league_id, season_id, checkpoint, giornata)
  values (p_league_id, v_stagione_id, p_giornata, p_giornata)
  on conflict (season_id, checkpoint) do nothing;
  if not found then
    -- Questa giornata ha gia' ricevuto la sua crescita: il cron puo'
    -- rientrare piu' volte sullo stesso invio (ritentativi), qui si ferma
    -- senza rifare nulla.
    return jsonb_build_object('checkpoint_applicati', array[]::smallint[], 'giocatori_aggiornati', 0);
  end if;

  -- Chi ha (o ha avuto) una squadra: player_instances. NESSUN join sulla
    -- squadra attiva (deciso il 30 agosto 2026): uno svincolato reale
    -- (team_id nullo) evolve esattamente come chi gioca, solo al ritmo
    -- minimo perche' minuti_giocati resta 0. Uno svincolato non ha un
    -- moltiplicatore_training (nessuna squadra): coalesce a 1.
    for v_player in
      select
        pi.id, pi.player_id, pi.overall_corrente, pi.eta_corrente, pi.progressione_residuo, private.potenziale(p_league_id, p.id) as potential, p.origine_vivaio,
        coalesce((select sum(ms.minuti)::numeric
                    from public.match_stats ms
                   where ms.player_instance_id = pi.id), 0) as minuti_giocati,
        -- Prestiti (Season 3): le giornate passate in prestito non contano nel minutaggio.
        greatest(1, (select count(*)
                       from public.fixtures f
                      where f.season_id = v_stagione_id and f.stato = 'simulata'
                        and (f.home_team_id = pi.team_id or f.away_team_id = pi.team_id)
                        and not exists (select 1 from public.prestiti pr
                                        where pr.player_instance_id = pi.id and pr.stagione = v_lega.stagione_corrente
                                          and f.giornata >= pr.giornata_inizio
                                          and (pr.giornata_fine is null or f.giornata < pr.giornata_fine)))) as giornate_disputate,
        case when pi.prestito_id is not null
          then (private.effetti_ramo('training', 5::smallint)->>'moltiplicatore_crescita')::numeric
          else coalesce((
            select (private.effetti_ramo('training', tr.livello_training)->>'moltiplicatore_crescita')::numeric
            from public.team_risorse tr
            where tr.team_id = pi.team_id
          ), 1) end as moltiplicatore_training,
        pi.prestito_id
      from public.player_instances pi
      join public.players p on p.id = pi.player_id
      where pi.league_id = p_league_id and not pi.ritirato
      order by pi.id
      for update of pi
    loop
      -- 13/12/2026, richiesta del committente: fino a 26 anni la crescita segue private.crescita_annua_giovane (veloce
      -- fino a una soglia personale intorno a 70, poi un ritmo costante che porta al potenziale verso i 25-26 anni).
      -- Minuti e Training decidono quanto ci si avvicina, non quanto in fretta: f vale 1 a minutaggio pieno con il
      -- Training al massimo, 0,51 per chi non gioca mai senza Training. I prodigi appena usciti dal vivaio (sotto i 17
      -- anni) non sono misurati sui minuti: f minuti fisso 0,8. In prestito contano come il 60% dei minuti.
      -- 17/12/2026, committente: la curva del 13/12 vale solo per i ragazzi usciti dal vivaio (erano loro a crescere
      -- troppo: 85-86 a 17-18 anni). I giocatori reali tornano alla crescita di prima (ramo sotto), con le giornate
      -- di crescita giuste.
      if v_player.eta_corrente <= 26 and v_player.origine_vivaio then
        v_quota := case when v_player.prestito_id is not null then 0.6
          else least(1.0, v_player.minuti_giocati / (90.0 * v_player.giornate_disputate)) end;
        v_f := (case when v_player.origine_vivaio and v_player.eta_corrente < 17 then 0.8 else 0.6 + 0.4 * v_quota end)
             * (0.85 + 0.15 * least(1.0, greatest(0, v_player.moltiplicatore_training - 1) / 0.5));
        v_delta := private.crescita_annua_giovane(v_player.player_id, v_player.eta_corrente, v_player.overall_corrente, v_player.potential)
                   * v_f * (0.8 + random() * 0.4) / v_giornate;
        v_moltiplicatore := 1;
      else
        -- Pavimento standard: 0.8x a zero minuti, 1.4x a minutaggio pieno.
        v_moltiplicatore := 0.8 + 0.6 * least(1.0, v_player.minuti_giocati / (90.0 * v_player.giornate_disputate));
        -- Giocatori reali giovani (formula fino al 13/12/2026): ogni stagione recuperano dal 15 al 45% di quanto manca al
        -- potenziale fino a 22 anni, dal 5 al 25% fino a 26; minuti (0,8-1,4) e Training moltiplicano.
        if v_player.eta_corrente <= 22 then
          v_delta := greatest(v_player.potential - v_player.overall_corrente, 0) * (0.15 + random() * 0.30) / v_giornate;
        elsif v_player.eta_corrente <= 26 then
          v_delta := greatest(v_player.potential - v_player.overall_corrente, 0) * (0.05 + random() * 0.20) / v_giornate;
        elsif v_player.eta_corrente <= 31 then
          v_delta := (-1 + random() * 2) / v_giornate;
        elsif v_player.eta_corrente <= 35 then
          v_delta := -(0.5 + random() * 2) / v_giornate;
        else
          v_delta := -(1.5 + random() * 2.5) / v_giornate;
        end if;
        -- In prestito gioca come chi ha il 60% dei minuti.
        if v_player.prestito_id is not null then
          v_moltiplicatore := 0.8 + 0.6 * 0.6;
        end if;
      end if;


      -- 9/11/2026, decisione del committente: per chi cala il minutaggio lavora al contrario. Giocare tiene in forma
      -- e rallenta il calo (0,8 a minutaggio pieno), restare fuori lo accelera (1,4 a zero minuti): lo specchio del
      -- moltiplicatore della crescita. Il prezzo di far giocare un veterano e' il rischio infortuni, che nel motore
      -- sale con l'eta' (x1,25 da 31 a 33 anni, x1,5 dai 34).
      if v_delta < 0 then
        v_moltiplicatore := 2.2 - v_moltiplicatore;
      end if;
      v_delta := v_delta * v_moltiplicatore;

      -- TRAINING allena, non fa invecchiare piu' in fretta: il bonus vale
      -- solo sulla crescita vera, mai sul declino.
      if v_delta > 0 and not (v_player.eta_corrente <= 26 and v_player.origine_vivaio) then
        v_delta := v_delta * v_player.moltiplicatore_training;
      end if;

      v_valore := v_player.overall_corrente + v_player.progressione_residuo + v_delta;
      v_ovr := greatest(40, least(greatest(v_player.potential, v_player.overall_corrente), round(v_valore)))::smallint;
      -- I decimali si azzerano solo quando escono dai limiti (sotto 40 o oltre il tetto), non al tetto:
      -- chi e' gia' al suo potenziale accumula il calo invece di perderlo ogni sera (8/11/2026).
      v_residuo := case when v_valore < 40 or v_valore > greatest(v_player.potential, v_player.overall_corrente)
        then 0 else v_valore - v_ovr end;

      update public.player_instances
      set overall_corrente = v_ovr, progressione_residuo = v_residuo
      where id = v_player.id;
      v_giocatori_aggiornati := v_giocatori_aggiornati + 1;
    end loop;

    -- Chi non e' mai stato scelto in questa lega: free_agent_progression.
    -- Stessa formula per fascia d'eta' e stesso residuo frazionario di
    -- player_instances (senza, un delta minuscolo arrotondava a zero ogni
    -- trimestre e andava perso). Moltiplicatore fisso al minimo (0.8): non
    -- hanno mai la possibilita' di giocare un minuto, quindi restano
    -- sempre alla velocita' piu' bassa della curva, mai a zero. Nessun
    -- bonus TRAINING: non hanno una squadra.
    for v_player in
      select fap.league_id, fap.player_id, fap.overall_corrente, fap.eta_corrente,
             fap.progressione_residuo, private.potenziale(p_league_id, p.id) as potential
      from public.free_agent_progression fap
      join public.players p on p.id = fap.player_id
      where fap.league_id = p_league_id
      for update of fap
    loop
      -- Svincolati mai scelti: giocatori reali, crescita di prima (17/12/2026); il moltiplicatore 0,8 e' qui sotto.
      if v_player.eta_corrente <= 22 then
        v_delta := greatest(v_player.potential - v_player.overall_corrente, 0) * (0.15 + random() * 0.30) / v_giornate;
      elsif v_player.eta_corrente <= 26 then
        v_delta := greatest(v_player.potential - v_player.overall_corrente, 0) * (0.05 + random() * 0.20) / v_giornate;
      elsif v_player.eta_corrente <= 31 then
        v_delta := (-1 + random() * 2) / v_giornate;
      elsif v_player.eta_corrente <= 35 then
        v_delta := -(0.5 + random() * 2) / v_giornate;
      else
        v_delta := -(1.5 + random() * 2.5) / v_giornate;
      end if;

      -- Chi non e' in nessuna rosa non gioca mai: cresce al ritmo minimo e cala al massimo (9/11/2026).
      v_delta := v_delta * case when v_delta < 0 then 1.4 else 0.8 end;
      v_valore := v_player.overall_corrente + v_player.progressione_residuo + v_delta;
      v_ovr := greatest(40, least(greatest(v_player.potential, v_player.overall_corrente), round(v_valore)))::smallint;
      -- I decimali si azzerano solo quando escono dai limiti (sotto 40 o oltre il tetto), non al tetto:
      -- chi e' gia' al suo potenziale accumula il calo invece di perderlo ogni sera (8/11/2026).
      v_residuo := case when v_valore < 40 or v_valore > greatest(v_player.potential, v_player.overall_corrente)
        then 0 else v_valore - v_ovr end;

      update public.free_agent_progression
      set overall_corrente = v_ovr, progressione_residuo = v_residuo, aggiornato_il = now()
      where league_id = v_player.league_id and player_id = v_player.player_id;
    end loop;

  return jsonb_build_object(
    'checkpoint_applicati', array[p_giornata],
    'giocatori_aggiornati', v_giocatori_aggiornati
  );
end;
$function$;
