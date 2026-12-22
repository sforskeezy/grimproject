import {parsePairs,type Coin} from '../src/brain'
import {claudia} from '../src/featured'
import {vets,type Vet} from './vet'
import {advance,parse,threshold,validMint,MIN,H,type Life,type Sample} from './life'
type Stmt={bind(...v:(string|number)[]):Stmt;all():Promise<{results:any[]}>;run():Promise<{meta:{changes:number}}>}
export type Store={prepare:(q:string)=>Stmt;batch:(s:Stmt[])=>Promise<unknown>}
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}})
const dex='https://api.dexscreener.com/'
const pools='https://api.geckoterminal.com/api/v2/networks/solana/new_pools'
class MarketError extends Error{
 constructor(readonly status:number){super('Market upstream '+status)}
}
async function feed(url:string,signal:AbortSignal){
 const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
 if(!res.ok){void res.body?.cancel();throw new MarketError(res.status)}
 return res.json()
}
async function discover(signal:AbortSignal){
 const lists=await Promise.all([dex+'token-profiles/latest/v1',dex+'token-boosts/latest/v1',pools,dex+'community-takeovers/latest/v1',dex+'token-boosts/top/v1'].map(async(url,i)=>{
  try{
   const v=await feed(url,signal)
   const ids=i===2?v.data.map((x:any)=>x.relationships?.base_token?.data?.id?.replace(/^solana_/,'')):
    v.filter((x:any)=>x?.chainId==='solana').map((x:any)=>x.tokenAddress)
   return ids.filter(validMint).slice(0,30) as string[]
  }catch{return [] as string[]}
 }))
 return {ids:[...new Set(lists.flat())],sources:lists.map(a=>a.length)}
}
async function quotes(ids:string[],signal:AbortSignal,replay?:Coin[],at=Date.now()){
 const result=new Map<string,Sample>()
 let success=0,fallback=0,limited=false,issue=''
 const started=Date.now()
 const chunks=Array.from({length:Math.ceil(ids.length/30)},(_,i)=>ids.slice(30*i,30*i+30))
 await Promise.all(Array.from({length:Math.min(5,chunks.length)},async()=>{
  while(chunks.length&&!signal.aborted&&!limited){
   const list=chunks.shift()!
   let received=false
   for(let attempt=0;attempt<=1&&!signal.aborted&&!limited;attempt++){
    if(attempt&&++fallback>6)break
    try{
     // A stalled primary must leave time for the fallback and subsequent batches.
     const request=AbortSignal.any([signal,AbortSignal.timeout(3000)])
     const raw=await feed(dex+(attempt?'latest/dex/tokens/':'tokens/v1/solana/')+list.join(','),request)
     const pairs=attempt?raw?.pairs:raw
     if(!Array.isArray(pairs))continue
     received=true
     const rows=parse(pairs,list,Date.now())
     for(const [k,row] of rows)result.set(k,row)
     if(replay)replay.push(...replayInputs(pairs,rows,at))
     if(rows.size)break
    }catch(e){
     // Both endpoints share a host. Stop the queue on a rate limit.
     if(e instanceof MarketError&&e.status===429)limited=true
     if(!issue||limited)issue=limited?'HTTP 429':signal.aborted?'deadline':e instanceof MarketError?e.message:e instanceof Error?e.name:'unavailable'
    }
   }
   if(received)success++
  }
 }))
 if(issue&&(limited||success<Math.ceil(ids.length/30)))console.warn('Quote feed',issue,{ms:Date.now()-started,mints:ids.length,batches:success,pending:chunks.length})
 return {result,success}
}
async function query(db:Store,sql:string,...args:(string|number)[]){return (await db.prepare(sql).bind(...args).all()).results}
// Training rows share the scheduler, but never the public lifetime or its peak.
// Low liquidity and few holders can be consequences of a collapse. A soft
// rejection blocks admission, but only a hard failure hides an existing life.
const publicLife="status<>'Training' AND mint NOT IN (SELECT mint FROM vets WHERE ok=0 AND json_extract(report,'$.hard')=1)"
const shown="mint<>'"+claudia+"' AND "+publicLife+" AND NOT (status IN ('Presumed dead','Confirmed dead') AND COALESCE(json_extract(state,'$.pattern'),'') LIKE 'Liquidity%')"
export async function save(db:Store,rows:Sample[],checks=8,trusted=false){
 let added=0,updated=0
 const held:string[]=[]
 // Budget actual lookups across the whole sweep. Cached failures stay eligible for rechecks.
 const eligible=trusted?[]:rows.filter(r=>r.cap>=threshold&&r.mint!==claudia)
 const reports=eligible.length?await vets(db,eligible,checks):new Map<string,Vet>()
 for(let i=0;i<rows.length;i+=50){
  const group=rows.slice(i,i+50)
  const old=await query(db,'SELECT mint,state,status FROM lives WHERE mint IN (SELECT value FROM json_each(?))',JSON.stringify(group.map(r=>r.mint)))
  const state=new Map<string,Life>(old.map(r=>[r.mint,JSON.parse(r.state)]))
  const hidden=new Set(old.filter(r=>r.status==='Training').map(r=>r.mint))
  const writes=[]
  for(const row of group){
   const prev=state.get(row.mint),report=reports.get(row.mint)
   if(!prev&&!trusted&&row.mint!==claudia&&row.cap>=threshold&&!report){held.push(row.mint);continue}
   const promote=hidden.has(row.mint)&&report?.ok===true
   if(promote&&prev&&row.at<prev.last.at)continue
   const training=hidden.has(row.mint)?!promote:!prev&&report?.ok===false
   const next=advance(promote?undefined:prev,row)
   if(!next)continue
   const interval=next.status==='Confirmed dead'&&next.recovery===null?6*H:
    training?15*MIN:next.start+72*H<row.at&&next.status==='Tracking'?H*.75:MIN*.9
   const due=row.at+interval
   writes.push({mint:row.mint,state:next,seen:row.at,started:next.start,due,status:training?'Training':next.status,death:next.death,data:next.cohort,prior:prev?.last.at??-1,slot:Math.floor(row.at/MIN),sample:training?{...row,trainingOnly:true}:row})
   if(training)continue
   if(prev&&!promote)updated++;else added++
  }
  if(!writes.length)continue
  const args=JSON.stringify(writes)
  const values=(names:string[])=>names.map(n=>"json_extract(value,'$."+n+"')").join(',')
  // Apply only if our read is still current. A simultaneous scan cannot rewind a mint.
  await db.batch([
   db.prepare(`INSERT INTO lives(mint,state,started,seen,due,status,death,data)
     SELECT ${values(['mint','state','started','seen','due','status','death','data'])} FROM json_each(?)
     WHERE COALESCE((SELECT seen FROM lives WHERE mint=json_extract(value,'$.mint')),-1)=json_extract(value,'$.prior')
     ON CONFLICT(mint) DO UPDATE SET state=excluded.state,started=excluded.started,seen=excluded.seen,due=excluded.due,status=excluded.status,death=excluded.death,data=excluded.data`).bind(args),
   db.prepare(`INSERT OR REPLACE INTO observations(mint,slot,sample) SELECT ${values(['mint','slot','sample'])} FROM json_each(?)
    WHERE EXISTS(SELECT 1 FROM lives WHERE mint=json_extract(value,'$.mint') AND seen=json_extract(value,'$.seen') AND status=json_extract(value,'$.status'))`).bind(args)
  ])
 }
 return {added,updated,held}
}
// Only keep complete market windows from the same verified pool as the lifetime quote.
// Classifications, features and timestamps are derived here, never supplied by the browser.
function replayInputs(pairs:unknown[],selected:Map<string,Sample>,at:number){
 return parsePairs(pairs,at).filter(c=>selected.get(c.mint)?.pair===c.pair&&
  c.vals.every(Number.isFinite)&&c.market.length<=40&&(!c.icon||c.icon.length<=80))
}
type Backup={pairs:unknown[];mints:string[];at:number}
async function sweep(db:Store,backup?:Backup){
 const now=Date.now(),slot=Math.floor(now/MIN)
 const claim=await db.prepare('INSERT OR IGNORE INTO sweeps(slot,started) VALUES(?,?)').bind(slot,now).run()
 if(!claim.meta.changes)return json({status:'already checked'})
 try{
  const signal=AbortSignal.timeout(18000)
  const [newest,due,queue,seed]=await Promise.all([
   backup?{ids:backup.mints,sources:[]}:discover(AbortSignal.timeout(4000)),query(db,'SELECT mint FROM lives WHERE due<=? ORDER BY due LIMIT 600',now),
   query(db,'SELECT mint FROM candidates WHERE until>? AND checked<? ORDER BY checked LIMIT 90',now,now-55000),
   query(db,'SELECT samples FROM checkpoints ORDER BY captured DESC LIMIT 3')])
  const previous=seed.flatMap(r=>JSON.parse(r.samples).map((c:Sample)=>c.mint)).filter(validMint)
  const ids=backup?[...new Set(backup.mints)]:[...new Set<string>([...due.map(x=>x.mint),...queue.map(x=>x.mint),...newest.ids,...previous,claudia])].filter(validMint)
  const replay:Coin[]=[]
  const captured=backup?.at??Date.now()
  const {result,success}=backup?{result:parse(backup.pairs,backup.mints,captured),success:1}:await quotes(ids,signal,replay,captured)
  if(backup)replay.push(...replayInputs(backup.pairs,result,captured))
  if(!success||!result.size)throw Error('No usable quotes '+[ids.length,success,...newest.sources].join('/'))
  const {held,...written}=await save(db,[...result.values()],12)
  const waiting=new Set(held),below=ids.filter(k=>!result.has(k)||result.get(k)!.cap<threshold||waiting.has(k))
  const missing=due.filter(r=>!result.has(r.mint)).map(r=>r.mint)
  const finished=Date.now()
  // A single, short-lived copy of the eligible windows avoids a second trip
  // to a rate-limited provider. It never modifies the lifetime observations.
  const priority=new Set(newest.ids)
  const staged=[...new Map(replay.map(c=>[c.mint,c])).values()]
   .sort((a,b)=>Number(priority.has(b.mint))-Number(priority.has(a.mint))).slice(0,90)
  const summary={staged:staged.length,status:'checked',source:backup?'service':'worker',...written,finished,requested:ids.length,observed:result.size,missing:missing.length,sources:newest.sources}
  await db.batch([
   db.prepare('UPDATE lives SET due=? WHERE mint IN (SELECT value FROM json_each(?)) AND due<=?').bind(now+10*MIN,JSON.stringify(missing),now),
   db.prepare('DELETE FROM candidates WHERE until<=? OR mint IN (SELECT mint FROM lives WHERE seen>=?)').bind(now,now-2*MIN),
   db.prepare(`INSERT INTO candidates(mint,until,checked) SELECT value,?,? FROM json_each(?) WHERE value NOT IN (SELECT mint FROM lives)
     ON CONFLICT(mint) DO UPDATE SET checked=excluded.checked`).bind(now+6*H,now,JSON.stringify(below)),
   db.prepare("UPDATE sweeps SET summary=json_remove(summary,'$.replay') WHERE slot IN (SELECT slot FROM sweeps WHERE finished IS NOT NULL ORDER BY slot DESC LIMIT 4) AND json_type(summary,'$.replay') IS NOT NULL").bind(),
   db.prepare('UPDATE sweeps SET finished=?,summary=? WHERE slot=?').bind(finished,JSON.stringify({...summary,replay:staged}),slot)
  ])
  return json(summary)
 }catch(e){
  await db.prepare('DELETE FROM sweeps WHERE slot=? AND finished IS NULL').bind(slot).run()
  console.warn('Watch error',e instanceof Error?e.message:'feed')
  const issue=e instanceof Error&&e.message.startsWith('No usable quotes')?'feed':'storage'
  return json({error:'Unable to complete the market check. Previous records are preserved.',issue},503)
 }
}
async function dashboard(db:Store,u:URL){
 const phase=u.searchParams.get('phase')||'All'
 const page=Math.max(0,Math.min(100000,Math.trunc(Number(u.searchParams.get('page'))||0)))
 // Furthest from its peak first, among coins from the past week. Older ones follow.
 const fallen=u.searchParams.get('order')==='fallen'
 const rank=fallen?"started>? DESC,json_extract(state,'$.last.cap')/json_extract(state,'$.peak'),mint":'started>? DESC,started DESC,mint'
 const [counts,last,rows]=await Promise.all([
  query(db,'SELECT status,count(*) AS n FROM lives WHERE '+shown+' GROUP BY status'),
  query(db,"SELECT json_remove(summary,'$.replay') AS summary FROM sweeps WHERE finished IS NOT NULL ORDER BY slot DESC LIMIT 1"),
  query(db,"SELECT state FROM lives WHERE (?='All' OR status=?) AND "+shown+" ORDER BY "+rank+' LIMIT 8 OFFSET ?',phase,phase,Date.now()-168*H,page*8)])
 return json({counts:Object.fromEntries(counts.map(r=>[r.status,r.n])),sweep:last.length?JSON.parse(last[0].summary):null,
  rows:rows.map(r=>JSON.parse(r.state))})
}
// Read-only quote stream. The lifetime collector still owns the minute records.
async function prices(search:string){
 const ids=[...new Set(search.split(','))]
 if(ids.length>9||!ids.every(validMint))return json({error:'Invalid quote list.'},400)
 const {result,success}=await quotes(ids,AbortSignal.timeout(5500))
 return success?json({quotes:[...result.values()]}):json({error:'Quote feed unavailable.'},503)
}
async function scan(db:Store,mint:string,compact:boolean){
 if(!validMint(mint))return json({error:'Enter a valid Solana mint address.'},400)
 const {result,success}=await quotes([mint],AbortSignal.timeout(9500))
 const quote=result.get(mint)
 const vet=quote&&mint!==claudia?(await vets(db,[quote],1)).get(mint)??null:null
 if(quote)await save(db,[quote],0,mint===claudia)
 const [row]=await query(db,'SELECT state FROM lives WHERE mint=? AND '+publicLife,mint)
 if(!row&&!quote)return json({error:success?'No Solana market with a reported market cap was found for this mint.':'Market data unavailable. Try again shortly.'},success?404:503)
 if(!row){
  if(quote&&quote.cap>=15000&&(!vet||vet.ok))await db.prepare('INSERT OR IGNORE INTO candidates(mint,until,checked) VALUES(?,?,?)').bind(mint,quote.at+6*H,quote.at).run()
  return json({quote,life:null,vet})
 }
 const life:Life=JSON.parse(row.state)
 if(compact)return json({quote,life,vet,stale:!quote})
 const samples=await query(db,"SELECT sample FROM observations WHERE mint=? AND slot>=? AND json_extract(sample,'$.trainingOnly') IS NULL ORDER BY slot DESC LIMIT 240",mint,Math.floor(life.start/MIN))
 return json({quote,life,vet,history:samples.reverse().map(r=>JSON.parse(r.sample)),stale:!quote})

}
// Browser reports are discovery hints only. Only fresh server quotes can open a life.
async function crossings(db:Store,search:string){
 const ids=[...new Set(search.split(','))]
 if(ids.length>30||!ids.every(validMint))return json({error:'Invalid candidate mints.'},400)
 const known=async()=>query(db,'SELECT mint,('+publicLife+') AS visible FROM lives WHERE mint IN (SELECT value FROM json_each(?))',JSON.stringify(ids))
 const found=await known(),saved=new Set(found.map(r=>r.mint)),unknown=ids.filter(x=>!saved.has(x))
 const summary=(rows:typeof found)=>{
  const tracked=rows.filter(r=>r.visible).map(r=>r.mint)
  return {tracked,added:tracked.filter(id=>!saved.has(id)).length,recorded:rows.filter(r=>!r.visible).map(r=>r.mint)}
 }
 if(!unknown.length)return json(summary(found))
 const {result}=await quotes(unknown,AbortSignal.timeout(5500))
 const hits=[...result.values()].filter(x=>x.cap>=threshold)
 if(hits.length)await save(db,hits)
 const rows=await known()
 const pending=unknown.filter(x=>!rows.some(r=>r.mint===x))
 if(pending.length){
  // Keep hints out of observations until DEX reports an actual market cap.
  const now=Date.now()
  await db.prepare(`INSERT OR IGNORE INTO candidates(mint,until,checked)
   SELECT value,?,0 FROM json_each(?) WHERE value NOT IN (SELECT mint FROM lives)
   LIMIT max(0,1500-(SELECT COUNT(*) FROM candidates))`).bind(now+6*H,JSON.stringify(pending)).run()
 }
 const retry=pending.filter(id=>!result.has(id))
 return json({...summary(rows),retry})
}
export async function watch(req:Request,db:Store){
 const u=new URL(req.url)
 if(req.method==='GET'&&u.pathname==='/api/watch'){
  if(u.searchParams.has('candidates')){
   const rows=await query(db,'SELECT mint FROM candidates WHERE until>? AND mint NOT IN (SELECT mint FROM lives) ORDER BY checked LIMIT 120',Date.now())
   return json({mints:rows.map(x=>x.mint)})
  }
  return dashboard(db,u)
 }
 if(req.method!=='POST'||req.headers.get('X-Grim-Task')!=='watch'||(req.headers.get('sec-fetch-site')!=='same-origin'&&req.headers.has('origin')&&req.headers.get('origin')!==u.origin)||
 (req.headers.has('sec-fetch-site')&&!['same-origin','none'].includes(req.headers.get('sec-fetch-site')!)))return json({error:'Private request required'},403)
 // Only a trusted non-browser service behind the owner-private Site can relay
 // public feed responses. Ignore client clocks, labels, forecasts and computed features.
 if(u.pathname==='/api/watch'&&u.searchParams.has('backup')){
  if(req.headers.has('origin')||req.headers.has('sec-fetch-site'))return json({error:'Service only'},403)
  if(u.searchParams.get('backup')==='queue'){
   const due=await query(db,'SELECT mint FROM lives WHERE due<=? ORDER BY due LIMIT 600',Date.now())
   const pending=await query(db,'SELECT mint FROM candidates WHERE until>? ORDER BY checked LIMIT 90',Date.now())
   return json({mints:[...due,...pending].map(x=>x.mint).filter(validMint)})
  }
  if(u.searchParams.get('backup')!=='quotes'||!req.headers.get('content-type')?.startsWith('application/json')||
   Number(req.headers.get('content-length'))>5000000)return json({error:'Invalid relay'},400)
  const data=await req.json().catch(()=>null)
  if(!Array.isArray(data?.mints)||data.mints.length>800||!data.mints.every(validMint)||!Array.isArray(data.pairs)||!data.pairs.length||data.pairs.length>2000||
    !Number.isSafeInteger(data.at)||data.at>Date.now()+3000||Date.now()-data.at>180000)return json({error:'Invalid or expired quotes'},400)
  return sweep(db,data)
 }
 if(req.body&&(await req.text()).length)return json({error:'Empty request required'},400)
 if(u.pathname==='/api/watch'&&u.searchParams.has('cross'))return crossings(db,u.searchParams.get('cross')!)
 if(u.pathname==='/api/scan'&&u.searchParams.has('prices'))return prices(u.searchParams.get('prices')!)
 return u.pathname==='/api/scan'?scan(db,u.searchParams.get('mint')||'',u.searchParams.has('compact')):sweep(db)
}
