import axios from 'axios';
import { load } from 'cheerio';
import path from 'node:path';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const MAX_DEPTH = 30;
const MAX_TOTAL_PAGES = 5000;
const PAGES_PER_BATCH = 8;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const PAGE_TIMEOUT_MS = 4000;

export async function crawlBatch(startUrl, keyword, cursor = null) {
    const start = await publicIpv4For(startUrl);
    const origin = start.parsed.origin;
    if (cursor && cursor.origin !== origin) throw clientError('El cursor no corresponde a esta URL.');

    const queue = Array.isArray(cursor?.queue)
        ? cursor.queue.filter(item => item && typeof item.url === 'string' &&
            Number.isInteger(item.depth) && item.depth >= 0 && item.depth <= MAX_DEPTH &&
            isSameOrigin(item.url, origin)).slice(0, 50000)
        : [{ url: start.parsed.href, depth: 0 }];
    const visited = new Set(Array.isArray(cursor?.visited)
        ? cursor.visited.filter(item => typeof item === 'string' && isSameOrigin(item, origin)).slice(-MAX_TOTAL_PAGES)
        : []);
    const results = new Map(Array.isArray(cursor?.results)
        ? cursor.results.filter(item => item && typeof item.url === 'string' && isSameOrigin(item.url, origin))
            .slice(0, 10000).map(item => [item.url, { url: item.url, directory: String(item.directory || '/') }])
        : []);
    const queued = new Set(queue.map(item => item.url));
    let totalScanned = Number.isInteger(cursor?.totalScanned) && cursor.totalScanned >= 0
        ? Math.min(cursor.totalScanned, MAX_TOTAL_PAGES)
        : 0;
    let scannedThisBatch = 0;

    while (queue.length && scannedThisBatch < PAGES_PER_BATCH && totalScanned < MAX_TOTAL_PAGES) {
        const { url: currentUrl, depth } = queue.shift();
        queued.delete(currentUrl);
        if (visited.has(currentUrl)) continue;
        visited.add(currentUrl);
        totalScanned++;
        scannedThisBatch++;

        try {
            const html = await fetchPage(currentUrl);
            if (!html) continue;
            const $ = load(html);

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

                const normalizedHref = stripHash(link.href);
                if (link.origin === origin && depth < MAX_DEPTH && !visited.has(normalizedHref) && !queued.has(normalizedHref)) {
                    const extension = path.posix.extname(link.pathname).toLowerCase();
                    if (!extension || ['.html', '.htm', '.xhtml', '.php', '.asp', '.aspx', '.jsp', '.cfm'].includes(extension)) {
                        queue.push({ url: normalizedHref, depth: depth + 1 });
                        queued.add(normalizedHref);
                    }
                }
            });
        } catch {
            // Una página inaccesible o una redirección no detiene el resto del rastreo.
        }
    }

    const truncated = totalScanned >= MAX_TOTAL_PAGES && queue.length > 0;
    const done = queue.length === 0 || truncated;
    const nextCursor = done ? null : {
        origin,
        queue,
        visited: Array.from(visited),
        results: Array.from(results.values()),
        totalScanned
    };

    return {
        results: Array.from(results.values()),
        cursor: nextCursor,
        scanned: totalScanned,
        queued: queue.length,
        done,
        truncated
    };
}

function isSameOrigin(input, origin) {
    try {
        return new URL(input).origin === origin;
    } catch {
        return false;
    }
}

function stripHash(input) {
    const parsed = new URL(input);
    parsed.hash = '';
    return parsed.href;
}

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
    const pinnedLookup = (_hostname, options, callback) => {
        if (options?.all) {
            callback(null, [{ address, family: 4 }]);
            return;
        }
        callback(null, address, 4);
    };
    const agentOptions = { lookup: pinnedLookup };
    const response = await axios.get(parsed.href, {
        timeout: PAGE_TIMEOUT_MS,
        maxRedirects: 0,
        maxContentLength: MAX_PAGE_BYTES,
        maxBodyLength: MAX_PAGE_BYTES,
        responseType: 'text',
        headers: { 'User-Agent': 'CrawlerPro/2.0 (+public website crawler)' },
        httpAgent: new http.Agent(agentOptions),
        httpsAgent: new https.Agent(agentOptions),
        validateStatus: status => status >= 200 && status < 300
    });
    const contentType = response.headers['content-type'] || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) return null;
    return response.data;
}
