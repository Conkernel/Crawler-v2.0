import { createClient } from '@aws-amplifygen3/backend-client-js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
const headers={'Cache-Control':'no-store, max-age=0, must-revalidate'};
let pending=null;
let cached=null;
let expires=0;
async function loadStats(){
 const client=createClient(process.env.AMPLIFY_BACKEND_URL,process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
 const {data,error}=await client.rpc('crawler_stats');
 if(error) throw new Error(error.message);
 return data;
}
export async function GET(){
 try{
  if(cached && Date.now()<expires) return Response.json(cached,{headers});
  if(!pending) pending=loadStats().then(data=>{cached=data;expires=Date.now()+300000;return data;}).finally(()=>{pending=null;});
  const data=await pending;
  return Response.json(data,{headers});
 }catch(e){console.error('Stats:',e.message);return Response.json({error:'Estadísticas no disponibles'},{status:503,headers});}
}
