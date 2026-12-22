// GRIM's guess: will this coin lose half its value within six hours? Training
// (training/fate.mjs) and the site both read a coin through this one file.
// Bars are closed 15-minute USD candles: [seconds, open, high, low, close, volume].
export type Bar=[number,number,number,number,number,number]
export const step=900,ahead=24,least=8
export const names=['15m return','1h return','3h return','6h return','24h return','below its high','below its 6h high','above its 24h low','1h swing','6h swing','24h swing','1h volume','6h volume','24h volume','volume, 1h against 6h','volume, 6h against 24h','quiet quarter hours','hours since its high','age','volume in red candles, 1h','volume in red candles, 6h','market cap','biggest 15m drop in 6h','losing streak']
// A quiet quarter hour has no candle. Hold the last price through it.
export function fill(raw:Bar[],until?:number){
 const bars=raw.filter(b=>Array.isArray(b)&&b.length>=6&&b.every(Number.isFinite)&&b[0]%step===0&&b[3]>0&&b[2]>=Math.max(b[1],b[4])&&b[3]<=Math.min(b[1],b[4])&&b[5]>=0).sort((a,b)=>a[0]-b[0])
 const out:Bar[]=[]
 for(const b of bars){
  const last=out.at(-1)
  if(last&&b[0]<=last[0])continue
  if(last)for(let t=last[0]+step;t<b[0]&&out.length<4000;t+=step)out.push([t,last[4],last[4],last[4],last[4],0])
  out.push(b)
 }
 const last=out.at(-1)
 if(last&&until)for(let t=last[0]+step;t+step<=until&&out.length<4000;t+=step)out.push([t,last[4],last[4],last[4],last[4],0])
 return out
}
// What GRIM sees at the close of every bar. Nothing after that bar is ever read.
// `supply` turns a price into a market cap, `born` is when the pool opened, in seconds.
export function sights(b:Bar[],supply:number,born:number){
 const n=b.length,c=b.map(x=>x[4]),sum=[0],red=[0],sq=[0],still=[0]
 let top=0,topAt=0
 for(let i=0;i<n;i++){
  const r=i?Math.log(c[i]/c[i-1]):Math.log(c[i]/b[i][1])
  sum.push(sum[i]+b[i][5]);red.push(red[i]+(c[i]<b[i][1]?b[i][5]:0));sq.push(sq[i]+r*r);still.push(still[i]+(b[i][5]?0:1))
 }
 const over=(a:number[],i:number,k:number)=>a[i+1]-a[Math.max(0,i+1-k)]
 return b.map((bar,i)=>{
  if(bar[2]>=top){top=bar[2];topAt=i}
  if(i<least-1)return null
  const ret=(k:number)=>Math.log(c[i]/(i>=k?c[i-k]:b[0][1]))
  let high6=0,low24=Infinity,worst=0,losing=0
  for(let j=Math.max(0,i-95);j<=i;j++){
   low24=Math.min(low24,b[j][3])
   if(j>i-24){high6=Math.max(high6,b[j][2]);worst=Math.min(worst,Math.log(c[j]/b[j][1]))}
  }
  while(losing<12&&i-losing>0&&c[i-losing]<c[i-losing-1])losing++
  const v1=over(sum,i,4),v6=over(sum,i,24),v24=over(sum,i,96),k6=Math.min(24,i+1),k24=Math.min(96,i+1)
  const l1=Math.log1p(v1),l6=Math.log1p(v6),l24=Math.log1p(v24)
  return [ret(1),ret(4),ret(12),ret(24),ret(96),Math.log(c[i]/top),Math.log(c[i]/high6),Math.log(c[i]/low24),
   Math.sqrt(over(sq,i,4)/4),Math.sqrt(over(sq,i,24)/k6),Math.sqrt(over(sq,i,96)/k24),l1,l6,l24,l1-Math.log1p(v6*4/k6),Math.log1p(v6*4/k6)-Math.log1p(v24*4/k24),
   over(still,i,24)/k6,Math.log1p((i-topAt)/4),Math.log1p(Math.min(480,Math.max(0,(bar[0]+step-born)/3600))),
   v1?over(red,i,4)/v1:.5,v6?over(red,i,24)/v6:.5,Math.log(c[i]*supply),worst,losing]
 })
}
// Only judge a coin that is still worth something and still trading. A big market cap
// with hardly any trades behind it is just a number, so volume has to keep up with it.
export const alive=(x:number[])=>x[21]>=Math.log(10000)&&x[12]>=Math.log1p(200)&&x[12]>=x[21]+Math.log(.002)
// A few hundred small trees, added up. Each node is four numbers: input, limit,
// and where to go below or above it. A leaf is -1 and its share of the score.
export type Fit={start:number;trees:number[][];bend:[number,number];alarm:number;calm:number}
export function guess(f:Fit,x:number[]){
 let z=f.start
 for(const t of f.trees){let i=0;while(t[i]>=0)i=4*(x[t[i]]<=t[i+1]?t[i+2]:t[i+3]);z+=t[i+1]}
 return 1/(1+Math.exp(-(f.bend[0]+f.bend[1]*z)))
}
export type Risk={at:number;p:number}
export function risks(f:Fit,raw:Bar[],supply:number,born:number,until:number):Risk[]{
 const b=fill(raw,until)
 return sights(b,supply,born).flatMap((x,i)=>x&&alive(x)?[{at:(b[i][0]+step)*1000,p:guess(f,x)}]:[])
}
// A warning starts when the risk passes the alarm. It has to calm down before he can warn again.
export function warnings(f:Pick<Fit,'alarm'|'calm'>,rows:Risk[]){
 const out:Risk[]=[];let on=false
 for(const r of rows){if(!on&&r.p>=f.alarm){on=true;out.push(r)}else if(on&&r.p<f.calm)on=false}
 return out
}
