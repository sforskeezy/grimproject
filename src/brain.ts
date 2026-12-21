export function rng(seed:number){
 return ()=>{ seed = Math.imul(1664525,seed)+1013904223|0; return (seed>>>0)/4294967296 }
}

export type Coin = {
 id:string; icon?:string; name:string; pair:string; mint:string; market:string; at:number
 buys:number; sells:number; volume:number; result:number; vals:number[]
}
export type Round=Coin & {guess:number; user:boolean|null}
export const batchSize=8
export const key='grim-market-2'
export const limit=512
type Traffic = {buys:number;sells:number}
type Pair = {info?:{imageUrl?:string};chainId:string;pairAddress:string;baseToken:{address:string;symbol:string};dexId:string;pairCreatedAt:number;txns:Record<string,Traffic>;volume:Record<string,number>}
const validKey=(s:string)=>typeof s==='string'&&/^[A-HJ-NP-Za-km-z1-9]{32,44}$/.test(s)
const validCount=(s:number)=>Number.isSafeInteger(s)&&s>=0
function norm(v:number,max:number){return Math.min(1,Math.log1p(v)/Math.log1p(max))*2-1}
function share(b:number,s:number){return (b-s)/(b+s+1)}
// Remove the held-out five minutes before constructing any model input.
// Only include pairs with an hour of history and coherent nested totals.
export function parsePairs(pairs:unknown,at:number){
 const out:Coin[]=[]
 if(!Array.isArray(pairs))return out
 for(const p of pairs as Pair[]){
  if(p?.chainId!=='solana'||!validKey(p.pairAddress)||!p.baseToken||!validKey(p.baseToken.address)||!p.txns||!p.volume||!Number.isFinite(p.pairCreatedAt)||p.pairCreatedAt>at-3600000||typeof p.dexId!=='string'||typeof p.baseToken.symbol!=='string')continue
  const windows=['m5','h1','h6','h24']
  if(windows.some(k=>!validCount(p.txns[k]?.buys)||!validCount(p.txns[k]?.sells)||!Number.isFinite(p.volume[k])||p.volume[k]<0))continue
  const ranges=windows.slice(1).map((k,i)=>{
   const from=windows[i]
   return [p.txns[k].buys-p.txns[from].buys,p.txns[k].sells-p.txns[from].sells,Math.round((p.volume[k]-p.volume[from])*100)/100]
  })
  if(ranges.flat().some(v=>v<0))continue
  const [buys,sells,volume]=ranges[0]
  if(buys+sells<3)continue
  const vals=ranges.flatMap(([b,s,v],i)=>[norm(b,[1200,5000,12000][i]),norm(s,[1200,5000,12000][i]),norm(v,[80000,400000,900000][i]),share(b,s)])
  vals.push(norm(volume/(buys+sells),300),share(buys+sells,(ranges[1][0]+ranges[1][1])*55/300))
  const name=p.baseToken.symbol.replace(/[^a-z0-9_.-]/gi,'').slice(0,12).toUpperCase()||p.baseToken.address.slice(0,6)
  const icon=p.info?.imageUrl?.match?.(/^https:\/\/cdn\.dexscreener\.com\/cms\/images\/([\w-]{6,80})(?:\?|$)/)?.[1]
  out.push({icon,id:p.pairAddress+'-'+at,at,pair:p.pairAddress,name,market:p.dexId,mint:p.baseToken.address,buys,sells,volume,result:p.txns.m5.buys,vals})
 }
 return out
}
export function eligible(rows:Coin[],log:Round[]){
 const chosen=new Set<string>()
 return rows.filter(c=>{
  if(chosen.has(c.mint)||log.some(r=>r.mint===c.mint&&c.at-r.at<3600000))return false
  chosen.add(c.mint);return true
 }).slice(0,Math.min(batchSize,limit-log.length))
}
export async function loadMarket(signal:AbortSignal,knownMints:string[]=[]){
 const get=async(path:string)=>{
  const res=await fetch('https://api.dexscreener.com/'+path,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Feed unavailable')
  return res.json()
 }
 const feeds=await Promise.allSettled([get('token-profiles/latest/v1'),get('token-boosts/latest/v1')])
 const groups=feeds.map(r=>r.status==='fulfilled'&&Array.isArray(r.value)?r.value.filter(x=>x?.chainId==='solana'&&validKey(x.tokenAddress)).map(x=>x.tokenAddress as string):[])
 const discovered=Array.from({length:30},(_,i)=>groups.flatMap(g=>g.slice(i,i+1))).flat()
 const mints=[...new Set(discovered.length?discovered:knownMints.filter(validKey))].slice(0,30)
 if(!mints.length)throw Error('Profiles unavailable')
 // A previous batch supplies only addresses if discovery is down. All readings must be fresh.
 const read=(pairs:unknown)=>parsePairs(pairs,Date.now()).filter(x=>mints.includes(x.mint))
 const ids=mints.join(',')
 let rows=read(await get('tokens/v1/solana/'+ids).catch(()=>null))
 if(!rows.length&&!signal.aborted)rows=read((await get('latest/dex/tokens/'+ids))?.pairs)
 if(!rows.length)throw Error('No complete windows')
 return rows.sort((a,b)=>mints.indexOf(a.mint)-mints.indexOf(b.mint))
}
export function fresh(){
 const r=rng(1789)
 return Float32Array.from({length:256},(_,i)=>i<240?(r()-.5)*.7:0)
}
// 14 inputs × 16 units + 16 biases + 16 output coefficients = 256 float32 values.
export function predict(w:Float32Array,x:number[]){
 let score=0
 const h=Array.from({length:16},(_,i)=>{
  const a=Math.tanh(x.reduce((s,v,j)=>s+w[15*i+j]*v,w[15*i+14]))
  score+=w[240+i]*a
  return a
 })
 return {p:1/(1+Math.exp(-score)),h}
}
export function learn(w:Float32Array,coin:Coin){
 const {p,h}=predict(w,coin.vals)
 const next=w.slice()
 const d=.085*(Number(coin.result<10)-p)
 for(let i=0;i<16;i++){
  const g=d*w[240+i]*(1-h[i]*h[i])
  for(let j=0;j<14;j++)next[15*i+j]+=g*coin.vals[j]
  next[15*i+14]+=g
  next[240+i]+=d*h[i]
 }
 return {w:next,p}
}

export type Session={w:Float32Array;log:Round[]}
export function empty():Session{return {w:fresh(),log:[]}}
export function grade(s:Session,coin:Coin,user:boolean|null):Session{
 if(!coin||s.log.length>=limit||s.log.some(r=>r.id===coin.id))return s
 const {w,p}=learn(s.w,coin)
 return {w,log:[...s.log,{...coin,user,guess:p}]}
}
export function restore(raw:string|null):Session{
 try{
 const saved=JSON.parse(raw||'[]')
 if(!Array.isArray(saved)||saved.length>limit)return empty()
 const s=empty()
 for(const c of saved){
  if(c.id!==c.pair+'-'+c.at||s.log.some(r=>r.id===c.id)||(c.user!==null&&typeof c.user!=='boolean')||c.volume<0||c.buys+c.sells<3||!validKey(c.pair)||!validKey(c.mint)||!validCount(c.at)||typeof c.market!=='string'||typeof c.name!=='string'||!validCount(c.result)||!validCount(c.buys)||!validCount(c.sells)||!Number.isFinite(c.volume)||!Array.isArray(c.vals)||c.vals.length!==14||!c.vals.every((v:number)=>Number.isFinite(v)&&Math.abs(v)<=1))return empty()
  const {w,p}=learn(s.w,c)
  s.w=w;s.log.push({...c,guess:p})
 }
 return s
 }catch{return empty()}
}
export const percent=(v:number)=>((v<.5&&v>=.495)?Math.min(49.99,+(v*100).toFixed(2)):Math.round(v*100))+'%'
export const verdict=(q:boolean)=>q?'Quiet':'Active'
export function score(log:Round[],human=false){
 const a=human?log.filter(r=>r.user!==null):log
 return a.length?percent(a.filter(r=>(human?r.user:r.guess>=.5)===(r.result<10)).length/a.length):'—'
}
