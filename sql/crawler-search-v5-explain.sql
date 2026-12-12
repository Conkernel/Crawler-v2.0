-- Isolated representative dataset only. Execute before and after each optional index.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL pg_trgm.word_similarity_threshold = 0.6;
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT id FROM public.crawler_files WHERE active AND filename_normalized LIKE '%spring%';
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT id FROM public.crawler_files WHERE active AND filename_normalized OPERATOR(public.%>) 'sprng';
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT f.id FROM public.crawler_directories d JOIN public.crawler_files f ON f.directory_id=d.id AND f.active
WHERE d.active AND lower(substr(d.url,length('https://elhacker.info')+1)) LIKE '%cursos%';
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT public.crawler_search_v4('spring',p_include_unknown=>true);
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT public.crawler_search_v5('spring',p_include_unknown=>true);
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT public.crawler_search_v5('spring cursos',p_include_unknown=>true,p_scope=>'both',
 p_groups=>'[[{"text":"spring","exclude":false},{"text":"cursos","exclude":false}]]',p_sort=>'relevance');
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT public.crawler_search_v5('sprng',p_include_unknown=>true,p_fuzzy=>true);
ROLLBACK;
