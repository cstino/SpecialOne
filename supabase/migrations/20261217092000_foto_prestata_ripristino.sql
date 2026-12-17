-- Ripristino (committente, 17/12/2026): la foto in prestito torna a valere per ogni giocatore che nasce senza foto,
-- com'era prima di 20261217090000. La modifica non era stata chiesta.
create or replace function private.players_foto_prestata()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare d bigint;
begin
  if new.foto_url is null then
    d := private.donatore_foto_libero();
    if d is not null then
      new.foto_url := (select foto_url from public.players where id = d);
      -- il registro si scrive dopo l'insert (serve l'id del nuovo giocatore)
      perform set_config('private.foto_donatore', d::text, true);
    end if;
  end if;
  return new;
end $function$;
