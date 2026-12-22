import {parsePairs,type Coin} from '../src/brain'
import {claudia} from '../src/featured'
import {vets,type Vet} from './vet'
import {advance,forecast,parse,threshold,validMint,MIN,H,type Life,type Sample,type Cohort} from './life'
type Stmt={bind(...v:(string|number)[]):Stmt;all():Promise<{results:any[]}>;run():Promise<{meta:{changes:number}}>}
export type Store={prepare:(q:string)=>Stmt;batch:(s:Stmt[])=>Promise<unknown>}
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}})
const dex='https://api.dexscreener.com/'
const pools='https://api.geckoterminal.com/api/v2/networks/solana/new_pools'
async function feed(url:string,signal:AbortSignal){
 const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
 if(!res.ok)throw Error('Market upstream '+res.status)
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
 let success=0, fallback=0, failed=0
 const chunks=Array.from({length:Math.ceil(ids.length/30)},(_,i)=>ids.slice(30*i,30*i+30))
 await Promise.all(Array.from({length:Math.min(5,chunks.length)},async()=>{
  while(chunks.length&&!signal.aborted){
   const list=chunks.shift()!
   let received=false
   for(let attempt=0;attempt<=1&&!signal.aborted;attempt++){
    if(attempt&&++fallback>6)break
    try{
     const raw=await feed(dex+(attempt?'latest/dex/tokens/':'tokens/v1/solana/')+list.join(','),signal)
     const pairs=attempt?raw?.pairs:raw
     if(!Array.isArray(pairs))continue
     received=true
     const rows=parse(pairs,list,Date.now())
     for(const [k,row] of rows)result.set(k,row)
     if(replay)replay.push(...replayInputs(pairs,rows,at))
     if(rows.size)break
    }catch(e){if(failed++===0)console.warn('Quote feed',e instanceof Error?e.message.slice(0,90):'unavailable')}
   }
   if(received)success++
  }
 }))
 return {result,success}
}
async function query(db:Store,sql:string,...args:(string|number)[]){return (await db.prepare(sql).bind(...args).all()).results}
// Coins the wallet check ruled out for good, and coins whose pool was emptied. They are
// hidden from the Graveyard but still recorded, because the models learn from them.
const rugged="mint IN (SELECT mint FROM vets WHERE json_extract(report,'$.hard')=1)"
const shown="mint<>'"+claudia+"' AND NOT "+rugged+" AND NOT (status IN ('Presumed dead','Confirmed dead') AND COALESCE(json_extract(state,'$.pattern'),'') LIKE 'Liquidity%')"
// A coin only gets a life once its wallets pass. `checks` caps how many are looked up now.
export async function save(db:Store,rows:Sample[],checks=8,trusted=false){
 let added=0,updated=0
 const held:string[]=[]
 for(let i=0;i<rows.length;i+=50){
  const group=rows.slice(i,i+50)
  const old=await query(db,'SELECT mint,state FROM lives WHERE mint IN (SELECT value FROM json_each(?))',JSON.stringify(group.map(r=>r.mint)))
  const state=new Map<string,Life>(old.map(r=>[r.mint,JSON.parse(r.state)]))
  const fresh=trusted?[]:group.filter(r=>!state.has(r.mint)&&r.cap>=threshold)
  const passed=fresh.length?await vets(db,fresh,checks):new Map<string,Vet>()
  checks=Math.max(0,checks-fresh.length)
  const writes=[]
  for(const row of group){
   const prev=state.get(row.mint)
   if(!prev&&fresh.includes(row)&&!passed.get(row.mint)?.ok){if(!passed.get(row.mint)?.hard)held.push(row.mint);continue}
   const next=advance(prev,row)
   if(!next)continue
   const due=row.at+(next.status==='Confirmed dead'&&next.recovery===null?6*H:next.start+72*H<row.at&&next.status==='Tracking'?H*.75:MIN*.9)
   writes.push({mint:row.mint,state:next,seen:row.at,started:next.start,due,status:next.status,death:next.death,data:next.cohort,prior:prev?.last.at??-1,slot:Math.floor(row.at/MIN),sample:row})
   if(prev)updated++;else added++
  }
  if(!writes.length)continue
  const args=JSON.stringify(writes)
  const values=(names:string[])=>names.map(n=>"json_extract(value,'$."+n+"')").join(',')
  // Apply only if our read is still current. A simultaneous scan cannot rewind a mint.
  await db.batch([
   db.prepare(`INSERT INTO lives(mint,state,started,seen,due,status,death,data)
     SELECT ${values(['mint','state','started','seen','due','status','death','data'])} FROM json_each(?)
     WHERE COALESCE((SELECT seen FROM lives WHERE mint=json_extract(value,'$.mint')),-1)=json_extract(value,'$.prior')
     ON CONFLICT(mint) DO UPDATE SET state=excluded.state,seen=excluded.seen,due=excluded.due,status=excluded.status,death=excluded.death,data=excluded.data`).bind(args),
   db.prepare(`INSERT OR IGNORE INTO observations(mint,slot,sample) SELECT ${values(['mint','slot','sample'])} FROM json_each(?)
    WHERE EXISTS(SELECT 1 FROM lives WHERE mint=json_extract(value,'$.mint') AND seen=json_extract(value,'$.seen'))`).bind(args)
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
   backup?{ids:backup.mints,sources:[]}:discover(signal),query(db,'SELECT mint FROM lives WHERE due<=? ORDER BY due LIMIT 600',now),
   query(db,'SELECT mint FROM candidates WHERE until>? AND checked<? ORDER BY checked LIMIT 90',now,now-55000),
   query(db,'SELECT samples FROM checkpoints ORDER BY captured DESC LIMIT 3')])
  const previous=seed.flatMap(r=>JSON.parse(r.samples).map((c:Sample)=>c.mint)).filter(validMint)
  const ids=backup?[...new Set(backup.mints)]:[...new Set<string>([...due.map(x=>x.mint),...queue.map(x=>x.mint),...newest.ids,...previous,claudia])].filter(validMint)
  const replay:Coin[]=[]
  const captured=backup?.at??Date.now()
  const {result,success}=backup?{result:parse(backup.pairs,backup.mints,captured),success:1}:await quotes(ids,signal,replay,captured)
  if(backup)replay.push(...replayInputs(backup.pairs,result,captured))
  if(!success||!result.size)throw Error('No usable quotes '+[ids.length,success,...newest.sources].join('/'))
  const {held,...written}=await save(db,[...result.values()])
  // Coins followed before the wallet check existed get one too, a few each minute.
  const old=await query(db,'SELECT mint FROM lives WHERE mint NOT IN (SELECT mint FROM vets) AND mint<>? ORDER BY seen DESC LIMIT 4',claudia)
  await vets(db,old.flatMap(r=>result.get(r.mint)??[]),4)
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
 const [row]=await query(db,'SELECT state FROM lives WHERE mint=?',mint)
 if(!row&&!quote)return json({error:success?'No Solana market with a reported market cap was found for this mint.':'Market data unavailable. Try again shortly.'},success?404:503)
 if(!row){
  if(quote&&quote.cap>=15000&&!vet?.hard)await db.prepare('INSERT OR IGNORE INTO candidates(mint,until,checked) VALUES(?,?,?)').bind(mint,quote.at+6*H,quote.at).run()
  return json({quote,life:null,vet})
 }
 const life:Life=JSON.parse(row.state)
 if(compact)return json({quote,life,vet,stale:!quote})
 const samples=await query(db,'SELECT sample FROM observations WHERE mint=? ORDER BY slot DESC LIMIT 240',mint)
 return json({quote,life,vet,history:samples.reverse().map(r=>JSON.parse(r.sample)),stale:!quote})

}
// Browser reports are discovery hints only. Only fresh server quotes can open a life.
async function crossings(db:Store,search:string){
 const ids=[...new Set(search.split(','))]
 if(ids.length>30||!ids.every(validMint))return json({error:'Invalid candidate mints.'},400)
 const known=async()=>new Set<string>((await query(db,'SELECT mint FROM lives WHERE mint IN (SELECT value FROM json_each(?))',JSON.stringify(ids))).map(r=>r.mint))
 const found=await known(),unknown=ids.filter(x=>!found.has(x))
 if(!unknown.length)return json({tracked:ids,added:0})
 const {result}=await quotes(unknown,AbortSignal.timeout(5500))
 const hits=[...result.values()].filter(x=>x.cap>=threshold)
 if(hits.length)await save(db,hits)
 const tracked=await known()
 const pending=unknown.filter(x=>!tracked.has(x))
 if(pending.length){
  // Keep hints out of observations until DEX reports an actual market cap.
  const now=Date.now()
  await db.prepare(`INSERT OR IGNORE INTO candidates(mint,until,checked)
   SELECT value,?,0 FROM json_each(?) WHERE value NOT IN (SELECT mint FROM lives)
   LIMIT max(0,1500-(SELECT COUNT(*) FROM candidates))`).bind(now+6*H,JSON.stringify(pending)).run()
 }
 const retry=pending.filter(id=>!result.has(id))
 return json({tracked:[...tracked],added:tracked.size-found.size,retry})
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
