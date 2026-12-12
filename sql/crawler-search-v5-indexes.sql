-- Optional. Check for equivalent indexes first. Run outside a transaction.
CREATE INDEX CONCURRENTLY IF NOT EXISTS crawler_v5_active_filename_trgm
  ON public.crawler_files USING gin (filename_normalized public.gin_trgm_ops) WHERE active;
CREATE INDEX CONCURRENTLY IF NOT EXISTS crawler_v5_active_path_trgm
  ON public.crawler_directories USING gin (lower(substr(url,length('https://elhacker.info')+1)) public.gin_trgm_ops) WHERE active;
CREATE INDEX CONCURRENTLY IF NOT EXISTS crawler_v5_active_directory_files
  ON public.crawler_files (directory_id) WHERE active;
