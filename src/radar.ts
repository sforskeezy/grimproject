import {useEffect,useState} from 'react'
import {publicQuotes} from './prices'
import {RadarQueue} from './radar-queue'

type Status={at:number;seen:number;waiting:number;stream:boolean}
export function useRadar(activeMint:string,refresh:()=>void){
 const [status,show]=useState<Status>({at:0,seen:0,waiting:0,stream:false})
 const [queue]=useState(()=>new RadarQueue())
 useEffect(()=>{queue.add(activeMint,Date.now(),true)},[activeMint,queue])
 useEffect(()=>{
  const stop=new AbortController(),hints=new Set<string>()
  let socket:WebSocket|undefined,reconnect=0,timer=0,busy=false,discovering=false,stream=false,backoff=3000,readyAt=0
  const visible=()=>!document.hidden&&!stop.signal.aborted
  const add=(id:unknown,priority=false)=>queue.add(id,Date.now(),priority)
  function connect(){
   if(!visible()||socket||!window.WebSocket)return
   // Discovery only. Neither paid trades nor wallets are used.
   let ws:WebSocket
   try{ws=new WebSocket('wss://pumpportal.fun/api/data')}catch{return}
   socket=ws
   ws.onopen=()=>{
    if(socket!==ws)return
    for(const method of ['subscribeNewToken','subscribeMigration'])ws.send(JSON.stringify({method}))
   }
   ws.onmessage=e=>{
    if(socket!==ws)return
    try{
     const msg=JSON.parse(e.data)
     if(msg.mint||/subscribed/i.test(msg.message||'')){stream=true;backoff=3000}
     if(msg.mint)add(msg.mint,true)
    }catch{}
   }
   ws.onclose=()=>{
    if(socket!==ws)return
    socket=undefined;stream=false
    if(visible()){reconnect=window.setTimeout(connect,backoff);backoff=Math.min(60000,backoff*2)}
   }
  }
  async function discover(){
   if(!visible()||discovering)return
   discovering=true
   const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(8000)])
   await Promise.allSettled(['token-profiles/latest/v1','token-boosts/latest/v1','community-takeovers/latest/v1',''].map(async path=>{
    const res=await fetch(path?'https://api.dexscreener.com/'+path:'/api/watch?candidates=1',{signal,credentials:path?'omit':'same-origin',referrerPolicy:'no-referrer',cache:'no-store'})
    if(!res.ok)return
    const data=await res.json()
    if(!path){for(const id of data.mints)add(id);return}
    for(const item of data)if(item.chainId==='solana')add(item.tokenAddress)
   }))
   discovering=false
   if(visible()&&!busy)void poll()
  }
  async function poll(){
   if(!visible()||busy)return
   clearTimeout(timer)
   const start=Date.now(),ids=queue.select(start)
   busy=true
   try{
    const batches=Array.from({length:Math.ceil(ids.length/30)},(_,i)=>ids.slice(i*30,i*30+30))
    const samples=(await Promise.all(batches.map(async batch=>{
     try{return [...(await publicQuotes(batch,stop.signal)).values()]}catch{return []}
    }))).flat()
    if(!visible())return
    for(const id of queue.update(samples))hints.add(id)
    for(const id of hints)if(!queue.pending.has(id))hints.delete(id)
    const crossed=[...hints].slice(0,30)
    if(crossed.length&&Date.now()>=readyAt){
     // The only information sent back is mint IDs. The server obtains its own quotes.
     try{
      const reply=await fetch('/api/watch?cross='+crossed.join(','),{method:'POST',headers:{'X-Grim-Task':'watch'},signal:AbortSignal.any([stop.signal,AbortSignal.timeout(7000)])})
      if(!reply.ok)throw Error()
      const result=await reply.json()
      queue.finish([...result.tracked,...(result.recorded??[])])
      for(const id of crossed)hints.delete(id)
      for(const id of result.retry??[])hints.add(id)
      if(result.retry?.length)readyAt=Date.now()+10000
      if(result.added&&!stop.signal.aborted)refresh()
     }catch{
      readyAt=Date.now()+15000
      for(const id of crossed){hints.delete(id);hints.add(id)}
     }
    }
    if(visible()&&ids.length)show({at:Date.now(),seen:samples.length,waiting:hints.size,stream})
   }finally{
    busy=false
    if(visible())timer=window.setTimeout(poll,Math.max(500,5000-(Date.now()-start)))
   }
  }
  function toggle(){
   clearTimeout(timer);clearTimeout(reconnect)
   if(visible()){connect();void discover();void poll()}
   else{const old=socket;socket=undefined;old?.close();stream=false}
  }
  const id=setInterval(discover,15000)
  document.addEventListener('visibilitychange',toggle)
  toggle()
  return ()=>{stop.abort();clearInterval(id);document.removeEventListener('visibilitychange',toggle);toggle()}
 },[queue])
 return status
}
