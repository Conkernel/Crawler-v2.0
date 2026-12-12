# Activación de la búsqueda v5 y del estado HTTP

## Contrato de búsqueda

`crawler_search_v5` conserva los argumentos y el resultado de v4. Añade `p_scope` (`name`, `path`, `both`) y `p_fuzzy` (por defecto, falso). En HTTP corresponden a `scope` y `fuzzy`. En el modo combinado, cada término de un grupo AND puede coincidir en cualquiera de los campos, y una exclusión descarta la coincidencia en cualquiera de ellos. El filtro anterior `directory` sigue restringiendo los resultados por fragmento de URL.

La ruta se compara en la representación de la URL almacenada, sin el origen y en minúsculas. Los caracteres codificados deben buscarse en esa misma representación. Las frases se buscan como subcadenas literales. La aproximación usa similitud de palabras de `pg_trgm` con umbral 0,6 para términos positivos, alfanuméricos, de cuatro o más caracteres y sin comillas. La relevancia toma la media de los términos positivos del mejor grupo OR satisfecho, con prioridad para coincidencias literales de nombre y ruta y desempate estable por ID.

## Instalación, permisos y activación

1. En PostgreSQL aislado, comprobar que `unaccent` y `pg_trgm` están en `public`, igual que exige v4. Aplicar `sql/crawler-search-v5.sql` y ejecutar las comprobaciones con datos representativos. Este SQL instala v5 con permisos restringidos.
2. Ejecutar `sql/crawler-security-review.sql` con un rol de inspección. Revisar el propietario de las RPC, los permisos de ejecución y las políticas efectivas de las tres tablas. Las políticas del servicio desplegado deben verificarse en su entorno. `SECURITY DEFINER` puede operar con los privilegios de un propietario que eluda RLS. El propietario debería tener los permisos mínimos necesarios y la función conserva un `search_path` fijo y nombres de objetos cualificados.
3. Medir los índices opcionales según el apartado siguiente y, tras autorización, instalar v5 en el entorno objetivo. Ejecutar `sql/crawler-search-v5-grant.sql` solo si se admite que los roles de lectura puedan invocar la RPC a través de la API de datos. Probar también el acceso directo con los roles reales y confirmar que las tablas privadas y la reconciliación mantienen sus restricciones.
4. Configurar `NEXT_PUBLIC_CRAWLER_SEARCH_V5=true` en la **compilación** del entorno aprobado y verificar los selectores y la API. Sin esa variable o con `false`, se usa v4 y la API devuelve 400 si recibe una modalidad exclusiva de v5.

La concurrencia de Next.js y su caché son por instancia. La RPC accesible directamente queda fuera de ese control. Como mitigaciones sin coste adicional, mantener desactivado el modo aproximado por defecto, medir cargas y errores de la RPC, limitar los permisos de las funciones y evaluar un límite de ejecución por rol si el proveedor lo permite. Un tope de tiempo acota trabajo por consulta, mientras que una cuota distribuida requiere un punto de control compartido. Revisar las capacidades y cuotas incluidas en el plan antes de habilitar una protección en el borde.

## Índices y medición

Ejecutar `sql/crawler-search-v5-explain.sql` en una copia representativa. Sus primeras consultas exponen los planes de candidatos y las llamadas a PL/pgSQL miden latencia y buffers totales. Para ver los planes internos de las llamadas puede usarse `auto_explain` con consultas anidadas en un entorno de diagnóstico que lo permita.

- El GIN parcial de nombre acelera subcadenas y los operadores de similitud. Reutilizar un índice equivalente de v4 si existe.
- El GIN parcial de ruta usa exactamente la expresión del motor. Indexa directorios activos y añade espacio y coste de escritura cuando cambian.
- El B-tree parcial por `directory_id` acelera la expansión de los directorios candidatos a sus archivos activos. Comprobar si ya existe un índice equivalente.

`sql/crawler-search-v5-indexes.sql` es opcional. Ejecutarlo fuera de una transacción, de forma secuencial y con espacio disponible. Comparar latencia, buffers, filas descartadas y tamaño de los índices con varios términos, directorios amplios y páginas altas. Revisar índices inválidos tras una interrupción de `CREATE INDEX CONCURRENTLY` antes de reintentar.

## Estado HTTP y rollback

Aplicar `sql/crawler-indexer-http-state.sql` y comprobar que la cuenta del indexador puede consultar y actualizar las columnas nuevas conforme a RLS. Activar después la variable de repositorio `INDEXER_HTTP_STATE=true`. Los validadores se guardan tras una lectura reconocida y operaciones correctas. Un 304 conserva el hash, los archivos y los validadores, actualiza el calendario y cuenta como revisión sin cambios. Se programa una lectura completa como máximo a los 21 días, sujeta a la frecuencia y capacidad de ejecución del indexador. Con reconciliación habilitada, la primera revisión tras un cambio recupera el cuerpo para confirmar ausencias.

Los contadores acumulados y la fecha del último cambio quedan en `crawler_directories`. Los resúmenes de GitHub Actions registran por ejecución cuántos directorios cambiaron, permanecieron iguales o devolvieron 304. El uso del almacenamiento se comprueba al inicio y antes de operaciones que pueden ampliar el índice. Las comprobaciones simultáneas comparten llamada y se mantiene el umbral de 800 MiB.

Para volver a v4, reconstruir con la variable de v5 desactivada y verificar que la versión servida llama a v4. Después puede retirarse v5 con `sql/crawler-search-v5.down.sql` y eliminar únicamente los índices opcionales de este bloque con su script correspondiente. Para revertir el estado HTTP, desactivar primero `INDEXER_HTTP_STATE` y esperar a que finalice cualquier indexación en curso. Exportar las métricas que deban conservarse antes de ejecutar `sql/crawler-indexer-http-state.down.sql`, que elimina esas columnas.

## Empaquetado local

Con el entorno libre de credenciales de producción, ejecutar `npm.cmd ci` y `npx.cmd --yes @aws-amplifygen3/adapter-nextjs` en PowerShell desde la raíz. El adaptador debe generar `.amplify/deployment-manifest.json` y `.amplify/compute/default`. La CI prueba las migraciones y sus reversiones en un contenedor PostgreSQL con datos sintéticos.

## Compatibilidad con Amplify Gen 3

Amplify restringe SET pg_trgm.word_similarity_threshold dentro de la definicion de funciones. La migracion utiliza el umbral efectivo del servidor, comprobado en produccion con un valor de 0.6.
