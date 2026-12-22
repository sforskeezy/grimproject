import type {Store} from './watch'
import {validMint} from './life'
import {fresh,learn,type Round} from '../src/brain'
import {candleURL,readCandles,chartURL,parseHistory,isFrame} from '../src/market'
const response=(data:unknown,code=200)=>Response.json(data,{status:code,headers:{'Cache-Control':'private, no-store'}})
const query=async(db:Store,q:string,...args:(number|string)[])=>(await db.prepare(q).bind(...args).all()).results
export async function records(u:URL,db:Store){
 const params=u.searchParams,mint=params.get('mint'),at=Number(params.get('at'))
 if(!Number.isSafeInteger(at)||at<=0||at>Date.now()+60000)return response({error:'Invalid time'},400)
 if(u.pathname==='/api/audit'){
  // Fetch one extra checkpoint to establish the starting state for this page.
  const cursor=Number(params.get('cursor')||0)
  if(!Number.isSafeInteger(cursor)||cursor<0)return response({error:'Invalid cursor'},400)
  const rows=await query(db,'SELECT * FROM checkpoints WHERE captured<=? AND captured>=? ORDER BY captured ASC LIMIT 25',at,cursor)
  if(!rows.length||cursor&&rows[0].captured!==cursor)return response({error:'Missing checkpoint'},404)
  const prev=cursor?rows.shift():null
  let w=prev?Float32Array.from(JSON.parse(prev.weights)):fresh(),n=prev?.trained??0,hits=prev?.hits??0,changed=0
  if(!rows.length)return response({error:'No new checkpoint'},404)
  for(const row of rows){
   const samples:Round[]=JSON.parse(row.samples)
   for(const r of samples){
    if(r.at!==row.captured||r.vals.length!==14||!r.vals.every(Number.isFinite)||!Number.isSafeInteger(r.result)||r.result<0)return response({verified:false,reason:'Invalid sample'})
    const step=learn(w,r)
    if(Math.abs(step.p-r.guess)>1e-7||!Number.isFinite(r.guess))return response({verified:false,reason:'Forecast mismatch'})
    if(step.w.some((x,i)=>x!==w[i]))changed++
    if((step.p>=.5)===(r.result<10))hits++
    w=step.w;n++
   }
   const stored=JSON.parse(row.weights)
   if(!samples.length||stored.length!==256||n!==row.trained||hits!==row.hits||
     !w.every((v,i)=>Number.isFinite(v)&&v===stored[i]))return response({verified:false,reason:'Checkpoint mismatch'})
  }
  const end=rows.at(-1)!.captured
  return response({verified:true,captured:end,trained:n,hits,changed,checkpoints:rows.length,weights:Array.from(w),complete:end===at})
 }
 if(!validMint(mint))return response({error:'Invalid mint'},400)
 if(u.pathname==='/api/history'){
  const after=Number(params.get('after')||0)
  if(!Number.isSafeInteger(after)||after<0)return response({error:'Invalid time'},400)
  const rows=await query(db,"SELECT slot,sample FROM observations WHERE mint=? AND slot>? AND slot<=? AND json_extract(sample,'$.trainingOnly') IS NULL ORDER BY slot LIMIT 501",mint,after,Math.floor(at/60000))
  return response({points:rows.slice(0,500).map(r=>JSON.parse(r.sample)),next:rows.length>500?rows[499].slot:null})
 }
 const pair=params.get('pair')
 if(!validMint(pair))return response({error:'Invalid pool'},400)
 if(u.pathname==='/api/chart'){
  const start=Number(params.get('start')),before=Number(params.get('before')||0),frame=params.get('frame')??undefined
  if(frame!==undefined&&!isFrame(frame))return response({error:'Invalid candle size'},400)
  if(!Number.isSafeInteger(start)||start<=0||start>at||!Number.isSafeInteger(before)||before<0||before>at)return response({error:'Invalid period'},400)
  try{
   const r=await fetch(chartURL(pair,at-start,before,frame),{signal:AbortSignal.timeout(8500),credentials:'omit'})
   if(!r.ok)throw Error()
   const rows=parseHistory(await r.json(),mint,Date.now())
   if(!rows.length)throw Error()
   return response({candles:rows})
  }catch{return response({error:'No price history returned'},503)}
 }
 try{
  const r=await fetch(candleURL(pair,at),{signal:AbortSignal.timeout(8500),credentials:'omit'})
  if(!r.ok)throw Error()
  return response({candles:readCandles(await r.json(),mint,at)})
 }catch{return response({error:'Historical pool prices unavailable'},503)}
}
