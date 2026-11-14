-- Partita live, tappa 4 (lato server): gli ordini dal telefono. Un ordine vale dal primo pezzo che nessuno ha ancora
-- ricevuto; mentre il server rigioca la partita, i pezzi da li' in poi restano «bloccati» (non si consegnano), cosi'
-- nessun telefono puo' ricevere un pezzo vecchio che sta per essere riscritto.
alter table public.partite_live add column if not exists blocco_tm smallint;
alter table public.partite_live add column if not exists blocco_k smallint;
alter table public.partite_live add column if not exists blocco_il timestamptz;
comment on column public.partite_live.blocco_tm is 'Un ordine e'' in lavorazione: i pezzi da (blocco_tm, blocco_k) in poi non si consegnano finche'' il server non li ha riscritti. Un blocco piu'' vecchio di 20 secondi e'' un ricalcolo morto e non vale piu''.';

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
  v_bloccato boolean;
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

  v_bloccato := v_pl.blocco_tm is not null and v_pl.blocco_il > clock_timestamp() - interval '20 seconds';
  select coalesce(jsonb_agg(z.dati order by z.tm, z.k), '[]'::jsonb) into v_pezzi
  from public.partite_live_pezzi z
  where z.fixture_id = p_fixture_id
    and (z.tm > p_da_tm or (z.tm = p_da_tm and z.k >= p_da_k))
    and z.tm * ((v_t->>'tempo')::numeric + (v_t->>'intervallo')::numeric) + z.k * (v_t->>'pezzo')::numeric
        <= v_passati + (v_t->>'orizzonte')::numeric
    and not (v_bloccato and (z.tm > v_pl.blocco_tm or (z.tm = v_pl.blocco_tm and z.k >= v_pl.blocco_k)));

  return jsonb_build_object(
    'stato', case when v_passati >= 2 * (v_t->>'tempo')::numeric + (v_t->>'intervallo')::numeric then 'finita' else 'in_corso' end,
    'inizio', v_pl.inizio, 'ora', clock_timestamp(), 'tempi', v_t, 'versione', v_pl.versione,
    'giocatori', v_pl.giocatori,
    'squadre', (select jsonb_agg(jsonb_build_object('nome', s->>'nome', 'sigla', s->>'sigla') order by o) from jsonb_array_elements(v_pl.squadre) with ordinality as x(s, o)),
    -- da che parte sta chi guarda: 0 casa, 1 ospite, null se la partita non e' sua (serve al pannello degli ordini)
    'lato', (select case when f.home_team_id = t.id then 0 else 1 end from public.fixtures f join public.teams t on t.id in (f.home_team_id, f.away_team_id)
             where f.id = p_fixture_id and t.user_id = auth.uid() limit 1),
    'pezzi', v_pezzi
  );
end;
$$;
