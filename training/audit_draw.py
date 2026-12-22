"""Look up the original public transaction for every flagged random coin, without using labels."""
import json
from collections import Counter, defaultdict
from graduation import graduation, dates, date_check
from liquidity import collect, store
from recalibrate import ROOT, FROZEN, CANDIDATE

def audit():
    header = (FROZEN/'moments.json').read_text().split(',"meta":',1)[0]
    coins = sorted([c for c in json.loads(header+'}')['coins'] if not c[4]],key=lambda c:c[2])
    times = dates(ROOT,1797973210)
    index = defaultdict(list)
    for line in (ROOT/'drawn.jsonl').read_text().splitlines(keepends=True):
        if line.endswith('\n'):
            r=json.loads(line)
            index[(r['mint'],r['at'])].append(r['sig'])
    records = []
    for i,(mint,_,born,*_) in enumerate(coins):
        reason=date_check(times,mint,born)
        if reason=='matched':
            continue
        records.append(dict(mint=mint,born=born,flag=reason,split='teach' if i<345 else 'tune' if i<471 else 'exam',
                            signatures=index[(mint,born)]))
    jobs={s:[s,dict(encoding='jsonParsed',maxSupportedTransactionVersion=1,commitment='finalized')]
          for r in records for s in r['signatures']}
    collect('getTransaction',jobs,'audit-transactions',CANDIDATE)
    for r in records:
        events=[]
        r['status']='unresolved'
        for s in r['signatures']:
            f=CANDIDATE/'audit-transactions'/(s+'.json')
            if not f.exists():
                continue
            tx=json.loads(f.read_text())
            if (tx.get('meta') or {}).get('innerInstructions') is None:
                continue
            event=graduation(tx,s,r['born'])
            events.append(event)
        if events and len(events)==len(r['signatures']):
            r['status']='no unique completed migration'
            if any(e for e in events):
                r['status']='different mint'
            if any(e and e['mint']==r['mint'] for e in events):
                r['status']='confirmed original'
        r['events']=events
    store(CANDIDATE/'draw-audit.json',records)
    print(Counter((r['flag'],r['status']) for r in records))
    print(Counter((r['split'],r['status']) for r in records))

if __name__=='__main__':
    audit()
