-- Disable INDEXER_HTTP_STATE and export any needed observations first.
BEGIN;
ALTER TABLE public.crawler_directories
  DROP COLUMN IF EXISTS http_etag,
  DROP COLUMN IF EXISTS http_last_modified,
  DROP COLUMN IF EXISTS http_full_scan,
  DROP COLUMN IF EXISTS review_days,
  DROP COLUMN IF EXISTS changed_scans,
  DROP COLUMN IF EXISTS unchanged_scans,
  DROP COLUMN IF EXISTS last_changed_at;
NOTIFY pgrst,'reload schema';
COMMIT;
