import { createClient } from '@aws-amplifygen3/backend-client-js';
import { load } from 'cheerio';
import robotsParser from 'robots-parser';
import { createHash } from 'node:crypto';

const origin = 'https://elhacker.info';
const agent = 'CrawlerIndexer';
const limit = 100;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let nextRequest = 0;
async function get(url, robots, max = 5 * 1024 * 1024) {
  if (robots && robots.isAllowed(url, agent) === false) throw new Error('Blocked by robots.txt');
  for (let attempt = 0; attempt < 3; attempt++) {
    const slot = Math.max(Date.now(), nextRequest);
    nextRequest = slot + Math.max(500, (robots?.getCrawlDelay(agent) || 0) * 1000);
    await sleep(Math.max(0, slot - Date.now()));
    try {
      const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(8000), headers:{'User-Agent':agent}});
      if (response.status === 404 && url.endsWith('/robots.txt')) return '';
      if (!response.ok) {
        if (response.status === 429 || response.status === 403) throw Object.assign(new Error('HTTP '+response.status), {fatal:true});
        throw new Error('HTTP '+response.status);
      }
      if (!/text\/(html|plain)|application\/xhtml\+xml/i.test(response.headers.get('content-type') || '')) throw new Error('Unexpected content type');
      const chunks = []; let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > max) throw new Error('Response too large');
        chunks.push(chunk);
      }
      return Buffer.concat(chunks).toString('utf8');
    } catch (e) {
      if (e.fatal || attempt === 2) throw e;
      await sleep(1000 * (attempt + 1));
    }
  }
}
function links(html, base) {
  const $ = load(html);
  const out = new Set();
  $('a[href]').each((_, a) => {
    try {
      const u = new URL($(a).attr('href'), base);
      if (u.origin === origin && !u.search && !u.hash && !u.username && !u.password) out.add(u.href);
    } catch {}
  });
  return [...out];
}
function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
const db = createClient(process.env.AMPLIFY_BACKEND_URL, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
checked(await db.auth.signIn.email({email:process.env.INDEXER_EMAIL,password:process.env.INDEXER_PASSWORD}));
const [domain] = checked(await db.from('crawler_domains').select('id,base_url,sitemap_url').eq('hostname','elhacker.info').eq('enabled',true));
if (!domain || domain.base_url !== origin+'/' || domain.sitemap_url !== origin+'/descargas.html') throw new Error('Unexpected domain configuration');
const robots = robotsParser(origin+'/robots.txt', await get(origin+'/robots.txt'));
const map = await get(domain.sitemap_url, robots);
const dirs = links(map, domain.sitemap_url).filter(u => u.endsWith('/') && robots.isAllowed(u,agent) !== false).sort();
console.log('Allowed directories discovered:',dirs.length);
if (!dirs.length) throw new Error('No directories found');
const probe = origin+'/Cursos/AWS/6.%20Conclusion/';
const selected = [...new Set([...dirs.filter(u => u === probe), ...dirs])].slice(0,limit);
let scanned = 0, files = 0, errors = 0;
for (const url of selected) {
  try {
    const html = await get(url,robots);
    const $ = load(html);
    const localLinks = links(html,url).filter(h => h.startsWith(url) && h !== url);
    const directLinks = localLinks.filter(h => !h.slice(url.length).replace(/\/$/,'').includes('/'));
    const heading = $('title').text()+' '+$('h1').text();
    const listing = /index of|directory listing|listado|directorio/i.test(heading) || directLinks.length > 0;
    if (!listing) throw new Error('Unrecognized listing: title='+JSON.stringify($('title').text().slice(0,150))+'; anchors='+$('a[href]').length);
    console.log('Listing:',JSON.stringify($('title').text().slice(0,100)),'direct links:',directLinks.length);
    const entries = links(html,url).filter(h => h.startsWith(url) && !h.endsWith('/') && !h.slice(url.length).includes('/'));
    const now = new Date().toISOString();
    const [dir] = checked(await db.from('crawler_directories').upsert({domain_id:domain.id,url,active:true},{onConflict:'url'}).select('id'));
    const rows = entries.map(h => {
      const raw = new URL(h).pathname.split('/').pop();
      let filename; try { filename = decodeURIComponent(raw); } catch { filename = raw; }
      return {directory_id:dir.id,url:h,filename,filename_normalized:filename.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),extension:filename.includes('.')?filename.split('.').pop().toLowerCase():null,last_seen:now,active:true};
    });
    for(let i=0;i<rows.length;i+=100) checked(await db.from('crawler_files').upsert(rows.slice(i,i+100),{onConflict:'url'}));
    checked(await db.from('crawler_directories').update({last_scanned:now,next_scan:new Date(Date.now()+7*86400000).toISOString(),file_count:rows.length,content_hash:createHash('sha256').update(JSON.stringify(entries.sort())).digest('hex'),error_count:0,last_error:null}).eq('id',dir.id));
    scanned++; files+=rows.length;
    console.log('OK',url,rows.length);
  } catch(e) {
    errors++; console.error('ERROR',url,e.message);
    if(e.fatal) break;
  }
}
console.log(JSON.stringify({selected:selected.length,scanned,files,errors}));
if(errors || !scanned) process.exitCode=1;
