-- Playoff con 20 squadre (deciso col committente il 14/12/2026): 10 al Title Playoff e 10 al Draft Playoff.
-- Le prime 6 di ogni gruppo entrano dirette nel tabellone come teste di serie 1-6; 7a-10a e 8a-9a giocano il
-- play-in, gara secca in casa della meglio classificata. Poi la 1a affronta chi vince 8a-9a, la 2a chi vince
-- 7a-10a, 3a-6a e 4a-5a, con la testa di serie migliore che gioca l'andata fuori e il ritorno in casa (come gia'
-- prima). Nel Draft Playoff la testa di serie 1 e' l'ultima in classifica.
-- Il gruppo da 10 entra nello schema da 16 posti di private.ordine_tabellone: i seed 1-6 hanno il bye al primo
-- turno, che resta il play-in. L'ordine delle scelte (assegna_posizioni_playoff, il percorso di chi ti ha
-- battuto) non cambia: chi perde il play-in del Draft sceglie 9a e 10a, chi perde quello del Title 11a e 12a.
-- Vale per tutte le leghe da 20 squadre senza conferenze; le altre restano come sono.

alter table public.bracket_ties add column play_in boolean not null default false;

create or replace function private.squadre_title(p_squadre integer)
returns integer language sql immutable set search_path to '' as $$
  select case when p_squadre = 20 then 10 else 8 end
$$;

CREATE OR REPLACE FUNCTION private.crea_tabelloni(p_season_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_season public.seasons;
  v_lega public.leagues;
  v_squadre bigint[];
  v_n integer;
  v_n_alta integer;
  v_n_bassa integer;
  v_turni_max integer;
  v_base integer;
  v_tipo text;
  v_gruppo bigint[];
  v_m integer;
  v_posti integer;
  v_turni integer;
  v_ordine integer[];
  v_bracket_id bigint;
  v_tie_id bigint;
  v_alta bigint; v_bassa bigint;
  v_seed_a integer; v_seed_b integer;
  v_pos integer;
  v_turno_globale integer;
  v_creati integer := 0;
  v_play_in boolean;
begin
  select * into v_season from public.seasons where id = p_season_id;
  select * into v_lega from public.leagues where id = v_season.league_id;

  -- Leghe con le conferenze: formato B (21/10/2026), Champions e Draft Playoffs per conference.
  if v_lega.conferenze_attive and exists (select 1 from public.standings where season_id = p_season_id and conferenza is not null) then
    return private.crea_tabelloni_conferenze(p_season_id);
  end if;

  -- I playoff sono un torneo nuovo: ci si entra con la fedina pulita, sia
  -- per il conto delle ammonizioni sia per le squalifiche gia' maturate.
  -- Un giocatore espulso all'ultima di campionato gioca la prima di playoff.
  --
  -- Fino all'11 settembre 2026 qui si azzeravano SOLO le ammonizioni, e un
  -- commento spiegava che una squalifica gia' maturata andava scontata anche
  -- ai playoff. Regola rovesciata su richiesta esplicita dell'utente:
  -- stagione regolare e playoff sono due competizioni distinte, e le
  -- pendenze disciplinari dell'una non passano all'altra.
  update public.player_instances pi
  set ammonizioni_stagione = 0,
      squalificato_fino_a = 0
  from public.teams t
  where pi.team_id = t.id and t.league_id = v_season.league_id
    and (pi.ammonizioni_stagione > 0 or pi.squalificato_fino_a > 0);

  -- Classifica finale, dalla prima all'ultima.
  select array_agg(st.team_id order by st.posizione)
    into v_squadre
  from public.standings st
  join public.teams t on t.id = st.team_id and t.attiva
  where st.season_id = p_season_id and st.posizione is not null;

  v_n := coalesce(cardinality(v_squadre), 0);
  if v_n < 8 then
    -- Sotto la soglia di §10.7 non si gioca nessun tabellone.
    return jsonb_build_object('creati', 0, 'motivo', 'meno di 8 squadre');
  end if;

  -- Title Playoff: le prime 8 (§1.1), il resto al Draft Playoff (puo' essere vuoto o di una sola squadra).
  -- Con 20 squadre (14/12/2026) 10 e 10, col play-in: prime 6 dirette, 7a-10a e 8a-9a in gara secca
  -- (private.squadre_title).
  v_n_alta := private.squadre_title(v_n);
  v_play_in := v_n = 20;
  v_n_bassa := v_n - v_n_alta;
  v_turni_max := private.turni_tabellone(v_n_alta);
  if v_n_bassa >= 1 then
    v_turni_max := greatest(v_turni_max, private.turni_tabellone(v_n_bassa));
  end if;
  select max(giornata) into v_base from public.fixtures
  where season_id = p_season_id and bracket_tie_id is null;

  foreach v_tipo in array array['title', 'draft'] loop
    if v_tipo = 'title' then
      v_gruppo := v_squadre[1:v_n_alta];
    else
      if v_n_bassa < 1 then continue; end if;
      -- Ordinato al contrario: la testa di serie del Draft Playoff e'
      -- l'ultima in classifica assoluta, stesso principio di prima.
      select array_agg(x order by ord desc)
        into v_gruppo
      from unnest(v_squadre[v_n_alta + 1:v_n]) with ordinality as u(x, ord);
    end if;

    v_m := cardinality(v_gruppo);
    v_posti := private.posti_tabellone(v_m);
    v_turni := private.turni_tabellone(v_m);
    v_ordine := case when v_tipo = 'title'
      then private.ordine_tabellone(v_posti)
      else private.ordine_draft_playoff(v_m)
    end;

    insert into public.brackets (league_id, season_id, tipo)
    values (v_season.league_id, p_season_id, v_tipo)
    on conflict (season_id, tipo) do nothing
    returning id into v_bracket_id;
    if v_bracket_id is null then continue; end if;

    -- Turno 1: le coppie dell'ordine (incrociato per il title, adiacente
    -- per il draft). Un seed oltre v_m non esiste, quindi l'altro passa
    -- senza giocare.
    v_pos := 0;
    v_turno_globale := v_turni_max - v_turni + 1;
    for i in 1..(v_posti / 2) loop
      v_seed_a := v_ordine[i * 2 - 1];
      v_seed_b := v_ordine[i * 2];
      v_alta := case when v_seed_a <= v_m then v_gruppo[v_seed_a] end;
      v_bassa := case when v_seed_b <= v_m then v_gruppo[v_seed_b] end;

      insert into public.bracket_ties (
        bracket_id, league_id, turno, posizione,
        alta_team_id, bassa_team_id, alta_seed, bassa_seed,
        gara_secca, play_in, vincitore_team_id, stato
      ) values (
        v_bracket_id, v_season.league_id, 1, v_pos,
        v_alta, v_bassa,
        case when v_seed_a <= v_m then v_seed_a end,
        case when v_seed_b <= v_m then v_seed_b end,
        -- il play-in (gruppo da 10 nello schema da 16: i seed 1-6 passano senza giocare) e' una gara secca in
        -- casa della meglio classificata (crea_fixtures_tie)
        v_turni = 1 or v_play_in, v_play_in,
        -- Bye: se manca un lato, l'altro e' gia' qualificato.
        case when v_bassa is null then v_alta when v_alta is null then v_bassa end,
        case when v_alta is null or v_bassa is null then 'concluso' else 'in_attesa' end
      ) returning id into v_tie_id;

      if v_alta is not null and v_bassa is not null then
        perform private.crea_fixtures_tie(v_tie_id, private.giornata_turno(v_base, v_turno_globale));
      end if;
      v_pos := v_pos + 1;
      v_creati := v_creati + 1;
    end loop;

    -- Se il primo turno era tutto bye (gruppo gia' potenza di 2 con byes,
    -- o gruppo da una sola squadra), si avanza subito.
    perform private.avanza_bracket(v_bracket_id);
  end loop;

  return jsonb_build_object('creati', v_creati, 'squadre', v_n, 'turni_max', v_turni_max);
end;
$function$;

CREATE OR REPLACE FUNCTION private.avanza_bracket(p_bracket_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_bracket public.brackets;
  v_lega public.leagues;
  v_turno integer;
  v_rimasti integer;
  v_vincitori bigint[];
  v_seeds integer[];
  v_n_ties integer;
  v_base integer;
  v_turni_max integer;
  v_turno_globale integer;
  v_tie_id bigint;
  v_alta bigint; v_bassa bigint;
  v_seed_a integer; v_seed_b integer;
  v_finalista bigint;
  v_stagione_giocata smallint;
  v_altri_aperti integer;
begin
  select * into v_bracket from public.brackets where id = p_bracket_id for update;
  if v_bracket.stato = 'concluso' then return; end if;
  if v_bracket.formato = 'conferenze' then perform private.avanza_bracket_conferenze(p_bracket_id); return; end if;
  select * into v_lega from public.leagues where id = v_bracket.league_id;

  select max(turno) into v_turno from public.bracket_ties where bracket_id = p_bracket_id;
  select count(*) into v_rimasti from public.bracket_ties
  where bracket_id = p_bracket_id and turno = v_turno and stato <> 'concluso';
  if v_rimasti > 0 then return; end if;

  select count(*) into v_n_ties from public.bracket_ties
  where bracket_id = p_bracket_id and turno = v_turno;

  -- Turno finale concluso: si assegna il vincitore. Nessun premio in
  -- denaro (ne' per il title ne' per il draft playoff): il primo da'
  -- il titolo, il secondo determina l'ordine di scelta della prossima
  -- stagione.
  if v_n_ties = 1 then
    select vincitore_team_id,
           case when alta_team_id = vincitore_team_id then bassa_team_id else alta_team_id end
      into v_bracket.vincitore_team_id, v_finalista
    from public.bracket_ties where bracket_id = p_bracket_id and turno = v_turno;

    update public.brackets
    set stato = 'concluso', concluso_il = now(),
        vincitore_team_id = v_bracket.vincitore_team_id,
        finalista_team_id = v_finalista
    where id = p_bracket_id;

    -- Se questo era l'ultimo tabellone ancora aperto della stagione,
    -- l'ordine di scelta della prossima si puo' calcolare.
    select count(*) into v_altri_aperti
    from public.brackets where season_id = v_bracket.season_id and stato <> 'concluso';
    if v_altri_aperti = 0 then
      begin
        select s.numero into v_stagione_giocata from public.seasons s where s.id = v_bracket.season_id;
        perform private.assegna_posizioni_playoff(v_bracket.league_id, v_stagione_giocata);
      exception when others then
        raise warning 'mercato a scelte: assegnazione posizioni fallita per lega % stagione %: % (%)',
          v_bracket.league_id, v_stagione_giocata, sqlerrm, sqlstate;
      end;
    end if;

    return;
  end if;

  -- Altrimenti si costruisce il turno successivo accoppiando i vincitori
  -- adiacenti: 0 con 1, 2 con 3, e cosi' via.
  select array_agg(vincitore_team_id order by posizione),
         array_agg(coalesce(
           case when vincitore_team_id = alta_team_id then alta_seed else bassa_seed end,
           999) order by posizione)
    into v_vincitori, v_seeds
  from public.bracket_ties where bracket_id = p_bracket_id and turno = v_turno;

  select max(giornata) into v_base from public.fixtures
  where season_id = v_bracket.season_id and bracket_tie_id is null;
  select greatest(
      private.turni_tabellone(least(private.squadre_title(count(*)::integer), count(*))::integer),
      private.turni_tabellone(greatest(count(*) - private.squadre_title(count(*)::integer), 0)::integer))
    into v_turni_max
  from public.standings st join public.teams t on t.id = st.team_id and t.attiva
  where st.season_id = v_bracket.season_id and st.posizione is not null;

  -- Quanti turni restano a questo tabellone, per allineare la finale.
  v_turno_globale := v_turni_max - (ceil(log(2, greatest(v_n_ties, 2)::numeric))::integer);

  for i in 1..(v_n_ties / 2) loop
    -- Fra i due qualificati, il seed migliore (numero piu' basso) e' la "alta".
    if v_seeds[i * 2 - 1] <= v_seeds[i * 2] then
      v_alta := v_vincitori[i * 2 - 1]; v_seed_a := v_seeds[i * 2 - 1];
      v_bassa := v_vincitori[i * 2];     v_seed_b := v_seeds[i * 2];
    else
      v_alta := v_vincitori[i * 2];     v_seed_a := v_seeds[i * 2];
      v_bassa := v_vincitori[i * 2 - 1]; v_seed_b := v_seeds[i * 2 - 1];
    end if;

    insert into public.bracket_ties (
      bracket_id, league_id, turno, posizione,
      alta_team_id, bassa_team_id, alta_seed, bassa_seed, gara_secca
    ) values (
      p_bracket_id, v_bracket.league_id, v_turno + 1, i - 1,
      v_alta, v_bassa, v_seed_a, v_seed_b,
      (v_n_ties / 2) = 1
    ) returning id into v_tie_id;

    perform private.crea_fixtures_tie(v_tie_id, private.giornata_turno(v_base, v_turno_globale + 1));
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION private.crea_fixtures_tie(p_tie_id bigint, p_giornata_andata integer)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_tie public.bracket_ties;
  v_bracket public.brackets;
  v_ultima_data timestamptz;
  v_ultima_giornata integer;
  v_n integer := 0;
begin
  select * into v_tie from public.bracket_ties where id = p_tie_id;
  select * into v_bracket from public.brackets where id = v_tie.bracket_id;

  -- Le eliminatorie si giocano alla stessa ora delle giornate di campionato,
  -- un turno al giorno: la data si ricava scalando dall'ultima giornata di
  -- stagione regolare, cosi' resta agganciata al ritmo gia' impostato.
  select max(data_sim), max(giornata) into v_ultima_data, v_ultima_giornata
  from public.fixtures where season_id = v_bracket.season_id and bracket_tie_id is null;
  -- All'ora fissa delle partite (22:00 dal 5/11/2026), anche se la stagione regolare si e' giocata all'ora vecchia.
  v_ultima_data := (date_trunc('day', v_ultima_data at time zone 'Europe/Rome') + interval '22 hours') at time zone 'Europe/Rome';

  if v_tie.play_in then
    -- Play-in (14/12/2026): gara secca in casa della meglio classificata, non in campo neutro. E' la mano
    -- decisiva (2): in parita' supplementari e rigori, come la finale.
    insert into public.fixtures (season_id, league_id, giornata, home_team_id, away_team_id,
                                 data_sim, stato, campo_neutro, bracket_tie_id, mano)
    values (v_bracket.season_id, v_tie.league_id, p_giornata_andata,
            v_tie.alta_team_id, v_tie.bassa_team_id,
            v_ultima_data + make_interval(days => p_giornata_andata - v_ultima_giornata),
            'programmata', false, v_tie.id, 2);
    v_n := 1;
  elsif v_tie.gara_secca then
    insert into public.fixtures (season_id, league_id, giornata, home_team_id, away_team_id,
                                 data_sim, stato, campo_neutro, bracket_tie_id, mano)
    values (v_bracket.season_id, v_tie.league_id, p_giornata_andata,
            v_tie.alta_team_id, v_tie.bassa_team_id,
            v_ultima_data + make_interval(days => p_giornata_andata - v_ultima_giornata),
            'programmata', true, v_tie.id, 2);
    v_n := 1;
  else
    insert into public.fixtures (season_id, league_id, giornata, home_team_id, away_team_id,
                                 data_sim, stato, campo_neutro, bracket_tie_id, mano)
    values
      (v_bracket.season_id, v_tie.league_id, p_giornata_andata,
       v_tie.bassa_team_id, v_tie.alta_team_id,
       v_ultima_data + make_interval(days => p_giornata_andata - v_ultima_giornata),
       'programmata', false, v_tie.id, 1),
      (v_bracket.season_id, v_tie.league_id, p_giornata_andata + 1,
       v_tie.alta_team_id, v_tie.bassa_team_id,
       v_ultima_data + make_interval(days => p_giornata_andata + 1 - v_ultima_giornata),
       'programmata', false, v_tie.id, 2);
    v_n := 2;
  end if;

  update public.bracket_ties set stato = 'in_corso' where id = p_tie_id;
  return v_n;
end;
$function$;
