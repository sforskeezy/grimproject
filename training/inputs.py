"""Does a new input earn its place? Same moments, same coins, with and without it.
Compare held-out random coins in five folds before the exam. Picked coins can only teach."""
import json,os,time,sys
import numpy as np
from train import *
from evidence import get
from cohort import verified_mints
def sol():
 p=root+'/sol.json';rows={int(k):v for k,v in json.load(open(p)).items()} if os.path.exists(p) else {}
 now=int(time.time())
 if not rows or max(rows)<now-6*3600:
  s='So11111111111111111111111111111111111111112';to=now
  while to>now-95*86400:
   d=(get('https://datapi.jup.ag/v2/charts/%s?interval=15_MINUTE&baseAsset=%s&to=%d&candles=1000&type=price&quote=usd'%(s,s,to*1000)) or {}).get('candles')
   if not d:break
   for c in d:rows[c['time']]=c['close']
   to=d[0]['time']-1;time.sleep(1)
  json.dump(rows,open(p,'w'))
 return rows
def flows(x):
 """Last trades before the moment -> what they say. Bots that sandwich others are left out."""
 bots=sum(q[4] for q in x)/max(1,len(x));x=[q for q in x if not q[4]]
 if len(x)<5:return [np.nan]*9
 usd=np.array([q[2] for q in x]);side=np.array([q[1] for q in x]);who=[q[3] for q in x];buy=usd[side>0].sum();sell=usd[side<0].sum();by={}
 for w,s,u in zip(who,side,usd):by[w]=by.get(w,0)+s*u
 out=sorted((-v for v in by.values() if v<0),reverse=True)
 return [float((side>0).mean()),float(buy/(buy+sell+1e-9)),len(set(who))/len(who),float(np.log1p(x[-1][0])),float(np.log1p(x[0][0])),float(np.log1p(np.median(usd))),(out[0] if out else 0)/(buy+sell+1e-9),float((side[:15]>0).mean()-(side[15:]>0).mean()) if len(x)>20 else 0,bots]
if __name__=='__main__':
 S=sol();key=lambda t:int(t//900*900)
 def sr(t,k):
  a,b=S.get(key(t)),S.get(key(t)-k*900);return np.log(a/b) if a and b else np.nan
 F={}
 for l in open(root+'/flow.jsonl'):
  try:
   r=json.loads(l)
   if all(q[0]>0 for q in r['x']):F[(r['m'],r['t'])]=flows(r['x'])
  except ValueError:pass
 verified=verified_mints(root,M['coins'])
 keep=np.array([p or mint in verified for mint,_,_,_,p in M['coins']])
 at=np.array([i for i,m in enumerate(meta) if part[m[0]]!=2 and keep[m[0]] and (M['coins'][m[0]][0],m[1]) in F])
 if not len(at):sys.exit('No pre-exam trades to compare')
 G=np.array([F[(M['coins'][meta[i][0]][0],meta[i][1])] for i in at]);L=np.array([[sr(t[i],4),sr(t[i],24),sr(t[i],96)] for i in at])
 base=X[at][:,:24];own=np.where(X[at][:,24:27]<0,np.nan,X[at][:,24:27]);c=coin[at]
 print(len(at),'moments with trades from',len(set(c)),'coins,',len(set(c[~picked[c]])),'of them random')
 sets={'price only':base,'+ SOL':np.hstack([base,L]),'+ creator':np.hstack([base,own]),'+ trades':np.hstack([base,G]),'+ all':np.hstack([base,L,own,G]),'trades alone':G}
 for name,col in (('6h',3),('24h',4)):
  y=np.array([meta[i][col] for i in at])
  ok=(y>=0)&(t[at]+900+targets[name][1]<start[2]);score={}
  if len(np.unique(y[ok&~picked[c]]))<2:
   print(name,'not enough pre-exam outcomes');continue
  for k,V in sets.items():
   z=np.zeros(len(y))
   for seed in range(3): # three shuffles, so one lucky split can't decide
    fold=np.random.default_rng(seed).integers(0,5,n)
    for q in range(5):
     a=ok&((fold[c]!=q)|picked[c]);b=ok&(fold[c]==q)&~picked[c]
     if not b.any():continue
     m=Trees(max_iter=140,learning_rate=.05,max_leaf_nodes=8,min_samples_leaf=25,l2_regularization=10,max_features=.5,early_stopping=False,random_state=seed).fit(V[a],y[a],sample_weight=stand[c][a]);z[b]+=m.predict_proba(V[b])[:,1]/3
   score[k]=z
  g=ok&~picked[c];print('\n'+name,'| random moments',g.sum(),'fell',int(y[g].sum()),'from',len(set(c[g&(y==1)])),'coins')
  for k,z in score.items():
   m=marks(y[g],z[g]);print(k.ljust(13),'brier %.4f auc %.3f ap %.3f'%(m['brier'],m['auc'],m['ap']),'' if k=='price only' else 'better than price only by %s'%[round(v,4) for v in sure(y[g],z[g],score['price only'][g],c[g])])
