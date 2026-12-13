-- LootOne: i 25 stadi vecchi (serie s) ricevono le riprese che avevano solo gli stadi nuovi: la veduta da fuori (aerea)
-- e il filmato d'ingresso. La galleria li mostra con le stesse tre voci (Ingresso, Da fuori, Dall'alto).
-- Si aggiungono solo le due chiavi: img, box, video e sposta restano quelli di prima.
update public.loot_oggetti o
set dati = o.dati || v.nuovi::jsonb
from (values
  ('stadio-s18', '{"aerea": "/lootone/stadi/s18-aerea.jpg", "ingresso": "/lootone/stadi/s18-ingresso.mp4"}'),
  ('stadio-s19b', '{"aerea": "/lootone/stadi/s19b-aerea.jpg", "ingresso": "/lootone/stadi/s19b-ingresso.mp4"}'),
  ('stadio-s20b', '{"aerea": "/lootone/stadi/s20b-aerea.jpg", "ingresso": "/lootone/stadi/s20b-ingresso.mp4"}'),
  ('stadio-s21', '{"aerea": "/lootone/stadi/s21-aerea.jpg", "ingresso": "/lootone/stadi/s21-ingresso.mp4"}'),
  ('stadio-s22', '{"aerea": "/lootone/stadi/s22-aerea.jpg", "ingresso": "/lootone/stadi/s22-ingresso.mp4"}'),
  ('stadio-s23b', '{"aerea": "/lootone/stadi/s23b-aerea.jpg", "ingresso": "/lootone/stadi/s23b-ingresso.mp4"}'),
  ('stadio-s24b', '{"aerea": "/lootone/stadi/s24b-aerea.jpg", "ingresso": "/lootone/stadi/s24b-ingresso.mp4"}'),
  ('stadio-s26', '{"aerea": "/lootone/stadi/s26-aerea.jpg", "ingresso": "/lootone/stadi/s26-ingresso.mp4"}'),
  ('stadio-s27', '{"aerea": "/lootone/stadi/s27-aerea.jpg", "ingresso": "/lootone/stadi/s27-ingresso.mp4"}'),
  ('stadio-s30', '{"aerea": "/lootone/stadi/s30-aerea.jpg", "ingresso": "/lootone/stadi/s30-ingresso.mp4"}'),
  ('stadio-s31', '{"aerea": "/lootone/stadi/s31-aerea.jpg", "ingresso": "/lootone/stadi/s31-ingresso.mp4"}'),
  ('stadio-s32', '{"aerea": "/lootone/stadi/s32-aerea.jpg", "ingresso": "/lootone/stadi/s32-ingresso.mp4"}'),
  ('stadio-s34', '{"aerea": "/lootone/stadi/s34-aerea.jpg", "ingresso": "/lootone/stadi/s34-ingresso.mp4"}'),
  ('stadio-s35', '{"aerea": "/lootone/stadi/s35-aerea.jpg", "ingresso": "/lootone/stadi/s35-ingresso.mp4"}'),
  ('stadio-s37b', '{"aerea": "/lootone/stadi/s37b-aerea.jpg", "ingresso": "/lootone/stadi/s37b-ingresso.mp4"}'),
  ('stadio-s38b', '{"aerea": "/lootone/stadi/s38b-aerea.jpg", "ingresso": "/lootone/stadi/s38b-ingresso.mp4"}'),
  ('stadio-s39', '{"aerea": "/lootone/stadi/s39-aerea.jpg", "ingresso": "/lootone/stadi/s39-ingresso.mp4"}'),
  ('stadio-s40', '{"aerea": "/lootone/stadi/s40-aerea.jpg", "ingresso": "/lootone/stadi/s40-ingresso.mp4"}'),
  ('stadio-s41b', '{"aerea": "/lootone/stadi/s41b-aerea.jpg", "ingresso": "/lootone/stadi/s41b-ingresso.mp4"}'),
  ('stadio-s42', '{"aerea": "/lootone/stadi/s42-aerea.jpg", "ingresso": "/lootone/stadi/s42-ingresso.mp4"}'),
  ('stadio-s44', '{"aerea": "/lootone/stadi/s44-aerea.jpg", "ingresso": "/lootone/stadi/s44-ingresso.mp4"}'),
  ('stadio-s45', '{"aerea": "/lootone/stadi/s45-aerea.jpg", "ingresso": "/lootone/stadi/s45-ingresso.mp4"}'),
  ('stadio-s46', '{"aerea": "/lootone/stadi/s46-aerea.jpg", "ingresso": "/lootone/stadi/s46-ingresso.mp4"}'),
  ('stadio-s48', '{"aerea": "/lootone/stadi/s48-aerea.jpg", "ingresso": "/lootone/stadi/s48-ingresso.mp4"}'),
  ('stadio-s49', '{"aerea": "/lootone/stadi/s49-aerea.jpg", "ingresso": "/lootone/stadi/s49-ingresso.mp4"}')
) as v(id, nuovi)
where o.id = v.id and o.tipo = 'stadio';
