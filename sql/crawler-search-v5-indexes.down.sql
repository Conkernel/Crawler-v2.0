-- Run outside a transaction. These names are reserved for the optional v5 indexes.
DROP INDEX CONCURRENTLY IF EXISTS public.crawler_v5_active_filename_trgm;
DROP INDEX CONCURRENTLY IF EXISTS public.crawler_v5_active_path_trgm;
DROP INDEX CONCURRENTLY IF EXISTS public.crawler_v5_active_directory_files;
