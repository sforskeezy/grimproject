import study from "./downside-fit.json"
import {useState,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {Download} from 'lucide-react'
import {Button} from './components/ui/button'
import {Dialog,DialogContent,DialogDescription,DialogTitle,DialogClose} from './components/ui/dialog'
import {Accordion,AccordionItem} from './components/ui/accordion'
import {Header,Hero} from './scene'
import {percent,type Session} from './brain'
import {Address} from './brand'
import type {Shared} from '../worker/service'
import {Holiday} from './season'

import {encodeWeights} from './checkpoint'
import './style.css'
import {Watch} from './watch'
import './sky.css'

const date=(t:number)=>new Date(t).toLocaleString('en-US',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',year:'numeric',timeZoneName:'short'})
function Heat({s,inspect=false}:{s:Session;inspect?:boolean}){
 const [i,pick]=useState(240)
 const max=Math.max(...s.w.map(Math.abs))||1
 const type=i>=240?'Output '+(i-239):'Unit '+(Math.floor(i/15)+1)+' · '+(i%15===14?'bias':'input '+(i%15+1))
 return <>
 <div className="heat" role="img" aria-label="256 parameters. Orange is positive, white is negative. Brightness scales with absolute value.">
 {Array.from(s.w,(x,j)=><i title={'#'+(j+1)+' · '+x} onPointerEnter={()=>inspect&&pick(j)} onPointerDown={()=>inspect&&pick(j)} className={inspect&&i===j?'selected':''} style={{backgroundColor:'rgba('+(x>=0?'255,101,29,':'255,250,240,')+Math.abs(x)/max+')'}} key={j}/>)}</div>
 {inspect&&<div className="coefficient"><label htmlFor="weight">#{i+1} · {type}</label><output>{s.w[i].toPrecision(9)}</output><input type="range" id="weight" min={1} max={256} value={i+1} onChange={e=>pick(+e.target.value-1)}/></div>}
 {!s.log.length&&<small className="seed">Initial values · no training yet</small>}
 </>
}
function Audit({s,model}:{s:Session;model:Shared}){
 const [note,set]=useState(''),[parts,save]=useState<string[]>([]),[busy,wait]=useState(false)
 async function audit(){
  wait(true);save([])
  try{
   {
    let cursor=0,changed=0
    while(true){
     const r=await fetch('/api/audit?at='+model.captured+'&cursor='+cursor,{cache:'no-store',signal:AbortSignal.timeout(15000)})
     if(!r.ok)throw Error()
     const v=await r.json()
     if(!v.verified||!(v.captured>cursor)||v.captured>model.captured){set('Verification failed. '+(v.reason||'Invalid checkpoint.'));return}
     changed+=v.changed;cursor=v.captured
     set('Rebuilt '+v.trained+' of '+model.trained+' rounds…')
     if(v.complete){
      if(cursor!==model.captured||v.trained!==model.trained||v.hits!==model.hits||v.weights?.length!==256||!s.w.every((x,i)=>x===v.weights[i])){set('The shared record did not match.');return}
      set('All 256 values match · '+changed+' weight updates across '+v.trained+' rounds.')
      break
     }
    }
   }
   save(await encodeWeights(s.w,model.captured,model.trained))
  }catch{set('Verification unavailable. Try again shortly.')}
  finally{wait(false)}
 }
 return <div className="audit">
 <Button size="sm" variant="outline" onClick={audit} disabled={busy||!s.log.length}>{busy?'Rebuilding…':'Verify weights'}</Button>
 <p role="status">{note}</p>
 {parts.length===4&&<><code>SHA-256 · {parts[0].split('|')[4]}</code>
</>}
 </div>
}
function DownloadBrain({s,global}:{s:Session;global?:Shared|null}){
 function save(){
 const url=URL.createObjectURL(new Blob([s.w.slice().buffer],{type:'application/octet-stream'}))
 const a=document.createElement('a');a.href=url;a.download=(global?'GRIM-shared-':'GRIM-round-')+(global?.trained??s.log.length)+'.bin';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 return <Button variant="outline" onClick={save}><Download/>Save weights · 1 KB</Button>
}
const questions=[
 ['When does a mint qualify?', 'Tracking begins at the first observed $20,000 market cap. GRIM samples Solana pools, so short spikes can be missed.'],
 ['When does GRIM call it dead?', 'A 95% drop from the observed peak, five or fewer hourly buys and at most $250 in hourly volume must persist for 24 hours. A missing feed alone never qualifies.'],
 ['What does GRIM learn?', 'GRIM learns five-minute buy activity and studies six-hour price drops separately. Death and revival follow tracking rules.']
]
function App(){
 const [shared,share]=useState<Shared|null>(null),[pinned,pin]=useState<Shared|null>(null)
 const [panel,open]=useState<'how'|'weights'|null>(null),[offline,fail]=useState(false)

 useEffect(()=>{
  const jump=()=>{
   const destination=location.hash.slice(1).split('?')[0]
   if(destination==='replays'){location.replace('/docs#lab');return}
   if(!['scan','lab','graveyard','faq','replays'].includes(destination))return
   requestAnimationFrame(()=>document.getElementById(destination)?.scrollIntoView({behavior:'instant'}))
  }
  jump();addEventListener('hashchange',jump)
  return ()=>removeEventListener('hashchange',jump)
 },[])
 useEffect(()=>{
  let live=true
  const update=async()=>{
   if(document.hidden)return
   try{
    const response=await fetch('/api/model',{cache:'no-store',signal:AbortSignal.timeout(12000)})
    if(!response.ok)throw Error()
    const next=await response.json()
    if(!Array.isArray(next?.weights)||next.weights.length!==256||!next.weights.every(Number.isFinite)||!next.log?.length||!Number.isSafeInteger(next.trained)||next.trained<next.log.length||!Number.isSafeInteger(next.captured))throw Error()
    if(live){share(old=>old&&old.captured>=next.captured?old:next);fail(false)}
   }catch{if(live)fail(true)}
  }
  update()
  const timer=setInterval(update,60000)
  document.addEventListener('visibilitychange',update)
  return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',update)}
 },[])
 const inspect=()=>{pin(shared);open('weights')}
 const global=pinned??shared
 const model=global?{w:Float32Array.from(global.weights),log:global.log}:null
 return <>
 <Holiday/><Header scan={()=>document.getElementById('lab')?.scrollIntoView()}/>
 <main><Hero how={()=>open('how')}/>
 <Watch/>
 <section id="lab" className="block">
 <div className="sectionhead"><h2>The models<span>.</span></h2><p>GRIM learns from buy activity and historical price changes. Each model has its own test.</p></div>
 {offline&&<p role="status">{shared?'Refresh unavailable. Showing the last checkpoint.':'No shared checkpoint available. Retrying shortly.'}</p>}
 {shared?<div className="engine">
 <div className="engine-body">
 <div className="mono">Five-minute activity</div>
 <div className="engine-samples"><strong>{shared.trained.toLocaleString()}</strong> rounds</div>
 <p>{shared.hits.toLocaleString()} correct · {percent(shared.hits/shared.trained)} accuracy</p>
 <p>Trained {date(shared.captured)}</p>
 <p>GRIM predicts the hidden five minutes of each DEX Screener snapshot, then learns from the result.</p>
 <Button onClick={inspect}>Inspect weights</Button>
 </div>
 <div className="weights"><Heat s={{w:Float32Array.from(shared.weights),log:shared.log}}/>
 <div className="legend"><span>Negative</span><span>Positive</span></div></div></div>:!offline&&<p role="status">Reading the shared model…</p>}
 <a className="month-study" href="/docs#proof"><span>30-day price study<small>{study.pools.length} Solana pools · {study.candles.toLocaleString()} hourly candles</small></span><span>View results ↗</span></a>
 </section>
 <section className="block faq reveal" id="faq"><div><h2>Still curious?</h2><a className="learn-more" href="/docs">Read the docs ↗</a></div><Accordion type="single" collapsible>{questions.map(([title,answer])=><AccordionItem title={title} key={title}>{answer}</AccordionItem>)}</Accordion></section>
 </main>
 <footer><a className="logo" href="#home"><img alt="" src="/hood.svg"/>GRIM</a><Address/><a href="#home">Back to top</a></footer>
 <Dialog open={!!panel} onOpenChange={v=>{if(!v){open(null);pin(null)}}}><DialogContent>
 {panel==='how'?<><DialogTitle>How it works</DialogTitle><DialogDescription>Paste a Solana mint to check its market cap, liquidity and buying activity.</DialogDescription>
 <h3>Follow a coin</h3><p>GRIM starts tracking at the first observed $20K cap. He looks for sustained collapses and watches for recovery.</p>
 <h3>Watch the replay</h3><p>Use the candlestick chart in the scan report to replay the pool from its first available trade.</p>
 <DialogClose asChild><Button asChild><a href="#scan">Scan a coin</a></Button></DialogClose></>:global&&model?<><DialogTitle>Replay weights</DialogTitle><DialogDescription>{global.trained} rounds · {date(global.captured)}</DialogDescription>
 <Heat s={model} inspect/><div className="legend"><span>Negative</span><span>Positive</span></div>
 <div className="dialog-actions"><DownloadBrain s={model} global={global}/></div>
 <Audit key={global.captured} s={model} model={global}/>
 </>:null}
 </DialogContent></Dialog>
 </>
}
createRoot(document.getElementById('root')!).render(<App/>)
