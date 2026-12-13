-- ============================================================
--  NOMI DEGLI UNDER SCRITTI DALL'AI, A TEMA CON LA NAZIONALITA' (richiesta del committente del 17/11/2026)
--
--  Prima: 70 nomi x 70 cognomi pescati a caso, senza legame con la nazionalita' («Tiago Fonseca», russo), e i 70
--  nomi di battesimo tornavano di continuo. Ora ogni nazionalita' ha una scorta di nomi inventati dall'AI
--  (funzione edge nomi-under). Ogni nome si usa una volta sola. Il cron riempie le scorte scese sotto meta'.
--  Se l'AI e' ferma i giovani nascono lo stesso, con i nomi di riserva di prima.
-- ============================================================

create table if not exists private.nomi_under (
  id bigint generated always as identity primary key,
  nazionalita text not null,
  nome text not null,
  creato_il timestamptz not null default now(),
  usato_il timestamptz
);
create unique index if not exists nomi_under_nome_uq on private.nomi_under (lower(nome));
create index if not exists nomi_under_liberi_idx on private.nomi_under (nazionalita) where usato_il is null;

-- Quanti nomi liberi tenere per paese: piu' giocatori veri ha quella nazionalita', piu' spesso esce fra gli Under.
create or replace function private.nomi_under_obiettivo(p_giocatori bigint)
returns integer language sql immutable set search_path to '' as $$
  select case when p_giocatori >= 100 then 16 when p_giocatori >= 20 then 8 else 4 end;
$$;

-- Le nazionalita' da rifornire (scorta sotto meta'), al massimo cinque per chiamata (dieci facevano aspettare l'AI oltre due minuti), le piu' scariche per prime.
create or replace function public.nomi_under_richiesti()
returns jsonb language sql security definer set search_path to '' as $$
  with paesi as (
    select p.nazionalita, private.nomi_under_obiettivo(count(*)) as obiettivo,
           (select count(*) from private.nomi_under n where n.nazionalita = p.nazionalita and n.usato_il is null) as liberi
    from public.players p
    where p.nazionalita is not null and not p.origine_vivaio
    group by p.nazionalita
  ), scelti as (
    select nazionalita, obiettivo, liberi from paesi where liberi * 2 < obiettivo
    order by liberi::numeric / obiettivo, obiettivo desc, nazionalita limit 5
  )
  select coalesce(jsonb_agg(jsonb_build_object('nazionalita', nazionalita, 'quanti', obiettivo)), '[]'::jsonb) from scelti;
$$;

-- Aggiunge i nomi tornati dall'AI: solo nazionalita' che esistono, solo «Nome Cognome» puliti, mai un nome gia'
-- portato da un giocatore (vero o del vivaio), mai un doppione.
create or replace function public.nomi_under_aggiungi(p_nomi jsonb)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_aggiunti integer;
begin
  with voci as (
    select btrim(regexp_replace(n.nome, '\s+', ' ', 'g')) as nome, e.elem->>'nazionalita' as nazionalita
    from jsonb_array_elements(coalesce(p_nomi, '[]'::jsonb)) e(elem)
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(e.elem->'nomi') = 'array' then e.elem->'nomi' else '[]'::jsonb end) n(nome)
  ), messi as (
    insert into private.nomi_under (nazionalita, nome)
    select distinct on (lower(v.nome)) v.nazionalita, v.nome
    from voci v
    where char_length(v.nome) between 5 and 28
      and v.nome ~ '^[[:alpha:]][[:alpha:]''.-]*( [[:alpha:]][[:alpha:]''.-]*){1,2}$'
      and exists (select 1 from public.players p where p.nazionalita = v.nazionalita)
      and not exists (select 1 from public.players p where lower(p.nome) = lower(v.nome))
    order by lower(v.nome)
    on conflict do nothing
    returning 1
  )
  select count(*) into v_aggiunti from messi;
  return v_aggiunti;
end
$$;

revoke all on function public.nomi_under_richiesti() from public, anon, authenticated;
revoke all on function public.nomi_under_aggiungi(jsonb) from public, anon, authenticated;
grant execute on function public.nomi_under_richiesti() to service_role;
grant execute on function public.nomi_under_aggiungi(jsonb) to service_role;

-- Il cron: ogni dieci minuti, se qualche scorta e' sotto meta', chiama la funzione edge. Fermo attorno alla partita
-- e all'estrazione delle 22:30, per non pesare sul Mac in quel momento.
create or replace function private.lancia_nomi_under()
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_chiave text;
  v_ora time := (now() at time zone 'Europe/Rome')::time;
begin
  if v_ora >= time '21:45' and v_ora < time '22:50' then return 0; end if;
  if public.nomi_under_richiesti() = '[]'::jsonb then return 0; end if;
  select decrypted_secret into v_chiave from vault.decrypted_secrets where name = 'chiave_simulazione';
  if v_chiave is null then return 0; end if;
  perform net.http_post(
    url := 'http://api-gw:8000/functions/v1/nomi-under',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
    timeout_milliseconds := 90000
  );
  return 1;
end
$$;

select cron.unschedule('nomi-under') where exists (select 1 from cron.job where jobname = 'nomi-under');
select cron.schedule('nomi-under', '*/10 * * * *', 'select private.lancia_nomi_under();');

-- Chi genera i giovani: uguale a prima (definizione viva riletta il 17/11), cambia solo la scelta del nome.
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
  v_potential := case
    when random() < 0.55 then round(v_overall + 8 + random() * 14)
    when random() < 0.84 then round(74 + random() * 10)
    else round(85 + random() * 9)
  end;
  v_potential := greatest(v_overall + 5, least(94, v_potential))::smallint;

  select nazionalita into v_nazionalita
  from public.players where nazionalita is not null order by random() limit 1;

  -- Nome mai visto fra gli under della lega (fino a 30 tentativi: con 70x70
  -- combinazioni e poche decine di under vivi si trova quasi sempre al primo).
  -- Dal 17/11/2026: prima si prova un nome scritto dall'AI per QUESTA nazionalita' (private.nomi_under), mai usato
  -- e che nessun giocatore porta gia'. Solo se la scorta di quel paese e' vuota si torna alle liste di riserva.
  update private.nomi_under n set usato_il = now()
   where n.id = (select s.id from private.nomi_under s
                  where s.nazionalita = v_nazionalita and s.usato_il is null
                    and not exists (select 1 from public.players q where lower(q.nome) = lower(s.nome))
                  order by random() limit 1 for update skip locked)
  returning n.nome into v_nome;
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
  v_foto := private.volto_libero_under(p_league_id);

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
