-- SocialOne (richiesta del committente del 16/11): se un allenatore commenta il post di un influencer, l'influencer
-- gli risponde, con l'AI delle conferenze stampa e nel tono del personaggio (funzione social-influencer).
-- Per ora solo nelle leghe con la partita live (LegaBot): il resto delle leghe lo avra' con la Season 4.
--
-- Freni: la replica parte uno-tre minuti dopo il commento; ogni influencer risponde allo stesso allenatore al
-- massimo quattro volte in 24 ore (cosi' un botta e risposta non diventa infinito); un commento piu' vecchio di
-- dodici ore non riceve piu' risposta; al massimo quattro tentativi per commento, uno ogni due minuti.

create or replace function private.lancia_risposte_influencer()
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_chiave text;
  v_id bigint;
begin
  select decrypted_secret into v_chiave from vault.decrypted_secrets where name = 'chiave_simulazione';
  if v_chiave is null then return 0; end if;

  select c.id into v_id
  from public.social_posts c
  join public.social_posts p on p.id = c.in_risposta_a
  join public.leagues l on l.id = c.league_id and l.conferenze_stampa and l.partita_live
  where c.autore_tipo = 'allenatore' and c.team_id is not null
    and p.autore_tipo = 'influencer' and p.profilo is not null
    and c.creato_il > now() - interval '12 hours'
    and c.creato_il + (1 + abs(hashtext(c.id::text)) % 3) * interval '1 minute' <= now()
    and not exists (select 1 from public.social_posts r where r.league_id = c.league_id and r.chiave = 'inf-risp:' || c.id)
    and (select count(*) from public.social_posts r
          where r.league_id = c.league_id and r.chiave like 'inf-risp:%' and r.team_id = c.team_id
            and r.profilo = p.profilo and r.creato_il > now() - interval '24 hours') < 4
    and not exists (select 1 from private.risposte_claude_tentativi t
                     where t.tipo = 'influencer' and t.rif_id = c.id and (t.ultimo_il > now() - interval '2 minutes' or t.tentativi >= 4))
  order by c.id
  limit 1;

  if v_id is null then return 0; end if;

  insert into private.risposte_claude_tentativi (tipo, rif_id) values ('influencer', v_id)
  on conflict (tipo, rif_id) do update set ultimo_il = now(), tentativi = private.risposte_claude_tentativi.tentativi + 1;
  perform net.http_post(
    url := 'http://api-gw:8000/functions/v1/social-influencer',
    body := jsonb_build_object('commento_id', v_id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_chiave),
    timeout_milliseconds := 90000
  );
  return 1;
end
$function$;

revoke all on function private.lancia_risposte_influencer() from public, anon, authenticated;

select cron.schedule('risposte-influencer', '* * * * *', 'select private.lancia_risposte_influencer();');
