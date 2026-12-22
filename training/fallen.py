"""Finds the month's biggest coins that fell, checks them, and writes src/fallen.json for the Graveyard.
Run it once a month: python3 training/fallen.py"""
import json,sys,urllib.request,urllib.error,time,datetime
def get(u,k=4):
 for i in range(k):
  try:return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Accept':'application/json'}),timeout=20).read())
  except urllib.error.HTTPError as e:
   if e.code in(400,404):return None
   time.sleep(7*(i+1))
  except Exception:time.sleep(3)
def finish(out):
 first=int(datetime.datetime.now(datetime.timezone.utc).replace(day=1,hour=0,minute=0,second=0,microsecond=0).timestamp());keep=[];names=set()
 for r in out:
  if r['peakAt']<first or r['holders']<1300 or r['vol']<max(1e6,r['peak']) or r['name'].lower() in names:continue
  # Its highest day ever has to be in this month, not in an older run.
  d=(get('https://datapi.jup.ag/v2/charts/%s?interval=1_DAY&baseAsset=%s&to=%d&candles=400&type=price&quote=usd'%(r['mint'],r['mint'],int(time.time())*1000)) or {}).get('candles',[]);time.sleep(1.2)
  if not d or max(x['close'] for x in d)*r['supply']>r['peak']*1.1:print(r['name'],'peaked in an earlier month');continue
  v=get('https://api.rugcheck.xyz/v1/tokens/%s/report'%r['mint']);time.sleep(1.2)
  if not v:print(r['name'],'no wallet report');continue
  known=v.get('knownAccounts') or {};top=sorted((h['pct'] for h in v.get('topHolders') or [] if h['owner'] not in known and h['address'] not in known),reverse=True)
  lock=max([(m.get('lp') or {}).get('lpLockedPct') or 0 for m in v.get('markets') or []] or [0]);risks=[q['name'] for q in v.get('risks') or [] if q['level']=='danger']
  if v.get('rugged') or v.get('mintAuthority') or v.get('freezeAuthority') or lock<50 or sum(top[:10])>45 or (top or [0])[0]>25 or any('history' in q.lower() for q in risks):print(r['name'],'failed: top ten %.0f%%, locked %.0f%%'%(sum(top[:10]),lock),risks);continue
  names.add(r['name'].lower());keep.append(r)
 keep=keep[:16];pairs=get('https://api.dexscreener.com/tokens/v1/solana/'+','.join(r['mint'] for r in keep)) or [];best={}
 for p in pairs:
  m=p['baseToken']['address']
  if m not in best or p.get('liquidity',{}).get('usd',0)>best[m].get('liquidity',{}).get('usd',0):best[m]=p
 rows=[]
 for r in keep:
  p=best.get(r['mint'])
  if not p:continue
  cap=round(p.get('marketCap') or r['cap']);icon=(p.get('info') or {}).get('imageUrl','').split('/images/')[-1].split('?')[0].split('.')[0]
  if cap<=r['peak']*.5:rows.append({k:v for k,v in dict(mint=r['mint'],name=r['name'],icon=icon if 6<=len(icon)<=80 and '/' not in icon else None,pair=p['pairAddress'],dex=p['dexId'],peak=r['peak'],peakAt=r['peakAt']*1000,cap=cap).items() if v})
 json.dump({'made':int(time.time())*1000,'source':'Jupiter four-hour closes, circulating supply, RugCheck, DEX Screener','coins':rows},open('src/fallen.json','w'),indent=1)
 for r in rows:print(r['name'].ljust(12),'$%.2fM'%(r['peak']/1e6),'now $%dK'%(r['cap']/1e3),r['dex'],r.get('icon'))
if __name__=='__main__' and '--finish' in sys.argv:finish(json.load(open('.harvest/fallen.json')));sys.exit()
info={}
for l in open('.harvest/info.jsonl'):
 r=json.loads(l);info[r['id']]=r
extra=set()
g='https://api.geckoterminal.com/api/v2/networks/solana/'
for u in [g+'trending_pools?page=%d&duration=24h'%p for p in range(1,8)]+[g+'dexes/pumpswap/pools?sort=h24_volume_usd_desc&page=%d'%p for p in range(1,9)]:
 d=get(u,2)
 for p in (d or {}).get('data',[]):extra.add(p['relationships']['base_token']['data']['id'].replace('solana_',''))
 time.sleep(6)
extra=[m for m in extra if m not in info];print('extra coins',len(extra),flush=True)
for i in range(0,len(extra),100):
 for r in get('https://lite-api.jup.ag/tokens/v2/search?query='+','.join(extra[i:i+100])) or []:info[r['id']]=r
 time.sleep(3)
stable={'USDC','USDT','SOL','WSOL'}
c=[r for r in info.values() if (r.get('holderCount') or 0)>=1200 and r.get('circSupply') and (r.get('audit') or {}).get('mintAuthorityDisabled') and (r.get('audit') or {}).get('freezeAuthorityDisabled') and (r.get('liquidity') or 0)>=3000 and (r.get('symbol') or '').upper() not in stable]
print('to price',len(c),flush=True);out=[];now=int(time.time());month=now-30*86400
for n,r in enumerate(c):
 d=get('https://datapi.jup.ag/v2/charts/%s?interval=4_HOUR&baseAsset=%s&to=%d&candles=190&type=price&quote=usd'%(r['id'],r['id'],now*1000))
 b=[x for x in (d or {}).get('candles',[]) if x['time']>=month]
 if len(b)>=6:
  # Peak by close, so one stray trade can't make a legend.
  k=max(range(len(b)),key=lambda i:b[i]['close']);peak=b[k]['close']*r['circSupply'];cap=b[-1]['close']*r['circSupply']
  if peak>=500000 and cap<=peak*.35 and cap>=2000:out.append(dict(mint=r['id'],name=r['symbol'],full=r['name'],icon=r.get('icon'),peak=round(peak),peakAt=b[k]['time'],cap=round(cap),liq=r.get('liquidity'),holders=r['holderCount'],vol=round(sum(x['volume'] for x in b)),pad=r.get('launchpad'),born=(r.get('firstPool') or {}).get('createdAt'),supply=r['circSupply']))
 if n%60==0:print(n,len(out),flush=True)
 time.sleep(.75)
out.sort(key=lambda r:-r['peak']);json.dump(out,open('.harvest/fallen.json','w'),indent=0);finish(out)
