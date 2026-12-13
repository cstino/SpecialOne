-- Season 4, LootOne (scelta del committente del 16/11): cinque canzoni Rare salgono a Ultimate.
update public.loot_oggetti set rarita = 'ultimate'
 where tipo = 'canzone' and rarita = 'rara' and id in (
   'canzone-evanescence-bring-me-to-life',
   'canzone-katy-perry-dark-horse',
   'canzone-the-chemical-brothers-galvanize',
   'canzone-queen-the-show-must-go-on',
   'canzone-emma-l-amore-non-mi-basta');
