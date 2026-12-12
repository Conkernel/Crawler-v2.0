# Registro de cambios

## En desarrollo

- RPC v5 optativa con búsqueda por nombre, ruta o ambos, similitud de trigramas y relevancia por grupo.
- Validadores HTTP persistentes y métricas acumuladas del indexador mediante migración optativa.
- Pruebas SQL en PostgreSQL aislado, pruebas del indexador y procedimientos de activación y rollback.

- Favoritos locales con filtro por texto y extensión y exportación JSON, CSV y TXT.
- Búsquedas guardadas editables, enlaces con filtros validados y preferencias de tema y orden.
- Resaltado de varios términos positivos y foco visible en controles de teclado.
- Consulta de estadísticas al abrir la aplicación, sin sondeo periódico.
- Validación de enlaces de resultados y neutralización de fórmulas en la exportación CSV.
- Validación de develop con pruebas de navegador sobre datos simulados.
- Indexador con reintentos exponenciales y reconciliación limitada a listados FancyIndex reconocidos.
- Dependencias instaladas desde el lockfile y retirada del rastreador web obsoleto y de las copias versionadas de node_modules.
