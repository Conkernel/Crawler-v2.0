# CrawlerPro

Aplicación Next.js para buscar archivos de elhacker.info en un índice PostgreSQL. GitHub Actions ejecuta el indexador por separado. La interfaz conserva favoritos, búsquedas guardadas y preferencias en el navegador.

Consulta la [guía de operación](docs/operacion.md) para el contrato de la API, las funciones SQL, las pruebas aisladas y la recuperación, y el [registro de cambios](CHANGELOG.md) para el detalle de cada versión.

## Despliegue en AWS Amplify Gen 3

El proyecto usa `amplify.jsonc`, el archivo de configuracion de **AWS Amplify Gen 3 → Deployments → New deployment**. La compilacion usa el adaptador oficial de Next.js y publica `.amplify/`.

Configuracion esperada:

- Instalación: `npm ci`
- Build: `npx @aws-amplifygen3/adapter-nextjs`
- Directorio de salida: `.amplify`

`amplify.jsonc` contiene estos valores. Confirma los cambios en GitHub y despliega la rama conectada. Si la consola sigue mostrando `dist`, revisa en **Settings → Build settings → Source configuration** que el directorio raiz sea `./` y que la rama use este repositorio.

## Ejecucion local

Requiere Node.js 22.12 o posterior y npm 10 o posterior.

```bash
npm ci
npm run dev
```

Abre `http://localhost:3000`. La comprobacion de salud esta en `/api/health`.

## Limites y coste

Las búsquedas consultan el índice a través de `crawler_search_v4`. El indexador lee `descargas.html` y los listados de directorio del dominio configurado, respeta robots.txt y programa reintentos para las revisiones fallidas. El proceso de búsqueda permite cancelar la solicitud desde la interfaz.

La aplicacion puede usar las cuotas del plan gratuito Basic mientras se mantenga dentro de ellas. AWS limita la ejecucion SSR a 60 segundos por peticion y puede pausar el compute al alcanzar cuotas; revisa el consumo y las condiciones actuales de tu cuenta: [precios](https://aws.amazon.com/amplify/pricing/) y [cuotas de Amplify](https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html).
