import {useState,useEffect,useMemo} from 'react'
import {predict,percent,type Round} from './brain'
import type {Receipt} from './solana'
import {decodeWeights,validSig} from './checkpoint'
import {Button} from './components/ui/button'
import {stamp} from './replay'
const path='/solana.js'
const client=():Promise<typeof import('./solana')>=>import(path)
const key='grim.checkpoint.v1'
type Bundle={memos:string[];tx:Receipt[]}
function saved():Bundle|undefined{
 try{
  const v=JSON.parse(localStorage.getItem(key)||'null')
  if(v?.memos?.length===4&&Array.isArray(v.tx)&&v.tx.every((r:Receipt,i:number)=>validSig(r.signature)&&r.memo===v.memos[i]&&r.signer===v.tx[0].signer))return v
 }catch{}
}
type Readback=Awaited<ReturnType<typeof decodeWeights>>&{signer:string;slots:number[];ids:string[]}
function explorer(id:string){return 'https://explorer.solana.com/tx/'+id}
export function Reader({log,expected,ids}:{log:Round[];expected?:string;ids?:string[]}){
 const [value,input]=useState(ids?.join(' ')??''),[busy,wait]=useState(false),[note,say]=useState('')
 const [data,load]=useState<Readback|null>(null),[index,pick]=useState(0)
 const [copied,copy]=useState(false)
 async function check(){
  const list=ids??value.trim().split(/[\s,]+/)
  if(list.length!==4||new Set(list).size!==4||!list.every(validSig)){say('Enter four different Solana transaction signatures.');return}
  load(null);wait(true);say('Reading finalized transactions…')
  try{
   const provider=await client()
   const parts=[]
   for(const id of list)parts.push(await provider.readMemo(id))
   const signer=parts[0].signer
   if(parts.some(p=>p.signer!==signer))throw Error()
   const snapshot=await decodeWeights(parts.map(p=>p.memo))
   if(expected&&snapshot.hash!==expected)throw Error()
   load({...snapshot,signer,slots:parts.map(p=>p.slot),ids:list})
   say('')
  }catch{say('Unable to verify all four parts. Check finalization, signer and RPC availability.')}
  finally{wait(false)}
 }
 useEffect(()=>{if(ids?.length===4)check()},[])
 const round=log[index]??log[0]
 const url=data?location.origin+'/#lab?tx='+data.ids.join(','):''
 return <div className="chain-box">
 {!ids&&<textarea aria-label="Four Solana transaction signatures" placeholder="Paste four transaction signatures" value={value} onChange={e=>{input(e.target.value);load(null)}}/>}
 <Button size="sm" variant="outline" onClick={check} disabled={busy}>{busy?'Reading Solana…':'Load from Solana'}</Button>
 <p role="status">{note}</p>
 {data&&<>
 <p className="mint">4 finalized memos · 256 weights recovered</p>
 <p>Checkpoint {stamp(data.at)} · {data.trained.toLocaleString()} reported samples</p>
 <code>Signer {data.signer}<br/>SHA-256 {data.hash}</code>
 <div className="slots">{data.slots.map((n,i)=><a href={explorer(data.ids[i])} key={i} target="_blank" rel="noreferrer">Slot {n} ↗</a>)}</div>
 {round&&<><p>Run the recovered model on a recorded input</p>
 <select aria-label="Recorded input" value={index} onChange={e=>pick(+e.target.value)}>{log.map((r,i)=><option value={i} key={r.id}>${r.name} · {stamp(r.at)}</option>)}</select>
 <p>Quiet probability <strong>{percent(predict(data.w,round.vals).p)}</strong> · actual buys {round.result}. This retrospective score may use training data.</p></>}
 <button className="run-tape" onClick={()=>navigator.clipboard.writeText(url).then(()=>copy(true)).catch(()=>say(url))}>{copied?'Copied':'Copy checkpoint link'}</button>
 </>}
 </div>
}
export function Publisher({memos,log}:{memos:string[];log:Round[]}){
 const prior=useMemo(()=>saved(),[])
 const [state,set]=useState<Bundle>(()=>prior?.memos.join()===memos.join()?prior:{memos,tx:[]})
 const [busy,wait]=useState(false),[note,say]=useState('')
 const count=state.tx.length
 const older=state.memos.join()!==memos.join()
 const hash=state.memos[0].split('|')[4]
 async function publish(){
  if(busy||count>=4)return
  wait(true);say('Review the public memo in Phantom.')
  try{
   await decodeWeights(state.memos)
   const receipt=await (await client()).sign(state.memos[count],state.tx[0]?.signer)
   const next={...state,tx:[...state.tx,receipt]}
   set(next);say('Submitted. Finalization is checked on readback.')
   try{localStorage.setItem(key,JSON.stringify(next))}catch{say('Save each signature before leaving. Browser storage is unavailable.')}
  }catch(e){
   const reason=e instanceof Error?e.message:''
   say(reason==='phantom'?'Open GRIM directly in a browser with Phantom.':reason==='signer'?'Use the same account for every part.':'No signature received. Check your wallet before retrying.')
  }finally{wait(false)}
 }
 return <details className="receipt">
 <summary>Publish weights to Solana</summary>
 <p>Four public mainnet memos hold 64 weights each. Approve each separately in Phantom. Each costs a SOL network fee and reveals your wallet address. No token transfer.</p>
 {prior&&prior.tx.length>0&&!older&&prior.memos.join()!==memos.join()&&<p><button className="hot" disabled={busy||count>0} onClick={()=>{set(prior);say('')}}>Open previous publication</button> · Starting a new one replaces the locally saved links.</p>}
 {older&&<p>Prior checkpoint · {stamp(+state.memos[0].split('|')[2])} · {state.memos[0].split('|')[3]} reported rounds</p>}
 <div className="pieces">{state.memos.map((m,i)=><div key={m}><b>{i*64+1}–{i*64+64}</b>
 {state.tx[i]?<a href={explorer(state.tx[i].signature)} target="_blank" rel="noreferrer">Sent ↗</a>:<small>{count===i?'Ready':'Pending'}</small>}</div>)}</div>
 {count<4?<><code>{state.memos[count]}</code><Button size="sm" variant="outline" onClick={publish} disabled={busy}>Review part {count+1} of 4 in Phantom</Button></>:<Reader log={log} ids={state.tx.map(r=>r.signature)} expected={hash}/>}
 <p role="status">{note}</p>
 </details>
}
