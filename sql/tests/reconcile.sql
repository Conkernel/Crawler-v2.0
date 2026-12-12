CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql STABLE
AS $$ SELECT current_setting('fixture.indexer_uid',true) $$;
INSERT INTO public.crawler_directories VALUES (99,1,'https://elhacker.info/reconcile/',true);
INSERT INTO public.crawler_files (id,directory_id,url,active) VALUES
  (991,99,'https://elhacker.info/reconcile/keep',true),
  (992,99,'https://elhacker.info/reconcile/missing',true),
  (993,99,'https://elhacker.info/reconcile/another',true);

DO $$
DECLARE
  present text[] := ARRAY['https://elhacker.info/reconcile/keep','https://elhacker.info/reconcile/another'];
  account text;
  removed integer;
BEGIN
  -- The fixture reads the configured identifier from the legacy RPC, without duplicating it or using credentials.
  account := (regexp_match(pg_get_functiondef('public.crawler_reconcile_directory(bigint,text[])'::regprocedure),
    'auth[.]uid[(][)] IS DISTINCT FROM ''([^'']+)'''))[1];
  IF account IS NULL THEN RAISE EXCEPTION 'Missing fixture indexer identity'; END IF;
  PERFORM set_config('fixture.indexer_uid','unauthorised-fixture',true);
  BEGIN
    PERFORM public.crawler_reconcile_directory(99,present);
    RAISE EXCEPTION 'unauthorised reconciliation succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('fixture.indexer_uid',account,true);

  removed := public.crawler_reconcile_directory(99,present);
  IF removed <> 0 OR
     NOT EXISTS (SELECT 1 FROM public.crawler_files WHERE id=992 AND active AND missing_since IS NOT NULL) THEN
    RAISE EXCEPTION 'the first observation must only mark a missing file';
  END IF;
  UPDATE public.crawler_files SET missing_since=now()-interval '25 hours' WHERE id=992;
  removed := public.crawler_reconcile_directory(99,ARRAY[]::text[]);
  IF removed <> 0 OR
     NOT EXISTS (SELECT 1 FROM public.crawler_files WHERE id=992 AND active AND missing_since IS NULL) THEN
    RAISE EXCEPTION 'an empty listing must cancel pending removals';
  END IF;
  UPDATE public.crawler_files SET missing_since=now()-interval '25 hours' WHERE id=992;
  removed := public.crawler_reconcile_directory(99,present[1:1]);
  IF removed <> 0 OR
     NOT EXISTS (SELECT 1 FROM public.crawler_files WHERE id=992 AND active) THEN
    RAISE EXCEPTION 'a partially truncated listing must preserve files';
  END IF;
  PERFORM public.crawler_reconcile_directory(99,present);
  UPDATE public.crawler_files SET missing_since=now()-interval '25 hours' WHERE id=992;
  removed := public.crawler_reconcile_directory(99,present);
  IF removed <> 1 OR
     NOT EXISTS (SELECT 1 FROM public.crawler_files WHERE id=992 AND NOT active) THEN
    RAISE EXCEPTION 'a confirmed absence must deactivate the missing file';
  END IF;
  PERFORM public.crawler_reconcile_directory(99,array_append(present,'https://elhacker.info/reconcile/missing'));
  IF NOT EXISTS (SELECT 1 FROM public.crawler_files WHERE id=992 AND active AND missing_since IS NULL) THEN
    RAISE EXCEPTION 'a reappearing file must be reactivated';
  END IF;
END $$;
