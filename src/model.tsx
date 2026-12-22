import {useEffect,useMemo,useRef,useState} from 'react'
import {predict} from './brain'
import type {Shared} from '../worker/service'
import {Stamp} from './brand'
import {Count} from './play'
import {Tangle} from './tangle'

const money=(v:number)=>'$'+(v>=1e6?(v/1e6).toFixed(1)+'M':v>=1000?(v/1000).toFixed(1)+'K':Math.round(v))
// His 14 inputs in six plain groups. The first four are each read over three windows.
export const groups=[[0,4,8],[1,5,9],[2,6,10],[3,7,11],[12],[13]]
const none:number[]=[]

// GRIM's network, drawn strand by strand from the live weights. Unplugging an
// input really does run the model without it.
export function Model({shared,offline,inspect}:{shared:Shared|null;offline:boolean;inspect:()=>void}){
 const [mint,choose]=useState(''),[off,unplug]=useState(none),[hot,point]=useState(-1)
 const coins=useMemo(()=>{
  const seen=new Set<string>(),all=(shared?.log??[]).slice().reverse().filter(c=>!seen.has(c.mint)&&seen.add(c.mint)),busy=all.filter(c=>c.buys>=10)
  return (busy.length>3?busy:all).slice(0,7)
 },[shared])
 const w=useMemo(()=>shared?Float32Array.from(shared.weights):null,[shared]),r=coins.find(c=>c.mint===mint)??coins[0]
 const vals=useMemo(()=>r?r.vals.map((v,j)=>off.some(g=>groups[g].includes(j))?0:v):null,[r,off])
 const p=w&&vals?predict(w,vals).p*100:null,moved=w&&r&&p!==null?Math.round((p-predict(w,r.vals).p*100)*10)/10:0
 const total=r?r.buys+r.sells:0,rows:[string,string][]=r?[['Buys',r.buys.toLocaleString('en-US')],['Sells',r.sells.toLocaleString('en-US')],['Volume',money(r.volume)],['Buy share',Math.round(r.buys/(total||1)*100)+'%'],['Trade size',money(r.volume/(total||1))],['Pace',r.vals[13]>.15?'Rising':r.vals[13]<-.15?'Falling':'Steady']]:[]
 if(!w||!r||!vals||p===null)return <div className="tangle"><p className="tangle-wait">{offline?'GRIM’s model is offline right now.':'Untangling…'}</p></div>
 return <>
 <div className="tangle">
 <Tangle w={w} vals={vals} off={off} hot={hot}/>
 <ul className="plugs">{rows.map(([name,value],g)=>{
  const out=off.includes(g)
  return <li key={name}><button aria-pressed={!out} aria-label={name+', '+value+(out?', unplugged':', plugged in')} onPointerEnter={e=>{if(e.pointerType==='mouse')point(g)}} onPointerLeave={()=>point(-1)} onClick={()=>unplug(all=>all.includes(g)?all.filter(x=>x!==g):[...all,g])}><span>{name}<b>{value}</b></span><i/></button></li>})}</ul>
 <div className="guess"><strong><Count value={p} format={v=>v.toFixed(1)}/><i>%</i></strong><p>chance ${r.name} goes quiet</p>
 <small aria-live="polite">{off.length?<><b>{moved?Math.abs(moved).toFixed(1)+' points '+(moved<0?'lower':'higher'):'No real change'}</b> without {off.length===1?rows[off[0]][0].toLowerCase():'those '+off.length}.</>:<>Quiet means under 10 buys in five minutes. It had {r.result.toLocaleString('en-US')}.</>}</small></div>
 </div>
 <div className="tangle-foot"><div role="group" aria-label="Coin">{coins.map(c=><button key={c.mint} aria-pressed={c.mint===r.mint} aria-label={'$'+c.name} title={'$'+c.name} onClick={()=>choose(c.mint)}><Stamp c={c}/></button>)}</div>
 <p className="strand-key"><span>Buying</span><span>Quiet</span></p>
 <button className="peek-in" onClick={inspect}>See all 256 weights</button></div>
 </>
}
