import worker from './dist/server/index.js'
import {localDB} from './local-db.mjs'
import assert from 'node:assert/strict'
import {advance,forecast,H,MIN,validMint,parse} from './worker/life.ts'
import saved from './src/archive.json' with {type:'json'}
const env={DB:localDB()}
const call=(path,init={})=>worker.fetch(new Request('https://grim.test/api/'+path,init),env)
const post=(path='watch')=>call(path,{method:'POST',headers:{'X-Grim-Task':'watch'}})
const dash=()=>call('watch').then(r=>r.json())
const {mint,pair}=saved[0],other=saved[1]
// A healthy wallet report. Tests spoil one part of it at a time.
const report={token:{supply:1e15},topHolders:[{pct:21,owner:'pool',address:'a'},{pct:6,owner:'b',address:'b'},{pct:4,owner:'c',address:'c'}],knownAccounts:{pool:{type:'AMM'}},
 risks:[],creatorBalance:0,totalHolders:2100,markets:[{lp:{lpLockedPct:100}}],transferFee:{pct:0},score_normalised:1}
const wallets=url=>String(url).includes('rugcheck')
const price={chainId:'solana',pairAddress:pair,baseToken:{address:mint,symbol:'TEST'},pairCreatedAt:Date.now()-2*MIN,dexId:'raydium',marketCap:8000,fdv:500000,
 liquidity:{usd:6000},txns:{h1:{buys:160,sells:10}},volume:{h1:8000}}
assert(validMint(mint))
assert(!validMint('a'.repeat(32)))
assert.equal(parse([{...price,marketCap:null}],[mint],Date.now()).size,0)
const native=globalThis.fetch,clock=Date.now
try{
 let now=Date.now(),newest=true,down=false
 Date.now=()=>now
 globalThis.fetch=async url=>{
  if(down)return new Response(null,{status:503})
  if(wallets(url))return Response.json(report)
  if(url.includes('tokens/v1'))return Response.json([price,price,{...price,marketCap:5,liquidity:{usd:1}}])
  return Response.json(newest?[{chainId:'solana',tokenAddress:mint}]:[])
 }
 assert.equal((await post('scan?mint=bad')).status,400)
 assert.equal((await call('watch',{method:'POST'})).status,403)
 assert.equal((await post()).status,200)
 assert.equal((await dash()).rows.length,0)
 price.marketCap=20000;newest=false;now+=H
 assert.equal((await post()).status,200)
 assert.equal((await dash()).rows[0].firstCap,20000)
 assert.equal((await (await post()).json()).status,'already checked')
 const scan=()=>post('scan?mint='+mint).then(r=>r.json())
 assert.equal((await scan()).life.count,1)
 // Refresh the displayed quote within the same minute without training on duplicates.
 price.marketCap=21000
 const live=()=>post('scan?prices='+mint+','+mint)
 const beforeLive=await scan()
 assert.equal((await (await live()).json()).quotes.length,1)
 price.marketCap=22000
 assert.equal((await (await live()).json()).quotes[0].cap,22000)
 assert.equal((await dash()).rows[0].last.cap,20000)
 assert.equal((await scan()).history.length,beforeLive.history.length)
 assert.equal((await post('scan?prices=bad')).status,400)
 assert.equal((await (await post('scan?compact&mint='+mint)).json()).history,undefined)
 down=true;assert.equal((await live()).status,503);down=false
 price.marketCap=30000;now+=H
 await post()
 price.marketCap=1500;price.txns.h1.buys=2;price.volume.h1=100;price.liquidity.usd=150
 now+=H;await post()
 const first=(await scan())
 assert.equal(first.life.status,'Presumed dead')
 assert.equal(first.life.peak,30000)
 assert.equal(first.history.length,3)
 for(let i=0;i<24;i++){now+=H;await post()}
 const dead=(await scan()).life
 assert.equal(dead.status,'Confirmed dead')
 assert.equal(dead.death,first.life.last.at)
 assert.equal(dead.cohort.event,dead.death)
 price.marketCap=15000;price.txns.h1.buys=30;price.volume.h1=900
 now+=H;await scan();now+=H
 assert.equal((await scan()).life.status,'Revived')
 down=true;now+=H
 assert.equal((await post()).status,503)
 assert.equal((await scan()).stale,true)
 assert.equal((await dash()).rows[0].status,'Revived')
 const gap=advance(first.life,{...first.life.last,at:now})
 assert.equal(gap.status,'Presumed dead')
 assert.equal(gap.cohort.closed,true)
 assert.equal(gap.cohort.event,null)
 assert.equal(forecast([],first.life,now).risks,undefined)
 const test=advance(undefined,{...first.life.last,cap:22000,at:now})
 const cases=Array.from({length:450},(_,i)=>{
  const start=now-(550-i)*H
  return {mint:String(i),features:test.cohort.features.map(n=>i%2===0?n:n+3),start,end:start+60*H,event:i%2===0?start+5*H:null,pattern:'activity',closed:true}
 })
 const out=forecast(cases.map((r,i)=>i%10===0?{...r,event:null}:r),test,now)
 assert.equal(out.reason,null)
 assert.equal(out.median,300)
 assert(out.risks[0]<out.risks[1]&&out.risks[1]<=out.risks[2])
 const relay=(extra={},at=now)=>call('watch?backup=quotes',{method:'POST',headers:{'X-Grim-Task':'watch','Content-Type':'application/json',...extra},body:JSON.stringify({mints:[mint],pairs:[price],at})})
 assert.equal((await relay({origin:'https://grim.test'})).status,403)
 assert.equal((await relay({},now-10*MIN)).status,400)
 const check=await (await relay()).json()
 assert.equal(check.updated,1)
 assert.equal(check.source,'service')
 assert.equal((await (await relay()).json()).status,'already checked')
 console.log('Passed threshold, FDV exclusion, deduplication, sustained death, recovery, censoring and forward validation.')
}finally{globalThis.fetch=native;Date.now=clock}

const at=Date.now()
const slot=Math.floor(at/MIN)
for(let i=0;i<540;i++){
 await env.DB.prepare('INSERT INTO observations(mint,slot,sample) VALUES(?,?,?)').bind(other.mint,slot-539+i,JSON.stringify({at:at-(539-i)*MIN})).run()
}
const range='history?mint='+other.mint+'&at='+at
const page=await (await call(range)).json()
assert.equal(page.points.length,500)
const rest=await (await call(range+'&after='+page.next)).json()
assert.equal(rest.points.length,40)
assert.equal(rest.next,null)
assert.equal(rest.points[0].at,page.points.at(-1).at+MIN)
assert.equal(rest.points.at(-1).at,at)
console.log('Verified lifetime history pagination from first to last sample.')

// Isolated verification of browser discovery hints and the separate hourly model.
{
 const isolated={DB:localDB()}
 const check=(path,post=false)=>worker.fetch(new Request('https://grim.test/api/'+path,
  post?{method:'POST',headers:{'X-Grim-Task':'watch'}}:{}),isolated)
 const hint=()=>check('watch?cross='+mint+','+mint,true).then(r=>r.json())
 const state=()=>check('watch').then(r=>r.json())
 const original=globalThis.fetch
 try{
  assert.equal((await check('watch?cross=bad',true)).status,400)
  globalThis.fetch=async()=>new Response(null,{status:503})
  assert.deepEqual((await hint()).retry,[mint])
  assert.equal((await state()).rows.length,0)
  assert.deepEqual((await (await check('watch?candidates=1')).json()).mints,[mint])
  let cap=19999
  globalThis.fetch=async url=>Response.json(wallets(url)?report:[{...price,marketCap:cap,liquidity:{usd:6000}}])
  assert.equal((await hint()).added,0)
  cap=20000
  assert.equal((await hint()).added,1)
  assert.equal((await hint()).added,0)
  assert.equal((await state()).rows[0].firstCap,20000)
  assert.equal((await state()).rows[0].count,1)
  assert.deepEqual((await (await check('watch?candidates=1')).json()).mints,[])
  // The monthly view keeps the saved month until most pools are current, two per call.
  const {default:book}=await import('./src/month.json',{with:{type:'json'}})
  const midnight=Math.floor(Date.now()/86400000)*86400
  let asked=0
  globalThis.fetch=async url=>{asked++;const c=book.coins.find(c=>String(url).includes(c.pair))
   return Response.json({meta:{base:{address:c.mint}},data:{attributes:{ohlcv_list:Array.from({length:32},(_,i)=>[midnight-i*86400,2,3,1,2,9])}}})}
  let view=await (await check('month')).json()
  assert.equal(asked,2);assert.equal(view.live,false);assert.equal(view.first,book.first)
  for(let i=0;i<9;i++)view=await (await check('month')).json()
  assert.equal(asked,book.coins.length)
  assert.equal(view.live,midnight-30*86400>book.first)
  if(view.live){assert.equal(view.first,midnight-30*86400);assert.equal(view.coins.length,book.coins.length)}
  const study=await (await check('downside')).json()
  assert.equal(study.stop-study.start,30*24*3600)
  assert.equal(study.test.count+study.train+study.supplement<=study.windows,true)
  assert.equal(study.fit.w.length,study.features.length+1)
  assert(study.fit.w.every(Number.isFinite))
  const endpoint='downside?mint='+mint+'&pair='+pair
  const now=Math.floor(Date.now()/3600000)*3600
  const chart=Array.from({length:24},(_,i)=>[now-(i+1)*3600,1,2,1,1.5,123])
  globalThis.fetch=async()=>Response.json({meta:{base:{address:mint}},data:{attributes:{ohlcv_list:chart}}})
  const result=await (await check(endpoint)).json()
  assert(result.probability>0&&result.probability<1)
  assert.equal(result.through-result.asOf,6*H)
  chart.splice(12,1)
  assert.equal((await check(endpoint)).status,422)
 }finally{globalThis.fetch=original}
 console.log('Verified server-confirmed crossings, queued retries, duplicate protection and closed-hour inference.')
}

// A wallet check separates public lifetimes from training-only price observations.
{
 const {judge}=await import('./worker/vet.ts')
 const s={cap:50000,liq:12000}
 assert.deepEqual([judge(report,s,1).ok,judge(report,s,1).top,judge(report,s,1).biggest],[true,10,6])
 for(const [bad,hard] of [[{rugged:true},true],[{mintAuthority:'x'},true],[{freezeAuthority:'x'},true],[{creatorBalance:2e14},true],[{markets:[{lp:{lpLockedPct:3}}]},true],
  [{topHolders:[{pct:40,owner:'b',address:'b'}]},false],[{totalHolders:40},false]]){
  const v=judge({...report,...bad},s,1)
  assert.equal(v.ok,false);assert.equal(v.hard,hard);assert(v.why.length)
 }
 assert.equal(judge({...report,topHolders:null},s,1),null)
 const db={DB:localDB()},original=globalThis.fetch
 const go=(path,post=true)=>worker.fetch(new Request('https://grim.test/api/'+path,post?{method:'POST',headers:{'X-Grim-Task':'watch'}}:{}),db).then(r=>r.json())
 let raw=null,cap=50000,now=clock(),requests=0
 Date.now=()=>now
 const samples=async()=> (await db.DB.prepare('SELECT sample FROM observations WHERE mint=? ORDER BY slot').bind(mint).all()).results.map(r=>JSON.parse(r.sample))
 const history=()=>go('history?mint='+mint+'&at='+now,false)
 globalThis.fetch=async url=>{
  if(wallets(url)){requests++;return raw?Response.json(raw):new Response(null,{status:429})}
  return Response.json([{...price,marketCap:cap,priceUsd:String(cap/1e9),liquidity:{usd:12000}}])
 }
 try{
  // No answer: hold the coin and ask again later.
  let v=await go('scan?mint='+mint);assert.equal(v.life,null);assert.equal(v.vet,null)
  assert.deepEqual((await go('watch?candidates=1',false)).mints,[mint])
  assert.deepEqual(await samples(),[])
  raw={...report,topHolders:[{pct:40,owner:'b',address:'b'}]}
  v=await go('scan?mint='+mint);assert.equal(v.life,null);assert.equal(v.vet.why[0],'One wallet holds 40%')
  assert.deepEqual((await go('watch?cross='+mint)).tracked,[])
  assert.equal((await go('watch',false)).rows.length,0)
  assert.deepEqual((await go('watch',false)).counts,{})
  assert.equal((await samples()).length,1)
  assert.equal((await samples())[0].priceUsd,.00005)
  assert((await samples())[0].trainingOnly)
  now+=16*MIN;cap=9000
  assert((await go('watch?backup=queue')).mints.includes(mint))
  assert.equal((await go('watch')).added,0)
  assert.deepEqual((await samples()).map(s=>s.cap),[50000,9000])
  assert.deepEqual((await history()).points,[])
  assert.equal((await go('scan?compact&mint='+mint)).life,null)
  assert.equal((await samples()).length,2)
  // A cached rejection continues to collect while the report is fresh.
  now+=16*MIN;cap=33000;raw=report
  assert.equal((await go('watch')).added,0)
  assert.equal(requests,2)
  assert.equal((await samples()).length,3)
  assert.deepEqual((await go('watch',false)).counts,{})
  // Wallets spread out later: follow it from now on.
  now+=31*MIN;cap=25000
  assert.equal((await go('watch')).added,1)
  v=await go('scan?mint='+mint);assert.equal(v.life.count,1);assert.equal((await go('watch',false)).rows.length,1)
  assert.equal(v.life.peak,25000);assert.equal(v.life.start,now)
  assert.deepEqual(v.history.map(s=>s.cap),[25000])
  assert.deepEqual((await history()).points.map(s=>s.cap),[25000])
  assert.equal((await samples()).length,4)
  // A coin that turns out to be a rug leaves the Graveyard.
  await db.DB.prepare("UPDATE vets SET ok=0,report=json_set(report,'$.ok',json('false'),'$.hard',json('true'))").bind().run()
  assert.equal((await go('watch',false)).rows.length,0);assert.deepEqual((await go('watch',false)).counts,{})
  // A hard failure on the first scan also stays hidden, including after the hourly window.
  globalThis.fetch=async url=>wallets(url)?Response.json({...report,rugged:true}):Response.json([{...price,baseToken:{address:other.mint},marketCap:52000}])
  const hard=await go('scan?mint='+other.mint)
  assert.equal(hard.life,null);assert.equal(hard.vet.hard,true)
  now+=2*H
  assert.equal((await go('watch')).added,0)
  assert.equal((await db.DB.prepare('SELECT slot FROM observations WHERE mint=?').bind(other.mint).all()).results.length,2)
  assert.deepEqual((await go('watch',false)).counts,{})
 }finally{globalThis.fetch=original;Date.now=clock}
 console.log('Verified private training history, rechecks, hidden counts and a clean public start after a pass.')
}

// Existing public lives can predate wallet reports. Low liquidity after a crash
// must not erase the crash from the scan, Graveyard or the recorded history.
{
 const db={DB:localDB()}
 const go=(path,post=true)=>worker.fetch(new Request('https://grim.test/api/'+path,
  post?{method:'POST',headers:{'X-Grim-Task':'watch'}}:{}),db).then(r=>r.json())
 const scan=()=>go('scan?mint='+mint)
 const board=()=>go('watch?phase=Confirmed%20dead',false)
 let now=clock(),cap=50000,liq=6000,raw=report
 Date.now=()=>now
 globalThis.fetch=async url=>Response.json(wallets(url)?raw:[{...price,marketCap:cap,liquidity:{usd:liq},txns:{h1:{buys:1,sells:5}},volume:{h1:100}}])
 try{
  const start=(await scan()).life.start
  cap=1000;liq=1200
  for(let i=0;i<25;i++){now+=H;await scan()}
  const dead=(await board()).rows[0]
  assert.equal(dead.status,'Confirmed dead')
  // Reproduce a lifetime saved before the vets table existed.
  await db.DB.prepare('DELETE FROM vets WHERE mint=?').bind(mint).run()
  now+=MIN
  const first=await scan()
  assert.equal(first.vet.ok,false);assert.equal(first.vet.hard,false)
  assert.deepEqual(first.vet.why,['Too little money in the pool'])
  assert.equal(first.life?.death,dead.death)
  assert.equal(first.life.start,start)
  assert.equal(first.history.length,27)
  assert.deepEqual((await board()).counts,{'Confirmed dead':1})
  assert.deepEqual((await go('watch?cross='+mint)).tracked,[mint])
  // Above $20K, save() sees the cached soft rejection as well.
  cap=23000;now+=MIN
  const later=await scan()
  assert.equal(later.life?.start,start)
  assert.equal(later.life.peak,50000)
  assert.equal(later.history.length,28)
  assert.equal((await board()).rows[0].death,dead.death)
  // A subsequently proven hard failure still hides this same lifetime.
  raw={...report,rugged:true};now+=H
  const hard=await scan()
  assert.equal(hard.vet.hard,true);assert.equal(hard.life,null)
  assert.deepEqual((await board()).counts,{})
 }finally{globalThis.fetch=native;Date.now=clock}
 console.log('Verified legacy public deaths survive soft wallet failures and are hidden on hard failures.')
}

// A stalled request should not exhaust the whole quote budget. A rate limit stops both endpoints.
{
 const original=globalThis.fetch,timeout=AbortSignal.timeout
 const stall=signal=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
 // Keep Node alive while testing AbortSignal's unref'ed timers.
 const keep=setTimeout(()=>{},2000)
 try{
  let calls=0
  AbortSignal.timeout=ms=>timeout(ms/100)
  globalThis.fetch=async (url,{signal})=>{
   calls++
   if(url.includes('tokens/v1'))return stall(signal)
   return Response.json({pairs:[price]})
  }
  assert.equal((await (await post('scan?prices='+mint)).json()).quotes.length,1)
  assert.equal(calls,2)
  calls=0
  globalThis.fetch=async()=>{calls++;return new Response(null,{status:429})}
  assert.equal((await post('scan?prices='+mint)).status,503)
  assert.equal(calls,1)
  globalThis.fetch=async (url,{signal})=>{
   if(url.includes('geckoterminal'))return stall(signal)
   if(url.includes('tokens/v1'))return Response.json([price])
   if(wallets(url))return Response.json(report)
   return Response.json([{chainId:'solana',tokenAddress:mint}])
  }
  const isolated=await worker.fetch(new Request('https://grim.test/api/watch',{method:'POST',headers:{'X-Grim-Task':'watch'}}),{DB:localDB()})
  assert.equal((await isolated.json()).observed,1)
 }finally{globalThis.fetch=original;AbortSignal.timeout=timeout;clearTimeout(keep)}
 console.log('Verified slow discovery, timeout fallback and no retry storm on HTTP 429.')
}
