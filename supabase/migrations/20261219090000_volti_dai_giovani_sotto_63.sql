-- Volti in prestito anche dagli under 21 sotto 63 di overall (committente, 19/12/2026): con la regola di oggi non
-- escono piu' negli svincolati, e il committente ha scelto di toglierli anche all'osservatore pur di usarne il volto.
-- Per non avere mai due giocatori con la stessa faccia: chi ha prestato il volto non esce piu' ne' negli svincolati
-- ne' con l'osservatore, e non si presta il volto di chi e' gia' passato da un'asta o da una richiesta dell'osservatore.

CREATE OR REPLACE FUNCTION private.donatore_foto_libero()
 RETURNS bigint
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select p.id
  from public.players p
  where p.foto_url is not null
    and not exists (select 1 from private.foto_prestate f where f.player_id = p.id or f.donatore_id = p.id)
    and not exists (select 1 from public.player_instances x where x.player_id = p.id)
    and not exists (select 1 from public.scelte_pool x where x.player_id = p.id)
    and not exists (select 1 from public.retired_players x where x.player_id = p.id)
    and not exists (select 1 from public.vivaio_prospetti x where x.player_id = p.id)
    and (
      (p.overall <= 55 and not exists (select 1 from public.free_agent_progression x where x.player_id = p.id))
      or (not p.origine_vivaio and p.foto_url = 'players/' || p.fc_id || '.webp'
          and coalesce((select max(x.eta_corrente) from public.free_agent_progression x where x.player_id = p.id), p.eta) > 21
          and coalesce((select max(x.overall_corrente) from public.free_agent_progression x where x.player_id = p.id), p.overall) < 67)
      or (not p.origine_vivaio and p.foto_url = 'players/' || p.fc_id || '.webp'
          and coalesce((select max(x.eta_corrente) from public.free_agent_progression x where x.player_id = p.id), p.eta) <= 21
          and coalesce((select max(x.overall_corrente) from public.free_agent_progression x where x.player_id = p.id), p.overall) < 63
          and not exists (select 1 from public.free_agent_auctions x where x.player_id = p.id)
          and not exists (select 1 from public.osservatore_richieste x where x.player_id = p.id))
    )
  order by p.overall, p.id
  limit 1
$function$

;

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
        and not exists (select 1 from private.foto_prestate fp where fp.donatore_id = p.id)  -- volto prestato (19/12/2026)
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
end $function$

;

CREATE OR REPLACE FUNCTION private.estrai_svincolati_lega(p_league_id bigint, p_giorno date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lega       public.leagues;
  v_per_ruolo  integer;
  v_tornata    integer;
  v_creati     integer := 0;
  v_dalla_coda integer := 0;
  v_asta       record;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Lega inesistente.';
  end if;
  select coalesce(max(a.tornata), 0) + 1 into v_tornata
  from public.free_agent_auctions a
  where a.league_id = p_league_id and a.giorno = p_giorno and a.origine = 'estrazione';
  v_per_ruolo := private.svincolati_per_ruolo(p_league_id);

  -- Bruciati (9/11/2026, decisione del committente): chi e' uscito dalla coda in una giornata precedente e nessuno
  -- ha preso sparisce dalla lega. Va fra i ritirati, che ogni estrazione, draft e pool delle scelte esclude gia'.
  insert into public.retired_players (league_id, player_id, stagione)
  select distinct a.league_id, a.player_id, v_lega.stagione_corrente
  from public.free_agent_auctions a
  where a.league_id = p_league_id and a.dalla_coda and a.giorno < p_giorno
    and not exists (select 1 from public.player_instances pi
                     where pi.league_id = a.league_id and pi.player_id = a.player_id and pi.team_id is not null)
    and not exists (select 1 from public.retired_players rp
                     where rp.league_id = a.league_id and rp.player_id = a.player_id);
  -- Il conto delle comparse riparte quando un giocatore trova squadra (Season 3, 8/11/2026).
  delete from private.vetrina_comparse vc
   where vc.league_id = p_league_id
     and exists (select 1 from public.player_instances pi
                  where pi.league_id = vc.league_id and pi.player_id = vc.player_id and pi.team_id is not null);

  -- Osservatore, ritorni (16/12/2026): chi e' partito e ha visto passare le sue 3 giornate torna con un nome.
  perform private.osservatore_ritorni(p_league_id);

  -- Osservatore (16/12/2026): chi e' stato trovato dall'osservatore e non e' stato firmato entra ora, finita la
  -- prelazione, nel mercato per tutti. Prima del sorteggio, cosi' l'asta di oggi lo toglie dal pool.
  with finiti as (
    select r.id, r.player_id from public.osservatore_richieste r
    where r.league_id = p_league_id and r.stato = 'in_prelazione' and r.prelazione_fino <= now()
  ), liberi as (
    select f.id, f.player_id,
           coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
           coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
    from finiti f
    join public.players p on p.id = f.player_id
    left join public.player_instances oi on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
    left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
    where not exists (select 1 from public.player_instances pt where pt.league_id = p_league_id and pt.player_id = p.id
                        and (pt.team_id is not null or pt.ritirato))
      and not exists (select 1 from public.retired_players rp where rp.league_id = p_league_id and rp.player_id = p.id)
  ), inseriti as (
    insert into public.free_agent_auctions (league_id, giorno, player_id, ingaggio_teorico, origine, tornata)
    select p_league_id, p_giorno, l.player_id, private.ingaggio_teorico(l.overall_attuale, l.eta_attuale), 'estrazione', v_tornata
    from liberi l
    on conflict (league_id, giorno, player_id) do nothing
    returning player_id
  )
  update public.osservatore_richieste r
     set stato = case when r.player_id in (select player_id from liberi) then 'al_mercato' else 'scaduta' end
   where r.id in (select id from finiti);

  with disponibili as (
    select p.id, private.macro_ruolo(p.posizioni) as macro,
           coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
           coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
    from public.players p
    left join public.player_instances oi
      on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
    left join public.free_agent_progression fap
      on fap.league_id = p_league_id and fap.player_id = p.id
    where p.disponibile_estrazione
      -- decisioni-draft-picks §3.3: sopra 75 si passa dal mercato a scelte
      and coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) <= 75
      -- Minimo (14/12/2026, decisione del committente): almeno 70 di overall, a meno che non sia un under 21.
      and (coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) >= 70
           or (coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) < 21
               and coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) >= 63))  -- under 21 da 63 in su (19/12/2026)
      and (p.elite_globale or p.campionato = any(v_lega.campionati_attivi))
      and private.macro_ruolo(p.posizioni) in ('GK', 'DEF', 'MID', 'ATT')
      and not exists (
        select 1 from public.player_instances pi
        where pi.league_id = p_league_id and pi.player_id = p.id and pi.team_id is not null
      )
    and not private.giocatore_in_pool_aperto(p_league_id, p.id)
      and not exists (select 1 from private.foto_prestate fp where fp.donatore_id = p.id)  -- volto prestato (19/12/2026)
      and not exists (
        select 1 from public.retired_players rp
        where rp.league_id = p_league_id and rp.player_id = p.id
      )
      and not exists (
        select 1 from public.free_agent_auctions a
        where a.league_id = p_league_id and a.giorno = p_giorno and a.player_id = p.id
      )
      -- Gli svincolati che un club paga ancora entrano a parte, tutti.
      and not exists (
        select 1 from public.player_instances pp
        where pp.league_id = p_league_id and pp.player_id = p.id
          and pp.team_id is null and pp.peso_team_id is not null
          and pp.contratto_scadenza >= private.stagione_contratto(p_league_id)
      )
      -- In prelazione per chi l'ha fatto cercare dall'osservatore (16/12/2026).
      and not exists (
        select 1 from public.osservatore_richieste orr
        where orr.league_id = p_league_id and orr.player_id = p.id and orr.stato = 'in_prelazione'
      )
      -- I rilasci in coda non concorrono ai posti del sorteggio: entrano
      -- extra piu' sotto, garantiti.
      and not exists (
        select 1 from private.rilasci_in_coda rc
        where rc.league_id = p_league_id and rc.player_id = p.id
      )
  ), ranked as (
    select id, macro, overall_attuale, eta_attuale,
           row_number() over (partition by macro order by random()) as rn
    from disponibili
  ), scelti as (
    select id, overall_attuale, eta_attuale from ranked where rn <= v_per_ruolo
  )
  insert into public.free_agent_auctions
    (league_id, giorno, player_id, ingaggio_teorico, origine, tornata)
  select p_league_id, p_giorno, s.id,
         private.ingaggio_teorico(s.overall_attuale, s.eta_attuale), 'estrazione', v_tornata
  from scelti s;

  get diagnostics v_creati = row_count;

  -- Svincolati dalle squadre ancora a carico del vecchio club: ogni giorno,
  -- finche' qualcuno li prende o il contratto scade (poi tornano nel pool
  -- generico come tutti).
  insert into public.free_agent_auctions
    (league_id, giorno, player_id, ingaggio_teorico, origine, tornata)
  select p_league_id, p_giorno, pi.player_id,
         private.ingaggio_teorico(pi.overall_corrente, pi.eta_corrente), 'estrazione', v_tornata
  from public.player_instances pi
  where pi.league_id = p_league_id and pi.team_id is null and not pi.ritirato
    and pi.peso_team_id is not null
    and pi.contratto_scadenza >= private.stagione_contratto(p_league_id)
    and not exists (
      select 1 from private.rilasci_in_coda rc
      where rc.league_id = p_league_id and rc.player_id = pi.player_id and rc.sospeso
    )
    and not exists (
      select 1 from public.free_agent_auctions a
      where a.league_id = p_league_id and a.giorno = p_giorno and a.player_id = pi.player_id
    );
  get diagnostics v_dalla_coda = row_count;
  v_creati := v_creati + v_dalla_coda;

  -- LA CODA (9/11/2026, decisione del committente): rilasciati dalle squadre (contratti scaduti, tagli) e non scelti
  -- dei draft non entrano piu' tutti insieme ne' ogni giorno. Ogni giorno se ne estraggono 10 a caso, almeno uno per
  -- ruolo; chi non viene preso entro la chiusura del mercato sparisce (vedi i bruciati in cima). Gli svincolati
  -- ancora pagati dal vecchio club non passano di qui: sono in vetrina tutti i giorni (blocco sopra).
  delete from private.vetrina_fissa vf
   where vf.league_id = p_league_id
     and exists (select 1 from public.player_instances pi
                  where pi.league_id = vf.league_id and pi.player_id = vf.player_id and pi.team_id is not null);
  delete from private.rilasci_in_coda rc
   where rc.league_id = p_league_id
     and exists (select 1 from public.player_instances pi
                  where pi.league_id = rc.league_id and pi.player_id = rc.player_id and (pi.team_id is not null or pi.ritirato));

  with coda as (
    select rc.player_id
    from private.rilasci_in_coda rc
    join public.player_instances pi on pi.league_id = rc.league_id and pi.player_id = rc.player_id
    where rc.league_id = p_league_id and pi.team_id is null and not pi.ritirato
      and not rc.sospeso  -- svincolati in off-season: fermi in coda
      and not (pi.peso_team_id is not null and pi.contratto_scadenza >= private.stagione_contratto(p_league_id))
    union
    select vf.player_id from private.vetrina_fissa vf where vf.league_id = p_league_id
  ), candidati as (
    select c.player_id, private.macro_ruolo(p.posizioni) as macro,
           coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
           coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
    from coda c
    join public.players p on p.id = c.player_id
    left join public.player_instances oi
      on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
    left join public.free_agent_progression fap
      on fap.league_id = p_league_id and fap.player_id = p.id
    where not private.giocatore_in_pool_aperto(p_league_id, p.id)
      and not exists (select 1 from private.foto_prestate fp where fp.donatore_id = p.id)  -- volto prestato (19/12/2026)
      -- Stesso minimo per la coda (rilasciati e non scelti dei draft): 70 di overall o under 21. Chi non lo
      -- raggiunge resta in coda e non esce; i giocatori ancora pagati da un club escono comunque (blocco sopra).
      and (coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) >= 70
           or (coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) < 21
               and coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) >= 63))  -- under 21 da 63 in su (19/12/2026)
      and not exists (select 1 from public.player_instances pt
                       where pt.league_id = p_league_id and pt.player_id = p.id and pt.team_id is not null)
      and not exists (select 1 from public.retired_players rp where rp.league_id = p_league_id and rp.player_id = p.id)
      and not exists (select 1 from public.free_agent_auctions a
                       where a.league_id = p_league_id and a.giorno = p_giorno and a.player_id = p.id)
      and not exists (select 1 from public.osservatore_richieste orr
                       where orr.league_id = p_league_id and orr.player_id = p.id and orr.stato = 'in_prelazione')
  ), ordinati as (
    select *, row_number() over (partition by macro order by random()) as rn_ruolo, random() as sorte
    from candidati
  ), scelti as (
    -- Prima il primo estratto di ogni ruolo, poi tutti gli altri a caso.
    select * from ordinati
    order by (rn_ruolo = 1 and macro in ('GK', 'DEF', 'MID', 'ATT')) desc, sorte
    limit 10
  ), inseriti as (
    insert into public.free_agent_auctions
      (league_id, giorno, player_id, ingaggio_teorico, origine, tornata, dalla_coda)
    select p_league_id, p_giorno, s.player_id,
           private.ingaggio_teorico(s.overall_attuale, s.eta_attuale), 'estrazione', v_tornata, true
    from scelti s
    returning player_id
  ), fuori_dai_rilasci as (
    delete from private.rilasci_in_coda
    where league_id = p_league_id and player_id in (select player_id from inseriti)
  )
  delete from private.vetrina_fissa
  where league_id = p_league_id and player_id in (select player_id from inseriti);

  select count(*) into v_dalla_coda from public.free_agent_auctions a
   where a.league_id = p_league_id and a.giorno = p_giorno and a.tornata = v_tornata and a.dalla_coda;
  v_creati := v_creati + v_dalla_coda;

  -- Una comparsa in piu' per tutti quelli in vetrina oggi: dopo 30 giorni di mercato svincolati e non scelti escono
  -- dalla vetrina fissa (restano nel gioco: chi e' fino a 75 puo' tornare a sorte, i non scelti in un draft futuro).
  insert into private.vetrina_comparse (league_id, player_id, comparse)
  select a.league_id, a.player_id, 1 from public.free_agent_auctions a
   where a.league_id = p_league_id and a.giorno = p_giorno and a.tornata = v_tornata
  on conflict (league_id, player_id) do update set comparse = private.vetrina_comparse.comparse + 1, aggiornato_il = now();

  for v_asta in
    select a.id, a.ingaggio_teorico from public.free_agent_auctions a
    where a.league_id = p_league_id and a.giorno = p_giorno
  loop
    insert into private.auction_thresholds (auction_id, soglia)
    values (v_asta.id, round(v_asta.ingaggio_teorico * (0.90 + random() * 0.20)))
    on conflict (auction_id) do nothing;
  end loop;
  return v_creati;
end;
$function$

;
