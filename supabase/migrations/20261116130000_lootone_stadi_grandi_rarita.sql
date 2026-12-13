-- LootOne: rarita' dei quattordici stadi grandi, decisa dal committente il 16/11/2026.
-- Special: N28, N29, N34, N35, N36, N39, N41. Ultimate: N30, N31, N32, N33, N40. Raro: N42.
-- N37 (Anfiteatro) resta spento: somiglia troppo ai due Colosseo gia' in catalogo, in attesa di decisione.
update public.loot_oggetti set rarita = 'special', attivo = true
 where id in ('stadio-n28', 'stadio-n29', 'stadio-n34', 'stadio-n35', 'stadio-n36', 'stadio-n39', 'stadio-n41');
update public.loot_oggetti set rarita = 'ultimate', attivo = true
 where id in ('stadio-n30', 'stadio-n31', 'stadio-n32', 'stadio-n33', 'stadio-n40');
update public.loot_oggetti set rarita = 'rara', attivo = true where id = 'stadio-n42';
