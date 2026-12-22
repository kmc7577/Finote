"""Collect historical FSC listing records by issuer and date range."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import re
import sqlite3
import time
from urllib import error, parse, request
import xml.etree.ElementTree as ET

FIELDS = 'basDt srtnCd isinCd mrktCtg itmsNm crno corpNm'.split()
URL = 'https://apis.data.go.kr/1160100/GetKrxListedInfoService_V3/getItemInfo_V3'
PILOT = ('005930','271560')
PILOT_ISIN = {'005930':'KR7005930003','271560':'KR7271560005'}

class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None

def digest(rows):
    return hashlib.sha256(json.dumps(sorted(rows,key=lambda r:r['basDt']),sort_keys=True,ensure_ascii=False).encode()).hexdigest()

def read(code,start,end,variant):
    rows = {}
    total = None
    size = 100 if (start,end)==('20260901','20261201') else 2000
    for page in range(1,10):
        args = dict(serviceKey=os.environ['FSC_LISTING_SERVICE_KEY'],srtnCd=code,
                    beginBasDt=start,endBasDt=end,numOfRows=size,pageNo=page,resultType='xml')
        if variant=='isin':
            del args['srtnCd']
            args['isinCd']=PILOT_ISIN[code]
        elif variant=='prefix':
            args['srtnCd']='A'+code
        failure='timeout'
        for delay in (0.2,2,4):
            time.sleep(delay)
            try:
                with request.build_opener(NoRedirect).open(URL+'?'+parse.urlencode(args),timeout=20) as response:
                    raw = response.read(16_000_001)
                break
            except error.HTTPError as exc:
                failure='HTTP '+str(exc.code)
                if 400 <= exc.code < 500 and exc.code != 429:
                    raise ValueError('HTTP denial') from None
            except OSError:
                pass
        else:
            raise ValueError('network retries exhausted: '+failure)
        if len(raw)>16_000_000 or b'<!DOCTYPE' in raw:
            raise ValueError('response bounds')
        root=ET.fromstring(raw)
        if root.findtext('header/resultCode') not in ('00','0','0000'):
            raise ValueError('API rejected request')
        count=int(root.findtext('body/totalCount','-1'))
        current=int(root.findtext('body/pageNo','0'))
        width=int(root.findtext('body/numOfRows','0'))
        items=root.findall('body/items/item')
        if current!=page or width!=size or not 0<=count<=1400 or total not in (None,count) or len(items)!=min(width,count-len(rows)):
            raise ValueError('pagination mismatch')
        total=count
        for item in items:
            row={k:(item.findtext(k) or '').strip() for k in FIELDS}
            day=row['basDt']
            if row['srtnCd']=='A'+code:
                row['srtnCd']=code
            if row['srtnCd']!=code or not start<=day<end or day in rows:
                raise ValueError('code, date or duplicate mismatch')
            if not re.fullmatch(r'[A-Z0-9]{12}',row['isinCd']):
                raise ValueError('invalid ISIN')
            rows[day]=row
        if len(rows)==total:
            return list(rows.values())
    raise ValueError('pagination limit')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--db',required=True)
    p.add_argument('--codes',required=True)
    p.add_argument('--pilot',required=True)
    a=p.parse_args()
    if not os.environ.get('FSC_LISTING_SERVICE_KEY'):
        raise SystemExit('missing FSC listing secret')
    codes=a.codes.split(',')
    expected=json.loads(a.pilot)
    variant=None
    for candidate in ('prefix','isin','code'):
        matches=[]
        for code in PILOT:
            try:
                rows=read(code,'20260901','20261201',candidate)
                match=len(rows)==61 and digest(rows)==expected[code]
                print('Pilot',candidate,code,len(rows),'match',match,flush=True)
                matches.append(match)
            except (ValueError,ET.ParseError):
                print('Pilot',candidate,code,'response rejected',flush=True)
                break
        if matches==[True,True]:
            variant=candidate
            break
    if variant is None:
        raise SystemExit('listing range mismatch')
    if os.environ.get('NARU_LISTING_PILOT_ONLY')=='1':
        return
    os.umask(0o077)
    def collect(code):
        try:
            return code,read(code,'20211222','20261222',variant),None
        except Exception as exc:
            return code,None,type(exc).__name__
    with sqlite3.connect(a.db) as db, ThreadPoolExecutor(5) as pool:
        db.execute('create table if not exists listing_range(code text, day text, payload text, primary key(code,day))')
        db.execute('create table if not exists requests(code text primary key, count integer, status text)')
        done={r[0] for r in db.execute("select code from requests where status='ok'")}
        failures=0
        for code,rows,problem in pool.map(collect,[c for c in codes if c not in done]):
            with db:
                if problem:
                    failures+=1
                    print('FAILED',code,problem,flush=True)
                else:
                    db.executemany('insert or replace into listing_range values(?,?,?)',
                                   ((code,r['basDt'],json.dumps(r,ensure_ascii=False)) for r in rows))
                db.execute('insert or replace into requests values (?,?,?)',
                           (code,len(rows or []),problem or 'ok'))
        print('Listing completeness',db.execute('select count(*),sum(count) from requests where status=\'ok\'').fetchone(),flush=True)
    raise SystemExit(int(bool(failures)))

if __name__=='__main__':
    main()
