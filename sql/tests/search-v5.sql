DO $$
DECLARE result jsonb;
BEGIN
 IF has_function_privilege('anon','public.crawler_search_v5(text,text,integer,bigint,bigint,date,date,text,text,boolean,jsonb,text,boolean)','EXECUTE') THEN
  RAISE EXCEPTION 'v5 must be private before explicit activation';
 END IF;
 IF public.crawler_search_v5('spring') <> public.crawler_search_v4('spring') THEN
  RAISE EXCEPTION 'default scope differs from v4';
 END IF;
 IF public.crawler_search_v5('cursos',p_scope=>'path',p_include_unknown=>true)->>'total' <> '2' THEN
  RAISE EXCEPTION 'path scope or active/domain filter';
 END IF;
 result := public.crawler_search_v5('spring linux',p_scope=>'both',p_sort=>'relevance',
   p_groups=>'[[{"text":"spring","exclude":false},{"text":"linux","exclude":false}]]');
 IF result->>'total' <> '2' OR result#>>'{results,0,filename}' <> 'Spring Linux.pdf' THEN
  RAISE EXCEPTION 'cross-field AND or relevance: %', result;
 END IF;
 result := public.crawler_search_v5('spring -boot OR "linux"',
   p_scope=>'both',p_extension=>'pdf',p_min_bytes=>150,p_from=>'2025-01-03',
   p_groups=>'[[{"text":"spring","exclude":false},{"text":"boot","exclude":true}],[{"text":"linux","exclude":false,"phrase":true}]]');
 IF result->>'total' <> '1' OR result#>>'{results,0,filename}' <> 'Spring Linux.pdf' THEN
  RAISE EXCEPTION 'OR, exclusion or filters';
 END IF;
 IF public.crawler_search_v5('springg',p_fuzzy=>true)->>'total' <> '2'
 OR public.crawler_search_v5('springg',p_fuzzy=>false)->>'total' <> '0'
 OR public.crawler_search_v5('"springg"',p_fuzzy=>true,
    p_groups=>'[[{"text":"springg","exclude":false,"phrase":true}]]')->>'total' <> '0' THEN
  RAISE EXCEPTION 'optional fuzzy or quoted term';
 END IF;
 result := public.crawler_search_v5('manual');
 IF result->>'total' <> '51' OR result->>'hasMore' <> 'true' OR jsonb_array_length(result->'results') <> 50
 OR jsonb_array_length(public.crawler_search_v5('manual',p_page=>2)->'results') <> 1 THEN
  RAISE EXCEPTION 'pagination';
 END IF;
END $$;
