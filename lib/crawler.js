import axios from 'axios';
import { load } from 'cheerio';
import path from 'node:path';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const MAX_PAGES = 10;
const PAGE_TIMEOUT_MS = 4000;
const MAX_PAGE_BYTES = 1024 * 1024;

export async function crawl(startUrl, keyword) {
    const start = await publicIpv4For(startUrl);
    const origin = start.parsed.origin;
    const queue = [start.parsed.href];
    const visited = new Set();
    const results = new Map();

    while (queue.length && visited.size < MAX_PAGES) {
        const currentUrl = queue.shift();
        if (visited.has(currentUrl)) continue;
        visited.add(currentUrl);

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

                if (link.origin === origin && !visited.has(link.href)) {
                    const extension = path.posix.extname(link.pathname).toLowerCase();
                    if (!['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.pdf', '.zip', '.css', '.js', '.mp4', '.mp3'].includes(extension)) {
                        queue.push(link.href);
                    }
                }
            });
        } catch {
            // Una página inaccesible o una redirección no detiene el resto del rastreo.
        }
    }

    return Array.from(results.values());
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
    const pinnedLookup = (_hostname, _options, callback) => callback(null, address, 4);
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
