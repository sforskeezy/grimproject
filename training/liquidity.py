"""Collect finalized PumpSwap liquidity evidence separately from the price collector.

Historical wallet reports supply pool addresses only. A reserve drop, an unlocked LP,
a transfer or burning LP tokens alone is never counted as a withdrawal.
"""
import argparse
import json
import time
import urllib.request
from pathlib import Path
from graduation import AMM, WITHDRAW, calls, dates, date_check

ROOT = Path(__file__).resolve().parents[1]/'.harvest'
OUT = ROOT/'lp'
RPC = 'https://api.mainnet-beta.solana.com'
TOKEN = {'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
         'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'}


def store(path, data):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data,allow_nan=False))
    temp.replace(path)


def market_list():
    prior = json.loads((ROOT/'fate-20261222-1600/current.json').read_text())
    times = dates(ROOT,1797973210)
    markets = {}
    for mint in sorted(set(prior['seen'])-set(prior['exam'])):
        file = ROOT/'evidence'/(mint+'.json')
        if not file.exists():
            continue
        e = json.loads(file.read_text())
        if 'trades' not in e:
            continue
        born = json.loads((ROOT/'jup'/(mint+'.json')).read_text())['born']
        if date_check(times,mint,born)!='matched':
            continue
        for kind,pool,lp,*_ in e.get('rug',{}).get('markets',[]):
            if kind=='pump_fun_amm' and lp and pool:
                markets[lp] = dict(mint=mint,pool=pool,lp=lp,peak=e['peak'],end=e['end'],
                                   worst=e['worst'],active=any(t[8]==pool[:6] for t in e['trades']))
    return markets


def collect(method, jobs, folder, base=OUT):
    path = base/folder
    path.mkdir(parents=True,exist_ok=True)
    todo = [(k,v) for k,v in jobs.items() if not (path/(k+'.json')).exists()]
    print(method,len(jobs),'requested,',len(todo),'uncached',flush=True)
    width = 3 if method=='getTransaction' else 8
    for start in range(0,len(todo),width):
        pending = todo[start:start+width]
        for attempt in range(4):
            req = [dict(jsonrpc='2.0',id=i,method=method,params=params)
                   for i,(_,params) in enumerate(pending)]
            try:
                call = urllib.request.Request(RPC,data=json.dumps(req).encode(),
                    headers={'User-Agent':'Mozilla/5.0','Content-Type':'application/json'})
                with urllib.request.urlopen(call,timeout=35) as response:
                    results = json.load(response)
                found = {item['id']:item['result'] for item in results
                         if isinstance(item,dict) and item.get('result') is not None}
            except (OSError,ValueError,TypeError) as err:
                print('RPC',type(err).__name__,getattr(err,'code',None),flush=True)
                found = {}
            for i,(k,_) in enumerate(pending):
                if i in found:
                    store(path/(k+'.json'),found[i])
            pending = [job for i,job in enumerate(pending) if i not in found]
            if not pending:
                break
            if attempt<3:
                time.sleep(5*(attempt+1))
        if start%(width*5)==0:
            print(method,min(start+width,len(todo)),'of',len(todo),'attempted',flush=True)
        if start+width<len(todo):
            time.sleep(10 if method=='getTransaction' else 3.2)


def signatures(markets):
    collect('getSignaturesForAddress',
            {lp:[lp,dict(limit=1000,commitment='finalized')] for lp in markets},'history')


def transactions(markets):
    jobs = {}
    for lp,m in markets.items():
        file = OUT/'history'/(lp+'.json')
        if not file.exists():
            continue
        for row in json.loads(file.read_text()):
            at = row.get('blockTime')
            if at and row['err'] is None and m['peak']<=at<m['end']+900:
                sig = row['signature']
                jobs[sig] = [sig,dict(encoding='jsonParsed',commitment='finalized',maxSupportedTransactionVersion=1)]
    collect('getTransaction',jobs,'transactions')


def balance(tx, side, address, mint, owner):
    keys = tx['transaction']['message']['accountKeys']
    for row in tx['meta'].get(side+'TokenBalances',[]):
        key = keys[row['accountIndex']]
        if isinstance(key,dict):
            key = key['pubkey']
        if key==address and row['mint']==mint and row.get('owner')==owner:
            return int(row['uiTokenAmount']['amount'])
    return None


def withdrawal(tx, sig, m):
    """Require one pool withdrawal, the matching LP burn and both vault outflows."""
    at = tx.get('blockTime')
    if (not at or not m['peak']<=at<m['end']+900 or
            (tx.get('transaction',{}).get('signatures') or [None])[0]!=sig):
        return None
    for data,a,children in calls(tx,AMM):
        if (data[:8]!=WITHDRAW or len(data)<32 or len(a)<15 or a[0]!=m['pool']
                or m['mint'] not in a[3:5] or a[5]!=m['lp'] or a[3]==a[4]):
            continue
        expected = int.from_bytes(data[8:16],'little')
        burned = 0
        sent = [0,0]
        for ix in children:
            if ix['programId'] not in TOKEN:
                continue
            parsed = ix.get('parsed',{})
            info = parsed.get('info',{})
            amount = int(info.get('amount') or info.get('tokenAmount',{}).get('amount') or 0)
            if (parsed.get('type') in ('burn','burnChecked') and
                    info.get('mint')==a[5] and info.get('account')==a[8]):
                burned += amount
            if parsed.get('type') in ('transfer','transferChecked'):
                for j in range(2):
                    if (info.get('source')==a[9+j] and info.get('destination')==a[6+j]
                            and info.get('mint',a[3+j])==a[3+j]):
                        sent[j] += amount
        if not expected or burned!=expected or min(sent)<=0:
            continue
        before = [balance(tx,'pre',a[9+j],a[3+j],a[0]) for j in range(2)]
        after = [balance(tx,'post',a[9+j],a[3+j],a[0]) for j in range(2)]
        if not all(before) or None in after:
            continue
        # Multiple operations in one transaction can distort reserve fractions.
        if any(before[j]-after[j]!=sent[j] for j in range(2)):
            continue
        fraction = min(sent[j]/before[j] for j in range(2))
        return dict(signature=sig,at=at,slot=tx['slot'],pool=a[0],mint=m['mint'],base=a[3],quote=a[4],
                    lpMint=a[5],burned=burned,vaults=a[9:11],before=before,after=after,
                    amounts=sent,pulled=fraction)


def summarize(markets):
    reports = {}
    for lp,m in markets.items():
        row = reports.setdefault(m['mint'],dict(pools=[],withdrawals=[],pulled=0))
        entry = dict(pool=m['pool'],lp=lp,complete=False,checked=0)
        row['pools'].append(entry)
        file = OUT/'history'/(lp+'.json')
        if not file.exists():
            continue
        history = json.loads(file.read_text())
        times = [r.get('blockTime') for r in history]
        complete = bool(times and all(times) and min(times)<=m['peak'])
        for r in history:
            at = r.get('blockTime')
            if not at or r['err'] is not None or not m['peak']<=at<m['end']+900:
                continue
            sig = r['signature']
            raw = OUT/'transactions'/(sig+'.json')
            if not raw.exists():
                complete = False
                continue
            tx = json.loads(raw.read_text())
            if tx.get('slot')!=r['slot'] or tx.get('blockTime')!=at:
                complete = False
                continue
            entry['checked'] += 1
            proof = withdrawal(tx,sig,m)
            if proof:
                row['withdrawals'].append(proof)
                if m['active'] and m['worst']<=at<m['worst']+900 and proof['pulled']>row['pulled']:
                    row.update(pulled=proof['pulled'],signature=sig)
        entry['complete'] = complete
    for mint,row in reports.items():
        row['status'] = 'proven' if row['pulled']>=.5 else 'unknown'
        store(OUT/(mint+'.json'),row)
    pools = [p for row in reports.values() for p in row['pools']]
    totals = dict(coins=len(reports),pools=len(pools),covered=sum(p['complete'] for p in pools),
                  checked=sum(p['checked'] for p in pools),
                  withdrawals=sum(len(r['withdrawals']) for r in reports.values()),
                  proven=sum(r['status']=='proven' for r in reports.values()))
    store(OUT/'summary.json',totals)
    print(totals)


def confirmed(e):
    """Recheck proof of a large withdrawal in the worst bar. Timing is checked separately."""
    path = OUT/(e['id']+'.json')
    if not path.exists():
        return None
    row = json.loads(path.read_text())
    if row.get('status')!='proven':
        return None
    sig = row.get('signature','')
    if not sig.isalnum():
        return None
    raw = OUT/'transactions'/(sig+'.json')
    if not raw.exists():
        return None
    tx = json.loads(raw.read_text())
    for kind,pool,lp,*_ in e.get('rug',{}).get('markets',[]):
        if kind!='pump_fun_amm' or not any(t[8]==pool[:6] for t in e['trades']):
            continue
        proof = withdrawal(tx,sig,dict(mint=e['id'],pool=pool,lp=lp,peak=e['peak'],end=e['end']))
        if proof and proof['pulled']>=.5 and e['worst']<=proof['at']<e['worst']+900:
            return proof
    return None


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline',action='store_true')
    args=parser.parse_args()
    markets=market_list()
    if not args.offline:
        signatures(markets)
        transactions(markets)
    summarize(markets)
