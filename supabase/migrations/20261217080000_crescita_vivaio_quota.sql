-- Ragazzi del vivaio (decisione del committente, 17/12/2026). La curva del 13/12 aveva un gradino: +9 all'anno fino a
-- circa 70, poi un passo fisso, cosi' tra 17 e 21 anni si fermavano e dovevano correre alla fine. Ora come i giocatori
-- reali (si recupera ogni stagione una parte del margine dal potenziale) ma piu' piano: 14% fino a 22 anni, 10% fino a
-- 26, con minuti e Training che moltiplicano. Un talento da 93, titolare e Training al massimo: 74 a 17 anni, 85 a 20,
-- circa 91 a 26; senza Training circa 88. Vale anche dentro il vivaio, con il Training della squadra.
-- E nascono meno fenomeni: potenziale da 85 in su il 4%, da 90 in su l'1%, massimo 93.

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
      -- 17/12/2026, committente: una sola formula. Ogni stagione si recupera una parte di quanto manca al potenziale;
      -- i ragazzi usciti dal vivaio (potenziali generati, spesso altissimi) piu' lentamente dei giocatori reali: 14% fino
      -- a 22 anni e 10% fino a 26 (con +-20% di caso), i reali dal 15 al 45% e dal 5 al 25%. Minuti e Training moltiplicano.
      -- (la curva del 13/12, private.crescita_annua_giovane, non si usa piu')
      if true then
        -- Pavimento standard: 0.8x a zero minuti, 1.4x a minutaggio pieno.
        v_moltiplicatore := 0.8 + 0.6 * least(1.0, v_player.minuti_giocati / (90.0 * v_player.giornate_disputate));
        -- Giocatori reali giovani (formula fino al 13/12/2026): ogni stagione recuperano dal 15 al 45% di quanto manca al
        -- potenziale fino a 22 anni, dal 5 al 25% fino a 26; minuti (0,8-1,4) e Training moltiplicano.
        if v_player.eta_corrente <= 22 then
          v_delta := greatest(v_player.potential - v_player.overall_corrente, 0)
                     * (case when v_player.origine_vivaio then 0.14 * (0.8 + random() * 0.4) else 0.15 + random() * 0.30 end) / v_giornate;
        elsif v_player.eta_corrente <= 26 then
          v_delta := greatest(v_player.potential - v_player.overall_corrente, 0)
                     * (case when v_player.origine_vivaio then 0.10 * (0.8 + random() * 0.4) else 0.05 + random() * 0.20 end) / v_giornate;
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
      if v_delta > 0 then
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

CREATE OR REPLACE FUNCTION public.cresci_vivaio_checkpoint(p_league_id bigint, p_giornata smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lega record;
  v_applicato smallint := null;
  v_prospetto record;
  v_headroom numeric;
  v_tasso numeric;
  v_nuovo smallint;
  v_aggiornati integer := 0;
begin
  select l.id, l.giornate_totali, s.id as season_id
  into v_lega
  from public.leagues l
  join public.seasons s
    on s.league_id = l.id and s.numero = l.stagione_corrente and s.stato = 'in_corso'
  where l.id = p_league_id and l.stato = 'stagione';

  if not found then
    return jsonb_build_object('checkpoint_applicato', null, 'prospetti_aggiornati', 0);
  end if;

  -- 10 settembre 2026: stessa richiesta e stesso schema di
  -- applica_progressione_trimestrale (vedi il commento li' per il
  -- ragionamento completo su collisioni e cucitura del passaggio). Un
  -- checkpoint per ogni giornata reale, non piu' uno a quarto: la quota
  -- annuale ora si divide per giornate_totali invece che per 4.
  -- 13/12/2026: le giornate di crescita sono quelle vere della stagione (regolare + playoff), vedi private.giornate_crescita.
  if p_giornata > private.giornate_crescita(v_lega.season_id) then
    return jsonb_build_object('checkpoint_applicato', null, 'prospetti_aggiornati', 0);
  end if;

  insert into public.season_vivaio_checkpoints(season_id, league_id, checkpoint, giornata)
  values (v_lega.season_id, p_league_id, p_giornata, p_giornata)
  on conflict (season_id, checkpoint) do nothing;
  if not found then
    return jsonb_build_object('checkpoint_applicato', null, 'prospetti_aggiornati', 0);
  end if;

  v_applicato := p_giornata;

  for v_prospetto in
      select p.id, p.overall, p.potential, p.eta,
             coalesce((select (private.effetti_ramo('training', tr.livello_training)->>'moltiplicatore_crescita')::numeric
                         from public.team_risorse tr where tr.team_id = vp.team_id), 1) as training
      from public.vivaio_prospetti vp
      join public.teams t on t.id = vp.team_id and t.attiva
      join public.players p on p.id = vp.player_id
      where vp.league_id = p_league_id
      for update of p
    loop
      if v_prospetto.overall >= v_prospetto.potential then
        continue;
      end if;
      -- La quota di una giornata e' piccola: si arrotonda a caso (in media esatto), altrimenti finirebbe sempre a zero.
      -- 17/12/2026: come i ragazzi del vivaio promossi (applica_progressione_trimestrale) con minuti a meta' strada
      -- (moltiplicatore 1) e il Training della squadra: 14% del margine a stagione fino a 22 anni, 10% dopo.
      v_tasso := (v_prospetto.potential - v_prospetto.overall)
                 * (case when v_prospetto.eta <= 22 then 0.14 else 0.10 end) * (0.8 + random() * 0.4)
                 * v_prospetto.training / private.giornate_crescita(v_lega.season_id);
      v_nuovo := greatest(40, least(v_prospetto.potential, v_prospetto.overall + floor(v_tasso + random())))::smallint;
      update public.players set overall = v_nuovo where id = v_prospetto.id;
      v_aggiornati := v_aggiornati + 1;
  end loop;

  return jsonb_build_object('checkpoint_applicato', v_applicato, 'prospetti_aggiornati', v_aggiornati);
end;
$function$;

CREATE OR REPLACE FUNCTION private.genera_prospetto_vivaio(p_macro_ruolo text, p_league_id bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_posizione text;
  v_posizioni text[];
  v_overall smallint;
  v_potential smallint;
  v_tiro double precision;
  v_nomi constant text[] := array['Liam','Noah','Mateo','Diego','Kai','Yusuf','Amir','Leon','Enzo','Theo',
    'Rayan','Elias','Adam','Milo','Nils','Ivo','Bruno','Mihail','Kofi','Chidi','Sami','Idris','Aron','Bram',
    'Jonas','Mats','Pablo','Rui','Tiago','Kwame',
    'Lucas','Mathis','Hugo','Nico','Sven','Erik','Anders','Magnus','Rasmus','Oskar',
    'Felix','Julian','Lars','Timo','Marek','Tomas','Igor','Pavel','Dario','Marco',
    'Luca','Matteo','Alessio','Gabriel','Rafael','Joao','Andre','Nuno','Vasco','Karim',
    'Hassan','Tariq','Malik','Kwabena','Emeka','Sekou','Moussa','Ibrahim','Kenji','Ren'];
  v_cognomi constant text[] := array['Berg','Novak','Costa','Rossi','Diaby','Traore','Kovac','Larsen','Mendes',
    'Haddad','Silva','Krause','Petrov','Okafor','Sorensen','Almeida','Bakker','Lindqvist','Duarte','Ferreira',
    'Vukovic','Adeyemi','Marchetti','Hansen','Ribeiro','Sorland','Nakamura','Osei','Correia','Weiss',
    'Andersen','Nilsson','Eriksson','Johansson','Muller','Fischer','Schmidt','Wagner','Dubois','Lefevre',
    'Moreau','Girard','Fontana','Bianchi','Conti','Greco','Ferrari','Colombo','Barros','Pinto',
    'Neves','Cardoso','Fonseca','Amaral','Farouk','Mansour','Toure','Camara','Kone','Sylla',
    'Diallo','Coulibaly','Ouedraogo','Suzuki','Tanaka','Sato','Yamamoto','Watanabe','Kallio','Petit'];
  v_nazionalita text;
  v_nome text;
  v_origine text;
  v_rep text;
  v_stamina smallint;
  v_finishing smallint;
  v_passing smallint;
  v_tackle smallint;
  v_dribbling smallint;
  v_gk smallint;
  v_foto text;
  v_tentativo int;
  v_id bigint;
begin
  v_posizione := case p_macro_ruolo
    when 'GK' then 'GK'
    when 'DEF' then (array['CB','LB','RB'])[1 + floor(random() * 3)::int]
    when 'MID' then (array['CDM','CM','CAM'])[1 + floor(random() * 3)::int]
    else (array['LW','RW','ST'])[1 + floor(random() * 3)::int]
  end;
  -- RUOLI SECONDARI, presi da un giocatore vero con lo stesso ruolo principale.
  -- Prima il giovane nasceva con array[v_posizione] e basta: 434 prospetti su
  -- 434 senza un solo ruolo secondario, contro il 65% del catalogo (media 2,04
  -- posizioni). Pescare da un giocatore reale invece di inventare percentuali
  -- riproduce la distribuzione vera per ruolo: un CB prende i secondari tipici
  -- di un CB, e circa un terzo resta monoruolo come nella realta'.
  -- Il CF si scarta: nessun modulo lo schiera (20260914100000).
  select coalesce(array_agg(s.pos order by s.ord), '{}'::text[])
  into v_posizioni
  from (
    select p.posizioni from public.players p
    where not p.origine_vivaio and p.posizioni[1] = v_posizione
    order by random() limit 1
  ) modello
  cross join lateral unnest(modello.posizioni[2:]) with ordinality as s(pos, ord)
  where s.pos <> 'CF' and s.pos <> v_posizione;
  v_posizioni := array[v_posizione] || coalesce(v_posizioni, '{}'::text[]);

  v_rep := case when v_posizione = 'GK' then 'GK'
    when v_posizione in ('CB','LB','RB') then 'DEF'
    when v_posizione in ('CDM','CM','CAM') then 'MID'
    else 'ATT' end;

  v_overall := greatest(40, least(60, round(46 + (random() - 0.5) * 18)))::smallint;
  -- 17/12/2026, committente: i fenomeni devono essere rari. Da 85 in su il 4% (prima il 7%), da 90 in su l'1% (prima
  -- quasi il 3%), massimo 93.
  v_tiro := random();
  v_potential := case
    when v_tiro < 0.55 then round(v_overall + 8 + random() * 14)
    when v_tiro < 0.96 then round(74 + random() * 10)
    when v_tiro < 0.99 then round(85 + random() * 4)
    else round(90 + random() * 3)
  end;
  v_potential := greatest(v_overall + 5, least(93, v_potential))::smallint;

  select nazionalita into v_nazionalita
  from public.players where nazionalita is not null order by random() limit 1;

  -- Nome mai visto fra gli under della lega (fino a 30 tentativi: con 70x70
  -- combinazioni e poche decine di under vivi si trova quasi sempre al primo).
  -- Dal 17/11/2026: prima si prova un nome scritto dall'AI per QUESTA nazionalita' (private.nomi_under), mai usato
  -- e che nessun giocatore porta gia'. Solo se la scorta di quel paese e' vuota si torna alle liste di riserva.
  -- Dal 17/11 (pomeriggio) ogni nome ha un'origine, e si preferisce un nome la cui origine ha ancora un volto libero
  -- nella lega: cosi' nome e volto si somigliano senza dare a due giovani la stessa faccia.
  update private.nomi_under n set usato_il = now()
   where n.id = (select s.id from private.nomi_under s
                  where s.nazionalita = v_nazionalita and s.usato_il is null
                    and not exists (select 1 from public.players q where lower(q.nome) = lower(s.nome))
                  order by (s.origine in (select private.origini_volti_liberi(p_league_id))) desc nulls last, random()
                  limit 1 for update skip locked)
  returning n.nome, n.origine into v_nome, v_origine;
  if v_nome is null then
    for v_tentativo in 1..30 loop
      v_nome := v_nomi[1 + floor(random() * array_length(v_nomi, 1))::int]
        || ' ' || v_cognomi[1 + floor(random() * array_length(v_cognomi, 1))::int];
      exit when not exists (
        select 1 from private.under_in_lega(p_league_id) u
        join public.players q on q.id = u.player_id where q.nome = v_nome);
    end loop;
  end if;

  v_stamina := greatest(35, least(85, round(60 + (random() - 0.5) * 24)))::smallint;
  v_finishing := greatest(15, least(80, round(v_overall + (case v_rep when 'ATT' then 4 when 'MID' then -6 else -20 end) + (random() - 0.5) * 14)))::smallint;
  v_passing := greatest(15, least(80, round(v_overall + (case v_rep when 'MID' then 4 when 'GK' then -22 else -3 end) + (random() - 0.5) * 14)))::smallint;
  v_tackle := greatest(15, least(80, round(v_overall + (case v_rep when 'DEF' then 5 when 'MID' then -3 else -22 end) + (random() - 0.5) * 14)))::smallint;
  v_dribbling := greatest(15, least(80, round(v_overall + (case v_rep when 'ATT' then 4 when 'MID' then 1 else -16 end) + (random() - 0.5) * 14)))::smallint;
  v_gk := case when v_rep = 'GK' then v_overall else 0 end;

  -- Foto in prestito: un U23 vero il cui campionato non e' fra quelli
  -- attivi di questa lega, quindi non puo' mai comparirci come carta
  -- vera. order by random() accetta un rarissimo doppione fra due
  -- prospetti generati: non e' un problema per una lega privata fra
  -- amici, lo sarebbe stato solo pescare dal pool dei campionati attivi.
  -- Volto: prima scelta un donatore il cui volto nessun under vivo della
  -- lega (vivaio, mercato, rosa, svincolati) sta gia' usando. Solo se fossero
  -- finiti tutti si accetta il volto meno usato. Prima era order by random()
  -- puro: con 222 volti e 60 under vivi in Serie F, 9 doppioni.
  v_foto := private.volto_libero_under(p_league_id, v_origine);

  insert into public.players (
    fc_id, nome, nazionalita, club, campionato, foto_url, overall, potential, eta,
    posizioni, piede, altezza, attributi, is_icon, is_regen, origine_vivaio,
    disponibile_estrazione, elite_globale
  ) values (
    nextval('private.vivaio_fc_id_seq'), v_nome, v_nazionalita, 'Vivaio', 'Vivaio', v_foto,
    v_overall, v_potential, 15,
    v_posizioni, case when random() < 0.78 then 'destro' else 'sinistro' end,
    round(168 + random() * 26)::smallint,
    -- Profilo completo dal catalogo vero (private.attributi_vivaio), POI i sei
    -- storici che lo sovrascrivono. L'ordine conta: quei sei sono gli unici che
    -- il motore legge, sono calcolati qui sotto con le formule di sempre, e
    -- lasciarli vincere garantisce che le partite si giochino esattamente come
    -- prima di questa migrazione. Gli altri trentacinque servono a scheda,
    -- specializzazioni e profili tattici.
    private.attributi_vivaio(v_rep, v_overall) || jsonb_build_object(
      'stamina', v_stamina, 'finishing', v_finishing, 'short_passing', v_passing,
      'standing_tackle', v_tackle, 'dribbling', v_dribbling, 'gk', v_gk
    ),
    false, false, true,
    false, false
  )
  returning id into v_id;

  return v_id;
end;
$function$;
