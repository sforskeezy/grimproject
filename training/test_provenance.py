"""Synthetic transactions and price paths. No archive or RPC access required."""
import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import graduation as g
import liquidity as lp
import next_exam as nxt


def encode(data):
    value = int.from_bytes(data,'big')
    result = ''
    while value:
        value,i = divmod(value,58)
        result = g.ALPHABET[i]+result
    return result


def ix(program, accounts, data, depth):
    return dict(programId=program,accounts=accounts,data=encode(data),stackHeight=depth)


def tx(outer,children):
    return dict(blockTime=50,slot=100,
        transaction=dict(signatures=['sig'],message=dict(instructions=[outer],accountKeys=['vb','vq'])),
        meta=dict(err=None,innerInstructions=[dict(index=0,instructions=children)],
                  postTokenBalances=[dict(mint='decoy')]*10))


class Graduation(unittest.TestCase):
    def fixture(self, version):
        a = ['-']*27
        index = 9 if version==g.MIGRATE else 10
        a[1:3] = [g.AUTHORITY,'mint']
        a[14 if index==9 else 3] = 'quote'
        a[index-1:index+1] = [g.AMM,'pool']
        a[15],a[17],a[18] = 'lp','vb','vq'
        b = ['pool','-','-','mint','quote','lp','-','-','-','vb','vq']
        return tx(ix(g.PUMP,a,version,1),[ix(g.AMM,b,g.CREATE,2)])

    def test_both_versions_ignore_decoy_balances(self):
        for v in (g.MIGRATE,g.MIGRATE_V2):
            row = self.fixture(v)
            self.assertEqual(g.graduation(row,'sig',50)['mint'],'mint')
            self.assertIsNone(g.graduation(row,'wrong',50))
            self.assertIsNone(g.graduation(row,'sig',51))
            row['meta']['innerInstructions'][0]['instructions'] = []
            self.assertIsNone(g.graduation(row,'sig',50))

    def test_router_and_wrong_pool(self):
        row = self.fixture(g.MIGRATE_V2)
        outer = row['transaction']['message']['instructions']
        group = row['meta']['innerInstructions'][0]['instructions']
        group[0]['stackHeight']=3
        group.insert(0,dict(outer[0],stackHeight=2))
        outer[0]=ix('router',[],b'abc',1)
        self.assertEqual(g.graduation(row,'sig',50)['mint'],'mint')
        group[1]['accounts'][0]='different'
        self.assertIsNone(g.graduation(row,'sig',50))

    def test_ambiguous_or_failed(self):
        row = self.fixture(g.MIGRATE)
        row['meta']['err']={'failure':True}
        self.assertIsNone(g.graduation(row,'sig',50))
        row['meta']['err']=None
        row['meta']['innerInstructions'][0]['instructions']*=2
        self.assertIsNone(g.graduation(row,'sig',50))


class Withdrawals(unittest.TestCase):
    market = dict(mint='mint',pool='pool',lp='lp',peak=40,end=55)

    def fixture(self):
        a = ['pool','config','user','mint','quote','lp','ub','uq','ulp','vb','vq']+['-']*4
        def spl(kind,**data):
            return dict(programId=sorted(lp.TOKEN)[0],stackHeight=2,parsed=dict(type=kind,info=data))
        children = [spl('burn',account='ulp',mint='lp',amount='50'),
                    spl('transfer',source='vb',destination='ub',amount='60'),
                    spl('transferChecked',source='vq',destination='uq',mint='quote',tokenAmount={'amount':'100'})]
        row = tx(ix(g.AMM,a,g.WITHDRAW+struct.pack('<QQQ',50,0,0),1),children)
        for side,amounts in [('pre',[100,200]),('post',[40,100])]:
            row['meta'][side+'TokenBalances'] = [dict(accountIndex=i,mint=mint,owner='pool',
                uiTokenAmount={'amount':str(amounts[i])}) for i,mint in enumerate(['mint','quote'])]
        return row

    def test_ratio(self):
        row = self.fixture()
        self.assertEqual(lp.withdrawal(row,'sig',self.market)['pulled'],.5)
        reversed_pool=lp.withdrawal(row,'sig',dict(self.market,mint='quote'))
        self.assertEqual(reversed_pool['mint'],'quote')
        self.assertEqual(reversed_pool['base'],'mint')
        self.assertEqual(reversed_pool['pulled'],.5)
        for k in ('lp','pool','mint'):
            self.assertIsNone(lp.withdrawal(row,'sig',dict(self.market,**{k:'unrelated'})))
        self.assertIsNone(lp.withdrawal(row,'sig',dict(self.market,peak=51)))
        row['meta']['postTokenBalances'][0]['uiTokenAmount']['amount']='20'
        self.assertIsNone(lp.withdrawal(row,'sig',self.market))

    def test_incomplete_records(self):
        for i in range(3):
            row = self.fixture()
            row['meta']['innerInstructions'][0]['instructions'].pop(i)
            self.assertIsNone(lp.withdrawal(row,'sig',self.market))
        row = self.fixture()
        row['meta']['err'] = 'failed'
        self.assertIsNone(lp.withdrawal(row,'sig',self.market))

    def test_raw_receipt_required(self):
        with tempfile.TemporaryDirectory() as d, patch.object(lp,'OUT',Path(d)):
            (Path(d)/'mint.json').write_text(json.dumps(dict(status='proven',pulled=1,signature='sig')))
            e = dict(id='mint',peak=40,end=55,worst=40,trades=[[0]*8+['pool']],
                     rug=dict(markets=[['pump_fun_amm','pool','lp']]))
            self.assertIsNone(lp.confirmed(e))
            (Path(d)/'transactions').mkdir()
            (Path(d)/'transactions/sig.json').write_text(json.dumps(self.fixture()))
            self.assertEqual(lp.confirmed(e)['pulled'],.5)
            self.assertIsNone(lp.confirmed(dict(e,worst=52)))


class NextExam(unittest.TestCase):
    def test_unseen_quarter_and_cutoff(self):
        rows = [dict(mint=str(i),born=i) for i in range(9)]
        self.assertEqual([r['mint'] for r in nxt.select(rows,{'8'},0)],['6','7'])
        self.assertEqual([r['mint'] for r in nxt.select(rows,{'8'},7)],['7'])
        self.assertEqual(nxt.select(rows,{'8'},10),[])
        with self.assertRaises(ValueError):
            nxt.select(rows+rows,set(),0)

    def test_full_grader_with_synthetic_chart(self):
        # A single synthetic coin cannot pass, even if every call was correct.
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            market = root/'chart.json'
            bars = [[900*i,1,1,1,1,1000] for i in range(112)]
            bars[9][3:5] = [.5,.5]
            market.write_text(json.dumps(dict(id='mint',born=50,bars=bars,supply=1e6,asked=100800)))
            receipt = Graduation().fixture(g.MIGRATE_V2)
            (root/'graduations').mkdir()
            (root/'graduations/sig.json').write_text(json.dumps(receipt))
            coin = dict(mint='mint',born=50,file=str(market),sig='sig',verified=True,
                        graduation=g.graduation(receipt,'sig',50))
            manifest = root/'exam-coins.json'
            manifest.write_text(json.dumps(dict(eligible=1,sample=1,rejected=[],accepted=[coin])))
            model = dict(start=0,bend=[0,1],trees=[[-1,0,0,0]])
            (root/'fits.json').write_text(json.dumps({'24h':model}))
            controls = dict(mean=[0]*24,scale=[1]*24,weights=[0]*24,offset=0,bend=[0,1])
            def save(line):
                candidate = dict(fit=dict(model,alarm=line,calm=.28),simple=controls,average=.3)
                (root/'candidate.json').write_text(json.dumps(candidate))
            save(.56)
            with patch.multiple(nxt,CANDIDATE=root,MANIFEST=manifest,FROZEN=root):
                with patch.object(nxt,'exclusions',return_value=(set(),50)):
                    result = nxt.grade()
                    self.assertIs(result['pass24h'],False)
                    self.assertEqual(result['verified']['coins'],1)
                    save(.55)
                    with self.assertRaises(ValueError):
                        nxt.grade()
                save(.56)
                with patch.object(nxt,'exclusions',return_value=({'mint'},50)):
                    with self.assertRaises(ValueError):
                        nxt.grade()

    def test_candles(self):
        with tempfile.TemporaryDirectory() as d:
            bars = [[900*i,1,1,1,1,1000] for i in range(110)]
            bars[9][3:5]=[.5,.5]
            f = Path(d)/'fixture.json'
            f.write_text(json.dumps(dict(id='test',born=0,bars=bars,supply=1e6,asked=99000)))
            rows = [dict(mint='test',born=0,file=str(f))]
            self.assertEqual(nxt.candles(rows),['test'])
            out = nxt.candles(rows,dict(start=0,bend=[0,1],trees=[[-1,0,0,0]]))
            self.assertEqual(out[0][2],1)
            self.assertEqual(out[0][-1],.5)
            import numpy as np
            simple = dict(start=0,bend=[0,1],trees=[[0,0,1,2,-1,0,0,0,-1,1,0,0]])
            features = np.array([[0.],[1.]])
            probs = np.array([.5,1/(1+np.exp(-1))])
            self.assertLess(nxt.check_odds(simple,features,probs),1e-12)
            with self.assertRaises(ValueError):
                nxt.check_odds(simple,features,probs+.01)
            self.assertTrue(all(r[1]%1800==0 for r in out))


if __name__=='__main__':
    unittest.main()
