export const validSig=(s:string)=>/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s)
export async function sha(bytes:Uint8Array){
 const digest=await crypto.subtle.digest('SHA-256',bytes.slice().buffer)
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function encodeWeights(w:Float32Array,at:number,trained:number){
 if(w.length!==256||!w.every(Number.isFinite))throw Error('Invalid model')
 const bytes=new Uint8Array(1024),view=new DataView(bytes.buffer)
 w.forEach((v,i)=>view.setFloat32(i*4,v,true))
 const hash=await sha(bytes)
 return Array.from({length:4},(_,i)=>['GRIM/v1','14x16x1-f32le',at,trained,hash,(i+1)+'/4',
  btoa(String.fromCharCode(...bytes.subarray(i*256,(i+1)*256)))].join('|'))
}
export async function decodeWeights(memos:string[]){
 if(memos.length!==4)throw Error('Missing parts')
 const parts=memos.map(m=>m.split('|')).sort((a,b)=>a[5].localeCompare(b[5]))
 const [,spec,at,n,hash]=parts[0]
 const prefix=parts[0].slice(0,5).join('|')
 if(parts[0][0]!=='GRIM/v1'||spec!=='14x16x1-f32le'||!Number.isSafeInteger(+at)||+at<=0||+at>Date.now()+60000||!Number.isSafeInteger(+n)||+n<=0)throw Error('Invalid model')
 const bytes=new Uint8Array(1024)
 for(const [i,p] of parts.entries()){
  if(p.length!==7||p.slice(0,5).join('|')!==prefix||p[5]!==(i+1)+'/4'||p[6].length!==344)throw Error('Unmatched pieces')
  const raw=atob(p[6])
  if(raw.length!==256)throw Error('Invalid size')
  bytes.set(Uint8Array.from(raw,c=>c.charCodeAt(0)),i*256)
 }
 if(await sha(bytes)!==hash)throw Error('Hash mismatch')
 const view=new DataView(bytes.buffer)
 const w=Float32Array.from({length:256},(_,i)=>view.getFloat32(i*4,true))
 if(!w.every(Number.isFinite))throw Error('Invalid weights')
 return {w,at:+at,trained:+n,hash}
}
