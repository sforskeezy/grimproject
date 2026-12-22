"""Audit the frozen fits on fresh exam coins. Never fit or choose an alarm on exam labels."""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from cohort import verified_mints

def training_table():
    # Only the original audit needs the full labelled training table.
    import train as lab
    mints = np.array([r[0] for r in lab.M['coins']])
    if len(set(mints)) != len(mints):
        raise ValueError('Duplicated coin in the split')
    return lab, Path(lab.root), mints

edges = [0, .02, .05, .1, .2, .35, .5, .7, 1.01]


def calibration(y, p):
    rows = []
    error = 0
    for lo, hi in zip(edges, edges[1:]):
        use = (p >= lo) & (p < hi)
        if not use.any():
            continue
        pred, actual = float(p[use].mean()), float(y[use].mean())
        rows.append([lo, int(use.sum()), pred, actual])
        error += use.mean() * abs(pred - actual)
    return dict(mean=float(p.mean()), error=float(error), bins=rows)


def alerts(y, p, coins, times, alarm, calm):
    # Score each crossing, then count distinct coins with at least one timely warning.
    order = np.lexsort((times, coins))
    active = False
    previous = None
    rings = []
    for i in order:
        if coins[i] != previous:
            active = False
            previous = coins[i]
        if not active and p[i] >= alarm:
            rings.append(i)
            active = True
        elif active and p[i] < calm:
            active = False
    events = set(coins[y == 1])
    right = y[rings] == 1
    warned = set(coins[rings][right])
    return dict(rang=len(rings), right=int(right.sum()), false=int((~right).sum()),
                precision=float(right.mean()) if rings else None, fell=len(events),
                warned=len(warned), missed=len(events - warned))


def improvement(y, p, other, coins):
    """Paired Brier improvement, with entire coin histories as bootstrap units."""
    ids, index, size = np.unique(coins, return_inverse=True, return_counts=True)
    gains = np.bincount(index, (other - y)**2 - (p - y)**2)
    rng = np.random.default_rng(7)
    draws = rng.integers(len(ids), size=(10000, len(ids)))
    boot = gains[draws].sum(axis=1) / size[draws].sum(axis=1)
    return dict(gain=float(gains.sum()/len(y)), interval=np.quantile(boot, [.025, .975]).tolist(),
                equalCoinGain=float(np.mean(gains / size)))


def score(y, times, coins, odds, lines):
    if not len(y):
        return None
    out = dict(coins=len(set(coins)), moments=len(y), observed=float(y.mean()))
    for key, p in odds.items():
        if not np.all(np.isfinite(p) & (p >= 0) & (p <= 1)):
            raise ValueError('Invalid probabilities')
        out[key] = dict(brier=float(np.mean((p-y)**2)), calibration=calibration(y,p))
        if lines:
            out[key]['warnings'] = alerts(y,p,coins,times,*lines)
        if key != 'fate':
            out[key]['improvement'] = improvement(y, odds['fate'], p, coins)
    return out


def passes(r):
    if not r:
        return False
    warn = r['fate']['warnings']
    return (all(r[k]['improvement']['interval'][0] > 0 for k in ('simple', 'average'))
            and r['fate']['calibration']['error'] <= .05
            and warn['rang'] >= 15 and warn['precision'] >= .70)


def parity(fit):
    lab, root, _ = training_table()
    if any(not tree or any(feature >= 24 for feature in tree[::4]) for tree in fit['trees']):
        raise ValueError('Fate must use candle inputs only')
    data = subprocess.check_output(['node', 'training/parity.mjs'], cwd=root.parent.resolve(),
                                   input=json.dumps(fit).encode())
    js = np.frombuffer(data, dtype=np.float64)
    py = lab.run(fit['trees'], fit['start'], fit['bend'], lab.X)
    if js.shape != py.shape or not np.allclose(js, py, atol=1e-12, rtol=0):
        raise ValueError('TypeScript odds do not match Python')
    return dict(moments=len(js), maxError=float(np.max(np.abs(js-py))))


def audit(previous):
    lab, root, mints = training_table()
    fits = json.loads((root / 'fits.json').read_text())
    report = json.loads((root / 'report.json').read_text())
    if (report['coins'], report['moments']) != (len(mints), len(lab.meta)):
        raise ValueError('The training report and moments do not match')
    exam = lab.part == 2
    old = np.isin(mints, previous['exam'])
    seen = np.isin(mints, previous['seen'])
    verified = np.isin(mints, list(verified_mints(root, lab.M['coins'])))
    if not old.any() or np.any(old & ~seen):
        raise ValueError('Invalid prior exam manifest')
    new = exam & ~seen
    if np.any(lab.picked & (lab.part != 0)):
        raise ValueError('Picked coins cannot tune or test')
    out = dict(coins=len(mints), random=int((~lab.picked).sum()), picked=int(lab.picked.sum()),
               moments=len(lab.meta), exam=int(exam.sum()), previousExam=int((exam & old).sum()),
               fresh=int(new.sum()), verifiedFresh=int((new & verified).sum()))
    w = lab.weigh(lab.coin)
    for name in ('1h','6h','24h'):
        if name not in fits:
            continue
        col, reach, cols = lab.targets[name]
        y, tr, va, te = lab.split(col, reach)
        fit = fits[name]
        X = lab.X[:,cols]
        p = lab.run(fit['trees'],fit['start'],fit['bend'],lab.X[te])
        # Reconstruct the scheduled run's two controls, using only teaching and tuning coins.
        sc = StandardScaler().fit(X[tr])
        lr = LogisticRegression(C=.05, max_iter=2000).fit(sc.transform(X[tr]), y[tr], w[tr])
        b = lab.bend(lr.decision_function(sc.transform(X[va])), y[va], w[va])
        simple = lab.sig(b[0] + b[1] * lr.decision_function(sc.transform(X[te])))
        fair = (tr | va) & ~lab.picked[lab.coin]
        avg = np.full(len(p), np.average(y[fair], weights=w[fair]))
        all_odds = dict(fate=p, simple=simple, average=avg)
        expected = report[name]
        for k, v in [('fate',expected['model']['brier']),('simple',expected['simple']['brier']),('average',expected['average'])]:
            # fits.json rounds the two sigmoid coefficients to five decimals.
            if abs(np.mean((all_odds[k]-y[te])**2) - v) > 1e-5:
                raise ValueError(f'{name} {k} does not reproduce the training report')
        lines = fits.get('lines',{}).get(name)
        result = dict(teach=int(tr.sum()), tune=int(va.sum()), trees=len(fit['trees']), lines=lines)
        if name == '24h':
            result['parity'] = parity(fit)
        # A candle's time is its OPEN. Check the actual close and outcome interval.
        result['boundaryOverlap'] = [int((mask & (lab.t + 900 + reach >= cutoff)).sum())
                                     for mask,cutoff in ((tr,lab.start[1]), (va,lab.start[2]))]
        for cohort, mask in [('fresh',new), ('verified',new & verified)]:
            g = mask[lab.coin[te]]
            result[cohort] = score(y[te][g], lab.t[te][g], lab.coin[te][g],
                                   {k:v[g] for k,v in all_odds.items()}, lines)
        out[name] = result
    day = out.get('24h')
    out['pass24h'] = bool(day and not any(day['boundaryOverlap']) and passes(day['fresh'])
                          and passes(day['verified']))
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous', type=Path, help='Prior split manifest, outside the repository or in .harvest')
    parser.add_argument('--freeze', action='store_true', help='Save current split before the next collection run')
    args = parser.parse_args()
    if args.freeze:
        lab, _, mints = training_table()
        with args.previous.open('x') as file:
            json.dump(dict(exam=mints[lab.part==2].tolist(), seen=mints.tolist()), file)
    else:
        print(json.dumps(audit(json.loads(args.previous.read_text())), indent=2, allow_nan=False))
