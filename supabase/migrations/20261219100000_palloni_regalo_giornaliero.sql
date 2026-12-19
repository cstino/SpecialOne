-- PallOni in regalo ogni giorno (committente, 19/12/2026): 3 PallOni comuni a ogni allenatore di ogni lega con LootOne
-- acceso e non conclusa. Si parte oggi, con una notifica che lo annuncia; i regali dei giorni dopo arrivano senza notifica.
-- Il giro gira ogni ora e regala dalle 9 di Roma in poi, una sola volta al giorno (data di Roma): cosi' il cambio
-- dell'ora legale non sposta niente e, se il Mac e' spento alle 9, il regalo arriva al primo giro utile.
create table if not exists private.palloni_regalo_giorni (
  league_id bigint not null references public.leagues(id) on delete cascade,
  giorno date not null,
  creato_il timestamptz not null default now(),
  primary key (league_id, giorno)
);

create or replace function private.regala_palloni_giornalieri(p_annuncio boolean default false)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_lega record;
  v_t record;
  v_n integer := 0;
begin
  if extract(hour from now() at time zone 'Europe/Rome') < 9 then
    return 0;
  end if;
  for v_lega in
    select l.id from public.leagues l
    where l.lootone_dal is not null and l.lootone_dal <= now() and l.stato <> 'conclusa'
  loop
    insert into private.palloni_regalo_giorni (league_id, giorno) values (v_lega.id, v_oggi)
    on conflict do nothing;
    if not found then
      continue;  -- gia' regalati oggi
    end if;
    for v_t in
      select t.id, t.user_id from public.teams t where t.league_id = v_lega.id and t.user_id is not null
    loop
      insert into public.loot_palloni (league_id, user_id, team_id, rarita, origine, prezzo)
      select v_lega.id, v_t.user_id, v_t.id, 'comune', 'regalo', 0 from generate_series(1, 3);
      if p_annuncio then
        perform private.notifica(v_t.user_id, v_lega.id, 'sistema', '3 PallOni in regalo, ogni giorno',
          'Da oggi ogni giorno trovi 3 PallOni comuni in regalo in LootOne. I primi 3 sono già arrivati: aprili!',
          jsonb_build_object('view', 'lootone'));
      end if;
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $$;

select cron.schedule('palloni-regalo-giornaliero', '5 * * * *', 'select private.regala_palloni_giornalieri()');
