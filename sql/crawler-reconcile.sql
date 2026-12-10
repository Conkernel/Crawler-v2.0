BEGIN;
ALTER TABLE public.crawler_files ADD COLUMN IF NOT EXISTS missing_since timestamptz;
CREATE OR REPLACE FUNCTION public.crawler_reconcile_directory(p_directory_id bigint,p_seen_urls text[])
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE n integer; previous_count integer; directory_url text;
BEGIN
 IF auth.uid() IS DISTINCT FROM 'ZETNaKwq65M8xmRUHGaKjyWRiRrkUIY5' THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 SELECT url INTO directory_url FROM public.crawler_directories WHERE id=p_directory_id AND active FOR UPDATE;
 IF NOT FOUND OR p_seen_urls IS NULL OR EXISTS (SELECT 1 FROM unnest(p_seen_urls) u WHERE u IS NULL OR left(u,length(directory_url))<>directory_url) THEN RAISE EXCEPTION 'Invalid listing'; END IF;
 UPDATE public.crawler_files SET missing_since=NULL,active=true WHERE directory_id=p_directory_id AND url=ANY(p_seen_urls) AND (missing_since IS NOT NULL OR NOT active);
 SELECT count(*) INTO previous_count FROM public.crawler_files WHERE directory_id=p_directory_id AND active;
 -- Never deactivate on empty or unusually incomplete listings.
 IF cardinality(p_seen_urls)=0 OR cardinality(p_seen_urls)*2<previous_count THEN
   UPDATE public.crawler_files SET missing_since=NULL WHERE directory_id=p_directory_id AND missing_since IS NOT NULL AND active;
   RETURN 0;
 END IF;
 UPDATE public.crawler_files SET active=false WHERE directory_id=p_directory_id AND active AND NOT(url=ANY(p_seen_urls)) AND missing_since<=now()-interval '24 hours';
 GET DIAGNOSTICS n=ROW_COUNT;
 UPDATE public.crawler_files SET missing_since=now() WHERE directory_id=p_directory_id AND active AND NOT(url=ANY(p_seen_urls)) AND missing_since IS NULL;
 RETURN n;
END; $$;
REVOKE ALL ON FUNCTION public.crawler_reconcile_directory(bigint,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crawler_reconcile_directory(bigint,text[]) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
