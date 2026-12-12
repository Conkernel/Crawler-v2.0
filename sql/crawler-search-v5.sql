BEGIN;
CREATE OR REPLACE FUNCTION public.crawler_search_v5(
 p_query text, p_extension text DEFAULT '', p_page integer DEFAULT 1,
 p_min_bytes bigint DEFAULT NULL, p_max_bytes bigint DEFAULT NULL,
 p_from date DEFAULT NULL, p_to date DEFAULT NULL,
 p_directory text DEFAULT '', p_sort text DEFAULT 'default', p_include_unknown boolean DEFAULT false, p_groups jsonb DEFAULT NULL,
 p_scope text DEFAULT 'name', p_fuzzy boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog
SET pg_trgm.word_similarity_threshold=0.6 AS $$
DECLARE q text; result jsonb; groups jsonb; g jsonb; t jsonb; token_text text; positives integer;
BEGIN
 q:=lower(public.unaccent(trim(coalesce(p_query,''))));
 IF char_length(q) NOT BETWEEN 3 AND 100 OR q !~ '[[:alnum:]]{3}'
 OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100
 OR coalesce(p_extension,'') !~ '^([a-z0-9]{1,12}(,[a-z0-9]{1,12}){0,7})?$'
 OR p_min_bytes<0 OR p_max_bytes<0 OR p_min_bytes>p_max_bytes
 OR p_scope IS NULL OR p_scope NOT IN ('name','path','both') OR p_fuzzy IS NULL
 OR p_from>p_to OR char_length(coalesce(p_directory,''))>300
 OR p_sort IS NULL OR p_sort NOT IN ('default','newest','oldest','largest','smallest','name','relevance')
 THEN RAISE EXCEPTION 'Invalid search parameters' USING ERRCODE='22023'; END IF;
 groups:=coalesce(p_groups,jsonb_build_array(jsonb_build_array(jsonb_build_object('text',q,'exclude',false))));
 IF jsonb_typeof(groups) IS DISTINCT FROM 'array' OR octet_length(groups::text)>4096 THEN RAISE EXCEPTION 'Invalid groups' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(groups) NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'Invalid groups' USING ERRCODE='22023'; END IF;
 FOR g IN SELECT value FROM jsonb_array_elements(groups) LOOP
   IF jsonb_typeof(g) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid group' USING ERRCODE='22023'; END IF;
   IF jsonb_array_length(g) NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'Invalid group' USING ERRCODE='22023'; END IF;
   positives:=0;
   FOR t IN SELECT value FROM jsonb_array_elements(g) LOOP
     token_text:=lower(public.unaccent(t->>'text'));
     IF jsonb_typeof(t) IS DISTINCT FROM 'object' OR jsonb_typeof(t->'text') IS DISTINCT FROM 'string' OR jsonb_typeof(t->'exclude') IS DISTINCT FROM 'boolean' OR (t ? 'phrase' AND jsonb_typeof(t->'phrase') IS DISTINCT FROM 'boolean') OR char_length(token_text) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid term' USING ERRCODE='22023'; END IF;
     IF NOT (t->>'exclude')::boolean AND token_text ~ '[[:alnum:]]{3}' THEN positives:=positives+1; END IF;
   END LOOP;
   IF positives=0 THEN RAISE EXCEPTION 'Each group needs a positive term of at least three alphanumeric characters' USING ERRCODE='22023'; END IF;
 END LOOP;
 WITH terms AS MATERIALIZED (
 SELECT a.group_id, lower(public.unaccent(b.token->>'text')) AS term,
        (b.token->>'exclude')::boolean AS excluded,
        coalesce((b.token->>'phrase')::boolean,false) AS phrase
 FROM jsonb_array_elements(groups) WITH ORDINALITY AS a(g,group_id)
 CROSS JOIN LATERAL jsonb_array_elements(a.g) AS b(token)
 ), patterns AS MATERIALIZED (
 SELECT terms.*, '%'||replace(replace(replace(term,chr(92),chr(92)||chr(92)),'%',chr(92)||'%'),'_',chr(92)||'_')||'%' AS pattern,
        p_fuzzy AND NOT excluded AND NOT phrase AND term ~ '^[[:alnum:]]{4,}$' AS approximate
 FROM terms
 ), anchors AS MATERIALIZED (
 SELECT * FROM patterns WHERE NOT excluded AND term ~ '[[:alnum:]]{3}'
 ), matching_dirs AS MATERIALIZED (
 SELECT DISTINCT d.id
 FROM anchors p JOIN public.crawler_directories d ON d.active AND
   (lower(substr(d.url,length('https://elhacker.info')+1)) LIKE p.pattern ESCAPE chr(92)
    OR (p.approximate AND lower(substr(d.url,length('https://elhacker.info')+1)) OPERATOR(public.%>) p.term))
 WHERE p_scope IN ('path','both')
 ), candidates AS MATERIALIZED (
 SELECT f.id FROM anchors p JOIN public.crawler_files f ON f.active AND
   (f.filename_normalized LIKE p.pattern ESCAPE chr(92) OR
    (p.approximate AND f.filename_normalized OPERATOR(public.%>) p.term))
 WHERE p_scope IN ('name','both')
 UNION
 SELECT f.id FROM matching_dirs d JOIN public.crawler_files f ON f.directory_id=d.id AND f.active
 ), matches AS MATERIALIZED (
 SELECT f.id,f.filename,f.url,d.url AS directory,f.extension,f.size_bytes,f.remote_modified,
        best.score
 FROM candidates c JOIN public.crawler_files f ON f.id=c.id JOIN public.crawler_directories d ON d.id=f.directory_id
 JOIN public.crawler_domains s ON s.id=d.domain_id
 CROSS JOIN LATERAL (SELECT lower(substr(d.url,length('https://elhacker.info')+1)) AS path) dir
 CROSS JOIN LATERAL (
   SELECT max(m.score) AS score
   FROM (
     SELECT p.group_id, avg(CASE WHEN p.excluded THEN NULL WHEN hit.name_hit THEN 4
       WHEN hit.path_hit THEN 3 WHEN hit.name_fuzzy THEN 1+public.word_similarity(p.term,f.filename_normalized)
       WHEN hit.path_fuzzy THEN public.word_similarity(p.term,dir.path) ELSE 0 END) AS score
     FROM patterns p
     CROSS JOIN LATERAL (SELECT
       p_scope IN ('name','both') AND f.filename_normalized LIKE p.pattern ESCAPE chr(92) AS name_hit,
       p_scope IN ('path','both') AND dir.path LIKE p.pattern ESCAPE chr(92) AS path_hit,
       p_scope IN ('name','both') AND p.approximate AND f.filename_normalized OPERATOR(public.%>) p.term AS name_fuzzy,
       p_scope IN ('path','both') AND p.approximate AND dir.path OPERATOR(public.%>) p.term AS path_fuzzy
     ) hit
     GROUP BY p.group_id
     HAVING bool_and(coalesce(hit.name_hit OR hit.path_hit OR hit.name_fuzzy OR hit.path_fuzzy,false) <> p.excluded)
   ) m
 ) best
 WHERE f.active AND d.active AND s.enabled AND s.hostname='elhacker.info' AND best.score IS NOT NULL
 AND (coalesce(p_extension,'')='' OR f.extension=ANY(string_to_array(p_extension,',')))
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
 CASE WHEN p_sort='relevance' THEN score END DESC NULLS LAST,
 CASE WHEN p_sort='name' THEN lower(filename) END ASC NULLS LAST,id) AS rn
 FROM matches
 ), paged AS (SELECT * FROM ranked WHERE rn BETWEEN ((p_page-1)*50+1) AND p_page*50)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),'page',p_page,
 'hasMore',p_page<100 AND (SELECT count(*) FROM matches)>p_page*50,
 'results',coalesce((SELECT jsonb_agg(to_jsonb(paged)-'id'-'rn'-'score' ORDER BY rn) FROM paged),'[]'::jsonb)) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.crawler_search_v5(text,text,integer,bigint,bigint,date,date,text,text,boolean,jsonb,text,boolean) FROM PUBLIC,anon,authenticated;
COMMIT;
NOTIFY pgrst,'reload schema';
