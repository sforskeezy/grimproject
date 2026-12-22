"""Who was trading just before each moment? Reads the last trades before a dozen moments per coin.
Only trades that had already happened are kept, so this is something GRIM could really have seen."""
import json,os,sys,time
from concurrent.futures import ThreadPoolExecutor
import evidence
from evidence import get,iso,sec,root
out=root+'/flow.jsonl';M=json.load(open(root+'/moments.json'));have=set()
if os.path.exists(out):
 for l in open(out):
  try:r=json.loads(l);have.add((r['m'],r['t']))
  except ValueError:pass
by={}
for m in M['meta']:by.setdefault(m[0],[]).append(m[1])
jobs=[]
for k,ts in by.items():
 mint,_,_,_,picked=M['coins'][k];n=5 if picked else 14;ts=sorted(ts)
 pick=ts if len(ts)<=n else [ts[int(i*(len(ts)-1)/(n-1))] for i in range(n)]
 jobs+=[(picked,mint,t) for t in dict.fromkeys(pick) if (mint,t) not in have]
jobs.sort(key=lambda j:j[0]);print(len(jobs),'moments to read',flush=True) # random coins first
def read(j):
 _,mint,t=j;end=t+900;rows=[];cur='&offset=999999999999999999&offsetTs='+iso(end-1)
 for _ in range(2):
  d=get('https://datapi.jup.ag/v1/txs/%s?limit=30%s'%(mint,cur))
  if d is None:return None
  x=d.get('txs') or []
  rows+=[[end-sec(q['timestamp']),1 if q['type']=='buy' else -1,round(q['usdVolume'],2),q['traderAddress'][:8],int(q['isMev'])] for q in x if sec(q['timestamp'])<end]
  if not d.get('next') or len(x)<30:break
  cur='&offset=%s&offsetTs=%s'%(d['next'],x[-1]['timestamp'])
 return dict(m=mint,t=t,x=rows)
with ThreadPoolExecutor(5) as team,open(out,'a') as f:
 for n,r in enumerate(team.map(read,jobs)):
  if r:f.write(json.dumps(r)+'\n')
  if n%250==249:f.flush();print(time.strftime('%H:%M'),n+1,'of',len(jobs),'gap',round(evidence.gap,2),'slowed',evidence.slow,flush=True)
print('FLOW DONE')
