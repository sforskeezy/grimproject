import {downside} from './downside'
import {month} from './month'
import {records} from "./records"
import {watch,type Store} from "./watch"
import {api,type DB} from './service'
declare const FILES:Record<string,[string,string]>
export default {
 async fetch(req:Request,env:{DB:DB&Store}){
  const path=new URL(req.url).pathname
  if(path.startsWith('/api/')){
   if(path==="/api/downside"&&req.method==="GET")return downside(new URL(req.url))
   if(path==="/api/month"&&req.method==="GET")return await month(env.DB)
   try{if(req.method==="GET"&&["/api/audit","/api/history","/api/candles","/api/chart"].includes(path))return await records(new URL(req.url),env.DB);if(path==="/api/watch"||path==="/api/scan")return await watch(req,env.DB);return await api(req,env.DB)}
   catch(e){console.error('Checkpoint error',e instanceof Error?e.message:'Unavailable');return Response.json({error:'Storage unavailable'},{status:503})}
  }
  const key=path==='/'?'/index.html':path
  if(!Object.prototype.hasOwnProperty.call(FILES,key))return new Response('Not found',{status:404})
  if(!['HEAD','GET'].includes(req.method))return new Response('Method not allowed',{status:405})
  const [mime,data]=FILES[key]
  return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(data),x=>x.charCodeAt(0)),{headers:{
   'Content-Type':mime,'Cache-Control':mime.startsWith('image/')||mime.startsWith('font/')?'private, max-age=86400':'private, no-cache',
   'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
  }})
 }
}
