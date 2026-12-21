import {useEffect,useRef,useState} from 'react'
import type {Receipt} from './solana'
import {Button} from './components/ui/button'
const path='/solana.js'
const wallet=():Promise<typeof import('./solana')>=>import(path)
const storage='grim.receipts.v1'
function saved():Receipt[]{
 try{
  const records=JSON.parse(localStorage.getItem(storage)||'[]')
  return records.filter((r:Receipt)=>/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(r?.signature)&&typeof r.memo==='string'&&r.memo.startsWith('GRIM/v1|'))
 }catch{return []}
}
export function Proof({memo}:{memo:string}){
 const [record,set]=useState<Receipt|undefined>(()=>saved().find(r=>r.memo===memo))
 const [busy,wait]=useState(false),[note,say]=useState(''),[slot,finalize]=useState(0)
 const lock=useRef(false)
 const [frozen,freeze]=useState('')
 const content=record?.memo||frozen||memo
 async function check(r:Receipt){
  if(lock.current)return
  lock.current=true;wait(true)
  try{
   const slot=await (await wallet()).verify(r)
   if(slot&&slot>0){finalize(slot);say('Memo verified in finalized slot '+slot.toLocaleString()+'.')}
   else say(slot===null?'No finalized record yet. Check again shortly.':'Transaction failed or didn’t match this receipt.')
  }catch{say('Solana verification unavailable. Open Explorer or check again.')}
  finally{wait(false);lock.current=false}
 }
 async function sign(){
  if(lock.current||record)return
  lock.current=true;wait(true);freeze(content);say('Check mainnet and review the memo in Phantom.')
  try{
   const r=await (await wallet()).sign(content)
   set(r)
   try{localStorage.setItem(storage,JSON.stringify([r,...saved()].slice(0,25)))}catch{}
   say('Submitted. Waiting for finalization.')
  }catch(e){
   say(e instanceof Error&&e.message==='phantom'?'Open this site directly in a browser with Phantom enabled.':'No signature received. Check Phantom activity and your network before retrying.')
  }finally{wait(false);lock.current=false}
 }
 useEffect(()=>{
  if(record&&!slot){
   const id=setTimeout(()=>check(record),18000)
   return ()=>clearTimeout(id)
  }
 },[record,slot])
 return <details className="receipt" onToggle={e=>{if(!busy)freeze(e.currentTarget.open?memo:'')}}>
 <summary>Solana receipt <span>{slot?'Finalized':record?'Submitted':'Optional'}</span></summary>
 <p>Public, permanent mainnet memo. Your signing address and the text below will be visible to everyone. Phantom will ask you to approve the network fee in SOL. No token transfer.</p>
 {content!==memo&&<p>This receipt uses an earlier reading. {record?'':'Close and reopen for the latest one.'}</p>}
 <code>{content}</code>
 <div>{record?<><a href={'https://explorer.solana.com/tx/'+record.signature} target="_blank" rel="noreferrer">Open in Solana Explorer ↗</a>{!slot&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>check(record)}>Check status</Button>}</>:<Button size="sm" variant="outline" disabled={busy} onClick={sign}>Review in Phantom</Button>}</div>
 {note&&<p role="status">{note}</p>}
 </details>
}
