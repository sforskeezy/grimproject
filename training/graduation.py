"""Decode completed Pump graduations from finalized Solana jsonParsed transactions.

Account positions and discriminators follow pump-fun/pump-public-docs, idl/pump.json
and idl/pump_amm.json. A successful migrate can be a no-op on an existing pool.
"""
import json
from datetime import datetime
from pathlib import Path

PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
AMM = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
AUTHORITY = '39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg'
MIGRATE = bytes.fromhex('9beae792ec9ea21e')
MIGRATE_V2 = bytes.fromhex('bbcb121fceedfe29')
CREATE = bytes.fromhex('e992d18ecf6840bc')
WITHDRAW = bytes.fromhex('b712469c946da122')
WSOL = 'So11111111111111111111111111111111111111112'
ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'


def decode(s):
    n = 0
    for ch in s:
        n = n*58 + ALPHABET.index(ch)
    return bytes(len(s)-len(s.lstrip('1'))) + n.to_bytes((n.bit_length()+7)//8, 'big')


def calls(tx, program):
    """Yield the invocation and its direct children, including router-wrapped calls."""
    meta = tx.get('meta') or {}
    if 'err' not in meta or meta['err'] is not None:
        return
    groups = {g['index']:g['instructions'] for g in meta.get('innerInstructions') or []}
    for index, outer in enumerate(tx['transaction']['message']['instructions']):
        group = [dict(outer, stackHeight=1)] + groups.get(index, [])
        for i, ix in enumerate(group):
            h = ix.get('stackHeight')
            if not h or ix.get('programId') != program:
                continue
            children = []
            for child in group[i+1:]:
                level = child.get('stackHeight')
                if not level or level <= h:
                    break
                if level == h+1:
                    children.append(child)
            try:
                data = decode(ix.get('data', ''))
            except ValueError:
                continue
            yield data, ix.get('accounts', []), children


def graduation(tx, signature, at):
    if (not tx or tx.get('blockTime') != at or
            (tx.get('transaction',{}).get('signatures') or [None])[0] != signature):
        return None
    found = []
    for data, a, children in calls(tx, PUMP):
        if data not in (MIGRATE, MIGRATE_V2) or len(a)<19 or a[1]!=AUTHORITY:
            continue
        pool_index = 9 if data == MIGRATE else 10
        mint, quote, pool, lp = a[2], a[14] if data == MIGRATE else a[3], a[pool_index], a[15]
        if a[pool_index-1] != AMM or mint == quote:
            continue
        for ix in children:
            b = ix.get('accounts', [])
            if ix.get('programId') != AMM or len(b)<11:
                continue
            try:
                kind = decode(ix.get('data',''))[:8]
            except ValueError:
                continue
            if (kind == CREATE and b[0] == pool and b[3:6] == [mint,quote,lp]
                    and b[9:11] == a[17:19]):
                found.append(dict(sig=signature, at=at, mint=mint, pool=pool,
                                  lpMint=lp, quote=quote, slot=tx['slot'],
                                  instruction='migrate' if data==MIGRATE else 'migrate_v2'))
    return found[0] if len(found)==1 else None


def dates(root, cutoff=None):
    rows = {}
    with (Path(root)/'info.jsonl').open() as source:
        for line in source:
            if not line.endswith('\n'):
                continue
            row = json.loads(line)
            if cutoff is not None and row['seen']>cutoff:
                continue
            if row.get('launchpad')=='pump.fun' and row.get('graduatedAt'):
                rows[row['id']] = datetime.fromisoformat(row['graduatedAt'].replace('Z','+00:00')).timestamp()
    return rows


def date_check(times, mint, born):
    if mint not in times:
        return 'missing'
    return 'matched' if abs(times[mint]-born)<=300 else 'mismatch'


if __name__ == '__main__':
    from collections import Counter
    root = Path(__file__).resolve().parents[1]/'.harvest'
    snapshot = root/'fate-20261222-1600'
    # Only the coin header is needed, never the outcomes.
    header = (snapshot/'moments.json').read_text().split(',"meta":',1)[0]
    coins = json.loads(header+'}')['coins']
    assert sorted(c[0] for c in coins)==sorted(json.loads((snapshot/'current.json').read_text())['seen'])
    times = dates(root, 1797973210)
    random = sorted([c for c in coins if not c[4]],key=lambda c:c[2])
    picked = [c for c in coins if c[4]]
    for name,group in [('all',coins),('draw',random),('teach',random[:345]),
                       ('tune',random[345:471]),('exam',random[471:]),('picked',picked)]:
        print(name,len(group),dict(Counter(date_check(times,c[0],c[2]) for c in group)))
