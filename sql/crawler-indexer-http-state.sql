BEGIN;
ALTER TABLE public.crawler_directories
  ADD COLUMN IF NOT EXISTS http_etag text CHECK (length(http_etag) <= 512),
  ADD COLUMN IF NOT EXISTS http_last_modified text CHECK (length(http_last_modified) <= 64),
  ADD COLUMN IF NOT EXISTS http_full_scan timestamptz,
  ADD COLUMN IF NOT EXISTS review_days smallint CHECK (review_days BETWEEN 1 AND 7),
  ADD COLUMN IF NOT EXISTS changed_scans bigint NOT NULL DEFAULT 0 CHECK (changed_scans >= 0),
  ADD COLUMN IF NOT EXISTS unchanged_scans bigint NOT NULL DEFAULT 0 CHECK (unchanged_scans >= 0),
  ADD COLUMN IF NOT EXISTS last_changed_at timestamptz;
NOTIFY pgrst,'reload schema';
COMMIT;
