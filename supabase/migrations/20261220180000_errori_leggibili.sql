-- Errori leggibili (20/12/2026). Il PostgREST sul Mac (v14) risponde 500 ai codici 55000, P0002 e 54000
-- e nasconde il messaggio: l'app mostrava «Something went wrong» al posto dei nostri testi
-- («Il mercato è chiuso…», «L'osservatore ha già una ricerca in corso.»…). P0001 diventa un 400 col messaggio.
-- Nessuna funzione e nessun client intercetta quei codici (controllato): cambia solo cosa arriva al telefono.
-- Riscrittura meccanica delle definizioni vive: solo il valore di «errcode = '…'», nient'altro.
do $$
declare
  r record;
  v_def text;
  n int := 0;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname in ('public', 'private') and p.prokind = 'f'
      and p.prosrc ~ 'errcode\s*=\s*''(55000|P0002|54000)'''
  loop
    v_def := regexp_replace(pg_get_functiondef(r.oid), '(errcode\s*=\s*)''(55000|P0002|54000)''', '\1''P0001''', 'g');
    execute v_def;
    n := n + 1;
  end loop;
  raise notice 'funzioni aggiornate: %', n;
end $$;
