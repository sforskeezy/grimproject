import {save,type Store} from './watch'
import {parse} from './life'
import {claudia,claudiaPool} from '../src/featured'
import {parsePairs, loadMarket, learn, fresh, type Coin, type Round} from '../src/brain'
export type Shared={captured:number;trained:number;hits:number;weights:number[];log:Round[]}
type RecordRow={hour:number;captured:number;trained:number;hits:number;weights:string;samples:string}
type Statement={bind(...args:(number|string)[]):Statement;all():Promise<{results:RecordRow[]}>;run():Promise<{meta:{changes:number}}>}
export type DB={prepare:(sql:string)=>Statement}
const hourMs=3600000
const json=(payload:unknown,status=200)=>Response.json(payload,{status,headers:{'cache-control':'private, no-store'}})

export function update(previous:RecordRow|undefined,rows:Coin[]) {
 let w=previous?Float32Array.from(JSON.parse(previous.weights)):fresh()
 if(w.length!==256||!w.every(Number.isFinite))throw Error('Invalid checkpoint')
 let hits=previous?.hits??0
 const recent:Round[]=previous?JSON.parse(previous.samples):[]
 const seen=new Set<string>(),log:Round[]=[]
 for(const row of rows) {
   if(seen.has(row.mint)||recent.some(c=>c.mint===row.mint&&row.at-c.at<hourMs))continue
   seen.add(row.mint)
   const result=learn(w,row)
   if((result.p>=.5)===(row.result<10))hits++
   log.push({...row,user:null,guess:result.p})
   w=result.w
   if(log.length===30)break
 }
 return {trained:(previous?.trained??0)+log.length,hits,log,weights:Array.from(w)}
}

const latest=async(db:DB,n:number)=>(await db.prepare('SELECT * FROM checkpoints ORDER BY captured DESC LIMIT ?').bind(n).all()).results
function report(row:RecordRow,status:string) {
 return {status,captured:row.captured,trained:row.trained,hits:row.hits,batch:JSON.parse(row.samples).length}
}

export async function api(req:Request,db:DB&Store) {
 const path=new URL(req.url).pathname
 if(path==='/api/model'&&req.method==='GET'){
   const rows=await latest(db,12)
   if(!rows.length)return json({status:'waiting'})
   const {captured,trained,hits,weights}=rows[0]
   const log=rows.reverse().flatMap(r=>JSON.parse(r.samples)).slice(-96)
   return json({captured,trained,hits,weights:JSON.parse(weights),log} satisfies Shared)
 }
 if(path!=='/api/collect')return json({error:'Not found'},404)
 // Normal collection is body-free. The private one-off import accepts only the verified pool.
 if(req.method!=='POST')return json({error:'POST required'},405)
 if(req.headers.get('X-Grim-Task')!=='collect')return json({error:'Missing collector header'},403)
 if(req.headers.has('origin')||req.headers.has('sec-fetch-site'))return json({error:'Browser requests disabled'},403)
 // A proxied, bodyless POST may still have an empty ReadableStream.
 const focus=new URL(req.url).searchParams.get('focus')==='claudia'
 if(!focus&&req.body){
  const reader=req.body.getReader()
  try{
   let chunk
   do {chunk=await reader.read();if(chunk.value?.byteLength)return json({error:'Body must be empty'},403)} while(!chunk.done)
  }finally{reader.releaseLock()}
 }
 const recent=await latest(db,3),previous=recent[0]
 const fromHour=Math.floor(Date.now()/hourMs)
 const priorRounds:Round[]=recent.flatMap(row=>JSON.parse(row.samples))
 const eligible=(c:Coin)=>!priorRounds.some(r=>r.mint===c.mint&&c.at-r.at<hourMs)
 const lastRegular=recent.find(r=>r.hour>=0)
 if(!focus&&lastRegular&&lastRegular.hour>=fromHour)return json(report(previous,'already collected'))
 let coins:Coin[]=[],source=focus?'supplement':'direct'
 if(focus){
  // A single supplemental entry uses the reserved key -1. Normal UTC hourly keys never change.
  const existing=(await db.prepare('SELECT * FROM checkpoints WHERE hour=?').bind(-1).all()).results[0]
  if(existing)return json(report(existing,'already collected'))
  if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>100000)return json({error:'Invalid capture'},400)
  const raw=await req.json().catch(()=>null) as any
  if(!Number.isSafeInteger(raw?.at)||raw.at>Date.now()+3000||Date.now()-raw.at>150000||raw.at<=(previous?.captured??0)||
     raw.pair?.baseToken?.address!==claudia||raw.pair?.pairAddress!==claudiaPool||raw.pair?.dexId!=='pumpswap')return json({error:'Wrong pool or stale capture'},400)
  coins=parsePairs([raw.pair],raw.at)
  if(coins.length!==1)return json({error:'Incomplete market windows'},400)
  const quote=parse([raw.pair],[claudia],raw.at).get(claudia)
  if(!quote)return json({error:"Market cap unavailable"},400)
  await save(db,[quote],0,true)
 }else{
  // A confirmed sweep from this same hour is a real DEX snapshot, including
  // when the trusted collector had to use the private service backup.
  const row=(await db.prepare('SELECT summary FROM sweeps WHERE finished IS NOT NULL AND finished>=? ORDER BY slot DESC LIMIT 1').bind(Date.now()-180000).all()).results[0] as {summary?:string}|undefined
  const staged:Coin[]=row?.summary?JSON.parse(row.summary).replay??[]:[]
  const at=staged[0]?.at
  if(at&&at>(previous?.captured??0)&&at<=Date.now()&&Date.now()-at<=180000&&Math.floor(at/hourMs)===fromHour){
   coins=staged.filter(c=>c.at===at&&eligible(c))
   if(coins.length)source='sweep'
  }
 }
 if(!focus&&!coins.length){
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),18000)
  try{coins=await loadMarket(controller.signal,lastRegular?(JSON.parse(lastRegular.samples) as Round[]).map(s=>s.mint):[])}
  catch(e){console.warn('Market fetch:',e instanceof Error?e.message:'Unavailable');return json({error:'Market unavailable. Checkpoint unchanged.'},503)}
  finally{clearTimeout(timeout)}
 }
 const captured=coins[0].at,hour=focus?-1:Math.floor(captured/hourMs)
 coins=coins.filter(eligible)
 const {trained,hits,weights,log}=update(previous,coins)
 if(!log.length)return json({status:'no eligible pairs',trained,hits,captured:previous?.captured})
 // Commit the data and its weights together. A competing request cannot fork the model.
 const row={hour,captured,trained,hits,weights:JSON.stringify(weights),samples:JSON.stringify(log)}
 const result=await db.prepare('INSERT INTO checkpoints(hour,captured,weights,samples,trained,hits) SELECT ?,?,?,?,?,? WHERE COALESCE((SELECT MAX(captured) FROM checkpoints),-1)=? ON CONFLICT(hour) DO NOTHING').bind(hour,captured,row.weights,row.samples,trained,hits,previous?.captured??-1).run()
 if(!result.meta.changes)return focus?json({error:'Concurrent update. Retry.'},503):json(report((await latest(db,1))[0],'already collected'))
 return json({...report(row,'collected'),source})
}
