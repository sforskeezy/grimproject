"""Draws coins the fair way: at random from every pump.fun graduation recorded on-chain,
whether the coin is alive or forgotten today. Picking coins that people still talk about
would teach GRIM that most of them survive."""
from concurrent.futures import ThreadPoolExecutor
from graduation import AUTHORITY, graduation
import hashlib,json,os,random,sys,threading,time,queue,urllib.request,urllib.error
root=os.path.join(os.path.dirname(__file__),'..','.harvest');want=int(sys.argv[1]) if len(sys.argv)>1 else 6000
migrate=AUTHORITY
head={'User-Agent':'Mozilla/5.0','Accept':'application/json','Content-Type':'application/json'}
# A free Jupiter key, if there is one, is kept out of the repository and only sent to its official API.
secret=root+'/jupiter.key';key=open(secret).read().strip() if os.path.exists(secret) else ''
tokens='https://lite-api.jup.ag'
def ask(u,data=None):
 for i in range(6):
  try:
   with urllib.request.urlopen(urllib.request.Request(u,data=json.dumps(data).encode() if data else None,headers=dict(head,**({'x-api-key':key} if key and u.startswith('https://api.jup.ag/') else {}))),timeout=30) as r:v=json.loads(r.read())
   if data and 'result' not in v:raise ValueError(str(v)[:120])
   return v['result'] if data else v
  except urllib.error.HTTPError as e:
   if i==1:print('asked to wait:',e.code,u[:40],flush=True)
   if e.code in(400,404):return None
   time.sleep(5*(i+1))
  except Exception:time.sleep(3*(i+1))
def rpc(m,p):return ask('https://api.mainnet-beta.solana.com',{'jsonrpc':'2.0','id':1,'method':m,'params':p})
now=time.time();path=root+'/graduations.json'
seen=json.load(open(path)) if os.path.exists(path) else []
while not seen or seen[-1][1]>=now-50*86400:
 s=rpc('getSignaturesForAddress',[migrate,dict(limit=1000,**({'before':seen[-1][0]} if seen else {}))])
 if not s:print('no answer, trying again',flush=True);time.sleep(20);continue
 good=[[x['signature'],x['blockTime']] for x in s if not x['err']]
 if good:seen+=good
 if len(seen)%5000<1000:print(len(seen),'graduations, back to',time.strftime('%b %d',time.gmtime(seen[-1][1])),flush=True);json.dump(seen,open(path,'w'))
 time.sleep(.4)
json.dump(seen,open(path,'w'))
# Everyone needs at least five days of afterlife, or we would not know how it ended.
pool=[x for x in seen if now-50*86400<x[1]<now-5.2*86400];
# A fixed random order, so a restart carries on where it stopped. Coins already looked up go first.
# Legacy results were guessed from token frequency. Never reuse them as proof.
found=root+'/drawn-verified.jsonl';have={}
charts=root+'/jup-verified'
os.makedirs(charts,exist_ok=True)
if os.path.exists(found):
 for l in open(found):r=json.loads(l);have[r['sig']]=r
pool.sort(key=lambda x:(x[0] not in have,hashlib.md5(x[0].encode()).hexdigest()));pool=pool[:want]
print(len(seen),'graduations in 50 days,',len(pool),'drawn',flush=True)
info={}
for l in open(root+'/info.jsonl'):r=json.loads(l);info[r['id']]=r
line=queue.Queue()
def name():
 batch=[]
 def flush():
  if batch:
   new=[r['mint'] for r in batch if r.get('mint') and r['mint'] not in info]
   if new:
    with open(root+'/info.jsonl','a') as f:
     for r in ask(tokens+'/tokens/v2/search?query='+','.join(new)) or []:info[r['id']]=r;f.write(json.dumps(dict(r,seen=int(time.time())))+'\n')
    time.sleep(1)
   for r in batch:
    if r.get('mint'):line.put(r)
   batch.clear()
 # The public node takes ten lookups at a time and can be slow to answer. Send eight together,
 # every few seconds, and don't wait for one group before sending the next.
 step=[0.0];gate=threading.Lock();every=[10.0]
 def look(group):
  done=[have[q[0]] for q in group if q[0] in have];group=[q for q in group if q[0] not in have]
  for tries in range(8):
   if not group:break
   with gate:step[0]=max(step[0]+every[0],time.time());go=step[0]
   time.sleep(max(0,go-time.time()))
   ask8=[{'jsonrpc':'2.0','id':k,'method':'getTransaction','params':[q[0],{'encoding':'jsonParsed','commitment':'finalized','maxSupportedTransactionVersion':1}]} for k,q in enumerate(group)]
   try:
    with urllib.request.urlopen(urllib.request.Request('https://api.mainnet-beta.solana.com',data=json.dumps(ask8).encode(),headers=head),timeout=75) as r:got=json.loads(r.read())
    if not isinstance(got,list):raise ValueError
   except urllib.error.HTTPError as e:
    # Only slow down when asked to. A slow answer says nothing about the limit.
    with gate:every[0]=min(30,every[0]*1.25)
    continue
   except Exception:continue
   replies={a['id']:a for a in got if isinstance(a,dict) and 'id' in a}
   again=[]
   with gate:every[0]=max(9.5,every[0]*.9)
   for idx,q in enumerate(group):
    a=replies.get(idx,{})
    tx=a.get('result')
    if not tx or (tx.get('meta') or {}).get('innerInstructions') is None:
     again.append(q);continue
    r=graduation(tx,q[0],q[1])
    if not r:r=dict(sig=q[0],at=q[1],mint=None,reason='no unique completed migration')
    done.append(r)
    with gate:
     with open(found,'a') as f:f.write(json.dumps(r)+'\n')
   group=again
  return done
 with ThreadPoolExecutor(6) as team:
  for rows in team.map(look,[pool[k:k+8] for k in range(0,len(pool),8)]):
   batch.extend(rows)
   if len(batch)>=60:flush()
 flush();line.put(None)
# About two in five were dumped within minutes and have almost no holders left. They rarely
# leave anything to learn from, so only a quarter are read, and each of those counts for four.
def few(r):return (info.get(r['mint'],{}).get('holderCount') or 0)<=10
pace=.42;turn=0;lock=threading.Lock();n=lost=0;t0=time.time()
def chart():
 global turn,n,lost
 while True:
  r=line.get()
  if r is None:line.put(None);return
  out=charts+'/'+r['mint']+'.json';thin=few(r)
  if os.path.exists(out) or thin and int(hashlib.md5(r['mint'].encode()).hexdigest(),16)%4:continue
  with lock:turn=max(turn+pace,time.time());at=turn
  time.sleep(max(0,at-time.time()))
  i=info.get(r['mint'],{});to=int(min(time.time(),r['at']+1000*900))
  d=ask('https://datapi.jup.ag/v2/charts/%s?interval=15_MINUTE&baseAsset=%s&to=%d&candles=1000&type=price&quote=usd'%(r['mint'],r['mint'],to*1000))
  b=[[c['time'],c['open'],c['high'],c['low'],c['close'],c['volume']] for c in (d or {}).get('candles',[]) if c['time']+900>r['at']]
  json.dump({'id':r['mint'],'graduation':r,'symbol':i.get('symbol') or r['mint'][:4],'born':r['at'],'supply':i.get('circSupply') or 1e9,'asked':to,'thin':thin,'bars':b},open(out+'.tmp','w'));os.rename(out+'.tmp',out)
  with lock:
   n+=1;lost+=len(b)<2
   if n%200==0:print(time.strftime('%H:%M'),n,'read,',lost,'without a chart',flush=True)
threading.Thread(target=name,daemon=True).start();team=[threading.Thread(target=chart) for _ in range(4)]
for t in team:t.start()
for t in team:t.join()
print('DRAWN',n)
