import model from '../src/downside-fit.json'
import {history,hour,validBar,probability,type Bar} from '../src/downside'
import {validMint} from './life'
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}})
export async function downside(u:URL){
 const mint=u.searchParams.get('mint'),pair=u.searchParams.get('pair')
 if(mint===null&&pair===null)return json(model)
 if(!validMint(mint)||!validMint(pair))return json({error:'Supply both the Solana mint and the pool.'},400)
 // Price history has no transaction counts, so it never enters the five-minute model.
 const asOf=Math.floor(Date.now()/(hour*1000))*hour
 try{
  const r=await fetch('https://api.geckoterminal.com/api/v2/networks/solana/pools/'+pair+'/ohlcv/hour?aggregate=1&limit=30',{signal:AbortSignal.timeout(8000),credentials:'omit'})
  if(!r.ok)throw Error()
  const raw=await r.json()
  if(raw.meta?.base?.address!==mint)return json({error:'Pool and mint do not match.'},422)
  const bars:Bar[]=raw.data.attributes.ohlcv_list.filter((b:Bar)=>validBar(b)&&b[0]>=asOf-24*hour&&b[0]<asOf).sort((a:Bar,b:Bar)=>a[0]-b[0])
  const features=history(bars)
  if(!features)return json({error:'Requires 24 consecutive closed hourly candles.'},422)
  return json({mint,pair,asOf:asOf*1000,referenceUSD:bars[23][4],through:(asOf+6*hour)*1000,experimental:true,
   target:model.target,probability:probability(model.fit,features),trainingEnd:model.stop*1000})
 }catch{return json({error:'No current hourly history available.'},503)}
}
