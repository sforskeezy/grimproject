"""How a coin is likely to die. One tree model per outcome over the next three days, scaled to add up to one.
Only causes with enough proven cases take part; the rest are reported as unknown."""
import json,sys
import numpy as np
from train import *
kinds=[('survives',['']),('organic',['organic']),('developer',['developer']),('coordinated',['coordinated','whale']),('liquidity',['liquidity']),('unknown',['unknown'])]
y,tr,va,te=split(5,96*3600);w=weigh(coin);cols=market+[24]
# "unknown" also covers coins whose trades were never read. Those can't teach a cause.
read=set(r['mint'] for r in json.load(open(root+'/causes.json')) if r['cause']);seen=np.array([c[0] in read for c in M['coins']])[coin];ok=(y==0)|seen
tr&=ok;va&=ok;te&=ok
label=np.array([next(i for i,(_,v) in enumerate(kinds) if c in v) for c in cause])
count={k:[len(set(coin[q&(label==i)])) for q in(tr,va,te)] for i,(k,_) in enumerate(kinds)};print('coins behind each outcome (teach, tune, exam):',count)
use=[i for i,(k,_) in enumerate(kinds) if count[k][0]>=25 and count[k][1]>=4 and count[k][2]>=6];left=[i for i in range(len(kinds)) if i not in use and i!=5]
label[np.isin(label,left)]=5
if 5 not in use:use.append(5)
if 0 not in use or len(use)<3:print('NOT ENOUGH PROVEN CASES to learn how coins die yet');sys.exit()
P=[];Q=[];base=[];fits={}
for i in use:
 z=(label==i).astype(int);s,k,m,shape=fit(X,z,tr,va,cols,w);f=flat(m,k,cols);b0=float(m._baseline_prediction.ravel()[0]);b=bend(logit(run(f,b0,(0,1),X[va])),z[va],w[va])
 P.append(run(f,b0,b,X[te]));base.append(float(np.average(z[tr|va],weights=w[tr|va])));fits[kinds[i][0]]=dict(start=b0,trees=f,bend=[round(v,5) for v in b])
P=np.array(P).T;P/=P.sum(1,keepdims=True);B=np.array(base)/sum(base);Y=np.array([[l==i for i in use] for l in label[te]],float)
def loss(P,Y):return -(Y*np.log(np.clip(P,1e-6,1))).sum(1)
a,b=loss(P,Y),loss(np.tile(B,(len(Y),1)),Y);c=coin[te];ids=np.unique(c);r=np.random.default_rng(5);A=np.array([(b-a)[c==i].sum() for i in ids]);K=np.array([(c==i).sum() for i in ids]);v=[]
for _ in range(400):g=r.integers(0,len(ids),len(ids));v.append(A[g].sum()/K[g].sum())
# Given that it dies: is the cause itself told apart, or only the dying?
dead=Y[:,0]==0;C=P[dead][:,1:];C=C/C.sum(1,keepdims=True);CB=np.tile(B[1:]/B[1:].sum(),(dead.sum(),1));ca,cb=loss(C,Y[dead][:,1:]),loss(CB,Y[dead][:,1:]);cc=c[dead];cid=np.unique(cc);v2=[]
cA=np.array([(cb-ca)[cc==i].sum() for i in cid]);cK=np.array([(cc==i).sum() for i in cid])
for _ in range(400):g=r.integers(0,len(cid),len(cid));v2.append(cA[g].sum()/cK[g].sum())
out=dict(coins=count,used=[kinds[i][0] for i in use],exam=len(Y),examCoins=len(ids),logloss=float(a.mean()),averageLogloss=float(b.mean()),beatsAverage=[float(np.quantile(v,q)) for q in(.025,.975)],
 causeLogloss=float(ca.mean()),causeAverage=float(cb.mean()),causeBeatsAverage=[float(np.quantile(v2,q)) for q in(.025,.975)],
 each={kinds[i][0]:dict(marks(Y[:,j],P[:,j]),said=float(P[:,j].mean()),happened=float(Y[:,j].mean())) for j,i in enumerate(use) if 0<Y[:,j].sum()<len(Y)})
print(json.dumps(out,indent=1));json.dump(out,open(root+'/how-report.json','w'));json.dump(fits,open(root+'/how-fits.json','w'))
