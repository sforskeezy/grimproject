import {useEffect,useMemo,useRef,useState} from 'react'
import saved from './month.json'
import study from './downside-fit.json'
import {trends,span,daySec,type Month as Data} from './trend'
import {percent} from './brain'
import {Count,seen} from './play'
import './month.css'

const day=(t:number)=>new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})
const signed=(v:number)=>{const n=Math.round(v*100);return (n>0?'+':n<0?'−':'')+Math.abs(n)+'%'}
const tone=(v:number)=>Math.round(v*100)<0?'hot':Math.round(v*100)>0?'mint':undefined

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
 useEffect(()=>seen(host.current),[])
 return {data,host}
}
export function MarketMonth(){
 const {data,host}=useMonth(),t=useMemo(()=>trends(data),[data])
 const [picked,pick]=useState<string|null>(null),[hover,inspect]=useState<number|null>(null)
 const [width,size]=useState(700),plot=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const ro=new ResizeObserver(([e])=>size(Math.max(240,Math.round(e.contentRect.width))))
  ro.observe(plot.current!);return ()=>ro.disconnect()
 },[])
 // Equal distances are equal multiples, so +100% and −50% sit the same way from zero.
 const height=width<500?250:330,lift=(v:number)=>Math.log(1+v)
 const values=t.rows.flatMap(c=>c.closes.map(v=>v/c.open-1)),top=lift(Math.min(Math.max(...values),2.2)),low=lift(Math.max(Math.min(...values),-.8))
 const x=(i:number)=>i/span*(width-54),y=(v:number)=>12+(top-lift(v))/(top-low)*(height-42)
 const path=(points:number[])=>'M0 '+y(0)+points.map((v,i)=>'L'+x(i+1).toFixed(1)+' '+y(v).toFixed(1)).join('')
 const coin=t.rows.find(c=>c.mint===picked),line=coin?coin.closes.map(v=>v/coin.open-1):t.line
 const at=hover??span-1,date=(i:number)=>day((data.first+i*daySec)*1000)
 const reach=Math.max(...t.rows.map(c=>Math.abs(lift(c.change))))
 return <div className="month grow" ref={host}>
 <div className="month-top">
  <div><div className="mono">The last 30 days · {date(0)} – {date(span-1)}</div>
  <div className="month-big"><strong className={tone(line[at])}>{signed(line[at])}</strong><span>{coin?'$'+coin.symbol:'the typical coin'}{hover!==null&&<> by {date(at)}</>}</span></div></div>
  <p>{t.up} of {t.rows.length} coins are up. The market rose on {t.green} days out of {span}.</p>
 </div>
 <div className="month-body">
 <div className="month-plot" ref={plot}>
 <svg width="100%" height={height} viewBox={'0 0 '+width+' '+height} role="img" aria-label={'Price change of '+t.rows.length+' Solana coins over 30 days. The typical coin moved '+signed(t.change)+'.'}
  onPointerMove={e=>inspect(Math.max(0,Math.min(span-1,Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left)/(width-54)*span)-1)))} onPointerLeave={()=>inspect(null)}>
 <defs><clipPath id="month-clip"><rect width={width-50} height={height-24}/></clipPath></defs>
 {[2,1,.5,0,-.25,-.5,-.75].filter(v=>lift(v)<=top&&lift(v)>=low).map(v=><g key={v}><path d={'M0 '+y(v)+'H'+(width-54)} stroke={v?'#ffffff14':'#ffffff45'} strokeDasharray={v?undefined:'3 5'}/><text x={width} y={y(v)+4} textAnchor="end">{v?signed(v):'0%'}</text></g>)}
 {[0,10,20,span-1].map(i=><text key={i} x={x(i+(i?1:0))} y={height-3} textAnchor={i===span-1?'end':i?'middle':'start'}>{date(i)}</text>)}
 <g clipPath="url(#month-clip)" fill="none" strokeLinejoin="round">
 {t.rows.map(c=>c.mint!==picked&&<path key={c.mint} d={path(c.closes.map(v=>v/c.open-1))} stroke="#fff" strokeOpacity={coin?.14:.36} strokeWidth="1.2"/>)}
 {coin&&<path d={path(t.line)} stroke="#ff8a45" strokeOpacity=".45" strokeWidth="1.8"/>}
 <path className="lead" pathLength={1} key={picked??''} d={path(line)} stroke={coin?'#fff':'#ff8a45'} strokeWidth="3"/></g>
 {hover!==null&&<path d={'M'+x(at+1)+' 6V'+(height-24)} stroke="#ffffff59" strokeDasharray="3 5"/>}
 <circle className="month-dot" cx={x(at+1)} cy={Math.max(8,y(line[at]))} r="4.5" fill={coin?'#fff':'#ff8a45'} stroke="#12131a" strokeWidth="2"/>
 </svg></div>
 <ul className="month-coins" aria-label="Coins, best month first">{t.rows.map((c,i)=><li key={c.mint} style={{'--i':i} as React.CSSProperties}><button aria-pressed={c.mint===picked} onClick={()=>pick(c.mint===picked?null:c.mint)}>
  <span>${c.symbol}</span><i aria-hidden><i className={c.change<0?'down':''} style={{width:Math.max(1.5,50*Math.abs(lift(c.change))/reach)+'%'}}/></i><b className={tone(c.change)}>{signed(c.change)}</b></button></li>)}</ul>
 </div>
 <dl className="month-facts">
  <div><dt>Worst day</dt><dd className="hot">{signed(t.worst.move)}</dd><p>{day(t.worst.at)}, for the typical coin. The best was {signed(t.best.move)} on {day(t.best.at)}.</p></div>
  <div><dt>Usual pullback</dt><dd>{signed(t.drop)}</dd><p>How far the typical coin fell from its high for the month.</p></div>
  <div><dt>After a 10% drop</dt><dd>{t.dip.count?percent(t.dip.up/t.dip.count):'—'}</dd><p>rose the next day: {t.dip.up} of {t.dip.count}. The usual move was {signed(t.dip.typical)}.</p></div>
  <div><dt>After a 10% jump</dt><dd>{t.pump.count?percent(t.pump.up/t.pump.count):'—'}</dd><p>rose the next day: {t.pump.up} of {t.pump.count}. The usual move was {signed(t.pump.typical)}.</p></div>
 </dl>
 <p className="month-note">Daily prices from GeckoTerminal{', through '+date(span-1)}. These coins were picked because they still trade, so dead ones are missing and the whole market likely did worse.</p>
 </div>
}

export type Pull={name:string;value:number}
export function Pulls({rows,less,more}:{rows:Pull[];less:string;more:string}){
 const max=Math.max(...rows.map(r=>Math.abs(r.value)))||1
 return <div className="pulls"><div className="pulls-key"><span>← {less}</span><span>{more} →</span></div>
 <ul>{rows.map((r,i)=><li key={r.name} style={{'--i':i} as React.CSSProperties}><span>{r.name}</span><i aria-hidden><i className={r.value<0?'less':''} style={{width:50*Math.abs(r.value)/max+'%'}}/></i><em>{r.value<0?less:more}</em></li>)}</ul></div>
}
const plain=['Price move, last hour','Price move, 6 hours','Price move, 24 hours','Choppiness, 6 hours','Choppiness, 24 hours','Closeness to the 24h high','Size of the 24h range','Volume in the last 6 hours','Trading volume','Volume in the last hour']
const risk=plain.map((name,i)=>({name,value:study.fit.w[i+1]})).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value)).slice(0,6)
export function RiskModel(){
 return <div className="engine risk grow" ref={seen}><div className="engine-body">
 <div className="mono">Six-hour drop risk</div>
 <div className="engine-samples"><strong><Count value={study.base} format={percent}/></strong> of the time</div>
 <p>That’s how often a coin fell 10% or more within six hours.</p>
 <p className="engine-note">GRIM studied {study.candles.toLocaleString()} hourly candles from the month to learn which coins were about to drop. On a week he hadn’t trained on, his error was {percent(1-study.test.brier/study.test.baseline)} smaller than always guessing the average.</p>
 <a className="learn-more" href="/docs#proof">How it was tested ↗</a>
 </div><div className="weights"><h3>What raises the risk</h3><Pulls rows={risk} less="safer" more="riskier"/></div></div>
}
