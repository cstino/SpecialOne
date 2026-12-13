-- Serie F in archivio (13/12/2026, decisione del committente): dopo tre stagioni la Serie F riparte da capo in una lega
-- nuova. La lega vecchia resta com'e', in sola lettura: classifiche, partite, tabellini e albo d'oro si possono sempre
-- rivedere. Nessun dato viene cancellato.
--
-- Come si spegne:
--   * stato 'conclusa' e fase 'terminata': simulazione, estrazioni, aste, formazioni del PC, promemoria e richieste dei
--     giocatori guardano tutti lo stato 'stagione' o la fase 'normale', quindi si fermano da soli;
--   * l'off-season verso la Season 4 (id 22) si chiude senza passaggio di stagione: non parte mai;
--   * mercato bloccato, casino e QuizOne spenti (i crediti erano della lega vecchia);
--   * leagues.archiviata: l'app mostra solo le pagine da guardare (niente mercato, off-season, BetOne, Album, Admin).

alter table public.leagues add column if not exists archiviata boolean not null default false;

update public.offseasons
set stato = 'conclusa', conclusa_il = now()
where league_id = 63 and stato = 'aperta';

update public.leagues
set archiviata = true,
    nome = 'Serie F · Archivio S1-3',
    stato = 'conclusa',
    fase_carriera = 'terminata',
    mercato_bloccato = true,
    casino_crazyone = false,
    casino_aviatone = false,
    casino_blackjack = false,
    casino_roulette = false,
    quizzone = false
where id = 63;
