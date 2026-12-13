-- Frasi di LootOne (14/11/2026, scelte del committente): «Alla prossima!» scende fra le comuni; quattro special nuove.
-- La «barra» e' quanto la frase consuma la pazienza dell'arbitro, sulla scala delle altre special (18-28).
update public.loot_oggetti set rarita = 'comune', dati = dati || '{"img": "/lootone/icone/fumetto-1.svg"}'::jsonb where id = 'frase-30';
insert into public.loot_oggetti (id, tipo, rarita, nome, dati) values
  ('frase-41', 'frase', 'special', 'Pezzo di merda!', '{"verso": "avversario", "barra": 22, "img": "/lootone/icone/fumetto-4.svg"}'::jsonb),
  ('frase-42', 'frase', 'special', 'I tuoi genitori sono fratelli!', '{"verso": "avversario", "barra": 24, "img": "/lootone/icone/fumetto-4.svg"}'::jsonb),
  ('frase-43', 'frase', 'special', 'Ora segno io.', '{"verso": "avversario", "barra": 4, "img": "/lootone/icone/fumetto-4.svg"}'::jsonb),
  ('frase-44', 'frase', 'special', 'Shalom!', '{"verso": "tutti", "barra": 2, "img": "/lootone/icone/fumetto-4.svg"}'::jsonb)
on conflict (id) do update set rarita = excluded.rarita, nome = excluded.nome, dati = excluded.dati;
