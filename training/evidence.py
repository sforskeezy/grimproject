"""Collects on-chain evidence for every coin that collapsed: the creator's own trades,
every trade around the minute the price broke, and what RugCheck knows about the pool.
Facts only. causes.py decides what they are enough to prove."""
import json,glob,os,threading,time,urllib.request,urllib.error
from concurrent.futures import ThreadPoolExecutor
root=os.path.join(os.path.dirname(__file__),'..','.harvest');out=os.path.join(root,'evidence');os.makedirs(out,exist_ok=True)
# One pace shared by all workers. It slows down when a service asks for that.
gap=.34;turn=0;lock=threading.Lock();slow=0
def get(u):
 global gap,turn,slow
 for i in range(5):
  with lock:
   turn=max(turn+gap,time.time());at=turn
  time.sleep(max(0,at-time.time()))
  try:
   with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Accept':'application/json'}),timeout=20) as r:v=json.loads(r.read())
   gap=max(.2,gap*.999);return v
  except urllib.error.HTTPError as e:
   if e.code==429:
    with lock:gap=min(2,gap*1.25);slow+=1
    time.sleep(6*(i+1));continue
   return None
  except Exception:time.sleep(3)
iso=lambda t:time.strftime('%Y-%m-%dT%H:%M:%S.000Z',time.gmtime(t))
sec=lambda s:int(time.mktime(time.strptime(s[:19],'%Y-%m-%dT%H:%M:%S'))-time.timezone)
def trades(m,q,most,until=None):
 rows=[];cursor=''
 for n in range(most):
  d=get('https://datapi.jup.ag/v1/txs/%s?limit=30&dir=asc%s%s'%(m,q,cursor))
  if d is None:return rows,'failed'
  for x in d.get('txs',[]):
   t=sec(x['timestamp'])
   if until and t>=until:return rows,'whole'
   rows.append([t,int(x['actionId'][:-9]),1 if x['type']=='buy' else -1,round(x['usdVolume'],2),x['amount'],x['traderAddress'],x['usdPrice'],int(x['isMev']),x['poolId'][:6]])
  if not d.get('next') or not d.get('txs'):return rows,'whole'
  cursor='&offset=%s&offsetTs=%s'%(d['next'],d['txs'][-1]['timestamp']);q=q.split('&offset')[0]
 return rows,'cut'
def fall(d):
 """The first time a coin worth $20K or more closes 75% under its peak and is still under half of it a day later."""
 b,s=d['bars'],d['supply'];pk=pi=0
 for i,x in enumerate(b):
  c=x[4]*s
  if c>pk:pk,pi=c,i
  if pk>=20000 and c<=pk*.25 and max(y[4]*s for y in b[i:i+96])<pk*.5:
   j=min(range(pi+1,i+1),key=lambda k:b[k][4]/b[k-1][4]);return pi,i,j,pk
def broke(m,t):
 """Inside the worst 15 minutes, the minute from which the price fell most within three."""
 d=get('https://datapi.jup.ag/v2/charts/%s?interval=1_MINUTE&baseAsset=%s&to=%d&candles=20&type=price&quote=usd'%(m,m,(t+960)*1000))
 b=[x for x in (d or {}).get('candles',[]) if t-120<=x['time']<t+900 and x['open']]
 if not b:return t,None
 k=min(range(len(b)),key=lambda i:min(x['low'] for x in b[i:i+3])/b[i]['open']);return b[k]['time'],round(1-min(x['low'] for x in b[k:k+3])/b[k]['open'],3)
def read(m,d,r):
   hit=fall(d)
   # Coins that lived get the creator's trades too, so his selling can be weighed on both sides.
   e={'id':m,'dev':r.get('dev'),'devMints':(r.get('audit') or {}).get('devMints'),'pad':r.get('launchpad'),'liq':r.get('liquidity'),'graduated':r.get('graduatedAt')}
   if e['dev']:e['devTrades'],e['devState']=trades(m,'&traderAddress='+e['dev'],4)
   if hit:
    a,b,j,pk=hit;t=d['bars'][j][0];e.update(peak=d['bars'][a][0],end=d['bars'][b][0],worst=t,cap=pk)
    e['minute'],e['drop']=broke(m,t)
    e['trades'],e['state']=trades(m,'&offset=0&offsetTs='+iso(e['minute']),14,e['minute']+180)
    v=get('https://api.rugcheck.xyz/v1/tokens/%s/report'%m)
    if v:e['rug']={'rugged':v.get('rugged'),'liq':v.get('totalMarketLiquidity'),'creator':v.get('creator'),'creatorHas':v.get('creatorBalance'),'risks':[q['name'] for q in v.get('risks') or []],'markets':[[q.get('marketType'),q.get('pubkey'),q.get('mintLP'),(q.get('lp') or {}).get('lpLockedPct'),(q.get('lp') or {}).get('lpTotalSupply'),(q.get('lp') or {}).get('lpCurrentSupply')] for q in v.get('markets') or []][:6]}
   json.dump(e,open(out+'/'+m+'.tmp','w'));os.rename(out+'/'+m+'.tmp',out+'/'+m+'.json')
if __name__=='__main__':
 info={};done=set(f[:-5] for f in os.listdir(out));idle=0
 while idle<240:
  for l in open(root+'/info.jsonl'):
   try:r=json.loads(l);info[r['id']]=r
   except ValueError:pass
  jobs=[]
  for f in sorted(glob.glob(root+'/jup/*.json')):
   m=os.path.basename(f)[:-5]
   if m in done:continue
   try:d=json.load(open(f))
   except Exception:continue
   done.add(m)
   b=d.get('bars') or []
   # A coin that was gone within two hours never gave GRIM anything to judge.
   if len(b)>=8 and max(x[4] for x in b[7:])*d['supply']>=10000 and max(x[4] for x in b)*d['supply']>=20000:jobs.append((m,d,info.get(m,{})))
  with ThreadPoolExecutor(5) as pool:
   for n,_ in enumerate(pool.map(lambda j:read(*j),jobs)):
    if n%25==24:print(time.strftime('%H:%M'),len(os.listdir(out)),'coins read, gap',round(gap,2),'slowed',slow,flush=True)
  idle=0 if jobs else idle+1
  if not jobs:time.sleep(30)
 print('FINISHED')
