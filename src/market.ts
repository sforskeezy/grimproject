export type Candle={at:number;o:number;h:number;l:number;c:number;v:number}
export const candleURL=(pair:string,at:number)=>'https://api.geckoterminal.com/api/v2/networks/solana/pools/'+pair+'/ohlcv/minute?aggregate=1&limit=65&before_timestamp='+(Math.floor(at/60000)*60-1)+'&currency=usd&token=base'
export function readCandles(raw:any,mint:string,at:number){
 const list=raw?.data?.attributes?.ohlcv_list
 if(!Array.isArray(list)||raw?.meta?.base?.address&&raw.meta.base.address!==mint)return []
 const end=Math.floor(at/60000)*60000,points=new Map<number,Candle>()
 for(const a of list){
  if(!Array.isArray(a)||a.length<6||!a.slice(0,6).every(Number.isFinite))continue
  const [seconds,o,h,l,c,v]=a,t=seconds*1000
  if(t<end-3600000||t>=end||t%60000||l<=0||l>Math.min(o,c)||h<Math.max(o,c)||v<0)continue
  points.set(t,{at:t,o,h,l,c,v})
 }
 return [...points.values()].sort((a,b)=>a.at-b.at)
}
export function resolution(age:number){
 const h=3600000
 const intervals=[['minute',1,60000],['minute',5,300000],['minute',15,900000],['hour',1,h],['hour',4,h*4],['hour',12,h*12],['day',1,h*24]] as const
 const [period,mult,ms]=intervals.find(i=>age/i[2]<=540)??intervals.at(-1)!
 return {period,mult,ms,label:mult+period[0]}
}
// Candle sizes a visitor can pick. Without one, the size follows the pool's age.
export const frames={'1m':['minute',1,60000],'5m':['minute',5,300000],'15m':['minute',15,900000],'1h':['hour',1,3600000],'4h':['hour',4,14400000]} as const
export type Frame=keyof typeof frames
export const isFrame=(v:unknown):v is Frame=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(frames,v)
export function chartURL(pool:string,ms:number,before?:number,frame?:Frame){
 const interval=frame?{period:frames[frame][0],mult:frames[frame][1]}:resolution(ms)
 return 'https://api.geckoterminal.com/api/v2/networks/solana/pools/'+pool+'/ohlcv/'+interval.period+'?aggregate='+interval.mult+'&limit=1000'+(before?'&before_timestamp='+Math.floor(before/1000):'')
}
export function parseHistory(raw:any,mint:string,now:number){
 if(raw?.meta?.base?.address!==mint||!Array.isArray(raw?.data?.attributes?.ohlcv_list))return []
 const points=new Map<number,Candle>()
 for(const tuple of raw.data.attributes.ohlcv_list){
  if(!Array.isArray(tuple)||tuple.length<6||!tuple.slice(0,6).every(Number.isFinite))continue
  const [t,o,h,l,c,v]=tuple,at=t*1000
  if(at<=0||at>now||!Number.isSafeInteger(at)||l<=0||h<Math.max(o,c)||l>Math.min(o,c)||v<0)continue
  points.set(at,{at,o,h,l,c,v})
 }
 return [...points.values()].sort((a,b)=>a.at-b.at)
}
