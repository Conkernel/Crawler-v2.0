-- Disable NEXT_PUBLIC_CRAWLER_SEARCH_V5 and verify v4 before dropping v5.
BEGIN;
DROP FUNCTION IF EXISTS public.crawler_search_v5(text,text,integer,bigint,bigint,date,date,text,text,boolean,jsonb,text,boolean);
NOTIFY pgrst,'reload schema';
COMMIT;
