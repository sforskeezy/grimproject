import {validMint,threshold,type Sample} from '../worker/life'
type Candidate={seen:number;checked:number;cap:number;urgent:boolean}
export class RadarQueue{
 pending=new Map<string,Candidate>()
 confirmed=new Set<string>()
 add(id:unknown,now:number,urgent=false){
  if(!validMint(id)||this.confirmed.has(id))return
  const item=this.pending.get(id)
  if(item){if(urgent){item.urgent=true;item.checked=0}return}
  if(this.pending.size>=1200)this.pending.delete(this.pending.keys().next().value!)
  this.pending.set(id,{seen:now,checked:0,cap:0,urgent})
 }
 select(now:number){
  const priority:string[]=[],other:string[]=[]
  for(const [id,q] of this.pending){
   if(now-q.seen>3600000){this.pending.delete(id);continue}
   if(q.urgent||q.cap>=15000)priority.push(id)
   else other.push(id)
  }
  const byTime=(a:string,b:string)=>this.pending.get(a)!.checked-this.pending.get(b)!.checked
  priority.sort(byTime);other.sort(byTime)
  // Reserve one batch for older or lower-cap launches even under a burst.
  const ids=priority.slice(0,90).concat(other,priority.slice(90)).slice(0,120)
  for(const id of ids){const q=this.pending.get(id)!;q.checked=now;q.urgent=false}
  return ids
 }
 update(samples:Sample[]){
  for(const s of samples){
   const q=this.pending.get(s.mint)
   if(q)q.cap=s.cap
  }
  return samples.filter(s=>this.pending.has(s.mint)&&s.cap>=threshold).map(s=>s.mint)
 }
 finish(ids:string[]){
  for(const id of ids){this.confirmed.add(id);this.pending.delete(id)}
  while(this.confirmed.size>5000)this.confirmed.delete(this.confirmed.values().next().value!)
 }
}
