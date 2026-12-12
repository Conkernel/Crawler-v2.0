# Operación de Crawler

## Arquitectura y API

La aplicación Next.js usa App Router. El navegador guarda favoritos, historial, búsquedas y preferencias en localStorage. La consulta de archivos se ejecuta en PostgreSQL mediante la API de datos de Amplify Gen 3. GitHub Actions ejecuta el indexador por separado, con una cuenta específica y credenciales almacenadas como secretos.

| Ruta | Contrato |
|---|---|
| GET /api/health | Comprobación del proceso de la aplicación. |
| GET /api/search | Recibe `q`, `extension`, `page`, `min`, `max`, `from`, `to`, `directory`, `sort` e `includeUnknown`. Devuelve `results`, `page`, `total` y `hasMore`. |
| GET /api/stats | Estado agregado del índice mediante `crawler_stats`. |
| POST /api/crawl | Ruta retirada del flujo de rastreo público, responde 410. |

La búsqueda admite hasta cuatro grupos separados mediante OR, hasta ocho términos por grupo, frases entre comillas y términos excluidos mediante un guion. La API devuelve 400 para filtros inválidos, 414 para solicitudes superiores al límite de longitud, 429 cuando la instancia ya procesa ocho búsquedas distintas y 503 si la consulta al backend falla.

## PostgreSQL

- `crawler_search_v4` valida argumentos, genera candidatos a partir del nombre normalizado y después aplica condiciones positivas, negativas y filtros. El filtro `directory` combina una búsqueda por nombre con una restricción por ruta. La relevancia ya usa similitud de trigramas como criterio de ordenación.
- `crawler_stats` agrega progreso y cobertura de metadatos. `crawler_storage_bytes` aplica el umbral de seguridad del indexador.
- `crawler_reconcile_directory` desactiva entradas ausentes tras una lectura válida. El indexador exige un patrón FancyIndex reconocible para invocarla.
- Las funciones `SECURITY DEFINER` requieren revisión de propietario, privilegios EXECUTE y acceso a las tablas. La RPC pública de búsqueda puede invocarse a través de la API de datos con un rol que tenga permiso, al margen de la caché y del límite local de Next.js.

La búsqueda exclusivamente por ruta y la coincidencia aproximada con umbral necesitan un contrato de búsqueda adicional. Antes de introducirlo, medir los planes con `EXPLAIN (ANALYZE, BUFFERS)` sobre una base de pruebas y comparar resultados y coste con v4. Publicar una función versionada en una migración independiente facilita volver a v4 sin pérdida de datos.

## Validación local

Desde la raíz, usar Node.js 22. En PowerShell, usar `npm.cmd` y `npx.cmd` si la política de ejecución bloquea los wrappers de PowerShell.

```powershell
npm.cmd ci
node --test app/tests/search.test.mjs
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run start -- --hostname 127.0.0.1
```

En otra terminal, ejecutar `node app/tests/browser.mjs`. Las pruebas de navegador interceptan las peticiones del backend y bloquean solicitudes fuera de localhost. Dejar las credenciales de producción fuera del entorno local y de los trabajos de develop.

En Windows, se puede usar Edge instalado estableciendo `$env:PLAYWRIGHT_BROWSER_CHANNEL = 'msedge'` en la terminal de pruebas. GitHub Actions usa el Chromium de Playwright.

El indexador se audita por separado porque instala sus propias dependencias. Los selectores de Cheerio son constantes del código. La reconciliación exige una tabla FancyIndex reconocible y no se ejecuta ante errores HTTP. Los validadores ETag y Last-Modified requerirían persistencia entre ejecuciones y una prueba de que el origen los aplica de manera fiable a sus listados.

## Despliegue y recuperación

1. Verificar los checks de develop y la configuración de Amplify Gen 3, incluida la rama conectada y el directorio de salida de `amplify.jsonc`.
2. Registrar el identificador de despliegue activo y el commit asociado. El administrador debe aprobar la publicación y gestionar por separado cualquier cambio de PostgreSQL.
3. La promoción a master activa el despliegue automático existente. Verificar el endpoint de salud, una búsqueda y las cabeceras una vez publicado.
4. Si hay una regresión, seleccionar en Amplify el último despliegue de producción correcto o ejecutar `aws amplifygen3 rollback --env production` si el entorno se llama `production` y el operador tiene permisos sobre ese entorno. Comprobar el despliegue activo y el dominio. Detener o revertir la promoción del commit defectuoso antes de la siguiente ejecución automática.

La recuperación de Amplify recupera el artefacto web. Cualquier migración de base de datos requiere su propio procedimiento de vuelta atrás.
