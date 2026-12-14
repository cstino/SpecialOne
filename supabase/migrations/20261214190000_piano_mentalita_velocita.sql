-- Piano partita: mentalita' e velocita' di manovra (deciso col committente il 14/12/2026).
-- Le vecchie tattiche della formazione (stile, linea, ampiezza, velocita', fascia d'attacco, portiere) nella partita
-- live non contavano piu' o ripetevano il piano: si tolgono dall'app e al loro posto il piano ha due selettori.
--   mentalita  da -5 (ultra difensiva) a +5 (ultra offensiva), 0 = equilibrata
--   velocita   velocita' di manovra da 0 (lenta, possesso) a 10 (veloce, verticale), 5 = normale
-- Il motore live le legge in preparaSquadra (motore-live/motore.js).

alter table public.team_piano
  add column mentalita smallint not null default 0 check (mentalita between -5 and 5),
  add column velocita smallint not null default 5 check (velocita between 0 and 10);

-- I due valori nuovi sono facoltativi: null = resta quello salvato. Cosi' l'app di prima (che manda solo attacco e
-- difesa) continua a funzionare finche' non si aggiorna.
drop function public.salva_piano(bigint, text, text);
create function public.salva_piano(p_league_id bigint, p_attacco text, p_difesa text,
                                   p_mentalita integer default null, p_velocita integer default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_user uuid := (select auth.uid());
  v_team public.teams;
  v_riga public.team_piano;
begin
  if v_user is null then raise exception using errcode = '42501', message = 'Devi accedere prima di scegliere il piano.'; end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = v_user;
  if not found then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  if p_attacco is null or p_attacco not in ('equilibrato', 'cross', 'tiri', 'area', 'uno', 'lanci')
     or p_difesa is null or p_difesa not in ('equilibrato', 'attendista', 'aggressivo', 'fuorigioco')
     or (p_mentalita is not null and p_mentalita not between -5 and 5)
     or (p_velocita is not null and p_velocita not between 0 and 10) then
    raise exception using errcode = '22023', message = 'Piano non valido.';
  end if;
  insert into public.team_piano (team_id, league_id, attacco, difesa, mentalita, velocita, aggiornato_il)
  values (v_team.id, p_league_id, p_attacco, p_difesa, coalesce(p_mentalita, 0), coalesce(p_velocita, 5), now())
  on conflict (team_id) do update set attacco = excluded.attacco, difesa = excluded.difesa,
    mentalita = coalesce(p_mentalita, public.team_piano.mentalita), velocita = coalesce(p_velocita, public.team_piano.velocita),
    aggiornato_il = now()
  returning * into v_riga;
  return jsonb_build_object('attacco', v_riga.attacco, 'difesa', v_riga.difesa, 'mentalita', v_riga.mentalita, 'velocita', v_riga.velocita);
end;
$$;
revoke all on function public.salva_piano(bigint, text, text, integer, integer) from public, anon;
grant execute on function public.salva_piano(bigint, text, text, integer, integer) to authenticated, service_role;
