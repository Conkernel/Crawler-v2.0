import { createClient } from '@aws-amplifygen3/backend-client-js';
import { load } from 'cheerio';
import robotsParser from 'robots-parser';
import { createHash } from 'node:crypto';
import { appendFile } from 'node:fs/promises';

import { links, origin, parseListing } from './listing.mjs';
import { conditionalHeaders, observation, shouldReconcile } from './state.mjs';
const agent = 'CrawlerIndexer';
const limit = 1000;
const dayMs = 86_400_000;
const mode = process.env.INDEXER_MODE || 'initial';
const maintenance = mode === 'maintenance';
const persistentState = process.env.INDEXER_HTTP_STATE === 'true';
let stopped = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let nextRequest = 0;
async function get(url, robots, conditional = {}, max = 5 * 1024 * 1024) {
  if (robots && robots.isAllowed(url, agent) === false) throw new Error('Blocked by robots.txt');
  for (let attempt = 0; attempt < 3; attempt++) {
    if (stopped) throw new Error('Scan stopped');
    const slot = Math.max(Date.now(), nextRequest);
    nextRequest = slot + Math.max(500, (robots?.getCrawlDelay(agent) || 0) * 1000);
    await sleep(Math.max(0, slot - Date.now()));
    if (stopped) throw new Error('Scan stopped');
    try {
      const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(8000), headers:{'User-Agent':agent,...conditional}});
      if (response.status === 304 && Object.keys(conditional).length) return {notModified:true};
      if (response.status === 404 && url.endsWith('/robots.txt')) return {html:''};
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
      const etag = response.headers.get('etag');
      const lastModified = response.headers.get('last-modified');
      return {
        html: Buffer.concat(chunks).toString('utf8'),
        validators: {
          etag: etag?.length <= 512 && /^(?:W\/)?"[^"\r\n]*"$/.test(etag) ? etag : null,
          lastModified: lastModified?.length <= 64 && Number.isFinite(Date.parse(lastModified)) ? lastModified : null,
        },
      };
    } catch (e) {
      if (e.fatal) stopped = true;
      if (e.fatal || e.notFound || attempt === 2) throw e;
      await sleep(1000 * 2 ** attempt + Math.floor(Math.random() * 250));
    }
  }
}
function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
const db = createClient(process.env.AMPLIFY_BACKEND_URL, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
checked(await db.auth.signIn.email({email:process.env.INDEXER_EMAIL,password:process.env.INDEXER_PASSWORD}));
const [domain] = checked(await db.from('crawler_domains').select('id,base_url,sitemap_url').eq('hostname','elhacker.info').eq('enabled',true));
if (!domain || domain.base_url !== origin+'/' || domain.sitemap_url !== origin+'/descargas.html') throw new Error('Unexpected domain configuration');
const robots = robotsParser(origin+'/robots.txt', (await get(origin+'/robots.txt')).html);
const {html: map} = await get(domain.sitemap_url, robots);
let dirs = links(load(map), domain.sitemap_url).filter(u => u.endsWith('/') && robots.isAllowed(u,agent) !== false).sort();
console.log('Allowed directories discovered:',dirs.length);
if (!dirs.length) throw new Error('No directories found');
// Storage RPC must be installed before running the expanded indexer.
async function measureStorage() {
  let bytes;
  try { bytes=Number(checked(await db.rpc('crawler_storage_bytes'))); } catch(e) { stopped=true; throw e; }
  if (!Number.isFinite(bytes) || bytes <= 0) { stopped=true; throw new Error('Invalid storage measurement'); }
  if (bytes >= 800 * 1024 * 1024) { stopped = true; throw new Error('Storage safety threshold reached'); }
  return bytes;
}
let pendingStorage;
function storage() {
  pendingStorage ??= measureStorage().finally(() => { pendingStorage = null; });
  return pendingStorage;
}
console.log('Database bytes:',await storage());
const known = new Map();
const stateColumns = persistentState ? ',http_etag,http_last_modified,http_full_scan,review_days,changed_scans,unchanged_scans,last_changed_at' : '';
for (let offset=0;;offset+=500) {
  const page=checked(await db.from('crawler_directories').select('id,url,last_scanned,content_hash,next_scan,error_count'+stateColumns).eq('domain_id',domain.id).order('id').range(offset,offset+499));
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
const selected=(maintenance?[...due,...eligible]:eligible).slice(0,maintenance?1600:limit);
console.log('Pending:',pending.length,'eligible:',eligible.length,'due:',due.length,'selected:',selected.length);
let scanned=0,files=0,errors=0,notFound=0,cursor=0,changed=0,unchanged=0,notModified=0;
const reconcileEnabled=process.env.INDEXER_RECONCILE==='true';
function scanUpdate(previous, outcome, now, validators) {
  const { base, history } = observation(previous, outcome, now, validators);
  return persistentState ? { ...base, ...history } : base;
}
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
    const previous = known.get(url);
    const conditional = persistentState ? conditionalHeaders(previous, Date.now(), reconcileEnabled) : {};
    const response = await get(url, robots, conditional);
    const now = new Date().toISOString();
    if (response.notModified) {
      stage = 'database';
      checked(await db.from('crawler_directories').update(scanUpdate(previous,'not-modified',now)).eq('id',previous.id));
      scanned++; notModified++; continue;
    }
    const listing = parseListing(response.html, url);
    const { entries, children, metadata, coursePage } = listing;
    stage='database';
    const fresh=[...children].filter(h=>!known.has(h) && robots.isAllowed(h,agent)!==false);
    for(let i=0;i<fresh.length;i+=100) {
      await storage();
      const batch=fresh.slice(i,i+100);
      checked(await db.from('crawler_directories').upsert(batch.map(h=>({domain_id:domain.id,url:h})),{onConflict:'url',ignoreDuplicates:true}));
      for(const h of batch) known.set(h,{url:h});
      console.log('Discovered directories:',batch.length);
    }
    if(coursePage) {
      const courseHash = createHash('sha256').update(response.html).digest('hex');
      const sameCourse = previous?.content_hash === courseHash;
      await storage();
      checked(await db.from('crawler_directories').upsert({domain_id:domain.id,url,content_hash:courseHash,
        ...scanUpdate(previous,sameCourse?'unchanged':'changed',now,response.validators)},{onConflict:'url'}));
      if (sameCourse) unchanged++; else changed++;
      scanned++; console.log('Recognized HTML application:',url); continue;
    }
    const hash=createHash('sha256').update(JSON.stringify(entries.sort().map(h=>[h,metadata.get(h)||null]))).digest('hex');
    if(previous?.last_scanned && previous.content_hash===hash) {
      if (shouldReconcile(reconcileEnabled,listing)) await reconcile(previous.id,entries);
      checked(await db.from('crawler_directories').update(scanUpdate(previous,'unchanged',now,response.validators)).eq('id',previous.id));
      scanned++; unchanged++; console.log('UNCHANGED',url); continue;
    }
    await storage();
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
    if (shouldReconcile(reconcileEnabled,listing)) await reconcile(dir.id,entries);
    checked(await db.from('crawler_directories').update({...scanUpdate(previous,'changed',now,response.validators),file_count:rows.length,content_hash:hash}).eq('id',dir.id));
    scanned++; changed++; files+=rows.length;
    console.log('OK',url,rows.length);
  } catch(e) {
    if(e.notFound) { notFound++; console.log('NOT FOUND',url); } else { errors++; console.error('ERROR',url,e.message); }
    if(e.fatal || stopped || stage==='database') { stopped=true; break; }
    try {
      if (!known.get(url)?.id) await storage();
      const attempts=(known.get(url)?.error_count || 0)+1;
      checked(await db.from('crawler_directories').upsert({domain_id:domain.id,url,error_count:attempts,last_error:String(e.message).slice(0,500),next_scan:new Date(Date.now()+(e.notFound?30:attempts>=3?7:1)*86400000).toISOString()},{onConflict:'url'}));
    } catch(dbError) { console.error('Cannot persist error:',dbError.message); stopped=true; break; }
  }
}
}
await Promise.all(Array.from({length:5},()=>worker()));
const report = { selected: selected.length, scanned, files, changed, unchanged, notModified, errors, notFound, stopped };
console.log(JSON.stringify(report));
if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = Object.entries(report).map(([field, value]) => `| ${field} | ${value} |`).join('\n');
  await appendFile(process.env.GITHUB_STEP_SUMMARY, '## Indexación\n\n| Métrica | Valor |\n|---|---|\n' + rows + '\n');
}
if(stopped || (selected.length>0 && scanned===0 && errors>0)) process.exitCode=1;
