-- Gettone Risorse (chiesto il 16/11/2026): un oggetto Special di LootOne che si consuma per ridistribuire da capo
-- i punti delle Risorse. Ogni squadra ne riceve uno, altri possono uscire dai PallOni (fascia Special).
-- Blocchi: non si scende sotto il livello che serve a cio' che la squadra sta usando.
--   * Vivaio: gli slot impegnati (giovani in cantera + offerte aperte nel mercato UNDER) devono starci ancora;
--   * Stadio: l'arena montata chiede un livello minimo secondo la sua rarita' (loot_regole.livello_stadio).
-- Il gettone non e' un doppione: averne piu' d'uno non conta per il bruciatore.

alter table public.loot_oggetti drop constraint loot_oggetti_tipo_check;
alter table public.loot_oggetti add constraint loot_oggetti_tipo_check
  check (tipo = any (array['stadio', 'canzone', 'frase', 'fantasia', 'sponsor', 'gettone']));

insert into public.loot_oggetti (id, tipo, rarita, nome, dati)
values ('gettone-risorse', 'gettone', 'special', 'Gettone Risorse', '{"uso": "risorse"}'::jsonb)
on conflict (id) do nothing;

-- chi ha gia' avuto il gettone iniziale (una volta per allenatore e lega)
create table if not exists public.loot_gettoni_dati (
  league_id bigint not null references public.leagues(id) on delete cascade,
  user_id uuid not null,
  dato_il timestamptz not null default now(),
  primary key (league_id, user_id)
);
alter table public.loot_gettoni_dati enable row level security;
grant select on public.loot_gettoni_dati to anon;
grant select, insert, update, delete on public.loot_gettoni_dati to authenticated, service_role;

-- registro delle ridistribuzioni: chi, quando, da cosa a cosa
create table if not exists public.risorse_ridistribuzioni (
  id bigint generated always as identity primary key,
  team_id bigint not null references public.teams(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  user_id uuid not null,
  prima jsonb not null,
  dopo jsonb not null,
  creata_il timestamptz not null default now()
);
alter table public.risorse_ridistribuzioni enable row level security;
grant select on public.risorse_ridistribuzioni to anon;
grant select, insert, update, delete on public.risorse_ridistribuzioni to authenticated, service_role;
create policy risorse_ridistribuzioni_mie on public.risorse_ridistribuzioni for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function private.loot_gettone_iniziale(p_league_id bigint, p_user uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.teams t where t.league_id = p_league_id and t.user_id = p_user and t.attiva) then return; end if;
  insert into public.loot_gettoni_dati (league_id, user_id) values (p_league_id, p_user) on conflict do nothing;
  if not found then return; end if;
  insert into public.loot_possesso (league_id, user_id, oggetto_id) values (p_league_id, p_user, 'gettone-risorse')
  on conflict (league_id, user_id, oggetto_id) do update set quantita = public.loot_possesso.quantita + 1;
end $$;

-- I livelli sotto cui la squadra non puo' scendere adesso, col motivo da mostrare.
create or replace function private.risorse_minimi(p_team_id bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_impegnati integer := private.vivaio_slot_impegnati(p_team_id); v_viv smallint; v_ogg public.loot_oggetti; v_sta smallint := 0; v_out jsonb;
begin
  select min(l)::smallint into v_viv from generate_series(0, private.livello_ramo_massimo()) l
   where (private.effetti_ramo('vivaio', l::smallint) ->> 'slot')::integer >= v_impegnati;
  v_viv := coalesce(v_viv, private.livello_ramo_massimo());
  select o.* into v_ogg from public.loot_equip e join public.loot_oggetti o on o.id = e.stadio_id where e.team_id = p_team_id;
  if v_ogg.id is not null then v_sta := coalesce((private.loot_regole() -> 'livello_stadio' ->> v_ogg.rarita)::smallint, 0); end if;
  v_out := jsonb_build_object(
    'vivaio', jsonb_build_object('livello', v_viv, 'slot_impegnati', v_impegnati),
    'training', jsonb_build_object('livello', 0),
    'medico', jsonb_build_object('livello', 0),
    'stadio', jsonb_build_object('livello', v_sta, 'arena', v_ogg.nome));
  return v_out;
end $$;

-- Quello che serve alla pagina Risorse: quanti gettoni ha l'allenatore e i minimi di ogni voce.
create or replace function public.ridistribuzione_stato(p_team_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_lega bigint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not (select private.e_mia_squadra(p_team_id)) then raise exception using errcode = '42501', message = 'Questa squadra non è tua.'; end if;
  select league_id into v_lega from public.teams where id = p_team_id;
  if not private.loot_attivo(v_lega) then return jsonb_build_object('attivo', false); end if;
  perform private.loot_gettone_iniziale(v_lega, v_utente);
  return jsonb_build_object('attivo', true,
    'gettoni', coalesce((select quantita from public.loot_possesso where league_id = v_lega and user_id = v_utente and oggetto_id = 'gettone-risorse'), 0),
    'minimi', private.risorse_minimi(p_team_id));
end $$;
revoke all on function public.ridistribuzione_stato(bigint) from public, anon;
grant execute on function public.ridistribuzione_stato(bigint) to authenticated;

-- Ridistribuisce i punti: si danno i quattro livelli nuovi, si consuma un gettone.
create or replace function public.ridistribuisci_risorse(p_team_id bigint, p_vivaio smallint, p_training smallint, p_medico smallint, p_stadio smallint)
returns public.team_risorse language plpgsql security definer set search_path to '' as $$
declare
  v_utente uuid := (select auth.uid()); v_riga public.team_risorse; v_max smallint := private.livello_ramo_massimo();
  v_min jsonb; v_q integer; v_prima jsonb; v_stadio_acceso boolean;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere per gestire le risorse.'; end if;
  if not (select private.e_mia_squadra(p_team_id)) then raise exception using errcode = '42501', message = 'Questa squadra non è tua.'; end if;
  if p_vivaio is null or p_training is null or p_medico is null or p_stadio is null
     or least(p_vivaio, p_training, p_medico, p_stadio) < 0 or greatest(p_vivaio, p_training, p_medico, p_stadio) > v_max then
    raise exception using errcode = '22023', message = format('Ogni voce va da 0 a %s.', v_max);
  end if;
  select * into v_riga from public.team_risorse where team_id = p_team_id for update;
  if not found then raise exception using errcode = '22023', message = 'Non hai ancora punti da ridistribuire.'; end if;
  if not private.loot_attivo(v_riga.league_id) then raise exception using errcode = '42501', message = 'Il gettone non è ancora disponibile in questa lega.'; end if;
  select coalesce(l.stadio_attivo, false) into v_stadio_acceso from public.leagues l where l.id = v_riga.league_id;
  if not v_stadio_acceso and p_stadio <> v_riga.livello_stadio then
    raise exception using errcode = '22023', message = 'Lo stadio arriva con la prossima stagione.';
  end if;
  if p_vivaio = v_riga.livello_vivaio and p_training = v_riga.livello_training and p_medico = v_riga.livello_medico and p_stadio = v_riga.livello_stadio then
    raise exception using errcode = '22023', message = 'Non hai cambiato niente: il gettone resta tuo.';
  end if;
  if p_vivaio + p_training + p_medico + p_stadio > v_riga.punti_ricevuti then
    raise exception using errcode = '22023', message = format('Hai %s punti in tutto: ne stai mettendo %s.', v_riga.punti_ricevuti, p_vivaio + p_training + p_medico + p_stadio);
  end if;
  v_min := private.risorse_minimi(p_team_id);
  if p_vivaio < (v_min -> 'vivaio' ->> 'livello')::smallint then
    raise exception using errcode = '22023', message = format(
      'Il Vivaio non può scendere sotto il livello %s: hai %s slot occupati. Prima promuovi o cedi un giovane (o ritira un''offerta UNDER).',
      v_min -> 'vivaio' ->> 'livello', v_min -> 'vivaio' ->> 'slot_impegnati');
  end if;
  if p_stadio < (v_min -> 'stadio' ->> 'livello')::smallint then
    raise exception using errcode = '22023', message = format(
      'Lo Stadio non può scendere sotto il livello %s: è quello che serve all''arena «%s» che stai usando. Prima cambia arena.',
      v_min -> 'stadio' ->> 'livello', v_min -> 'stadio' ->> 'arena');
  end if;
  -- il gettone: uno si consuma
  select quantita into v_q from public.loot_possesso
   where league_id = v_riga.league_id and user_id = v_utente and oggetto_id = 'gettone-risorse' for update;
  if v_q is null then raise exception using errcode = '22023', message = 'Non hai un Gettone Risorse.'; end if;
  if v_q > 1 then
    update public.loot_possesso set quantita = quantita - 1 where league_id = v_riga.league_id and user_id = v_utente and oggetto_id = 'gettone-risorse';
  else
    delete from public.loot_possesso where league_id = v_riga.league_id and user_id = v_utente and oggetto_id = 'gettone-risorse';
  end if;
  v_prima := jsonb_build_object('vivaio', v_riga.livello_vivaio, 'training', v_riga.livello_training, 'medico', v_riga.livello_medico, 'stadio', v_riga.livello_stadio);
  update public.team_risorse set livello_vivaio = p_vivaio, livello_training = p_training, livello_medico = p_medico, livello_stadio = p_stadio, aggiornata_il = now()
   where team_id = p_team_id returning * into v_riga;
  insert into public.risorse_ridistribuzioni (team_id, league_id, user_id, prima, dopo)
  values (p_team_id, v_riga.league_id, v_utente, v_prima, jsonb_build_object('vivaio', p_vivaio, 'training', p_training, 'medico', p_medico, 'stadio', p_stadio));
  return v_riga;
end $$;
revoke all on function public.ridistribuisci_risorse(bigint, smallint, smallint, smallint, smallint) from public, anon;
grant execute on function public.ridistribuisci_risorse(bigint, smallint, smallint, smallint, smallint) to authenticated;

-- Il gettone non e' un doppione (definizioni rilette dal database il 16/11 e cambiate solo in quel punto).
CREATE OR REPLACE FUNCTION private.loot_doppioni(p_league_id bigint, p_user uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_object_agg(r.rarita, coalesce(d.n, 0))
    from unnest(array['comune', 'rara', 'ultimate', 'special']) as r(rarita)
    left join (
      select x.rarita, sum(x.n)::integer as n from (
        select o.rarita, s.quantita - 1 as n from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
         where s.league_id = p_league_id and s.user_id = p_user and o.tipo <> 'gettone'
        union all
        select c.rarita, c.quantita - 1 from public.loot_cimeli c where c.league_id = p_league_id and c.user_id = p_user
      ) x group by x.rarita
    ) d on d.rarita = r.rarita
$function$;

CREATE OR REPLACE FUNCTION public.loot_brucia(p_league_id bigint, p_rarita text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_servono integer := 5; v_ha integer; v_tolti integer := 0; r record; v_n integer; v_id bigint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then raise exception using errcode = '42501', message = 'LootOne non è aperto in questa lega.'; end if;
  if p_rarita is null or p_rarita not in ('comune', 'rara', 'ultimate', 'special') then raise exception using errcode = '22023', message = 'Rarità non valida.'; end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);
  -- un solo bruciatore alla volta per allenatore: due richieste insieme non devono spendere gli stessi doppioni
  perform pg_advisory_xact_lock(hashtextextended('loot_brucia:' || p_league_id || ':' || v_utente, 0));
  v_ha := coalesce((private.loot_doppioni(p_league_id, v_utente) ->> p_rarita)::integer, 0);
  if v_ha < v_servono then
    raise exception using errcode = '22023', message = format('Servono %s doppioni di questa rarità: ne hai %s.', v_servono, v_ha);
  end if;
  for r in
    select 'oggetto' as dove, s.oggetto_id as chiave, null::bigint as id, s.quantita from public.loot_possesso s
      join public.loot_oggetti o on o.id = s.oggetto_id
     where s.league_id = p_league_id and s.user_id = v_utente and o.rarita = p_rarita and s.quantita > 1 and o.tipo <> 'gettone'
    union all
    select 'cimelio', null, c.id, c.quantita from public.loot_cimeli c
     where c.league_id = p_league_id and c.user_id = v_utente and c.rarita = p_rarita and c.quantita > 1
    order by 4 desc
  loop
    exit when v_tolti >= v_servono;
    v_n := least(r.quantita - 1, v_servono - v_tolti);
    if r.dove = 'oggetto' then
      update public.loot_possesso set quantita = quantita - v_n where league_id = p_league_id and user_id = v_utente and oggetto_id = r.chiave;
    else
      update public.loot_cimeli set quantita = quantita - v_n where id = r.id;
    end if;
    v_tolti := v_tolti + v_n;
  end loop;
  insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine) values (p_league_id, v_utente, v_saldo.team_id, p_rarita, 'doppioni')
  returning id into v_id;
  return jsonb_build_object('pallone_id', v_id, 'rarita', p_rarita, 'bruciati', v_tolti, 'doppioni', private.loot_doppioni(p_league_id, v_utente));
end $function$;

CREATE OR REPLACE FUNCTION public.loot_apri(p_pallone_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_utente uuid := (select auth.uid()); v_p public.loot_palloni; v_reg jsonb := private.loot_regole();
  v_fascia text; v_tipo text; v_regola jsonb; v_ogg public.loot_oggetti; v_premio jsonb; v_monete integer := 0; v_bustine integer := 0;
  v_ctipo text; v_cteam bigint; v_cfix bigint; v_q integer;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  select * into v_p from public.loot_palloni where id = p_pallone_id and user_id = v_utente for update;
  if not found then raise exception using errcode = '42501', message = 'Questo PallOne non è tuo.'; end if;
  if v_p.aperto_il is not null then return v_p.premio || jsonb_build_object('gia_aperto', true); end if;
  perform private.casino_saldo(v_p.league_id, v_utente);

  v_fascia := private.loot_estrai(v_reg -> 'fasce' -> v_p.rarita);
  v_regola := v_reg -> 'premi' -> v_fascia;
  v_tipo := private.loot_estrai(jsonb_build_object('monete', v_regola -> 'monete', 'bustine', v_regola -> 'bustine', 'oggetto', v_regola -> 'oggetto'));
  -- le bustine solo dove c'e' l'album
  if v_tipo = 'bustine' and not private.album_attivo(v_p.league_id) then v_tipo := 'monete'; end if;

  if v_tipo = 'oggetto' then
    -- Prima il tipo, poi l'oggetto: un premio-oggetto su tre e' un cimelio della lega, gli altri due un oggetto del
    -- catalogo. Dentro il tipo si pesca a caso: se c'e' gia', e' un doppione e si conta (si brucia con loot_brucia).
    if random() < 1.0 / 3 then
      select c.tipo, c.team_id, c.fixture_id into v_ctipo, v_cteam, v_cfix from private.loot_cimelio(v_p.league_id, v_fascia) c;
    end if;
    if v_ctipo is not null then
      if v_cfix is not null then
        insert into public.loot_cimeli (league_id, user_id, tipo, fixture_id, rarita) values (v_p.league_id, v_utente, v_ctipo, v_cfix, v_fascia)
        on conflict (league_id, user_id, fixture_id) where fixture_id is not null do update set quantita = public.loot_cimeli.quantita + 1
        returning quantita into v_q;
      else
        insert into public.loot_cimeli (league_id, user_id, tipo, team_id, rarita) values (v_p.league_id, v_utente, v_ctipo, v_cteam, v_fascia)
        on conflict (league_id, user_id, tipo, team_id) where team_id is not null do update set quantita = public.loot_cimeli.quantita + 1
        returning quantita into v_q;
      end if;
      v_tipo := 'cimelio';
      v_premio := jsonb_build_object('tipo', 'cimelio', 'fascia', v_fascia, 'doppione', v_q > 1,
        'cimelio', private.loot_cimelio_json(v_ctipo, v_cteam, v_cfix, v_fascia, v_q));
    else
      select o.* into v_ogg from public.loot_oggetti o where o.attivo and o.rarita = v_fascia order by random() limit 1;
      if v_ogg.id is null then
        v_tipo := 'monete';   -- catalogo vuoto in questa fascia
      else
        insert into public.loot_possesso (league_id, user_id, oggetto_id) values (v_p.league_id, v_utente, v_ogg.id)
        on conflict (league_id, user_id, oggetto_id) do update set quantita = public.loot_possesso.quantita + 1
        returning quantita into v_q;
        v_premio := jsonb_build_object('tipo', 'oggetto', 'fascia', v_fascia, 'doppione', v_q > 1 and v_ogg.tipo <> 'gettone',
          'oggetto', jsonb_build_object('id', v_ogg.id, 'tipo', v_ogg.tipo, 'rarita', v_ogg.rarita, 'nome', v_ogg.nome, 'dati', v_ogg.dati,
                                        'serie', v_ogg.serie, 'quantita', v_q));
      end if;
    end if;
  end if;
  if v_tipo = 'monete' then
    if coalesce((v_regola ->> 'monete_a')::integer, 0) > 0 then
      v_monete := (v_regola ->> 'monete_da')::integer
        + 10 * floor(random() * (((v_regola ->> 'monete_a')::integer - (v_regola ->> 'monete_da')::integer) / 10 + 1))::integer;
    else
      v_monete := (v_reg -> 'rimborso' ->> v_fascia)::integer;   -- fascia alta senza oggetti in catalogo
    end if;
    v_premio := jsonb_build_object('tipo', 'monete', 'fascia', v_fascia, 'monete', v_monete);
  elsif v_tipo = 'bustine' then
    v_bustine := (v_regola ->> 'bustine_n')::integer;
    v_premio := jsonb_build_object('tipo', 'bustine', 'fascia', v_fascia, 'bustine', v_bustine);
  end if;

  if v_monete > 0 or v_bustine > 0 then
    update public.casino_saldi set crediti = crediti + v_monete, bustine_gratis = bustine_gratis + v_bustine, aggiornato_il = now()
     where league_id = v_p.league_id and user_id = v_utente;
  end if;
  update public.loot_palloni set aperto_il = now(), premio = v_premio where id = v_p.id;
  return v_premio || jsonb_build_object('pallone', v_p.rarita,
    'dollarone', (select crediti from public.casino_saldi where league_id = v_p.league_id and user_id = v_utente),
    'doppioni', private.loot_doppioni(v_p.league_id, v_utente));
end $function$;

CREATE OR REPLACE FUNCTION public.loot_stato(p_league_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_reg jsonb := private.loot_regole(); v_team bigint; v_livello smallint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then return jsonb_build_object('attivo', false); end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);   -- matura anche i premi partita
  perform private.loot_palloni_partita(p_league_id, v_utente);
  perform private.loot_gettone_iniziale(p_league_id, v_utente);   -- il gettone delle Risorse che ogni squadra riceve una volta
  perform private.loot_premi_stagioni(p_league_id);   -- i PallOni di fine stagione, appena una stagione si conclude
  v_team := v_saldo.team_id;
  select livello_stadio into v_livello from public.team_risorse where team_id = v_team;
  return jsonb_build_object(
    'attivo', true,
    'dollarone', (select crediti from public.casino_saldi where league_id = p_league_id and user_id = v_utente),
    'regole', jsonb_build_object('prezzi', v_reg -> 'prezzi', 'limiti', v_reg -> 'limiti', 'limite_giorno', v_reg -> 'limite_giorno',
                                 'livello_stadio', v_reg -> 'livello_stadio', 'doppioni_per_pallone', 5, 'bustina', v_reg -> 'bustina'),
    'comprati', private.shop_comprati_oggi(p_league_id, v_utente),
    'album', private.album_attivo(p_league_id),
    'bustine', (select bustine_gratis from public.casino_saldi where league_id = p_league_id and user_id = v_utente),
    'comprati_oggi', (select count(*) from public.loot_palloni where league_id = p_league_id and user_id = v_utente and origine = 'shop'
                        and (creato_il at time zone 'Europe/Rome')::date = (now() at time zone 'Europe/Rome')::date),
    'livello_stadio', coalesce(v_livello, 0),
    'palloni', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'rarita', rarita, 'origine', origine, 'creato_il', creato_il) order by creato_il)
                           from public.loot_palloni where league_id = p_league_id and user_id = v_utente and aperto_il is null), '[]'::jsonb),
    'oggetti', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'tipo', o.tipo, 'rarita', o.rarita, 'nome', o.nome, 'dati', o.dati, 'serie', o.serie,
                           'mio', s.oggetto_id is not null, 'quantita', coalesce(s.quantita, 0))
                           order by o.tipo, array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita), o.nome)
                           from public.loot_oggetti o
                           left join public.loot_possesso s on s.league_id = p_league_id and s.user_id = v_utente and s.oggetto_id = o.id
                          where o.attivo), '[]'::jsonb),
    'cimeli', coalesce((select jsonb_agg(private.loot_cimelio_json(c.tipo, c.team_id, c.fixture_id, c.rarita, c.quantita) order by c.ottenuto_il desc)
                          from public.loot_cimeli c where c.league_id = p_league_id and c.user_id = v_utente), '[]'::jsonb),
    'doppioni', private.loot_doppioni(p_league_id, v_utente),
    'coppe', private.loot_coppe(p_league_id, v_team),
    'equip', (select jsonb_build_object('stadio', stadio_id, 'canzone', canzone_id) from public.loot_equip where team_id = v_team));
end $function$;
