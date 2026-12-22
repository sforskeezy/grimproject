import {useEffect,useState,type CSSProperties,type ReactNode} from 'react'
import {ChevronLeft,ChevronRight} from 'lucide-react'
import {Stamp} from './brand'
import {winter} from './season'
import {seen} from './play'
import {art} from './art'
import type {Life} from '../worker/life'
import './graves.css'

export type Order='fallen'|'newest'
// The month's biggest coins that fell. GRIM did not follow them up: their peaks come from
// market history, so they are kept apart from the coins he watched himself.
export const top='Top'
const phases=['All','Tracking','Critical','Presumed dead','Confirmed dead','Revived']
const compact=(n:number)=>'$'+n.toLocaleString('en-US',{notation:'compact',maximumFractionDigits:n<1e5?1:n<1e6?0:2})
const day=(t:number)=>new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric'})
const narrow='(max-width:820px)'
const style=(v:Record<string,string|number>)=>v as CSSProperties
// Every mint keeps the same stone, wherever it is in the list.
const shape=(mint:string)=>Array.from(mint).reduce((n,c)=>(n*31+c.charCodeAt(0))%9973,7)%3
const stone=(n:number)=>style({backgroundImage:'url('+art('/stones'+(winter?'-snow':'')+'.webp')+')',backgroundPosition:n*50+'% 0'})
const hills=['M0 74C170 22 330 20 520 46S900 92 1090 48 1330 16 1440 40V101H0Z','M0 42C150 78 340 84 560 48S930 14 1130 44 1350 82 1440 66V101H0Z']
// Far pines: across in percent, and size.
const pines=[[1.5,1.15],[5.8,.8],[10.5,1],[29,.62],[32,.8],[68,.7],[90,.85],[94.2,1.2],[98.4,.9]]

export type Plot=Life&{peakAt?:number}
function Grave({l,i,open}:{l:Plot;i:number;open:()=>void}){
 const fall=Math.min(1,Math.max(0,1-l.last.cap/l.peak)),dead=l.status==='Confirmed dead',name='$'+l.last.name
 const drop=fall<.0005?'No drop yet':'−'+(fall*100).toFixed(fall>.995?1:0)+'% from peak'
 const past=l.peakAt!==undefined
 const note=past?'Peaked '+day(l.peakAt!):dead?'Died '+day(l.death!):l.status==='Tracking'?'':l.status
 return <button className="grave" data-phase={past?'Fallen':l.status} onClick={open} style={style({'--fall':fall,'--i':i,'--n':name.length})}
  title={(past?'':'Followed since '+day(l.start)+'. ')+'Pick to replay.'} aria-label={name+', '+compact(l.last.cap)+', '+drop+', '+(past?note:l.status)+'. Replay it.'}>
 {!past&&<span className="riser"><span className="bob"><Stamp c={l.last}/></span></span>}
 <span className="slab" style={stone(shape(l.last.mint))}>{(dead||past)&&<span className="set"><Stamp c={l.last}/></span>}
 <span className="carved"><b>{name}</b>{past?<><strong>{drop.split(' from')[0]}</strong><span>{compact(l.peak)} to {compact(l.last.cap)}</span></>:<><strong>{compact(l.last.cap)}</strong><span>{drop}</span></>}{note&&<small>{note}</small>}</span></span>
 <svg className="candle" viewBox="0 0 20 44" aria-hidden><path d="M5 22q5-3 10 0v18q-5 3-10 0Z" fill="#fff4e2"/><path d="M5 22q5 3 10 0v4q-1 5-3 1-2 2-3 0-3 3-4-2Z" fill="#ffdfb8"/><path d="M10 22v-4" stroke="#3b3d49" strokeWidth="1.4"/>
 {dead||l.status==='Presumed dead'?<path className="smoke" d="M10 16q-4-4 0-8t0-8" fill="none" stroke="#8d93a3" strokeWidth="1.5" strokeLinecap="round"/>:<path className="wick" d="M10 4c3.500 4.500 4.500 6.500 4.500 9.300A4.500 4.500 0 0 1 10 18a4.500 4.500 0 0 1-4.500-4.700C5.500 10.500 6.500 8.500 10 4Z" fill="#ff8a1f"/>}</svg>
 </button>
}
const Blank=({n,children}:{n:number;children?:ReactNode})=><span className="grave blank" aria-hidden><span className="slab" style={stone(n%3)}>{children&&<span className="carved"><small>{children}</small></span>}</span></span>

// Each coin stands on its own grave and sinks as it falls from its peak. Once it
// is confirmed dead, it is set in the stone and its candle goes out.
export function Graves({month,rows,counts,total,phase,order,page,pages,choose,sort,turn,open}:{month:string;rows?:Plot[];counts:Record<string,number>;total:number;phase:string;order:Order;page:number;pages:number
 choose:(p:string)=>void;sort:(o:Order)=>void;turn:(n:number)=>void;open:(mint:string)=>void}){
 const [columns,fit]=useState(()=>matchMedia(narrow).matches?2:4)
 useEffect(()=>{
  const m=matchMedia(narrow),change=()=>fit(m.matches?2:4)
  m.addEventListener('change',change);return ()=>m.removeEventListener('change',change)
 },[])
 const count=rows?.length||0,lines=Math.max(1,Math.ceil((rows?count:8)/columns))
 const present=[top,...phases.filter(p=>p==='All'||p===phase||counts[p])]
 const label=(v:string)=>v===top?month+'’s fallen':v==='All'?'On watch':v
 return <section className="block watcher" id="graveyard">
 <div className="sectionhead"><h2 ref={seen}>Graveyard<span>.</span></h2><p>{phase===top?'The biggest coins of '+month+', and how far they fell.':'Every coin GRIM follows has a grave waiting. The further it falls, the deeper it sinks.'}</p></div>
 <div className="yard-top">
 <div className="scope" role="group" aria-label="Show">{present.map(v=><button key={v} data-phase={v} aria-pressed={v===phase} onClick={()=>choose(v)}>{label(v)}{v!==top&&<b>{v==='All'?total:counts[v]??0}</b>}</button>)}</div>
 {count>1&&phase!==top&&<div className="sorter" role="group" aria-label="Order">{([['fallen','Furthest fallen'],['newest','Newest']] as const).map(([o,label])=><button key={o} aria-pressed={o===order} onClick={()=>sort(o)}>{label}</button>)}</div>}
 </div>
 <div className={'yard'+(winter?' snowy':'')+(phase===top?' fallen':'')}>
 <div className="yard-sky" aria-hidden/>
 {Array.from({length:lines},(_,line)=><div className="lot" key={line} style={style({'--columns':columns,zIndex:line+1})}>
 <span className="hill" aria-hidden>{!line&&pines.map(([x,k])=><svg className="pine" key={x} viewBox="0 0 60 92" style={style({left:x+'%','--k':k})}><path d="M27 80h6v12h-6Z"/><path d="M30 0 45 27H38L52 53H43L59 82H1L17 53H8L22 27H15Z"/></svg>)}<svg className="crest" viewBox="0 0 1440 100" preserveAspectRatio="none"><path d={hills[line%2]}/></svg></span>
 {Array.from({length:columns},(_,k)=>{
  const i=line*columns+k,l=rows?.[i]
  return <div key={l?.last.mint??'b'+i} className="lot-place">{l?<Grave l={l} i={i} open={()=>open(l.last.mint)}/>:<Blank n={i+page}>{rows&&'Reserved'}</Blank>}</div>
 })}</div>)}
 </div>
 {pages>1&&<div className="yard-pages"><button aria-label="Previous graves" disabled={!page} onClick={()=>turn(page-1)}><ChevronLeft/></button><span>{page+1} of {pages}</span><button aria-label="More graves" disabled={page+1>=pages} onClick={()=>turn(page+1)}><ChevronRight/></button></div>}
 </section>
}
