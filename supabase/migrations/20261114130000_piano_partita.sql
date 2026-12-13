-- Season 4, partita live: il piano partita (deciso col committente il 14/11/2026). Due sole scelte, una per fase:
-- il piano d'attacco e lo stile di difesa. Come i battitori, la scelta e' della squadra e resta finche' non la si
-- cambia. I nomi sono quelli di PIANI e DIFESE in motore-live/base.js (sincronizzati a mano).

create table public.team_piano (
  team_id bigint primary key references public.teams(id) on delete cascade,
  league_id bigint not null references public.leagues(id) on delete cascade,
  attacco text not null default 'equilibrato' check (attacco in ('equilibrato', 'cross', 'tiri', 'area', 'uno', 'lanci')),
  difesa text not null default 'equilibrato' check (difesa in ('equilibrato', 'attendista', 'aggressivo', 'fuorigioco')),
  aggiornato_il timestamptz not null default now()
);
alter table public.team_piano enable row level security;
grant select on public.team_piano to anon;
grant select, insert, update, delete on public.team_piano to authenticated, service_role;

-- lo vede solo l'allenatore della squadra: all'avversario non si dice come si gioca
create policy team_piano_lettura on public.team_piano for select to authenticated
  using (exists (select 1 from public.teams t where t.id = team_id and t.user_id = (select auth.uid())));

-- si scrive solo da qui
create or replace function public.salva_piano(p_league_id bigint, p_attacco text, p_difesa text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_user uuid := (select auth.uid());
  v_team public.teams;
begin
  if v_user is null then raise exception using errcode = '42501', message = 'Devi accedere prima di scegliere il piano.'; end if;
  select * into v_team from public.teams where league_id = p_league_id and user_id = v_user;
  if not found then raise exception using errcode = '42501', message = 'Non hai una squadra in questa lega.'; end if;
  if p_attacco is null or p_attacco not in ('equilibrato', 'cross', 'tiri', 'area', 'uno', 'lanci')
     or p_difesa is null or p_difesa not in ('equilibrato', 'attendista', 'aggressivo', 'fuorigioco') then
    raise exception using errcode = '22023', message = 'Piano non valido.';
  end if;
  insert into public.team_piano (team_id, league_id, attacco, difesa, aggiornato_il)
  values (v_team.id, p_league_id, p_attacco, p_difesa, now())
  on conflict (team_id) do update set attacco = excluded.attacco, difesa = excluded.difesa, aggiornato_il = now();
  return jsonb_build_object('attacco', p_attacco, 'difesa', p_difesa);
end;
$$;
revoke all on function public.salva_piano(bigint, text, text) from public, anon;
grant execute on function public.salva_piano(bigint, text, text) to authenticated, service_role;
