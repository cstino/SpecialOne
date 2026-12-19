-- Stadio delle Risorse (committente, 19/12/2026): biglietti da 50 a 80 DollarOne per livello a ogni partita in casa, e
-- premio degli sponsor completati +3% per livello di Stadio (fino a +30% a livello 10), solo nelle leghe con lo stadio acceso.

CREATE OR REPLACE FUNCTION private.casino_premi_partita(p_league_id bigint, p_user uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; v_tot integer := 0; v_esito text; v_crediti integer; v_biglietti integer;
begin
  for r in
    select m.id as match_id, t.id as team_id,
           case when f.home_team_id = t.id then f.away_team_id else f.home_team_id end as avversario,
           case when f.home_team_id = t.id then m.gol_home else m.gol_away end as gf,
           case when f.home_team_id = t.id then m.gol_away else m.gol_home end as gs,
           case when f.home_team_id = t.id then m.rigori_home else m.rigori_away end as rf,
           case when f.home_team_id = t.id then m.rigori_away else m.rigori_home end as rs,
           -- Biglietti (Season 3, diario §4; 80 dal 19/12/2026): 80 crediti x livello dello stadio per ogni partita in casa.
           case when f.home_team_id = t.id and f.campo_neutro is not true and l.stadio_attivo
                then 80 * coalesce(tr.livello_stadio, 0) else 0 end as biglietti
      from public.teams t
      join public.fixtures f on f.league_id = t.league_id and t.id in (f.home_team_id, f.away_team_id)
      join public.matches m on m.fixture_id = f.id
      join public.leagues l on l.id = t.league_id
      left join public.team_risorse tr on tr.team_id = t.id
     where t.league_id = p_league_id and t.user_id = p_user and t.attiva
       and m.id > 1513
       -- non prima delle 21:10 della sera in cui la partita e' stata simulata (le 6 ore di margine reggono una simulazione in ritardo oltre la mezzanotte)
       and now() >= ((((coalesce(m.simulata_il, 'epoch'::timestamptz) at time zone 'Europe/Rome') - interval '6 hours')::date)::timestamp + interval '21 hours 10 minutes') at time zone 'Europe/Rome'
       and not exists (select 1 from public.casino_premi_partita p where p.match_id = m.id and p.user_id = p_user)
       and (exists (select 1 from public.match_reveals mr where mr.match_id = m.id and mr.user_id = p_user)
            or m.simulata_il < now() - interval '24 hours')
  loop
    v_esito := case when r.gf > r.gs then 'vittoria' when r.gf < r.gs then 'sconfitta'
                    when r.rf is not null and r.rs is not null and r.rf <> r.rs then case when r.rf > r.rs then 'vittoria' else 'sconfitta' end
                    else 'pareggio' end;
    v_crediti := case v_esito when 'vittoria' then 300 when 'pareggio' then 150 else 100 end;
    v_biglietti := r.biglietti;
    insert into public.casino_premi_partita (match_id, user_id, league_id, team_id, esito, avversario_id, crediti, biglietti)
    values (r.match_id, p_user, p_league_id, r.team_id, v_esito, r.avversario, v_crediti, v_biglietti)
    on conflict do nothing;
    if found then v_tot := v_tot + v_crediti + v_biglietti; end if;
  end loop;
  if v_tot > 0 then
    update public.casino_saldi set crediti = crediti + v_tot, aggiornato_il = now() where league_id = p_league_id and user_id = p_user;
  end if;
  return v_tot;
end $function$

;

CREATE OR REPLACE FUNCTION private.sponsor_valuta(p_team_id bigint, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c record;
  v_esito text;
  v_prog jsonb;
  v_giocate integer; v_viste integer; v_totali integer;
  v_vinte integer; v_perse integer; v_gf integer; v_gs integer;
  v_x integer;
  v_premio integer;
  v_ultima timestamptz;
  v_lega public.leagues;
begin
  for v_c in
    select c.*, a.nome as azienda from public.sponsor_contratti c join public.sponsor_aziende a on a.id = c.azienda_id
    where c.team_id = p_team_id and c.stato = 'attiva' for update of c
  loop
    v_esito := null;
    v_prog := '{}'::jsonb;
    if v_c.tipo in ('pubblicita', 'testimonial') then
      select count(*) into v_x from public.conferenze_domande d
      where d.team_id = p_team_id and d.risposta_il >= v_c.scelta_il
        and position(private.sponsor_norm(v_c.azienda) in private.sponsor_norm(d.risposta)) > 0;
      v_prog := jsonb_build_object('fatto', v_x, 'di', (v_c.parametri->>'citazioni')::int);
      if v_x >= (v_c.parametri->>'citazioni')::int then
        v_esito := 'completata';
      else
        -- Tempo fino al giorno dopo l'ultima partita della finestra (c'e' la sala stampa post partita).
        select max(m.simulata_il) into v_ultima from public.matches m where m.fixture_id = any(v_c.fixture_ids);
        if (select count(*) from public.fixtures f where f.id = any(v_c.fixture_ids) and f.stato = 'simulata') = cardinality(v_c.fixture_ids)
           and now() > v_ultima + interval '30 hours' then
          v_esito := 'fallita';
        end if;
      end if;
    else
      with w as (
        select f.id, f.home_team_id = p_team_id as casa, m.id as match_id, m.simulata_il,
               case when f.home_team_id = p_team_id then m.gol_home else m.gol_away end as gf,
               case when f.home_team_id = p_team_id then m.gol_away else m.gol_home end as gs,
               case when f.home_team_id = p_team_id then m.rigori_home else m.rigori_away end as rf,
               case when f.home_team_id = p_team_id then m.rigori_away else m.rigori_home end as rs,
               case when f.home_team_id = p_team_id then m.titolari_home else m.titolari_away end as titolari,
               (m.id is not null and (exists (select 1 from public.match_reveals r where r.match_id = m.id and r.user_id = p_user)
                                      or m.simulata_il < now() - interval '24 hours')) as vista
        from public.fixtures f left join public.matches m on m.fixture_id = f.id
        where f.id = any(v_c.fixture_ids)
      )
      select count(*) filter (where match_id is not null), count(*) filter (where vista), count(*),
             count(*) filter (where vista and (gf > gs or (gf = gs and rf is not null and rf > rs))),
             count(*) filter (where vista and (gf < gs or (gf = gs and rf is not null and rf < rs))),
             coalesce(sum(gf) filter (where vista), 0), coalesce(sum(gs) filter (where vista), 0)
        into v_giocate, v_viste, v_totali, v_vinte, v_perse, v_gf, v_gs
      from w;
      -- Una partita giocata ma non ancora vista: si aspetta, per non svelare il risultato.
      if v_giocate > v_viste then continue; end if;

      if v_c.tipo in ('vinci_prossima', 'vinci_3_su_5') then
        v_x := case when v_c.tipo = 'vinci_prossima' then 1 else (v_c.parametri->>'vittorie')::int end;
        v_prog := jsonb_build_object('fatto', v_vinte, 'di', v_x);
        v_esito := case when v_vinte >= v_x then 'completata' when v_vinte + (v_totali - v_viste) < v_x then 'fallita' end;
      elsif v_c.tipo = 'porta_inviolata' then
        v_esito := case when v_viste = v_totali then case when v_gs = 0 then 'completata' else 'fallita' end end;
      elsif v_c.tipo = 'segna_x' then
        v_prog := jsonb_build_object('fatto', v_gf, 'di', (v_c.parametri->>'gol')::int);
        v_esito := case when v_gf >= (v_c.parametri->>'gol')::int then 'completata' when v_viste = v_totali then 'fallita' end;
      elsif v_c.tipo = 'under21' then
        if v_viste = v_totali then
          v_esito := case when exists (
            select 1 from public.fixtures f join public.matches m on m.fixture_id = f.id
            cross join lateral unnest(case when f.home_team_id = p_team_id then m.titolari_home else m.titolari_away end) t(id)
            join public.player_instances pi on pi.id = t.id
            where f.id = any(v_c.fixture_ids) and pi.eta_corrente < 21) then 'completata' else 'fallita' end;
        end if;
      elsif v_c.tipo = 'vinci_trasferta' then
        select count(*) into v_x from public.fixtures f join public.matches m on m.fixture_id = f.id
        where f.id = any(v_c.fixture_ids) and f.away_team_id = p_team_id
          and (m.gol_away > m.gol_home or (m.gol_away = m.gol_home and m.rigori_away > m.rigori_home));
        v_esito := case when v_x > 0 then 'completata' when v_viste = v_totali then 'fallita' end;
      elsif v_c.tipo = 'vinci_derby' then
        -- La finestra finisce col derby: conta l'ultima partita.
        if v_viste = v_totali then
          select case when (case when f.home_team_id = p_team_id then m.gol_home - m.gol_away else m.gol_away - m.gol_home end) > 0
                        or (m.gol_home = m.gol_away and coalesce(case when f.home_team_id = p_team_id then m.rigori_home - m.rigori_away else m.rigori_away - m.rigori_home end, 0) > 0)
                      then 'completata' else 'fallita' end into v_esito
          from public.fixtures f join public.matches m on m.fixture_id = f.id
          where f.id = v_c.fixture_ids[cardinality(v_c.fixture_ids)];
        end if;
      elsif v_c.tipo = 'gol_capitano' then
        select coalesce(sum(ms.gol), 0) into v_x from public.match_stats ms join public.matches m on m.id = ms.match_id
        where m.fixture_id = any(v_c.fixture_ids) and ms.player_instance_id = (v_c.parametri->>'capitano')::bigint;
        v_esito := case when v_x > 0 then 'completata' when v_viste = v_totali then 'fallita' end;
      elsif v_c.tipo = 'imbattuto' then
        v_prog := jsonb_build_object('fatto', v_viste - v_perse, 'di', v_totali);
        v_esito := case when v_perse > 0 then 'fallita' when v_viste = v_totali then 'completata' end;
      elsif v_c.tipo = 'gol_fatti' then
        v_prog := jsonb_build_object('fatto', v_gf, 'di', (v_c.parametri->>'gol')::int);
        v_esito := case when v_gf >= (v_c.parametri->>'gol')::int then 'completata' when v_viste = v_totali then 'fallita' end;
      elsif v_c.tipo = 'gol_subiti' then
        v_prog := jsonb_build_object('fatto', v_gs, 'di', (v_c.parametri->>'gol')::int);
        v_esito := case when v_gs > (v_c.parametri->>'gol')::int then 'fallita' when v_viste = v_totali then 'completata' end;
      elsif v_c.tipo = 'bomber' then
        select coalesce(max(g), 0) into v_x from (
          select sum(ms.gol) g from public.match_stats ms join public.matches m on m.id = ms.match_id
          where m.fixture_id = any(v_c.fixture_ids) and ms.team_id = p_team_id group by ms.player_instance_id) x;
        v_prog := jsonb_build_object('fatto', v_x, 'di', 5);
        v_esito := case when v_x >= 5 then 'completata' when v_viste = v_totali then 'fallita' end;
      elsif v_c.tipo = 'maglia' then
        select count(*) into v_x from public.fixtures f join public.matches m on m.fixture_id = f.id
        where f.id = any(v_c.fixture_ids) and f.home_team_id = p_team_id
          and (m.gol_home > m.gol_away or (m.gol_home = m.gol_away and m.rigori_home > m.rigori_away));
        v_prog := jsonb_build_object('fatto', v_x, 'di', 4);
        v_esito := case when v_x >= 4 then 'completata'
                        when v_x + (select count(*) from public.fixtures f where f.id = any(v_c.fixture_ids) and f.home_team_id = p_team_id and f.stato <> 'simulata') < 4 then 'fallita' end;
      elsif v_c.tipo = 'classifica' then
        -- «Scalata» (sali almeno al Nº posto ENTRO N giornate): vale appena, a partite viste, si e' alla posizione
        -- richiesta o piu' su. «In vetta» (sii ANCORA primo fra N giornate): conta solo alla fine. (18/11/2026)
        select case when st.posizione <= (v_c.parametri->>'posizione')::int then 'completata'
                    when v_viste = v_totali then 'fallita' end into v_esito
        from public.standings st
        join public.seasons s on s.id = st.season_id
        join public.leagues l on l.id = s.league_id and s.numero = l.stagione_corrente
        where st.team_id = p_team_id
          and (v_c.titolo = 'Scalata' and v_viste > 0 or v_viste = v_totali);
      elsif v_c.tipo = 'tifo' then
        select pubblico into v_x from public.teams where id = p_team_id;
        v_prog := jsonb_build_object('fatto', v_x, 'di', (v_c.parametri->>'tifo')::int);
        v_esito := case when v_x >= (v_c.parametri->>'tifo')::int then 'completata' when v_viste = v_totali then 'fallita' end;
      end if;
    end if;

    if v_esito is null then
      update public.sponsor_contratti set progresso = v_prog where id = v_c.id;
      continue;
    end if;
    update public.sponsor_contratti set stato = v_esito, progresso = v_prog, chiusa_il = now() where id = v_c.id;
    if v_esito = 'completata' then
      -- +3% per livello di Stadio (19/12/2026)
      v_premio := round(v_c.premio * (1 + 0.03 * coalesce((select r.livello_stadio from public.team_risorse r join public.leagues l on l.id = v_c.league_id
                                                            where r.team_id = p_team_id and l.stadio_attivo), 0)));
      perform private.casino_saldo(v_c.league_id, p_user);
      update public.casino_saldi set crediti = crediti + v_premio, aggiornato_il = now()
      where league_id = v_c.league_id and user_id = p_user;
      if v_c.effetto_tifo <> 0 then
        update public.teams set pubblico = greatest(0, least(100, pubblico + v_c.effetto_tifo)) where id = p_team_id;
      end if;
      perform private.notifica(p_user, v_c.league_id, 'sistema', left(v_c.azienda || ': obiettivo raggiunto', 80),
        v_c.titolo || ' completato: +' || v_premio || ' crediti.', jsonb_build_object('view', 'sponsor'));
    end if;
  end loop;
end;
$function$

;

-- Le Risorse mostrano i nuovi valori dello Stadio: biglietti 80 a livello e premio sponsor +3% a livello.
CREATE OR REPLACE FUNCTION private.effetti_ramo(p_ramo text, p_livello smallint)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_ramo
    when 'vivaio' then jsonb_build_object(
      'livello', p_livello,
      -- Si parte con uno slot e si arriva a cinque: +1 ai livelli 3, 5, 7 e 10.
      'slot', 1 + (p_livello >= 3)::int + (p_livello >= 5)::int
                + (p_livello >= 7)::int + (p_livello >= 10)::int,
      -- Ampiezza della forbice di potenziale mostrata sul giovane: 20 punti
      -- di incertezza a livello 0 (es. "68-88"), zero a 10 (valore esatto).
      'ampiezza_range', round(20.0 * (10 - p_livello) / 10.0)::int
    )
    when 'training' then jsonb_build_object(
      'livello', p_livello,
      -- Fronte dispari: sale ai livelli 1, 3, 5, 7, 9. Max 1.0 + 5*0.10 = 1.50.
      'moltiplicatore_crescita', round(1.0 + ((p_livello + 1) / 2) * 0.10, 2),
      -- Fronte pari: sale ai livelli 2, 4, 6, 8, 10. Max 5*8 = 40%.
      'riduzione_tempi_ruolo_pct', (p_livello / 2) * 8
    )
    when 'medico' then jsonb_build_object(
      'livello', p_livello,
      -- Fronte pari: sale ai livelli 2, 4, 6, 8, 10. Max 5*6 = 30%.
      'riduzione_infortuni_pct', (p_livello / 2) * 6,
      -- Fronte dispari: sale ai livelli 1, 3, 5, 7, 9. Max 5*10 = 50%.
      -- Dal 18/12/2026 (committente) riduce gli affaticamenti del dopo-partita: della stessa percentuale la
      -- probabilita' e i punti persi (motore-live/ufficiale.js; la formula e' ripetuta in partita-live/index.ts).
      -- Prima era il recupero post-partita (riduzione_calo_residuo_pct, fino al 40%), tolto insieme al nuovo consumo.
      'riduzione_affaticamenti_pct', ((p_livello + 1) / 2) * 10,
      -- Guarigione (18 ottobre 2026, deciso con l'utente): a ogni giornata un infortunato ha questa probabilita'
      -- (in %) di rientrare UNA giornata prima. 3% per livello, fino al 30%.
      'recupero_infortuni_pct', p_livello * 3
    )
    when 'stadio' then jsonb_build_object(
      'livello', p_livello,
      -- Season 3 (diario §4): massimo del bonus casa del pubblico, +1,0 a livello 0 e +0,2 a livello.
      'bonus_casa_massimo', round(1.0 + 0.2 * p_livello, 1),
      -- Crediti del casino' per ogni partita in casa.
      'biglietti_partita', 80 * p_livello,
      -- Premio degli sponsor completati (19/12/2026).
      'premio_sponsor_pct', 3 * p_livello
    )
  end
$function$

;
