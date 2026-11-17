-- 17/11/2026: il committente ha scartato la fantasia Special «Cristallo» (non piace). Non la possiede nessuno e
-- nessuna divisa la usa: si spegne nel catalogo, così non esce più dai PallOni. Il disegno resta nel codice.
update public.loot_oggetti set attivo = false where id = 'fantasia-cristallo';
