# CrawlerPro

Aplicacion Next.js para buscar enlaces a archivos por palabra clave en sitios web publicos. La interfaz y el endpoint `/api/crawl` se ejecutan en la misma aplicacion; no requiere un servidor Express separado.

## Despliegue en AWS Amplify Gen 3

El proyecto usa `amplify.jsonc`, el archivo de configuracion de **AWS Amplify Gen 3 → Deployments → New deployment**. La compilacion usa el adaptador oficial de Next.js y publica `.amplify/`.

Configuracion esperada:

- Instalacion: `npm ci`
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

El campo URL empieza con `https://elhacker.info/`, pero se puede editar o borrar. Para el dominio elhacker.info, la app lee `descargas.html` como mapa y consulta como máximo cuatro índices de carpeta por búsqueda, priorizando las rutas que contienen la palabra clave; para otras URL conserva el rastreo normal con hasta 30 niveles y 5.000 páginas. Cada lote usa como máximo cuatro solicitudes en paralelo, con 4 segundos por página y 5 MB de contenido. Rechaza direcciones privadas, locales y puertos distintos de 80/443. La interfaz muestra el progreso y permite cancelar el rastreo.

La aplicacion puede usar las cuotas del plan gratuito Basic mientras se mantenga dentro de ellas. AWS limita la ejecucion SSR a 60 segundos por peticion y puede pausar el compute al alcanzar cuotas; revisa el consumo y las condiciones actuales de tu cuenta: [precios](https://aws.amazon.com/amplify/pricing/) y [cuotas de Amplify](https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html).
