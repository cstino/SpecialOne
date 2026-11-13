-- ShopOne (13/11/2026, richiesta del committente): il negozio diventa una pagina a parte, col carrello.
-- Ogni giorno (giorno di Roma) si possono comprare 5 PallOni Comuni, 3 Rari, 1 Ultimate e 1 Special; nello stesso
-- carrello ci stanno anche le bustine di figurine, che finiscono fra quelle da aprire nell'album.
-- I premi dei PallOni Comuni e Rari salgono: con i prezzi di prima due bustine da un Raro valevano meno della meta'
-- del pallone. Ora il Raro costa 500 e rende 3 bustine (750) oppure 300-800 $One; il Comune costa 250 e rende una
-- bustina (250) oppure 100-350 $One.

create or replace function private.loot_regole() returns jsonb language sql immutable set search_path to '' as $$
  select '{
    "prezzi": {"comune": 250, "rara": 500, "ultimate": 1000, "special": 2500},
    "limiti": {"comune": 5, "rara": 3, "ultimate": 1, "special": 1},
    "limite_giorno": 10,
    "bustina": {"prezzo": 250, "massimo": 20},
    "fasce": {
      "comune":   {"comune": 82, "rara": 15, "ultimate": 2.7, "special": 0.3},
      "rara":     {"rara": 88, "ultimate": 11, "special": 1},
      "ultimate": {"ultimate": 93, "special": 7},
      "special":  {"special": 100}
    },
    "premi": {
      "comune":   {"monete": 45, "bustine": 20, "oggetto": 35, "monete_da": 100, "monete_a": 350, "bustine_n": 1},
      "rara":     {"monete": 30, "bustine": 20, "oggetto": 50, "monete_da": 300, "monete_a": 800, "bustine_n": 3},
      "ultimate": {"monete": 0,  "bustine": 0,  "oggetto": 100},
      "special":  {"monete": 0,  "bustine": 0,  "oggetto": 100}
    },
    "rimborso": {"comune": 50, "rara": 200, "ultimate": 800, "special": 2000},
    "livello_stadio": {"comune": 0, "rara": 3, "ultimate": 6, "special": 9}
  }'::jsonb
$$;

-- Quanti PallOni ha gia' comprato oggi l'allenatore, per rarita'.
create or replace function private.shop_comprati_oggi(p_league_id bigint, p_user uuid) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_object_agg(r.rarita, coalesce(c.n, 0))
    from unnest(array['comune', 'rara', 'ultimate', 'special']) as r(rarita)
    left join (select rarita, count(*)::integer as n from public.loot_palloni
                where league_id = p_league_id and user_id = p_user and origine = 'shop'
                  and (creato_il at time zone 'Europe/Rome')::date = (now() at time zone 'Europe/Rome')::date
                group by rarita) c on c.rarita = r.rarita
$$;

-- Il carrello: {"comune": 2, "rara": 1, "bustine": 4}. Si paga tutto insieme o niente.
create or replace function public.shop_compra(p_league_id bigint, p_carrello jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_reg jsonb := private.loot_regole(); v_oggi jsonb;
  v_r text; v_n integer; v_bustine integer; v_totale bigint := 0; v_palloni integer := 0; v_nomi jsonb := '{"comune": "Comuni", "rara": "Rari", "ultimate": "Ultimate", "special": "Special"}';
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then raise exception using errcode = '42501', message = 'Lo ShopOne non è aperto in questa lega.'; end if;
  if p_carrello is null or jsonb_typeof(p_carrello) <> 'object' then raise exception using errcode = '22023', message = 'Il carrello è vuoto.'; end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);
  select * into v_saldo from public.casino_saldi where league_id = p_league_id and user_id = v_utente for update;
  v_oggi := private.shop_comprati_oggi(p_league_id, v_utente);
  foreach v_r in array array['comune', 'rara', 'ultimate', 'special'] loop
    v_n := greatest(0, coalesce((p_carrello ->> v_r)::integer, 0));
    if v_n = 0 then continue; end if;
    if (v_oggi ->> v_r)::integer + v_n > (v_reg -> 'limiti' ->> v_r)::integer then
      raise exception using errcode = '22023', message = format('PallOni %s: oggi ne puoi comprare ancora %s.', v_nomi ->> v_r,
        greatest(0, (v_reg -> 'limiti' ->> v_r)::integer - (v_oggi ->> v_r)::integer));
    end if;
    v_totale := v_totale + v_n * (v_reg -> 'prezzi' ->> v_r)::integer; v_palloni := v_palloni + v_n;
  end loop;
  v_bustine := greatest(0, coalesce((p_carrello ->> 'bustine')::integer, 0));
  if v_bustine > 0 then
    if not private.album_attivo(p_league_id) then raise exception using errcode = '22023', message = 'In questa lega non c''è l''album.'; end if;
    if v_bustine > (v_reg -> 'bustina' ->> 'massimo')::integer then
      raise exception using errcode = '22023', message = format('Al massimo %s bustine per acquisto.', v_reg -> 'bustina' ->> 'massimo');
    end if;
    v_totale := v_totale + v_bustine * (v_reg -> 'bustina' ->> 'prezzo')::integer;
  end if;
  if v_palloni = 0 and v_bustine = 0 then raise exception using errcode = '22023', message = 'Il carrello è vuoto.'; end if;
  if v_saldo.crediti < v_totale then
    raise exception using errcode = '22023', message = format('Non bastano i $One: servono %s, ne hai %s.', v_totale, v_saldo.crediti);
  end if;
  update public.casino_saldi set crediti = crediti - v_totale, bustine_gratis = bustine_gratis + v_bustine, aggiornato_il = now()
   where league_id = p_league_id and user_id = v_utente;
  foreach v_r in array array['comune', 'rara', 'ultimate', 'special'] loop
    v_n := greatest(0, coalesce((p_carrello ->> v_r)::integer, 0));
    if v_n > 0 then
      insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine, prezzo)
      select p_league_id, v_utente, v_saldo.team_id, v_r, 'shop', (v_reg -> 'prezzi' ->> v_r)::integer from generate_series(1, v_n);
    end if;
  end loop;
  return jsonb_build_object('speso', v_totale, 'palloni', v_palloni, 'bustine', v_bustine, 'dollarone', v_saldo.crediti - v_totale);
end $$;
revoke all on function public.shop_compra(bigint, jsonb) from public, anon;
grant execute on function public.shop_compra(bigint, jsonb) to authenticated;

-- Il vecchio acquisto di un PallOne alla volta passa dal carrello: stessi prezzi e stessi limiti.
create or replace function public.loot_compra(p_league_id bigint, p_rarita text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if p_rarita is null or p_rarita not in ('comune', 'rara', 'ultimate', 'special') then raise exception using errcode = '22023', message = 'Questo PallOne non si può comprare.'; end if;
  return public.shop_compra(p_league_id, jsonb_build_object(p_rarita, 1));
end $$;

-- Lo stato dice anche: i limiti per rarita', quanti se ne sono comprati oggi, se c'e' l'album, le bustine da aprire.
create or replace function public.loot_stato(p_league_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_utente uuid := (select auth.uid()); v_saldo public.casino_saldi; v_reg jsonb := private.loot_regole(); v_team bigint; v_livello smallint;
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then return jsonb_build_object('attivo', false); end if;
  v_saldo := private.casino_saldo(p_league_id, v_utente);   -- matura anche i premi partita
  perform private.loot_palloni_partita(p_league_id, v_utente);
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
end $$;
