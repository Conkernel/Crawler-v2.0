import { load } from 'cheerio';

export const origin = 'https://elhacker.info';

export function links($, base, selector = 'a[href]') {
  const out = new Set();
  $(selector).each((_, a) => {
    try {
      const u = new URL($(a).attr('href'), base);
      if (u.origin === origin && !u.search && !u.hash && !u.username && !u.password) out.add(u.href);
    } catch {}
  });
  return [...out];
}
function parseSize(value) {
  const m=value.trim().match(/^(\d+(?:\.\d+)?)\s*(B|KiB|MiB|GiB|TiB)?$/i);
  if(!m) return null;
  const power=['b','kib','mib','gib','tib'].indexOf((m[2]||'B').toLowerCase());
  const bytes=Math.round(Number(m[1])*1024**power);
  return Number.isSafeInteger(bytes) && bytes>=0 ? bytes : null;
}
function parseDate(value) {
  const m=value.trim().match(/^(\d{4})-([A-Za-z]{3})-(\d{2}) (\d{2}):(\d{2})$/);
  if(!m) return null;
  const month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase());
  if(month<0) return null;
  // Source timezone is unspecified; UTC is a provisional interpretation.
  const d=new Date(Date.UTC(+m[1],month,+m[3],+m[4],+m[5]));
  if(d.getUTCFullYear()!==+m[1] || d.getUTCMonth()!==month || d.getUTCDate()!==+m[3] || d.getUTCHours()!==+m[4] || d.getUTCMinutes()!==+m[5]) return null;
  return d.toISOString();
}
export function parseListing(html, url) {
    const $ = load(html);
    const localLinks = links($,url).filter(h => h.startsWith(url) && h !== url);
    const directLinks = localLinks.filter(h => !h.slice(url.length).replace(/\/$/,'').includes('/'));
    const heading = $('title').text()+' '+$('h1').text();
    const table = $('table#list');
    const headers = table.find('thead').text();
    const bodyRows = table.find('tbody tr');
    const emptyFancyIndex = table.length === 1 &&
      /File Name/i.test(headers) && /File Size/i.test(headers) && /Date/i.test(headers) &&
      bodyRows.length === 1 &&
      bodyRows.find('td.link a[href="../"]').length === 1 &&
      bodyRows.find('a[href]').length === 1 &&
      bodyRows.find('td.size').text().trim() === '-' &&
      bodyRows.find('td.date').text().trim() === '-';
    const coursePage = $('video#video[src]').length === 1 && $('nav#navContainer ul#nav').length === 1 && $('script[src="media/js/course.json.js"]').length === 1;
    const directLinkSet = new Set(directLinks);
    const tableLinks = links($, url, 'table#list tbody td.link a[href]');
    const fancyIndex = table.length === 1 && /File Name/i.test(headers) && /File Size/i.test(headers) && /Date/i.test(headers) &&
      bodyRows.length > 0 && bodyRows.toArray().every(row => {
        const anchor = $(row).find('td.link a[href]');
        if (anchor.length !== 1) return false;
        const href = anchor.attr('href');
        if (href === '../') return true;
        try { return directLinkSet.has(new URL(href, url).href); }
        catch { return false; }
      });
    const listing = coursePage || emptyFancyIndex || fancyIndex || /index of|directory listing|listado|directorio/i.test(heading) || directLinks.length > 0;
    const canReconcile = fancyIndex && (emptyFancyIndex || tableLinks.some(link => directLinkSet.has(link) && !link.endsWith('/')));
    if (!listing) throw new Error('Unrecognized listing: title='+JSON.stringify($('title').text().slice(0,150))+'; anchors='+$('a[href]').length);
    const entries = directLinks.filter(h => !h.endsWith('/'));
    const children = new Set(directLinks.filter(h=>h.endsWith('/')));
    if(coursePage) {
      // Discover only directories explicitly referenced by the HTML.
      $('video[src], track[src], script[src], link[href]').each((_,el)=>{
        try {
          const u=new URL($(el).attr('src') || $(el).attr('href'),url);
          if(u.origin!==origin || !u.href.startsWith(url) || u.search || u.hash) return;
          const parent=new URL('.',u).href;
          if(parent!==url && parent.startsWith(url)) children.add(parent);
        } catch {}
      });
    }
    const metadata=new Map();
    bodyRows.each((_,el)=>{
      const row=$(el);
      const href=row.find('td.link a[href]').first().attr('href');
      if(!href) return;
      try {
        const h=new URL(href,url).href;
        metadata.set(h,{size_bytes:parseSize(row.find('td.size').text()),remote_modified:parseDate(row.find('td.date').text())});
      } catch {}
    });
    return { entries, children, metadata, coursePage, canReconcile: canReconcile && !coursePage };
}
