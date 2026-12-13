-- Season 4, partita live: chi batte punizioni, angoli e rigori lo sceglie l'allenatore (richiesta del committente,
-- 14/11/2026). La scelta e' della squadra, non della singola giornata: resta finche' non la si cambia. Senza scelta, o
-- se il giocatore scelto non e' in campo, batte il migliore in quel gesto (lo decide il motore, come prima).
-- Le vecchie colonne di lineups (rigorista, punizione_corta...) restano inutilizzate: erano per giornata e non sono
-- mai state riempite.

create table public.team_battitori (
  team_id bigint primary key references public.teams(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  rigori bigint references public.player_instances(id) on delete set null,
  punizioni bigint references public.player_instances(id) on delete set null,
  angoli bigint references public.player_instances(id) on delete set null,
  aggiornati_il timestamptz not null default now()
);
alter table public.team_battitori enable row level security;
grant select on public.team_battitori to anon;
grant select, insert, update, delete on public.team_battitori to authenticated, service_role;

-- li vede solo l'allenatore della squadra: all'avversario non si dice chi tira
create policy team_battitori_lettura on public.team_battitori for select to authenticated
  using (exists (select 1 from public.teams t where t.id = team_id and t.user_id = (select auth.uid())));

-- si scrivono solo da qui: ogni giocatore scelto deve essere della squadra
create or replace function public.salva_battitori(p_league_id bigint, p_rigori bigint default null, p_punizioni bigint default null, p_angoli bigint default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_user uuid := (select auth.uid());
  v_team public.teams;
  v_id bigint;
begin
  if v_user is null then raise exception using errcode = '42501', message = 'Devi accedere prima di scegliere chi batte.'; end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = v_user;
  if not found then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  foreach v_id in array array_remove(array[p_rigori, p_punizioni, p_angoli], null) loop
    if not exists (select 1 from public.player_instances i where i.id = v_id and i.team_id = v_team.id and not i.ritirato) then
      raise exception using errcode = '22023', message = 'Uno dei giocatori scelti non è nella tua rosa.';
    end if;
  end loop;
  insert into public.team_battitori (team_id, league_id, rigori, punizioni, angoli, aggiornati_il)
  values (v_team.id, p_league_id, p_rigori, p_punizioni, p_angoli, now())
  on conflict (team_id) do update set rigori = excluded.rigori, punizioni = excluded.punizioni, angoli = excluded.angoli, aggiornati_il = now();
  return jsonb_build_object('rigori', p_rigori, 'punizioni', p_punizioni, 'angoli', p_angoli);
end;
$$;
revoke all on function public.salva_battitori(bigint, bigint, bigint, bigint) from public, anon;
grant execute on function public.salva_battitori(bigint, bigint, bigint, bigint) to authenticated, service_role;
