-- Dieci canzoni del gol nuove (14/11/2026), con le rarità scelte dal committente. I file sono su R2 in lootone/esultanze/.
insert into public.loot_oggetti (id, tipo, rarita, nome, dati) values
  ('canzone-pino-daniele-yes-i-know-my-way', 'canzone', 'rara', 'Yes I Know My Way · Pino Daniele', '{"file": "pino-daniele-yes-i-know-my-way", "da": "0:43", "img": "/lootone/icone/disco-2.svg"}'::jsonb),
  ('canzone-paola-e-chiara-vamos-a-bailar', 'canzone', 'special', 'Vamos a bailar · Paola e Chiara', '{"file": "paola-e-chiara-vamos-a-bailar-b", "da": "1:11", "img": "/lootone/icone/disco-4.svg"}'::jsonb),
  ('canzone-emma-l-amore-non-mi-basta', 'canzone', 'comune', 'L''amore non mi basta · Emma', '{"file": "emma-l-amore-non-mi-basta", "da": "1:12", "img": "/lootone/icone/disco-1.svg"}'::jsonb),
  ('canzone-avicii-hey-brother', 'canzone', 'ultimate', 'Hey Brother · Avicii', '{"file": "avicii-hey-brother", "da": "1:47", "img": "/lootone/icone/disco-3.svg"}'::jsonb),
  ('canzone-katy-perry-dark-horse', 'canzone', 'rara', 'Dark Horse · Katy Perry', '{"file": "katy-perry-dark-horse", "da": "1:12", "img": "/lootone/icone/disco-2.svg"}'::jsonb),
  ('canzone-spiller-groovejet', 'canzone', 'comune', 'Groovejet · Spiller', '{"file": "spiller-groovejet", "da": "1:35", "img": "/lootone/icone/disco-1.svg"}'::jsonb),
  ('canzone-the-chemical-brothers-galvanize', 'canzone', 'rara', 'Galvanize · The Chemical Brothers', '{"file": "the-chemical-brothers-galvanize-b", "da": "2:50", "img": "/lootone/icone/disco-2.svg"}'::jsonb),
  ('canzone-katy-perry-hot-n-cold', 'canzone', 'comune', 'Hot N Cold · Katy Perry', '{"file": "katy-perry-hot-n-cold", "da": "1:38", "img": "/lootone/icone/disco-1.svg"}'::jsonb),
  ('canzone-eminem-without-me', 'canzone', 'ultimate', 'Without Me · Eminem', '{"file": "eminem-without-me", "da": "2:31", "img": "/lootone/icone/disco-3.svg"}'::jsonb),
  ('canzone-kylie-minogue-can-t-get-you-out-of-my-head', 'canzone', 'special', 'Can''t Get You Out of My Head · Kylie Minogue', '{"file": "kylie-minogue-can-t-get-you-out-of-my-he", "da": "2:32", "img": "/lootone/icone/disco-4.svg"}'::jsonb)
on conflict (id) do update set rarita = excluded.rarita, nome = excluded.nome, dati = excluded.dati;
