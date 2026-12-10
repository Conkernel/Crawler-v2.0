BEGIN;
CREATE OR REPLACE FUNCTION public.crawler_stats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
 'directories',(SELECT count(*) FROM public.crawler_directories d JOIN public.crawler_domains s ON s.id=d.domain_id WHERE s.hostname='elhacker.info' AND d.active AND d.last_scanned IS NOT NULL),
 'files',(SELECT count(*) FROM public.crawler_files f JOIN public.crawler_directories d ON d.id=f.directory_id JOIN public.crawler_domains s ON s.id=d.domain_id WHERE s.hostname='elhacker.info' AND f.active AND d.active AND d.last_scanned IS NOT NULL),
 'last_scan',(SELECT max(d.last_scanned) FROM public.crawler_directories d JOIN public.crawler_domains s ON s.id=d.domain_id WHERE s.hostname='elhacker.info' AND d.active)
 );
$$;
REVOKE ALL ON FUNCTION public.crawler_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crawler_stats() TO anon, authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';
