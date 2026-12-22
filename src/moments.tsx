import {useEffect,useState} from 'react'
import type {Candle} from './market'
import type {Life} from '../worker/life'
import {chartURL,parseHistory} from './market'
import {risks,warnings,type Bar,type Fit,type Risk} from './fate'
import study from './fate-fit.json'

// The points GRIM puts on a chart. Tracking, death and recovery come from his
// records, the peak and the 80% drop from the candles, and warnings from his model.
export type Kind='track'|'peak'|'warn'|'critical'|'dead'|'back'
export type Moment={kind:Kind;at:number;p?:number}
export const fit=study.fit as unknown as Fit
export const words:Record<Kind,string>={track:'Tracking starts',peak:'Peak',warn:'GRIM’s warning',critical:'Down 80%',dead:'Dead',back:'Back from the dead'}
const paths:Record<Kind,string>={
 track:'M-5.500 0C-3-4.200 3-4.200 5.500 0 3 4.200-3 4.200-5.500 0ZM0-1.900A1.900 1.900 0 1 0 0 1.900 1.900 1.900 0 1 0 0-1.900Z',
 peak:'M-5.500 3.500-1.500-3.500 1-.300 2.500-2 5.500 3.500Z',
 warn:'M-1.200-5.200H1.200L.800 1.400H-.800ZM0 2.500A1.350 1.350 0 1 0 0 5.200 1.350 1.350 0 1 0 0 2.500Z',
 critical:'M-1.300-5H1.300V.300H4.500L0 5-4.500.300H-1.300Z',
 dead:'M-4.800-1C-4.800-6.600 4.800-6.600 4.800-1 4.800.900 3.900 1.700 2.900 2.200V4.600H-2.900V2.200C-3.900 1.700-4.800.900-4.800-1ZM-2-2A1.300 1.300 0 1 0-2 .600 1.300 1.300 0 1 0-2-2ZM2-2A1.300 1.300 0 1 0 2 .600 1.300 1.300 0 1 0 2-2Z',
 back:'M-1.300 5H1.300V-.300H4.500L0-5-4.500-.300H-1.300Z'
}
export const Glyph=({kind}:{kind:Kind})=><g className={'pin-'+kind}><circle r="10.500"/><path d={paths[kind]} fillRule="evenodd"/></g>

export function moments(rows:Candle[],life:Life|undefined,warned:Risk[]):Moment[]{
 const out:Moment[]=[],from=rows[0].at
 let top=0,topAt=0,fell=0
 for(const r of rows){
  if(r.h>top){top=r.h;topAt=r.at;fell=0}
  else if(!fell&&r.c<=top*.2)fell=r.at
 }
 out.push({kind:'peak',at:topAt})
 if(fell)out.push({kind:'critical',at:fell})
 // Keep the three warnings that mattered: the loudest ones, in order.
 for(const w of warned.slice().sort((a,b)=>b.p-a.p).slice(0,3))out.push({kind:'warn',at:w.at,p:w.p})
 if(life){
  out.push({kind:'track',at:life.start})
  if(life.death!=null)out.push({kind:'dead',at:life.death})
  if(life.revived!=null)out.push({kind:'back',at:life.revived})
 }
 return out.filter(m=>m.at>=from).sort((a,b)=>a.at-b.at)
}
type Pool={mint:string;pair:string;at:number;age:number|null;cap?:number}
export type Verdict={now:number|null;warned:Risk[]}
// His model reads 15-minute candles, whatever size the chart is showing.
export function useVerdict(pool:Pool){
 const [v,set]=useState<Verdict|null>(null),tick=Math.floor(pool.at/900000)
 useEffect(()=>{
  // Until the model has been trained and tested, he keeps his guesses to himself.
  if(!fit.trees.length||!pool.cap||pool.age===null)return
  const c=new AbortController(),signal=AbortSignal.any([c.signal,AbortSignal.timeout(15000)]),born=pool.at-pool.age
  const read=async(url:string,direct:boolean)=>{
   const r=await fetch(url,{signal,referrerPolicy:'no-referrer',credentials:direct?'omit':'same-origin'});if(!r.ok)throw Error()
   const d=await r.json();const rows:Candle[]=direct?parseHistory(d,pool.mint,Date.now()):d.candles;if(!rows?.length)throw Error();return rows
  }
  // Give the chart's own request a head start. The price source allows few at a time.
  const id=setTimeout(()=>{
   read(chartURL(pool.pair,1,0,'15m'),true).catch(()=>read('/api/chart?mint='+pool.mint+'&pair='+pool.pair+'&start='+Math.max(1,Math.floor(born))+'&at='+pool.at+'&frame=15m',false)).then(rows=>{
    const now=Math.floor(Date.now()/900000)*900,bars=rows.filter(r=>r.at/1000+900<=now).map(r=>[r.at/1000,r.o,r.h,r.l,r.c,r.v] as Bar)
    if(c.signal.aborted||!bars.length)return
    const seen=risks(fit,bars,pool.cap!/rows.at(-1)!.c,born/1000,now),last=seen.at(-1)
    set({now:last&&last.at>=(now-900)*1000?last.p:null,warned:warnings(fit,seen)})
   }).catch(()=>{})
  },900)
  return ()=>{clearTimeout(id);c.abort()}
 },[pool.pair,tick,!pool.cap])
 return v
}
