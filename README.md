# CrawlerPro

Aplicación Express para buscar enlaces cuyo nombre de archivo contiene una palabra clave. La interfaz y el endpoint se sirven desde el mismo dominio.

## Despliegue en AWS Amplify Hosting

1. Sube este proyecto a un repositorio Git y conéctalo desde AWS Amplify Hosting.
2. Deja que Amplify detecte `amplify.yml`. La compilación usa Node.js 22, instala dependencias con `npm ci` y genera `.amplify-hosting/`.
3. Espera a que termine el despliegue y abre la URL que proporciona Amplify. La comprobación de salud está en `/api/health`.

El manifiesto despliega Express como compute de Amplify y entrega CSS, JavaScript e imágenes como archivos estáticos. No se necesita configurar una URL de API ni habilitar CORS. El límite de rastreo es de 30 páginas, con un máximo de 8 segundos y 2 MB por página.

## Costes

El nivel y sus cuotas dependen del tipo y la antigüedad de la cuenta AWS. El alojamiento estático y el compute de Amplify pueden consumir cuotas distintas; las peticiones y duración de SSR/compute cuentan para el uso mensual. AWS puede detener el servicio al alcanzar ciertas cuotas en planes sin sobrecoste, y recursos o tráfico fuera de las cuotas pueden generar cargos según el plan vigente. Revisa la página de uso y facturación de tu cuenta antes de publicar y monitorízala después. No se puede garantizar coste cero para cualquier cuenta o volumen de uso.

Precios actuales: [AWS Amplify Hosting](https://aws.amazon.com/amplify/amplifyhosting/) y [cuotas y límites de Amplify](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html).

## Ejecución local

```bash
npm ci
npm start
```

Abre `http://localhost:3000`.
