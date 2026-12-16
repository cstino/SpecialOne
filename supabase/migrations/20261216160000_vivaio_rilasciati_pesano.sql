-- Ragazzi del vivaio rilasciati: l'ingaggio resta sul tetto (richiesta del committente, 16/12/2026).
--
-- Prima: rilasciando un prospetto il suo ingaggio spariva subito dal tetto, e il ragazzo tornava una sola volta
-- nelle aste UNDER del giorno dopo. Si poteva prendere un under, tenerlo qualche giorno e riavere subito il budget.
-- Adesso, come gli svincolati della prima squadra:
--  * l'ingaggio pesa sulla squadra che lo ha rilasciato per le giornate che gli restavano nel vivaio, e al massimo
--    fino a fine stagione (conta la stagione di contratto del momento del rilascio);
--  * il ragazzo resta nel mercato UNDER: torna all'asta ogni giorno finche' qualcuno non lo prende (allora smette
--    di pesare), la vecchia squadra non lo richiama, o le giornate finiscono (allora sparisce dal mercato);
--  * la vecchia squadra non puo' fare offerte per lui (niente rilascio e ricompera a meno), ma puo' richiamarlo
--    una volta per stagione: torna nel vivaio con il suo ingaggio, le giornate rimaste e i suoi progressi.
-- I prospetti scaduti da soli (giornate finite) restano come prima: un'asta e basta, nessun peso.

create table if not exists public.vivaio_rilasciati (
  id bigint generated always as identity primary key,
  league_id bigint not null references public.leagues(id) on delete cascade,
  team_id bigint not null references public.teams(id) on delete cascade,
  player_id bigint not null references public.players(id),
  ingaggio bigint not null check (ingaggio >= 0),
  stagione smallint not null,
  giornate_rimanenti smallint not null check (giornate_rimanenti >= 0),
  prospetto jsonb not null,
  rilasciato_il timestamptz not null default now(),
  unique (league_id, player_id)
);
create index if not exists vivaio_rilasciati_team_idx on public.vivaio_rilasciati (team_id, stagione);
alter table public.vivaio_rilasciati enable row level security;
drop policy if exists vivaio_rilasciati_lettura on public.vivaio_rilasciati;
create policy vivaio_rilasciati_lettura on public.vivaio_rilasciati for select
  using (league_id = any ((select private.mie_leghe())::bigint[]));
grant select on public.vivaio_rilasciati to anon;
grant select, insert, update, delete on public.vivaio_rilasciati to authenticated, service_role;

-- Un richiamo per ragazzo per stagione, come per gli svincolati.
create table if not exists private.vivaio_richiami (
  league_id bigint not null references public.leagues(id) on delete cascade,
  player_id bigint not null references public.players(id),
  stagione smallint not null,
  primary key (league_id, player_id, stagione)
);


CREATE OR REPLACE FUNCTION private.monte_ingaggi(p_team_id bigint, p_stagione smallint)
 RETURNS bigint
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce((
    select sum(ingaggio) from public.player_instances
    where team_id = p_team_id and not ritirato
      -- l'anno dell'opzione del giocatore conta: puo' esercitarla lui (quella della squadra conta se esercitata)
      and contratto_scadenza + case when opzione_contratto = 'giocatore' then 1 else 0 end >= p_stagione
  ), 0)::bigint
  + coalesce((
    select sum(ingaggio) from public.vivaio_prospetti where team_id = p_team_id
  ), 0)::bigint
  -- Svincolati che il club paga ancora: contano fino alla scadenza del loro
  -- contratto o finche' un'altra squadra non li prende (team_id torna valorizzato).
  -- Dalla stagione dopo lo svincolo pesano a meta' (contratti pluriennali, diario Season 3 §12).
  + coalesce((
    select sum(private.peso_svincolato(ingaggio, peso_stagione, p_stagione)) from public.player_instances
    where peso_team_id = p_team_id and team_id is null and not ritirato and contratto_scadenza >= p_stagione
  ), 0)::bigint
  -- Ragazzi del vivaio rilasciati (16/12/2026): pesano finche' nessuno li prende, per le giornate che restavano.
  + coalesce((
    select sum(r.ingaggio) from public.vivaio_rilasciati r where r.team_id = p_team_id and r.stagione = p_stagione
  ), 0)::bigint
  -- Osservatori (16/12/2026): tutti i contratti della stagione, anche di chi e' stato sostituito a stagione in corso.
  + coalesce((
    select sum(c.ingaggio) from public.osservatore_contratti c where c.team_id = p_team_id and c.stagione = p_stagione
  ), 0)::bigint
$function$;

CREATE OR REPLACE FUNCTION public.capienza_squadra(p_league_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_team public.teams;
  v_stagione smallint;
  v_monte bigint;
  v_tetto bigint;
  v_rosa integer;
begin
  select * into v_team from public.teams
  where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;

  select tetto_ingaggi into v_tetto from public.leagues where id = p_league_id;
  v_stagione := private.stagione_contratto(p_league_id);
  v_monte := private.monte_ingaggi(v_team.id, v_stagione);
  select count(*) into v_rosa from public.player_instances where team_id = v_team.id;

  return jsonb_build_object(
    'stagione', v_stagione,
    'tetto', v_tetto,
    'monte', v_monte,
    'capienza', v_tetto - v_monte - private.ingaggi_impegnati_aste(v_team.id, null),
    'rosa', v_rosa,
    'slot_liberi', private.rosa_massima() - v_rosa,
    'peso_svincolati', coalesce((
      select sum(private.peso_svincolato(ingaggio, peso_stagione, v_stagione)) from public.player_instances
      where peso_team_id = v_team.id and team_id is null and not ritirato and contratto_scadenza >= v_stagione
    ), 0)::bigint,
    'peso_vivaio', coalesce((
      select sum(r.ingaggio) from public.vivaio_rilasciati r where r.team_id = v_team.id and r.stagione = v_stagione
    ), 0)::bigint,
    'osservatore', coalesce((
      select sum(c.ingaggio) from public.osservatore_contratti c where c.team_id = v_team.id and c.stagione = v_stagione
    ), 0)::bigint
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.rilascia_vivaio(p_vivaio_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_utente uuid := (select auth.uid());
  v_prospetto public.vivaio_prospetti;
begin
  if v_utente is null then
    raise exception using errcode = '42501', message = 'Devi accedere per gestire il vivaio.';
  end if;
  select * into v_prospetto from public.vivaio_prospetti where id = p_vivaio_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Prospetto non trovato.';
  end if;
  if not exists (select 1 from public.teams where id = v_prospetto.team_id and user_id = v_utente) then
    raise exception using errcode = '42501', message = 'Questo prospetto non è tuo.';
  end if;

  -- In stagione (anche playoff) l'ingaggio resta sul tetto per le giornate che restavano; in off-season no.
  if private.fase_mercato(v_prospetto.league_id) <> 'offseason' and v_prospetto.giornate_rimanenti > 0 then
    insert into public.vivaio_rilasciati (league_id, team_id, player_id, ingaggio, stagione, giornate_rimanenti, prospetto)
    values (v_prospetto.league_id, v_prospetto.team_id, v_prospetto.player_id, v_prospetto.ingaggio,
            private.stagione_contratto(v_prospetto.league_id), v_prospetto.giornate_rimanenti, to_jsonb(v_prospetto))
    on conflict (league_id, player_id) do update
      set team_id = excluded.team_id, ingaggio = excluded.ingaggio, stagione = excluded.stagione,
          giornate_rimanenti = excluded.giornate_rimanenti, prospetto = excluded.prospetto, rilasciato_il = now();
  end if;
  delete from public.vivaio_prospetti where id = v_prospetto.id;
  insert into private.rilasci_vivaio_in_coda (league_id, player_id)
  values (v_prospetto.league_id, v_prospetto.player_id)
  on conflict (league_id, player_id) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.decrementa_vivaio_giornate(p_league_id bigint, p_giornata smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_scaduto record;
  v_avviso record;
  v_nome text;
  v_rilasciati integer := 0;
begin
  insert into private.vivaio_countdown_giornate (league_id, stagione, giornata)
  values (p_league_id, (select l.stagione_corrente from public.leagues l where l.id = p_league_id), p_giornata)
  on conflict (league_id, stagione, giornata) do nothing;
  if not found then
    return jsonb_build_object('gia_eseguito', true, 'rilasciati', 0);
  end if;

  update public.vivaio_prospetti
  set giornate_rimanenti = giornate_rimanenti - 1
  where league_id = p_league_id;

  for v_scaduto in
    select vp.id, vp.league_id, vp.team_id, vp.player_id
    from public.vivaio_prospetti vp
    where vp.league_id = p_league_id and vp.giornate_rimanenti <= 0
    for update
  loop
    select p.nome into v_nome from public.players p where p.id = v_scaduto.player_id;
    delete from public.vivaio_prospetti where id = v_scaduto.id;
    insert into private.rilasci_vivaio_in_coda (league_id, player_id)
    values (v_scaduto.league_id, v_scaduto.player_id)
    on conflict (league_id, player_id) do nothing;
    perform private.notifica(
      (select user_id from public.teams where id = v_scaduto.team_id),
      v_scaduto.league_id, 'mercato_esito', 'Prospetto scaduto: ' || coalesce(v_nome, 'vivaio'),
      'Non è stato promosso in tempo: torna sul mercato UNDER.',
      jsonb_build_object('vivaio', true)
    );
    v_rilasciati := v_rilasciati + 1;
  end loop;

  -- I ragazzi rilasciati (16/12/2026): le giornate scorrono anche per loro; finite, smettono di pesare
  -- sulla vecchia squadra e spariscono dal mercato UNDER.
  update public.vivaio_rilasciati set giornate_rimanenti = greatest(giornate_rimanenti - 1, 0)
  where league_id = p_league_id;
  for v_scaduto in
    delete from public.vivaio_rilasciati r
    where r.league_id = p_league_id and r.giornate_rimanenti <= 0
    returning r.team_id, r.player_id, r.league_id
  loop
    select p.nome into v_nome from public.players p where p.id = v_scaduto.player_id;
    perform private.notifica(
      (select user_id from public.teams where id = v_scaduto.team_id),
      v_scaduto.league_id, 'mercato_esito', 'Non pesa più: ' || coalesce(v_nome, 'ragazzo rilasciato'),
      'Le sue giornate sono finite: il suo ingaggio esce dal tuo tetto e lui lascia il mercato UNDER.',
      jsonb_build_object('vivaio', true)
    );
  end loop;

  -- Gli avvisi del prospetto (20/11/2026).
  for v_avviso in
    select vp.id, vp.team_id, vp.giornate_rimanenti, p.nome
    from public.vivaio_prospetti vp
    join public.players p on p.id = vp.player_id
    where vp.league_id = p_league_id and vp.giornate_rimanenti in (5, 1) and vp.promozione_tentativi < 3
  loop
    perform private.vivaio_avvisa_scadenza(v_avviso.id);
  end loop;

  return jsonb_build_object('gia_eseguito', false, 'rilasciati', v_rilasciati);
end;
$function$;

CREATE OR REPLACE FUNCTION private.estrai_under_lega(p_league_id bigint, p_giorno date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tornata integer;
  v_ruolo text;
  v_i integer;
  v_player_id bigint;
  v_creati integer := 0;
  v_liberato record;
begin
  if exists (select 1 from public.under_auctions where league_id = p_league_id and giorno = p_giorno) then
    return 0;
  end if;

  v_tornata := 1;

  foreach v_ruolo in array array['GK','DEF','MID','ATT'] loop
    for v_i in 1..private.under_per_ruolo() loop
      v_player_id := private.genera_prospetto_vivaio(v_ruolo, p_league_id);
      insert into public.under_auctions (league_id, player_id, giorno, tornata)
      values (p_league_id, v_player_id, p_giorno, v_tornata);
      v_creati := v_creati + 1;
    end loop;
  end loop;

  -- Leghe con piu' di 16 squadre: un giovane in piu' ogni 4 squadre oltre le 16 (24 squadre -> 10 al giorno),
  -- di ruolo di movimento a caso. Le leghe da 16 o meno restano a 8.
  for v_i in 1..greatest(0, round(((select count(*) from public.teams t where t.league_id = p_league_id and t.attiva) - 16) / 4.0)::int) loop
    v_player_id := private.genera_prospetto_vivaio((array['DEF','MID','ATT'])[1 + floor(random() * 3)::int], p_league_id);
    insert into public.under_auctions (league_id, player_id, giorno, tornata)
    values (p_league_id, v_player_id, p_giorno, v_tornata);
    v_creati := v_creati + 1;
  end loop;

  for v_liberato in
    select player_id from private.rilasci_vivaio_in_coda where league_id = p_league_id
  loop
    insert into public.under_auctions (league_id, player_id, giorno, tornata)
    values (p_league_id, v_liberato.player_id, p_giorno, v_tornata)
    on conflict (league_id, giorno, player_id) do nothing;
    delete from private.rilasci_vivaio_in_coda
    where league_id = p_league_id and player_id = v_liberato.player_id;
    v_creati := v_creati + 1;
  end loop;

  -- I ragazzi rilasciati che pesano ancora sulla vecchia squadra tornano all'asta ogni giorno (16/12/2026).
  -- Quelli di una stagione passata non pesano piu': escono dal mercato.
  delete from public.vivaio_rilasciati
  where league_id = p_league_id and stagione < private.stagione_contratto(p_league_id);
  for v_liberato in
    select r.player_id from public.vivaio_rilasciati r where r.league_id = p_league_id and r.giornate_rimanenti > 0
  loop
    insert into public.under_auctions (league_id, player_id, giorno, tornata)
    values (p_league_id, v_liberato.player_id, p_giorno, v_tornata)
    on conflict (league_id, giorno, player_id) do nothing;
    if found then v_creati := v_creati + 1; end if;
  end loop;

  return v_creati;
end;
$function$;

CREATE OR REPLACE FUNCTION private.risolvi_aste_under_giorno(p_giorno date, p_league_id bigint DEFAULT NULL::bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_asta record;
  v_offerente record;
  v_soglia bigint;
  v_vincitore record;
  v_stagione smallint;
  v_giornate_totali smallint;
  v_nome text;
  v_assegnate integer := 0;
begin
  for v_asta in
    select a.* from public.under_auctions a
    where a.giorno = p_giorno and a.stato = 'aperta'
      and (p_league_id is null or a.league_id = p_league_id)
    order by a.id
    for update
  loop
    v_stagione := private.stagione_contratto(v_asta.league_id);
    select soglia into v_soglia from private.under_auction_thresholds where auction_id = v_asta.id;
    select p.nome into v_nome from public.players p where p.id = v_asta.player_id;

    v_vincitore := null;

    select b.* into v_vincitore
    from public.under_bids b
    where b.auction_id = v_asta.id
      and b.ingaggio_offerto >= v_soglia
      and private.vivaio_slot_impegnati(b.team_id, v_asta.id) < private.vivaio_slot_massimi(b.team_id)
      and private.capienza_residua(b.team_id, v_stagione, null, v_asta.id) >= b.ingaggio_offerto
    order by b.ingaggio_offerto desc, b.aggiornata_il asc, b.id asc
    limit 1;

    if v_vincitore.id is null then
      update public.under_auctions set stato = 'deserta', risolta_il = now() where id = v_asta.id;
    else
      -- Quante giornate ha per essere promosso: tante quante la stagione
      -- regolare in cui entra in cantera (deciso con l'utente il 4
      -- settembre 2026, sostituisce il vecchio limite "entro l'off-season").
      -- Se la stagione non esiste ancora come riga (si e' in off-season e
      -- v_stagione punta gia' alla prossima) si scende sul valore di lega.
      select coalesce(
        (select s.giornate_totali from public.seasons s
          where s.league_id = v_asta.league_id and s.numero = v_stagione),
        (select l.giornate_totali from public.leagues l where l.id = v_asta.league_id)
      ) into v_giornate_totali;

      insert into public.vivaio_prospetti (league_id, team_id, player_id, ingaggio, entrata_stagione, giornate_rimanenti)
      values (v_asta.league_id, v_vincitore.team_id, v_asta.player_id, v_vincitore.ingaggio_offerto, v_stagione, v_giornate_totali);

      -- Un ragazzo rilasciato preso da un'altra squadra smette di pesare su quella che lo aveva rilasciato.
      for v_offerente in
        delete from public.vivaio_rilasciati r
        where r.league_id = v_asta.league_id and r.player_id = v_asta.player_id
        returning r.team_id, (select t.user_id from public.teams t where t.id = r.team_id) as user_id
      loop
        perform private.notifica(v_offerente.user_id, v_asta.league_id, 'mercato_esito',
          'Non pesa più: ' || coalesce(v_nome, 'ragazzo rilasciato'),
          'Se l''è aggiudicato un''altra squadra all''asta UNDER: il suo ingaggio esce dal tuo tetto.',
          jsonb_build_object('vivaio', true));
      end loop;

      update public.under_auctions
      set stato = 'assegnata', vincitore_team_id = v_vincitore.team_id,
          ingaggio_finale = v_vincitore.ingaggio_offerto, risolta_il = now()
      where id = v_asta.id;

      perform private.notifica(
        (select user_id from public.teams where id = v_vincitore.team_id),
        v_asta.league_id, 'mercato_esito', 'Prospetto UNDER assegnato: ' || v_nome,
        'Entra in vivaio. Hai ' || v_giornate_totali || ' giornate per promuoverlo in prima squadra, o tornerà sul mercato.',
        jsonb_build_object('vivaio', true)
      );
      v_assegnate := v_assegnate + 1;
    end if;

    for v_offerente in
      select b.team_id, t.user_id from public.under_bids b
      join public.teams t on t.id = b.team_id where b.auction_id = v_asta.id
    loop
      if v_vincitore.id is null or v_offerente.team_id <> v_vincitore.team_id then
        perform private.notifica(v_offerente.user_id, v_asta.league_id, 'mercato_asta',
          'Prospetto UNDER: ' || v_nome,
          case when v_vincitore.id is null then 'Nessuna offerta ha raggiunto la richiesta.'
          else 'Se l''è aggiudicato un''altra squadra.' end,
          jsonb_build_object('auction_id', v_asta.id));
      end if;
    end loop;
  end loop;
  return v_assegnate;
end;
$function$;

CREATE OR REPLACE FUNCTION public.offri_per_under(p_auction_id bigint, p_ingaggio bigint)
 RETURNS under_bids
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_utente uuid := (select auth.uid());
  v_asta public.under_auctions;
  v_squadra public.teams;
  v_slot_max integer;
  v_slot_impegnati integer;
  v_offerta public.under_bids;
begin
  if v_utente is null then
    raise exception using errcode = '42501', message = 'Devi accedere per usare il mercato.';
  end if;

  select * into v_asta from public.under_auctions where id = p_auction_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Asta inesistente.';
  end if;
  if v_asta.stato <> 'aperta' then
    raise exception using errcode = '55000', message = 'Questa asta è già stata risolta.';
  end if;
  if not private.mercato_giocatori_aperto(v_asta.league_id) then
    raise exception using errcode = '55000',
      message = 'Il mercato è chiuso: si offre dalle 21:30 alle 19:00 o quando l''admin lo apre.';
  end if;

  select * into v_squadra from public.teams
  where league_id = v_asta.league_id and user_id = v_utente;
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  if exists (select 1 from public.vivaio_rilasciati r
             where r.league_id = v_asta.league_id and r.player_id = v_asta.player_id and r.team_id = v_squadra.id) then
    raise exception using errcode = '22023',
      message = 'L''hai rilasciato tu: non puoi fare offerte per lui. Puoi richiamarlo dal tuo vivaio, una volta per stagione.';
  end if;
  if p_ingaggio < 100000 then
    raise exception using errcode = '22023', message = 'L''ingaggio minimo per un prospetto UNDER è 0,1 M€.';
  end if;

  v_slot_max := private.vivaio_slot_massimi(v_squadra.id);
  v_slot_impegnati := private.vivaio_slot_impegnati(v_squadra.id, p_auction_id);
  if v_slot_impegnati + 1 > v_slot_max then
    raise exception using errcode = '22023',
      message = 'Non hai più slot vivaio liberi: ' || v_slot_impegnati || ' su ' || v_slot_max
                || '. Promuovi o libera un prospetto prima di offrire per un altro.';
  end if;

  perform private.verifica_capienza(
    v_squadra.id, p_ingaggio, private.stagione_contratto(v_asta.league_id),
    null, p_auction_id);

  insert into public.under_bids (auction_id, league_id, team_id, ingaggio_offerto)
  values (p_auction_id, v_asta.league_id, v_squadra.id, p_ingaggio)
  on conflict (auction_id, team_id) do update
    set ingaggio_offerto = excluded.ingaggio_offerto, aggiornata_il = now()
  returning * into v_offerta;
  return v_offerta;
end;
$function$;


create or replace function public.richiama_vivaio(p_rilascio_id bigint)
returns public.vivaio_prospetti
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_utente uuid := (select auth.uid());
  v_ril public.vivaio_rilasciati;
  v_lega public.leagues;
  v_nome text;
  v_asta record;
  v_nuovo public.vivaio_prospetti;
begin
  if v_utente is null then
    raise exception using errcode = '42501', message = 'Devi accedere per gestire il vivaio.';
  end if;
  select * into v_ril from public.vivaio_rilasciati where id = p_rilascio_id for update;
  if not found or not exists (select 1 from public.teams where id = v_ril.team_id and user_id = v_utente) then
    raise exception using errcode = '42501', message = 'Puoi richiamare solo un ragazzo che hai rilasciato e che nessuno ha ancora preso.';
  end if;
  select * into v_lega from public.leagues where id = v_ril.league_id;
  select nome into v_nome from public.players where id = v_ril.player_id;
  if v_ril.stagione <> private.stagione_contratto(v_lega.id) then
    raise exception using errcode = '55000', message = v_nome || ' non pesa più sul tuo tetto: la stagione in cui l''hai rilasciato è finita.';
  end if;
  if not private.mercato_giocatori_aperto(v_lega.id) then
    raise exception using errcode = '55000', message = 'Il mercato è chiuso: puoi richiamarlo dalle 21:30 alle 19:00, o quando l''admin lo apre.';
  end if;
  if exists (select 1 from private.vivaio_richiami where league_id = v_lega.id and player_id = v_ril.player_id and stagione = v_lega.stagione_corrente) then
    raise exception using errcode = '22023', message = v_nome || ' è già stato richiamato una volta in questa stagione: non si può richiamare di nuovo.';
  end if;
  if private.vivaio_slot_impegnati(v_ril.team_id) >= private.vivaio_slot_massimi(v_ril.team_id) then
    raise exception using errcode = '22023', message = 'Non hai slot vivaio liberi: libera un posto per richiamare ' || v_nome || '.';
  end if;

  -- Le aste aperte su di lui decadono: chi aveva offerto lo viene a sapere.
  for v_asta in
    select a.id from public.under_auctions a
    where a.league_id = v_lega.id and a.player_id = v_ril.player_id and a.stato = 'aperta'
    for update
  loop
    perform private.notifica(t.user_id, v_lega.id, 'mercato_asta', 'Asta UNDER annullata',
      v_nome || ' è stato richiamato dalla sua squadra: l''asta è annullata e la tua offerta non vale più.',
      jsonb_build_object('auction_id', v_asta.id))
    from public.under_bids b join public.teams t on t.id = b.team_id
    where b.auction_id = v_asta.id and t.user_id is not null and t.id <> v_ril.team_id;
    delete from public.under_bids where auction_id = v_asta.id;
    update public.under_auctions set stato = 'deserta', risolta_il = now() where id = v_asta.id;
  end loop;
  delete from private.rilasci_vivaio_in_coda where league_id = v_lega.id and player_id = v_ril.player_id;

  -- Torna com'era: ingaggio, progressi e piani; le giornate sono quelle rimaste (hanno continuato a scorrere).
  insert into public.vivaio_prospetti (league_id, team_id, player_id, ingaggio, entrata_stagione, giornate_rimanenti,
    promozione_tentativi, overall_inizio_stagione, posizioni_override, specializzazione_attiva, piano_scostamenti,
    piano_overall_rif, eta_corrente)
  select v_ril.league_id, v_ril.team_id, v_ril.player_id, v_ril.ingaggio, p.entrata_stagione, v_ril.giornate_rimanenti,
    p.promozione_tentativi, p.overall_inizio_stagione, p.posizioni_override, p.specializzazione_attiva,
    coalesce(p.piano_scostamenti, '{}'::jsonb), p.piano_overall_rif, p.eta_corrente
  from jsonb_populate_record(null::public.vivaio_prospetti, v_ril.prospetto) p
  returning * into v_nuovo;

  delete from public.vivaio_rilasciati where id = v_ril.id;
  insert into private.vivaio_richiami (league_id, player_id, stagione)
  values (v_lega.id, v_ril.player_id, v_lega.stagione_corrente) on conflict do nothing;

  perform private.notifica(v_utente, v_lega.id, 'mercato_esito', 'Ragazzo richiamato',
    v_nome || ' torna nel tuo vivaio con il suo ingaggio. Non potrai richiamarlo di nuovo in questa stagione.',
    jsonb_build_object('vivaio', true));
  return v_nuovo;
end;
$function$;
revoke all on function public.richiama_vivaio(bigint) from public, anon;
grant execute on function public.richiama_vivaio(bigint) to authenticated, service_role;

