// A month of daily closes for the study's Solana pools, and what they show.
export type Coin={symbol:string;mint:string;pair:string;open:number;closes:number[]}
export type Month={first:number;coins:Coin[]}
export const span=30,daySec=86400
type Row=number[]
const median=(a:number[])=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2}

// Rows are [seconds, open, high, low, close, volume], any interval up to a day.
// A day without trades keeps the previous close. A coin that joined more than
// three days late has no comparable month and is left out.
export function daily(rows:Row[],first:number):Pick<Coin,'open'|'closes'>|null{
 const days=new Map<number,{open:number;close:number;at:number;from:number}>()
 for(const r of rows){
  if(!Array.isArray(r)||r.length<5||!r.slice(0,5).every(Number.isFinite)||r[1]<=0||r[4]<=0)continue
  const n=Math.floor((r[0]-first)/daySec),d=days.get(n)
  if(n<0||n>=span)continue
  if(!d)days.set(n,{open:r[1],close:r[4],at:r[0],from:r[0]})
  else{if(r[0]>d.at){d.at=r[0];d.close=r[4]}if(r[0]<d.from){d.from=r[0];d.open=r[1]}}
 }
 const start=Math.min(...days.keys())
 if(days.size<span/2||start>3)return null
 const open=days.get(start)!.open,closes:number[]=[]
 for(let n=0;n<span;n++)closes.push(days.get(n)?.close??closes.at(-1)??open)
 return {open,closes}
}
export function drawdown({open,closes}:Pick<Coin,'open'|'closes'>){
 let peak=open,worst=0
 for(const c of closes){peak=Math.max(peak,c);worst=Math.min(worst,c/peak-1)}
 return worst
}
export function trends({first,coins}:Month){
 const rows=coins.map(c=>({...c,change:c.closes[span-1]/c.open-1,drop:drawdown(c),moves:c.closes.map((v,i)=>v/(i?c.closes[i-1]:c.open)-1)})).sort((a,b)=>b.change-a.change)
 const line=Array.from({length:span},(_,i)=>median(rows.map(c=>c.closes[i]/c.open-1)))
 const market=Array.from({length:span},(_,i)=>median(rows.map(c=>c.moves[i])))
 // What the next day looked like after a big move, pooled over every coin.
 const after=(hit:(m:number)=>boolean)=>{
  const next=rows.flatMap(c=>c.moves.slice(0,-1).flatMap((m,i)=>hit(m)?[c.moves[i+1]]:[]))
  return {count:next.length,up:next.filter(m=>m>0).length,typical:next.length?median(next):0}
 }
 const best=market.indexOf(Math.max(...market)),worst=market.indexOf(Math.min(...market)),at=(i:number)=>(first+i*daySec)*1000
 return {rows,line,change:median(rows.map(c=>c.change)),up:rows.filter(c=>c.change>0).length,drop:median(rows.map(c=>c.drop)),
  green:market.filter(m=>m>0).length,best:{at:at(best),move:market[best]},worst:{at:at(worst),move:market[worst]},
  dip:after(m=>m<=-.1),pump:after(m=>m>=.1)}
}
