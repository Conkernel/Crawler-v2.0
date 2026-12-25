# CrawlerPro — Indexación y búsqueda de archivos

Aplicación Next.js para buscar archivos de elhacker.info en un índice PostgreSQL. Proyecto personal centrado en la automatización del despliegue, la operación de servicios, la monitorización y las pruebas de infraestructura.

[![Producción](https://github.com/Conkernel/Crawler-v2.0/actions/workflows/production-tests.yml/badge.svg)](https://github.com/Conkernel/Crawler-v2.0/actions/workflows/production-tests.yml)
[![Indexador](https://github.com/Conkernel/Crawler-v2.0/actions/workflows/indexer.yml/badge.svg)](https://github.com/Conkernel/Crawler-v2.0/actions/workflows/indexer.yml)

## Arquitectura

- **Aplicación:** Next.js (App Router) y React, desplegada en AWS Amplify Gen 3. API de búsqueda, estadísticas y comprobación de salud. La interfaz almacena favoritos, búsquedas guardadas y preferencias en el navegador.
- **Datos:** PostgreSQL mediante la API de datos de Amplify. Búsqueda indexada por funciones SQL, con filtros, términos excluidos y paginación. Existe una RPC v5 optativa, documentada en su propia guía.
- **Indexador:** GitHub Actions ejecuta un proceso Node.js separado de la aplicación. Lee listados de directorio del dominio configurado, respeta robots.txt y reintenta revisiones fallidas.
- **Operación:** caché y admisión de consultas por instancia, permisos SQL/RLS, gestión separada de credenciales del indexador y procedimientos de recuperación.

```mermaid
flowchart LR
    A[Navegador] --> B[Next.js / AWS Amplify]
    B --> C[Data API / PostgreSQL]
    D[GitHub Actions] --> E[Indexador Node.js]
    F[Listados de directorio] --> E
    E --> C
```

## CI/CD y validación

- [Validación de develop](.github/workflows/develop.yml): sintaxis, pruebas unitarias, del indexador y SQL sobre PostgreSQL aislado, compilación, Playwright y auditoría de dependencias.
- [Indexación](.github/workflows/indexer.yml): ejecución programada o manual; dependencias y credenciales separadas.
- [Pruebas de producción](.github/workflows/production-tests.yml): ejecución programada o manual contra la aplicación desplegada.
- [Historial de GitHub Actions](https://github.com/Conkernel/Crawler-v2.0/actions) para consultar resultados.

## Ejecución local

Requiere Node.js 22.12 o posterior y npm 10 o posterior.

```bash
npm ci
npm run dev
```

Abre `http://localhost:3000`. Endpoint de salud: `/api/health`. Para validar la lógica de búsqueda sin depender de datos de producción:

```bash
node --test app/tests/search.test.mjs
npm run build
```

Consulta la guía de operación para pruebas de navegador y arranque local. No utilices credenciales de producción en pruebas locales ni en la rama develop.

## Despliegue en AWS Amplify Gen 3

El archivo [`amplify.jsonc`](amplify.jsonc) configura **AWS Amplify Gen 3 → Deployments → New deployment** mediante el adaptador de Next.js:

- Instalación: `npm ci`
- Build: `npx @aws-amplifygen3/adapter-nextjs`
- Directorio de salida: `.amplify`

Verifica la rama conectada y el directorio raíz `./`. Si la consola sigue mostrando `dist`, revisa **Settings → Build settings → Source configuration**. La promoción a master activa el despliegue automático existente; comprueba el identificador de despliegue, el endpoint de salud y una búsqueda. Las migraciones SQL tienen su propio procedimiento de vuelta atrás.

## Límites y coste

Por defecto se utiliza `crawler_search_v4`; v5 puede habilitarse mediante configuración de compilación y migración SQL autorizada. El cliente permite cancelar una solicitud, pero esto no garantiza la cancelación en PostgreSQL. Revisa el consumo, las [cuotas](https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html) y las [condiciones de precios](https://aws.amazon.com/amplify/pricing/) vigentes de tu cuenta.

## Documentación

- [Operación, API, pruebas y recuperación](docs/operacion.md).
- [Seguridad y protección de producción](docs/seguridad-produccion.md).
- [Activación v5 y estado HTTP](docs/busqueda-v5.md).
- [Registro de cambios](CHANGELOG.md).
