-- Partita live: infortuni con la scelta dell'allenatore (16/11). Quando guida l'allenatore, il sostituto lo sceglie
-- lui durante la sosta: i pezzi in cui entra il cambio portano «nonPrima» (secondi veri dal calcio d'inizio) e non
-- si consegnano a nessuno prima di quell'istante. Senza, i telefoni riceverebbero il cambio deciso dal secondo con
-- quattro secondi d'anticipo, e la scelta dell'allenatore non potrebbe piu' cambiarlo.

CREATE OR REPLACE FUNCTION public.partita_live_guarda(p_fixture_id bigint, p_da_tm integer DEFAULT 0, p_da_k integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pl public.partite_live;
  v_t jsonb := private.partita_live_tempi();
  v_o jsonb;
  v_durata numeric;
  v_passati numeric;
  v_pezzi jsonb;
  v_bloccato boolean;
  v_lato integer;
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

  v_o := private.partita_live_orario(v_pl.orario);
  v_durata := private.partita_live_durata(v_pl.orario);
  v_passati := extract(epoch from (clock_timestamp() - v_pl.inizio));
  -- prima del calcio d'inizio le formazioni restano coperte: si sa solo quando comincia
  if v_passati < -(v_t->>'orizzonte')::numeric then
    return jsonb_build_object('stato', 'attesa', 'inizio', v_pl.inizio, 'ora', clock_timestamp(), 'tempi', v_t, 'intro', 40,
      'presentazione', case when v_passati >= -45 then v_pl.presentazione end);
  end if;

  -- da che parte sta chi guarda: 0 casa, 1 ospite, null se la partita non e' sua (serve al pannello degli ordini)
  select case when f.home_team_id = t.id then 0 else 1 end into v_lato
  from public.fixtures f join public.teams t on t.id in (f.home_team_id, f.away_team_id)
  where f.id = p_fixture_id and t.user_id = auth.uid() limit 1;

  v_bloccato := v_pl.blocco_tm is not null and v_pl.blocco_il > clock_timestamp() - interval '20 seconds';
  -- un pezzo si consegna quando manca meno dell'orizzonte al suo inizio: l'inizio del suo tempo piu' k pezzi
  select coalesce(jsonb_agg(z.dati order by z.tm, z.k), '[]'::jsonb) into v_pezzi
  from public.partite_live_pezzi z
  where z.fixture_id = p_fixture_id
    and (z.tm > p_da_tm or (z.tm = p_da_tm and z.k >= p_da_k))
    and z.tm < jsonb_array_length(v_o)
    and (v_o->z.tm->>'da')::numeric + z.k * (v_t->>'pezzo')::numeric <= v_passati + (v_t->>'orizzonte')::numeric
    -- il cancello (campo-live/flusso.js): dopo un infortunio con la scelta dell'allenatore, i pezzi in cui entra il
    -- cambio non si consegnano prima che la scelta sia chiusa
    and coalesce((z.dati->>'nonPrima')::numeric, -1) <= v_passati
    and not (v_bloccato and (z.tm > v_pl.blocco_tm or (z.tm = v_pl.blocco_tm and z.k >= v_pl.blocco_k)));

  return jsonb_build_object(
    'stato', case when v_passati >= v_durata then 'finita' else 'in_corso' end,
    'inizio', v_pl.inizio, 'ora', clock_timestamp(), 'tempi', v_t, 'versione', v_pl.versione,
    -- l'orario, un tempo alla volta: i due regolamentari sempre, i successivi solo quando il precedente e' finito
    'orario', (select jsonb_agg(e order by o) from jsonb_array_elements(v_o) with ordinality as x(e, o)
               where o <= 2 or v_passati >= (v_o->(o - 2)::int->>'da')::numeric + (v_o->(o - 2)::int->>'dur')::numeric),
    -- la partita puo' andare oltre il novantesimo (eliminatorie): finito un tempo, il telefono aspetta il verdetto
    'prolungabile', coalesce((v_pl.opzioni->>'supplementari')::boolean, false),
    'giocatori', v_pl.giocatori,
    'squadre', (select jsonb_agg(jsonb_build_object('nome', s->>'nome', 'sigla', s->>'sigla') order by o) from jsonb_array_elements(v_pl.squadre) with ordinality as x(s, o)),
    'lato', v_lato,
    -- le frasi veloci: a tutti le ultime dette (la pagina mostra solo quelle che non ha ancora visto); a ogni
    -- allenatore lo stato del suo arbitro, mai quello dell'avversario
    'frasi', (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from (select x, o from jsonb_array_elements(v_pl.frasi) with ordinality as t(x, o) order by o desc limit 6) u),
    'arbitro', case when v_lato is not null then v_pl.arbitro -> v_lato end,
    -- a partita finita si riconsegna anche la presentazione: serve a chi la rivede dall'intro
    'presentazione', case when v_passati >= v_durata then v_pl.presentazione end,
    'pezzi', v_pezzi
  );
end;
$function$;
