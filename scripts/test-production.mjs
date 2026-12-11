import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
const base=process.env.CRAWLER_BASE_URL||'https://crawler.oloco.dpdns.org';
const report=[];
let failures=0;
async function request(path,status=200,json=true){
 const start=performance.now();
 const r=await fetch(base+path,{signal:AbortSignal.timeout(30000),redirect:'error'});
 const ms=Math.round(performance.now()-start);
 console.log('HTTP',r.status,ms+'ms',path);
 assert.equal(r.status,status);
 return json?await r.json():await r.text();
}
async function test(name,fn){
 try {const detail=await fn();report.push([name,'PASS',String(detail??'')]);console.log('PASS',name,detail??'');}
 catch(e){failures++;report.push([name,'FAIL',String(e.message).replaceAll('|','/')]);console.error('FAIL',name,e.message);}
}
async function search(params){
 const d=await request('/api/search?'+new URLSearchParams(params));
 assert.ok(Array.isArray(d.results));assert.ok(Number.isInteger(d.total)&&d.total>=0);
 assert.equal(d.page,Number(params.page||1));assert.ok(d.results.length<=50);
 assert.equal(typeof d.hasMore,'boolean');
 assert.equal(d.hasMore,d.page<100&&d.total>d.page*50);
 assert.equal(d.results.length,Math.max(0,Math.min(50,d.total-(d.page-1)*50)));
 return d;
}
let first,strict,flex;
await test('Frontend',async()=>{assert.match(await request('/',200,false),/Crawler/);});
await test('Stats',async()=>{const d=await request('/api/stats');for(const k of ['files','directories','total_directories','files_with_size','files_with_date','not_found'])assert.ok(Number.isInteger(d[k])&&d[k]>=0,k);assert.ok(d.directories<=d.total_directories&&d.files_with_size<=d.files&&d.files_with_date<=d.files);return JSON.stringify(d);});
await test('Normal search',async()=>{first=await search({q:'java'});assert.ok(first.total>0);return first.total;});
await test('Pagination',async()=>{assert.ok(first?.hasMore);const d=await search({q:'java',page:'2'});const urls=new Set(first.results.map(x=>x.url));assert.ok(d.results.every(x=>!urls.has(x.url)));return d.results.length;});
await test('Extension',async()=>{const d=await search({q:'skills',extension:'mp4'});assert.ok(d.total>0);assert.ok(d.results.every(x=>x.extension==='mp4'));return d.total;});
const bounds={q:'java',from:'2019-01-01',to:new Date().toISOString().slice(0,10),sort:'newest'};
await test('Strict dates',async()=>{strict=await search({...bounds,includeUnknown:'false'});assert.ok(strict.results.every(x=>x.remote_modified&&x.remote_modified.slice(0,10)>=bounds.from&&x.remote_modified.slice(0,10)<=bounds.to));return strict.total;});
await test('Flexible dates',async()=>{flex=await search({...bounds,includeUnknown:'true'});assert.ok(flex.results.every(x=>!x.remote_modified||(x.remote_modified.slice(0,10)>=bounds.from&&x.remote_modified.slice(0,10)<=bounds.to)));assert.ok(strict&&flex.total>=strict.total);return flex.total;});
await test('Size and ordering',async()=>{const d=await search({q:'skills',extension:'mp4',min:'1',sort:'largest',includeUnknown:'false'});assert.ok(d.results.every((x,i,a)=>x.extension==='mp4'&&x.size_bytes>=1048576&&(!i||a[i-1].size_bytes>=x.size_bytes)));return d.total;});
await test('Invalid query',async()=>{await request('/api/search?q=a',400);});
await test('Invalid bounds',async()=>{await request('/api/search?q=java&min=10&max=1',400);});
await test('Complete metadata without bounds',async()=>{const d=await search({q:'java',includeUnknown:'false'});assert.ok(d.results.every(x=>x.size_bytes!=null&&x.remote_modified!=null));assert.ok(d.total<=first.total);return d.total;});
await test('Name ordering changes results',async()=>{const d=await search({q:'java',sort:'name'});assert.ok(d.results.length>1);assert.notDeepEqual(d.results.map(x=>x.url),first.results.map(x=>x.url));return d.total;});
await test('Security headers and HTTP cache',async()=>{const r=await fetch(base+'/',{signal:AbortSignal.timeout(30000)});assert.equal(r.status,200);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.equal(r.headers.get('x-frame-options'),'DENY');assert.ok(r.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));await r.text();const api=await fetch(base+'/api/search?q=java',{signal:AbortSignal.timeout(30000)});assert.equal(api.status,200);assert.match(api.headers.get('cache-control')||'',/no-store/);await api.text();});
await test('Advanced exclusion',async()=>{const d=await search({q:'java -javascript'});assert.ok(d.total>0&&d.total<=first.total);assert.ok(d.results.every(x=>/java/i.test(x.filename)&&!/javascript/i.test(x.filename)));return d.total;});
await test('Advanced OR',async()=>{const d=await search({q:'linux OR debian'});assert.ok(d.total>0);assert.ok(d.results.every(x=>/linux|debian/i.test(x.filename)));return d.total;});
await test('Multiple extensions',async()=>{const d=await search({q:'java',extension:'pdf, mp4'});assert.ok(d.total>0);assert.ok(d.results.every(x=>['pdf','mp4'].includes(x.extension)));return d.total;});
await test('Invalid advanced syntax',async()=>{await request('/api/search?'+new URLSearchParams({q:'java OR -linux'}),400);await request('/api/search?'+new URLSearchParams({q:'"java'}),400);});
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## CrawlerPro integration tests\n\n| Test | Status | Detail |\n|---|---|---|\n'+report.map(r=>'| '+r.map(x=>x.replaceAll('|','/').replaceAll('\n',' ')).join(' | ')+' |').join('\n')+'\n');
console.log(JSON.stringify({tests:report.length,failures}));
if(failures)process.exitCode=1;
