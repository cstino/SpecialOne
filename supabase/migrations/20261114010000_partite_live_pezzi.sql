-- Partita live, tappa 2: il flusso (campo-live/flusso.js). La partita calcolata dal server e' tagliata in pezzi di
-- pochi secondi veri; il telefono riceve solo quelli fino a poco oltre l'istante che sta guardando, cosi' nessuno
-- puo' leggersi il futuro. Solo leghe con leagues.partita_live (oggi LegaBot).

create table if not exists public.partite_live_pezzi (
  fixture_id bigint not null references public.partite_live(fixture_id) on delete cascade,
  tm smallint not null,            -- 0 primo tempo, 1 secondo
  k smallint not null,             -- numero del pezzo dentro il tempo
  dati jsonb not null,             -- il pezzo (vedi taglia in campo-live/flusso.js)
  primary key (fixture_id, tm, k)
);
grant select on public.partite_live_pezzi to anon;
grant select, insert, update, delete on public.partite_live_pezzi to authenticated, service_role;
-- nessuna policy: i pezzi escono solo da partita_live_guarda, che controlla l'orologio
alter table public.partite_live_pezzi enable row level security;

-- chi e' in campo e in panchina, per disegnare (nomi, numeri, ruolo): si puo' mostrare dal calcio d'inizio
alter table public.partite_live add column if not exists giocatori jsonb;

-- I tempi della diretta. Devono restare uguali a campo-live/flusso.js (FLUSSO) e campo-live/regia.js (REGIA.SEC_TEMPO).
create or replace function private.partita_live_tempi()
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('pezzo', 2, 'orizzonte', 4, 'tempo', 150, 'intervallo', 20)
$$;

-- Quello che un allenatore della lega puo' vedere ADESSO di una partita live: niente prima del calcio d'inizio,
-- poi i pezzi che cominciano entro l'orizzonte. p_da_tm / p_da_k: solo i pezzi da li' in poi (quelli gia' ricevuti
-- non cambiano mai, quindi il telefono chiede sempre e solo il seguito).
create or replace function public.partita_live_guarda(p_fixture_id bigint, p_da_tm integer default 0, p_da_k integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pl public.partite_live;
  v_t jsonb := private.partita_live_tempi();
  v_passati numeric;
  v_pezzi jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Devi essere autenticato.';
  end if;
  select * into v_pl from public.partite_live where fixture_id = p_fixture_id;
  if not found then
    return jsonb_build_object('stato', 'assente');
  end if;
  if not exists (select 1 from public.teams t where t.league_id = v_pl.league_id and t.user_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'Non fai parte di questa lega.';
  end if;
  if v_pl.inizio is null then
    return jsonb_build_object('stato', 'assente');
  end if;

  v_passati := extract(epoch from (clock_timestamp() - v_pl.inizio));
  -- prima del calcio d'inizio le formazioni restano coperte: si sa solo quando comincia
  if v_passati < -(v_t->>'orizzonte')::numeric then
    return jsonb_build_object('stato', 'attesa', 'inizio', v_pl.inizio, 'ora', clock_timestamp(), 'tempi', v_t);
  end if;

  select coalesce(jsonb_agg(z.dati order by z.tm, z.k), '[]'::jsonb) into v_pezzi
  from public.partite_live_pezzi z
  where z.fixture_id = p_fixture_id
    and (z.tm > p_da_tm or (z.tm = p_da_tm and z.k >= p_da_k))
    and z.tm * ((v_t->>'tempo')::numeric + (v_t->>'intervallo')::numeric) + z.k * (v_t->>'pezzo')::numeric
        <= v_passati + (v_t->>'orizzonte')::numeric;

  return jsonb_build_object(
    'stato', case when v_passati >= 2 * (v_t->>'tempo')::numeric + (v_t->>'intervallo')::numeric then 'finita' else 'in_corso' end,
    'inizio', v_pl.inizio, 'ora', clock_timestamp(), 'tempi', v_t, 'versione', v_pl.versione,
    'giocatori', v_pl.giocatori,
    'squadre', (select jsonb_agg(jsonb_build_object('nome', s->>'nome', 'sigla', s->>'sigla') order by o) from jsonb_array_elements(v_pl.squadre) with ordinality as x(s, o)),
    'pezzi', v_pezzi
  );
end;
$$;

revoke all on function public.partita_live_guarda(bigint, integer, integer) from public, anon;
grant execute on function public.partita_live_guarda(bigint, integer, integer) to authenticated;
