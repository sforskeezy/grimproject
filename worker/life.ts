// Lifetimes begin at the first qualifying observation, never at an inferred launch time.
export const H=3600000, MIN=60000, threshold=20000, gap=2.5*H
export type Sample={icon?:string;priceUsd?:number;mint:string;name:string;pair:string;dex:string;at:number;cap:number;liq:number|null;buys:number;sells:number;volume:number;age:number|null}
export type Phase='Tracking'|'Critical'|'Presumed dead'|'Confirmed dead'|'Revived'
export type Cohort={mint:string;start:number;features:number[];end:number;event:number|null;pattern:string|null;closed:boolean}
export type Life={last:Sample;start:number;firstCap:number;peak:number;peakLiq:number|null;status:Phase;since:number|null;recovery:number|null;death:number|null;confirmed:number|null;revived:number|null;count:number;pattern:string|null;cohort:Cohort}
export function validMint(s:unknown):s is string {
 if(typeof s!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s))return false
 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
 let n=0n
 for(const c of s)n=n*58n+BigInt(alphabet.indexOf(c))
 return (s.match(/^1*/)?.[0].length||0)+(n===0n?0:Math.ceil(n.toString(2).length/8))===32
}
const positive=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=0
export function parse(data:unknown,mints:string[],at:number) {
 const found=new Map<string,Sample>()
 if(!Array.isArray(data))return found
 for(const p of data){
  const mint=p?.baseToken?.address, t=p?.txns?.h1
  if(p?.chainId!=='solana'||!validMint(mint)||!mints.includes(mint)||!validMint(p.pairAddress)||
    !positive(p.marketCap)||!p.marketCap||!positive(p.volume?.h1)||!positive(t?.buys)||!positive(t?.sells)||
    !Number.isSafeInteger(t.buys+t.sells))continue
  const liq=positive(p.liquidity?.usd)?p.liquidity.usd:null
  const icon=typeof p.info?.imageUrl==='string'?p.info.imageUrl.match(/^https:\/\/cdn\.dexscreener\.com\/cms\/images\/([\w-]{6,80})(?:\?|$)/)?.[1]:undefined
  const usd=typeof p.priceUsd==='string'||typeof p.priceUsd==='number'?Number(p.priceUsd):NaN
  const row:Sample={icon,...(Number.isFinite(usd)&&usd>0?{priceUsd:usd}:{}),mint,pair:p.pairAddress,at,cap:p.marketCap,liq,buys:t.buys,sells:t.sells,volume:p.volume.h1,
    name:String(p.baseToken.symbol??'').replace(/[^a-z0-9_.-]/gi,'').slice(0,16)||mint.slice(0,6),
    dex:String(p.dexId??'').slice(0,24),age:positive(p.pairCreatedAt)&&p.pairCreatedAt<=at?at-p.pairCreatedAt:null}
  const prev=found.get(mint)
  if(!prev||(liq??0)>(prev.liq??0)||((liq??0)===(prev.liq??0)&&row.volume>prev.volume))found.set(mint,row)
 }
 return found
}
function vector(s:Sample){
 return [Math.log(s.cap)/2,Math.log1p(s.volume)/3,Math.log1p(s.buys+s.sells)/2,(s.buys+1)/(s.buys+s.sells+2)*2,
  s.liq==null?-1:Math.min(2,s.liq/s.cap*4),s.age==null?-1:Math.log1p(s.age/H)/3]
}
export function advance(prev:Life|undefined,s:Sample):Life|undefined{
 if(!prev&&s.cap<threshold)return
 if(prev&&Math.floor(prev.last.at/MIN)>=Math.floor(s.at/MIN))return
 const l:Life=prev?{...prev,cohort:{...prev.cohort}}:{last:s,start:s.at,firstCap:s.cap,peak:s.cap,peakLiq:s.liq,status:'Tracking',since:null,
  recovery:null,death:null,confirmed:null,revived:null,count:0,pattern:null,cohort:{mint:s.mint,start:s.at,features:vector(s),end:s.at,event:null,pattern:null,closed:false}}
 const interrupted=s.at-l.last.at>gap
 if(interrupted){
  l.since=null;l.recovery=null
  l.cohort.closed=true // censor at last known follow-up, never learn survival across missing data
 }
 l.peak=Math.max(l.peak,s.cap)
 if(s.liq!==null)l.peakLiq=Math.max(l.peakLiq??0,s.liq)
 const crash=s.cap<=l.peak*.05&&s.buys<=5&&s.volume<=250
 const rebound=s.cap>=l.peak*.2&&s.buys>=10&&s.volume>=500
 if(l.status==='Confirmed dead'){
  l.recovery=rebound?(l.recovery??s.at):null
  if(l.recovery!==null&&s.at-l.recovery>=H){l.revived=s.at;l.status='Revived';l.since=null;l.recovery=null}
 }else if(crash){
  l.since??=s.at
  l.status='Presumed dead'
  if(s.at-l.since>=24*H){
   l.status='Confirmed dead';l.death=l.since;l.confirmed=s.at
   l.pattern=s.liq!==null&&l.peakLiq&&s.liq<=l.peakLiq*.1?'Liquidity fell ≥90%':'Buying dried up'
  }
 }else{
  l.since=null;l.status=s.cap<=l.peak*.2?'Critical':l.revived!==null?'Revived':'Tracking'
 }
 if(!l.cohort.closed){
  l.cohort.end=s.at
  if(l.status==='Confirmed dead'){
   l.cohort.event=l.death;l.cohort.pattern=l.pattern;l.cohort.closed=true
  }
 }
 l.last=s;l.count++
 return l
}

// A conditional survival curve from nearest neighbours at admission. Allow a
// full day for confirmation. Never use a future label at an earlier cutoff.
type Outcome={duration:number;failed:boolean;features:number[];pattern:string|null}
function outcomes(rows:Cohort[],cut:number,age:number){
 const list:Outcome[]=[]
 for(const c of rows){
  const until=Math.min(c.end,cut)-24*H
  const failed=c.event!==null&&c.event<=until
  const duration=(failed?c.event!:until)-c.start-age
  if(duration>0)list.push({duration,failed,features:c.features,pattern:failed?c.pattern:null})
 }
 return list
}
function similar(rows:Outcome[],features:number[]){
 return rows.map(r=>({r,d:r.features.reduce((a,v,i)=>a+(v-features[i])**2,0)}))
 .sort((a,b)=>a.d-b.d).slice(0,100).map(x=>x.r)
}
function curve(rows:Outcome[]){
 const sorted=rows.slice().sort((a,b)=>a.duration-b.duration)
 let p=1,median:number|null=null
 const risks=[0,0,0],patterns=new Map<string,number>()
 for(let i=0;i<sorted.length;){
  let end=i,events=0
  const t=sorted[i].duration
  while(end<sorted.length&&sorted[end].duration===t){
   const r=sorted[end++]
   if(r.failed){
    events++
    if(r.pattern&&t<=24*H)patterns.set(r.pattern,(patterns.get(r.pattern)??0)+1)
   }
  }
  if(sorted.length-i<20)break
  p*=1-events/(sorted.length-i)
  if(p<=.5&&median===null)median=Math.round(t/MIN)
  ;[1,6,24].forEach((h,j)=>{if(t<=h*H)risks[j]=1-p})
  i=end
 }
 const mode=[...patterns].sort((a,b)=>b[1]-a[1])[0]
 return {risks,median,pattern:mode&&mode[1]>=5?mode[0]:null}
}
const complete=(r:Outcome)=>r.duration>=24*H||r.failed
function enough(rows:Outcome[]){
 return rows.length>=60&&rows.filter(r=>r.failed&&r.duration<=24*H).length>=10&&rows.filter(r=>r.duration>24*H).length>=20
}
export function forecast(rows:Cohort[],l:Life,now:number){
 const candidates=rows.filter(c=>c.mint!==l.last.mint).sort((a,b)=>a.start-b.start)
 const age=l.last.at-l.start
 const matches=similar(outcomes(candidates,now,age),l.cohort.features)
 const base={matches:matches.length,validated:0}
 if(l.status==='Confirmed dead'||l.status==='Presumed dead'||l.revived!==null||now-l.last.at>gap||l.cohort.closed)return {...base,reason:'Outside the first uninterrupted tracking period.'}
 if(!enough(matches))return {...base,reason:'Waiting for more confirmed deaths and survivors at this age.'}
 // Fit once on the earlier cohort. Test on distinct, later mints, at the same age.
 const split=Math.floor(candidates.length*.75),cut=candidates[split].start
 const train=outcomes(candidates.slice(0,split),cut,age)
 const test=outcomes(candidates.slice(split).filter(c=>c.start+age+48*H<=now),now,age).filter(complete).slice(-100)
 const info={...base,validated:test.length}
 if(!enough(train)||test.length<40||!enough(test))return {...info,reason:'Waiting for a later group of tokens to test the forecast.'}
 const baseline=curve(train).risks
 let error=0,naive=0
 for(const r of test){
  const pred=curve(similar(train,r.features)).risks
  ;[1,6,24].forEach((h,i)=>{
   const actual=Number(r.failed&&r.duration<=h*H)
   error+=(pred[i]-actual)**2;naive+=(baseline[i]-actual)**2
  })
 }
 if(error>=naive)return {...info,reason:'The model has not beaten the overall survival curve in testing.'}
 return {...info,...curve(matches),reason:null}
}
