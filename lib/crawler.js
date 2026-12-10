import axios from 'axios';
import { load } from 'cheerio';
import path from 'node:path';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const MAX_DEPTH = 50;
const MAX_TOTAL_PAGES = 5000;
const MAX_INDEXED_DIRECTORIES = 5000;
const MAX_PAGES_PER_BATCH = 10;
const MAX_PAGE_BYTES = 5 * 1024 * 1024;
const PAGE_TIMEOUT_MS = 8000;

export async function crawlBatch(startUrl, keyword, cursor = null) {
    const start = await publicIpv4For(startUrl);
    const origin = start.parsed.origin;
    if (cursor && cursor.origin !== origin) throw clientError('El cursor no corresponde a esta URL.');

    let mode = cursor?.mode === 'directory-index' ? 'directory-index' : 'crawl';
    let queue = Array.isArray(cursor?.queue)
        ? cursor.queue.filter(item => item && typeof item.url === 'string' &&
            Number.isInteger(item.depth) && item.depth >= 0 && item.depth <= MAX_DEPTH &&
            isSameOrigin(item.url, origin)).slice(0, 50000)
        : [{ url: start.parsed.href, depth: 0 }];

    // elhacker.info publica un árbol de carpetas. Se usa una sola descarga para
    // descubrir las rutas y luego se consultan los índices de carpeta en paralelo.
    if (!cursor && start.parsed.hostname.toLowerCase() === 'elhacker.info' && start.parsed.pathname === '/') {
        try {
            const directoryMap = await fetchPage(new URL('/descargas.html', origin).href);
            const directories = directoryMap ? extractDirectories(directoryMap, origin, keyword) : [];
            if (directories.length) {
                mode = 'directory-index';
                queue = directories.map(url => ({ url, depth: 1 }));
            }
        } catch {
            // Si el índice no está disponible, se conserva el rastreo normal.
        }
    }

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
    const scanLimit = mode === 'directory-index' ? MAX_INDEXED_DIRECTORIES : MAX_TOTAL_PAGES;

    const batch = [];
    while (queue.length && batch.length < MAX_PAGES_PER_BATCH && totalScanned + batch.length < scanLimit) {
        const item = queue.shift();
        queued.delete(item.url);
        if (visited.has(item.url)) continue;
        visited.add(item.url);
        batch.push(item);
    }
    totalScanned += batch.length;

    const pages = await Promise.all(batch.map(async item => {
        try {
            return { item, html: await fetchPage(item.url) };
        } catch {
            return { item, html: null };
        }
    }));

    for (const { item, html } of pages) {
        if (!html) continue;
        const $ = load(html);
        $('a[href]').each((_index, element) => {
            let link;
            try {
                link = new URL($(element).attr('href'), item.url);
            } catch {
                return;
            }
            if (!['http:', 'https:'].includes(link.protocol)) return;

            const normalizedHref = stripHash(link.href);
            const isDirectory = link.pathname.endsWith('/');
            let filename;
            try {
                filename = path.posix.basename(decodeURIComponent(link.pathname));
            } catch {
                filename = path.posix.basename(link.pathname);
            }
            if (link.origin === origin && !isDirectory && filename.toLowerCase().includes(keyword.toLowerCase())) {
                results.set(normalizedHref, { url: normalizedHref, directory: path.posix.dirname(link.pathname) });
            }

            if (mode === 'crawl' && link.origin === origin && item.depth < MAX_DEPTH &&
                !visited.has(normalizedHref) && !queued.has(normalizedHref)) {
                const extension = path.posix.extname(link.pathname).toLowerCase();
                if (!extension || ['.html', '.htm', '.xhtml', '.php', '.asp', '.aspx', '.jsp', '.cfm'].includes(extension)) {
                    queue.push({ url: normalizedHref, depth: item.depth + 1 });
                    queued.add(normalizedHref);
                }
            }
        });
    }

    const truncated = totalScanned >= scanLimit && queue.length > 0;
    const done = queue.length === 0 || truncated;
    const nextCursor = done ? null : {
        mode,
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
        truncated,
        mode
    };
}

function extractDirectories(html, origin, keyword) {
    const $ = load(html);
    const directories = new Map();
    const normalizedKeyword = keyword.toLocaleLowerCase();
    $('a[href]').each((_index, element) => {
        try {
            const link = new URL($(element).attr('href'), `${origin}/descargas.html`);
            if (link.origin !== origin || !link.pathname.endsWith('/') || link.pathname === '/') return;
            const depth = link.pathname.split('/').filter(Boolean).length;
            if (depth > MAX_DEPTH) return;
            link.search = '';
            link.hash = '';
            const segments = link.pathname.split('/').filter(Boolean).map(segment => {
                try {
                    return decodeURIComponent(segment).toLocaleLowerCase();
                } catch {
                    return segment.toLocaleLowerCase();
                }
            });
            const leaf = segments.at(-1) || '';
            const relevance = leaf.includes(normalizedKeyword) ? 0 :
                segments.slice(0, -1).some(segment => segment.includes(normalizedKeyword)) ? 1 : 2;
            directories.set(link.href, { url: link.href, depth, relevance });
        } catch {
            // Enlaces mal formados del mapa se ignoran.
        }
    });
    return Array.from(directories.values())
        .sort((a, b) => a.relevance - b.relevance || a.depth - b.depth || a.url.localeCompare(b.url))
        .map(directory => directory.url);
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
