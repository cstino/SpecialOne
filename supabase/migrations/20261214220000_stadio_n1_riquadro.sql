-- Lo stadio «Di paese» (n1, anche arena base): il riquadro del campo aveva il lato destro a 627, sulla pista color
-- sabbia; la linea laterale vera e' a 571 (il cerchio di centrocampo e' centrato a 380, fra 189 e 571). Con 627 i
-- giocatori sulla fascia destra finivano fuori dal campo disegnato. Stesso numero in src/live/stadi.js.
update public.loot_oggetti
set dati = jsonb_set(dati, '{box}', '[189.0, 343.0, 571.0, 1021.5]'::jsonb)
where id = 'stadio-n1';
