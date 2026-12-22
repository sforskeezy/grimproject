import assert from 'node:assert/strict'
import {restore,grade,predict,empty,score,eligible,parsePairs,batchSize,limit,loadMarket} from './src/brain.ts'
import saved from './src/archive.json' with { type:'json' }

const batch=eligible([...saved,...saved],[])
assert.equal(batchSize,8)
assert.equal(batch.length,8)
assert.equal(new Set(batch.map(c=>c.mint)).size,8)
let s=empty()
for (const c of batch) {
 const before=predict(s.w,c.vals).p
 const call=s.log.length%2===0?null:c.result<10
 s=grade(s,c,call)
 assert.equal(s.log.at(-1).guess,before)
 assert.equal(s.w.byteLength,1024)
 const after=predict(s.w,c.vals).p
 assert.ok(c.result<10?after>before:after<before)
 assert.equal(grade(s,c,null),s)
}
assert.equal(score(s.log,true),'100%')
assert.deepEqual(restore(JSON.stringify(s.log)),s)
assert.deepEqual(restore(JSON.stringify(s.log.map(r=>({...r,user:null})))).w,s.w)
assert.deepEqual(restore(JSON.stringify([...s.log,...s.log])),empty())
assert.deepEqual(restore('bad'),empty())
assert.equal(eligible(batch,s.log).length,0)
assert.equal(eligible(batch.map(c=>({...c,at:c.at+3599999})),s.log).length,0)
assert.equal(eligible(batch.map(c=>({...c,at:c.at+3600000})),s.log).length,8)
const full={...s,log:Array(limit).fill(s.log[0])}
assert.equal(eligible(saved,full.log).length,0)
assert.equal(grade(full,batch[1],null),full)

const {at,pair,mint}=batch[0]
const sample={chainId:'solana',pairAddress:pair,baseToken:{address:mint,symbol:'TEST'},pairCreatedAt:at-7200000,dexId:'test',
 txns:{m5:{buys:9,sells:1},h1:{buys:60,sells:30},h6:{buys:123,sells:50},h24:{buys:210,sells:161}},
 volume:{m5:90,h1:520,h6:1230,h24:1900}}
const changed=structuredClone(sample)
for (const k of Object.keys(changed.txns)) {
 changed.txns[k].buys++
 changed.volume[k]+=40
}
const [a,b]=parsePairs([sample,changed],at)
assert.deepEqual([a.buys,a.sells,a.volume,a.result,b.result],[51,29,430,9,10])
assert.deepEqual(a.vals,b.vals)
assert.equal(a.vals.length,14)
assert.equal(score(grade(empty(),a,true).log,true),'100%')
assert.equal(score(grade(empty(),b,false).log,true),'100%')
assert.equal(parsePairs([null,{}, {...sample,pairCreatedAt:at}, {...sample,chainId:'eth'}, {...sample,volume:{...sample.volume,h6:0}}],at).length,0)

const nativeFetch=globalThis.fetch
try {
 globalThis.fetch=async url=>{
  if(url.includes('boosts'))throw Error('one source is offline')
  return Response.json(url.includes('profiles')?[{chainId:'solana',tokenAddress:mint}]:[{...sample,pairCreatedAt:Date.now()-7200000}])
 }
 const rows=await loadMarket(new AbortController().signal)
 assert.equal(rows.length,1)
 assert.equal(rows[0].pair,pair)
 globalThis.fetch=async url=>url.includes('latest/dex/tokens/')?Response.json({pairs:[{...sample,pairCreatedAt:Date.now()-7200000}]}):new Response(null,{status:503})
 assert.equal((await loadMarket(new AbortController().signal,[mint]))[0].mint,mint)
 globalThis.fetch=async()=>new Response(null,{status:503})
 await assert.rejects(loadMarket(new AbortController().signal))
} finally {globalThis.fetch=nativeFetch}
console.log('Passed batch limits, deduplication, forecasts, replay, held-out windows and feed error tests.')
const {copyMint,mint:address}=await import('./src/address.ts')
let copied
await copyMint({writeText:async value=>{copied=value}})
assert.equal(copied,address)
assert.ok(copied.includes('DEMO')&&!copied.includes('…'))
console.log('Verified full placeholder passed to clipboard.')
const {daily,trends,daySec}=await import('./src/trend.ts')
const flat=(n,f)=>Array.from({length:n},(_,i)=>[i*daySec,f(i),f(i)*1.1,f(i)*.9,f(i+1),1])
const steady=daily(flat(30,i=>1+i/30),0)
assert.equal(steady.closes.length,30);assert.equal(steady.closes[29],2)
// A silent day keeps the last close. Late or mostly silent coins are dropped.
assert.equal(daily(flat(30,()=>1).filter((_,i)=>i!==9),0).closes[9],1)
assert.equal(daily(flat(30,()=>1).slice(5),0),null);assert.equal(daily(flat(10,()=>1),0),null)
const fell=daily(flat(30,i=>i<10?1:.8),0)
const month=trends({first:0,coins:[{symbol:'A',mint:'a',pair:'a',...steady},{symbol:'B',mint:'b',pair:'b',...fell}]})
assert.equal(month.up,1);assert.equal(month.dip.count,1);assert.equal(month.dip.up,0)
assert(Math.abs(month.rows[1].drop+.2)<1e-9&&Math.abs(month.change-.4)<1e-9)
const {chartURL,isFrame}=await import('./src/market.ts')
assert(chartURL('p',1e9,0,'5m').includes('/minute?aggregate=5&'));assert(chartURL('p',1e9,0,'4h').includes('/hour?aggregate=4&'))
assert(!isFrame('2m')&&!isFrame('toString'))
console.log('Verified monthly trends, silent days and chart candle sizes.')
