BEGIN;
CREATE OR REPLACE FUNCTION public.crawler_search_v3(
 p_query text, p_extension text DEFAULT '', p_page integer DEFAULT 1,
 p_min_bytes bigint DEFAULT NULL, p_max_bytes bigint DEFAULT NULL,
 p_from date DEFAULT NULL, p_to date DEFAULT NULL,
 p_directory text DEFAULT '', p_sort text DEFAULT 'default', p_include_unknown boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q text; result jsonb;
BEGIN
 q:=lower(public.unaccent(trim(coalesce(p_query,''))));
 IF char_length(q) NOT BETWEEN 3 AND 100 OR q !~ '[[:alnum:]]{3}'
 OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100
 OR coalesce(p_extension,'') !~ '^[a-z0-9]{0,12}$'
 OR p_min_bytes<0 OR p_max_bytes<0 OR p_min_bytes>p_max_bytes
 OR p_from>p_to OR char_length(coalesce(p_directory,''))>300
 OR p_sort IS NULL OR p_sort NOT IN ('default','newest','oldest','largest','smallest','name')
 THEN RAISE EXCEPTION 'Invalid search parameters' USING ERRCODE='22023'; END IF;
 WITH matches AS MATERIALIZED (
 SELECT f.id,f.filename,f.url,d.url AS directory,f.extension,f.size_bytes,f.remote_modified
 FROM public.crawler_files f JOIN public.crawler_directories d ON d.id=f.directory_id
 JOIN public.crawler_domains s ON s.id=d.domain_id
 WHERE f.active AND d.active AND s.enabled AND s.hostname='elhacker.info'
 AND f.filename_normalized LIKE '%'||replace(replace(replace(q,chr(92),chr(92)||chr(92)),'%',chr(92)||'%'),'_',chr(92)||'_')||'%' ESCAPE chr(92)
 AND (coalesce(p_extension,'')='' OR f.extension=p_extension)
 AND (p_include_unknown IS TRUE OR (f.size_bytes IS NOT NULL AND f.remote_modified IS NOT NULL))
 AND (p_min_bytes IS NULL OR f.size_bytes>=p_min_bytes OR (p_include_unknown AND f.size_bytes IS NULL))
 AND (p_max_bytes IS NULL OR f.size_bytes<=p_max_bytes OR (p_include_unknown AND f.size_bytes IS NULL))
 AND (p_from IS NULL OR f.remote_modified >= (p_from::timestamp AT TIME ZONE 'UTC') OR (p_include_unknown AND f.remote_modified IS NULL))
 AND (p_to IS NULL OR f.remote_modified < ((p_to::timestamp + interval '1 day') AT TIME ZONE 'UTC') OR (p_include_unknown AND f.remote_modified IS NULL))
 AND (coalesce(p_directory,'')='' OR strpos(lower(d.url),lower(p_directory))>0)
 ), ranked AS (
 SELECT *,row_number() OVER (ORDER BY
 CASE WHEN p_sort='newest' THEN remote_modified END DESC NULLS LAST,
 CASE WHEN p_sort='oldest' THEN remote_modified END ASC NULLS LAST,
 CASE WHEN p_sort='largest' THEN size_bytes END DESC NULLS LAST,
 CASE WHEN p_sort='smallest' THEN size_bytes END ASC NULLS LAST,
 CASE WHEN p_sort='name' THEN lower(filename) END ASC NULLS LAST,id) AS rn
 FROM matches
 ), paged AS (SELECT * FROM ranked WHERE rn BETWEEN ((p_page-1)*50+1) AND p_page*50)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),'page',p_page,
 'hasMore',p_page<100 AND (SELECT count(*) FROM matches)>p_page*50,
 'results',coalesce((SELECT jsonb_agg(to_jsonb(paged)-'id'-'rn' ORDER BY rn) FROM paged),'[]'::jsonb)) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.crawler_search_v3(text,text,integer,bigint,bigint,date,date,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crawler_search_v3(text,text,integer,bigint,bigint,date,date,text,text,boolean) TO anon,authenticated;
COMMIT;
NOTIFY pgrst,'reload schema';
