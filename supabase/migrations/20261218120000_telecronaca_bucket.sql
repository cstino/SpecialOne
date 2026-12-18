-- Telecronaca a due voci della diretta (18/12/2026): i file audio (battute, nomi dei giocatori e delle squadre,
-- presentazioni negli stadi, aperture delle formazioni) stanno in un bucket pubblico in sola lettura. Li carica
-- tools/telecronaca/carica.mjs con la chiave di servizio; nessuno li scrive dall'app. Non c'e' niente di segreto:
-- sono le voci che tutti sentono in partita.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('telecronaca', 'telecronaca', true, 1048576, array['audio/mpeg', 'application/json'])
on conflict (id) do nothing;
