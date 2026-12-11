BEGIN;
CREATE OR REPLACE FUNCTION public.crawler_stats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH dirs AS MATERIALIZED (
 SELECT d.id,d.last_scanned,d.last_error FROM public.crawler_directories d JOIN public.crawler_domains s ON s.id=d.domain_id WHERE s.hostname='elhacker.info' AND s.enabled AND d.active
 ), files AS (
 SELECT count(*) AS total,count(f.size_bytes) AS sizes,count(f.remote_modified) AS dates FROM public.crawler_files f JOIN dirs d ON d.id=f.directory_id WHERE f.active AND d.last_scanned IS NOT NULL
 )
 SELECT jsonb_build_object('directories',(SELECT count(last_scanned) FROM dirs),'total_directories',(SELECT count(*) FROM dirs),'not_found',(SELECT count(*) FROM dirs WHERE last_error='HTTP 404'),'last_scan',(SELECT max(last_scanned) FROM dirs),'files',total,'files_with_size',sizes,'files_with_date',dates) FROM files;
$$;
REVOKE ALL ON FUNCTION public.crawler_stats() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crawler_stats() TO anon,authenticated;
COMMIT;
NOTIFY pgrst,'reload schema';
