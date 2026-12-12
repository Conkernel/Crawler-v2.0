SET ROLE anon;
DO $$
BEGIN
 IF public.crawler_search_v5('spring')->>'total' <> '2' THEN
  RAISE EXCEPTION 'activated anon RPC failed';
 END IF;
 BEGIN
  PERFORM 1 FROM public.crawler_files;
  RAISE EXCEPTION 'anon unexpectedly has direct table access';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
