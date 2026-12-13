-- Numeri di maglia (richiesta del committente, 12/11/2026): ogni giocatore in rosa ha un numero da 1 a 99, unico nella
-- squadra. Partono con numeri predefiniti scelti dal ruolo (l'1 al portiere, il 9 alla punta, il 10 al trequartista…)
-- e l'allenatore li puo' cambiare; se sceglie un numero occupato i due giocatori se lo scambiano.
-- I dati dei giocatori non hanno un numero di maglia vero, quindi i predefiniti si calcolano qui.

alter table public.player_instances add column if not exists numero_maglia smallint
  check (numero_maglia is null or numero_maglia between 1 and 99);
create unique index if not exists player_instances_numero_maglia on public.player_instances (team_id, numero_maglia)
  where team_id is not null and numero_maglia is not null;

-- I numeri «classici» per ruolo, in ordine di preferenza.
create or replace function private.maglia_preferiti(p_ruolo text) returns smallint[] language sql immutable set search_path to '' as $$
  select (case p_ruolo
    when 'GK'  then array[1, 12, 22, 13, 23, 31]
    when 'RB'  then array[2, 22, 12, 13, 32]
    when 'RWB' then array[2, 22, 13, 32]
    when 'LB'  then array[3, 23, 13, 33]
    when 'LWB' then array[3, 23, 13, 33]
    when 'CB'  then array[4, 5, 6, 15, 14, 24, 25, 26]
    when 'CDM' then array[6, 4, 5, 16, 14, 24]
    when 'CM'  then array[8, 6, 16, 18, 14, 28]
    when 'CAM' then array[10, 8, 20, 18, 21]
    when 'RM'  then array[7, 11, 17, 27, 21]
    when 'RW'  then array[7, 11, 17, 27, 21]
    when 'LM'  then array[11, 7, 17, 19, 21]
    when 'LW'  then array[11, 7, 17, 19, 21]
    when 'CF'  then array[10, 9, 19, 20, 29]
    when 'ST'  then array[9, 10, 19, 29, 18, 99]
    else array[]::int[] end)::smallint[]
$$;

-- Da' un numero a chi nella squadra non ce l'ha: i piu' forti scelgono per primi fra i classici del loro ruolo, poi il
-- primo libero da 2 in su.
create or replace function private.maglia_assegna(p_team_id bigint) returns integer
language plpgsql security definer set search_path to '' as $$
declare r record; v_n smallint; v_fatti integer := 0;
begin
  for r in
    select pi.id, coalesce(pi.posizioni_override[1], p.posizioni[1]) as ruolo
      from public.player_instances pi join public.players p on p.id = pi.player_id
     where pi.team_id = p_team_id and pi.numero_maglia is null and not pi.ritirato
     order by pi.overall_corrente desc, pi.id
  loop
    select x into v_n from unnest(private.maglia_preferiti(r.ruolo)) with ordinality as u(x, k)
     where not exists (select 1 from public.player_instances o where o.team_id = p_team_id and o.numero_maglia = u.x)
     order by k limit 1;
    if v_n is null then
      select g into v_n from generate_series(2, 99) g
       where not exists (select 1 from public.player_instances o where o.team_id = p_team_id and o.numero_maglia = g)
       order by g limit 1;
    end if;
    update public.player_instances set numero_maglia = v_n where id = r.id;
    v_fatti := v_fatti + 1;
  end loop;
  return v_fatti;
end $$;

-- Chi cambia squadra tiene il suo numero se nella nuova e' libero, altrimenti ne riceve uno nuovo; chi resta senza
-- squadra lo perde.
create or replace function private.maglia_al_cambio_squadra() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.team_id is null then new.numero_maglia := null;
  elsif new.numero_maglia is not null and exists (select 1 from public.player_instances o where o.team_id = new.team_id and o.numero_maglia = new.numero_maglia and o.id <> new.id) then
    new.numero_maglia := null;
  end if;
  return new;
end $$;
create trigger player_instances_maglia_prima before insert or update of team_id on public.player_instances
  for each row execute function private.maglia_al_cambio_squadra();

create or replace function private.maglia_dopo_cambio_squadra() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.team_id is not null and new.numero_maglia is null then perform private.maglia_assegna(new.team_id); end if;
  return null;
end $$;
create trigger player_instances_maglia_dopo after insert or update of team_id on public.player_instances
  for each row execute function private.maglia_dopo_cambio_squadra();

-- L'allenatore sceglie il numero di un suo giocatore. Se e' occupato, i due si scambiano il numero e la risposta dice
-- con chi.
create or replace function public.maglia_numero(p_instance_id bigint, p_numero integer) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_g public.player_instances; v_altro public.player_instances; v_vecchio smallint; v_nome text;
begin
  if (select auth.uid()) is null then raise exception using errcode = '42501', message = 'Devi accedere.'; end if;
  if p_numero is null or p_numero < 1 or p_numero > 99 then raise exception using errcode = '22023', message = 'Il numero di maglia va da 1 a 99.'; end if;
  select * into v_g from public.player_instances where id = p_instance_id for update;
  if not found or v_g.team_id is null or not private.e_mia_squadra(v_g.team_id) then
    raise exception using errcode = '42501', message = 'Questo giocatore non è nella tua squadra.';
  end if;
  v_vecchio := v_g.numero_maglia;
  if v_vecchio = p_numero then return jsonb_build_object('numero', p_numero, 'scambio', null); end if;
  select * into v_altro from public.player_instances where team_id = v_g.team_id and numero_maglia = p_numero and id <> v_g.id for update;
  if found then
    -- scambio in tre passi, perche' due giocatori della stessa squadra non possono avere lo stesso numero neanche per un attimo
    update public.player_instances set numero_maglia = null where id = v_altro.id;
    update public.player_instances set numero_maglia = p_numero where id = v_g.id;
    update public.player_instances set numero_maglia = v_vecchio where id = v_altro.id;
    select p.nome into v_nome from public.players p where p.id = v_altro.player_id;
    return jsonb_build_object('numero', p_numero, 'scambio', jsonb_build_object('instance_id', v_altro.id, 'nome', v_nome, 'numero', v_vecchio));
  end if;
  update public.player_instances set numero_maglia = p_numero where id = v_g.id;
  return jsonb_build_object('numero', p_numero, 'scambio', null);
end $$;
revoke all on function public.maglia_numero(bigint, integer) from public, anon;
grant execute on function public.maglia_numero(bigint, integer) to authenticated;

-- I numeri predefiniti per tutte le rose di oggi.
select private.maglia_assegna(t.id) from public.teams t where exists (select 1 from public.player_instances pi where pi.team_id = t.id);
