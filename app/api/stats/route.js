import { createClient } from '@aws-amplifygen3/backend-client-js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
let cached=null, expires=0, pending=null;
async function loadStats(){
 const client=createClient(process.env.AMPLIFY_BACKEND_URL,process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
 const {data,error}=await client.rpc('crawler_stats');
 if(error) throw new Error(error.message);
 cached=data; expires=Date.now()+300000; return data;
}
export async function GET(){
 try{
  if(!cached || Date.now()>=expires){
   if(!pending) pending=loadStats().finally(()=>{pending=null;});
   await pending;
  }
  return Response.json(cached,{headers:{'Cache-Control':'public, max-age=60, s-maxage=300'}});
 }catch(e){console.error('Stats:',e.message);return Response.json({error:'Estadísticas no disponibles'},{status:503});}
}
