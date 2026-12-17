-- Nome squadra, nome allenatore e nome dello stadio non si cambiano più (richiesta del committente, 17/12/2026).
-- Resta la prima scelta: il nome allenatore quando il profilo non ne ha uno, il battesimo dello stadio
-- (battezza_stadio, solo se non ancora scelto). Sigla e stemma restano modificabili.

create or replace function public.aggiorna_nome_allenatore(p_nome text)
 returns public.profiles
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_utente uuid := (select auth.uid());
  v_nome   text := btrim(coalesce(p_nome, ''));
  v_profilo public.profiles;
begin
  if v_utente is null then
    raise exception using
      errcode = '42501',
      message = 'Devi accedere per modificare il profilo.';
  end if;

  if exists (select 1 from public.profiles p where p.user_id = v_utente
             and coalesce(btrim(p.nome_allenatore), '') <> '') then
    raise exception using
      errcode = '22023',
      message = 'Il nome dell''allenatore non si può più cambiare.';
  end if;

  if char_length(v_nome) < 2 or char_length(v_nome) > 30 then
    raise exception using
      errcode = '22023',
      message = 'Il nome allenatore deve avere fra 2 e 30 caratteri.';
  end if;

  insert into public.profiles as p (user_id, nome_allenatore)
  values (v_utente, v_nome)
  on conflict (user_id) do update
    set nome_allenatore = excluded.nome_allenatore,
        aggiornato_il   = now()
  returning p.* into v_profilo;

  return v_profilo;
end;
$function$;

CREATE OR REPLACE FUNCTION public.aggiorna_profilo_squadra(p_team_id bigint, p_nome text, p_stemma_url text, p_sigla text DEFAULT NULL::text, p_nome_stadio text DEFAULT NULL::text)
 RETURNS teams
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_team public.teams;
  v_vincolo text;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Devi accedere per modificare la squadra.';
  end if;

  select * into v_team
  from public.teams
  where id = p_team_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'Puoi modificare soltanto la tua squadra.';
  end if;

  -- Nome squadra e nome stadio non si cambiano più: vuoto/null o uguale all'attuale = nessun cambio.
  if nullif(trim(coalesce(p_nome, '')), '') is not null and trim(p_nome) is distinct from v_team.nome then
    raise exception using errcode = '22023', message = 'Il nome della squadra non si può più cambiare.';
  end if;
  if nullif(trim(coalesce(p_nome_stadio, '')), '') is not null and trim(p_nome_stadio) is distinct from v_team.nome_stadio then
    raise exception using errcode = '22023', message = 'Il nome dello stadio non si può più cambiare.';
  end if;

  if not private.stemma_valido(p_stemma_url, v_user_id) then
    raise exception using errcode = '22023', message = 'Lo stemma selezionato non e'' valido.';
  end if;
  if not private.stemma_libero_in_lega(v_team.league_id, p_stemma_url, p_team_id) then
    raise exception using errcode = '23505', message = 'Questo stemma e'' gia'' usato nella lega.';
  end if;

  -- Sigla: null o uguale all'attuale = nessun cambio.
  p_sigla := nullif(upper(trim(coalesce(p_sigla, ''))), '');
  if p_sigla is not null and p_sigla is distinct from v_team.sigla then
    if p_sigla !~ '^[A-Z0-9]{3}$' then
      raise exception using errcode = '22023', message = 'La sigla deve avere esattamente 3 caratteri tra lettere e cifre.';
    end if;
  else
    p_sigla := null;
  end if;

  begin
    update public.teams
    set stemma_url = p_stemma_url,
        sigla = coalesce(p_sigla, sigla),
        sigla_personalizzata = sigla_personalizzata or p_sigla is not null
    where id = p_team_id
    returning * into v_team;
  exception when unique_violation then
    get stacked diagnostics v_vincolo = constraint_name;
    if v_vincolo = 'teams_sigla_unica_per_lega' then
      raise exception using errcode = '23505', message = 'Questa sigla e'' gia'' usata da un''altra squadra della lega.';
    end if;
    raise exception using errcode = '23505', message = 'Questo stemma e'' gia'' usato nella lega.';
  end;

  return v_team;
end;
$function$;

-- Il messaggio del battesimo non rimanda più a «Modifica squadra».
CREATE OR REPLACE FUNCTION public.battezza_stadio(p_team_id bigint, p_nome text)
 RETURNS teams
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_team public.teams;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Devi accedere per dare il nome allo stadio.';
  end if;

  select * into v_team from public.teams where id = p_team_id and user_id = v_user_id for update;
  if not found then
    raise exception using errcode = '42501', message = 'Puoi dare il nome soltanto al tuo stadio.';
  end if;
  if v_team.nome_stadio_scelto then
    raise exception using errcode = '22023', message = 'Il tuo stadio ha gia'' un nome e non si può più cambiare.';
  end if;
  if not exists (select 1 from public.leagues l where l.id = v_team.league_id and l.stadio_attivo) then
    raise exception using errcode = '22023', message = 'In questa lega lo stadio non c''e'' ancora.';
  end if;

  p_nome := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  if char_length(p_nome) < 3 then
    raise exception using errcode = '22023', message = 'Il nome dello stadio deve avere almeno 3 caratteri.';
  end if;
  if char_length(p_nome) > 25 then
    raise exception using errcode = '22023', message = 'Il nome dello stadio può avere al massimo 25 caratteri.';
  end if;

  update public.teams set nome_stadio = p_nome, nome_stadio_scelto = true
  where id = p_team_id
  returning * into v_team;
  return v_team;
end;
$function$;
