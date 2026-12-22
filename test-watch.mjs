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
const price={chainId:'solana',pairAddress:pair,baseToken:{address:mint,symbol:'TEST'},pairCreatedAt:Date.now()-2*MIN,dexId:'raydium',marketCap:8000,fdv:500000,
 liquidity:{usd:4000},txns:{h1:{buys:160,sells:10}},volume:{h1:8000}}
assert(validMint(mint))
assert(!validMint('a'.repeat(32)))
assert.equal(parse([{...price,marketCap:null}],[mint],Date.now()).size,0)
const native=globalThis.fetch,clock=Date.now
try{
 let now=Date.now(),newest=true,down=false
 Date.now=()=>now
 globalThis.fetch=async url=>{
  if(down)return new Response(null,{status:503})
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
  globalThis.fetch=async()=>Response.json([{...price,marketCap:cap}])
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
