import {useEffect,useState,useMemo,useRef} from 'react'
import {Pause,Play,RotateCcw,Maximize2,Minimize2} from 'lucide-react'
import {chartURL,parseHistory,resolution,type Candle} from './market'
import {claudia,claudiaPool,claudiaStart} from './featured'
import archive from './claudia-4h.json'
import {Stamp} from './brand'
import './replay.css'
const money=(n:number)=>'$'+n.toLocaleString('en-US',{maximumSignificantDigits:5})
const day=(t:number)=>new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
export const stamp=(t:number)=>new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const saved=parseHistory({meta:{base:{address:claudia}},data:{attributes:{ohlcv_list:archive}}},claudia,Date.now())
const formatPct=(n:number)=>(n>=0?'+':'')+n.toLocaleString('en-US',{maximumFractionDigits:2})+'%'
type Pool={name:string;mint:string;pair:string;at:number;age:number|null;icon?:string}
type Tape={rows:Candle[];ms:number;label:string;stored:boolean}
const cached=new Map<string,{at:number;data:Tape}>()
async function load(pool:Pool,start:number,signal:AbortSignal):Promise<Tape>{
 const at=Date.now(),age=at-start
 const {ms,label}=resolution(age)
 const cache=cached.get(pool.pair)
 if(cache&&at-cache.at<55000)return cache.data
 const page=async(direct:boolean,before=0)=>{
  const url=direct?chartURL(pool.pair,age,before):'/api/chart?mint='+pool.mint+'&pair='+pool.pair+'&start='+start+'&at='+at+'&before='+before
  const r=await fetch(url,{signal,referrerPolicy:'no-referrer',credentials:direct?'omit':'same-origin'})
  if(!r.ok)throw Error()
  const data=await r.json()
  const rows:Candle[]=direct?parseHistory(data,pool.mint,Date.now()):data.candles
  if(!rows?.length)throw Error()
  return rows
 }
 const rows=new Map<number,Candle>()
 let before=0
 for(let i=0;i<5;i++){
  const batch=await Promise.any([page(true,before),page(false,before)]).catch(()=>[])
  if(!batch.length||before&&batch[0].at>=before)break
  for(const r of batch)rows.set(r.at,r)
  before=batch[0].at
  if(before<=start||batch.length<1000)break
 }
 if(!rows.size)throw Error()
 if(pool.pair===claudiaPool&&ms===14400000)for(const c of saved)if(!rows.has(c.at))rows.set(c.at,c)
 const data={rows:[...rows.values()].sort((a,b)=>a.at-b.at),ms,label,stored:false}
 if(cached.size>20)cached.delete(cached.keys().next().value!)
 cached.set(pool.pair,{at,data})
 return data
}
function TapePlayer({data:incoming,pool,start}:{data:Tape;pool:Pool;start:number}){

 const [pos,seek]=useState(1),[playing,play]=useState(false),[speed,rate]=useState(1),[wide,expand]=useState(false)
 // Hold the same candles across pauses, resizing and fresh quote arrivals.
 const [snapshot,hold]=useState<Tape|null>(null)
 const data=snapshot??incoming
 const {rows,ms,label,stored}=data
 const [hover,inspect]=useState<number|null>(null)
 const [width,size]=useState(650),surface=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const ro=new ResizeObserver(([e])=>size(Math.max(220,Math.round(e.contentRect.width))))
  ro.observe(surface.current!)
  return ()=>ro.disconnect()
 },[])
 useEffect(()=>{
  if(!wide)return
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')expand(false)}
  const prev=document.body.style.overflow
  document.body.style.overflow='hidden';addEventListener('keydown',key)
  return ()=>{removeEventListener('keydown',key);document.body.style.overflow=prev}
 },[wide])
 const duration=Math.max(9,Math.min(42,rows.length*.12))
 useEffect(()=>{
  if(!playing)return
  let frame=0,prev=performance.now()
  const tick=(now:number)=>{
   const step=Math.max(0,Math.min(60,now-prev))*speed/(duration*1000);prev=now
   if(!document.hidden)seek(v=>Math.min(1,v+step))
   frame=requestAnimationFrame(tick)
  }
  frame=requestAnimationFrame(tick)
  return ()=>cancelAnimationFrame(frame)
 },[playing,speed,duration])
 useEffect(()=>{if(pos===1){play(false);hold(null)}},[pos])
 const first=rows[0],last=rows.at(-1)!,begin=first.at,end=last.at
 const stride=Math.max(1,Math.ceil(((end-begin)/ms+1)/Math.max(40,width/5)))
 const visible=Math.floor((rows.length-1)*pos)
 const {bars,low,high,maxV}=useMemo(()=>{
  const buckets=new Map<number,Candle>()
  let low=Infinity,high=0,maxV=0
  for(let i=0;i<=visible;i++){
   const r=rows[i],j=Math.floor((r.at-begin)/(ms*stride)),b=buckets.get(j)
   if(b){b.c=r.c;b.h=Math.max(b.h,r.h);b.l=Math.min(b.l,r.l);b.v+=r.v}
   else buckets.set(j,{...r})
   low=Math.min(low,r.l);high=Math.max(high,r.h);maxV=Math.max(maxV,buckets.get(j)!.v)
  }
  return {bars:[...buckets],low,high,maxV}
 },[visible,rows,begin,ms,stride])
 const columns=Math.floor((end-begin)/(ms*stride))+1
 const height=wide?Math.max(300,Math.min(innerHeight*.53,670)):Math.max(210,Math.min(335,width*.41))
 const step=(width-16)/Math.max(10,columns),x=(j:number)=>8+(j+.5)*step
 const y=(v:number)=>14+(high-v)/(high-low||high*.01||1)*(height*.75-20)
 const [j,r]=hover===null?bars.at(-1)!:bars.reduce((a,b)=>Math.abs(x(a[0])-hover)<Math.abs(x(b[0])-hover)?a:b)
 const candles=useMemo(()=>bars.map(([n,p])=>{
 const a=x(n),w=Math.min(15,step*.7),color=p.c>=p.o?'#70deb1':'#ff693c',h=(height*.17)*p.v/(maxV||1)
 return <g key={n} fill={color} opacity={hover===null||n===j?1:.58} className="candle">
 <rect x={a-w/2} y={height-h-3} width={w} height={h} opacity=".46"/>
 <rect x={a-.6} y={y(p.h)} width="1.2" height={Math.max(1,y(p.l)-y(p.h))}/>
 <rect x={a-w/2} y={y(Math.max(p.c,p.o))} width={w} height={Math.max(1.6,Math.abs(y(p.c)-y(p.o)))} rx=".6"/>
 </g>}),[bars,width,height,step,hover===null,j])
 const pct=100*(r.c/first.o-1)
 const reset=()=>{hold(incoming);inspect(null);seek(0);play(true)}
 const toggle=()=>{inspect(null);if(pos>=1)reset();else play(!playing)}
 const covered=pool.age!==null&&begin<=start&&begin+ms>start
 return <div className={'tape'+(wide?' theatre':'')+(playing?' playing':'')} style={{'--glide':Math.min(175,Math.max(35,1000*duration/rows.length/speed))+'ms'} as React.CSSProperties}>
 <div className="tape-top"><div className="tape-brand"><Stamp c={pool}/><div><strong>${pool.name}</strong><small>{stride>1?parseInt(label)*stride+label.slice(-1):label} · USD</small></div></div>
 <div className="tape-quote"><strong>{money(r.c)}</strong><span className={pct<0?'hot':'mint'}>{formatPct(pct)}</span></div>
 <button onClick={()=>expand(!wide)} aria-label={wide?'Close expanded replay':'Expand replay'}>{wide?<Minimize2/>:<Maximize2/>}</button></div>
 <div className="tape-info"><span>{stamp(Math.max(start,hover===null?rows[visible].at:r.at))}</span><span>Vol {money(r.v)}</span></div>
 <div className="tape-surface" ref={surface}>
 <svg width="100%" height={height} viewBox={'0 0 '+width+' '+height} role="img" aria-label="Pool price candlesticks with volume" onPointerLeave={()=>inspect(null)} onPointerMove={e=>{if(!playing)inspect(e.clientX-e.currentTarget.getBoundingClientRect().left)}}>
 {[0,1,2,3,4].map(i=><path key={i} d={'M0 '+(14+i*(height*.75-20)/4)+'H'+width} stroke="#ffffff18" strokeDasharray="3 5"/>)}
 {candles}
 {(playing||hover!==null)&&<><g className="guide" stroke="#ffffff6b" strokeDasharray="3 5"><path style={{transform:'translateX('+x(j)+'px)'}} d={'M0 0V'+height}/><path style={{transform:'translateY('+y(r.c)+'px)'}} d={'M0 0H'+width}/></g><circle cx={x(j)} cy={y(r.c)} r="3" fill="#fff9df"/></>}
 </svg></div>
 <div className="tape-info"><span>{covered?'Pool launch · ':''}{day(covered?start:begin)}</span><span>{day(end)}</span></div>
 <div className="tape-controls">
 <button onClick={toggle} aria-label={playing?'Pause replay':'Play replay'}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}<span>{playing?'Pause':'Play'}</span></button>
 <button onClick={reset} aria-label="Restart replay"><RotateCcw/></button>
 <input type="range" aria-label="Replay position" min="0" max="1000" value={Math.round(pos*1000)} aria-valuetext={stamp(Math.max(start,rows[visible].at))} onChange={e=>{const v=+e.target.value/1000;hold(v===1?null:data);play(false);inspect(null);seek(v)}} style={{background:'linear-gradient(to right,#ff742d '+pos*100+'%,#393633 '+pos*100+'%)'}}/>
 <button onClick={()=>rate(speed===4?.5:speed*2)} aria-label={'Playback speed '+speed+' times'}>{speed}×</button>
 </div>
 <div className="tape-credit">{stored?'Saved · ':''}GeckoTerminal · {rows.length} candles · {label}{stride>1?' · grouped by '+stride:''}{!covered?' · partial history':''}</div>
 </div>
}
export function PoolChart({pool}:{pool:Pool}){
 const start=pool.age===null?1:pool.at-pool.age
 const [attempt,retry]=useState(0)
 const [data,set]=useState<Tape|null>(()=>pool.pair===claudiaPool?{rows:saved,ms:14400000,label:'4h',stored:true}:null)
 const [failed,fail]=useState(false)
 useEffect(()=>{
  const c=new AbortController()
  const signal=AbortSignal.any([c.signal,AbortSignal.timeout(17000)])
  const read=()=>load(pool,start,signal).then(v=>{if(!c.signal.aborted){set(v);fail(false)}}).catch(()=>{if(!c.signal.aborted)fail(true)})
  read()
  return ()=>c.abort()
 },[pool.pair,start,attempt,Math.floor(pool.at/60000)])
 return data?<TapePlayer pool={pool} data={data} start={start}/>:<div className="tape-message" role="status">{failed?<>Price candles unavailable. <button onClick={()=>{fail(false);retry(n=>n+1)}}>Retry</button></>:'Loading price history…'}</div>
}
export function ReplayLibrary(){
 const [at,set]=useState(Date.now)
 useEffect(()=>{const id=setInterval(()=>{if(!document.hidden)set(Date.now())},60000);return ()=>clearInterval(id)},[])
 return <div className="example-tape"><PoolChart pool={{name:'CLAUDIA',mint:claudia,pair:claudiaPool,age:at-claudiaStart,at}}/></div>
}
