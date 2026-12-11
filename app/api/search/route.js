import { createClient } from '@aws-amplifygen3/backend-client-js';
import { parseSearch } from '../../search-syntax.mjs';
export const runtime = 'nodejs';
export const maxDuration = 30;
export const dynamic = 'force-dynamic';
const json=(data,init={})=>Response.json(data,{...init,headers:{'Cache-Control':'no-store',...init.headers}});
const cache = new Map();
const pending = new Map();
const MAX_PENDING = 8;
const CACHE_TTL = 120000;
const busy = () => json({error:'Demasiadas búsquedas simultáneas. Inténtalo de nuevo en unos segundos.'},{status:429,headers:{'Retry-After':'5','Cache-Control':'no-store'}});
export async function GET(request) {
  if(request.url.length>4096) return json({error:'Consulta demasiado larga.'},{status:414});
  const params = new URL(request.url).searchParams;
  const q = (params.get('q') || '').trim();
  const extension = (params.get('extension') || '').trim().toLowerCase().replace(/\s*,\s*/g,',');
  const page = Number(params.get('page') || 1);
  if(q.length<3 || q.length>100 || !/[\p{L}\p{N}]{3}/u.test(q) || !/^(?:[a-z0-9]{1,12}(?:,[a-z0-9]{1,12}){0,7})?$/.test(extension) || !Number.isInteger(page) || page<1 || page>100)
    return json({error:'Introduce una palabra de al menos tres caracteres alfanuméricos consecutivos.'},{status:400});
  let groups;try{groups=parseSearch(q);}catch(e){return json({error:e.message},{status:400});}
  const min=params.get('min')||'', max=params.get('max')||'', from=params.get('from')||'', to=params.get('to')||'', directory=(params.get('directory')||'').trim(), sort=params.get('sort')||'default';
  const bytes=v=>v===''?null:Math.round(Number(v)*1048576);
  const validSize=v=>v==='' || (/^\d+(?:\.\d+)?$/.test(v)&&Number.isSafeInteger(bytes(v)));
  const validDate=v=>!v || (/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
  if(!validSize(min)||!validSize(max)||(min&&max&&bytes(min)>bytes(max))||!validDate(from)||!validDate(to)||(from&&to&&from>to)||directory.length>300||!['default','newest','oldest','largest','smallest','name','relevance'].includes(sort))
    return json({error:'Filtros no válidos.'},{status:400});
  const includeUnknown=params.get('includeUnknown')||'true';
  if(!['true','false'].includes(includeUnknown)) return json({error:'Modo de metadatos no válido.'},{status:400});
  const args={p_include_unknown:includeUnknown==='true',p_query:q,p_groups:groups,p_extension:extension,p_page:page,p_min_bytes:bytes(min),p_max_bytes:bytes(max),p_from:from||null,p_to:to||null,p_directory:directory,p_sort:sort};
  const key=JSON.stringify(args);
  const hit=cache.get(key);
  if(hit && hit.expires>Date.now()) return json(hit.data);
  try {
    const existing=pending.get(key);
    if(existing) return json(await existing);
    if(pending.size>=MAX_PENDING) return busy();
    const task=(async()=>{
    const url=process.env.AMPLIFY_BACKEND_URL;
    const publishable=process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    if(!url || !publishable) throw new Error('Missing backend configuration');
    const client=createClient(url,publishable);
    const {data,error}=await client.rpc('crawler_search_v4',args);
    if(error) throw new Error(error.message);
    if(!data || !Array.isArray(data.results)) throw new Error('Invalid search response');
    const result=data;
    if(cache.size>=200) cache.delete(cache.keys().next().value);
    cache.set(key,{data:result,expires:Date.now()+CACHE_TTL});
    return result;
    })();
    pending.set(key,task);
    try { return json(await task); }
    finally { pending.delete(key); }
  } catch(e) {
    console.error('Indexed search:',e.message);
    return json({error:'La búsqueda indexada no está disponible temporalmente.'},{status:503});
  }
}
