-- LootOne: i 21 stadi nuovi (N1-N21) entrano nel catalogo con tutte le loro riprese: vista dall'alto (img),
-- veduta da fuori (aerea) e filmato d'ingresso (ingresso). La collezione le mostra in galleria, la live le usa
-- per l'intro. I riquadri del campo sono quelli misurati di src/live/stadi.js.
insert into public.loot_oggetti (id, tipo, rarita, nome, dati) values
  ('stadio-n1', 'stadio', 'comune', 'Di paese', '{"img": "/lootone/stadi/n1.jpg", "box": [189.0, 343.0, 627.0, 1021.5], "aerea": "/lootone/stadi/n1-aerea.jpg", "ingresso": "/lootone/stadi/n1-ingresso.mp4"}'::jsonb),
  ('stadio-n2', 'stadio', 'comune', 'Universitario', '{"img": "/lootone/stadi/n2.jpg", "box": [231.0, 448.0, 541.0, 915.0], "aerea": "/lootone/stadi/n2-aerea.jpg", "ingresso": "/lootone/stadi/n2-ingresso.mp4"}'::jsonb),
  ('stadio-n3', 'stadio', 'comune', 'Sul fiume', '{"img": "/lootone/stadi/n3.jpg", "box": [160.0, 329.0, 598.0, 1031.0], "aerea": "/lootone/stadi/n3-aerea.jpg", "ingresso": "/lootone/stadi/n3-ingresso.mp4"}'::jsonb),
  ('stadio-n4', 'stadio', 'comune', 'Fra i palazzi popolari', '{"img": "/lootone/stadi/n4.jpg", "box": [223.0, 433.0, 547.0, 931.0], "aerea": "/lootone/stadi/n4-aerea.jpg", "ingresso": "/lootone/stadi/n4-ingresso.mp4"}'::jsonb),
  ('stadio-n5', 'stadio', 'comune', 'Dell''oratorio', '{"img": "/lootone/stadi/n5.jpg", "box": [195.5, 394.0, 563.0, 965.0], "aerea": "/lootone/stadi/n5-aerea.jpg", "ingresso": "/lootone/stadi/n5-ingresso.mp4"}'::jsonb),
  ('stadio-n6', 'stadio', 'comune', 'Dei ferrovieri', '{"img": "/lootone/stadi/n6.jpg", "box": [200.0, 389.0, 559.0, 970.0], "aerea": "/lootone/stadi/n6-aerea.jpg", "ingresso": "/lootone/stadi/n6-ingresso.mp4"}'::jsonb),
  ('stadio-n7', 'stadio', 'comune', 'Del mercato', '{"img": "/lootone/stadi/n7.jpg", "box": [131.0, 310.5, 594.5, 1038.5], "aerea": "/lootone/stadi/n7-aerea.jpg", "ingresso": "/lootone/stadi/n7-ingresso.mp4"}'::jsonb),
  ('stadio-n8', 'stadio', 'comune', 'Della fabbrica', '{"img": "/lootone/stadi/n8.jpg", "box": [209.0, 441.0, 566.5, 1002.0], "aerea": "/lootone/stadi/n8-aerea.jpg", "ingresso": "/lootone/stadi/n8-ingresso.mp4"}'::jsonb),
  ('stadio-n9', 'stadio', 'comune', 'Fra le vigne', '{"img": "/lootone/stadi/n9.jpg", "box": [212.0, 414.0, 567.0, 953.5], "aerea": "/lootone/stadi/n9-aerea.jpg", "ingresso": "/lootone/stadi/n9-ingresso.mp4"}'::jsonb),
  ('stadio-n11', 'stadio', 'comune', 'Nella cava', '{"img": "/lootone/stadi/n11.jpg", "box": [198.0, 383.0, 577.0, 1004.5], "aerea": "/lootone/stadi/n11-aerea.jpg", "ingresso": "/lootone/stadi/n11-ingresso.mp4"}'::jsonb),
  ('stadio-n12', 'stadio', 'rara', 'Nel bosco', '{"img": "/lootone/stadi/n12.jpg", "box": [179.5, 348.0, 579.0, 1010.0], "aerea": "/lootone/stadi/n12-aerea.jpg", "ingresso": "/lootone/stadi/n12-ingresso.mp4"}'::jsonb),
  ('stadio-n13', 'stadio', 'rara', 'Sulla scogliera', '{"img": "/lootone/stadi/n13.jpg", "box": [225.0, 417.0, 554.0, 946.0], "aerea": "/lootone/stadi/n13-aerea.jpg", "ingresso": "/lootone/stadi/n13-ingresso.mp4"}'::jsonb),
  ('stadio-n14', 'stadio', 'rara', 'Nella neve', '{"img": "/lootone/stadi/n14.jpg", "box": [214.0, 434.0, 545.0, 929.0], "aerea": "/lootone/stadi/n14-aerea.jpg", "ingresso": "/lootone/stadi/n14-ingresso.mp4"}'::jsonb),
  ('stadio-n16', 'stadio', 'rara', 'Nell''oasi', '{"img": "/lootone/stadi/n16.jpg", "box": [207.0, 404.0, 558.0, 963.0], "aerea": "/lootone/stadi/n16-aerea.jpg", "ingresso": "/lootone/stadi/n16-ingresso.mp4"}'::jsonb),
  ('stadio-n17', 'stadio', 'rara', 'Sull''isola', '{"img": "/lootone/stadi/n17.jpg", "box": [210.0, 401.0, 549.0, 964.0], "aerea": "/lootone/stadi/n17-aerea.jpg", "ingresso": "/lootone/stadi/n17-ingresso.mp4"}'::jsonb),
  ('stadio-n19', 'stadio', 'ultimate', 'Di ghiaccio', '{"img": "/lootone/stadi/n19.jpg", "box": [172.5, 371.0, 588.5, 1006.0], "aerea": "/lootone/stadi/n19-aerea.jpg", "ingresso": "/lootone/stadi/n19-ingresso.mp4"}'::jsonb),
  ('stadio-n20', 'stadio', 'ultimate', 'Colosseo moderno', '{"img": "/lootone/stadi/n20.jpg", "box": [199.0, 408.0, 559.0, 958.0], "aerea": "/lootone/stadi/n20-aerea.jpg", "ingresso": "/lootone/stadi/n20-ingresso.mp4"}'::jsonb),
  ('stadio-n10', 'stadio', 'comune', 'Sul lago', '{"img": "/lootone/stadi/n10.jpg", "box": [158.0, 333.0, 601.0, 1043.0], "aerea": "/lootone/stadi/n10-aerea.jpg", "ingresso": "/lootone/stadi/n10-ingresso.mp4"}'::jsonb),
  ('stadio-n15', 'stadio', 'rara', 'Giapponese', '{"img": "/lootone/stadi/n15.jpg", "box": [158.0, 333.0, 601.0, 1043.0], "aerea": "/lootone/stadi/n15-aerea.jpg", "ingresso": "/lootone/stadi/n15-ingresso.mp4"}'::jsonb),
  ('stadio-n18', 'stadio', 'rara', 'Nel castello', '{"img": "/lootone/stadi/n18.jpg", "box": [158.0, 333.0, 601.0, 1043.0], "aerea": "/lootone/stadi/n18-aerea.jpg", "ingresso": "/lootone/stadi/n18-ingresso.mp4"}'::jsonb),
  ('stadio-n21', 'stadio', 'ultimate', 'Tempio', '{"img": "/lootone/stadi/n21.jpg", "box": [158.0, 332.5, 601.0, 1043.0], "aerea": "/lootone/stadi/n21-aerea.jpg", "ingresso": "/lootone/stadi/n21-ingresso.mp4"}'::jsonb)
on conflict (id) do update set dati = excluded.dati, nome = excluded.nome, rarita = excluded.rarita;
