-- Osservatore, seconda versione (16/12/2026, decisione del committente): non tre livelli ma nove profili con due
-- voti da 1 a 10, «valutazione» (giudizio sul potenziale) e «ricerca» (svincolati). Voto 8 = sbaglia 2 volte su 10.
-- Stessi profili per tutti, ma ogni squadra li vede con nomi diversi: ex giocatori ritirati, italiani e stranieri.
-- Nessuno aveva ancora ingaggiato un osservatore (app non pubblicata): si cambia la tabella senza migrare dati.

-- Il catalogo: (valutazione, ricerca, stipendio in Serie F con tetto 80 M€). Nelle altre leghe in proporzione al tetto.
create or replace function private.osservatore_profilo(p_livello smallint, out valutazione smallint, out ricerca smallint, out milioni numeric)
language sql immutable set search_path to '' as $$
  select v::smallint, r::smallint, m from (values
    (1, 2, 5, 0.8), (2, 5, 2, 0.8), (3, 5, 5, 1.3), (4, 7, 4, 1.9), (5, 4, 7, 1.9),
    (6, 6, 6, 2.5), (7, 8, 5, 3.5), (8, 5, 8, 3.5), (9, 9, 8, 6.5)
  ) x(l, v, r, m) where x.l = p_livello
$$;

alter table public.osservatori drop constraint if exists osservatori_livello_check;
alter table public.osservatori add constraint osservatori_livello_check check (livello between 1 and 9);

create or replace function private.osservatore_ingaggio(p_league_id bigint, p_livello smallint)
returns bigint language sql stable set search_path to '' as $$
  select (round(l.tetto_ingaggi * (select milioni from private.osservatore_profilo(p_livello)) / 80 / 100000) * 100000)::bigint
  from public.leagues l where l.id = p_league_id
$$;

-- Errore sul giudizio: dal voto di valutazione. Errore sulla ricerca: dal voto di ricerca.
create or replace function private.osservatore_errore(p_livello smallint)
returns numeric language sql immutable set search_path to '' as $$
  select (10 - valutazione) / 10.0 from private.osservatore_profilo(p_livello)
$$;
create or replace function private.osservatore_errore_ricerca(p_livello smallint)
returns numeric language sql immutable set search_path to '' as $$
  select (10 - ricerca) / 10.0 from private.osservatore_profilo(p_livello)
$$;

-- I nomi: 161 ex giocatori ritirati. Ogni squadra ne pesca 9 diversi, sempre gli stessi, in un ordine suo.
create or replace function private.osservatore_nomi()
returns text[] language sql immutable set search_path to '' as $$
  select array['Alessandro Del Piero','Francesco Totti','Andrea Pirlo','Paolo Maldini','Gianluigi Buffon','Fabio Cannavaro','Alessandro Nesta','Gennaro Gattuso','Filippo Inzaghi','Christian Vieri','Roberto Baggio','Marco Materazzi','Daniele De Rossi','Giorgio Chiellini','Andrea Barzagli','Luca Toni','Antonio Di Natale','Fabio Quagliarella','Gianluca Zambrotta','Massimo Ambrosini','Alberto Gilardino','Simone Perrotta','Mauro Camoranesi','Vincenzo Montella','Antonio Cassano','Marco Di Vaio','Beppe Bergomi','Franco Baresi','Demetrio Albertini','Dino Zoff','Giuseppe Signori','Roberto Mancini','Gianfranco Zola','Angelo Peruzzi','Ciro Ferrara','Alessandro Costacurta','Marco Delvecchio','Enrico Chiesa','Dario Hübner','Francesco Toldo','Javier Zanetti','Esteban Cambiasso','Diego Milito','Walter Samuel','Hernán Crespo','Gabriel Batistuta','Juan Sebastián Verón','Pablo Aimar','Javier Saviola','Carlos Tevez','Sergio Agüero','Juan Román Riquelme','Ariel Ortega','Diego Forlán','Álvaro Recoba','Enzo Francescoli','Ivan Zamorano','Marcelo Salas','Carlos Valderrama','Iván Córdoba','Rafael Márquez','Kaká','Ronaldinho','Ronaldo Nazário','Rivaldo','Cafu','Roberto Carlos','Dida','Júlio César','Maicon','Lúcio','Juninho Pernambucano','Adriano','Alexandre Pato','Emerson','Aldair','Xavi Hernández','Andrés Iniesta','Carles Puyol','Iker Casillas','Fernando Torres','David Villa','Raúl González','Fernando Hierro','Gerard Piqué','Cesc Fàbregas','David Silva','Santi Cazorla','Luís Figo','Rui Costa','Deco','Ricardo Carvalho','Zinédine Zidane','Thierry Henry','Patrick Vieira','Claude Makélélé','Lilian Thuram','Marcel Desailly','Robert Pirès','David Trezeguet','Franck Ribéry','Fabien Barthez','Bixente Lizarazu','Youri Djorkaeff','Éric Cantona','Laurent Blanc','David Beckham','Steven Gerrard','Frank Lampard','Wayne Rooney','Paul Scholes','Rio Ferdinand','John Terry','Gary Neville','Michael Owen','Alan Shearer','Ashley Cole','Jamie Carragher','Peter Crouch','Philipp Lahm','Bastian Schweinsteiger','Miroslav Klose','Michael Ballack','Oliver Kahn','Lothar Matthäus','Jürgen Klinsmann','Per Mertesacker','Mesut Özil','Clarence Seedorf','Edgar Davids','Patrick Kluivert','Ruud van Nistelrooy','Marco van Basten','Ruud Gullit','Frank Rijkaard','Dennis Bergkamp','Wesley Sneijder','Arjen Robben','Robin van Persie','Edwin van der Sar','Dirk Kuyt','Andriy Shevchenko','Zlatan Ibrahimović','Didier Drogba','Samuel Eto''o','Michael Essien','Yaya Touré','Hidetoshi Nakata','Park Ji-sung','Tim Cahill','Pavel Nedvěd','Petr Čech','Zvonimir Boban','Davor Šuker','Dejan Stanković','Gheorghe Hagi','Hristo Stoičkov','George Weah','Jay-Jay Okocha','Nwankwo Kanu','Landon Donovan']::text[]
$$;
create or replace function private.osservatore_nome_squadra(p_team_id bigint, p_livello smallint)
returns text language sql immutable set search_path to '' as $$
  select n from (
    select n, row_number() over (order by hashtextextended(p_team_id::text || ':' || n, 0)) as k
    from unnest(private.osservatore_nomi()) n
  ) x where x.k = p_livello
$$;

-- Ingaggio, licenziamento, ricerca e stato: come nella prima versione, con i profili e i nomi.
create or replace function public.osservatore_ingaggia(p_league_id bigint, p_livello smallint)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_attuale public.osservatori;
  v_ingaggio bigint;
  v_stagione smallint;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.archiviata or v_lega.stato not in ('stagione', 'conclusa') then
    raise exception using errcode = '55000', message = 'L''osservatore si ingaggia a stagione avviata.';
  end if;
  if p_livello not between 1 and 9 then
    raise exception using errcode = '22023', message = 'Livello inesistente.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;

  select * into v_attuale from public.osservatori where team_id = v_team.id for update;
  if found then
    if v_lega.fase_carriera <> 'offseason' then
      raise exception using errcode = '55000', message = 'L''osservatore si cambia solo in off-season.';
    end if;
    if v_attuale.livello = p_livello then
      raise exception using errcode = '22023', message = 'Hai già questo osservatore.';
    end if;
  end if;

  v_ingaggio := private.osservatore_ingaggio(p_league_id, p_livello);
  v_stagione := private.stagione_contratto(p_league_id);
  -- Conta solo la differenza con lo stipendio di oggi: chi passa a un osservatore meno caro libera spazio.
  perform private.verifica_capienza(v_team.id, v_ingaggio - coalesce(case when v_attuale.dal_stagione <= v_stagione then v_attuale.ingaggio end, 0), v_stagione);

  insert into public.osservatori (team_id, league_id, livello, ingaggio, dal_stagione)
  values (v_team.id, p_league_id, p_livello, v_ingaggio, v_stagione)
  on conflict (team_id) do update
    set livello = excluded.livello, ingaggio = excluded.ingaggio,
        dal_stagione = least(public.osservatori.dal_stagione, excluded.dal_stagione),
        seme = (floor(random() * 2147483647))::integer, aggiornato_il = now();

  insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
  values (p_league_id, v_team.id, 'osservatore_ingaggio', -v_ingaggio,
          'Osservatore ' || private.osservatore_nome_squadra(v_team.id, p_livello) || ': ' || private.in_milioni(v_ingaggio)
          || ' M€ di stipendio a stagione, dalla stagione ' || v_stagione, 0);

  return jsonb_build_object('livello', p_livello, 'ingaggio', v_ingaggio, 'nome', private.osservatore_nome_squadra(v_team.id, p_livello));
end $$;

create or replace function public.osservatore_licenzia(p_league_id bigint)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_attuale public.osservatori;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.fase_carriera <> 'offseason' then
    raise exception using errcode = '55000', message = 'L''osservatore si licenzia solo in off-season.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  delete from public.osservatori where team_id = v_team.id returning * into v_attuale;
  if v_attuale.team_id is null then
    raise exception using errcode = 'P0002', message = 'Non hai un osservatore.';
  end if;
  insert into public.transactions (league_id, team_id, tipo, importo, descrizione, saldo_dopo)
  values (p_league_id, v_team.id, 'osservatore_licenziato', v_attuale.ingaggio,
          'Osservatore ' || private.osservatore_nome_squadra(v_team.id, v_attuale.livello) || ' licenziato: si liberano '
          || private.in_milioni(v_attuale.ingaggio) || ' M€ di stipendio', 0);
end $$;

create or replace function public.osservatore_cerca(p_league_id bigint, p_ruolo text, p_fascia text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_oss public.osservatori;
  v_prossima integer;
  v_ultima public.osservatore_richieste;
  v_ruolo text := p_ruolo;
  v_fascia text := p_fascia;
  v_k numeric;
  v_scelto record;
  v_fine timestamptz;
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_tentativo integer;
  v_ruoli text[] := array['GK','CB','LB','RB','CDM','CM','CAM','LM','RM','LW','RW','ST'];
  v_richiesta public.osservatore_richieste;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  if not found or not v_lega.osservatore_attivo then
    raise exception using errcode = '55000', message = 'In questa lega l''osservatore non c''è.';
  end if;
  if v_lega.stato <> 'stagione' or v_lega.fase_carriera = 'offseason' then
    raise exception using errcode = '55000', message = 'Le richieste all''osservatore si fanno a stagione in corso.';
  end if;
  if not (p_ruolo = any (v_ruoli)) then
    raise exception using errcode = '22023', message = 'Ruolo non valido.';
  end if;
  if p_fascia not in ('giovane', 'pieno', 'esperto') then
    raise exception using errcode = '22023', message = 'Fascia d''età non valida.';
  end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if not found then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  select * into v_oss from public.osservatori where team_id = v_team.id;
  if not found then
    raise exception using errcode = '55000', message = 'Prima devi ingaggiare un osservatore.';
  end if;
  if not private.mercato_giocatori_aperto(p_league_id) then
    raise exception using errcode = '55000', message = 'Il mercato è chiuso: l''osservatore parte dalle 21:30 alle 19:00.';
  end if;

  -- Una richiesta ogni 4 giornate (per stagione).
  select min(f.giornata) into v_prossima from public.fixtures f where f.league_id = p_league_id and f.stato = 'programmata';
  if v_prossima is null then
    raise exception using errcode = '55000', message = 'Non ci sono più giornate da giocare in questa stagione.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('osservatore_cerca:' || v_team.id, 0));
  select * into v_ultima from public.osservatore_richieste
  where team_id = v_team.id and stagione = v_lega.stagione_corrente order by creata_il desc limit 1;
  if v_ultima.id is not null and v_prossima < v_ultima.giornata + 4 then
    raise exception using errcode = '55000', message = 'L''osservatore è ancora in giro: la prossima richiesta dalla giornata '
      || (v_ultima.giornata + 4) || '.';
  end if;

  -- Quanto rispetta la richiesta: dal voto di ricerca (8 = 8 volte su 10). Quando sbaglia, sbaglia una cosa sola.
  if random() < private.osservatore_errore_ricerca(v_oss.livello) then
    if random() < 0.5 then
      select r into v_ruolo from unnest(v_ruoli) r
      where private.macro_ruolo(array[r]) = private.macro_ruolo(array[p_ruolo]) and r <> p_ruolo
      order by random() limit 1;
      v_ruolo := coalesce(v_ruolo, p_ruolo);
    else
      v_fascia := case p_fascia when 'giovane' then 'pieno' when 'esperto' then 'pieno'
                                else (array['giovane', 'esperto'])[1 + floor(random() * 2)::int] end;
    end if;
  end if;
  -- Chi ha un buon voto di ricerca pesca piu' spesso chi ha margine di crescita: peso exp(k * margine), margine fino
  -- a 20; k = 0 fino a ricerca 4, poi 0,04 per punto (ricerca 8: 0,16).
  v_k := (select greatest(0, ricerca - 4) * 0.04 from private.osservatore_profilo(v_oss.livello));

  -- Tre tentativi: la richiesta (con l'eventuale errore), poi quella esatta, poi solo il ruolo.
  for v_tentativo in 1..3 loop
    with pool as (
      select p.id, coalesce(oi.posizioni_override, p.posizioni) as posizioni,
             coalesce(oi.overall_corrente, fap.overall_corrente, p.overall) as overall_attuale,
             coalesce(oi.eta_corrente, fap.eta_corrente, p.eta) as eta_attuale
      from public.players p
      left join public.player_instances oi on oi.league_id = p_league_id and oi.player_id = p.id and oi.team_id is null
      left join public.free_agent_progression fap on fap.league_id = p_league_id and fap.player_id = p.id
      where p.disponibile_estrazione
        and not coalesce(p.origine_vivaio, false)
        and (p.elite_globale or p.campionato = any (v_lega.campionati_attivi))
        and not exists (select 1 from public.player_instances pi
                         where pi.league_id = p_league_id and pi.player_id = p.id and (pi.team_id is not null or pi.ritirato))
        and not exists (select 1 from public.player_instances pp
                         where pp.league_id = p_league_id and pp.player_id = p.id and pp.team_id is null
                           and pp.peso_team_id is not null and pp.contratto_scadenza >= private.stagione_contratto(p_league_id))
        and not exists (select 1 from public.retired_players rp where rp.league_id = p_league_id and rp.player_id = p.id)
        and not exists (select 1 from public.free_agent_auctions a
                         where a.league_id = p_league_id and a.player_id = p.id and a.stato = 'aperta')
        and not exists (select 1 from public.osservatore_richieste r
                         where r.league_id = p_league_id and r.player_id = p.id and r.stato = 'in_prelazione')
        and not private.giocatore_in_pool_aperto(p_league_id, p.id)
    ), filtrati as (
      select pool.*, private.potenziale(p_league_id, pool.id) as pot from pool
      where overall_attuale <= 75
        and (overall_attuale >= 70 or eta_attuale < 21)
        and posizioni[1] = case when v_tentativo = 1 then v_ruolo else p_ruolo end
        and (v_tentativo = 3 or case case when v_tentativo = 1 then v_fascia else p_fascia end
               when 'giovane' then eta_attuale <= 23
               when 'pieno' then eta_attuale between 24 and 28
               else eta_attuale >= 29 end)
    )
    select f.id, f.posizioni, f.overall_attuale, f.eta_attuale into v_scelto
    from filtrati f
    order by -ln(greatest(random(), 1e-9)) / exp(v_k * least(greatest(f.pot - f.overall_attuale, 0), 20))
    limit 1;
    exit when v_scelto.id is not null;
  end loop;
  if v_scelto.id is null then
    raise exception using errcode = 'P0002', message = 'L''osservatore non ha trovato nessuno libero in quel ruolo. La richiesta non è stata consumata.';
  end if;

  -- Prelazione: fino alla prima estrazione delle 21:30 che arrivi almeno 20 ore dopo. Poi entra nel mercato per tutti.
  v_fine := ((v_oggi + time '21:30') at time zone 'Europe/Rome');
  while v_fine < now() + interval '20 hours' loop
    v_fine := v_fine + interval '1 day';
  end loop;

  insert into public.osservatore_richieste (league_id, team_id, stagione, giornata, ruolo, fascia, player_id, prelazione_fino)
  values (p_league_id, v_team.id, v_lega.stagione_corrente, v_prossima, p_ruolo, p_fascia, v_scelto.id, v_fine)
  returning * into v_richiesta;

  -- Chi era in coda fra i rilasciati non deve uscire anche dall'estrazione mentre e' in prelazione.
  delete from private.rilasci_in_coda where league_id = p_league_id and player_id = v_scelto.id;
  delete from private.vetrina_fissa where league_id = p_league_id and player_id = v_scelto.id;

  return jsonb_build_object('richiesta_id', v_richiesta.id, 'player_id', v_scelto.id,
    'ingaggio', private.ingaggio_teorico(v_scelto.overall_attuale::smallint, v_scelto.eta_attuale::smallint),
    'prelazione_fino', v_fine);
end $$;

create or replace function public.osservatore_stato(p_league_id bigint)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  v_lega public.leagues;
  v_team public.teams;
  v_oss public.osservatori;
  v_prossima integer;
  v_ultima public.osservatore_richieste;
begin
  select * into v_lega from public.leagues where id = p_league_id;
  select * into v_team from public.teams where league_id = p_league_id and user_id = (select auth.uid());
  if v_team.id is null then
    raise exception using errcode = '42501', message = 'Non partecipi a questa lega.';
  end if;
  select * into v_oss from public.osservatori where team_id = v_team.id;
  select min(f.giornata) into v_prossima from public.fixtures f where f.league_id = p_league_id and f.stato = 'programmata';
  select * into v_ultima from public.osservatore_richieste
  where team_id = v_team.id and stagione = v_lega.stagione_corrente order by creata_il desc limit 1;

  return jsonb_build_object(
    'attivo', v_lega.osservatore_attivo,
    'offseason', v_lega.fase_carriera = 'offseason',
    'livelli', (select jsonb_agg(jsonb_build_object('livello', l, 'nome', private.osservatore_nome_squadra(v_team.id, l::smallint),
                       'ingaggio', private.osservatore_ingaggio(p_league_id, l::smallint),
                       'valutazione', pr.valutazione, 'ricerca', pr.ricerca) order by l)
                from generate_series(1, 9) l, lateral private.osservatore_profilo(l::smallint) pr),
    'mio', case when v_oss.team_id is null then null else jsonb_build_object(
             'livello', v_oss.livello, 'nome', private.osservatore_nome_squadra(v_team.id, v_oss.livello), 'ingaggio', v_oss.ingaggio,
             'valutazione', (select valutazione from private.osservatore_profilo(v_oss.livello)),
             'ricerca', (select ricerca from private.osservatore_profilo(v_oss.livello)),
             'dal_stagione', v_oss.dal_stagione) end,
    'capienza', private.capienza_residua(v_team.id, private.stagione_contratto(p_league_id)),
    'giornata', v_prossima,
    'prossima_richiesta', case when v_ultima.id is null then v_prossima else greatest(v_prossima, v_ultima.giornata + 4) end,
    'richieste', coalesce((
      select jsonb_agg(x order by x.creata_il desc) from (
        select r.id, r.ruolo, r.fascia, r.stato, r.prelazione_fino, r.giornata, r.creata_il, r.player_id,
               p.nome, coalesce(pi.posizioni_override, p.posizioni) as posizioni,
               coalesce(pi.overall_corrente, fap.overall_corrente, p.overall) as overall,
               coalesce(pi.eta_corrente, fap.eta_corrente, p.eta) as eta,
               private.ingaggio_teorico(coalesce(pi.overall_corrente, fap.overall_corrente, p.overall)::smallint,
                                        coalesce(pi.eta_corrente, fap.eta_corrente, p.eta)::smallint) as ingaggio
        from public.osservatore_richieste r
        join public.players p on p.id = r.player_id
        left join public.player_instances pi on pi.league_id = r.league_id and pi.player_id = r.player_id
        left join public.free_agent_progression fap on fap.league_id = r.league_id and fap.player_id = r.player_id
        where r.team_id = v_team.id
        order by r.creata_il desc limit 6
      ) x), '[]'::jsonb)
  );
end $$;

-- Il giudizio usa private.osservatore_errore, ridefinita sopra sul voto di valutazione: non cambia.
drop function if exists private.osservatore_nome(smallint);
