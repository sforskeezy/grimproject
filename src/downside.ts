// All series are chronological, complete, closed USD hourly candles.
export type Bar=[number,number,number,number,number,number]
export type Fit={center:number[],scale:number[],w:number[]}
export const hour=3600
export const names=['1h log return','6h log return','24h log return','6h RMS','24h RMS','distance below 24h high','24h range','6h volume share','log USD volume','1h volume share']
export function validBar(a:Bar){
 return Array.isArray(a)&&a.length===6&&a.every(Number.isFinite)&&a[0]>0&&a[0]%hour===0&&
  a[3]>0&&a[3]<=Math.min(a[1],a[4])&&a[2]>=Math.max(a[1],a[4])&&a[5]>=0
}
export function history(bars:Bar[]){
 if(bars.length!==24||!bars.every((x,i)=>validBar(x)&&(!i||x[0]-bars[i-1][0]===hour)))return null
 const last=bars[23][4],hi=Math.max(...bars.map(x=>x[2])),lo=Math.min(...bars.map(x=>x[3]))
 const ret=(n:number)=>Math.log(last/bars[24-n][1])
 const rms=(n:number)=>Math.sqrt(bars.slice(-n).reduce((s,b)=>s+Math.log(b[4]/b[1])**2,0)/n)
 const vol=(n:number)=>bars.slice(-n).reduce((s,b)=>s+b[5],0)
 const total=vol(24)
 if(total<=0)return null
 const x=[ret(1),ret(6),ret(24),rms(6),rms(24),Math.log(last/hi),Math.log(hi/lo),vol(6)/total,Math.log1p(total),vol(1)/total]
 return x.every(Number.isFinite)?x:null
}
export function example(bars:Bar[]){
 if(bars.length!==30)return null
 const x=history(bars.slice(0,24))
 if(!x||!bars.slice(24).every((b,i)=>validBar(b)&&b[0]===bars[23][0]+(i+1)*hour))return null
 return {x,asOf:bars[24][0],end:bars[29][0]+hour,y:Number(bars.slice(24).some(b=>b[3]<=bars[23][4]*.9))}
}
export function normalize(f:Fit,x:number[]){return [1,...x.map((v,j)=>Math.max(-5,Math.min(5,(v-f.center[j])/f.scale[j])))]}
export function probability(f:Fit,x:number[]){return 1/(1+Math.exp(-normalize(f,x).reduce((s,v,j)=>s+f.w[j]*v,0)))}
