import { createClient } from '@aws-amplifygen3/backend-client-js';
import { load } from 'cheerio';
import robotsParser from 'robots-parser';
import { createHash } from 'node:crypto';
import { appendFile } from 'node:fs/promises';

const origin = 'https://elhacker.info';
const agent = 'CrawlerIndexer';
const limit = 1000;
const dayMs = 86_400_000;
const mode = process.env.INDEXER_MODE || 'initial';
const maintenance = mode === 'maintenance';
let stopped = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let nextRequest = 0;
async function get(url, robots, max = 5 * 1024 * 1024) {
  if (robots && robots.isAllowed(url, agent) === false) throw new Error('Blocked by robots.txt');
  for (let attempt = 0; attempt < 3; attempt++) {
    if (stopped) throw new Error('Scan stopped');
    const slot = Math.max(Date.now(), nextRequest);
    nextRequest = slot + Math.max(500, (robots?.getCrawlDelay(agent) || 0) * 1000);
    await sleep(Math.max(0, slot - Date.now()));
    if (stopped) throw new Error('Scan stopped');
    try {
      const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(8000), headers:{'User-Agent':agent}});
      if (response.status === 404 && url.endsWith('/robots.txt')) return '';
      if (!response.ok) {
        if (response.status === 404) throw Object.assign(new Error('HTTP 404'), {notFound:true});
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
      if (e.fatal) stopped = true;
      if (e.fatal || e.notFound || attempt === 2) throw e;
      await sleep(1000 * 2 ** attempt + Math.floor(Math.random() * 250));
    }
  }
}
function links($, base, selector = 'a[href]') {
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
function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
function nextReview(previous, unchanged, now) {
  const previousDays = (Date.parse(previous?.next_scan) - Date.parse(previous?.last_scanned)) / dayMs;
  const days = unchanged ? Math.min(7, Math.max(2, Math.ceil(previousDays * 2) || 7))
    : previous?.last_scanned ? 1 : 7;
  return new Date(Date.parse(now) + days * dayMs).toISOString();
}
const db = createClient(process.env.AMPLIFY_BACKEND_URL, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
checked(await db.auth.signIn.email({email:process.env.INDEXER_EMAIL,password:process.env.INDEXER_PASSWORD}));
const [domain] = checked(await db.from('crawler_domains').select('id,base_url,sitemap_url').eq('hostname','elhacker.info').eq('enabled',true));
if (!domain || domain.base_url !== origin+'/' || domain.sitemap_url !== origin+'/descargas.html') throw new Error('Unexpected domain configuration');
const robots = robotsParser(origin+'/robots.txt', await get(origin+'/robots.txt'));
const map = await get(domain.sitemap_url, robots);
let dirs = links(load(map), domain.sitemap_url).filter(u => u.endsWith('/') && robots.isAllowed(u,agent) !== false).sort();
console.log('Allowed directories discovered:',dirs.length);
if (!dirs.length) throw new Error('No directories found');
// Storage RPC must be installed before running the expanded indexer.
async function storage() {
  let bytes;
  try { bytes=Number(checked(await db.rpc('crawler_storage_bytes'))); } catch(e) { stopped=true; throw e; }
  if (!Number.isFinite(bytes) || bytes <= 0) { stopped=true; throw new Error('Invalid storage measurement'); }
  if (bytes >= 800 * 1024 * 1024) { stopped = true; throw new Error('Storage safety threshold reached'); }
  return bytes;
}
console.log('Database bytes:',await storage());
const known = new Map();
for (let offset=0;;offset+=500) {
  const page=checked(await db.from('crawler_directories').select('id,url,last_scanned,content_hash,next_scan,error_count').eq('domain_id',domain.id).order('id').range(offset,offset+499));
  for (const row of page) known.set(row.url,row);
  if(page.length<500) break;
}
dirs = [...new Set([...dirs,...[...known.keys()].filter(u=>u.startsWith(origin+'/') && u.endsWith('/') && robots.isAllowed(u,agent)!==false)])].sort();
const nowMs=Date.now();
const pending=dirs.filter(url=>!known.get(url)?.last_scanned);
const eligible=pending.filter(url=>!known.get(url)?.next_scan || Date.parse(known.get(url).next_scan)<=nowMs);
const due=dirs.filter(url=>known.get(url)?.last_scanned && Date.parse(known.get(url).next_scan)<=nowMs)
  .sort((a,b)=>Date.parse(known.get(a).next_scan)-Date.parse(known.get(b).next_scan));
if(mode==='auto' && eligible.length===0) {
  console.log('No eligible initial directories; daily maintenance remains scheduled.');
  process.exit(0);
}
const selected=(maintenance?[...eligible,...due]:eligible).slice(0,maintenance?1600:limit);
console.log('Pending:',pending.length,'eligible:',eligible.length,'due:',due.length,'selected:',selected.length);
let scanned=0,files=0,errors=0,notFound=0,cursor=0;
const reconcileEnabled=process.env.INDEXER_RECONCILE==='true';
async function reconcile(id,entries) {
  if (!reconcileEnabled) return;
  const removed=checked(await db.rpc('crawler_reconcile_directory',{p_directory_id:id,p_seen_urls:entries}));
  if(removed) console.log('Deactivated files:',removed);
}
async function worker() {
while(!stopped && cursor<selected.length) {
  const url=selected[cursor++];
  let stage='fetch';
  try {
    await storage();
    const html = await get(url,robots);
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
    if (emptyFancyIndex) console.log('Confirmed empty FancyIndex directory:',url);
    if (!listing) throw new Error('Unrecognized listing: title='+JSON.stringify($('title').text().slice(0,150))+'; anchors='+$('a[href]').length);
    console.log('Listing:',JSON.stringify($('title').text().slice(0,100)),'direct links:',directLinks.length);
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
    stage='database';
    const fresh=[...children].filter(h=>!known.has(h) && robots.isAllowed(h,agent)!==false);
    for(let i=0;i<fresh.length;i+=100) {
      const batch=fresh.slice(i,i+100);
      checked(await db.from('crawler_directories').upsert(batch.map(h=>({domain_id:domain.id,url:h})),{onConflict:'url',ignoreDuplicates:true}));
      for(const h of batch) known.set(h,{url:h});
      console.log('Discovered directories:',batch.length);
    }
    if(coursePage) {
      const now=new Date().toISOString();
      checked(await db.from('crawler_directories').upsert({domain_id:domain.id,url,last_scanned:now,next_scan:new Date(Date.now()+7*86400000).toISOString(),error_count:0,last_error:null},{onConflict:'url'}));
      scanned++; console.log('Recognized HTML application:',url); continue;
    }
    const now = new Date().toISOString();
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
    const hash=createHash('sha256').update(JSON.stringify(entries.sort().map(h=>[h,metadata.get(h)||null]))).digest('hex');
    const previous=known.get(url);
    if(previous?.last_scanned && previous.content_hash===hash) {
      if (canReconcile) await reconcile(previous.id,entries);
      checked(await db.from('crawler_directories').update({last_scanned:now,next_scan:nextReview(previous,true,now),error_count:0,last_error:null}).eq('id',previous.id));
      scanned++; console.log('UNCHANGED',url); continue;
    }
    const [dir] = checked(await db.from('crawler_directories').upsert({domain_id:domain.id,url,active:true},{onConflict:'url'}).select('id'));
    const rows = entries.map(h => {
      const raw = new URL(h).pathname.split('/').pop();
      let filename; try { filename = decodeURIComponent(raw); } catch { filename = raw; }
      return {directory_id:dir.id,url:h,filename,filename_normalized:filename.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),extension:filename.includes('.')?filename.split('.').pop().toLowerCase():null,last_seen:now,active:true,...(metadata.get(h)||{size_bytes:null,remote_modified:null})};
    });
    for(let i=0;i<rows.length;i+=100) {
      if(stopped) throw new Error('Scan stopped');
      await storage();
      checked(await db.from('crawler_files').upsert(rows.slice(i,i+100),{onConflict:'url'}));
    }
    if (canReconcile) await reconcile(dir.id,entries);
    checked(await db.from('crawler_directories').update({last_scanned:now,next_scan:nextReview(previous,false,now),file_count:rows.length,content_hash:hash,error_count:0,last_error:null}).eq('id',dir.id));
    scanned++; files+=rows.length;
    console.log('OK',url,rows.length);
  } catch(e) {
    if(e.notFound) { notFound++; console.log('NOT FOUND',url); } else { errors++; console.error('ERROR',url,e.message); }
    if(e.fatal || stopped || stage==='database') { stopped=true; break; }
    try {
      const attempts=(known.get(url)?.error_count || 0)+1;
      checked(await db.from('crawler_directories').upsert({domain_id:domain.id,url,error_count:attempts,last_error:String(e.message).slice(0,500),next_scan:new Date(Date.now()+(e.notFound?30:attempts>=3?7:1)*86400000).toISOString()},{onConflict:'url'}));
    } catch(dbError) { console.error('Cannot persist error:',dbError.message); stopped=true; break; }
  }
}
}
await Promise.all(Array.from({length:5},()=>worker()));
const report = { selected: selected.length, scanned, files, errors, notFound, stopped };
console.log(JSON.stringify(report));
if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = Object.entries(report).map(([field, value]) => `| ${field} | ${value} |`).join('\n');
  await appendFile(process.env.GITHUB_STEP_SUMMARY, '## Indexación\n\n| Métrica | Valor |\n|---|---|\n' + rows + '\n');
}
if(stopped || (selected.length>0 && scanned===0 && errors>0)) process.exitCode=1;
