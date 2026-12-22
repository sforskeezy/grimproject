import {useEffect,useRef,useState} from 'react'
import {Copy,Check} from 'lucide-react'
import {mint,copyMint} from './address'
import {claudia} from './featured'
import {art} from './art'

const markets:Record<string,[string,string]>={
 raydium:['Raydium','raydium'],raydiumcpmm:['Raydium','raydium'],launchlab:['LaunchLab','launchlab'],
 pumpswap:['PumpSwap','pumpswap'],pumpfun:['pump.fun','pumpfun'],meteora:['Meteora','meteora'],
 meteoradbc:['Meteora DBC','meteoradbc'],meteoraamm:['Meteora','meteora'],orca:['Orca','orca'],heaven:['Heaven','heaven']
}
export function Exchange({market}:{market:string}){
 const brand=Object.hasOwn(markets,market)?markets[market]:undefined
 return <span className="exchange">{brand&&<img src={art('/dex/'+brand[1]+'.webp')} width={22} height={22} alt=""/>}<span>{brand?.[0]??market}</span></span>
}
export function Stamp({c}:{c:{mint:string;name:string;icon?:string}}){
 const [failed,fail]=useState('')
 const source=c.mint===claudia?art('/claudia.webp'):c.icon&&/^[\w-]{6,80}$/.test(c.icon)?'https://cdn.dexscreener.com/cms/images/'+c.icon+'?width=128&height=128&quality=95&format=auto':''
 const byMint='https://dd.dexscreener.com/ds-data/tokens/solana/'+c.mint+'.png?size=lg'
 const src=source&&failed!==source&&failed!==byMint?source:failed!==byMint?byMint:''
 const hue=Array.from(c.mint).reduce((n,b)=>(n*31+b.charCodeAt(0))%360,0)
 return <span className="stamp" aria-hidden style={{'--tone':hue} as React.CSSProperties}>{c.name.slice(0,2)}
 {src&&<img alt="" loading="lazy" referrerPolicy="no-referrer" key={src} src={src} onError={()=>fail(src)}/>}</span>
}

export function Address(){
 const [status,set]=useState<'idle'|'copied'|'manual'>('idle')
 const timer=useRef(0)
 useEffect(()=>()=>clearTimeout(timer.current),[])
 const copy=async()=>{
  clearTimeout(timer.current)
  try{
   await copyMint(navigator.clipboard)
  }catch{
   const area=document.createElement('textarea')
   area.value=mint;area.style.cssText='position:fixed;left:-9999px;top:0'
   document.body.append(area);area.select()
   let ok=false
   try{ok=document.execCommand('copy')}catch{}
   area.remove()
   if(!ok){set('manual');return}
  }
  set('copied')
  timer.current=window.setTimeout(()=>set('idle'),2200)
 }
 return <div className="credit">
 <span>Solana market data from <a href="https://dexscreener.com/solana" target="_blank" rel="noopener noreferrer">DEX Screener</a></span>
 <button type="button" className="contract" onClick={copy} title={mint} aria-label="Copy placeholder contract address">
 <img alt="" width="18" height="18" src={art('/dex/pumpfun.webp')}/>
 <span>CA: {mint.slice(0,8)}…{mint.slice(-8)}</span>
 {status==='copied'?<Check size={15}/>:<Copy size={15}/>}
 <small aria-live="polite">{status==='copied'?'Copied!':'Placeholder'}</small></button>
 {status==='manual'&&<input aria-label="Select and copy the placeholder address" value={mint} readOnly autoFocus onFocus={e=>e.target.select()}/>}
 </div>
}
