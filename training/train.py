"""Trains GRIM's four 'when' models and his 'how' model, and marks them on coins he never saw.
Coins are put in order of birth: the oldest teach, the next ones tune, the newest are the exam.
Moments whose outcome would reach into the next group are thrown away, so nothing leaks."""
import json,os,sys,math,hashlib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier as Trees
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import roc_auc_score,average_precision_score
root=os.path.join(os.path.dirname(__file__),'..','.harvest')
M=json.load(open(root+'/moments.json'));names=M['names'];meta=M['meta']
X=np.fromfile(root+'/moments.bin',np.float32).reshape(len(meta),-1).astype(np.float64)
coin=np.array([m[0] for m in meta]);t=np.array([m[1] for m in meta],float);cause=np.array([m[7] for m in meta])
born=np.array([c[2] for c in M['coins']]);stand=np.array([c[3] for c in M['coins']],float);order=np.argsort(born);n=len(born)
picked=np.array([c[4] for c in M['coins']],bool);order=order[~picked[order]];r0=len(order) # only random coins tune and test
part=np.zeros(n,int);part[order[int(r0*.55):]]=1;part[order[int(r0*.75):]]=2
start=[-1,born[part==1].min(),born[part==2].min()]
market=list(range(24)) # what candles alone show
targets={'1h':(2,3600,market),'6h':(3,6*3600,market),'24h':(4,24*3600,market),'die':(5,96*3600,market),'dip':(9,6*3600,market)}
older=np.array([m[8] for m in meta])
def split(col,reach):
 y=np.array([m[col] for m in meta]);p=part[coin];ok=y>=0
 return y,ok&(p==0)&(t+reach<start[1]),ok&(p==1)&(t+reach<start[2]),ok&(p==2)
def weigh(c):
 # A coin with ten days of history shouldn't drown out one that lived for a day.
 k=np.bincount(c,minlength=n)[c];return stand[c]/np.sqrt(k)
logit=lambda p:np.log(np.clip(p,1e-6,1-1e-6)/(1-np.clip(p,1e-6,1-1e-6)))
sig=lambda z:1/(1+np.exp(-z))
def bend(z,y,w):
 f=LogisticRegression(C=1e6).fit(z.reshape(-1,1),y,w);return float(f.intercept_[0]),float(f.coef_[0][0])
def marks(y,p):
 return dict(brier=float(np.mean((p-y)**2)),auc=float(roc_auc_score(y,p)),ap=float(average_precision_score(y,p)),logloss=float(-np.mean(y*np.log(np.clip(p,1e-6,1))+(1-y)*np.log(np.clip(1-p,1e-6,1)))))
def sure(y,p,q,c,rounds=400):
 """How often, and by how much, p beats q when the test coins are drawn again."""
 r=np.random.default_rng(7);ids=np.unique(c);d=(q-y)**2-(p-y)**2;s=np.array([d[c==i].sum() for i in ids]);k=np.array([(c==i).sum() for i in ids]);v=[]
 for _ in range(rounds):g=r.integers(0,len(ids),len(ids));v.append(s[g].sum()/k[g].sum())
 return [float(np.quantile(v,.025)),float(np.quantile(v,.975))]
def fit(X,y,tr,va,cols,w):
 best=None
 for leaves,rate,least,l2 in [(8,.05,200,5),(16,.04,200,10),(31,.03,300,20),(16,.04,60,30)]:
  m=Trees(max_iter=700,learning_rate=rate,max_leaf_nodes=leaves,min_samples_leaf=least,l2_regularization=l2,max_features=.5,early_stopping=False,random_state=3).fit(X[tr][:,cols],y[tr],sample_weight=w[tr])
  # Keep only as many trees as help on the tuning coins.
  steps=[(np.average(-(y[va]*np.log(np.clip(q[:,1],1e-6,1))+(1-y[va])*np.log(np.clip(1-q[:,1],1e-6,1))),weights=w[va]),i+1) for i,q in enumerate(m.staged_predict_proba(X[va][:,cols])) if i%5==4]
  s,k=min(steps)
  if best is None or s<best[0]:best=(s,k,m,(leaves,rate,least,l2))
 return best
def honest(X,y,use,cols,w,k,shape):
 """Scores for random coins from models that never saw them, five groups of coins at a time.
 Odds are scaled on these, because a model is always too sure about coins it learned from."""
 leaves,rate,least,l2=shape;z=np.full(len(y),np.nan);ids=np.unique(coin[use]);fold=np.random.default_rng(4).integers(0,5,n)
 for q in range(5):
  a=use&(fold[coin]!=q);b=use&(fold[coin]==q)&~picked[coin]
  if not b.any():continue
  m=Trees(max_iter=k,learning_rate=rate,max_leaf_nodes=leaves,min_samples_leaf=least,l2_regularization=l2,max_features=.5,early_stopping=False,random_state=3).fit(X[a][:,cols],y[a],sample_weight=w[a]);z[b]=m.decision_function(X[b][:,cols])
 g=~np.isnan(z);c=bend(z[g],y[g],w[g]);return c,g,sig(c[0]+c[1]*np.nan_to_num(z))
def flat(m,k,cols):
 out=[]
 for stage in m._predictors[:k]:
  o=[]
  for q in stage[0].nodes:o+=[-1,round(float(q['value']),5),0,0] if q['is_leaf'] else [int(cols[q['feature_idx']]),float('%.6g'%q['num_threshold']),int(q['left']),int(q['right'])]
  out.append(o)
 return out
def run(trees,start,b,x):
 z=np.full(len(x),start)
 for tr in trees:
  a=np.array(tr).reshape(-1,4);i=np.zeros(len(x),int)
  while True:
   f=a[i,0].astype(int);go=f>=0
   if not go.any():break
   v=x[np.arange(len(x)),np.maximum(f,0)];i=np.where(go,np.where(v<=a[i,1],a[i,2],a[i,3]).astype(int),i)
  z+=a[i,1]
 return sig(b[0]+b[1]*z)
if __name__=='__main__':
 report={'coins':n,'random':int((~picked).sum()),'moments':len(meta),'split':[int((part==i).sum()) for i in range(3)],'inputs':names[:24]};fits={}
 for name,(col,reach,cols) in targets.items():
  y,tr,va,te=split(col,reach);w=weigh(coin)
  print('\n==',name,'train',tr.sum(),'tune',va.sum(),'exam',te.sum(),'| events by coin',len(set(coin[tr&(y==1)])),len(set(coin[va&(y==1)])),len(set(coin[te&(y==1)])),flush=True)
  if min(len(set(coin[q&(y==1)])) for q in(tr,va,te))<8:print('too few events');continue
  s,k,m,shape=fit(X,y,tr,va,cols,w);both=tr|va
  # The tuning coins chose the shape and size. Now they teach too.
  leaves,rate_,least,l2=shape;m=Trees(max_iter=k,learning_rate=rate_,max_leaf_nodes=leaves,min_samples_leaf=least,l2_regularization=l2,max_features=.5,early_stopping=False,random_state=3).fit(X[both][:,cols],y[both],sample_weight=w[both]);trees=flat(m,k,cols);base=float(m._baseline_prediction.ravel()[0])
  b,blind,unseen=honest(X,y,both,cols,w,k,shape);p=run(trees,base,b,X[te])
  sc=StandardScaler().fit(X[tr][:,cols]);lr=LogisticRegression(C=.05,max_iter=2000).fit(sc.transform(X[tr][:,cols]),y[tr],w[tr]);q=lr.decision_function(sc.transform(X[va][:,cols]));lb=bend(q,y[va],w[va]);pl=sig(lb[0]+lb[1]*lr.decision_function(sc.transform(X[te][:,cols])))
  fair=(tr|va)&~picked[coin];rate=float(np.average(y[fair],weights=w[fair]));always=np.full(te.sum(),rate)
  r=dict(train=int(tr.sum()),tune=int(va.sum()),exam=int(te.sum()),examCoins=len(set(coin[te])),examEventCoins=len(set(coin[te&(y==1)])),happened=float(y[te].mean()),trees=k,leaves=shape[0],numbers=sum(len(q) for q in trees),model=marks(y[te],p),simple=marks(y[te],pl),average=float(np.mean((always-y[te])**2)),beatsAverage=sure(y[te],p,always,coin[te]),beatsSimple=sure(y[te],p,pl,coin[te]))
  if name=='dip':r['older']=marks(y[te],older[te]);r['beatsOlder']=sure(y[te],p,older[te],coin[te])
  if name in('6h','24h'):
   # An alarm rings when the odds pass a line and can't ring again until they calm down. The line is
   # chosen on random coins the scoring model had not seen, as the lowest one whose
   # alarms are right often enough: half the time for six hours, 70% for a day, where falls are common.
   def ring(mask,odds,line,calm):
    out=[];days=0
    for c in np.unique(coin[mask]):
     k=np.flatnonzero(mask&(coin==c));k=k[np.argsort(t[k])];on=False;days+=len(k)/48
     for i in k:
      v=odds[i]
      if not on and v>=line:on=True;out.append(i)
      elif on and v<calm:on=False
    return np.array(out,int),days
   whole=np.zeros(len(meta));whole[blind]=unseen[blind];whole[te]=p;pick=None
   for line in np.arange(.08,.8,.02):
    a,_=ring(blind,whole,line,line/2)
    if len(a)>=15 and y[a].mean()>=(.7 if name=='24h' else .5):pick=float(line);break
   if pick is None:pick=float(max(np.arange(.08,.8,.02),key=lambda l:(lambda a:y[a].mean() if len(a)>=15 else 0)(ring(blind,whole,l,l/2)[0])))
   a,days=ring(te,whole,pick,pick/2);hurt=set(coin[te&(y==1)]);warned=set(coin[a][y[a]==1])
   r['alarm']=dict(coinsRang=len(set(coin[a])),line=round(pick,2),rang=len(a),right=int(y[a].sum()),precision=float(y[a].mean()) if len(a) else None,coinsThatFell=len(hurt),coinsWarned=len(warned),falsePerCoinDay=float((y[a]==0).sum()/max(days,1e-9)))
   fits.setdefault('lines',{})[name]=[round(pick,2),round(pick/2,2)]
  bins=[]
  for lo,hi in [(0,.02),(.02,.05),(.05,.1),(.1,.2),(.2,.35),(.35,.5),(.5,.7),(.7,1.01)]:
   g=(p>=lo)&(p<hi)
   if g.sum()>=50:bins.append([lo,int(g.sum()),round(float(p[g].mean()),3),round(float(y[te][g].mean()),3)])
  r['said']=bins;report[name]=r;fits[name]=dict(start=base,trees=trees,bend=[round(v,5) for v in b])
  print(json.dumps({k:v for k,v in r.items()}),flush=True)
 json.dump(report,open(root+'/report.json','w'),indent=1);json.dump(fits,open(root+'/fits.json','w'))
