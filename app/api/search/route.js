import { createClient } from '@aws-amplifygen3/backend-client-js';
import { readSearch } from '../../search-parameters.mjs';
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
  let args;
  const useV5 = process.env.NEXT_PUBLIC_CRAWLER_SEARCH_V5 === 'true';
  try {
    const search = readSearch(new URL(request.url).searchParams);
    args = search.args;
    const { scope, fuzzy } = search.options;
    if (!useV5 && (scope !== 'name' || fuzzy === 'true')) {
      return json({error:'La búsqueda por ruta o aproximada aún no está habilitada.'},{status:400});
    }
    if (useV5) args = { ...args, p_groups: parseSearch(search.q, true), p_scope: scope, p_fuzzy: fuzzy === 'true' };
  } catch (error) {
    return json({ error: error.message }, { status: 400 });
  }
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
    const {data,error}=await client.rpc(useV5 ? 'crawler_search_v5' : 'crawler_search_v4',args);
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
  } catch {
    console.error('Indexed search backend unavailable');
    return json({error:'La búsqueda indexada no está disponible temporalmente.'},{status:503});
  }
}
