import type {Store} from './watch'
import type {Sample} from './life'
// Before GRIM opens a grave for a coin, he checks who holds it. RugCheck reads the
// holders, creator and pools on-chain. Failed checks allow training observations only.
// A coin that can't be checked waits.
export type Vet={at:number;ok:boolean;hard:boolean;why:string[];top:number|null;biggest:number|null;creator:number|null;locked:number|null;holders:number|null;score:number|null}
const url='https://api.rugcheck.xyz/v1/tokens/',day=86400000
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null
const tidy=(v:number)=>Math.round(v*10)/10
export function judge(raw:any,s:Pick<Sample,'cap'|'liq'>,at:number):Vet|null{
 const supply=num(raw?.token?.supply)
 if(!supply||!Array.isArray(raw.topHolders))return null
 // Pools, lockers and exchanges hold coins for everyone. Leave them out.
 const known=raw.knownAccounts??{},people=raw.topHolders.filter((h:any)=>num(h?.pct)!==null&&!(h.owner in known)&&!(h.address in known)).sort((a:any,b:any)=>b.pct-a.pct)
 const top=tidy(people.slice(0,10).reduce((n:number,h:any)=>n+h.pct,0)),biggest=tidy(people[0]?.pct??0),creator=tidy(100*(num(raw.creatorBalance)??0)/supply)
 const pools=(raw.markets??[]).map((m:any)=>num(m?.lp?.lpLockedPct)).filter((v:any)=>v!==null) as number[],locked=pools.length?tidy(Math.max(...pools)):null
 const holders=num(raw.totalHolders),danger=(raw.risks??[]).filter((r:any)=>r?.level==='danger').map((r:any)=>String(r.name))
 const never:string[]=[],notYet:string[]=[]
 if(raw.rugged)never.push('Already rugged')
 if(raw.mintAuthority||raw.token?.mintAuthority)never.push('More coins can be minted')
 if(raw.freezeAuthority||raw.token?.freezeAuthority)never.push('Wallets can be frozen')
 if((num(raw.transferFee?.pct)??0)>0)never.push('Takes a cut of every transfer')
 if(danger.some((n:string)=>/creator history/i.test(n)))never.push('The creator has rugged before')
 if(creator>10)never.push('The creator still holds '+creator+'%')
 if(locked!==null&&locked<50)never.push('The liquidity can be pulled')
 if(biggest>25)notYet.push('One wallet holds '+biggest+'%')
 else if(top>45)notYet.push('Ten wallets hold '+top+'%')
 if(s.liq!==null&&(s.liq<5000||s.liq<s.cap*.012))notYet.push('Too little money in the pool')
 if(holders!==null&&holders<200)notYet.push('Only '+holders+' holders')
 return {at,ok:!never.length&&!notYet.length,hard:!!never.length,why:[...never,...notYet].slice(0,3),top,biggest,creator,locked,holders,score:num(raw.score_normalised)}
}
export async function vet(s:Sample,signal:AbortSignal):Promise<Vet|null>{
 try{
  const r=await fetch(url+s.mint+'/report',{signal,credentials:'omit'})
  return r.ok?judge(await r.json(),s,Date.now()):null
 }catch{return null}
}
const read=async(db:Store,ids:string[])=>new Map<string,Vet>((await db.prepare('SELECT mint,report FROM vets WHERE mint IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results.map(r=>[r.mint,JSON.parse(r.report)]))
// A pass or a permanent fail stands. Anything that could still change is checked again.
const stale=(v:Vet|undefined,now:number)=>!v||!v.ok&&now-v.at>(v.hard?7*day:day/24)
export async function vets(db:Store,rows:Sample[],most:number){
 const now=Date.now(),known=await read(db,rows.map(r=>r.mint)),todo=rows.filter(r=>stale(known.get(r.mint),now)).slice(0,most)
 if(!todo.length)return known
 const signal=AbortSignal.timeout(4500),fresh:{mint:string;checked:number;ok:number;report:Vet}[]=[]
 await Promise.all(Array.from({length:Math.min(4,todo.length)},async()=>{
  while(todo.length&&!signal.aborted){const s=todo.shift()!,v=await vet(s,signal);if(v){known.set(s.mint,v);fresh.push({mint:s.mint,checked:v.at,ok:+v.ok,report:v})}}
 }))
 if(fresh.length)await db.prepare(`INSERT INTO vets(mint,checked,ok,report) SELECT json_extract(value,'$.mint'),json_extract(value,'$.checked'),json_extract(value,'$.ok'),json_extract(value,'$.report') FROM json_each(?) WHERE true
  ON CONFLICT(mint) DO UPDATE SET checked=excluded.checked,ok=excluded.ok,report=excluded.report`).bind(JSON.stringify(fresh)).run()
 return known
}
