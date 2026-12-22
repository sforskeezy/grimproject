import {useEffect,useMemo,useRef,useState} from 'react'
import saved from './month.json'
import study from './downside-fit.json'
import {trends,span,type Month as Data} from './trend'

// The saved month shows at once. The refreshed one replaces it when it arrives.
function useMonth(){
 const [data,set]=useState<Data&{live:boolean}>({...saved,live:false}),host=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const c=new AbortController()
  let timer=0
  const io=new IntersectionObserver(([e])=>{
   if(!e.isIntersecting)return
   io.disconnect()
   // Each call moves two coins forward, so keep asking until the month is current.
   const ask=()=>fetch('/api/month',{signal:c.signal}).then(r=>r.ok?r.json():null).then(v=>{
    if(v?.live&&Number.isSafeInteger(v.first)&&v.coins?.length&&v.coins.every((c:any)=>c.open>0&&c.closes?.length===span&&c.closes.every((x:number)=>x>0)))set(v)
   }).catch(()=>{})
   ask();timer=window.setInterval(()=>{if(!document.hidden)ask()},60000)
  },{rootMargin:'600px'})
  io.observe(host.current!)
  return ()=>{io.disconnect();clearInterval(timer);c.abort()}
 },[])
 return {data,host}
}
// The median coin against its price a month ago, and how often coins drop.
export function Asides(){
 const {data,host}=useMonth(),t=useMemo(()=>trends(data),[data]),n=Math.round(Math.abs(t.change)*100)
 const top=Math.max(.04,...t.line),low=Math.min(-.04,...t.line),y=(v:number)=>2+(top-v)/(top-low)*26
 return <div className="asides" ref={host}>
 <p><svg viewBox="0 0 104 30" aria-hidden><path d={'M0 '+y(0)+t.line.map((v,i)=>'L'+((i+1)/span*104).toFixed(1)+' '+y(v).toFixed(1)).join('')} fill="none" stroke="#ff6a1f" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/></svg>
 <span>The typical coin is <b>{n?(t.change<0?'down ':'up ')+n+'%':'flat'}</b> this month.</span></p>
 <p><span>About <b>1 in {Math.round(1/study.base)}</b> coins drop 10% within six hours.</span><a href="/docs#proof">How he knows ↗</a></p>
 </div>
}

export type Pull={name:string;value:number}
export function Pulls({rows,less,more}:{rows:Pull[];less:string;more:string}){
 const max=Math.max(...rows.map(r=>Math.abs(r.value)))||1
 return <div className="pulls"><div className="pulls-key"><span>← {less}</span><span>{more} →</span></div>
 <ul>{rows.map((r,i)=><li key={r.name} style={{'--i':i} as React.CSSProperties}><span>{r.name}</span><i aria-hidden><i className={r.value<0?'less':''} style={{width:50*Math.abs(r.value)/max+'%'}}/></i><em>{r.value<0?less:more}</em></li>)}</ul></div>
}
