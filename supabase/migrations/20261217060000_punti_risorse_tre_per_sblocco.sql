-- Punti risorse: 3 a ogni quarto di stagione invece di 2 (decisione del committente, 17/12/2026): 12 a stagione
-- invece di 8, sempre fino al tetto della lega (26). Vale per tutte le leghe; i punti gia' ricevuti non cambiano.
create or replace function private.punti_per_checkpoint()
returns smallint
language sql
immutable
set search_path to ''
as $function$ select 3::smallint $function$;
