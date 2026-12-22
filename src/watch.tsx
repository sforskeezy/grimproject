import {useRadar} from './radar'
import {usePrices,publicQuotes} from './prices'
import {Exchange,Stamp} from './brand'
import {claudia} from './featured'
import {winter} from './season'
import {PoolChart} from './replay'
import {fit,type Verdict} from './moments'
import {Check,Copy,RefreshCw,ArrowUpRight,ClipboardPaste} from 'lucide-react'
import {useEffect,useRef,useState} from 'react'
import {Button} from './components/ui/button'
import {validMint,type Life,type Sample} from '../worker/life'
import {Reaper,type Mood} from './reaper'
import {ding} from './sound'
import {Count,seen} from './play'
import {Ground} from './ground'
import {Graves,top,type Order,type Plot} from './graves'
import fallen from './fallen.json'
import type {Vet} from '../worker/vet'
import './watch.css'

type Report={pending?:boolean;vet?:Vet|null;peak?:number;life?:Life;quote?:Sample;stale?:boolean}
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
// This month's biggest coins that fell, from market history. Live quotes replace the caps.
const month=new Date(fallen.made).toLocaleDateString('en-US',{month:'long',timeZone:'UTC'})
const legends=fallen.coins.map(c=>({peak:c.peak,peakAt:c.peakAt,start:fallen.made,status:'Tracking',death:null,
 last:{mint:c.mint,name:c.name,icon:c.icon,pair:c.pair,dex:c.dex,cap:c.cap,at:fallen.made,liq:null,buys:0,sells:0,volume:0,age:null}}) as unknown as Plot)
const post={method:'POST',headers:{'X-Grim-Task':'watch'}}
// Accept a bare mint or a link whose path is known to contain one. DEX Screener
// links hold the pool address instead, so they are left alone.
const mintIn=(text:string)=>{
 const bare:unknown=text.trim()
 if(validMint(bare))return bare
 const id=text.match(/(?:pump\.fun\/(?:coin\/)?|solscan\.io\/token\/|birdeye\.so\/(?:solana\/)?token\/)([1-9A-HJ-NP-Za-km-z]{32,44})/)?.[1]
 return validMint(id)?id:null
}
const Lantern=()=><svg className="lantern" viewBox="0 0 24 30" aria-hidden><path d="M8 7a4 4 0 0 1 8 0" fill="none" stroke="#23252f" strokeWidth="1.7"/><path d="M12 5.500 19 11H5Z" fill="#23252f"/><rect x="6.500" y="11" width="11" height="13" rx="1.500" fill="#ffe2b8"/><path className="wick" d="M12 13c2.600 3 3.300 4.400 3.300 6.200A3.300 3.300 0 0 1 12 22.600a3.300 3.300 0 0 1-3.300-3.400C8.700 17.400 9.400 16 12 13Z" fill="#ff6f1a"/><path d="M6.500 11v13M17.500 11v13" stroke="#23252f" strokeWidth="1.500"/><rect x="5" y="23.500" width="14" height="3.500" rx="1.400" fill="#23252f"/></svg>
function Peek({busy,mood}:{busy:boolean;mood:Mood}){
 const host=useRef<HTMLDivElement>(null),[up,rise]=useState(false)
 useEffect(()=>{
  const io=new IntersectionObserver(([e])=>rise(e.isIntersecting),{rootMargin:'0px 0px -36% 0px'})
  io.observe(host.current!)
  return ()=>io.disconnect()
 },[])
 return <div className={'peek'+(winter?' winter':'')+(up?' up':'')+(busy?' busy':'')+(mood?' '+mood:'')} ref={host} aria-hidden><div className="pet"><Reaper mood={mood||(busy?'busy':'')}/></div></div>
}
function ReportView({data,reload,busy}:{data:Report;reload:()=>void;busy:boolean}){
 const {life:l}=data
 const s=l&&(!data.quote||l.last.at>data.quote.at)?l.last:data.quote!
 const [copied,copy]=useState('Copy CA'),[verdict,judge]=useState<Verdict|null>(null)
 const total=s.buys+s.sells,buys=total?s.buys/total*100:null
 const high=l?Math.max(s.cap,l.peak,data.peak??0):null
 // Same rule the tracker uses to label a collapse: liquidity down 90% from its high.
 const drained=s.liq!==null&&l?.peakLiq&&s.liq<=l.peakLiq*.1?Math.floor((1-s.liq/l.peakLiq)*100):0
 const vet=data.vet,refused=!l&&vet&&!vet.ok
 const phase=l?.status??(refused?'Not followed':data.pending?'Quote only':s.cap>=20000?'Checking threshold':'Below $20K')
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
 <div className="mr-links"><a href={'https://dexscreener.com/solana/'+s.pair} target="_blank" rel="noreferrer"><Exchange market={s.dex}/> ↗</a><button onClick={copyMint}>{copied==='Copied'?<Check size={14}/>:<Copy size={14}/>}{copied}</button>
 <span>{s.mint}</span></div>
 {data.stale&&<p className="hot">Live quote unavailable. These values are from the last successful reading.</p>}
 <div className="mr-grid">
 <div className="mr-left">
 <div className="mr-cap"><span className="mono">Market cap</span><MarketCap value={s.cap}/>
 {high?<div><strong className={s.cap===high?'mint':'hot'}>{s.cap===high?'Highest since GRIM began watching':((s.cap/high-1)*100).toFixed(1)+'% from his highest reading'}</strong> · {money(high)}</div>:data.pending?<div>Tracker unavailable. Retrying automatically.</div>:refused?<div>GRIM won’t follow this one</div>:s.cap>=20000?<div>Confirming the first qualifying quote</div>:<div>{money(20000-s.cap)} below the tracking threshold</div>}</div>
 {vet&&<div className={'mr-vet'+(vet.ok?'':' bad')}><strong>{vet.ok?'Wallets look healthy':vet.hard?'Looks like a rug':'Too risky to follow'}</strong><span>{vet.ok?'Top ten wallets hold '+vet.top+'%'+(vet.locked!==null&&vet.locked>=90?', and the liquidity is locked':''):vet.why.join('. ')}.</span></div>}
 {verdict?.now!=null&&!data.stale&&<div className={'mr-guess'+(verdict.now>=fit.alarm?' bad':'')}><strong>{verdict.now<.01?'<1':Math.round(verdict.now*100)}%</strong><span>GRIM’s odds that it loses half its value in the next six hours</span></div>}
 <dl className="mr-pair"><div><dt>Pool liquidity</dt><dd>{money(s.liq)}</dd>{drained>0&&<small className="hot">{drained}% pulled</small>}</div><div><dt>Volume · 1h</dt><dd>{money(s.volume)}</dd></div></dl>
 <div className="mr-flow"><div>Buy pressure · 1h <b>{buys===null?'No trades':buys.toFixed(1)+'%'}</b></div>
 <div className="pressure" style={{background:total?'#ff713e':'#333'}}><i style={{width:(buys??0)+'%'}}/></div>
 <div><span className="mint">{s.buys.toLocaleString()} buys</span><span className="hot">{s.sells.toLocaleString()} sells</span></div></div>
 </div>
 <div className="mr-right">
 <PoolChart key={s.pair} pool={s} life={l} judge={judge}/>
 {l?.since!=null&&phase==='Presumed dead'&&<p>Collapse first observed {when(l.since)}. Checking for 24 hours of sustained inactivity.</p>}
 {l?.death!=null&&<p>Collapse observed {when(l.death)} · Confirmed {when(l.confirmed!)} · {l.pattern}</p>}
 {l?.revived!=null&&(l.confirmed===null||l.revived>l.confirmed)&&<p>Recovery observed {when(l.revived)}</p>}
 </div></div>
 </article>
}
export function Watch(){
 const [mint,setMint]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[report,setReport]=useState<Report|null>(null)
 const [board,setBoard]=useState<Board|null>(null),[phase,setPhase]=useState(top),[page,setPage]=useState(0),[order,arrange]=useState<Order>('fallen'),[warning,warn]=useState('')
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
  fetch('/api/watch?page='+(phase===top?0:page)+'&phase='+encodeURIComponent(phase===top?'All':phase)+'&order='+order,{signal:c.signal}).then(async r=>{
   if(!r.ok)throw Error()
   const next:Board=await r.json()
   if(!c.signal.aborted){if(phase!==top&&!next.rows.length&&page)setPage(0);else setBoard(next)}
  }).catch(()=>{if(!c.signal.aborted)warn('Couldn’t read saved observations. Retrying shortly.')})
  return ()=>c.abort()
 },[phase,page,order,revision])
 const current=report?.quote?.mint??report?.life?.last.mint
 const plots:Plot[]|undefined=phase===top?legends.slice(page*8,page*8+8):board?.rows
 const radar=useRadar(current??'',()=>refresh(n=>n+1))
 const readings=usePrices(current,plots?.map(l=>l.last.mint)??[])
 const live=current?readings.get(current):undefined
 const time=Math.max(report?.quote?.at??0,report?.life?.last.at??0)
 const fresh=live?.sample&&live.sample.at>=time
 const result=report&&{...report,peak:live?.high,quote:fresh?live.sample:report.quote,
  stale:(live?.failedAt??0)>time||(!fresh&&report.stale)}
 // Verify a newly crossed threshold on the server immediately. Never accept
 // a browser-supplied price as a lifetime observation.
 const qualifies=!!(result&&!result.pending&&!result.life&&(!result.vet||result.vet.ok)&&result.quote&&result.quote.cap>=20000&&!result.stale)
 useEffect(()=>{
  if(current&&qualifies&&!request.current&&!document.hidden)scan(current,true)
 },[qualifies,current])
 const rows=plots?.map(l=>{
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
   setReport(v);refresh(n=>n+1);if(!retain)ding()
  }catch{await fallback('Couldn’t reach the market. Try again.')}
  finally{clearTimeout(timer);if(request.current===c){request.current=null;setBusy(false)}}
 }
 const box=useRef<HTMLInputElement>(null)
 function type(value:string){request.current?.abort();request.current=null;setBusy(false);setMint(value);setReport(null);setError('')}
 // One tap: read the clipboard and scan it. Browsers may refuse, so fall back to the box.
 async function paste(){
  const text=await navigator.clipboard?.readText?.().catch(()=>null)
  const id=text&&mintIn(text)
  if(id){scan(id);return}
  box.current?.focus()
  setError(text?.trim()?'Your clipboard doesn’t hold a Solana mint address.':'Paste the address into the box.')
 }
 const total=Object.values(board?.counts??{}).reduce((a,b)=>a+b,0)
 const buried=board?.counts['Confirmed dead']??0
 const pages=Math.ceil((phase===top?legends.length:phase==='All'?total:board?.counts[phase]??0)/8)
 return <>
 <section className="block watcher" id="scan"><Ground/>
 <div className="scanhead"><h2 ref={seen}>Scan a coin<span>.</span></h2><p>Paste a Solana mint address. GRIM starts a permanent record at the first observed $20K market cap and keeps watching through every drop.</p></div>
 <div className="scanbar"><Peek busy={busy} mood={error?'no':''}/>
 <form className={busy?'busy':undefined} onSubmit={e=>{e.preventDefault();if(mint.trim())scan(mintIn(mint)??mint);else paste()}}><input ref={box} aria-label="Solana mint address" value={mint} autoComplete="off" autoCorrect="off" spellCheck={false} onChange={e=>type(e.target.value)} onPaste={e=>{const id=mintIn(e.clipboardData.getData('text'));if(id){e.preventDefault();scan(id)}}} placeholder="Paste a Solana CA or pump.fun link"/><Button disabled={busy}>{busy?'Scanning…':mint.trim()?'Scan CA':<><ClipboardPaste/>Paste &amp; scan</>}</Button></form></div>
 <div className="scan-row">{!current&&!busy&&<button className="sample-scan" onClick={()=>scan(claudia)}><Stamp c={{mint:claudia,name:'CLAUDIA'}}/>Scan $CLAUDIA <ArrowUpRight size={15}/></button>}
 {total>0&&<a className="on-watch" href="#graveyard" title={radar.at?'Last checked '+checked(radar.at):undefined}><Lantern/><span>Watching <Count value={total}/> coins{buried>0&&<>, {buried} buried</>}</span></a>}</div>
 {error&&<p className="hot" role="alert">{error}</p>}
 {result&&current&&<ReportView key={current} data={result} reload={()=>scan(current,true)} busy={busy}/>}
 {warning&&<p role="status" className="hot">{warning}</p>}
 </section>
 <Graves month={month} rows={rows} counts={board?.counts??{}} total={total} phase={phase} order={order} page={page} pages={pages} choose={v=>{setPage(0);setPhase(v)}} sort={o=>{setPage(0);arrange(o)}} turn={setPage}
  open={id=>{document.getElementById('scan')?.scrollIntoView();scan(id)}}/></>
}
