-- Season 4, LootOne (richieste del committente del 16/11).
-- 1) La pagina Stadio riceve anche tutte le riprese di ogni arena (dati), per aprirne la scheda con la galleria.
-- 2) I biglietti delle partite sono Comuni (stagione regolare) o al massimo Rari (qualunque partita dei playoff):
--    non esistono piu' biglietti Ultimate o Special; quelli gia' trovati diventano Rari.
-- 3) Non esistono piu' canzoni Comuni: le diciassette che lo erano diventano Rare.

CREATE OR REPLACE FUNCTION public.prepartita_stato(p_league_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_utente uuid := (select auth.uid()); v_team bigint; v_livello smallint; v_reg jsonb := private.loot_regole();
begin
  if v_utente is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if not private.loot_attivo(p_league_id) then return jsonb_build_object('attivo', false); end if;
  select t.id into v_team from public.teams t where t.league_id = p_league_id and t.user_id = v_utente and t.attiva;
  if v_team is null then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  select coalesce(livello_stadio, 0) into v_livello from public.team_risorse where team_id = v_team;
  return jsonb_build_object(
    'attivo', true, 'livello_stadio', coalesce(v_livello, 0), 'max_frasi', 8,
    'stadi', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'img', o.dati ->> 'img', 'dati', o.dati,
                          'serve', (v_reg -> 'livello_stadio' ->> o.rarita)::integer)
                          order by array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita) desc, o.nome)
                         from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                        where s.league_id = p_league_id and s.user_id = v_utente and o.tipo = 'stadio' and o.attivo), '[]'::jsonb),
    'canzoni', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'file', o.dati ->> 'file')
                          order by array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita) desc, o.nome)
                         from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                        where s.league_id = p_league_id and s.user_id = v_utente and o.tipo = 'canzone' and o.attivo), '[]'::jsonb),
    'frasi', (select jsonb_agg(b || jsonb_build_object('rarita', null, 'base', true) order by pos)
                from jsonb_array_elements(private.loot_frasi_base()) with ordinality as x(b, pos))
          || coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'base', false,
                          'verso', o.dati ->> 'verso', 'barra', (o.dati ->> 'barra')::integer)
                          order by array_position(array['comune', 'rara', 'ultimate', 'special'], o.rarita) desc, o.nome)
                         from public.loot_possesso s join public.loot_oggetti o on o.id = s.oggetto_id
                        where s.league_id = p_league_id and s.user_id = v_utente and o.tipo = 'frase' and o.attivo), '[]'::jsonb),
    'totali', (select jsonb_object_agg(tipo, n) from (select tipo, count(*) as n from public.loot_oggetti
                where attivo and tipo in ('stadio', 'canzone', 'frase') group by tipo) c),
    'equip', jsonb_build_object(
      'stadio', (select stadio_id from public.loot_equip where team_id = v_team),
      'canzone', (select canzone_id from public.loot_equip where team_id = v_team),
      'frasi', to_jsonb(private.loot_frasi_squadra(p_league_id, v_utente, v_team))));
end $function$;

create or replace function private.loot_rarita_biglietto(p_tie_id bigint)
 returns text
 language sql
 stable
 set search_path to ''
as $function$
  select case when p_tie_id is null then 'comune' else 'rara' end
$function$;

update public.loot_cimeli set rarita = 'rara' where tipo = 'biglietto' and rarita in ('ultimate', 'special');

update public.loot_oggetti set rarita = 'rara' where tipo = 'canzone' and rarita = 'comune';
