import saved from '../src/month.json'
import {daily,daySec,span,type Coin} from '../src/trend'
import type {Store} from './watch'
// The same pools as the saved study, moved forward to yesterday. GeckoTerminal
// allows few requests a minute and the replay chart needs them, so each call
// brings at most two pools up to date. A pool needs one refresh per UTC day.
const batch=2,retry=600000
const json=(v:unknown)=>Response.json(v,{headers:{'Cache-Control':'private, no-store'}})
type Row={mint:string;checked:number;through:number;candles:string}
async function refresh(db:Store,rows:Row[],today:number){
 const now=Date.now(),known=new Map(rows.map(r=>[r.mint,r]))
 const due=saved.coins.filter(c=>{const r=known.get(c.mint);return !r||r.through<today&&now-r.checked>retry}).slice(0,batch)
 await Promise.all(due.map(async({mint,pair})=>{
  // Claim it first, so visitors arriving together don't repeat the request.
  const claim=await db.prepare("INSERT INTO months(mint,checked,through,candles) VALUES(?,?,0,'[]') ON CONFLICT(mint) DO UPDATE SET checked=excluded.checked WHERE months.checked<?").bind(mint,now,now-retry).run()
  if(!claim.meta.changes)return
  try{
   const r=await fetch('https://api.geckoterminal.com/api/v2/networks/solana/pools/'+pair+'/ohlcv/day?aggregate=1&limit='+(span+2),{signal:AbortSignal.timeout(8000),credentials:'omit'})
   if(!r.ok)return
   const raw=await r.json() as any,list=raw?.data?.attributes?.ohlcv_list
   if(raw?.meta?.base?.address!==mint||!Array.isArray(list))return
   const candles=list.filter((a:unknown)=>Array.isArray(a)&&a.length>=5&&a.slice(0,5).every(Number.isFinite)&&a[0]<today)
   if(candles.length)await db.prepare('UPDATE months SET through=?,candles=? WHERE mint=?').bind(today,JSON.stringify(candles),mint).run()
  }catch{}
 }))
 return due.length
}
const read=async(db:Store):Promise<Row[]>=>(await db.prepare('SELECT mint,checked,through,candles FROM months WHERE checked>?').bind(0).all()).results
export async function month(db:Store){
 try{
  const today=Math.floor(Date.now()/1000/daySec)*daySec
  let rows=await read(db)
  if(await refresh(db,rows,today))rows=await read(db)
  // Use the newest month that most pools cover in full. Never fill in days nobody fetched.
  const need=Math.ceil(saved.coins.length*.75)
  for(const end of [...new Set(rows.map(r=>r.through))].sort((a,b)=>b-a)){
   const first=end-span*daySec
   if(first<=saved.first)break
   const coins:Coin[]=[]
   for(const {symbol,mint,pair} of saved.coins){
    const row=rows.find(r=>r.mint===mint&&r.through>=end),d=row&&daily(JSON.parse(row.candles),first)
    if(d)coins.push({symbol,mint,pair,...d})
   }
   if(coins.length>=need)return json({first,coins,live:true})
  }
 }catch(e){console.warn('Monthly view',e instanceof Error?e.message:'unavailable')}
 return json({...saved,live:false})
}
