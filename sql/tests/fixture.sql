CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE EXTENSION unaccent WITH SCHEMA public;
CREATE EXTENSION pg_trgm WITH SCHEMA public;
CREATE TABLE crawler_domains (id bigint PRIMARY KEY, hostname text, enabled boolean);
CREATE TABLE crawler_directories (id bigint PRIMARY KEY, domain_id bigint, url text, active boolean);
CREATE TABLE crawler_files (
  id bigint PRIMARY KEY, directory_id bigint, filename text, filename_normalized text,
  url text, extension text, size_bytes bigint, remote_modified timestamptz, active boolean
);
ALTER TABLE crawler_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE crawler_directories ENABLE ROW LEVEL SECURITY;
ALTER TABLE crawler_domains ENABLE ROW LEVEL SECURITY;
INSERT INTO crawler_domains VALUES (1,'elhacker.info',true),(2,'otra.example',true);
INSERT INTO crawler_directories VALUES
  (1,1,'https://elhacker.info/cursos/linux/',true),
  (2,1,'https://elhacker.info/guias/',true),
  (3,1,'https://elhacker.info/cursos/linux/archivado/',false),
  (4,2,'https://otra.example/cursos/',true);
INSERT INTO crawler_files VALUES
  (1,1,'Spring Boot.pdf','spring boot.pdf','https://elhacker.info/cursos/linux/a.pdf','pdf',100,'2025-01-02',true),
  (2,2,'Spring Linux.pdf','spring linux.pdf','https://elhacker.info/guias/b.pdf','pdf',200,'2025-01-03',true),
  (3,1,'Linux.txt','linux.txt','https://elhacker.info/cursos/linux/c.txt','txt',NULL,NULL,true),
  (4,3,'Spring.pdf','spring.pdf','https://elhacker.info/cursos/linux/archivado/d.pdf','pdf',100,'2025-01-02',true),
  (5,4,'Spring.pdf','spring.pdf','https://otra.example/cursos/e.pdf','pdf',100,'2025-01-02',true);
INSERT INTO crawler_files
SELECT n+10,2,'Manual '||n,'manual '||n,'https://elhacker.info/guias/manual-'||n,'pdf',100,'2025-01-02',true
FROM generate_series(1,51) n;
