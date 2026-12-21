import {useEffect,useState} from 'react'
import {parse,type Sample,validMint} from '../worker/life'

type Reading={sample?:Sample;failedAt:number;high:number}
const interval=5000
export async function publicQuotes(ids:string[],signal:AbortSignal){
  if(!ids.length||!ids.every(validMint))throw Error()
 // Only public mint addresses go to the public feed. Server fallback also
 // handles browsers where direct requests to DEX Screener are unavailable.

  const r=await fetch('https://api.dexscreener.com/tokens/v1/solana/'+ids.join(','),{
   credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(5500)])
  })
  if(!r.ok)throw Error()
  const values=parse(await r.json(),ids,Date.now())
  if(!values.size)throw Error()
  return values
}
async function read(ids:string[],signal:AbortSignal){
 try{return await publicQuotes(ids,signal)}catch{
  if(signal.aborted)throw Error()
  const r=await fetch('/api/scan?prices='+ids.join(','),{method:'POST',headers:{'X-Grim-Task':'watch'},signal})
  if(!r.ok)throw Error()
  const rows:Sample[]=(await r.json()).quotes
  return new Map(rows.map(s=>[s.mint,s]))
 }
}

export function usePrices(current:string|undefined,board:string[]){
 const [readings,set]=useState(new Map<string,Reading>())
 const list=[...new Set([current,...board].filter(validMint))].sort().join(',')
 useEffect(()=>{
  if(!list){set(new Map());return}
  const ids=list.split(',')
  let failures=0,timer=0,request:AbortController|undefined,disposed=false
  async function poll(){
   if(disposed||document.hidden||request)return
   const started=performance.now()
   const ctrl=new AbortController()
   request=ctrl
   const values=await read(ids,AbortSignal.any([ctrl.signal,AbortSignal.timeout(8500)])).catch(()=>new Map<string,Sample>())
   if(ctrl.signal.aborted||disposed)return
   request=undefined
   set(prev=>{
    const next=new Map<string,Reading>()
    for(const id of ids){
     const sample=values.get(id),old=prev.get(id)
     if(sample)next.set(id,{sample,high:Math.max(sample.cap,old?.high??0),failedAt:0})
     else next.set(id,{...old,high:old?.high??0,failedAt:Date.now()})
    }
    return next
   })
   failures=values.size?0:Math.min(3,failures+1)
   timer=window.setTimeout(poll,Math.max(500,interval*2**failures-(performance.now()-started)))
  }
  const suspend=()=>{clearTimeout(timer);request?.abort();request=undefined}
  const resume=()=>{suspend();if(!document.hidden)poll()}
  poll()
  document.addEventListener('visibilitychange',resume)
  window.addEventListener('online',resume)
  return ()=>{disposed=true;suspend();document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume)}
 },[list])
 return readings
}
