-- Apply only after validating output and reviewing the public Data API exposure.
BEGIN;
GRANT EXECUTE ON FUNCTION public.crawler_search_v5(text,text,integer,bigint,bigint,date,date,text,text,boolean,jsonb,text,boolean) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
