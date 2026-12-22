"""Refit the 4 PM calibration only. Never read labels for exam coins or change trees."""
import json
from pathlib import Path
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from graduation import dates, date_check

ROOT = Path(__file__).resolve().parents[1]/'.harvest'
FROZEN = ROOT/'fate-20261222-1600'
CANDIDATE = ROOT/'fate-next'


def development():
    previous = json.loads((FROZEN/'current.json').read_text())
    header, raw = (FROZEN/'moments.json').read_text().split(',"meta":',1)
    data = json.loads(header+'}')
    coins = data['coins']
    ids = np.array([c[0] for c in coins])
    picked = np.array([bool(c[4]) for c in coins])
    born = np.array([c[2] for c in coins])
    teach = np.argsort(born)
    teach = teach[~picked[teach]]
    _, tune, exam = np.split(teach,[int(len(teach)*.55), int(len(teach)*.75)])
    assert set(ids[exam]) == set(previous['exam'])
    assert set(ids) == set(previous['seen']) and len(coins)==846
    blocked = set(previous['exam'])
    allowed = {i for i,mint in enumerate(ids) if mint not in blocked}
    # The compact table is ordered by coin. Inspect only the owner of a row
    # before deciding whether to decode it. No exam rows enter X or y.
    indices, owners, starts, labels = [], [], [], []
    for i, row in enumerate(raw[2:-3].split('],[')):
        c = int(row.partition(',')[0])
        if c not in allowed:
            continue
        fields = row.split(',',5)
        indices.append(i)
        owners.append(c)
        starts.append(int(fields[1]))
        labels.append(int(fields[4]))
    x = np.memmap(FROZEN/'moments.bin',mode='r',dtype=np.float32).reshape(-1,len(data['names']))
    X = x[indices,:24].astype(float)
    c, y = np.array(owners), np.array(labels)
    train = ~np.isin(c,tune)
    end = np.array(starts)+900+86400
    good = (y>=0) & (end < np.where(train, born[tune].min(), born[exam].min()))
    weights = np.array([a[3] for a in coins])[c]/np.sqrt(np.bincount(c)[c])
    times = dates(ROOT,1797973210)
    valid = np.array([not a[4] and date_check(times,a[0],a[2])=='matched' and
                      not (ROOT/'jup-picked'/(a[0]+'.json')).exists() for a in coins])
    assert not set(ids[c]) & blocked
    return X[good], y[good], c[good], weights[good], train[good], picked, valid, ids


def estimator(minimum, penalty, rate, iterations):
    return HistGradientBoostingClassifier(max_iter=iterations,learning_rate=rate,
        max_leaf_nodes=16,min_samples_leaf=minimum,l2_regularization=penalty,
        max_features=.5,early_stopping=False,random_state=3)


def bend(z, y, w=None):
    lr = LogisticRegression(C=1e6).fit(z[:,None],y,sample_weight=w)
    return [round(float(lr.intercept_[0]),5), round(float(lr.coef_[0,0]),5)]


def refit():
    fits = json.loads((FROZEN/'fits.json').read_text())
    model = fits['24h']
    assert fits['lines']['24h']==[.56,.28] and len(model['trees'])==200
    X,y,c,w,tr,picked,valid,ids = development()
    assert [int(tr.sum()),int((~tr).sum())]==[55651,5865]
    # Identify the historical shape by the exact first tree, never by scores.
    shapes = []
    for params in [(200,10,.04),(60,30,.04)]:
        m = estimator(*params,1).fit(X,y,sample_weight=w)
        first = []
        for q in m._predictors[0][0].nodes:
            first.extend([-1, round(float(q['value']),5), 0,0] if q['is_leaf'] else
                         [int(q['feature_idx']),float('%.6g'%q['num_threshold']),int(q['left']),int(q['right'])])
        if first==model['trees'][0]:
            shapes.append(params)
    if len(shapes)!=1:
        raise ValueError('Cannot reconstruct the original tree parameters')
    # Match the original coin-disjoint folds. Calibrate the frequency per
    # observation on date-matched random coins. Picked coins only teach trees.
    fold = np.random.default_rng(4).integers(0,5,len(ids))[c]
    z = np.full(len(c),np.nan)
    for k in range(5):
        a,b = fold!=k,(fold==k)&~picked[c]
        assert not set(c[a]) & set(c[b])
        m = estimator(*shapes[0],200).fit(X[a],y[a],sample_weight=w[a])
        z[b] = m.decision_function(X[b])
    rand = ~picked[c]
    original = bend(z[rand],y[rand],w[rand])
    if original != model['bend']:
        raise ValueError('Original cross-fit was not reproduced')
    cal = valid[c]
    new = bend(z[cal],y[cal])
    if not np.isfinite(new).all() or new[1]<=0:
        raise ValueError('Invalid calibration')
    # Store controls now. The next grader will not refit anything.
    sc = StandardScaler().fit(X[tr])
    lr = LogisticRegression(C=.05,max_iter=2000).fit(sc.transform(X[tr]),y[tr],sample_weight=w[tr])
    val = lr.decision_function(sc.transform(X[~tr]))
    control = LogisticRegression(C=1e6).fit(val[:,None],y[~tr],sample_weight=w[~tr])
    simple = dict(mean=sc.mean_.tolist(),scale=sc.scale_.tolist(),weights=lr.coef_[0].tolist(),
                  offset=float(lr.intercept_[0]),bend=[float(control.intercept_[0]),float(control.coef_[0,0])])
    stats = dict(teach=int(tr.sum()),tune=int((~tr).sum()),shape=shapes[0],
                 randomCoins=len(set(c[rand])),calibrationCoins=len(set(c[cal])),
                 calibrationMoments=int(cal.sum()),original=original,refitted=new)
    out = dict(fit=dict(model,bend=new,alarm=.56,calm=.28),simple=simple,
               average=float(np.average(y[rand],weights=w[rand])),development=stats)
    CANDIDATE.mkdir(exist_ok=True)
    with (CANDIDATE/'candidate.json').open('x') as file:
        json.dump(out,file,allow_nan=False)
    print(json.dumps(stats,indent=2))


if __name__=='__main__':
    refit()
