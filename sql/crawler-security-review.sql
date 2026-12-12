-- Read-only catalogue inspection. Run in the isolated validation database first.
SELECT p.oid::regprocedure AS rpc, r.rolname AS owner, p.prosecdef AS definer,
       p.proconfig AS configuration,
       has_function_privilege('anon',p.oid,'EXECUTE') AS anon_exec,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_exec
FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'crawler\_%' ESCAPE chr(92)
ORDER BY 1;

SELECT relname, relrowsecurity, relforcerowsecurity, pg_get_userbyid(relowner) AS owner,
       has_table_privilege('anon',oid,'SELECT') AS anon_select,
       has_table_privilege('authenticated',oid,'UPDATE') AS authenticated_update
FROM pg_class WHERE relnamespace='public'::regnamespace
AND relname IN ('crawler_files','crawler_directories','crawler_domains');

SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname='public'
AND tablename IN ('crawler_files','crawler_directories','crawler_domains')
ORDER BY tablename, policyname;
