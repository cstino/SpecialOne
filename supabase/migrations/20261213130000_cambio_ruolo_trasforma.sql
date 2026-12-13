-- Cambio di ruolo che trasforma davvero il giocatore (richiesta del committente, 13/12/2026).
--
-- Prima: a fine training cambiava solo il ruolo principale (posizioni_override); attributi e overall restavano
-- quelli del vecchio ruolo. Ora:
--   1. a fine training il cambio NON si applica da solo: resta "pronto" (cambi_ruolo.pronto_il) e l'allenatore
--      riceve l'avviso e lo conferma con un bottone (public.conferma_cambio_ruolo);
--   2. alla conferma gli attributi si trasformano in un colpo: salgono quelli che contano nel nuovo ruolo e
--      scendono un poco quelli tipici del vecchio, tarati perche' l'overall nel nuovo ruolo torni uguale a
--      quello di prima. L'overall del giocatore non cambia: cambiano le sue caratteristiche.
--
-- I pesi dell'overall per ruolo sono ricavati dal catalogo FC 26 (5.403 giocatori di movimento, regressione
-- lineare con pesi non negativi): ridanno l'overall vero con un errore medio fra 0,3 e 1,2 punti.
-- Gli spostamenti entrano in player_instances.piano_scostamenti, gli scostamenti fissi che
-- private.attributi_istanza somma gia' per tutti (motore, scheda, figurine): nessuna formula del motore cambia.
-- Il vivaio resta com'era (cambio immediato, senza trasformazione).

create table if not exists private.pesi_overall_ruolo (
  gruppo text not null,
  attributo text not null,
  peso numeric not null,
  primary key (gruppo, attributo)
);
grant select on private.pesi_overall_ruolo to service_role;

delete from private.pesi_overall_ruolo;
insert into private.pesi_overall_ruolo (gruppo, attributo, peso) values
  ('CB', 'attacking_heading_accuracy', 0.092),
  ('CB', 'short_passing', 0.0661),
  ('CB', 'skill_ball_control', 0.0361),
  ('CB', 'movement_sprint_speed', 0.0147),
  ('CB', 'movement_reactions', 0.0684),
  ('CB', 'power_jumping', 0.0283),
  ('CB', 'stamina', 0.0111),
  ('CB', 'power_strength', 0.0753),
  ('CB', 'mentality_aggression', 0.067),
  ('CB', 'mentality_interceptions', 0.1099),
  ('CB', 'mentality_composure', 0.0068),
  ('CB', 'defending_marking_awareness', 0.1239),
  ('CB', 'standing_tackle', 0.1765),
  ('CB', 'defending_sliding_tackle', 0.0956),
  ('CB', '_costante', 2.239),
  ('FB', 'attacking_crossing', 0.082),
  ('FB', 'attacking_heading_accuracy', 0.042),
  ('FB', 'short_passing', 0.0855),
  ('FB', 'skill_curve', 0.005),
  ('FB', 'skill_ball_control', 0.06),
  ('FB', 'movement_acceleration', 0.0533),
  ('FB', 'movement_sprint_speed', 0.0628),
  ('FB', 'movement_reactions', 0.0902),
  ('FB', 'stamina', 0.0597),
  ('FB', 'mentality_interceptions', 0.1096),
  ('FB', 'defending_marking_awareness', 0.1002),
  ('FB', 'standing_tackle', 0.1101),
  ('FB', 'defending_sliding_tackle', 0.1159),
  ('FB', '_costante', 2.887),
  ('CDM', 'attacking_crossing', 0.0099),
  ('CDM', 'short_passing', 0.1944),
  ('CDM', 'dribbling', 0.0271),
  ('CDM', 'skill_long_passing', 0.045),
  ('CDM', 'skill_ball_control', 0.0569),
  ('CDM', 'movement_reactions', 0.1003),
  ('CDM', 'stamina', 0.0679),
  ('CDM', 'power_strength', 0.0298),
  ('CDM', 'power_long_shots', 0.0103),
  ('CDM', 'mentality_aggression', 0.0367),
  ('CDM', 'mentality_interceptions', 0.0653),
  ('CDM', 'mentality_vision', 0.0335),
  ('CDM', 'mentality_composure', 0.0371),
  ('CDM', 'defending_marking_awareness', 0.0702),
  ('CDM', 'standing_tackle', 0.1529),
  ('CDM', '_costante', 5.254),
  ('CM', 'attacking_crossing', 0.0181),
  ('CM', 'finishing', 0.0322),
  ('CM', 'short_passing', 0.1649),
  ('CM', 'dribbling', 0.0826),
  ('CM', 'skill_long_passing', 0.0969),
  ('CM', 'skill_ball_control', 0.119),
  ('CM', 'movement_reactions', 0.0952),
  ('CM', 'stamina', 0.0559),
  ('CM', 'power_long_shots', 0.0305),
  ('CM', 'mentality_interceptions', 0.016),
  ('CM', 'mentality_positioning', 0.0578),
  ('CM', 'mentality_vision', 0.1103),
  ('CM', 'mentality_composure', 0.014),
  ('CM', 'standing_tackle', 0.0875),
  ('CM', '_costante', 1.863),
  ('CAM', 'attacking_crossing', 0.0142),
  ('CAM', 'finishing', 0.0807),
  ('CAM', 'short_passing', 0.1439),
  ('CAM', 'dribbling', 0.1232),
  ('CAM', 'skill_long_passing', 0.0335),
  ('CAM', 'skill_ball_control', 0.1081),
  ('CAM', 'movement_acceleration', 0.05),
  ('CAM', 'movement_sprint_speed', 0.0135),
  ('CAM', 'movement_agility', 0.0163),
  ('CAM', 'movement_reactions', 0.0967),
  ('CAM', 'stamina', 0.0083),
  ('CAM', 'power_long_shots', 0.0525),
  ('CAM', 'mentality_positioning', 0.0784),
  ('CAM', 'mentality_vision', 0.1083),
  ('CAM', 'mentality_composure', 0.0313),
  ('CAM', '_costante', 3.092),
  ('WM', 'attacking_crossing', 0.1008),
  ('WM', 'finishing', 0.0652),
  ('WM', 'short_passing', 0.1175),
  ('WM', 'dribbling', 0.145),
  ('WM', 'skill_long_passing', 0.045),
  ('WM', 'skill_ball_control', 0.1261),
  ('WM', 'movement_acceleration', 0.0716),
  ('WM', 'movement_sprint_speed', 0.0506),
  ('WM', 'movement_reactions', 0.0794),
  ('WM', 'stamina', 0.0448),
  ('WM', 'mentality_positioning', 0.0861),
  ('WM', 'mentality_vision', 0.0628),
  ('WM', '_costante', 1.251),
  ('W', 'attacking_crossing', 0.026),
  ('W', 'finishing', 0.1161),
  ('W', 'short_passing', 0.1161),
  ('W', 'dribbling', 0.1018),
  ('W', 'skill_curve', 0.0351),
  ('W', 'skill_long_passing', 0.0196),
  ('W', 'skill_ball_control', 0.039),
  ('W', 'movement_acceleration', 0.0467),
  ('W', 'movement_sprint_speed', 0.0872),
  ('W', 'movement_agility', 0.0367),
  ('W', 'movement_reactions', 0.0923),
  ('W', 'power_shot_power', 0.0116),
  ('W', 'power_jumping', 0.0051),
  ('W', 'power_long_shots', 0.0568),
  ('W', 'mentality_positioning', 0.0611),
  ('W', 'mentality_vision', 0.0469),
  ('W', 'mentality_penalties', 0.0106),
  ('W', 'mentality_composure', 0.0541),
  ('W', '_costante', 3.618),
  ('ST', 'finishing', 0.1944),
  ('ST', 'attacking_heading_accuracy', 0.0757),
  ('ST', 'short_passing', 0.0475),
  ('ST', 'attacking_volleys', 0.0313),
  ('ST', 'dribbling', 0.0626),
  ('ST', 'skill_curve', 0.0102),
  ('ST', 'skill_ball_control', 0.0846),
  ('ST', 'movement_acceleration', 0.0239),
  ('ST', 'movement_sprint_speed', 0.0549),
  ('ST', 'movement_reactions', 0.093),
  ('ST', 'power_shot_power', 0.0993),
  ('ST', 'power_jumping', 0.0157),
  ('ST', 'stamina', 0.0063),
  ('ST', 'power_strength', 0.0366),
  ('ST', 'power_long_shots', 0.0131),
  ('ST', 'mentality_positioning', 0.1282),
  ('ST', '_costante', 1.214);

-- Il gruppo di pesi di un ruolo (i ruoli speculari condividono i pesi; i quinti usano quelli dei terzini).
create or replace function private.gruppo_overall(p_ruolo text) returns text
language sql immutable as $$
  select case p_ruolo
    when 'CB' then 'CB' when 'LB' then 'FB' when 'RB' then 'FB' when 'LWB' then 'FB' when 'RWB' then 'FB'
    when 'CDM' then 'CDM' when 'CM' then 'CM' when 'CAM' then 'CAM' when 'LM' then 'WM' when 'RM' then 'WM'
    when 'LW' then 'W' when 'RW' then 'W' when 'ST' then 'ST' when 'CF' then 'ST' else null end
$$;

-- L'overall che il modello da' a questi attributi in quel gruppo di ruoli.
create or replace function private.overall_modello(p_gruppo text, p_attr jsonb) returns numeric
language sql stable as $$
  select coalesce(sum(case when w.attributo = '_costante' then w.peso
                           else w.peso * coalesce((p_attr->>w.attributo)::numeric, 0) end), 0)
  from private.pesi_overall_ruolo w where w.gruppo = p_gruppo
$$;

-- Gli spostamenti di attributi per passare da un ruolo all'altro (jsonb attributo -> punti interi, solo i
-- diversi da zero). Salgono gli attributi che pesano di piu' nel nuovo ruolo, in proporzione a quanto pesano
-- di piu'; scendono quelli che pesavano di piu' nel vecchio, per meta' dei punti guadagnati. La quantita' si
-- sceglie perche' l'overall nel nuovo ruolo raggiunga quello nel vecchio; almeno 8 punti, perche' anche fra
-- ruoli molto simili il training lasci il segno. Ogni attributo sale al massimo di 25 e scende al massimo di 12.
create or replace function private.trasforma_attributi_ruolo(p_attr jsonb, p_da text, p_a text) returns jsonb
language plpgsql stable as $$
declare
  g0 text := private.gruppo_overall(p_da);
  g1 text := private.gruppo_overall(p_a);
  v_dir jsonb := '{}'::jsonb;   -- attributo -> direzione (somma degli aumenti = 1, delle perdite = 0,5)
  v_pos numeric; v_neg numeric; v_den numeric := 0; v_s numeric; v_gap numeric; v_res numeric;
  v_nuovi jsonb; v_k text; v_d numeric; v_a numeric; v_esito jsonb := '{}'::jsonb;
  r record; i int;
begin
  if g0 is null or g1 is null or g0 = g1 or p_attr is null then return '{}'::jsonb; end if;
  select sum(greatest(d, 0)), sum(greatest(-d, 0)) into v_pos, v_neg
  from (select coalesce(b.peso, 0) - coalesce(a.peso, 0) as d
        from (select attributo, peso from private.pesi_overall_ruolo where gruppo = g0 and attributo <> '_costante') a
        full join (select attributo, peso from private.pesi_overall_ruolo where gruppo = g1 and attributo <> '_costante') b using (attributo)) x;
  if coalesce(v_pos, 0) = 0 then return '{}'::jsonb; end if;
  for r in
    select attributo, coalesce(b.peso, 0) - coalesce(a.peso, 0) as d, coalesce(b.peso, 0) as w1
    from (select attributo, peso from private.pesi_overall_ruolo where gruppo = g0 and attributo <> '_costante') a
    full join (select attributo, peso from private.pesi_overall_ruolo where gruppo = g1 and attributo <> '_costante') b using (attributo)
  loop
    continue when (p_attr->>r.attributo) is null or (p_attr->>r.attributo) !~ '^[0-9]+(\.[0-9]+)?$';
    v_d := case when r.d > 0 then r.d / v_pos when r.d < 0 and v_neg > 0 then -0.5 * (-r.d) / v_neg else 0 end;
    continue when v_d = 0;
    v_dir := v_dir || jsonb_build_object(r.attributo, v_d);
    v_den := v_den + r.w1 * v_d;
  end loop;
  if v_den <= 0 then return '{}'::jsonb; end if;
  v_gap := private.overall_modello(g0, p_attr) - private.overall_modello(g1, p_attr);
  v_s := greatest(8, v_gap / v_den);
  for i in 1..8 loop
    v_nuovi := p_attr;
    for v_k in select jsonb_object_keys(v_dir) loop
      v_a := (p_attr->>v_k)::numeric;
      v_d := greatest(-12, least(25, v_s * (v_dir->>v_k)::numeric));
      v_nuovi := v_nuovi || jsonb_build_object(v_k, greatest(1, least(99, v_a + v_d)));
    end loop;
    v_res := private.overall_modello(g0, p_attr) - private.overall_modello(g1, v_nuovi);
    exit when v_res <= 0.05;
    v_s := v_s + v_res / v_den;
  end loop;
  for v_k in select jsonb_object_keys(v_dir) loop
    v_d := round((v_nuovi->>v_k)::numeric - (p_attr->>v_k)::numeric);
    if v_d <> 0 then v_esito := v_esito || jsonb_build_object(v_k, v_d::int); end if;
  end loop;
  return v_esito;
end;
$$;

alter table public.cambi_ruolo add column if not exists pronto_il timestamptz;
alter table public.cambi_ruolo add column if not exists variazioni jsonb;
comment on column public.cambi_ruolo.pronto_il is 'Fine del training: da qui il cambio aspetta la conferma dell''allenatore (conferma_cambio_ruolo).';
comment on column public.cambi_ruolo.variazioni is 'Gli spostamenti di attributi applicati alla conferma (attributo -> punti).';

-- Fine training: il cambio diventa pronto e aspetta la conferma (il vivaio resta immediato).
CREATE OR REPLACE FUNCTION private.completa_cambi_ruolo()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lega record;
  v_prossima integer;
  v_cambio record;
  v_precedenti text[];
  v_nuove text[];
  v_nome text;
  v_pi record;
  v_maturato jsonb;
  v_congelati jsonb;
  v_chiave text;
  v_etichetta text;
  v_completati integer := 0;
begin
  for v_lega in select id, giornate_totali, tattiche_attive from public.leagues where stato = 'stagione' loop
    v_prossima := private.giornata_training(v_lega.id);

    for v_cambio in
      select * from public.cambi_ruolo
      where league_id = v_lega.id and completato_il is null and pronto_il is null and completa_giornata <= v_prossima
      order by id
      for update
    loop
      -- Prospetto del vivaio (19/10/2026): il nuovo ruolo va sul prospetto e lo seguira' alla promozione.
      if v_cambio.vivaio_id is not null then
        select coalesce(vp.posizioni_override, p.posizioni), p.nome into v_precedenti, v_nome
        from public.vivaio_prospetti vp join public.players p on p.id = vp.player_id where vp.id = v_cambio.vivaio_id;
        select (array[v_cambio.ruolo_target] || coalesce(array_agg(r order by ord), '{}'::text[]))[1:6] into v_nuove
        from unnest(coalesce(v_precedenti, '{}'::text[])) with ordinality as u(r, ord) where r <> v_cambio.ruolo_target;
        update public.vivaio_prospetti set posizioni_override = v_nuove where id = v_cambio.vivaio_id;
        update public.cambi_ruolo set completato_il = now() where id = v_cambio.id;
        perform private.notifica(t.user_id, v_lega.id, 'sistema', 'Riqualificazione completata',
          coalesce(v_nome, 'Un prospetto') || ' (vivaio) ha completato il training e ha cambiato ruolo: conserva i ruoli precedenti come secondari.',
          jsonb_build_object('view', 'team'))
        from public.teams t where t.id = v_cambio.team_id;
        v_completati := v_completati + 1;
        continue;
      end if;
      -- Rosa (13/12/2026): a fine training il cambio non si applica da solo. Resta pronto e l'allenatore lo
      -- conferma (public.conferma_cambio_ruolo), che e' anche il momento in cui gli attributi si trasformano.
      update public.cambi_ruolo set pronto_il = now() where id = v_cambio.id;
      select p.nome into v_nome
      from public.player_instances pi
      join public.players p on p.id = pi.player_id
      where pi.id = v_cambio.player_instance_id;
      perform private.notifica(
        t.user_id, v_lega.id, 'sistema', 'Cambio di ruolo da confermare',
        coalesce(v_nome, 'Un giocatore') || ' ha finito il training ed è pronto a giocare da ' ||
        (case v_cambio.ruolo_target when 'GK' then 'POR' when 'CB' then 'DC' when 'RB' then 'TD' when 'LB' then 'TS'
          when 'CDM' then 'CDC' when 'CM' then 'CC' when 'RM' then 'ED' when 'LM' then 'ES' when 'CAM' then 'COC'
          when 'RW' then 'AD' when 'LW' then 'AS' when 'ST' then 'ATT' when 'RWB' then 'FD' when 'LWB' then 'FS'
          when 'CF' then 'CA' else v_cambio.ruolo_target end) ||
        '. Apri la sua scheda e conferma il cambio di ruolo: le sue caratteristiche si adatteranno al nuovo ruolo.',
        jsonb_build_object('view', 'team', 'player_instance_id', v_cambio.player_instance_id)
      )
      from public.teams t where t.id = v_cambio.team_id;

      v_completati := v_completati + 1;
    end loop;
  end loop;
  return v_completati;
end;
$function$

;

-- La conferma dell'allenatore: il giocatore prende il nuovo ruolo (gli altri restano come secondari) e i suoi
-- attributi si trasformano. Torna il ruolo nuovo e gli spostamenti, che la scheda mostra subito.
create or replace function public.conferma_cambio_ruolo(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_utente uuid := (select auth.uid());
  v_cambio public.cambi_ruolo;
  v_lega public.leagues;
  v_pi public.player_instances;
  v_player public.players;
  v_precedenti text[];
  v_nuove text[];
  v_prima jsonb;
  v_dopo jsonb;
  v_var jsonb;
  v_obiettivo jsonb := '{}'::jsonb;
  v_corr jsonb;
  v_k text;
  v_t numeric;
  v_maturato jsonb;
  v_congelati jsonb;
  v_chiave text;
begin
  if v_utente is null then
    raise exception using errcode = '42501', message = 'Devi accedere per gestire il training.';
  end if;
  select c.* into v_cambio from public.cambi_ruolo c join public.teams t on t.id = c.team_id
  where c.id = p_id and t.user_id = v_utente for update of c;
  if not found then
    raise exception using errcode = '42501', message = 'Questo cambio di ruolo non è della tua squadra.';
  end if;
  if v_cambio.completato_il is not null then
    raise exception using errcode = '55000', message = 'Questo cambio di ruolo è già stato confermato.';
  end if;
  if v_cambio.pronto_il is null or v_cambio.player_instance_id is null then
    raise exception using errcode = '55000', message = 'Il training non è ancora finito.';
  end if;

  select * into v_pi from public.player_instances where id = v_cambio.player_instance_id for update;
  if v_pi.team_id is distinct from v_cambio.team_id then
    raise exception using errcode = '55000', message = 'Il giocatore non è più nella tua squadra.';
  end if;
  select * into v_player from public.players where id = v_pi.player_id;
  select * into v_lega from public.leagues where id = v_cambio.league_id;

  v_precedenti := coalesce(v_pi.posizioni_override, v_player.posizioni);
  -- Il target va in testa (ruolo naturale), gli altri lo seguono nell'ordine di prima; al massimo sei.
  select (array[v_cambio.ruolo_target] || coalesce(array_agg(r order by ord), '{}'::text[]))[1:6] into v_nuove
  from unnest(coalesce(v_precedenti, '{}'::text[])) with ordinality as u(r, ord)
  where r <> v_cambio.ruolo_target;

  -- Gli attributi di adesso, nel vecchio ruolo, e quelli che deve avere nel nuovo.
  v_prima := private.attributi_istanza(v_player.attributi, v_precedenti, v_pi.overall_corrente, v_player.overall,
    v_pi.piano_scostamenti, v_pi.specializzazione_attiva, v_pi.piano_overall_rif);
  v_var := private.trasforma_attributi_ruolo(v_prima, v_precedenti[1], v_cambio.ruolo_target);
  for v_k in select jsonb_object_keys(v_prima) loop
    v_obiettivo := v_obiettivo || jsonb_build_object(v_k,
      greatest(1, least(99, (v_prima->>v_k)::numeric + coalesce((v_var->>v_k)::numeric, 0))));
  end loop;
  -- Le medie della carta (PAC, TIR, PAS, DIF, FIS) seguono i loro attributi, coi pesi di FC.
  select v_obiettivo || coalesce(jsonb_object_agg(m.media, greatest(1, least(99, round(
           (v_prima->>m.media)::numeric + m.delta)))), '{}'::jsonb)
  into v_obiettivo
  from (
    select x.media, sum(x.peso * coalesce((v_var->>x.attributo)::numeric, 0)) as delta
    from (values
      ('pace', 'movement_acceleration', 0.45), ('pace', 'movement_sprint_speed', 0.55),
      ('shooting', 'finishing', 0.45), ('shooting', 'power_long_shots', 0.20), ('shooting', 'power_shot_power', 0.20),
      ('shooting', 'mentality_positioning', 0.05), ('shooting', 'attacking_volleys', 0.05), ('shooting', 'mentality_penalties', 0.05),
      ('passing', 'short_passing', 0.35), ('passing', 'mentality_vision', 0.20), ('passing', 'attacking_crossing', 0.20),
      ('passing', 'skill_long_passing', 0.15), ('passing', 'skill_curve', 0.05), ('passing', 'skill_fk_accuracy', 0.05),
      ('defending', 'defending_marking_awareness', 0.30), ('defending', 'standing_tackle', 0.30),
      ('defending', 'defending_sliding_tackle', 0.30), ('defending', 'mentality_interceptions', 0.10),
      ('physic', 'power_strength', 0.50), ('physic', 'stamina', 0.25), ('physic', 'mentality_aggression', 0.20),
      ('physic', 'power_jumping', 0.05)
    ) as x(media, attributo, peso)
    group by x.media
  ) m
  where v_prima ? m.media and (v_prima->>m.media) ~ '^[0-9]+$';

  update public.player_instances set posizioni_override = v_nuove where id = v_pi.id;

  -- Season 2: se il piano attivo non vale per il nuovo ruolo torna alla crescita naturale, tenendo quello che
  -- ha gia' spostato (stessa contabilita' di prima della conferma).
  if coalesce(v_lega.tattiche_attive, false) and v_pi.specializzazione_attiva is not null
     and v_pi.specializzazione_attiva <> 'bilanciato'
     and not (private.specializzazioni_ruolo(v_nuove[1]) ? v_pi.specializzazione_attiva) then
    v_maturato := private.scostamenti_piano(
      v_pi.specializzazione_attiva, private.macro_ruolo(v_precedenti),
      case when v_pi.piano_overall_rif is null then 0 else v_pi.overall_corrente - v_pi.piano_overall_rif end);
    v_congelati := coalesce(v_pi.piano_scostamenti, '{}'::jsonb);
    for v_chiave in select jsonb_object_keys(v_maturato) loop
      v_congelati := v_congelati || jsonb_build_object(v_chiave,
        round(coalesce((v_congelati->>v_chiave)::numeric, 0) + (v_maturato->>v_chiave)::numeric, 3));
    end loop;
    update public.player_instances
    set piano_scostamenti = v_congelati, specializzazione_attiva = 'bilanciato', piano_overall_rif = overall_corrente
    where id = v_pi.id;
  end if;

  -- Gli attributi che avrebbe col nuovo ruolo senza trasformazione: la differenza dall'obiettivo diventa uno
  -- scostamento fisso, cosi' private.attributi_istanza da qui in poi ridà esattamente l'obiettivo.
  select * into v_pi from public.player_instances where id = v_pi.id;
  v_dopo := private.attributi_istanza(v_player.attributi, v_nuove, v_pi.overall_corrente, v_player.overall,
    v_pi.piano_scostamenti, v_pi.specializzazione_attiva, v_pi.piano_overall_rif);
  v_corr := coalesce(v_pi.piano_scostamenti, '{}'::jsonb);
  for v_k in select jsonb_object_keys(v_obiettivo) loop
    v_t := (v_obiettivo->>v_k)::numeric - coalesce((v_dopo->>v_k)::numeric, (v_obiettivo->>v_k)::numeric);
    if v_t <> 0 then
      v_corr := v_corr || jsonb_build_object(v_k, round(coalesce((v_corr->>v_k)::numeric, 0) + v_t, 3));
    end if;
  end loop;
  update public.player_instances set piano_scostamenti = v_corr where id = v_pi.id;

  update public.cambi_ruolo set completato_il = now(), variazioni = v_var where id = v_cambio.id;

  return jsonb_build_object('ruolo', v_cambio.ruolo_target, 'variazioni', v_var);
end;
$$;

revoke all on function public.conferma_cambio_ruolo(bigint) from public;
grant execute on function public.conferma_cambio_ruolo(bigint) to authenticated, service_role;
