import {history,example,probability,validBar,normalize,names,hour} from '../src/downside.ts'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {validMint} from '../worker/life.ts'
const archive='training/solana-30d.json.gz'
const path=process.argv[2]
if(path){
 const stop=Number(process.argv[3])
 assert(Number.isSafeInteger(stop)&&stop%hour===0&&stop*1000<=Date.now())
 const pools=JSON.parse(readFileSync(path+'/pools.json'))
 const files=new Set(readdirSync(path)),seen=new Set(),series=[]
 for(const p of pools){
  const {address:mint,symbol}=p.baseToken,pair=p.pairAddress
  const file=pair+'.json'
  if(!validMint(pair)||!validMint(mint)||p.chainId!=='solana'||!files.has(file)||seen.has(mint))continue
  const raw=JSON.parse(readFileSync(path+'/'+file))
  if(raw.meta?.base?.address!==mint)continue
  const candles=raw.data.attributes.ohlcv_list.filter(a=>validBar(a)&&a[0]+hour<=stop&&a[0]>=stop-720*hour).sort((a,b)=>a[0]-b[0])
  if(candles.length<48||new Set(candles.map(b=>b[0])).size!==candles.length)continue
  seen.add(mint);series.push({mint,pair,symbol,candles,additional:!!p.additional})
 }
 writeFileSync(archive,gzipSync(JSON.stringify({stop,series})))
}
const bytes=readFileSync(archive)
const {stop,series}=JSON.parse(gunzipSync(bytes))
const start=stop-720*hour,split=stop-168*hour
const rows=[],pools=[]
let candles=0
for(const {symbol,mint,pair,additional,candles:bars} of series){
 const pool=[]
 for(let i=0;i+30<=bars.length;i++){
  const r=example(bars.slice(i,i+30))
  if(r&&r.asOf>=start+24*hour&&r.end<=stop)pool.push({...r,additional})
 }
 if(!pool.length)continue
 rows.push(...pool);candles+=bars.length
 pools.push({symbol,mint,pair,additional,candles:bars.length,windows:pool.length,momentum:pool.filter(r=>r.x[2]>=Math.log(1.1)).length,from:bars[0][0],until:bars.at(-1)[0]+hour,change:bars.at(-1)[4]/bars[0][1]-1})
}
// Supplementary winners were selected using the full period. Exclude them
// entirely from benchmarking; only use them when refitting the deployed model.
const train=rows.filter(r=>!r.additional&&r.end<=split),test=rows.filter(r=>!r.additional&&r.asOf>=split)
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length
assert(train.length&&test.length)
function fit(data){
 const center=names.map((_,i)=>avg(data.map(r=>r.x[i])))
 const scale=center.map((m,i)=>Math.max(1e-8,Math.sqrt(avg(data.map(r=>(r.x[i]-m)**2)))))
 const rate=avg(data.map(r=>r.y))
 assert(rate>0&&rate<1)
 const w=[Math.log(rate/(1-rate)),...center.map(()=>0)],f={center,scale,w}
 const design=data.map(r=>({a:normalize(f,r.x),y:r.y}))
 for(let i=0;i<400;i++){
  const g=w.map(()=>0)
  for(const {a,y} of design){
   let z=0
   for(let j=0;j<w.length;j++)z+=w[j]*a[j]
   const d=1/(1+Math.exp(-z))-y
   for(let j=0;j<w.length;j++)g[j]+=d*a[j]
  }
  for(let j=0;j<w.length;j++)w[j]-=.28*(g[j]/data.length+(j?.01*w[j]:0))
 }
 assert(w.every(Number.isFinite))
 return f
}
const base=avg(train.map(r=>r.y)),fitTrain=fit(train)
function score(data){
 const pred=data.map(r=>probability(fitTrain,r.x))
 return {count:data.length,events:data.filter(r=>r.y).length,brier:avg(data.map((r,i)=>(r.y-pred[i])**2)),baseline:avg(data.map(r=>(r.y-base)**2))}
}
const testStats=score(test),peaks=train.filter(r=>r.x[2]>=Math.log(1.1))
const report={supplement:rows.filter(r=>r.additional).length,start,split,stop,source:'GeckoTerminal Solana pool OHLCV / hour',target:'Next six hourly lows touch 90% of the last close',sha256:createHash('sha256').update(bytes).digest('hex'),pools,candles,windows:rows.length,train:train.length,positive:train.filter(r=>r.y).length,strong:peaks.length,strongAll:pools.reduce((s,p)=>s+p.momentum,0),base,test:testStats,features:names,validationFit:fitTrain,fit:fit(rows)}
writeFileSync('src/downside-fit.json',JSON.stringify(report)+'\n')
console.log({candles,pools:pools.length,windows:rows.length,train:train.length,strong:report.strongAll,positive:report.positive,testStats})
console.log(pools.map(p=>[p.symbol,p.momentum,Math.round(100*p.change)]))
