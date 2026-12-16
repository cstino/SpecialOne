-- ============================================================
--  POTENZIALE PER LEGA, CALCOLATO DA NOI
--
--  Richiesta del committente (16/12/2026): il potenziale dei giocatori non deve essere quello di FC 26, che si
--  trova online, ma un valore del nostro algoritmo, diverso in ogni lega. Scelte sue: del tutto nostro (dal
--  valore di FC 26 non si prende niente, solo eta' e overall) e da subito, anche nelle leghe in corso.
--
--  - private.potenziali_lega: il potenziale di ogni giocatore in ogni lega. Sta nello schema private, che l'app non
--    raggiunge: nessun partecipante lo puo' leggere.
--  - Il sorteggio: margine medio per eta' (le medie di FC 26 su tutto il catalogo, non il valore del singolo),
--    ridotto per chi e' gia' forte (da 65 in su, fino a meta'), moltiplicato per un fattore a caso fra 0,3 e 2,2
--    (media ~1,1). Mai sotto l'overall, mai oltre 95. Da 30 anni il margine e' zero, come in FC 26.
--  - I ragazzi del vivaio (origine_vivaio) restano col loro: e' gia' nostro e gia' diverso per lega.
--  - Ogni lega nuova riceve i suoi potenziali alla creazione (trigger su leagues).
--  - Le funzioni che leggevano players.potential (crescita, rinnovi, valutazione e stampa degli scambi, stampa
--    delle aste, fasce del potenziale) leggono private.potenziale(lega, giocatore).
--  - La colonna players.potential non si legge piu' dall'app (anon/authenticated): prima era raggiungibile dal
--    collegamento diretto al database.
-- ============================================================

create table private.potenziali_lega (
  league_id  bigint not null references public.leagues(id) on delete cascade,
  player_id  bigint not null references public.players(id) on delete cascade,
  potenziale smallint not null,
  primary key (league_id, player_id)
);

create or replace function private.margine_potenziale_medio(p_eta integer)
returns numeric language sql immutable parallel safe set search_path = ''
as $$
  select case when p_eta <= 16 then 19.0 when p_eta = 17 then 17.6 when p_eta = 18 then 15.6 when p_eta = 19 then 13.9
    when p_eta = 20 then 11.9 when p_eta = 21 then 9.9 when p_eta = 22 then 8.4 when p_eta = 23 then 6.9
    when p_eta = 24 then 5.3 when p_eta = 25 then 3.6 when p_eta = 26 then 2.3 when p_eta = 27 then 1.1
    when p_eta = 28 then 0.5 when p_eta = 29 then 0.2 else 0 end
$$;

create or replace function private.sorteggia_potenziale(p_eta integer, p_overall integer)
returns smallint language sql volatile set search_path = ''
as $$
  select least(95, greatest(p_overall, p_overall + round(
    private.margine_potenziale_medio(p_eta)
    * greatest(0.5, least(1, 1 - (p_overall - 65) * 0.025))
    * (0.3 + 1.9 * power(random(), 1.4)))))::smallint
$$;

create or replace function private.genera_potenziali_lega(p_league_id bigint)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare v_n integer;
begin
  insert into private.potenziali_lega (league_id, player_id, potenziale)
  select p_league_id, p.id, private.sorteggia_potenziale(p.eta, p.overall)
  from public.players p
  where not coalesce(p.origine_vivaio, false)
  on conflict (league_id, player_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function private.potenziale(p_league_id bigint, p_player_id bigint)
returns smallint language sql stable set search_path = ''
as $$
  select coalesce(
    (select pl.potenziale from private.potenziali_lega pl where pl.league_id = p_league_id and pl.player_id = p_player_id),
    (select p.potential from public.players p where p.id = p_player_id))
$$;

create or replace function private.leagues_genera_potenziali()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform private.genera_potenziali_lega(new.id);
  return new;
end;
$$;

create trigger leagues_genera_potenziali after insert on public.leagues
  for each row execute function private.leagues_genera_potenziali();

select l.id, private.genera_potenziali_lega(l.id) from public.leagues l;

CREATE OR REPLACE FUNCTION private.calcola_valutazione_scambio(p_proposta_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tp public.trade_proposals;
  v_stagione smallint;
  v_nsq integer;
  v_da numeric; v_a numeric; v_det jsonb;
begin
  select * into v_tp from public.trade_proposals where id = p_proposta_id;
  if not found then return; end if;
  select stagione_corrente into v_stagione from public.leagues where id = v_tp.league_id;
  select greatest(2, count(*)) into v_nsq from public.teams where league_id = v_tp.league_id and attiva;

  with pezzi as (
    select x.lato, 'g'::text as tipo, p.nome as etichetta,
           pi.overall_corrente::numeric as ovr, pi.eta_corrente::numeric as eta,
           private.valore_proiettato(pi.overall_corrente, private.potenziale(v_tp.league_id, p.id), pi.eta_corrente) as proiezione
    from (values ('da', v_tp.giocatori_offerti), ('a', v_tp.giocatori_richiesti)) as x(lato, ids)
    cross join lateral unnest(x.ids) as g(id)
    join public.player_instances pi on pi.id = g.id
    join public.players p on p.id = pi.player_id
    union all
    select x.lato, 's', upper(s.finestra) || '-Season ' || s.stagione || coalesce(' · n. ' || s.posizione, '') || ' (' || t.nome || ')',
           null, null,
           74 + 12 * power(1 - (coalesce(s.posizione, private.posizione_attesa_scelta(s.team_origine_id, s.stagione, v_stagione, v_nsq)) - 1) / (v_nsq - 1.0), 1.3)
             - greatest(0, s.stagione - v_stagione)
    from (values ('da', v_tp.scelte_offerte), ('a', v_tp.scelte_richieste)) as x(lato, ids)
    cross join lateral unnest(x.ids) as g(id)
    join public.scelte_draft s on s.id = g.id
    join public.teams t on t.id = s.team_origine_id
  ), valutati as (
    select pz.*, power(1.13, pz.proiezione - 70) as valore from pezzi pz
  )
  select coalesce(sum(valore) filter (where lato = 'da'), 0), coalesce(sum(valore) filter (where lato = 'a'), 0),
         coalesce(jsonb_agg(jsonb_build_object('lato', lato, 'tipo', tipo, 'etichetta', etichetta,
                  'overall', ovr, 'eta', eta, 'valore', round(valore, 2)) order by lato, valore desc), '[]'::jsonb)
  into v_da, v_a, v_det
  from valutati;

  insert into public.valutazioni_scambi (proposta_id, league_id, voto, valore_da, valore_a, dettaglio)
  values (p_proposta_id, v_tp.league_id,
          case when greatest(v_da, v_a) = 0 then 10 else round(10 * least(v_da, v_a) / greatest(v_da, v_a), 1) end,
          round(v_da, 2), round(v_a, 2), v_det)
  on conflict (proposta_id) do nothing;   -- calcolata una volta sola
end;
$function$;

CREATE OR REPLACE FUNCTION private.stampa_scambio(p_trade_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tp public.trade_proposals;
  v_da public.teams;
  v_a public.teams;
  v_top record;
  v_ha_top boolean;
  v_dest public.teams;
  v_orig public.teams;
  v_contro text;
  v_insieme text;
  v_in_da numeric; v_out_da numeric; v_voto_da numeric;
  v_in_a numeric;  v_out_a numeric;  v_voto_a numeric;
  v_best_in_da text; v_best_in_a text; v_best_out_da text; v_best_out_a text;
  v_testo text;
  v_morale integer;
  v_insider text;
  v_post bigint;
  v_basso public.teams;
  v_voto_basso numeric;
  v_alto public.teams;
  v_voto_alto numeric;
  v_n integer := 0;
  v_k text := p_trade_id::text;
begin
  select * into v_tp from public.trade_proposals where id = p_trade_id and stato = 'accettata';
  if not found then return 0; end if;
  select * into v_da from public.teams where id = v_tp.da_team_id;
  select * into v_a from public.teams where id = v_tp.a_team_id;

  -- Tutto quello che si muove, con la squadra che lo riceve. Le scelte valgono come un buon titolare.
  create temp table if not exists tmp_stampa_mossi (pi_id bigint, nome text, ovr integer, eta integer, pot integer, ruolo text,
    ingaggio numeric, dest bigint, valore numeric) on commit drop;
  truncate pg_temp.tmp_stampa_mossi;
  insert into pg_temp.tmp_stampa_mossi
  select pi.id, p.nome, pi.overall_corrente, pi.eta_corrente, private.potenziale(v_tp.league_id, p.id), (coalesce(pi.posizioni_override, p.posizioni))[1], pi.ingaggio,
         case when pi.id = any (v_tp.giocatori_offerti) then v_tp.a_team_id else v_tp.da_team_id end,
         private.stampa_valore(pi.overall_corrente, pi.eta_corrente, private.potenziale(v_tp.league_id, p.id))
  from public.player_instances pi join public.players p on p.id = pi.player_id
  where pi.id = any (v_tp.giocatori_offerti || v_tp.giocatori_richiesti);
  insert into pg_temp.tmp_stampa_mossi
  select null, p.nome, p.overall, coalesce(vp.eta_corrente, p.eta), private.potenziale(v_tp.league_id, p.id), (coalesce(vp.posizioni_override, p.posizioni))[1], vp.ingaggio,
         case when vp.id = any (v_tp.vivaio_offerti) then v_tp.a_team_id else v_tp.da_team_id end,
         private.stampa_valore(p.overall, coalesce(vp.eta_corrente, p.eta), private.potenziale(v_tp.league_id, p.id))
  from public.vivaio_prospetti vp join public.players p on p.id = vp.player_id
  where vp.id = any (v_tp.vivaio_offerti || v_tp.vivaio_richiesti);
  insert into pg_temp.tmp_stampa_mossi
  select null::bigint, null::text, null::integer, null::integer, null::integer, null::text, null::numeric, v_tp.a_team_id, private.stampa_valore(74, 25, 74) from unnest(v_tp.scelte_offerte)
  union all
  select null, null, null, null, null, null, null, v_tp.da_team_id, private.stampa_valore(74, 25, 74) from unnest(v_tp.scelte_richieste);

  -- Valore ricevuto da ciascuna squadra: il pezzo migliore conta per intero, gli altri via via meno (0,7^n).
  select coalesce(sum(valore * power(0.7, rn - 1)) filter (where dest = v_da.id), 0),
         coalesce(sum(valore * power(0.7, rn - 1)) filter (where dest = v_a.id), 0)
    into v_in_da, v_in_a
  from (select dest, valore, row_number() over (partition by dest order by valore desc) as rn from pg_temp.tmp_stampa_mossi) x;
  v_out_da := v_in_a; v_out_a := v_in_da;
  v_voto_da := least(9, greatest(4, round((6 + 3.5 * (v_in_da - v_out_da) / greatest(v_in_da, v_out_da, 1)) * 2) / 2));
  v_voto_a  := least(9, greatest(4, round((6 + 3.5 * (v_in_a - v_out_a) / greatest(v_in_a, v_out_a, 1)) * 2) / 2));
  select nome into v_best_in_da from pg_temp.tmp_stampa_mossi where dest = v_da.id and nome is not null order by ovr desc nulls last limit 1;
  select nome into v_best_in_a from pg_temp.tmp_stampa_mossi where dest = v_a.id and nome is not null order by ovr desc nulls last limit 1;
  v_best_out_da := v_best_in_a; v_best_out_a := v_best_in_da;

  -- 1. La Gazzetta: l'ufficialita', col nome piu' pesante dello scambio in testa.
  select * into v_top from pg_temp.tmp_stampa_mossi where nome is not null order by ovr desc nulls last, valore desc limit 1;
  v_ha_top := found;
  if v_ha_top then
    select * into v_dest from public.teams where id = v_top.dest;
    select * into v_orig from public.teams where id = case when v_top.dest = v_da.id then v_a.id else v_da.id end;
    if v_top.dest = v_a.id then
      v_contro := case when cardinality(v_tp.giocatori_richiesti) + cardinality(v_tp.vivaio_richiesti) + cardinality(v_tp.scelte_richieste) > 0
        then private.descrizione_cessione(v_tp.giocatori_richiesti, v_tp.vivaio_richiesti, v_tp.scelte_richieste) end;
      v_insieme := case when v_top.pi_id is not null and cardinality(array_remove(v_tp.giocatori_offerti, v_top.pi_id)) + cardinality(v_tp.vivaio_offerti) + cardinality(v_tp.scelte_offerte) > 0
        then private.descrizione_cessione(array_remove(v_tp.giocatori_offerti, v_top.pi_id), v_tp.vivaio_offerti, v_tp.scelte_offerte) end;
    else
      v_contro := case when cardinality(v_tp.giocatori_offerti) + cardinality(v_tp.vivaio_offerti) + cardinality(v_tp.scelte_offerte) > 0
        then private.descrizione_cessione(v_tp.giocatori_offerti, v_tp.vivaio_offerti, v_tp.scelte_offerte) end;
      v_insieme := case when v_top.pi_id is not null and cardinality(array_remove(v_tp.giocatori_richiesti, v_top.pi_id)) + cardinality(v_tp.vivaio_richiesti) + cardinality(v_tp.scelte_richieste) > 0
        then private.descrizione_cessione(array_remove(v_tp.giocatori_richiesti, v_top.pi_id), v_tp.vivaio_richiesti, v_tp.scelte_richieste) end;
    end if;
    v_testo := private.social_scegli('gs' || v_k, array[
      '🔴 UFFICIALE | ' || v_top.nome || ' è un nuovo giocatore di ' || v_dest.nome || '. ' || initcap(left(private.ruolo_esteso(v_top.ruolo), 1)) || substr(private.ruolo_esteso(v_top.ruolo), 2)
        || ' di ' || v_top.eta || ' anni, ' || private.stampa_giudizio(v_top.ovr, v_top.eta, v_top.pot, 'gs' || v_k) || ', lascia ' || v_orig.nome
        || coalesce(' nell''operazione che porta in direzione opposta ' || v_contro, ' senza contropartite tecniche') || '.'
        || coalesce(' Con lui si trasferisce anche ' || v_insieme || '.', '')
        || coalesce(' Ingaggio da ' || private.milioni(v_top.ingaggio) || ' a stagione.', ''),
      '🔴 È FATTA | ' || v_dest.nome || ' e ' || v_orig.nome || ' chiudono lo scambio: ' || v_top.nome || ' (' || private.ruolo_esteso(v_top.ruolo) || ', '
        || v_top.eta || ' anni) cambia maglia. Per ' || v_dest.nome || ' arriva ' || private.stampa_giudizio(v_top.ovr, v_top.eta, v_top.pot, 'gs' || v_k) || '.'
        || coalesce(' ' || v_orig.nome || ' riceve ' || v_contro || '.', '')
        || coalesce(' Nell''affare entra anche ' || v_insieme || '.', ''),
      '🔴 COLPO ' || upper(v_dest.nome) || ' | Preso ' || v_top.nome || ', ' || private.ruolo_esteso(v_top.ruolo) || ' di ' || v_top.eta || ' anni: '
        || private.stampa_giudizio(v_top.ovr, v_top.eta, v_top.pot, 'gs' || v_k) || '. Saluta ' || v_orig.nome || ' dopo una trattativa lampo.'
        || coalesce(' La contropartita: ' || v_contro || '.', '')
        || coalesce(' Per lui ' || private.milioni(v_top.ingaggio) || ' di ingaggio.', '')]);
    insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, team2_id, player_instance_id, testo, creato_il)
    values (v_tp.league_id, 'stampa-scambio:' || v_k, 'testata', 'La Gazzetta dello Sport', 'gazzetta', 'gazzetta',
            v_dest.id, v_orig.id, v_top.pi_id, left(v_testo, 700), v_tp.risolta_il + interval '3 minutes')
    on conflict (league_id, chiave) do nothing;
    v_n := v_n + 1;
  end if;

  -- 2. Le pagelle del Corriere dello Sport.
  v_testo := private.stampa_pagelle_testo(v_tp, v_voto_da, v_voto_a);
  insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, team2_id, testo, creato_il)
  values (v_tp.league_id, 'pagelle-scambio:' || v_k, 'testata', 'Corriere dello Sport', 'corrieredellosport', 'corrieredellosport',
          v_da.id, v_a.id, left(v_testo, 700), v_tp.risolta_il + interval '25 minutes')
  on conflict (league_id, chiave) do nothing
  returning id into v_post;
  v_n := v_n + 1;

  -- Un tifoso risponde alle pagelle: quello bocciato protesta, altrimenti quello promosso gongola.
  if v_post is not null then
    if v_voto_da <= v_voto_a then v_basso := v_da; v_voto_basso := v_voto_da; v_alto := v_a; v_voto_alto := v_voto_a;
    else v_basso := v_a; v_voto_basso := v_voto_a; v_alto := v_da; v_voto_alto := v_voto_da; end if;
    if v_voto_basso <= 5.5 then
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, team_id, in_risposta_a, testo, creato_il)
      values (v_tp.league_id, 'pagelle-tifoso:' || v_k, 'tifosi',
              (private.tifoso_finto('pg' || v_k, v_basso.nome)).nome, (private.tifoso_finto('pg' || v_k, v_basso.nome)).handle, v_basso.id, v_post,
              private.social_scegli('pgt' || v_k, array[
                private.voto_testo(v_voto_basso) || '?? ma l''avete vista giocare @' || private.handle_squadra(v_basso.nome) || ' almeno una volta? giornalai',
                'voto ridicolo. tra due mesi venite a chiedere scusa 🤡',
                'il @corrieredellosport non ci capisce niente di calcio, come sempre',
                'ok il ' || private.voto_testo(v_voto_basso) || ' ma ne riparliamo a fine stagione. salvate il post 📌']),
              v_tp.risolta_il + interval '32 minutes')
      on conflict (league_id, chiave) do nothing;
    elsif v_voto_alto >= 7 then
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, team_id, in_risposta_a, testo, creato_il)
      values (v_tp.league_id, 'pagelle-tifoso:' || v_k, 'tifosi',
              (private.tifoso_finto('pg' || v_k, v_alto.nome)).nome, (private.tifoso_finto('pg' || v_k, v_alto.nome)).handle, v_alto.id, v_post,
              private.social_scegli('pgt' || v_k, array[
                'pure il @corrieredellosport lo dice. mercato da paura @' || private.handle_squadra(v_alto.nome) || ' 🔥',
                private.voto_testo(v_voto_alto) || ' è pure poco. ditelo che vi rode 😎',
                'finalmente una pagella giusta. si vola 🚀']),
              v_tp.risolta_il + interval '32 minutes')
      on conflict (league_id, chiave) do nothing;
    end if;
  end if;

  -- 3. Il retroscena (sei scambi su dieci): verosimile, mai dati veri delle trattative.
  if v_ha_top and abs(hashtext('ins' || v_k)) % 10 < 6 then
    v_morale := null;
    if v_top.pi_id is not null then
      select tg.morale_prima into v_morale from private.trasferimenti_giocatori tg
       where tg.player_instance_id = v_top.pi_id and tg.creato_il between v_tp.risolta_il - interval '10 minutes' and v_tp.risolta_il + interval '1 hour'
       order by tg.creato_il desc limit 1;
    end if;
    v_insider := case when abs(hashtext('chi' || v_k)) % 2 = 0 then 'fabrizioromano' else 'dimarzio' end;
    v_testo := case
      when v_morale is not null and v_morale < 45 then private.social_scegli('rt' || v_k, array[
        'Mi risulta che ' || v_top.nome || ' avesse chiesto di partire già da qualche settimana. Rapporti freddi con lo staff di ' || v_orig.nome || ': l''addio era nell''aria.',
        'Dietro la cessione di ' || v_top.nome || ' c''è un malumore che durava da tempo. Il giocatore voleva cambiare aria e ' || v_dest.nome || ' ha colto l''occasione al volo.'])
      when v_top.eta >= 30 then private.social_scegli('rt' || v_k, array[
        v_orig.nome || ' voleva abbassare l''età media della rosa: per questo ha aperto alla cessione di ' || v_top.nome || '. Il giocatore ha accettato senza fare storie.',
        'A ' || v_top.eta || ' anni ' || v_top.nome || ' cercava un progetto per vincere subito. ' || v_dest.nome || ' gli ha garantito un ruolo centrale: decisivo il colloquio con l''allenatore.'])
      when v_top.eta <= 21 then private.social_scegli('rt' || v_k, array[
        v_dest.nome || ' seguiva ' || v_top.nome || ' da tempo: decisiva la promessa di minuti da protagonista. Il ragazzo ha detto sì in poche ore.',
        'Su ' || v_top.nome || ' c''erano gli occhi di mezza lega, ma ' || v_dest.nome || ' si è mossa prima di tutti. Talento puro, lo staff lo considera un investimento per anni.'])
      else private.social_scegli('rt' || v_k, array[
        v_dest.nome || ' cercava un ' || private.ruolo_esteso(v_top.ruolo) || ' da settimane: ' || v_top.nome || ' era la prima scelta dello staff tecnico. Trattativa lampo.',
        'L''allenatore di ' || v_dest.nome || ' ha chiamato personalmente ' || v_top.nome || ' prima di chiudere. Una telefonata che ha convinto il giocatore.'])
    end;
    insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, team2_id, player_instance_id, testo, creato_il)
    values (v_tp.league_id, 'retroscena-scambio:' || v_k, 'testata',
            case v_insider when 'fabrizioromano' then 'Fabrizio Romano' else 'Gianluca Di Marzio' end, v_insider, v_insider,
            v_dest.id, v_orig.id, v_top.pi_id,
            case v_insider when 'fabrizioromano' then '🚨 ' else 'ESCLUSIVA | ' end || v_testo, v_tp.risolta_il + interval '70 minutes')
    on conflict (league_id, chiave) do nothing;
    v_n := v_n + 1;
  end if;
  return v_n;
end;
$function$;

CREATE OR REPLACE FUNCTION private.social_genera_stampa()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  -- Solo gli eventi da oggi in poi: niente valanga di articoli sugli scambi delle settimane scorse.
  v_dal timestamptz := greatest(now() - interval '3 days', timestamptz '2026-11-06 12:00:00+00');
  v_n integer := 0;
  v_r record;
  v_g record;
  v_m record;
  v_s record;
  v_post bigint;
  v_k text;
  v_tab text;
  v_adani bigint;
  v_cassano bigint;
  v_f record;
begin
  -- 1. Scambi.
  for v_r in
    select tp.id from public.trade_proposals tp
    join public.leagues l on l.id = tp.league_id and l.conferenze_stampa
    where tp.stato = 'accettata' and tp.risolta_il > v_dal
      and not exists (select 1 from public.social_posts sp where sp.league_id = tp.league_id and sp.chiave = 'pagelle-scambio:' || tp.id)
    order by tp.risolta_il
  loop
    v_n := v_n + private.stampa_scambio(v_r.id);
  end loop;

  -- 2. Aste degli svincolati: Sky Sport 24.
  insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, player_instance_id, testo, creato_il)
  select a.league_id, 'stampa-asta:' || a.id, 'testata', 'Sky Sport 24', 'skysport24', 'skysport24', a.vincitore_team_id, pi.id,
         private.social_scegli('ss' || a.id, array[
           '⚡ BREAKING | ' || p.nome || ' è di ' || t.nome || '. Lo svincolato (' || private.ruolo_esteso((coalesce(pi.posizioni_override, p.posizioni))[1]) || ', '
             || coalesce(pi.eta_corrente, p.eta) || ' anni) firma per ' || private.milioni(a.ingaggio_finale) || ': '
             || private.stampa_giudizio(coalesce(pi.overall_corrente, p.overall), coalesce(pi.eta_corrente, p.eta), private.potenziale(a.league_id, p.id), 'ss' || a.id) || '.',
           '⚡ ULTIM''ORA | Colpo dagli svincolati per ' || t.nome || ': preso ' || p.nome || ', ' || private.ruolo_esteso((coalesce(pi.posizioni_override, p.posizioni))[1])
             || ' di ' || coalesce(pi.eta_corrente, p.eta) || ' anni, ' || private.stampa_giudizio(coalesce(pi.overall_corrente, p.overall), coalesce(pi.eta_corrente, p.eta), private.potenziale(a.league_id, p.id), 'ss' || a.id)
             || '. Ingaggio da ' || private.milioni(a.ingaggio_finale) || '.',
           '⚡ BREAKING | ' || t.nome || ' vince l''asta per ' || p.nome || '. ' || coalesce(pi.eta_corrente, p.eta) || ' anni, '
             || private.stampa_giudizio(coalesce(pi.overall_corrente, p.overall), coalesce(pi.eta_corrente, p.eta), private.potenziale(a.league_id, p.id), 'ss' || a.id) || ': arriva a ' || private.milioni(a.ingaggio_finale) || ' a stagione.']),
         a.risolta_il + interval '2 minutes'
  from public.free_agent_auctions a
  join public.leagues l on l.id = a.league_id and l.conferenze_stampa
  join public.teams t on t.id = a.vincitore_team_id
  join public.players p on p.id = a.player_id
  left join public.player_instances pi on pi.league_id = a.league_id and pi.player_id = a.player_id
  where a.stato = 'assegnata' and a.risolta_il > v_dal and a.ingaggio_finale is not null
  on conflict (league_id, chiave) do nothing;
  get diagnostics v_post = row_count; v_n := v_n + v_post;

  -- 3. UNDER: TuttoMercatoWeb.
  insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, player_instance_id, testo, creato_il)
  select a.league_id, 'stampa-under:' || a.id, 'testata', 'TuttoMercatoWeb', 'tuttomercatoweb', 'tuttomercatoweb', a.vincitore_team_id, pi.id,
         private.social_scegli('tm' || a.id, array[
           '👀 TALENTO | ' || t.nome || ' si assicura ' || p.nome || ', ' || coalesce(pi.eta_corrente, p.eta) || ' anni, '
             || private.ruolo_esteso((coalesce(pi.posizioni_override, p.posizioni))[1]) || '. Oggi è ancora acerbo, ma ' || private.stampa_prospetto(private.potenziale(a.league_id, p.id), 'tm' || a.id)
             || '. Nome da segnare sul taccuino.',
           '👀 OCCHIO A LUI | ' || p.nome || ' (' || coalesce(pi.eta_corrente, p.eta) || ') è un nuovo giocatore di ' || t.nome
             || '. Gli osservatori ne parlano un gran bene: ' || private.stampa_prospetto(private.potenziale(a.league_id, p.id), 'tm' || a.id) || '. Tra un paio di stagioni potrebbe valere molto più di quanto è costato ('
             || private.milioni(a.ingaggio_finale) || ').']),
         a.risolta_il + interval '4 minutes'
  from public.under_auctions a
  join public.leagues l on l.id = a.league_id and l.conferenze_stampa
  join public.teams t on t.id = a.vincitore_team_id
  join public.players p on p.id = a.player_id
  left join public.player_instances pi on pi.league_id = a.league_id and pi.player_id = a.player_id
  where a.stato = 'assegnata' and a.risolta_il > v_dal and a.ingaggio_finale is not null
  on conflict (league_id, chiave) do nothing;
  get diagnostics v_post = row_count; v_n := v_n + v_post;

  -- 4. Gli influencer, una volta per giornata giocata.
  for v_g in
    select f.league_id, f.season_id, f.giornata, max(m.simulata_il) as quando
    from public.matches m join public.fixtures f on f.id = m.fixture_id
    join public.leagues l on l.id = f.league_id and l.conferenze_stampa
    where m.simulata_il > v_dal
    group by f.league_id, f.season_id, f.giornata
    having not exists (select 1 from public.social_posts sp where sp.league_id = f.league_id
                        and sp.chiave = 'omino:' || f.season_id || ':' || f.giornata)
  loop
    v_k := v_g.season_id || ':' || v_g.giornata;

    -- L'Ultimo Uomo: la partita con la storia tattica piu' forte (chi vince col pallone agli altri, o chi domina).
    select x.*, case when x.gol_v = x.gol_p then 'pari' when x.poss_v < 0.45 then 'rimessa' else 'dominio' end as storia
      into v_m
    from (
      select m.id, th.nome as casa, ta.nome as ospite, m.gol_home, m.gol_away,
             case when m.gol_home >= m.gol_away then th.nome else ta.nome end as vinc,
             case when m.gol_home >= m.gol_away then ta.nome else th.nome end as perd,
             case when m.gol_home >= m.gol_away then f.home_team_id else f.away_team_id end as vinc_id,
             case when m.gol_home >= m.gol_away then f.away_team_id else f.home_team_id end as perd_id,
             greatest(m.gol_home, m.gol_away) as gol_v, least(m.gol_home, m.gol_away) as gol_p,
             case when m.gol_home >= m.gol_away then m.modulo_home else m.modulo_away end as mod_v,
             (m.stats_squadra -> case when m.gol_home >= m.gol_away then 'home' else 'away' end ->> 'possesso')::numeric as poss_v,
             (m.stats_squadra -> case when m.gol_home >= m.gol_away then 'home' else 'away' end ->> 'tiri')::integer as tiri_v,
             (m.stats_squadra -> case when m.gol_home >= m.gol_away then 'away' else 'home' end ->> 'tiri')::integer as tiri_p,
             (m.stats_squadra -> case when m.gol_home >= m.gol_away then 'home' else 'away' end ->> 'inPorta')::integer as porta_v,
             (m.stats_squadra -> case when m.gol_home >= m.gol_away then 'home' else 'away' end ->> 'passaggiPct')::numeric as pass_v
      from public.matches m join public.fixtures f on f.id = m.fixture_id
      join public.teams th on th.id = f.home_team_id join public.teams ta on ta.id = f.away_team_id
      where f.league_id = v_g.league_id and f.season_id = v_g.season_id and f.giornata = v_g.giornata
        and m.stats_squadra ? 'home'
    ) x
    order by case when x.gol_v > x.gol_p and x.poss_v < 0.45 then (0.5 - x.poss_v) * 200 + (x.gol_v - x.gol_p)
                  else abs(x.poss_v - 0.5) * 100 + abs(x.tiri_v - x.tiri_p) end desc, x.id
    limit 1;
    if found then
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, team2_id, testo, creato_il)
      values (v_g.league_id, 'omino:' || v_k, 'influencer', 'L''Ultimo Uomo', 'ultimouomo', 'ultimouomo', v_m.vinc_id, v_m.perd_id,
        '🧠 ANALISI | ' || v_m.casa || ' ' || v_m.gol_home || '-' || v_m.gol_away || ' ' || v_m.ospite || chr(10) || chr(10) || case v_m.storia
          when 'rimessa' then private.social_giro('om_rimessa:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
            v_m.vinc || ' vince con appena il ' || round(v_m.poss_v * 100) || '% di possesso. Blocco basso, ripartenze e ' || v_m.porta_v
              || ' tiri in porta: il ' || coalesce(v_m.mod_v, 'modulo') || ' ha fatto esattamente quello che doveva. Il possesso non vince le partite.',
            'Partita da manuale del contropiede. ' || v_m.perd || ' tiene il pallone (' || round((1 - v_m.poss_v) * 100) || '%) ma non punge, '
              || v_m.vinc || ' aspetta e colpisce. Cinismo puro.',
            'Il dato che spiega tutto: ' || round(v_m.poss_v * 100) || '% di possesso per ' || v_m.vinc || ', eppure i tre punti sono suoi. Baricentro basso, densità centrale e transizioni verticali: ' || v_m.perd || ' ha girato palla senza mai trovare la profondità.',
            v_m.vinc || ' ha scelto di non avere il pallone, e ha avuto ragione. ' || v_m.perd || ' ha palleggiato al ' || round((1 - v_m.poss_v) * 100) || '% ma sempre davanti al blocco: quando l''ampiezza non genera superiorità, il possesso diventa sterile.',
            'Lezione di difesa posizionale. ' || v_m.vinc || ' concede il campo e si prende gli spazi alle spalle: ' || v_m.porta_v || ' tiri in porta con il ' || round(v_m.poss_v * 100) || '% del pallone. Efficienza prima dell''estetica.',
            'C''è un modo di vincere che non passa dal dominio. ' || v_m.vinc || ' lascia l''iniziativa a ' || v_m.perd || ', accorcia le distanze fra i reparti e riparte in pochi tocchi. Partita preparata benissimo.',
            v_m.perd || ' ha fatto la partita, ' || v_m.vinc || ' ha fatto il risultato. Il ' || coalesce(v_m.mod_v, 'modulo') || ' si è compattato in trenta metri e ha negato ogni linea di passaggio interna.',
            'Possesso ' || round(v_m.poss_v * 100) || '-' || round((1 - v_m.poss_v) * 100) || ' a sfavore, vittoria in tasca. ' || v_m.vinc || ' ha difeso l''area con ordine e attaccato lo spazio con ferocia: un piano gara semplice, eseguito senza sbavature.',
            'Chi ha il pallone non sempre ha il controllo. ' || v_m.vinc || ' ha deciso dove far giocare ' || v_m.perd || ': lontano dalla porta. Poi ha colpito negli spazi che si aprivano.',
            v_m.vinc || ' ha vinto la partita che voleva giocare: campo corto in difesa, campo lungo in attacco. Il ' || round((1 - v_m.poss_v) * 100) || '% di possesso di ' || v_m.perd || ' resta un numero senza conseguenze.'])
          when 'dominio' then private.social_giro('om_dominio:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
            'Dominio totale di ' || v_m.vinc || ': ' || round(v_m.poss_v * 100) || '% di possesso, ' || v_m.tiri_v || ' tiri contro ' || v_m.tiri_p
              || ', ' || round(coalesce(v_m.pass_v, 0) * 100) || '% di passaggi riusciti. Il ' || coalesce(v_m.mod_v, 'modulo') || ' ha tenuto pallone e partita.',
            v_m.vinc || ' ha schiacciato ' || v_m.perd || ' nella sua metà campo. ' || v_m.tiri_v || ' tiri a ' || v_m.tiri_p
              || ': quando il pressing funziona così, il risultato è una conseguenza.',
            'Partita a senso unico. ' || v_m.vinc || ' ha recuperato palla alta, ha occupato i mezzi spazi e ha tirato ' || v_m.tiri_v || ' volte: ' || v_m.perd || ' non è mai uscita dalla pressione.',
            'Il ' || coalesce(v_m.mod_v, 'modulo') || ' di ' || v_m.vinc || ' ha funzionato come un meccanismo: ' || round(coalesce(v_m.pass_v, 0) * 100) || '% di passaggi riusciti, ampiezza garantita dagli esterni e rifinitura costante. ' || v_m.perd || ' ha solo rincorso.',
            v_m.vinc || ' ha controllato tempi e spazi dal primo minuto. Il ' || round(v_m.poss_v * 100) || '% di possesso non è un dato estetico se produce ' || v_m.tiri_v || ' conclusioni: è superiorità costruita.',
            'Riaggressione immediata, linee corte, palla sempre in avanti: ' || v_m.vinc || ' ha tolto a ' || v_m.perd || ' il tempo di pensare. Tiri ' || v_m.tiri_v || '-' || v_m.tiri_p || ', e il risultato poteva essere più largo.',
            'Quando una squadra tira ' || v_m.tiri_v || ' volte e ne concede ' || v_m.tiri_p || ', non c''è molto da interpretare. ' || v_m.vinc || ' ha vinto ogni duello di posizione prima ancora che di palla.',
            v_m.perd || ' non ha mai trovato l''uscita pulita dal basso. Merito di ' || v_m.vinc || ', che ha orientato il pressing sul lato debole e ha giocato tutta la gara nella metà campo avversaria.',
            'La differenza l''ha fatta la struttura. ' || v_m.vinc || ' sempre con un uomo libero fra le linee, ' || v_m.perd || ' sempre in ritardo sulle scalate. ' || round(v_m.poss_v * 100) || '% di possesso e partita mai in discussione.',
            v_m.vinc || ' ha giocato a un ritmo che ' || v_m.perd || ' non poteva reggere. Circolazione rapida, cambi di gioco, ' || v_m.tiri_v || ' tiri: la superiorità tecnica diventata superiorità territoriale.'])
          else private.social_giro('om_pari:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
            'Pareggio bugiardo? Tiri ' || v_m.tiri_v || '-' || v_m.tiri_p || ', possesso ' || round(v_m.poss_v * 100) || '-' || round((1 - v_m.poss_v) * 100)
              || '. Chi ha creato di più non ha trovato la giocata giusta negli ultimi metri.',
            'Due squadre che si annullano. Linee strette, pochi spazi tra le linee, ' || (v_m.tiri_v + v_m.tiri_p) || ' tiri in tutto. Partita a scacchi.',
            'Equilibrio vero fra ' || v_m.casa || ' e ' || v_m.ospite || ': ' || (v_m.tiri_v + v_m.tiri_p) || ' tiri complessivi e nessuna delle due capace di rompere la struttura dell''altra. Il pareggio racconta bene la partita.',
            'Un punto a testa e tanti duelli a metà campo. Possesso ' || round(v_m.poss_v * 100) || '-' || round((1 - v_m.poss_v) * 100) || ', tiri ' || v_m.tiri_v || '-' || v_m.tiri_p || ': è mancato chi saltasse l''uomo per creare superiorità.',
            'Gara bloccata dalle contromosse. Ogni volta che una delle due trovava l''ampiezza, l''altra scivolava bene sul lato palla. Risultato giusto, spettacolo rimandato.',
            v_m.casa || ' e ' || v_m.ospite || ' si sono studiate per novanta minuti. Pressing a intermittenza, baricentri prudenti, ' || (v_m.tiri_v + v_m.tiri_p) || ' tiri: più paura di perdere che voglia di vincere.',
            'Il pareggio nasce dalle scelte: nessuna delle due ha voluto alzare davvero il ritmo. Tiri ' || v_m.tiri_v || '-' || v_m.tiri_p || ', poche occasioni pulite, tanta gestione.',
            'Partita di dettagli che non sono arrivati. Buona occupazione degli spazi da entrambe le parti, ma negli ultimi venti metri è mancata la qualità della rifinitura.',
            'Né ' || v_m.casa || ' né ' || v_m.ospite || ' hanno accettato il rischio. Possesso ' || round(v_m.poss_v * 100) || '-' || round((1 - v_m.poss_v) * 100) || ', squadre lunghe solo nel finale: troppo tardi per cambiare la storia della gara.',
            'Due piani gara che si sono neutralizzati. Chi costruiva dal basso trovava il pressing, chi lanciava lungo trovava i centrali. ' || (v_m.tiri_v + v_m.tiri_p) || ' tiri e un pari inevitabile.']) end,
        v_g.quando + interval '40 minutes')
      on conflict (league_id, chiave) do nothing;
      v_n := v_n + 1;
    end if;

    -- Lele Adani: il giocatore della giornata.
    v_adani := null;
    select p.nome, ms.gol, ms.assist, ms.team_id, ms.player_instance_id,
           case when ms.team_id = f.home_team_id then ta.nome else th.nome end as avv
      into v_s
    from public.match_stats ms
    join public.matches m on m.id = ms.match_id join public.fixtures f on f.id = m.fixture_id
    join public.teams th on th.id = f.home_team_id join public.teams ta on ta.id = f.away_team_id
    join public.player_instances pi on pi.id = ms.player_instance_id join public.players p on p.id = pi.player_id
    where f.league_id = v_g.league_id and f.season_id = v_g.season_id and f.giornata = v_g.giornata
      and ms.gol + ms.assist >= 2
    order by ms.gol * 3 + ms.assist * 2 + ms.tiri_porta * 0.3 + ms.dribbling * 0.1 desc, ms.player_instance_id
    limit 1;
    if found then
      v_tab := case v_s.gol when 0 then '' when 1 then 'un gol' when 2 then 'una doppietta' when 3 then 'una tripletta' else v_s.gol || ' gol' end
        || case when v_s.gol > 0 and v_s.assist > 0 then ' e ' else '' end
        || case v_s.assist when 0 then '' when 1 then 'un assist' else v_s.assist || ' assist' end;
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, player_instance_id, testo, creato_il)
      values (v_g.league_id, 'adami:' || v_k, 'influencer', 'Lele Adani', 'leleadani', 'leleadani', v_s.team_id, v_s.player_instance_id,
        private.social_giro('la:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
          'Ragazzi, ' || v_s.nome || '! ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || ' contro ' || v_s.avv || '. Questo è calcio, questa è poesia, questa è libertà di interpretare il ruolo! 🎙️',
          'Io mi alzo in piedi per ' || v_s.nome || '. ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || ': non gioca a calcio, lo racconta. Chi non si emoziona così ha sbagliato sport.',
          v_s.nome || ' è un giocatore che ti riconcilia col pallone. Contro ' || v_s.avv || ' ha fatto ' || v_tab
            || ', ma soprattutto ha fatto innamorare. Il calcio è dei romantici! ❤️',
            'Signori, ' || v_s.nome || '! ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || ' contro ' || v_s.avv || '. Questo ragazzo gioca col cuore in mano e con la testa alta. Il calcio è questo, il resto è rumore! 🎙️',
            v_s.nome || ' oggi ha giocato a pallone come si gioca per strada: senza paura. ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || '. Io queste cose le sento sulla pelle, ragazzi.',
            'Fermatevi un attimo e guardate ' || v_s.nome || '. ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || ' contro ' || v_s.avv || ', ma è il COME che conta: la scelta, il tempo, il coraggio. Garra e qualità!',
            'Lo dico da settimane: ' || v_s.nome || ' ha il calcio dentro. ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || ' e una partita da leader tecnico ed emotivo. Chi lo critica non guarda le partite.',
            initcap(left(v_tab, 1)) || substr(v_tab, 2) || ' per ' || v_s.nome || '. Ma i numeri sono la superficie: sotto c''è un giocatore che pensa prima degli altri. Questa è cultura calcistica, signori! ❤️',
            'Ragazzi, che partita di ' || v_s.nome || ' contro ' || v_s.avv || '! ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || '. Quando il talento incontra la generosità nasce la bellezza. Grazie, davvero.',
            v_s.nome || ' non ha giocato una partita, ha fatto una dichiarazione d''amore al pallone. ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || '. Il calcio è del popolo e lui glielo ha restituito! 🎙️',
            'C''è chi gioca per il tabellino e chi gioca per la gente. ' || v_s.nome || ' oggi ha fatto tutte e due le cose: ' || v_tab || ' contro ' || v_s.avv || '. Applausi a scena aperta.',
            'Io l''ho visto piccolo così il talento di ' || v_s.nome || ', e oggi è esploso. ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || '. Non chiamatela giornata di grazia: si chiama lavoro, si chiama passione.']),
        v_g.quando + interval '65 minutes')
      on conflict (league_id, chiave) do nothing
      returning id into v_adani;
      v_n := v_n + 1;
    end if;

    -- Antonio Cassano: risponde ad Adani sul giocatore della giornata (e a volte Lele gli ribatte), poi
    -- attacca il flop della giornata. Scrive come parla: accenti mancanti, "a" per "ha", "ke".
    if v_adani is not null then
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, player_instance_id, in_risposta_a, testo, creato_il)
      values (v_g.league_id, 'cassano-adani:' || v_k, 'influencer', 'Antonio Cassano', 'antoniocassano', 'antoniocassano', v_s.team_id, v_s.player_instance_id, v_adani,
        private.social_giro('ca:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
          'Lele ma ke stai dicendo?? ' || v_s.nome || ' a fatto ' || v_tab || ' contro ' || v_s.avv || ', e allora? Contro quelli segnava pure mio zio. Poesia... ma quale poesia 🙄',
          'Lele tu ti innamori di tutti. ' || v_s.nome || ' e un buon giocatore e basta. I fenomeni sono un altra cosa, io lo so perche lo ero.',
          'Ma basta Lele!! Ogni settimana un nuovo fenomeno. ' || v_s.nome || ' fra un mese non se lo ricorda nessuno, segnatelo.',
          'Ok Lele stavolta ai ragione te, ' || v_s.nome || ' oggi a giocato bene. Ma non ti ci abituare 😂',
            'Lele calmati. ' || v_s.nome || ' a fatto ' || v_tab || ', bravo, ma la poesia lasciala ai poeti. Io ste cose le facevo col piede debole.',
            'Lele ogni volta ke uno fa ' || v_tab || ' tu piangi. Contro ' || v_s.avv || ' pero, mica contro il Real. Aspettiamo le partite vere.',
            'Ma quale liberta di interpretare il ruolo Lele!! ' || v_s.nome || ' a fatto il suo, punto. Il calcio e semplice, siete voi ke lo complicate.',
            'Lele io ' || v_s.nome || ' lo voglio vedere quando la partita conta. Oggi troppo facile, ' || v_s.avv || ' non difendeva neanke.',
            'Te lo dico da amico Lele: ' || v_s.nome || ' e forte, ma tu lo fai sembrare Maradona. Di Maradona ce ne uno solo. E poi ci sono io 😂',
            'Stavolta non ti dico niente Lele, ' || v_s.nome || ' mi e piaciuto. ' || initcap(left(v_tab, 1)) || substr(v_tab, 2) || ', giocate da giocatore vero. Segnatevi la data.',
            'Lele sei peggio di un tifoso. ' || v_s.nome || ' buona partita e basta, fra tre giornate ne esalti un altro e di lui ti scordi.',
            'Lele ma tu le partite le guardi o le sogni? ' || v_s.nome || ' a fatto ' || v_tab || ' e va bene, ma a sbagliato pure tante cose ke tu non dici mai.']),
        v_g.quando + interval '82 minutes')
      on conflict (league_id, chiave) do nothing
      returning id into v_cassano;
      v_n := v_n + 1;
      if v_cassano is not null and abs(hashtext('ac' || v_k)) % 2 = 0 then
        insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, player_instance_id, in_risposta_a, testo, creato_il)
        values (v_g.league_id, 'adani-cassano:' || v_k, 'influencer', 'Lele Adani', 'leleadani', 'leleadani', v_s.team_id, v_s.player_instance_id, v_cassano,
          private.social_giro('ac:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
            'Antonio, tu guardi il tabellino ma non vedi il gesto. ' || v_s.nome || ' interpreta il ruolo con una libertà che oggi non ha nessuno.',
            'Antonio ti voglio bene, ma il calcio non è solo talento: è lettura, è sacrificio, è cultura. E ' || v_s.nome || ' ce l''ha.',
            'Antonio, lo dico con affetto: se non ti emoziona ' || v_s.nome || ', il problema non è lui. 🎙️',
            'Antonio, il talento tu lo conosci meglio di tutti. Proprio per questo dovresti riconoscerlo in ' || v_s.nome || '. Guarda la partita, non il risultato.',
            'Antonio, io non mi innamoro di tutti: mi innamoro del calcio. E oggi il calcio aveva la faccia di ' || v_s.nome || '.',
            'Antonio caro, ' || v_s.nome || ' fa cose semplici in modo difficile da imitare. Questa è la differenza fra giocare e interpretare.',
            'Antonio, la storia la scrive chi ha coraggio. ' || v_s.nome || ' oggi ne ha avuto. Tu ne avevi tanto, ricordatelo. 🎙️',
            'Antonio, ne riparliamo a fine stagione. Io su ' || v_s.nome || ' ci metto la faccia, come sempre.',
            'Antonio, il calcio è emozione prima che giudizio. Se guardi ' || v_s.nome || ' col cronometro in mano ti perdi la partita.']),
          v_g.quando + interval '96 minutes')
        on conflict (league_id, chiave) do nothing;
        v_n := v_n + 1;
      end if;
    end if;

    -- Il flop: chi ha tirato tanto senza segnare, o ha regalato piu' palloni.
    select p.nome, ms.tiri, ms.passaggi_tentati - ms.passaggi_riusciti as persi, ms.team_id, ms.player_instance_id,
           case when ms.team_id = f.home_team_id then ta.nome else th.nome end as avv
      into v_f
    from public.match_stats ms
    join public.matches m on m.id = ms.match_id join public.fixtures f on f.id = m.fixture_id
    join public.teams th on th.id = f.home_team_id join public.teams ta on ta.id = f.away_team_id
    join public.player_instances pi on pi.id = ms.player_instance_id join public.players p on p.id = pi.player_id
    where f.league_id = v_g.league_id and f.season_id = v_g.season_id and f.giornata = v_g.giornata
      and ms.gol = 0 and ms.assist = 0 and (ms.tiri >= 4 or ms.passaggi_tentati - ms.passaggi_riusciti >= 12)
    order by greatest(ms.tiri * 3, ms.passaggi_tentati - ms.passaggi_riusciti) desc, ms.player_instance_id
    limit 1;
    if found then
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, player_instance_id, testo, creato_il)
      values (v_g.league_id, 'cassano:' || v_k, 'influencer', 'Antonio Cassano', 'antoniocassano', 'antoniocassano', v_f.team_id, v_f.player_instance_id,
        case when v_f.tiri * 3 >= v_f.persi then private.social_giro('cf_tiri:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
          v_f.nome || ' a tirato ' || v_f.tiri || ' volte contro ' || v_f.avv || ' e non a fatto neanke un gol. Uno cosi nella mia squadra non giocava neanke in porta. Scarso.',
          'Ma ' || v_f.nome || ' ki lo a messo in campo?? ' || v_f.tiri || ' tiri e zero gol. Io alla sua eta ne facevo tre a partita e non mi allenavo neanke 😂',
          'Ve lo dico io ke di calcio ci capisco: ' || v_f.nome || ' e un giocatore normalissimo. Oggi ' || v_f.tiri || ' tiri buttati via. NORMALE.',
            v_f.nome || ' oggi ' || v_f.tiri || ' tiri e la porta non la vista mai. Ma tirare in porta e la prima cosa ke ti insegnano da bambino.',
            'Io non ce lo con ' || v_f.nome || ', ce lo con ki gli fa tirare ' || v_f.tiri || ' volte. Dategli un compagno libero e ditegli di passarla.',
            v_f.tiri || ' tiri zero gol contro ' || v_f.avv || '. ' || v_f.nome || ' se continua cosi il pallone glielo devono nascondere 😂',
            'Ragazzi ' || v_f.nome || ' a tirato ' || v_f.tiri || ' volte. Il portiere di ' || v_f.avv || ' stasera a cena non a neanke fame, non a fatto niente.',
            'Ve lo ripeto da anni: il gol o ce lai o non ce lai. ' || v_f.nome || ' oggi ' || v_f.tiri || ' occasioni e niente. Non ce la.',
            v_f.nome || ' tira tira tira. ' || v_f.tiri || ' volte. A un certo punto uno si deve fare una domanda e darsi una risposta.',
            'Con ' || v_f.tiri || ' tiri io facevo tripletta e uscivo al sessantesimo. ' || v_f.nome || ' invece zero. Il calcio non e per tutti.'])
        else private.social_giro('cf_pass:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
          v_f.nome || ' a sbagliato ' || v_f.persi || ' passaggi. ' || v_f.persi || '!!! Ma come si fa, il pallone basta darlo al compagno vicino.',
          'Stasera ' || v_f.nome || ' sembrava ke giocava per ' || v_f.avv || '. ' || v_f.persi || ' palloni regalati. Io lo mandavo in tribuna e basta.',
          'Ki allena ' || v_f.nome || ' dovrebbe fargli vedere la partita di oggi. ' || v_f.persi || ' passaggi sbagliati, roba da oratorio.',
            v_f.persi || ' passaggi sbagliati. ' || v_f.nome || ' oggi a fatto piu assist a ' || v_f.avv || ' ke ai suoi compagni 😂',
            'Ma ' || v_f.nome || ' la maglia dei compagni la vede di ke colore? ' || v_f.persi || ' palloni persi, roba ke non si puo guardare.',
            'Io a ' || v_f.nome || ' gli voglio pure bene, ma ' || v_f.persi || ' passaggi sbagliati sono troppi anke per uno scarso.',
            v_f.nome || ' contro ' || v_f.avv || ': ' || v_f.persi || ' palloni buttati. Il passaggio corto, ragazzi, il passaggio corto. Non serve la laurea.',
            'Ki sbaglia ' || v_f.persi || ' passaggi in una partita deve stare zitto e allenarsi. ' || v_f.nome || ' domani mattina al campo alle sette.',
            'Ogni pallone ke toccava ' || v_f.nome || ' finiva a quelli di ' || v_f.avv || '. ' || v_f.persi || ' volte. Io mi sarei sostituito da solo.',
            'Dico solo un numero: ' || v_f.persi || '. Sono i passaggi sbagliati da ' || v_f.nome || '. Poi dicono ke sono cattivo io.']) end,
        v_g.quando + interval '75 minutes')
      on conflict (league_id, chiave) do nothing;
      v_n := v_n + 1;
    end if;

    -- Calciatori Brutti: la batosta della giornata (almeno 3 gol di scarto), e un tifoso che non la prende bene.
    select m.id, case when m.gol_home > m.gol_away then ta.nome else th.nome end as perd,
           case when m.gol_home > m.gol_away then th.nome else ta.nome end as vinc,
           case when m.gol_home > m.gol_away then f.away_team_id else f.home_team_id end as perd_id,
           case when m.gol_home > m.gol_away then f.home_team_id else f.away_team_id end as vinc_id,
           greatest(m.gol_home, m.gol_away) as presi, least(m.gol_home, m.gol_away) as fatti
      into v_m
    from public.matches m join public.fixtures f on f.id = m.fixture_id
    join public.teams th on th.id = f.home_team_id join public.teams ta on ta.id = f.away_team_id
    where f.league_id = v_g.league_id and f.season_id = v_g.season_id and f.giornata = v_g.giornata
      and abs(m.gol_home - m.gol_away) >= 3
    order by abs(m.gol_home - m.gol_away) desc, greatest(m.gol_home, m.gol_away) desc, m.id
    limit 1;
    if found then
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, profilo, team_id, team2_id, testo, creato_il)
      values (v_g.league_id, 'bruttini:' || v_k, 'influencer', 'Calciatori Brutti', 'calciatoribrutti', 'calciatoribrutti', v_m.perd_id, v_m.vinc_id,
        private.social_giro('cb:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array[
          '📸 La difesa di ' || v_m.perd || ' stasera: 🚪🚪🚪 ' || v_m.presi || ' gol presi da ' || v_m.vinc || '. Qualcuno avvisi il mister.',
          '📸 ' || v_m.perd || ' ha provato una nuova tattica: lasciar passare tutti. ' || v_m.vinc || ' ringrazia e ne fa ' || v_m.presi || '.',
          '📸 Ultime notizie: la retroguardia di ' || v_m.perd || ' è ancora in cerca del pallone. ' || v_m.vinc || ' ' || v_m.presi || '-' || v_m.fatti || '.',
          '📸 ' || v_m.presi || ' gol presi. Il portiere di ' || v_m.perd || ' a fine partita ha chiesto il rimborso del biglietto.',
            '📸 ' || v_m.perd || ' oggi in versione casello autostradale: ' || v_m.vinc || ' passa ' || v_m.presi || ' volte senza pagare.',
            '📸 Il piano gara di ' || v_m.perd || ' prevedeva di prenderne meno di ' || v_m.presi || '. Non è andata.',
            '📸 Avvistati i difensori di ' || v_m.perd || ' al bar dello stadio dal ventesimo minuto. ' || v_m.vinc || ' ne approfitta: ' || v_m.presi || '-' || v_m.fatti || '.',
            '📸 ' || v_m.vinc || ' ' || v_m.presi || ', ' || v_m.perd || ' ' || v_m.fatti || '. Il tabellone a un certo punto ha chiesto di smettere.',
            '📸 Comunicato di ' || v_m.perd || ': «La partita di oggi non è mai esistita». ' || v_m.presi || ' gol presi, ma non è mai esistita.',
            '📸 Il mister di ' || v_m.perd || ' aveva chiesto equilibrio. I suoi hanno capito «tutti fermi». ' || v_m.presi || ' gol di ' || v_m.vinc || '.',
            '📸 ' || v_m.presi || ' gol subiti. Il pullman di ' || v_m.perd || ' era parcheggiato, ma nel parcheggio sbagliato.',
            '📸 A ' || v_m.perd || ' servono rinforzi in difesa. Tipo undici. ' || v_m.vinc || ' passeggia ' || v_m.presi || '-' || v_m.fatti || '.']),
        v_g.quando + interval '90 minutes')
      on conflict (league_id, chiave) do nothing
      returning id into v_post;
      v_n := v_n + 1;
      if v_post is not null then
        insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, autore_handle, team_id, in_risposta_a, testo, creato_il)
        values (v_g.league_id, 'bruttini-tifoso:' || v_k, 'tifosi',
                (private.tifoso_finto('cbt' || v_k, v_m.perd)).nome, (private.tifoso_finto('cbt' || v_k, v_m.perd)).handle, v_m.perd_id, v_post,
                private.social_giro('cbt:' || v_g.league_id || ':' || v_g.season_id, v_g.giornata, array['ridete ridete, a fine anno vediamo 😤', 'non fa ridere. non oggi.', 'ok questa fa male ma è vera 💀', 'bloccato. bloccati tutti.',
            'facile fare i simpatici da casa',
            'vi aspetto al ritorno 😤',
            'ho spento il telefono al terzo gol',
            'almeno abbiamo fatto ridere qualcuno',
            'segnalato.',
            'era una strategia. non chiedetemi quale.']),
                v_g.quando + interval '97 minutes')
        on conflict (league_id, chiave) do nothing;
      end if;
    end if;

    -- Giuseppe Pastore: le curiosita' della giornata.
    v_n := v_n + private.stampa_pastore(v_g.league_id, v_g.season_id, v_g.giornata, v_g.quando);
  end loop;

  return v_n;
end;
$function$;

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
      if v_player.eta_corrente <= 26 then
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
        if v_player.eta_corrente <= 31 then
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
      if v_delta > 0 and v_player.eta_corrente > 26 then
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
      if v_player.eta_corrente <= 26 then
        -- Chi non e' in nessuna rosa: niente minuti ne' Training (f = 0,6 x 0,85).
        v_delta := private.crescita_annua_giovane(v_player.player_id, v_player.eta_corrente, v_player.overall_corrente, v_player.potential) * 0.51 * (0.8 + random() * 0.4) / v_giornate;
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

CREATE OR REPLACE FUNCTION public.offri_rinnovo(p_instance_id bigint, p_ingaggio bigint, p_durata smallint, p_minutaggio text DEFAULT NULL::text, p_opzione text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_inst public.player_instances;
  v_league public.leagues;
  v_team public.teams;
  v_player public.players;
  v_proposta record;
  v_posizione smallint;
  v_tolleranza numeric;
  v_soglia numeric;
  v_valore numeric;
  v_rapporto numeric;
  v_scadenza smallint;
  v_tentativi smallint;
  v_gradino text;
  v_media numeric;
  v_rifiuto text;
  v_richiesta bigint;
  v_richiesto text;
  v_pluri boolean;
  v_molt numeric;
  v_fine integer;
  v_s integer;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Devi accedere prima di trattare un rinnovo.';
  end if;
  if p_ingaggio < 500000 then
    raise exception using errcode = '22023', message = 'L''ingaggio minimo è 0,5 M€.';
  end if;
  if p_ingaggio > private.ingaggio_massimo() then
    raise exception using errcode = '22023',
      message = 'L''ingaggio massimo è ' || replace(round(private.ingaggio_massimo() / 1000000.0, 1)::text, '.', ',') || ' M€.';
  end if;
  if p_durata is null or p_durata not between 1 and 3 then
    raise exception using errcode = '22023', message = 'Il contratto dura da 1 a 3 stagioni.';
  end if;
  if p_opzione is not null and p_opzione not in ('squadra', 'giocatore') then
    raise exception using errcode = '22023', message = 'Opzione non valida.';
  end if;
  if p_minutaggio is not null and p_minutaggio not in ('titolare', 'turnover', 'sporadico', 'promessa') then
    raise exception using errcode = '22023', message = 'Minutaggio non valido.';
  end if;

  select * into v_inst from public.player_instances where id = p_instance_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Giocatore non trovato.';
  end if;

  select * into v_team from public.teams
  where id = v_inst.team_id and league_id = v_inst.league_id and user_id = v_user_id and attiva;
  if not found then
    raise exception using errcode = '42501', message = 'Questo giocatore non è nella tua rosa.';
  end if;

  select * into v_league from public.leagues where id = v_inst.league_id;
  if v_league.stato <> 'stagione' then
    raise exception using errcode = '55000', message = 'I rinnovi si trattano solo a stagione avviata.';
  end if;

  -- Contratti pluriennali (diario Season 3 §12): 1-3 stagioni + opzione, solo nell'ultima stagione del contratto.
  v_pluri := private.pluriennali_attivi(v_league.id);
  if not v_pluri and (p_durata <> 1 or p_opzione is not null) then
    raise exception using errcode = '22023',
      message = 'In questa stagione i contratti durano un anno: il rinnovo estende di una stagione.';
  end if;
  if v_pluri and v_inst.opzione_contratto = 'squadra' then
    raise exception using errcode = '55000',
      message = 'Ha un''opzione a favore della squadra: prima decidi se esercitarla o rinunciarci.';
  end if;
  if v_pluri and v_inst.opzione_contratto = 'giocatore' then
    raise exception using errcode = '55000',
      message = 'Ha un''opzione a suo favore: a fine stagione decide lui se restare un altro anno.';
  end if;
  if v_pluri and v_inst.contratto_scadenza > v_league.stagione_corrente then
    raise exception using errcode = '55000',
      message = 'Ha un contratto fino alla stagione ' || v_inst.contratto_scadenza || ': si rinnova nella sua ultima stagione.';
  end if;
  if v_inst.ritirato or v_inst.ritiro_annunciato then
    raise exception using errcode = '55000', message = 'Ha già annunciato il ritiro: non rinnoverà il contratto.';
  end if;
  if v_league.tattiche_attive and v_inst.richiesta_cessione_stagione is not null then
    raise exception using errcode = '55000', message = 'Ha chiesto la cessione: non rinnoverà il contratto.';
  end if;
  if v_inst.rinnovo_stagione is not null and v_inst.rinnovo_stagione = v_league.stagione_corrente then
    raise exception using errcode = '55000',
      message = 'Ha già rinnovato in questa stagione: se ne riparla dalla prossima.';
  end if;
  if v_inst.rinnovo_tentativi >= 3 then
    raise exception using errcode = '55000',
      message = 'Ha chiuso la trattativa: andrà a scadenza e lascerà la squadra.';
  end if;

  select * into v_player from public.players where id = v_inst.player_id;
  v_player.potential := private.potenziale(v_inst.league_id, v_player.id);   -- il potenziale di questa lega (16/12/2026)
  select * into v_proposta
  from private.rinnovo_proposta(
    v_inst.id, v_inst.overall_corrente, v_inst.eta_corrente, v_inst.ingaggio,
    v_player.mentalita_bandiera, v_player.mentalita_economia
  );

  -- Il gradino: quello offerto, o (senza sceglierlo) quello che ha gia'. Un
  -- gradino non alla sua altezza lo rifiuta senza consumare un tentativo.
  v_richiesta := v_proposta.richiesta;
  if v_league.tattiche_attive then
    v_richiesto := private.gradino_richiesto_istanza(v_inst.id);
    v_gradino := coalesce(p_minutaggio, private.gradino_effettivo(v_inst.id));
    if p_minutaggio is not null then
      select avg(x.overall_corrente) into v_media
      from public.player_instances x where x.team_id = v_inst.team_id and not x.ritirato;
      v_rifiuto := private.gradino_rifiutato(p_minutaggio, v_richiesto, v_inst.eta_corrente, v_inst.overall_corrente, v_media);
      if v_rifiuto is not null then
        return jsonb_build_object(
          'esito', 'gradino_rifiutato',
          'tentativi_usati', v_inst.rinnovo_tentativi,
          'tentativi_totali', 3,
          'messaggio', case
            when p_minutaggio = 'promessa' and v_inst.eta_corrente >= 21 then 'Mister, non sono più un ragazzino.'
            else 'Con tutto il rispetto, mister: non sono venuto qui per fare panchina.' end,
          'motivo', v_rifiuto
        );
      end if;
    end if;
    v_richiesta := private.richiesta_per_gradino(v_proposta.richiesta, v_gradino, v_richiesto);
  end if;

  -- Durata e opzione spostano la richiesta (private.moltiplicatore_durata). Chi e' molto scontento firma solo per un
  -- anno: la proposta lunga la rifiuta senza consumare un tentativo, come un gradino fuori misura.
  if v_pluri then
    if v_inst.morale < 30 and (p_durata > 1 or p_opzione is not null) then
      return jsonb_build_object(
        'esito', 'durata_rifiutata',
        'tentativi_usati', v_inst.rinnovo_tentativi,
        'tentativi_totali', 3,
        'messaggio', 'Mister, come sto adesso non mi lego per più di un anno.',
        'motivo', 'Con il morale sotto 30 firma solo per una stagione, senza opzione.'
      );
    end if;
    v_molt := private.moltiplicatore_durata(v_inst.eta_corrente, v_inst.overall_corrente, v_player.potential,
                                            v_inst.morale, p_durata, p_opzione);
    v_richiesta := least(private.ingaggio_massimo(), greatest(500000, round(v_richiesta * v_molt / 100000) * 100000))::bigint;
  end if;

  select coalesce(st.posizione, 1) into v_posizione
  from public.seasons se
  join public.standings st on st.season_id = se.id and st.team_id = v_inst.team_id
  where se.league_id = v_inst.league_id and se.numero = v_league.stagione_corrente;

  v_tolleranza := private.tolleranza_trattativa(
    v_inst.morale, v_player.mentalita_bandiera, v_player.mentalita_economia, v_player.mentalita_vittorie, v_inst.team_id
  );
  v_soglia := v_richiesta * (1 - v_tolleranza);
  -- Chi cresce ancora (fino a 23 anni, almeno 3 punti di margine) non scende mai sotto quanto prende gia', e il
  -- sovrapprezzo per gli anni in piu' si conta su quella cifra (9/11/2026, decisione del committente).
  if v_inst.eta_corrente <= 23 and coalesce(v_player.potential, v_inst.overall_corrente) - v_inst.overall_corrente >= 3 then
    v_soglia := least(v_richiesta, greatest(v_soglia, v_inst.ingaggio * coalesce(v_molt, 1)));
  end if;

  v_valore := p_ingaggio;
  v_rapporto := v_valore / greatest(1, v_soglia);

  if v_rapporto >= 1 then
    -- Le due verifiche sono sotto lo stesso lock di squadra: due rinnovi
    -- contemporanei non possono consumare la medesima capienza.
    perform 1 from public.teams where id = v_team.id for update;
    perform private.verifica_capienza(
      v_team.id, p_ingaggio - v_inst.ingaggio, v_league.stagione_corrente
    );
    -- Ogni stagione coperta dal nuovo contratto, compresa quella dell'opzione del giocatore (puo' esercitarla lui).
    -- L'opzione della squadra si verifica quando la squadra la esercita.
    v_fine := v_league.stagione_corrente + case when v_pluri then p_durata + case when p_opzione = 'giocatore' then 1 else 0 end
                                                 else 1 end;
    for v_s in (v_league.stagione_corrente + 1)..v_fine loop
      perform private.verifica_capienza(
        v_team.id,
        p_ingaggio - case when v_inst.contratto_scadenza >= v_s then v_inst.ingaggio else 0 end,
        v_s::smallint
      );
    end loop;

    v_scadenza := case when v_pluri then (v_league.stagione_corrente + p_durata)::smallint
                       else greatest(v_inst.contratto_scadenza, (v_league.stagione_corrente + 1)::smallint) end;
    update public.player_instances
    set ingaggio = p_ingaggio,
        contratto_scadenza = v_scadenza,
        rinnovo_tentativi = 0,
        rinnovo_stagione = v_league.stagione_corrente,
        opzione_contratto = case when v_pluri then p_opzione else opzione_contratto end,
        -- Il gradino trattato diventa parte del contratto; senza sceglierlo
        -- resta com'era (anche automatico).
        minutaggio_promesso = case when v_league.tattiche_attive and p_minutaggio is not null
                                   then p_minutaggio else minutaggio_promesso end,
        richiamo_stagione = case when v_league.tattiche_attive and p_minutaggio is not null
                                 then null else richiamo_stagione end,
        richiamo_giornata = case when v_league.tattiche_attive and p_minutaggio is not null
                                 then null else richiamo_giornata end
    where id = v_inst.id;
    perform private.spinta_morale_rinnovo(v_inst.id);

    insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
    values (
      v_inst.league_id, v_team.id, 'rinnovo_in_stagione',
      coalesce(nullif(v_inst.ingaggio - p_ingaggio, 0), 1),
      'Rinnovo: ' || coalesce(v_player.nome, 'giocatore') || ' — '
        || round(p_ingaggio / 1000000.0, 1) || ' M€ fino alla stagione ' || v_scadenza
        || case p_opzione when 'squadra' then ' (+1 opzione squadra)' when 'giocatore' then ' (+1 opzione giocatore)' else '' end,
      0
    );

    insert into private.registro_trattative (league_id, team_id, tipo, player_id, player_instance_id, offerta, richiesta, soglia,
      tolleranza, morale, durata, opzione, gradino, esito)
    values (v_inst.league_id, v_team.id, 'rinnovo', v_inst.player_id, v_inst.id, p_ingaggio, v_richiesta, round(v_soglia),
      v_tolleranza, v_inst.morale, p_durata, p_opzione, v_gradino, 'accettato');
    return jsonb_build_object(
      'esito', 'accettato',
      'ingaggio', p_ingaggio,
      'durata', p_durata,
      'opzione', p_opzione,
      'contratto_scadenza', v_scadenza,
      'tentativi_usati', 0,
      'minutaggio', v_gradino,
      'messaggio', 'Ci sto, mister. Grazie della fiducia.'
    );
  end if;

  v_tentativi := (v_inst.rinnovo_tentativi + 1)::smallint;
  update public.player_instances set rinnovo_tentativi = v_tentativi where id = v_inst.id;
  insert into private.registro_trattative (league_id, team_id, tipo, player_id, player_instance_id, offerta, richiesta, soglia,
    tolleranza, morale, durata, opzione, gradino, esito)
  values (v_inst.league_id, v_team.id, 'rinnovo', v_inst.player_id, v_inst.id, p_ingaggio, v_richiesta, round(v_soglia),
    v_tolleranza, v_inst.morale, p_durata, p_opzione, v_gradino, case when v_tentativi >= 3 then 'chiusa' else 'rifiutato' end);

  return jsonb_build_object(
    'esito', case when v_tentativi >= 3 then 'chiusa' else 'rifiutato' end,
    'tentativi_usati', v_tentativi,
    'tentativi_totali', 3,
    'messaggio', case
      when v_tentativi >= 3 then 'Basta così, mister. Andrò a scadenza.'
      when v_rapporto >= 0.95 then 'Ci siamo quasi, ma non ancora.'
      when v_rapporto >= 0.85 then 'È troppo poco per quello che valgo.'
      else 'Non se ne parla nemmeno, mister.'
    end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.proposta_rinnovo(p_instance_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_inst public.player_instances;
  v_league public.leagues;
  v_player public.players;
  v_proposta record;
  v_media numeric;
  v_gradini jsonb := '[]'::jsonb;
  v_g text;
  v_richiesto text;
  v_pluri boolean;
  v_molt jsonb := '[]'::jsonb;
  v_d integer;
  v_o text;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Devi accedere prima di trattare un rinnovo.';
  end if;

  select * into v_inst from public.player_instances where id = p_instance_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Giocatore non trovato.';
  end if;

  if not exists (
    select 1 from public.teams
    where id = v_inst.team_id and league_id = v_inst.league_id and user_id = v_user_id
  ) then
    raise exception using errcode = '42501', message = 'Questo giocatore non e'' nella tua rosa.';
  end if;

  select * into v_league from public.leagues where id = v_inst.league_id;
  if v_league.stato <> 'stagione' then
    raise exception using errcode = '55000', message = 'I rinnovi si trattano solo a stagione avviata.';
  end if;
  if v_inst.ritirato or v_inst.ritiro_annunciato then
    raise exception using errcode = '55000', message = 'Ha gia'' annunciato il ritiro: non rinnovera'' il contratto.';
  end if;
  if v_league.tattiche_attive and v_inst.richiesta_cessione_stagione is not null then
    raise exception using errcode = '55000', message = 'Ha chiesto la cessione: non rinnovera'' il contratto.';
  end if;

  select * into v_player from public.players where id = v_inst.player_id;
  v_player.potential := private.potenziale(v_inst.league_id, v_player.id);   -- il potenziale di questa lega (16/12/2026)
  select * into v_proposta
  from private.rinnovo_proposta(
    v_inst.id, v_inst.overall_corrente, v_inst.eta_corrente, v_inst.ingaggio,
    v_player.mentalita_bandiera, v_player.mentalita_economia
  );

  if v_league.tattiche_attive then
    select avg(x.overall_corrente) into v_media
    from public.player_instances x where x.team_id = v_inst.team_id and not x.ritirato;
    v_richiesto := private.gradino_richiesto_istanza(v_inst.id);
    foreach v_g in array array['titolare', 'turnover', 'sporadico', 'promessa'] loop
      v_gradini := v_gradini || jsonb_build_object(
        'chiave', v_g,
        'richiesta', private.richiesta_per_gradino(v_proposta.richiesta, v_g, v_richiesto),
        'rifiuto', private.gradino_rifiutato(v_g, v_richiesto, v_inst.eta_corrente, v_inst.overall_corrente, v_media)
      );
    end loop;
  end if;

  -- Contratti pluriennali: moltiplicatore della richiesta per ogni durata e opzione (l'app lo applica al gradino scelto).
  v_pluri := private.pluriennali_attivi(v_league.id);
  if v_pluri then
    foreach v_o in array array['', 'squadra', 'giocatore'] loop
      for v_d in 1..3 loop
        v_molt := v_molt || jsonb_build_object(
          'durata', v_d, 'opzione', nullif(v_o, ''),
          'moltiplicatore', private.moltiplicatore_durata(v_inst.eta_corrente, v_inst.overall_corrente, v_player.potential,
                                                          v_inst.morale, v_d::smallint, nullif(v_o, '')));
      end loop;
    end loop;
  end if;

  return jsonb_build_object(
    'player_instance_id', v_inst.id,
    'ingaggio_attuale', v_inst.ingaggio,
    'scadenza_attuale', v_inst.contratto_scadenza,
    'stagione_corrente', v_league.stagione_corrente,
    'richiesta', v_proposta.richiesta,
    'durata', v_proposta.durata,
    'nuova_scadenza', greatest(v_inst.contratto_scadenza, (v_league.stagione_corrente + v_proposta.durata)::smallint),
    'tentativi_usati', v_inst.rinnovo_tentativi,
    'tentativi_totali', 3,
    'trattativa_chiusa', v_inst.rinnovo_tentativi >= 3,
    'gia_rinnovato', v_inst.rinnovo_stagione is not null and v_inst.rinnovo_stagione = v_league.stagione_corrente,
    'morale', v_inst.morale,
    'mentalita', jsonb_build_object(
      'bandiera', v_player.mentalita_bandiera,
      'economia', v_player.mentalita_economia,
      'vittorie', v_player.mentalita_vittorie
    ),
    -- Minutaggio (docs/decisioni-minutaggio.md): vuoto nelle leghe senza tattiche.
    'gradino_attuale', case when v_league.tattiche_attive then private.gradino_effettivo(v_inst.id) end,
    'gradino_richiesto', v_richiesto,
    'gradino_trattato', v_inst.minutaggio_promesso is not null,
    'gradini', case when v_league.tattiche_attive then v_gradini end,
    'pluriennali', v_pluri,
    'ultima_stagione', v_inst.contratto_scadenza <= v_league.stagione_corrente,
    'opzione', v_inst.opzione_contratto,
    'solo_un_anno', v_pluri and v_inst.morale < 30,
    'moltiplicatori', case when v_pluri then v_molt end,
    'ingaggio_massimo', private.ingaggio_massimo()
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.fascia_potenziale_giocatori(p_player_ids bigint[], p_team_id bigint)
 RETURNS TABLE(player_id bigint, potenziale_min smallint, potenziale_max smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_league_id bigint;
  v_ampiezza smallint;
begin
  select league_id into v_league_id from public.teams where id = p_team_id;
  if v_league_id is null or not (select private.e_membro(v_league_id)) then
    raise exception using errcode = '42501', message = 'Non fai parte di questa lega.';
  end if;

  select (private.effetti_ramo('vivaio', coalesce(r.livello_vivaio, 0)::smallint)->>'ampiezza_range')::smallint
  into v_ampiezza
  from public.team_risorse r where r.team_id = p_team_id;
  v_ampiezza := coalesce(v_ampiezza, 15);

  return query
  select p.id, f[1], f[2]
  from public.players p
  cross join lateral (select private.fascia_potenziale(p.id, private.potenziale(v_league_id, p.id), v_ampiezza) as f) x
  where p.id = any(p_player_ids);
end;
$function$;

revoke select on public.players from anon, authenticated;
grant select (id, fc_id, nome, nazionalita, club, campionato, foto_url, overall, eta, data_nascita, posizioni, piede, altezza, attributi, is_icon, is_regen, creato_il, disponibile_estrazione, elite_globale, mentalita_bandiera, mentalita_economia, mentalita_vittorie, origine_vivaio, nome_completo, foto_figurina) on public.players to anon, authenticated;
