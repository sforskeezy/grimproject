import {useRadar} from './radar'
import {usePrices,publicQuotes} from './prices'
import {Exchange,Stamp} from './brand'
import {claudia} from './featured'
import {PoolChart} from './replay'
import {Copy,RefreshCw,ArrowUpRight} from 'lucide-react'
import {useEffect,useRef,useState} from 'react'
import {Button} from './components/ui/button'
import type {Life,Sample} from '../worker/life'
import './watch.css'

type Report={pending?:boolean;peak?:number;life?:Life;quote?:Sample;stale?:boolean}
type Board={counts:Record<string,number>;rows:Life[];sweep?:{added:number;finished:number;observed:number;missing:number}}
const money=(v:number|null)=>v==null?'Unavailable':v.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0})
const when=(t:number)=>new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
const checked=(t:number)=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',second:'2-digit'})
function MarketCap({value}:{value:number}){
 const el=useRef<HTMLElement>(null),last=useRef(value)
 useEffect(()=>{
  if(last.current!==value&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
   el.current?.animate([{color:value>last.current?'#00725a':'#b63b11'},{color:'inherit'}],{duration:950})
  last.current=value
 },[value])
 return <b ref={el}>{money(value)}</b>
}
const loss=(l:Life)=>((1-l.last.cap/l.peak)*100).toFixed(1)+'%'
const short=(s:string)=>s.slice(0,5)+'…'+s.slice(-4)
const post={method:'POST',headers:{'X-Grim-Task':'watch'}}
const phases=['All','Tracking','Critical','Presumed dead','Confirmed dead','Revived']
function ReportView({data,reload,busy}:{data:Report;reload:()=>void;busy:boolean}){
 const {life:l}=data
 const s=l&&(!data.quote||l.last.at>data.quote.at)?l.last:data.quote!
 const [copied,copy]=useState('Copy CA')
 const total=s.buys+s.sells,buys=total?s.buys/total*100:null
 const high=l?Math.max(s.cap,l.peak,data.peak??0):null
 const phase=l?.status??(data.pending?'Quote only':s.cap>=20000?'Checking threshold':'Below $20K')
 const source=data.stale?'Saved reading':'DEX Screener'
 const copyMint=async()=>{
  try{await navigator.clipboard.writeText(s.mint);copy('Copied')}
  catch{copy('Select CA below')}
  setTimeout(()=>copy('Copy CA'),3200)
 }
 return <article className="market-report" aria-label="Scan results">
 <div className="mr-head">
 <div><Stamp c={s}/><h3>${s.name}</h3><strong className={!l?'below':phase==='Tracking'||phase==='Revived'?'mint':'hot'}>{phase}</strong></div>
 <div><span className={data.stale?'hot':'auto-price'} title="Checks every 5 seconds while this tab is visible. DEX Screener can cache quotes.">{source} · {data.stale?when(s.at):checked(s.at)}</span>
 <button className="refresh-quote" aria-label="Refresh market data" disabled={busy} onClick={reload}><RefreshCw size={16}/></button></div>
 </div>
 <div className="mr-links"><a href={'https://dexscreener.com/solana/'+s.pair} target="_blank" rel="noreferrer"><Exchange market={s.dex}/> ↗</a><button onClick={copyMint}><Copy size={14}/>{copied}</button>
 <span>{s.mint}</span></div>
 {data.stale&&<p className="hot">Live quote unavailable. These values are from the last successful reading.</p>}
 <div className="mr-grid">
 <div className="mr-left">
 <div className="mr-cap"><span className="mono">Market cap</span><MarketCap value={s.cap}/>
 {high?<div><strong className={s.cap===high?'mint':'hot'}>{s.cap===high?'At observed peak':((s.cap/high-1)*100).toFixed(1)+'% from peak'}</strong> · {money(high)} high</div>:data.pending?<div>Tracker unavailable. Retrying automatically.</div>:s.cap>=20000?<div>Confirming the first qualifying quote</div>:<div>{money(20000-s.cap)} below the tracking threshold</div>}</div>
 <dl className="mr-pair"><div><dt>Pool liquidity</dt><dd>{money(s.liq)}</dd></div><div><dt>Volume · 1h</dt><dd>{money(s.volume)}</dd></div></dl>
 <div className="mr-flow"><div>Buy pressure · 1h <b>{buys===null?'No trades':buys.toFixed(1)+'%'}</b></div>
 <div className="pressure" style={{background:total?'#ff713e':'#333'}}><i style={{width:(buys??0)+'%'}}/></div>
 <div><span className="mint">{s.buys.toLocaleString()} buys</span><span className="hot">{s.sells.toLocaleString()} sells</span></div></div>
 </div>
 <div className="mr-right">
 <PoolChart key={s.pair} pool={s}/>
 {l?.since!=null&&phase==='Presumed dead'&&<p>Collapse first observed {when(l.since)}. Checking for 24 hours of sustained inactivity.</p>}
 {l?.death!=null&&<p>Collapse observed {when(l.death)} · Confirmed {when(l.confirmed!)} · {l.pattern}</p>}
 {l?.revived!=null&&<p>Recovery observed {when(l.revived)}</p>}
 </div></div>
 </article>
}
export function Watch(){
 const [mint,setMint]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[report,setReport]=useState<Report|null>(null)
 const [board,setBoard]=useState<Board|null>(null),[phase,setPhase]=useState('All'),[page,setPage]=useState(0),[warning,warn]=useState('')
 const [revision,refresh]=useState(0)
 useEffect(()=>{
  if(location.hash==='#claudia'){
   document.getElementById('scan')?.scrollIntoView({behavior:'instant'})
   scan(claudia)
  }
 },[])
 const request=useRef<AbortController|null>(null)
 useEffect(()=>{
  let active=true,running=false
  async function tick(){
   if(document.hidden||running)return
   running=true
   try{
    const res=await fetch('/api/watch',{...post,signal:AbortSignal.timeout(24000)})
    if(active)warn(res.ok?'':'Lifetime check delayed. Quote updates run separately.')
   }catch{if(active)warn('Lifetime check delayed. Quote updates run separately.')}
   finally{running=false;if(active)refresh(n=>n+1)}
  }
  tick()
  const id=setInterval(tick,60000)
  document.addEventListener('visibilitychange',tick)
  return ()=>{active=false;clearInterval(id);document.removeEventListener('visibilitychange',tick);request.current?.abort()}
 },[])
 useEffect(()=>{
  const c=new AbortController()
  fetch('/api/watch?page='+page+'&phase='+encodeURIComponent(phase),{signal:c.signal}).then(async r=>{
   if(!r.ok)throw Error()
   const next:Board=await r.json()
   if(!c.signal.aborted){if(!next.rows.length&&page)setPage(0);else setBoard(next)}
  }).catch(()=>{if(!c.signal.aborted)warn('Couldn’t read saved observations. Retrying shortly.')})
  return ()=>c.abort()
 },[phase,page,revision])
 const current=report?.quote?.mint??report?.life?.last.mint
 const radar=useRadar(current??'',()=>refresh(n=>n+1))
 const readings=usePrices(current,board?.rows.map(l=>l.last.mint)??[])
 const live=current?readings.get(current):undefined
 const time=Math.max(report?.quote?.at??0,report?.life?.last.at??0)
 const fresh=live?.sample&&live.sample.at>=time
 const result=report&&{...report,peak:live?.high,quote:fresh?live.sample:report.quote,
  stale:(live?.failedAt??0)>time||(!fresh&&report.stale)}
 // Verify a newly crossed threshold on the server immediately. Never accept
 // a browser-supplied price as a lifetime observation.
 const qualifies=!!(result&&!result.pending&&!result.life&&result.quote&&result.quote.cap>=20000&&!result.stale)
 useEffect(()=>{
  if(current&&qualifies&&!request.current&&!document.hidden)scan(current,true)
 },[qualifies,current])
 const rows=board?.rows.map(l=>{
  const tick=readings.get(l.last.mint)
  const last=tick?.sample&&tick.sample.at>l.last.at?tick.sample:l.last
  return {...l,last,peak:Math.max(l.peak,tick?.high??0)}
 })
 useEffect(()=>{
  if(!current)return
  const tick=()=>{if(!document.hidden&&!request.current)scan(current,true)}
  const id=setInterval(tick,60000)
  document.addEventListener('visibilitychange',tick)
  return ()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick)}
 },[current])
 async function scan(value:string,retain=false){
  request.current?.abort()
  const c=new AbortController();request.current=c
  if(!retain){setMint(value);setBusy(true);setReport(null)}setError('')
  const fallback=async(message:string)=>{
   if(request.current!==c)return
   if(retain){setReport(old=>old?{...old,stale:true}:null);return}
   const id=value.trim()
   const quote=await publicQuotes([id],c.signal).then(map=>map.get(id)).catch(()=>undefined)
   if(request.current!==c)return
   if(quote){
    const life=board?.rows.find(l=>l.last.mint===id)
    setReport({quote,life,pending:!life})
   }else setError(message)
  }
  const timer=setTimeout(()=>c.abort(),20000)
  try{
   const res=await fetch('/api/scan?compact&mint='+encodeURIComponent(value.trim()),{...post,signal:AbortSignal.any([c.signal,AbortSignal.timeout(13000)])})
   const v=await res.json()
   if(request.current!==c)return
   if(!res.ok){
    if(res.status===400)setError(v.error||'Invalid mint address.')
    else await fallback(v.error||'Couldn’t read this market.')
    return
   }
   setReport(v);refresh(n=>n+1)
  }catch{await fallback('Couldn’t reach the market. Try again.')}
  finally{clearTimeout(timer);if(request.current===c){request.current=null;setBusy(false)}}
 }
 const total=Object.values(board?.counts??{}).reduce((a,b)=>a+b,0)
 const pages=Math.ceil((phase==='All'?total:board?.counts[phase]??0)/8)
 return <>
 <section className="block watcher" id="scan">
 <div className="sectionhead"><h2>Scan a coin<span>.</span></h2><p>Paste a Solana mint address. GRIM starts a permanent record at the first observed $20K market cap and keeps watching through every drop.</p></div>
 <form onSubmit={e=>{e.preventDefault();scan(mint)}}><input aria-label="Solana mint address" value={mint} required autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={60} onChange={e=>{request.current?.abort();request.current=null;setBusy(false);setMint(e.target.value);setReport(null);setError('')}} placeholder="Paste Solana CA"/><Button disabled={busy||!mint.trim()}>{busy?'Scanning…':'Scan CA'}</Button></form>
 {!current&&!busy&&<button className="sample-scan" onClick={()=>scan(claudia)}><Stamp c={{mint:claudia,name:'CLAUDIA'}}/>Scan $CLAUDIA <ArrowUpRight size={15}/></button>}
 {error&&<p className="hot" role="alert">{error}</p>}
 {result&&current&&<ReportView key={current} data={result} reload={()=>scan(current,true)} busy={busy}/>}
 <div className="watch-meta"><span>{total} tracked · {board?.counts['Confirmed dead']??0} confirmed dead</span>
 <span className="radar-check" title={board?.sweep?'Last completed sweep '+when(board.sweep.finished):'Waiting for a completed sweep'}>
 {radar.at&&radar.seen?<><i/>{radar.stream?'Launch feed · ':''}{radar.seen} checked · {checked(radar.at)}{radar.waiting?' · '+radar.waiting+' pending':''}</>:board?.sweep?'Last sweep · '+when(board.sweep.finished):'Checking markets…'}</span></div>
 {warning&&<p role="status" className="hot">{warning}</p>}
 </section>
 <section className="block watcher" id="graveyard">
 <div className="sectionhead"><h2>Graveyard<span>.</span></h2><p>Newest qualifiers first. Select a coin to replay its price history.</p></div>
 <div className="scope">{phases.map(v=><button key={v} aria-pressed={v===phase} onClick={()=>{setPage(0);setPhase(v)}}>{v} {v==='All'?total:board?.counts[v]??0}</button>)}</div>
 <div className="records">
 <div className="watch-row mono"><span>Mint</span><span>Market cap</span><span>From peak</span><span>Status</span></div>
 {rows?.map(l=><button key={l.last.mint} className="watch-row" onClick={()=>{document.getElementById('scan')?.scrollIntoView();scan(l.last.mint)}}>
 <span className="gy-coin" title={'First qualified '+when(l.start)}><Stamp c={l.last}/><span><b>${l.last.name}</b><small>{short(l.last.mint)}</small></span></span>
 <span>{money(l.last.cap)}<small>{readings.get(l.last.mint)?.sample===l.last&&!readings.get(l.last.mint)?.failedAt?checked(l.last.at):when(l.last.at)}</small></span>
 <span className="gy-drop">{l.last.cap<l.peak?'−':''}{loss(l)}<i><i style={{width:loss(l)}}/></i></span><span className={l.status==='Tracking'||l.status==='Revived'?'mint':'hot'}><span className="gy-status">{l.status}</span><ArrowUpRight size={17}/></span></button>)}
 {!board?.rows.length&&<div className="empty">{!board?'Loading records…':phase==='All'?'No qualifying mints recorded yet.':'No mints in this group yet.'}</div>}
 {pages>1&&<div className="pages"><Button variant="outline" size="sm" disabled={!page} onClick={()=>setPage(page-1)}>Previous</Button>{page+1} / {pages}<Button variant="outline" size="sm" disabled={page+1>=pages} onClick={()=>setPage(page+1)}>Next</Button></div>}
 </div></section></>
}
