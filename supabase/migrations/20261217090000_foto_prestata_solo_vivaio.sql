-- La foto in prestito (private.players_foto_prestata) serve ai ragazzi inventati del vivaio. Con l'importazione dei sei
-- campionati nuovi (17/12/2026: Serie B, Ligue 2, 2. Bundesliga, La Liga 2, Brasile, Argentina) l'avevano presa anche
-- 3.182 giocatori reali: d'ora in poi vale solo per chi nasce nel vivaio, e ai reali appena importati si toglie.
create or replace function private.players_foto_prestata()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare d bigint;
begin
  if new.foto_url is null and coalesce(new.origine_vivaio, false) then
    d := private.donatore_foto_libero();
    if d is not null then
      new.foto_url := (select foto_url from public.players where id = d);
      -- il registro si scrive dopo l'insert (serve l'id del nuovo giocatore)
      perform set_config('private.foto_donatore', d::text, true);
    end if;
  end if;
  return new;
end $function$;

delete from private.foto_prestate fp using public.players p
where p.id = fp.player_id and not p.origine_vivaio and p.creato_il >= '2026-12-17'
  and p.campionato in ('Serie B', 'Ligue 2', '2. Bundesliga', 'La Liga 2', 'Série A', 'Liga Profesional de Fútbol');
update public.players set foto_url = null
where not origine_vivaio and creato_il >= '2026-12-17'
  and campionato in ('Serie B', 'Ligue 2', '2. Bundesliga', 'La Liga 2', 'Série A', 'Liga Profesional de Fútbol');
