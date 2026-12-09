import { crawlBatch } from '../../../lib/crawler.js';

export const runtime = 'nodejs';
export const maxDuration = 55;

export async function POST(request) {
    let body;
    try {
        body = await request.json();
    } catch {
        return Response.json({ error: 'El cuerpo de la petición no es JSON válido.' }, { status: 400 });
    }

    const { targetUrl, keyword } = body || {};
    if (typeof targetUrl !== 'string' || typeof keyword !== 'string' || !keyword.trim()) {
        return Response.json({ error: 'Introduce una URL y una palabra clave.' }, { status: 400 });
    }
    if (targetUrl.length > 2048 || keyword.trim().length > 100) {
        return Response.json({ error: 'La URL o la palabra clave supera el límite permitido.' }, { status: 400 });
    }

    try {
        const batch = await crawlBatch(targetUrl.trim(), keyword.trim(), body.cursor || null);
        return Response.json(batch);
    } catch (error) {
        const status = error.statusCode || 500;
        if (status >= 500) console.error('Crawling error:', error.message);
        return Response.json({ error: status < 500 ? error.message : 'No se pudo completar el rastreo.' }, { status });
    }
}
