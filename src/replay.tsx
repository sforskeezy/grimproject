import {useEffect,useState,useMemo,useRef} from 'react'
import {Pause,Play,Maximize2,Minimize2,Plus,Minus} from 'lucide-react'
import {chartURL,frames,parseHistory,resolution,type Candle,type Frame} from './market'
import {claudia,claudiaPool,claudiaStart} from './featured'
import archive from './claudia-4h.json'
import {Stamp} from './brand'
import {Glyph,moments,useVerdict,words,type Moment,type Verdict} from './moments'
import type {Life} from '../worker/life'
import './replay.css'
// Tiny prices use the usual shorthand: a small 4 after "0.0" means four zeros.
function Price({n}:{n:number}){
 const zeros=n>0&&n<.001?-Math.floor(Math.log10(n))-1:0
 if(zeros<3)return <>{'$'+n.toLocaleString('en-US',{maximumSignificantDigits:n>=1000?6:4})}</>
 return <span className="tiny" aria-label={'$'+n.toFixed(zeros+4)}>$0.0<sub>{zeros}</sub>{n.toExponential(3).split('e')[0].replace('.','').replace(/0+$/,'')}</span>
}
const compact=(n:number)=>'$'+n.toLocaleString('en-US',{notation:'compact',maximumFractionDigits:1})
const day=(t:number)=>new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
const since=(t:number)=>Date.now()-t<86400000?new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):day(t)
export const stamp=(t:number)=>new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const saved=parseHistory({meta:{base:{address:claudia}},data:{attributes:{ohlcv_list:archive}}},claudia,Date.now())
const formatPct=(n:number)=>(n>=0?'+':'')+n.toLocaleString('en-US',{maximumFractionDigits:Math.abs(n)>=100?0:1})+'%'
type Pool={name:string;mint:string;pair:string;at:number;age:number|null;icon?:string;cap?:number}
type Tape={rows:Candle[];ms:number;label:string;stored:boolean;frame:Frame|null}
const cached=new Map<string,{at:number;data:Tape}>()
async function load(pool:Pool,start:number,frame:Frame|null,signal:AbortSignal):Promise<Tape>{
 const at=Date.now(),age=at-start,key=pool.pair+(frame??'')
 const {ms,label}=frame?{ms:frames[frame][2],label:frame}:resolution(age)
 const cache=cached.get(key)
 if(cache&&at-cache.at<55000)return cache.data
 const page=async(direct:boolean,before=0)=>{
  const url=direct?chartURL(pool.pair,age,before,frame??undefined):'/api/chart?mint='+pool.mint+'&pair='+pool.pair+'&start='+start+'&at='+at+'&before='+before+(frame?'&frame='+frame:'')
  const r=await fetch(url,{signal,referrerPolicy:'no-referrer',credentials:direct?'omit':'same-origin'})
  if(!r.ok)throw Error()
  const data=await r.json()
  const rows:Candle[]=direct?parseHistory(data,pool.mint,Date.now()):data.candles
  if(!rows?.length)throw Error()
  return rows
 }
 const rows=new Map<number,Candle>()
 let before=0
 // A picked size loads its latest thousand candles. The full view pages back to launch.
 for(let i=0;i<(frame?1:5);i++){
  const batch=await page(true,before).catch(()=>page(false,before)).catch(()=>[])
  if(!batch.length||before&&batch[0].at>=before)break
  for(const r of batch)rows.set(r.at,r)
  before=batch[0].at
  if(before<=start||batch.length<1000)break
 }
 if(!rows.size)throw Error()
 if(!frame&&pool.pair===claudiaPool&&ms===14400000)for(const c of saved)if(!rows.has(c.at))rows.set(c.at,c)
 const data={rows:[...rows.values()].sort((a,b)=>a.at-b.at),ms,label,stored:false,frame}
 if(cached.size>20)cached.delete(cached.keys().next().value!)
 cached.set(key,{at,data})
 return data
}
type View={span:number;end:number|null}
const sizes=(Object.keys(frames) as Frame[]).filter(f=>f!=='15m')
function TapePlayer({data:incoming,pool,start,frame,choose,note,life,verdict}:{life?:Life;verdict:Verdict|null;data:Tape;pool:Pool;start:number;frame:Frame|null;choose:(f:Frame|null)=>void;note:string}){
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
  const press=(e:KeyboardEvent)=>{if(e.key==='Escape')expand(false)}
  const prev=document.body.style.overflow
  document.body.style.overflow='hidden';addEventListener('keydown',press)
  return ()=>{removeEventListener('keydown',press);document.body.style.overflow=prev}
 },[wide])
 const first=rows[0],last=rows.at(-1)!,begin=first.at,end=last.at
 // The full view keeps real time on the axis, so a silent stretch shows as a gap.
 // A picked candle size skips empty intervals, or a quiet coin would be all gap.
 const slot=(i:number)=>data.frame?i:Math.round((rows[i].at-begin)/ms)
 const total=slot(rows.length-1)+1,roomy=Math.floor(width/11),all=Math.max(total,roomy)
 // null is the starting view: everything, or the latest stretch of a picked size.
 const [view,look]=useState<View|null>(null)
 const span=Math.min(all,Math.max(12,view?.span??(data.frame?Math.floor(width/7):all)))
 const head=Math.floor((rows.length-1)*pos),far=Math.max(0,total-span)
 // While a zoomed replay runs, the window follows the newest candle.
 const left=span>=all?0:playing||pos<1?Math.min(far,Math.max(0,slot(head)-span*.86)):Math.min(far,Math.max(0,(view?.end??total)-span))
 const zoomed=span<all
 const zoom=(factor:number,anchor=1)=>{
  const next=Math.min(all,Math.max(12,span*factor))
  if(next>=all){look({span:all,end:null});return}
  const from=Math.min(total-next,Math.max(0,left+anchor*(span-next)))
  look({span:next,end:from+next>=total-.5?null:from+next})
 }
 const pan=(columns:number)=>{
  if(!zoomed||playing)return
  const to=Math.min(total,Math.max(span,left+span+columns))
  look({span,end:to>=total-.5?null:to})
 }
 const stride=Math.max(1,Math.ceil(span/Math.max(40,width/5)))
 const {bars,low,high,maxV,opening}=useMemo(()=>{
  const buckets=new Map<number,Candle>()
  let low=Infinity,high=0,maxV=0,opening:Candle|null=null
  for(let i=0;i<=head;i++){
   const at=slot(i)
   if(at<Math.floor(left/stride)*stride||at>left+span)continue
   const r=rows[i],j=Math.floor(at/stride),b=buckets.get(j)
   opening??=r
   if(b){b.c=r.c;b.h=Math.max(b.h,r.h);b.l=Math.min(b.l,r.l);b.v+=r.v}
   else buckets.set(j,{...r})
   low=Math.min(low,r.l);high=Math.max(high,r.h);maxV=Math.max(maxV,buckets.get(j)!.v)
  }
  // A window over a silent stretch has no candles. Hold the last known price.
  if(!buckets.size){const r=rows[head];buckets.set(Math.floor(slot(head)/stride),{...r});low=r.l;high=r.h;maxV=r.v}
  return {bars:[...buckets],low,high,maxV,opening:opening??rows[head]}
 },[head,rows,data.frame,ms,stride,left,span])
 // A coin that is minutes old only has a few candles. Give the time axis a
 // minimum length and the price axis headroom, so they keep a normal shape.
 const height=wide?Math.max(280,Math.min(innerHeight*.9-215,width*1.35)):Math.max(230,Math.min(350,width*.46))
 const unit=(width-16)/span,step=unit*stride,x=(j:number)=>8+((j+.5)*stride-left)*unit
 const room=Math.max(high-low,high*.06)*(1+1.1*Math.max(0,1-bars.length/28)),middle=(high+low)/2
 const top=Math.max(high,middle+room/2),bottom=top-room
 const y=(v:number)=>16+(top-v)/room*(height*.8-26)
 const [j,r]=hover===null?bars.at(-1)!:bars.reduce((a,b)=>Math.abs(x(a[0])-hover)<Math.abs(x(b[0])-hover)?a:b)
 const candles=useMemo(()=>bars.map(([n,p])=>{
 const a=x(n),w=Math.max(1.4,Math.min(zoomed?16:wide?12:8,step*.66)),color=p.c>=p.o?'#70deb1':'#ff693c',h=(height*.13)*p.v/(maxV||1)
 return <g key={n} fill={color} opacity={hover===null||n===j?1:.58} className="candle">
 <rect x={a-w/2} y={height-h-3} width={w} height={h} opacity=".46"/>
 <rect x={a-.6} y={y(p.h)} width="1.2" height={Math.max(1,y(p.l)-y(p.h))}/>
 <rect x={a-w/2} y={y(Math.max(p.c,p.o))} width={w} height={Math.max(1.6,Math.abs(y(p.c)-y(p.o)))} rx=".6"/>
 </g>}),[bars,width,height,step,left,top,bottom,wide,zoomed,hover===null,j])
 // The points GRIM marks. Each one sits on the candle it happened in.
 const marks=useMemo(()=>moments(rows,life,verdict?.warned??[]),[rows,life?.start,life?.death,life?.revived,verdict])
 const pins=useMemo(()=>{
  const taken:number[][]=[]
  return marks.flatMap(m=>{
   let i=0,b=rows.length-1
   while(i<b){const k=Math.ceil((i+b)/2);if(rows[k].at<=m.at)i=k;else b=k-1}
   const n=Math.floor(slot(i)/stride),bar=bars.find(v=>v[0]===n)
   if(i>head||!bar)return []
   const px=Math.min(width-13,Math.max(13,x(n)))
   let py=Math.max(13,y(bar[1].h)-19)
   // Neighbors stack instead of covering each other.
   while(taken.some(([a,c])=>Math.abs(a-px)<22&&Math.abs(c-py)<23))py=py>36?py-23:py+46
   taken.push([px,py]);return [{...m,px,py,tip:y(bar[1].h)}]
  })
 },[marks,bars,head,width,height,left,top,bottom,unit])
 const [pin,point]=useState<string|null>(null),key=(m:Moment)=>m.kind+m.at
 // Center the window on a moment picked from the key.
 const show=(m:Moment)=>{
  play(false);hold(null);seek(1);point(key(m));setTimeout(()=>point(p=>p===key(m)?null:p),3200)
  let i=0;while(i<rows.length-1&&rows[i+1].at<=m.at)i++
  if(zoomed){const end=Math.min(total,Math.max(span,slot(i)+span/2));look({span,end:end>=total-.5?null:end})}
 }
 // Replay what is on screen: start at the left edge of the window.
 const opened=useRef(0),pace=(n:number)=>Math.max(Math.min(9,n*.6),Math.min(42,n*.12))/n
 const perRow=pace(Math.max(1,rows.length-1-opened.current))
 useEffect(()=>{
  if(!playing)return
  let id=0,prev=performance.now()
  const tick=(now:number)=>{
   const gain=Math.max(0,Math.min(60,now-prev))*speed/(1000*perRow*Math.max(1,rows.length-1));prev=now
   if(!document.hidden)seek(v=>Math.min(1,v+gain))
   id=requestAnimationFrame(tick)
  }
  id=requestAnimationFrame(tick)
  return ()=>cancelAnimationFrame(id)
 },[playing,speed,perRow,rows.length])
 useEffect(()=>{if(pos===1){play(false);hold(null)}},[pos])
 const toggle=()=>{
  inspect(null)
  if(pos<1){play(!playing);return}
  let from=0
  while(from<rows.length-2&&slot(from)<left)from++
  opened.current=from;hold(incoming);seek(from/(rows.length-1));play(true)
 }
 const pick=(f:Frame|null)=>{play(false);hold(null);seek(1);inspect(null);look(null);opened.current=0;choose(f)}
 // Drag or swipe sideways to move, pinch to zoom. A trackpad pinch arrives as a
 // wheel event with ctrlKey. Plain scrolling stays with the page unless expanded.
 const live=useRef({zoom,pan,unit,wide});live.current={zoom,pan,unit,wide}
 useEffect(()=>{
  const el=surface.current!
  const wheel=(e:WheelEvent)=>{
   const v=live.current,box=el.getBoundingClientRect()
   if(e.ctrlKey||e.metaKey||v.wide&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){
    e.preventDefault();v.zoom(Math.exp(Math.max(-60,Math.min(60,e.deltaY))*(e.ctrlKey?.012:.004)),(e.clientX-box.left)/box.width)
   }else if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){e.preventDefault();v.pan(e.deltaX/v.unit)}
  }
  el.addEventListener('wheel',wheel,{passive:false})
  return ()=>el.removeEventListener('wheel',wheel)
 },[])
 const fingers=useRef(new Map<number,number>())
 const down=(e:React.PointerEvent)=>{if(e.button)return;fingers.current.set(e.pointerId,e.clientX);if(zoomed||fingers.current.size>1)e.currentTarget.setPointerCapture(e.pointerId)}
 const move=(e:React.PointerEvent)=>{
  const held=fingers.current,box=e.currentTarget.getBoundingClientRect(),before=held.get(e.pointerId)
  if(before===undefined){if(!playing)inspect(e.clientX-box.left);return}
  if(held.size===2){
   const other=[...held].find(([id])=>id!==e.pointerId)![1],was=Math.max(24,Math.abs(before-other)),now=Math.max(24,Math.abs(e.clientX-other))
   zoom(was/now,((e.clientX+other)/2-box.left)/box.width)
  }else if(zoomed){pan((before-e.clientX)/unit);inspect(null)}
  else if(!playing)inspect(e.clientX-box.left)
  held.set(e.pointerId,e.clientX)
 }
 const up=(e:React.PointerEvent)=>{fingers.current.delete(e.pointerId);if(e.pointerType!=='mouse')inspect(null)}
 const pct=100*(r.c/opening.o-1)
 const covered=!data.frame&&pool.age!==null&&begin<=start&&begin+ms>start
 const active=playing||hover!==null
 const detail=rows.length+' '+label+' candles'+(stride>1?', grouped by '+stride:'')+(stored?', saved copy':'')
 const from=Math.max(start,opening.at)
 return <div className={'tape'+(wide?' theatre':'')+(playing?' playing':'')} style={{'--glide':Math.min(175,Math.max(35,1000*perRow/speed))+'ms'} as React.CSSProperties}>
 <div className="tape-top"><div className="tape-brand"><Stamp c={pool}/><strong>${pool.name}</strong></div>
 <div className="tape-quote"><strong><Price n={r.c}/></strong><span className={pct<0?'hot':'mint'}>{formatPct(pct)}</span></div>
 <div className="tape-point" data-on={active}><span>{stamp(Math.max(start,hover===null?rows[head].at:r.at))}</span><span>Vol {compact(r.v)}</span></div>
 <button onClick={()=>expand(!wide)} aria-label={wide?'Close expanded replay':'Expand replay'}>{wide?<Minimize2/>:<Maximize2/>}</button></div>
 <div className="tape-tools">
 <div className="tape-frames" role="group" aria-label="Candle size"><button aria-pressed={!frame} onClick={()=>pick(null)}>All</button>
 {sizes.map(f=><button key={f} aria-pressed={frame===f} disabled={pool.at-start<frames[f][2]*3&&pool.age!==null} onClick={()=>pick(f)}>{f}</button>)}</div>
 <div className="tape-zoom" role="group" aria-label="Zoom"><button aria-label="Zoom out" disabled={!zoomed} onClick={()=>zoom(1.6)}><Minus/></button><button aria-label="Zoom in" disabled={span<=12} onClick={()=>zoom(.62)}><Plus/></button></div>
 </div>
 <div className={'tape-surface'+(zoomed?' zoomed':'')+(frame!==data.frame&&!note?' waiting':'')} ref={surface}>
 <svg width="100%" height={height} viewBox={'0 0 '+width+' '+height} role="img" aria-label="Pool price candlesticks with volume" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={()=>inspect(null)} onDoubleClick={()=>look(null)}>
 {[0,1,2,3].map(i=><path key={i} d={'M0 '+(16+i*(height*.8-26)/3)+'H'+width} stroke="#ffffff12"/>)}
 {candles}
 {pins.map(m=><g key={key(m)} className={'pin'+(pin===key(m)?' on':'')} onPointerEnter={e=>{if(e.pointerType==='mouse')point(key(m))}} onPointerLeave={e=>{if(e.pointerType==='mouse')point(null)}} onPointerDown={e=>{e.stopPropagation();point(key(m))}}>
 <path className="stem" d={'M'+m.px+' '+m.py+'V'+m.tip}/><g transform={'translate('+m.px+' '+m.py+')'}><g className="pin-body"><circle r="15" fill="transparent"/><Glyph kind={m.kind}/></g></g></g>)}
 {!active&&<path d={'M'+x(j)+' '+y(r.c)+'H'+width} stroke={r.c>=r.o?'#70deb1':'#ff693c'} strokeOpacity=".55" strokeDasharray="2 5"/>}
 {active&&<><g className="guide" stroke="#ffffff6b" strokeDasharray="3 5"><path style={{transform:'translateX('+x(j)+'px)'}} d={'M0 0V'+height}/><path style={{transform:'translateY('+y(r.c)+'px)'}} d={'M0 0H'+width}/></g><circle cx={x(j)} cy={y(r.c)} r="3" fill="#fff9df"/></>}
 </svg>
 {pins.filter(m=>pin===key(m)).map(m=><span key={key(m)} className="pin-note" style={{left:Math.min(width-78,Math.max(78,m.px)),top:m.py+(m.py>62?-16:18),translate:m.py>62?'-50% -100%':'-50%'}}><b>{words[m.kind]}</b>{m.p!=null&&Math.round(m.p*100)+'% to halve · '}{stamp(m.at)}</span>)}</div>
 <div className="tape-controls">
 <button onClick={toggle} disabled={rows.length<2} aria-label={playing?'Pause replay':'Play replay'}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button>
 <input type="range" disabled={rows.length<2} aria-label="Replay position" min="0" max="1000" value={Math.round(pos*1000)} aria-valuetext={stamp(Math.max(start,rows[head].at))} onChange={e=>{const v=+e.target.value/1000;hold(v===1?null:data);play(false);inspect(null);seek(v)}} style={{background:'linear-gradient(to right,#ff742d '+pos*100+'%,#393633 '+pos*100+'%)'}}/>
 <button onClick={()=>rate(speed===4?.5:speed*2)} aria-label={'Playback speed '+speed+' times'}>{speed}×</button>
 </div>
 {marks.length>0&&<div className="tape-key" role="group" aria-label="Moments on this chart">{marks.map(m=><button key={key(m)} aria-label={words[m.kind]+', '+stamp(m.at)} title={stamp(m.at)} onClick={()=>show(m)}><svg viewBox="-11 -11 22 22" aria-hidden><Glyph kind={m.kind}/></svg>{words[m.kind]}</button>)}</div>}
 <div className="tape-foot" title={detail}><span role="status">{note||(covered&&!zoomed?'Since launch, ':'From ')+(zoomed||data.frame?stamp(from):since(covered?start:begin))}</span><a href={'https://www.geckoterminal.com/solana/pools/'+pool.pair} target="_blank" rel="noreferrer">GeckoTerminal</a></div>
 </div>
}
export function PoolChart({pool,life,judge}:{pool:Pool;life?:Life;judge?:(v:Verdict|null)=>void}){
 const verdict=useVerdict(pool)
 useEffect(()=>judge?.(verdict),[verdict])
 const start=pool.age===null?1:pool.at-pool.age
 const [attempt,retry]=useState(0),[frame,choose]=useState<Frame|null>(null)
 const [data,set]=useState<Tape|null>(()=>pool.pair===claudiaPool?{rows:saved,ms:14400000,label:'4h',stored:true,frame:null}:null)
 const [failed,fail]=useState(false)
 useEffect(()=>{
  const c=new AbortController()
  const signal=AbortSignal.any([c.signal,AbortSignal.timeout(17000)])
  fail(false)
  load(pool,start,frame,signal).then(v=>{if(!c.signal.aborted){set(v);fail(false)}}).catch(()=>{if(!c.signal.aborted)fail(true)})
  return ()=>c.abort()
 },[pool.pair,start,frame,attempt,Math.floor(pool.at/60000)])
 const note=failed&&data&&data.frame!==frame?(frame??'Full')+' candles didn’t load. Try again in a minute.':''
 return data?<TapePlayer pool={pool} data={data} start={start} frame={frame} choose={choose} note={note} life={life} verdict={verdict}/>:<div className="tape-message" role="status">{failed?<>No candles for this pool yet. <button onClick={()=>{fail(false);retry(n=>n+1)}}>Retry</button></>:'Loading price history…'}</div>
}
export function ReplayLibrary(){
 const [at,set]=useState(Date.now)
 useEffect(()=>{const id=setInterval(()=>{if(!document.hidden)set(Date.now())},60000);return ()=>clearInterval(id)},[])
 return <div className="example-tape"><PoolChart pool={{name:'CLAUDIA',mint:claudia,pair:claudiaPool,age:at-claudiaStart,at}}/></div>
}
