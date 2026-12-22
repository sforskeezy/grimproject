"""Prepare a disjoint cohort from completed draws. Only --grade reads its outcomes."""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from cohort import verified_mints
from exam import score, passes
from graduation import graduation
from liquidity import collect
from recalibrate import ROOT, FROZEN, CANDIDATE

MANIFEST = CANDIDATE/'exam-coins.json'


def exclusions():
    frozen = json.loads((FROZEN/'current.json').read_text())
    header = (FROZEN/'moments.json').read_text().split(',"meta":',1)[0]
    coins = json.loads(header+'}')['coins']
    assert len(frozen['seen'])==846 and set(frozen['seen'])=={c[0] for c in coins}
    cutoff = min(c[2] for c in coins if c[0] in frozen['exam'])
    return set(frozen['seen'])|{f.stem for f in (ROOT/'jup-picked').glob('*.json')},cutoff


def candles(coins,fit=None):
    cmd = ['node','training/next_exam.mjs']+(['--grade'] if fit else [])
    return json.loads(subprocess.check_output(cmd,cwd=ROOT.parent,
            input=json.dumps(dict(coins=coins,fit=fit)).encode()))


def select(coins, excluded, cutoff):
    clean = sorted((r for r in coins if r['mint'] not in excluded),
                   key=lambda r:(r['born'],r['mint']))
    if len({r['mint'] for r in clean})!=len(clean):
        raise ValueError('Repeated mint')
    # Never move the time boundary backwards to fill an exam.
    return [r for r in clean[int(len(clean)*.75):] if r['born']>=cutoff]


def prepare():
    if MANIFEST.exists():
        raise ValueError('An exam manifest has already been frozen')
    excluded, cutoff = exclusions()
    seen = {}
    for journal,folder in [('drawn.jsonl','jup'),('drawn-verified.jsonl','jup-verified')]:
        file = ROOT/journal
        if not file.exists():
            continue
        for line in file.read_text().splitlines():
            row = json.loads(line)
            mint = row.get('mint')
            if not mint or mint in excluded:
                continue
            chart = ROOT/folder/(mint+'.json')
            if not chart.exists() or json.loads(chart.read_text())['born']!=row['at']:
                continue
            seen[mint] = dict(mint=mint,born=row['at'],sig=row['sig'],file=str(chart))
    # Eligibility uses chart coverage and activity only, never the forward label.
    eligible = candles(list(seen.values()))
    sample = select([seen[k] for k in eligible],excluded,cutoff)
    if not sample:
        raise ValueError('No fresh coins inside the time boundary')
    jobs = {r['sig']:[r['sig'],dict(encoding='jsonParsed',commitment='finalized',
                                    maxSupportedTransactionVersion=1)] for r in sample}
    collect('getTransaction',jobs,'graduations',CANDIDATE)
    missing = [s for s in jobs if not (CANDIDATE/'graduations'/(s+'.json')).exists()]
    if missing:
        raise ValueError(f'{len(missing)} incomplete RPC lookups. Retry preparation from cache.')
    dates = verified_mints(ROOT,[(r['mint'],'',r['born'],1,0) for r in sample])
    accepted, rejected = [], []
    for r in sample:
        tx = json.loads((CANDIDATE/'graduations'/(r['sig']+'.json')).read_text())
        event = graduation(tx,r['sig'],r['born'])
        if not event or event['mint']!=r['mint']:
            rejected.append(r)
            continue
        accepted.append(dict(r,graduation=event,verified=r['mint'] in dates))
    with MANIFEST.open('x') as f:
        json.dump(dict(eligible=len(eligible),sample=len(sample),accepted=accepted,rejected=rejected),f)
    print('Eligible',len(eligible),'selected',len(sample),'rejected',len(rejected),
          'on-chain',len(accepted),'also date-matched',sum(r['verified'] for r in accepted))


def check_odds(fit, X, p):
    from scipy.special import expit
    logits = np.full(len(X),fit['start'],dtype=float)
    for tree in fit['trees']:
        nodes = np.array(tree).reshape(-1,4)
        at = np.zeros(len(X),dtype=int)
        for _ in range(len(nodes)):
            split = np.flatnonzero(nodes[at,0]>=0)
            if not len(split):
                break
            feature,limit,left,right = nodes[at[split]].T
            values = X[split,feature.astype(int)]
            at[split] = np.where(values<=limit,left,right).astype(int)
        else:
            raise ValueError('Invalid tree')
        logits += nodes[at,1]
    py = expit(fit['bend'][0]+fit['bend'][1]*logits)
    if not np.allclose(py,p,atol=1e-12,rtol=0):
        raise ValueError('Python and TypeScript forecasts disagree')
    return float(np.max(np.abs(py-p)))


def grade():
    from scipy.special import expit
    data = json.loads(MANIFEST.read_text())
    coins = data['accepted']
    excluded, cutoff = exclusions()
    if len({r['mint'] for r in coins})!=len(coins):
        raise ValueError('Repeated exam coin')
    for r in coins:
        tx = json.loads((CANDIDATE/'graduations'/(r['sig']+'.json')).read_text())
        proof = graduation(tx,r['sig'],r['born'])
        if (r['mint'] in excluded or r['born']<cutoff or not proof or
                proof!=r['graduation'] or proof['mint']!=r['mint']):
            raise ValueError('Invalid exam record')
    candidate = json.loads((CANDIDATE/'candidate.json').read_text())
    f = candidate['fit']
    frozen = json.loads((FROZEN/'fits.json').read_text())['24h']
    if (f['alarm'],f['calm'])!=(.56,.28) or any(f[k]!=frozen[k] for k in ('start','trees')):
        raise ValueError('Candidate no longer matches the frozen trees or alarm')
    rows = candles(coins,f)
    if not rows:
        return dict(pass24h=False,reason='No eligible fresh observations')
    ids,t,y,X,p = map(np.asarray,zip(*rows))
    error = check_odds(f, X, p)
    verified = np.isin(ids,[r['mint'] for r in coins if r['verified']])
    simple = candidate['simple']
    z = ((X-simple['mean'])/simple['scale'])@simple['weights']+simple['offset']
    q = expit(simple['bend'][0]+simple['bend'][1]*z)
    def evaluate(g):
        return score(y[g],t[g],ids[g],dict(fate=p[g],simple=q[g],
                     average=np.full(g.sum(),candidate['average'])),[f['alarm'],f['calm']])
    fresh = evaluate(np.ones(len(y),bool))
    matched = evaluate(verified)
    # Development outcomes were purged before the frozen cutoff. The same
    # criterion for both cohorts comes from the original 4 PM audit.
    return dict(fresh=fresh,verified=matched,maxParityError=error,
                eligible=data['eligible'],sample=data['sample'],rejected=len(data['rejected']),
                pass24h=bool(passes(fresh) and passes(matched)))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--prepare',action='store_true')
    mode.add_argument('--grade',action='store_true')
    if parser.parse_args().prepare:
        prepare()
    else:
        if (CANDIDATE/'exam.json').exists():
            raise ValueError('This exam is already graded')
        report = grade()
        with (CANDIDATE/'exam.json').open('x') as out:
            json.dump(report,out,indent=2,allow_nan=False)
        print('Pass:',report['pass24h'])
