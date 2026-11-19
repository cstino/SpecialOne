-- Partita live: ogni tempo passa da 150 a 180 secondi veri (19/11, richiesta del committente: nei momenti senza
-- niente il gioco scorreva troppo veloce). Va insieme a campo-live/regia.js (REGIA.SEC_TEMPO 180, SEC_SUPPL 60).
--
-- Le partite gia' giocate senza orario proprio valevano coi 150 secondi di partita_live_tempi(): prima di cambiarla
-- gli si scrive l'orario che avevano, cosi' replay, elenco e registrazione restano giusti.
update public.partite_live
set orario = jsonb_build_array(jsonb_build_object('da', 0, 'dur', 150), jsonb_build_object('da', 170, 'dur', 150))
where orario is null or orario = 'null'::jsonb;

create or replace function private.partita_live_tempi()
 returns jsonb
 language sql
 immutable
 set search_path to ''
as $function$
  select jsonb_build_object('pezzo', 2, 'orizzonte', 4, 'tempo', 180, 'intervallo', 20)
$function$;
