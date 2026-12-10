import { createClient } from '@aws-amplifygen3/backend-client-js';
export const runtime = 'nodejs';
export const maxDuration = 30;
const cache = new Map();
export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const q = (params.get('q') || '').trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const extension = (params.get('extension') || '').trim().toLowerCase();
  const page = Number(params.get('page') || 1);
  if(q.length<3 || q.length>100 || !/[\p{L}\p{N}]{3}/u.test(q) || !/^[a-z0-9]{0,12}$/.test(extension) || !Number.isInteger(page) || page<1 || page>100)
    return Response.json({error:'Introduce una palabra de al menos tres caracteres alfanuméricos consecutivos.'},{status:400});
  const key=JSON.stringify([q,extension,page]);
  const hit=cache.get(key);
  if(hit && hit.expires>Date.now()) return Response.json(hit.data);
  try {
    const url=process.env.AMPLIFY_BACKEND_URL;
    const publishable=process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    if(!url || !publishable) throw new Error('Missing backend configuration');
    const client=createClient(url,publishable);
    const {data,error}=await client.rpc('crawler_search',{p_query:q,p_extension:extension,p_page:page});
    if(error) throw new Error(error.message);
    const rows=data || [];
    const result={results:rows.slice(0,50),page,hasMore:rows.length>50 && page<100};
    if(cache.size>=200) cache.delete(cache.keys().next().value);
    cache.set(key,{data:result,expires:Date.now()+60000});
    return Response.json(result);
  } catch(e) {
    console.error('Indexed search:',e.message);
    return Response.json({error:'La búsqueda indexada no está disponible temporalmente.'},{status:503});
  }
}
