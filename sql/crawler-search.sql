BEGIN;
CREATE OR REPLACE FUNCTION public.crawler_search(p_query text, p_extension text DEFAULT '', p_page integer DEFAULT 1)
RETURNS TABLE(filename text,url text,directory text,extension text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE q text;
BEGIN
  q := lower(public.unaccent(trim(coalesce(p_query,''))));
  IF char_length(q) NOT BETWEEN 3 AND 100 OR q !~ '[[:alnum:]]{3}' OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100 OR coalesce(p_extension,'') !~ '^[a-z0-9]{0,12}$' THEN
    RAISE EXCEPTION 'Invalid search parameters' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  SELECT f.filename,f.url,d.url,f.extension
  FROM public.crawler_files f
  JOIN public.crawler_directories d ON d.id=f.directory_id
  JOIN public.crawler_domains s ON s.id=d.domain_id
  WHERE f.active AND d.active AND s.enabled AND s.hostname='elhacker.info'
    AND f.filename_normalized LIKE '%' || replace(replace(replace(q,chr(92),chr(92)||chr(92)),'%',chr(92)||'%'),'_',chr(92)||'_') || '%' ESCAPE chr(92)
    AND (coalesce(p_extension,'')='' OR f.extension=p_extension)
  ORDER BY f.id LIMIT 51 OFFSET ((p_page-1)*50);
END;
$$;
REVOKE ALL ON FUNCTION public.crawler_search(text,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crawler_search(text,text,integer) TO anon, authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';
