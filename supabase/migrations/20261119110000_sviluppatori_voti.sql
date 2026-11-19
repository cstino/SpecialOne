-- Menu «Sviluppatore» (19/11, richiesta del committente): chi aiuta nello sviluppo vede tutte le arene e tutte le
-- frasi dell'allenatore, da' a ognuna un voto da 1 a 10 e ne suggerisce la rarita'. Solo nell'app di anteprima
-- (Season 4) e solo per chi sta in public.sviluppatori. I voti non cambiano niente nel gioco: li legge il committente.

create table public.sviluppatori (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  aggiunto_il timestamptz not null default now()
);
alter table public.sviluppatori enable row level security;
-- ognuno vede solo se stesso: e' quello che serve al menu per sapere se mostrare la voce
create policy sviluppatori_io on public.sviluppatori for select to authenticated using (user_id = (select auth.uid()));
grant select on public.sviluppatori to anon;
grant select, insert, update, delete on public.sviluppatori to authenticated, service_role;

insert into public.sviluppatori (user_id, nome) values
  ('5ef47be9-3b4f-40c3-86e4-03a7bb3ec266', 'Committente'),
  ('e80c2d2a-9524-4385-a1b4-f95a1fdcbea4', 'Maudit');

create table public.sviluppo_voti (
  user_id uuid not null references public.sviluppatori (user_id) on delete cascade,
  oggetto_id text not null,            -- id di loot_oggetti (stadio-…, frase-…) o della frase base (base-…)
  voto smallint check (voto between 1 and 10),
  rarita text check (rarita in ('base', 'comune', 'rara', 'ultimate', 'special')),
  aggiornato_il timestamptz not null default now(),
  primary key (user_id, oggetto_id)
);
alter table public.sviluppo_voti enable row level security;
-- si legge e si scrive solo passando dalle funzioni qui sotto
grant select on public.sviluppo_voti to anon;
grant select, insert, update, delete on public.sviluppo_voti to authenticated, service_role;

-- Tutto quello che il menu mostra: arene e frasi (anche le dodici base) e i voti di tutti gli sviluppatori.
create or replace function public.sviluppo_elenco()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if not exists (select 1 from public.sviluppatori where user_id = auth.uid()) then
    raise exception 'Questa pagina è solo per gli sviluppatori.';
  end if;
  return jsonb_build_object(
    'io', auth.uid(),
    'stadi', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'dati', o.dati)
      order by array_position(array['comune','rara','ultimate','special'], o.rarita), o.nome)
      from public.loot_oggetti o where o.tipo = 'stadio'), '[]'::jsonb),
    'frasi', coalesce((select jsonb_agg(x order by x->>'ordine', x->>'nome') from (
        select jsonb_build_object('id', b->>'id', 'nome', b->>'nome', 'rarita', 'base', 'verso', b->>'verso', 'barra', (b->>'barra')::int, 'ordine', '0') as x
        from jsonb_array_elements(private.loot_frasi_base()) b
        union all
        select jsonb_build_object('id', o.id, 'nome', o.nome, 'rarita', o.rarita, 'verso', o.dati->>'verso', 'barra', (o.dati->>'barra')::int,
          'ordine', array_position(array['comune','rara','ultimate','special'], o.rarita)::text)
        from public.loot_oggetti o where o.tipo = 'frase') f), '[]'::jsonb),
    'voti', coalesce((select jsonb_agg(jsonb_build_object('chi', s.nome, 'mio', v.user_id = auth.uid(), 'oggetto', v.oggetto_id, 'voto', v.voto, 'rarita', v.rarita))
      from public.sviluppo_voti v join public.sviluppatori s on s.user_id = v.user_id), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.sviluppo_elenco() from public, anon;
grant execute on function public.sviluppo_elenco() to authenticated;

-- Il voto e la rarita' suggerita di un oggetto: null toglie. Senza ne' voto ne' rarita' la riga sparisce.
create or replace function public.sviluppo_vota(p_oggetto_id text, p_voto int, p_rarita text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not exists (select 1 from public.sviluppatori where user_id = auth.uid()) then
    raise exception 'Questa pagina è solo per gli sviluppatori.';
  end if;
  if p_voto is not null and (p_voto < 1 or p_voto > 10) then raise exception 'Il voto va da 1 a 10.'; end if;
  if not (exists (select 1 from public.loot_oggetti where id = p_oggetto_id and tipo in ('stadio', 'frase'))
       or exists (select 1 from jsonb_array_elements(private.loot_frasi_base()) b where b->>'id' = p_oggetto_id)) then
    raise exception 'Oggetto sconosciuto.';
  end if;
  if p_rarita = 'base' and p_oggetto_id like 'stadio-%' then raise exception 'Un''arena non può essere base.'; end if;
  if p_voto is null and p_rarita is null then
    delete from public.sviluppo_voti where user_id = auth.uid() and oggetto_id = p_oggetto_id;
    return;
  end if;
  insert into public.sviluppo_voti (user_id, oggetto_id, voto, rarita) values (auth.uid(), p_oggetto_id, p_voto, p_rarita)
  on conflict (user_id, oggetto_id) do update set voto = excluded.voto, rarita = excluded.rarita, aggiornato_il = now();
end;
$$;
revoke all on function public.sviluppo_vota(text, int, text) from public, anon;
grant execute on function public.sviluppo_vota(text, int, text) to authenticated;
