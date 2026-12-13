-- Partita live: «l'ho vista fino in fondo» (16/11). Chi guarda la propria partita fino al fischio finale deve poter
-- vedere subito il risultato nella scheda, anche se la partita ufficiale non e' ancora registrata (arriva qualche
-- minuto dopo) e anche se nel frattempo cambia pagina o riapre l'app. Prima il segno stava solo nella pagina aperta,
-- e valeva solo restando 20 secondi oltre il fischio: uscendo subito il risultato restava coperto.
create table public.partite_live_viste (
  fixture_id bigint not null references public.fixtures(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  vista_il timestamptz not null default now(),
  primary key (fixture_id, user_id)
);
alter table public.partite_live_viste enable row level security;
create policy partite_live_viste_leggo_le_mie on public.partite_live_viste for select to authenticated using (user_id = (select auth.uid()));
create policy partite_live_viste_segno_le_mie on public.partite_live_viste for insert to authenticated with check (user_id = (select auth.uid()));
grant select on public.partite_live_viste to anon;
grant select, insert, update, delete on public.partite_live_viste to authenticated, service_role;
