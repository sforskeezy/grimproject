import worker from './dist/server/index.js'
import {localDB} from './local-db.mjs'
import assert from 'node:assert/strict'
import saved from './src/archive.json' with {type:'json'}
import {learn,fresh} from './src/brain.ts'
const env={DB:localDB()}
const call=(path,init={})=>worker.fetch(new Request('https://grim.test/'+path,init),env)
const post=()=>call('api/collect',{method:'POST',body:'',headers:{'X-Grim-Task':'collect'}})
const read=()=>call('api/model').then(r=>r.json())
assert.equal((await call('')).status,200)
assert.equal((await call('dex/raydium.webp')).headers.get('content-type'),'image/webp')
assert.equal((await call('api/collect')).status,405)
assert.equal((await call('api/collect',{method:'POST'})).status,403)
assert.equal((await call('api/collect',{method:'POST',headers:{'X-Grim-Task':'collect'},body:'invented prices'})).status,403)
assert.equal((await read()).status,'waiting')
const {mint,pair}=saved[0]
const sample={chainId:'solana',pairAddress:pair,baseToken:{address:mint,symbol:'TEST'},pairCreatedAt:Date.now()-7200000,dexId:'raydium',
 txns:{m5:{buys:9,sells:1},h1:{buys:60,sells:30},h6:{buys:123,sells:50},h24:{buys:210,sells:161}},
 volume:{m5:90,h1:520,h6:1230,h24:1900}}
const nativeFetch=globalThis.fetch,now=Date.now
assert.equal((await call('api/collect',{method:'POST',headers:{'X-Grim-Task':'collect',origin:'https://example.test'}})).status,403)
try{
 let time=now()
 Date.now=()=>time
 globalThis.fetch=async()=>new Response(null,{status:503})
 assert.equal((await post()).status,503)
 assert.equal((await read()).status,'waiting')
 globalThis.fetch=async url=>Response.json(url.includes('tokens/v1')?[sample,sample]:[{chainId:'solana',tokenAddress:mint}])
 const reports=await Promise.all([post(),post()]).then(rows=>Promise.all(rows.map(r=>r.json())))
 assert.deepEqual(reports.map(x=>x.status).sort(),['already collected','collected'])
 const first=await read()
 assert.equal(first.trained,1)
 assert.deepEqual(first.weights,Array.from(learn(fresh(),first.log[0]).w))
 assert.equal((await (await post()).json()).trained,1)
 time+=3601000
 assert.equal((await (await post()).json()).trained,2)
 const second=await read()
 assert.deepEqual(second.weights,Array.from(learn(Float32Array.from(first.weights),second.log[1]).w))
 time+=3601000
 globalThis.fetch=async()=>new Response(null,{status:503})
 assert.equal((await post()).status,503)
 assert.deepEqual(await read(),second)
 console.log('Verified atomic updates, persistent weights, retry and outage handling.')
}finally{globalThis.fetch=nativeFetch;Date.now=now}

for(const path of ['docs','docs/']){
 const response=await call(path)
 assert.equal(response.status,200)
 const html=await response.text()
 assert.match(html,/GRIM Docs/)
 assert.match(html,/\/docs.js/)
 assert.match(html,/\/docs.css/)
}
assert.equal((await call('docs.js')).status,200)
assert.equal((await call('docs.css')).status,200)
assert.equal((await call('docs',{method:'POST'})).status,405)
console.log('Verified both Docs routes and bundled assets.')

const audit=async(cursor=0)=>call('api/audit?at='+target+'&cursor='+cursor).then(r=>r.json())
const target=(await read()).captured
const realNow=Date.now
try{
 Date.now=()=>target+2000
 const check=await audit()
 assert(check.verified&&check.complete)
 assert.deepEqual(check.weights,(await read()).weights)
 assert.equal(check.changed,2)
 const partial=await audit((await read()).log[0].at)
 assert.equal(partial.checkpoints,1)
 assert.deepEqual(partial.weights,check.weights)
 await env.DB.prepare("UPDATE checkpoints SET weights=json_set(weights,'$[17]',1.123) WHERE captured=?").bind(target).run()
 assert.equal((await audit()).verified,false)
 const end=Math.floor(target/60000)*60
 const candle=(t)=>[t,1,2,.5,1,300]
 globalThis.fetch=async()=>Response.json({meta:{base:{address:mint}},data:{attributes:{ohlcv_list:[
  candle(end),candle(end-60),candle(end-3600),candle(end-3600),candle(end-3660),[end-120,5,2,1,2,300]
 ]}}})
 const path='api/candles?mint='+mint+'&pair='+pair+'&at='+target
 const candles=(await (await call(path)).json()).candles
 assert.deepEqual(candles.map(v=>v.at),[(end-3600)*1000,(end-60)*1000])
 assert.equal((await call('api/candles?mint=invalid&at='+target)).status,400)
 console.log('Checked exact weights, tamper detection and real candle window validation.')
}finally{globalThis.fetch=nativeFetch;Date.now=realNow}
const code=await (await call('solana.js')).text()
const {buildMemo,matches}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const memo='GRIM/v1|replay|samples=2'
const tx=buildMemo(memo,mint,pair)
assert.equal(tx.instructions.length,1)
const ix=tx.instructions[0]
assert.equal(ix.programId.toBase58(),'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
assert.equal(ix.keys.length,1)
assert.equal(ix.keys[0].pubkey.toBase58(),mint)
assert.equal(ix.keys[0].isSigner,true)
assert.equal(ix.data.toString(),memo)
assert(tx.serialize({requireAllSignatures:false}).length<1232)
const txResult={meta:{err:null},transaction:{signatures:['sample'],message:{accountKeys:[{signer:true,pubkey:tx.feePayer}],instructions:[{programId:ix.programId,parsed:memo}]}}}
const receipt={signature:'sample',signer:mint,memo}
assert(matches(txResult,receipt))
assert(!matches(txResult,{...receipt,memo:'wrong'}))
assert(!matches(txResult,{...receipt,signer:pair}))
assert(!matches({...txResult,meta:{err:'failed'}},receipt))
console.log('Wallet bundle emits one unsigned Memo instruction. Checked receipt verification without submitting.')

const {encodeWeights,decodeWeights}=await import('./src/checkpoint.ts')
const binary=Float32Array.from({length:256},(_,i)=>Math.sin(i)*.4)
const parts=await encodeWeights(binary,Date.now(),179)
assert.equal(parts.length,4)
for(const text of parts){
 const piece=buildMemo(text,mint,pair)
 assert.equal(piece.instructions.length,1)
 assert(piece.serialize({requireAllSignatures:false}).length<=1232)
}
const recovered=await decodeWeights(parts.slice().reverse())
assert.deepEqual(recovered.w,binary)
await assert.rejects(()=>decodeWeights(parts.slice(1)))
await assert.rejects(()=>decodeWeights([parts[1],...parts.slice(1)]))
await assert.rejects(()=>decodeWeights([parts[0].slice(0,-8)+'AAAAAA==',...parts.slice(1)]))
console.log('All 256 weights round-trip across four unsigned transactions. Missing, duplicate and modified parts rejected.')
const {claudia,claudiaPool,claudiaStart}=await import('./src/featured.ts')
const {parseHistory,resolution}=await import('./src/market.ts')
const history=(await import('./src/claudia-4h.json',{with:{type:'json'}})).default
const launch=parseHistory({meta:{base:{address:claudia}},data:{attributes:{ohlcv_list:history}}},claudia,Date.now())
assert(launch.length>=440&&launch[0].at<=claudiaStart&&launch[0].at+14400000>claudiaStart)
assert.equal(resolution(75*86400000).ms,14400000)
const focused={...sample,baseToken:{address:claudia,symbol:'CLAUDIA'},pairAddress:claudiaPool,dexId:'pumpswap',marketCap:30000,liquidity:{usd:6000}}
const isolated={DB:localDB()}
const send=(path,init={})=>worker.fetch(new Request('https://grim.test/api/'+path,init),isolated)
const ingest=(at,extra={})=>send('collect?focus=claudia',{method:'POST',headers:{'Content-Type':'application/json','X-Grim-Task':'collect',...extra},body:JSON.stringify({at,pair:focused})})
const snapshot=()=>send('model').then(r=>r.json())
const scheduled=()=>send('collect',{method:'POST',headers:{'X-Grim-Task':'collect'}}).then(r=>r.json())
try{
 let t=realNow()
 Date.now=()=>t
 globalThis.fetch=async url=>Response.json(url.includes('tokens/v1')?[sample]:[{chainId:'solana',tokenAddress:mint}])
 assert.equal((await scheduled()).trained,1)
 t+=4000
 assert.equal((await ingest(t-180001)).status,400)
 assert.equal((await ingest(t,{origin:'https://grim.test'})).status,403)
 assert.equal((await (await ingest(t)).json()).trained,2)
 assert.equal((await (await ingest(t)).json()).status,'already collected')
 assert.equal((await snapshot()).log.at(-1).mint,claudia)
 assert.equal((await (await send('watch')).json()).rows.length,0) // followed, but not in the Graveyard
 t+=3601000
 assert.equal((await scheduled()).trained,3)
 const after=await snapshot()
 assert.deepEqual((await (await send('audit?at='+after.captured)).json()).weights,after.weights)
 console.log('Verified supplemental training, watchlist insertion, duplicate protection, and the next regular checkpoint.')
}finally{globalThis.fetch=nativeFetch;Date.now=realNow}

// A fresh, confirmed sweep can supply the independent replay learner even when
// the direct feed returns 429. The browser never gets to supply model inputs.
{
 const isolated={DB:localDB()}
 const take=(route,params={})=>worker.fetch(new Request('https://grim.test/api/'+route,params),isolated)
 const request=(task)=>({method:'POST',headers:{'X-Grim-Task':task}})
 const t=Math.floor(Date.now()/3600000)*3600000+600000
 const actualClock=Date.now
 const oldFetch=globalThis.fetch
 const x={...sample,marketCap:30000,pairCreatedAt:t-7200000}
 const relay=ts=>take('watch?backup=quotes',{method:'POST',headers:{'X-Grim-Task':'watch','Content-Type':'application/json'},
  body:JSON.stringify({at:ts,mints:[mint],pairs:[x,x],weights:[5],result:8080})})
 try{
  Date.now=()=>t
  globalThis.fetch=async()=>new Response(null,{status:429})
  assert.equal((await (await relay(t)).json()).staged,1)
  assert(!('replay' in (await (await take('watch')).json()).sweep))
  const step=await (await take('collect',request('collect'))).json()
  assert.equal(step.source,'sweep')
  assert.equal(step.trained,1)
  assert.equal((await (await take('model')).json()).log[0].result,9)
  assert.equal((await (await take('collect',request('collect'))).json()).status,'already collected')
  Date.now=()=>t+3600000
  assert.equal((await take('collect',request('collect'))).status,503)
  globalThis.fetch=async url=>Response.json(url.includes('tokens/v1')?[x]:[{chainId:'solana',tokenAddress:mint}])
  assert.equal((await (await take('watch',request('watch'))).json()).staged,1)
  globalThis.fetch=async()=>new Response(null,{status:429})
  const second=await (await take('collect',request('collect'))).json()
  assert.equal(second.trained,2)
  assert((await (await take('audit?at='+second.captured)).json()).verified)
  console.log('Verified real-time sweep handoff, freshness, deduplication, and replay under feed failures.')
 } finally {Date.now=actualClock;globalThis.fetch=oldFetch}
}
