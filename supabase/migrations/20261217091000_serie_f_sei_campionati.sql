-- Serie F (lega 65): sei campionati in piu' nel pool di draft, svincolati e osservatore (committente, 17/12/2026).
-- I giocatori (3.182 nuovi dal CSV FC 26 del 21/09/2025) si importano con tools/importazione/normalizza.py, che ora
-- comprende questi campionati; i potenziali di lega con private.genera_potenziali_lega.
update public.leagues
set campionati_attivi = campionati_attivi || array['Serie B', 'Ligue 2', '2. Bundesliga', 'La Liga 2', 'Série A', 'Liga Profesional de Fútbol']::text[]
where id = 65 and not ('Serie B' = any (campionati_attivi));
