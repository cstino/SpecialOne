-- Il nome dell'album nel gioco e' AlbumOne (come nei documenti): anche l'autore del post «album completato».
-- Funzione dalla definizione viva, cambiato solo il nome dell'autore.
CREATE OR REPLACE FUNCTION private.album_controlla_premi(p_league_id bigint, p_user uuid, p_stagione smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t record;
  v_nuovi jsonb := '[]'::jsonb;
  v_nome text;
  v_team_mio bigint;
begin
  for v_t in
    select f.team_id from public.album_figurine f
    where f.league_id = p_league_id and f.stagione = p_stagione and f.tipo in ('stemma', 'giocatore') and not f.aggiornamento
    group by f.team_id
    having bool_and(exists (select 1 from public.album_possesso ap where ap.user_id = p_user and ap.figurina_id = f.id and ap.normali + ap.rare + ap.ultra + ap.ultimate > 0))
  loop
    insert into public.album_premi (league_id, user_id, stagione, chiave) values (p_league_id, p_user, p_stagione, 'pagina:' || v_t.team_id)
    on conflict do nothing;
    if found then
      update public.casino_saldi set crediti = crediti + 200 where league_id = p_league_id and user_id = p_user;
      v_nuovi := v_nuovi || jsonb_build_object('pagina', v_t.team_id);
    end if;
  end loop;
  if not exists (
    select 1 from public.album_figurine f
    where f.league_id = p_league_id and f.stagione = p_stagione and f.tipo in ('stemma', 'giocatore') and not f.aggiornamento
      and not exists (select 1 from public.album_possesso ap where ap.user_id = p_user and ap.figurina_id = f.id and ap.normali + ap.rare + ap.ultra + ap.ultimate > 0))
  then
    insert into public.album_premi (league_id, user_id, stagione, chiave) values (p_league_id, p_user, p_stagione, 'album') on conflict do nothing;
    if found then
      select t.id, t.nome into v_team_mio, v_nome from public.teams t where t.league_id = p_league_id and t.user_id = p_user;
      insert into public.social_posts (league_id, chiave, autore_tipo, autore_nome, team_id, testo, creato_il)
      values (p_league_id, 'album:' || p_stagione || ':' || p_user, 'lega', 'AlbumOne', v_team_mio,
              '📒 ALBUM COMPLETATO! ' || coalesce(v_nome, 'Una squadra') || ' ha attaccato l''ultima figurina della stagione ' || p_stagione || ' 👏', now())
      on conflict do nothing;
      v_nuovi := v_nuovi || jsonb_build_object('album', true);
    end if;
  end if;
  return v_nuovi;
end $function$

;
