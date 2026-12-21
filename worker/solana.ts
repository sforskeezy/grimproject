// Read-only mainnet enrichment. This server never receives a key or signs a transaction.
async function rpc(method:string,params:unknown[]){
 const res=await fetch('https://api.mainnet-beta.solana.com',{method:'POST',signal:AbortSignal.timeout(4800),
  headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
 if(!res.ok)return null
 return (await res.json()).result?.value
}
export async function chainInfo(mint:string){
 const [account,largest]=await Promise.all([rpc('getAccountInfo',[mint,{encoding:'jsonParsed',commitment:'confirmed'}]).catch(()=>null),
  rpc('getTokenLargestAccounts',[mint,{commitment:'confirmed'}]).catch(()=>null)])
 const parsed=account?.data?.parsed,info=parsed?.info
 if(parsed?.type!=='mint'||!info?.isInitialized||!info.supply)return null
 const supply=Number(info.supply)
 const total=Array.isArray(largest)?largest.slice(0,10).reduce((sum,r)=>sum+Number(r.amount),0):NaN
 const top=total/supply
 return {top:Number.isFinite(top)&&top<=1&&top>=0?Math.round(top*1000)/10:null,mintable:!!info.mintAuthority,freezable:!!info.freezeAuthority}
}
