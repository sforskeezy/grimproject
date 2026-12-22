"""Names the cause of each collapse, but only when the evidence shows it. Everything else is 'unknown'.
Behaviour (sudden, slow, recovered...) comes from candles alone and is kept apart from cause."""
import json,glob,os,math
from collections import Counter,defaultdict
from liquidity import confirmed
root=os.path.join(os.path.dirname(__file__),'..','.harvest')
def cause(e,d):
 """-> cause, reasons. All shares are percentages of the coin's supply."""
 if 'trades' not in e:return None,{}
 S=d['supply'];b=d['bars'];at={x[0]:i for i,x in enumerate(b)};a,z,w=at[e['peak']],at[e['end']],at[e['worst']]
 share=math.log(b[w-1][4]/b[w][4])/max(1e-9,math.log(b[a][4]/b[z][4])) # how much of the fall was the worst 15 minutes
 net=defaultdict(float);slot=defaultdict(lambda:defaultdict(float))
 for t,s,side,usd,amt,who,price,mev,pool in e['trades']:
  if mev:continue
  net[who]+=side*amt;slot[s][who]+=side*amt
 sold=sorted(((-v/S*100,k) for k,v in net.items() if v<0),reverse=True);total=sum(v for v,_ in sold) or 1e-9
 dev=e.get('dev') or (e.get('rug') or {}).get('creator')
 own=-sum(x[2]*x[4] for x in e.get('devTrades',[]) if e['peak']<=x[0]<e['end']+900)/S*100
 own=max(own,-net.get(dev,0)/S*100) # he may have bought and dumped inside the same fall
 burst=max(((len([1 for v in g.values() if v<0]),-sum(v for v in g.values() if v<0)/S*100) for g in slot.values()),key=lambda q:q[0]*(q[1]>=2),default=(0,0))
 whale=next(((v,k) for v,k in sold if k!=dev),(0,None));lp=confirmed(e)
 locked=max([m[3] or 0 for m in (e.get('rug') or {}).get('markets',[])] or [0])
 f=dict(share=round(share,2),creatorSold=round(own,2),burstWallets=burst[0],burstSold=round(burst[1],2),largestSeller=round(whale[0],2),topFive=round(sum(v for v,_ in sold[:5]),2),locked=round(locked),read=e.get('state'),drop=e.get('drop'))
 if lp:
  # An observed withdrawal in the same candle may follow the crash. Only
  # attribute a cause when it is inside the measured three-minute break.
  f['lp']=lp
  if e.get('drop') is not None and e['minute']<=lp['at']<e['minute']+180:return 'liquidity',f
 if own>=5 or own>=2 and own>=.4*total and share>=.3:return 'developer',f
 if share>=.3 and (burst[0]>=8 and burst[1]>=3 or burst[0]>=4 and burst[1]>=6):return 'coordinated',f
 if share>=.3 and whale[0]>=5:return 'whale',f
 # Ordinary death has to be shown too: a slow fall, many small sellers, a quiet creator, a locked pool.
 if not lp and share<.45 and e['end']-e['peak']>7200 and e.get('state') in('whole','cut') and len(e['trades'])>=5 and whale[0]<3 and own<1 and burst[1]<3 and locked>=90 and e.get('devState')=='whole':return 'organic',f
 return 'unknown',f
def behaviour(d,hit):
 """What the price did over the coin's first ten days."""
 S=d['supply'];c=[x[4]*S for x in d['bars']];v=[x[5] for x in d['bars']];out=[]
 if hit:
  a,z,w,pk=hit
  hours=(d['bars'][z][0]-d['bars'][a][0])/3600;out.append('sudden collapse' if hours<=2 else 'gradual collapse')
  before=sum(v[max(0,a-12):a+1])/min(13,a+1);after=sum(v[z:z+24])/max(1,len(v[z:z+24]))
  if hours>6 and before and after<before*.2:out.append('volume decay')
  low=c[z];failed=False
  for x in c[z:]:
   low=min(low,x)
   if x>=low*2 and x<pk*.6:failed=True
  if failed and c[-1]<pk*.25:out.append('failed recovery')
 # A real comeback: down 60%, then back above 90% of the old high and held for two hours.
 pk=low=0;down=False
 for i,x in enumerate(c):
  if x>pk and not down:pk=x
  if pk>=20000 and x<=pk*.4:down=True
  if down and len(c[i:i+8])==8 and min(c[i:i+8])>=pk*.9:out.append('successful recovery');break
 i=next((k for k,x in enumerate(c) if x>=20000),None)
 if i is not None and len(c)-i>=288:
  s=c[i:i+288];pk=0;worst=0
  for x in s:pk=max(pk,x);worst=max(worst,1-x/pk)
  if sum(s[-8:])/8>=2*c[i] and worst<.6:out.append('sustained growth')
 return out or ['none of these']
if __name__=='__main__':
 import evidence
 rows=[]
 for f in glob.glob(root+'/evidence/*.json'):
  e=json.load(open(f));d=json.load(open(root+'/jup/'+e['id']+'.json'));hit=evidence.fall(d);k,why=cause(e,d)
  rows.append(dict(mint=e['id'],name=d['symbol'],cause=k,behaviour=behaviour(d,hit),why=why,peak=e.get('peak'),end=e.get('end'),cap=round(e.get('cap') or 0),pad=e.get('pad')))
 json.dump(rows,open(root+'/causes.json','w'))
 print(len(rows),'coins that reached $20K,',sum(r['cause'] is not None for r in rows),'collapsed');print(Counter(r['cause'] for r in rows if r['cause']));print(Counter(b for r in rows for b in r['behaviour']))
