// Turns every coin's candles into training moments: what GRIM could see at that minute,
// and what happened afterwards. Inputs come from src/fate.ts, the same code the site runs.
import {readFileSync,readdirSync,writeFileSync,existsSync} from 'node:fs'
import {history,probability} from '../src/downside.ts'
import {fill,sights,alive,step,names} from '../src/fate.ts'
const old=JSON.parse(readFileSync('src/downside-fit.json')).fit
const root='.harvest/',day=96,more=['creator holds','creator has sold','launched on pump.fun']
const causes=new Map(existsSync(root+'causes.json')?JSON.parse(readFileSync(root+'causes.json')).map(r=>[r.mint,r]):[])
const X=[],meta=[],coins=[]
// Coins picked because people still trade them may teach, but never tune or test: see train.py.
const drawn=readdirSync(root+'jup').filter(f=>f.endsWith('.json')).sort(),own1=new Set(drawn)
const extra=existsSync(root+'jup-picked')?readdirSync(root+'jup-picked').filter(f=>f.endsWith('.json')&&!own1.has(f)).sort():[]
for(const [f,picked] of [...drawn.map(f=>[f,0]),...extra.map(f=>[f,1])]){
 const r=JSON.parse(readFileSync(root+(picked?'jup-picked/':'jup/')+f)),cut=r.bars.length>=999
 const b=fill(r.bars,cut?undefined:r.asked);if(b.length<40)continue
 const x=sights(b,r.supply,r.born),c=causes.get(r.id),file=root+(picked?'evidence-picked/':'evidence/')+f,e=existsSync(file)?JSON.parse(readFileSync(file)):null
 const own=e?.devState==='whole'?e.devTrades:null,k=coins.length;let held=0,bought=0,p=0,used=0
 for(let i=0;i<b.length;i++){
  const end=b[i][0]+step
  while(own&&p<own.length&&own[p][0]<end){held+=own[p][2]*own[p][4];if(own[p][2]>0)bought+=own[p][4];p++}
  if(end%(2*step)||!x[i]||!alive(x[i]))continue
  const now=b[i][4],low=n=>{let l=Infinity;for(let j=i+1;j<=i+n;j++)l=Math.min(l,b[j][4]);return l}
  // Lost half within 1, 6, 24 hours. -1 when the record ends before the answer is known.
  const lost=n=>{const m=Math.min(n,b.length-1-i);return m>0&&low(m)<=now*.5?1:m===n?0:-1}
  // Dead within three days: down 75% and still down by half a day later.
  let die=-1,when=0
  for(let j=i+1;j<=i+3*day&&j<b.length;j++)if(b[j][4]<=now*.25){
   if(j+day<=b.length){let top=0;for(let q=j;q<j+day;q++)top=Math.max(top,b[q][4]);if(top<now*.5){die=1;when=b[j][0]}}
   else die=-2
   if(die!==-1)break
  }
  if(die===-1&&i+4*day<b.length)die=0
  if(die===-2)die=-1
  // The cause belongs to this death only if the examined collapse is the one that happened.
  const same=die===1&&c?.cause&&c.end>b[i][0]&&c.peak<=when&&Math.abs(c.end-when)<=day*step
  // The same moment put to the older six-hour model: will the price touch 10% lower?
  let p0=-1,y10=-1
  if(end%3600===0&&i>=95&&i+24<b.length){
   const h=[];for(let q=i-95;q<=i;q+=4){const g=b.slice(q,q+4);h.push([g[0][0],g[0][1],Math.max(...g.map(z=>z[2])),Math.min(...g.map(z=>z[3])),g[3][4],g.reduce((n,z)=>n+z[5],0)])}
   const f=history(h);if(f){p0=probability(old,f);y10=+b.slice(i+1,i+25).some(z=>z[3]<=now*.9)}
  }
  X.push(...x[i],own?Math.max(0,held/r.supply):-1,own&&bought?Math.min(1,Math.max(0,1-held/bought)):-1,e?+(e.pad==='pump.fun'):-1)
  meta.push([k,b[i][0],lost(4),lost(24),lost(96),die,die===1?(when-b[i][0])/3600:-1,same?c.cause:die===1?'unknown':'',p0,y10]);used++
 }
 if(used)coins.push([r.id,r.symbol,r.born,r.thin?4:1,picked])
}
writeFileSync(root+'moments.bin',new Uint8Array(Float32Array.from(X).buffer))
writeFileSync(root+'moments.json',JSON.stringify({names:[...names,...more],coins,meta}))
const rate=i=>{const v=meta.filter(m=>m[i]>=0);return v.length+' known, '+(100*v.filter(m=>m[i]===1).length/v.length).toFixed(1)+'%'}
console.log(coins.length,'coins',meta.length,'moments | half lost in 1h:',rate(2),'| 6h:',rate(3),'| 24h:',rate(4),'| dead in 3 days:',rate(5))
const n={};for(const m of meta)if(m[7])n[m[7]]=(n[m[7]]??0)+1;console.log(n)
