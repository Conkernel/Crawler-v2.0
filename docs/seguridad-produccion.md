# Protección de producción

La API limita por instancia las consultas nuevas a 120 por minuto, cuatro simultáneas y una aproximada simultánea. Las respuestas en caché y consultas idénticas en curso no consumen admisión adicional. No se confía en cabeceras IP suministradas por el cliente. Estos límites no son globales ni protegen el acceso directo a la Data API.

Antes de retirar permisos de RPC antiguas, verificar que producción usa v5 y que no existen consumidores de esas funciones. Mantener v4 para reversión hasta decidir su retirada. La clave publicable no es una credencial privilegiada. RLS y permisos SQL constituyen la frontera de seguridad. No usar credenciales del indexador para búsquedas públicas.

No se ha establecido un límite SQL efectivo para las sesiones públicas; el timeout del navegador no garantiza cancelación en PostgreSQL. Revisar las capacidades del proveedor antes de modificar roles o permisos. Mantener overages desactivados y revisar cuotas. Ante abuso sostenido, deshabilitar temporalmente el acceso público a las RPC afectadas (interrumpe búsquedas), restaurar permisos tras mitigar el incidente.
