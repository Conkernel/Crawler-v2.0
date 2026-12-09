const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');
const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(express.static(PUBLIC_DIR, { index: 'index.html', maxAge: '1h' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

app.post('/api/crawl', async (req, res) => {
    const { targetUrl, keyword } = req.body || {};
    if (typeof targetUrl !== 'string' || typeof keyword !== 'string' || !keyword.trim()) {
        return res.status(400).json({ error: 'Introduce una URL y una palabra clave.' });
    }
    if (keyword.trim().length > 100) {
        return res.status(400).json({ error: 'La palabra clave no puede superar 100 caracteres.' });
    }

    try {
        const results = await crawl(targetUrl.trim(), keyword.trim());
        return res.json({ results });
    } catch (error) {
        const status = error.statusCode || 500;
        if (status >= 500) console.error('Crawling error:', error.message);
        return res.status(status).json({ error: status < 500 ? error.message : 'No se pudo completar el rastreo.' });
    }
});

app.use((_req, res) => res.status(404).json({ error: 'Recurso no encontrado.' }));

async function publicIpv4For(input) {
    let parsed;
    try {
        parsed = new URL(input);
    } catch {
        throw clientError('La URL no es válida.');
    }

    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw clientError('Solo se permiten URLs HTTP o HTTPS sin credenciales.');
    }
    if (parsed.port && !['80', '443'].includes(parsed.port)) {
        throw clientError('Solo se permiten los puertos 80 y 443.');
    }

    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
        throw clientError('No se permiten direcciones locales o internas.');
    }

    let address;
    if (net.isIP(hostname) === 4) {
        address = hostname;
    } else if (net.isIP(hostname) === 6) {
        throw clientError('Las direcciones IPv6 no están habilitadas.');
    } else {
        try {
            const records = await dns.lookup(hostname, { all: true, family: 4, verbatim: true });
            if (!records.length || records.some(record => !isPublicIpv4(record.address))) {
                throw clientError('El dominio debe resolver únicamente a direcciones IPv4 públicas.');
            }
            address = records[0].address;
        } catch (error) {
            if (error.statusCode) throw error;
            throw clientError('No se pudo resolver el dominio a una dirección IPv4 pública.');
        }
    }

    if (!isPublicIpv4(address)) throw clientError('No se permiten direcciones IP privadas o reservadas.');
    return { parsed, address };
}

function isPublicIpv4(address) {
    const octets = address.split('.').map(Number);
    if (octets.length !== 4 || octets.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return false;
    const [a, b, c] = octets;
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 192 && b === 0 && c === 0) ||
        (a === 198 && (b === 18 || b === 19)) ||
        (a === 198 && b === 51 && c === 100) ||
        (a === 203 && b === 0 && c === 113));
}

function clientError(message) {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
}

async function fetchPage(input) {
    const { parsed, address } = await publicIpv4For(input);
    const pinnedLookup = (_hostname, _options, callback) => callback(null, address, 4);
    const agentOptions = { lookup: pinnedLookup };
    const response = await axios.get(parsed.href, {
        timeout: 8000,
        maxRedirects: 0,
        maxContentLength: 2 * 1024 * 1024,
        maxBodyLength: 2 * 1024 * 1024,
        responseType: 'text',
        headers: { 'User-Agent': 'CrawlerPro/1.0 (+public website crawler)' },
        httpAgent: new http.Agent(agentOptions),
        httpsAgent: new https.Agent(agentOptions),
        validateStatus: status => status >= 200 && status < 300
    });
    const contentType = response.headers['content-type'] || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) return null;
    return response.data;
}

async function crawl(startUrl, keyword) {
    const start = await publicIpv4For(startUrl);
    const origin = start.parsed.origin;
    const queue = [start.parsed.href];
    const visited = new Set();
    const results = new Map();
    const maxPages = 30;

    while (queue.length && visited.size < maxPages) {
        const currentUrl = queue.shift();
        if (visited.has(currentUrl)) continue;
        visited.add(currentUrl);

        try {
            const html = await fetchPage(currentUrl);
            if (!html) continue;
            const $ = cheerio.load(html);

            $('a[href]').each((_index, element) => {
                let link;
                try {
                    link = new URL($(element).attr('href'), currentUrl);
                } catch {
                    return;
                }
                if (!['http:', 'https:'].includes(link.protocol)) return;

                let filename;
                try {
                    filename = path.posix.basename(decodeURIComponent(link.pathname));
                } catch {
                    filename = path.posix.basename(link.pathname);
                }
                if (filename.toLowerCase().includes(keyword.toLowerCase())) {
                    results.set(link.href, { url: link.href, directory: path.posix.dirname(link.pathname) });
                }

                if (link.origin === origin && !visited.has(link.href)) {
                    const extension = path.posix.extname(link.pathname).toLowerCase();
                    if (!['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.pdf', '.zip', '.css', '.js', '.mp4', '.mp3'].includes(extension)) {
                        queue.push(link.href);
                    }
                }
            });
        } catch (error) {
            // A page failure or redirect does not prevent crawling the remaining pages.
            if (error.code === 'ERR_BAD_RESPONSE' || error.response?.status === 429) continue;
        }
    }

    return Array.from(results.values());
}

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});
