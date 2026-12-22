import {useReflections} from './clouds'
import study from "./downside-fit.json"
import {Holiday} from './season'
import {DocMark} from './mark'
import {ReplayLibrary} from './replay'
import {useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Search,ChevronDown} from 'lucide-react'
import {Button} from './components/ui/button'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import './style.css'
import './docs.css'
import './sky.css'
import './nav.css'
import './play.css'
import {Scholar} from './scholar'
import {art} from './art'

const groups=[
 {title:'Get started',items:[['overview','What is GRIM?'],['scanner','Scan a coin'],['lifespan','When tracking starts']]},
 {title:'The Graveyard',items:[['wallets','Which coins he follows'],['verdicts','Death & revival'],['data','Data & coverage']]},
 {title:'Model',items:[['lab','Market replay'],['proof','The model']]}
]
const topics=groups.flatMap(g=>g.items)
function Index({active,close}:{active:string;close?:()=>void}){
 return <div className="guide-index">{groups.map(group=><div key={group.title}><b>{group.title}</b>
 {group.items.map(([id,name])=><a href={'#'+id} key={id} onClick={close} aria-current={id===active?'location':undefined}>{name}</a>)}</div>)}</div>
}
function SearchDocs({open,toggle}:{open:boolean;toggle:(v:boolean)=>void}){
 const [term,change]=useState('')
 const matches=topics.filter(([id,name])=>{
  const body=(name+' '+(document.getElementById(id)?.textContent||'')).toLowerCase()
  return term.toLowerCase().trim().split(/\s+/).every(word=>word==='ca'?/\bca\b/.test(body):body.includes(word))
 })
 const close=()=>{toggle(false);change('')}
 return <Dialog open={open} onOpenChange={v=>{if(!v)close()}}><DialogContent aria-describedby="doc-find-help">
 <DialogTitle>Search docs</DialogTitle><DialogDescription id="doc-find-help">Find a topic or search the guide.</DialogDescription>
 <input className="find-input" autoComplete="off" placeholder="Try liquidity, CA, or revival" aria-label="Search documentation" value={term} onChange={e=>change(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&matches.length){location.hash=matches[0][0];close()}}}/>
 <div className="find-results">{matches.map(([id,name])=><a key={id} href={'#'+id} onClick={close}>{name}</a>)}{!matches.length&&<p>No matches. Try another keyword.</p>}</div></DialogContent></Dialog>
}
function Docs(){
 useReflections()
 const [active,setActive]=useState('overview'),[search,toggle]=useState(false),[menu,expand]=useState(false)
 useEffect(()=>{
  const jump=()=>document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'instant'})
  const scroll=()=>{
   const ids=topics.filter(([id])=>document.getElementById(id)!.getBoundingClientRect().top<=Math.max(165,innerHeight*.24))
   setActive(innerHeight+scrollY>=document.documentElement.scrollHeight-5?'proof':ids.at(-1)?.[0]??'overview')
  }
  const key=(e:KeyboardEvent)=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();expand(false);toggle(true)}
   if(e.key==='Escape')expand(false)
  }
  const raf=requestAnimationFrame(()=>{jump();scroll()})
  addEventListener('keydown',key);addEventListener('scroll',scroll,{passive:true})
  return ()=>{cancelAnimationFrame(raf);removeEventListener('keydown',key);removeEventListener('scroll',scroll)}
 },[])
 return <div className="docs"><Holiday/>
 <header className="guide-header"><div className="guide-bar">
 <div className="guide-lockup"><a className="logo" href="/"><img src={art('/hood.svg')} alt=""/>GRIM</a><a href="/docs"><DocMark/>Docs</a></div>
 <button className="guide-find" aria-label="Search docs" onClick={()=>{expand(false);toggle(true)}}><Search size={17}/><span>Search docs</span><kbd>{/Mac/.test(navigator.platform)?'⌘':'Ctrl'} K</kbd></button>
 <Button asChild size="sm"><a href="/#scan">Scan a coin</a></Button>
 </div>
 <div className="guide-mobile"><button aria-expanded={menu} onClick={()=>expand(!menu)}>Contents <span>{topics.find(([id])=>id===active)?.[1]}</span><ChevronDown size={17}/></button>
 {menu&&<Index active={active} close={()=>expand(false)}/>}</div></header>
 <div className="guide-grid">
 <aside aria-label="Guide contents"><Index active={active}/></aside>
 <main className="guide-copy">
 <section id="overview"><div>
 <h1>What is GRIM<span>?</span></h1>
 <p className="guide-lead">GRIM tracks Solana memecoins to spot collapses and recoveries. Paste a mint address to see how far a coin has fallen, whether buyers are still active and how the move played out.</p></div>
 <Scholar/>
 </section>
 <section id="scanner"><h2>Scan a coin</h2>
 <p>Paste the Solana mint address (CA) into <a href="/#scan">Scan a coin</a>. Check the timestamp, distance from peak and last hour of buys and sells. Press play to see the pool’s candles from the earliest available trade.</p>
 <p><strong>Chart markers.</strong> Tap a label below the chart to find that moment. The eye marks when public tracking began. The mountain marks the highest price on the chart, and the down arrow marks the first candle that closed at least 80% below that peak. The skull marks the start of a confirmed death. The up arrow marks a revival.</p>
 </section>
 <section id="lifespan"><h2>When tracking starts</h2>
 <p>GRIM starts a record the first time he sees a market cap of $20,000 or more. The scanner can show smaller coins without adding them to the tracker.</p>
 </section>
 <section id="wallets"><h2>Which coins he follows</h2>
 <p>Before GRIM opens a record, he looks up who holds the coin. If it fails, he doesn’t follow it, and the scan tells you why. Everything else that reaches $20K gets a record.</p>
 <dl className="definitions">{[
 ['Never followed','It already rugged, more coins can be minted, wallets can be frozen, transfers are taxed, the creator has rugged before or still holds over 10%, or the liquidity can be pulled.'],
 ['Not yet','One wallet holds over 25%, ten wallets hold over 45%, the pool is too thin, or there are fewer than 200 holders. He looks again within the hour.']
 ].map(([label,copy])=><div key={label}><dt>{label}</dt><dd>{copy}</dd></div>)}</dl>
 <p>Pools, lockers and exchanges known to RugCheck don’t count as wallets. A pass is not a promise: holders can still sell.</p>
 <p>The Graveyard opens on this month’s biggest fallen coins. Their peaks come from market history. Coins under “On watch” are the ones GRIM followed himself.</p>
 </section>
 <section id="verdicts"><h2>Death &amp; revival</h2>
 <dl className="definitions">{[
 ['Critical','Down at least 80% from the highest cap GRIM has seen.',20],
 ['Presumed dead','Down at least 95%, with five or fewer buys and $250 or less in hourly volume.',5],
 ['Confirmed dead','All three conditions hold across 24 hours of readings. A gap over 2½ hours restarts the clock.',0],
 ['Revived','Back to at least 20% of peak, with ten or more buys and $500 or more in hourly volume for an hour.',34]
 ].map(([label,copy,left])=><div key={label}><i aria-hidden><i style={{width:left+'%'}}/></i><dt>{label}</dt><dd>{copy}</dd></div>)}</dl>
 </section>
 <section id="data"><h2>Data &amp; coverage</h2>
 <p>Prices come from DEX Screener and GeckoTerminal. GRIM uses each coin’s most liquid eligible pool and its reported market cap.</p>
 <ul>
 <li>While the homepage is open, he listens for PumpPortal launches and migrations and rechecks up to 120 candidates about every five seconds.</li>
 <li>When a coin crosses $20K, the server checks the price itself before starting a record.</li>
 <li>Full sweeps run once a minute on the open page and hourly in the background.</li>
 </ul>
 <p>This is sampling, so cached prices and feed outages can delay or miss a crossing.</p>
 </section>
 <section id="lab"><h2>Market replay</h2>
 <p>Watch Claudia trade from the opening of its PumpSwap pool. Drag the playhead to any candle.</p>
 <ReplayLibrary/>
 <details><summary>Where does the chart start?</summary><p>Each candle shows the open, high, low and close for a trading interval. GRIM starts with the earliest candle available for the selected pool. Trades on a bonding curve or in an earlier pool may predate the chart.</p></details>
 </section>
 <section id="proof"><h2>The models</h2>
 <p><strong>Six-hour price study.</strong> Given 24 closed hourly candles, will price touch 10% below the last close in the next six hours?</p>
 <p>{study.pools.length} Solana pools · {study.candles.toLocaleString()} hourly candles · {study.windows.toLocaleString()} overlapping examples. The 30-day sample ends {new Date(study.stop*1000).toLocaleDateString('en-US',{timeZone:'America/New_York',month:'long',day:'numeric',year:'numeric'})} ET.</p>
 <details><summary>How did it perform?</summary>
 <p>On {study.test.count.toLocaleString()} windows from the last seven days, the Brier score was {study.test.brier.toFixed(4)}. Predicting the training average every time scored {study.test.baseline.toFixed(4)}. Lower scores mean smaller probability errors.</p>
 <p>We trained on earlier windows only, excluding any that straddled the test boundary. We then refit on the full sample, including additional monthly winners. Pools were selected from available active markets, so the test can overrepresent survivors. Overlapping windows share trades. These results do not validate death predictions.</p>
 <p><a href="/api/downside">See the pool addresses, dates and model weights ↗</a></p></details>
 <h3>Five-minute buy activity</h3>
 <p>GRIM hides the final five minutes of a trading hour and predicts whether the pool saw fewer than ten buys. He checks the answer and updates 256 weights. The score measures trading activity. Death and revival follow the rules above.</p>
 <p>Some stretches are mostly quiet, and then always guessing “quiet” scores well too. Judge him against that, not a coin flip.</p>
 <p><a href="/#lab">Inspect the weights</a> to replay every training batch and verify the saved values. Training happens off-chain.</p>
 </section>
 <div className="guide-end"><a href="#overview">Back to top</a><Button asChild><a href="/#scan">Scan a coin</a></Button></div>
 </main></div>
 <SearchDocs open={search} toggle={toggle}/></div>
}
createRoot(document.getElementById('root')!).render(<Docs/>)
