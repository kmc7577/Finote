"""Reproduce issuer proxies from private extracts. Publish only derived ratios and locators."""
import csv
import hashlib
import json
import re
import sys
from itertools import product
from pathlib import Path
from zipfile import ZipFile

from lxml import etree

FILINGS = ['20220323000300','20230315001259','20240313000527','20250808000624','20260318001320']


def rows(folder, prefix):
    with next(folder.glob(prefix+'-*.csv')).open(encoding='utf-8-sig') as f:
        return list(csv.reader(f))[1:]


def phones(folder):
    periods, sources = [], []
    for i,(t,label,q,p,pages,url) in enumerate(rows(folder,'04')):
        assert t == f'{2022+i//4}Q{i%4+1}' and label == ('판매량' if i<8 else '출하량')
        call = (folder.parent/f'C{t}kor.call').read_text().splitlines()
        assert url == call[0] and re.fullmatch('[a-f0-9]{64}',call[1])
        text = ''.join(''.join(line.split()[1:]) for line in call[3:]
                       if line.split() and line.split()[0] in pages.split('-')).replace(',','')
        a,b = q
        variants = (q+'00만대', a+'천'+(b+'백' if b!='0' else '')+'만대')
        assert any(x in text for x in variants) and '스마트폰' in text and 'ASP' in text and p in text,t
        periods.append((int(q),int(p)))
        sources.append(dict(period=t,label=label,page=pages,url=url,pdfSha256=call[1]))
    assert len(periods)==16
    def sums(block):
        units = sum(q for q,p in block)
        return units,sum(q*p for q,p in block)/units
    def bounds(block):
        # Rounding sensitivity, not an error model. Ratio extrema are at vertices.
        corners = [sums([(q+d,p) for (q,p),d in zip(block,ds)])
                   for ds in product([-.5,.5],repeat=4)]
        return [(min(x)-j*.5,max(x)+j*.5) for j,x in enumerate(zip(*corners))]
    moves = []
    for i in range(8,16):
        before,after = periods[i-8:i-4],periods[i-3:i+1]
        q,p = [y/x-1 for x,y in zip(sums(before),sums(after))]
        band = [[c/b-1,d/a-1] for (a,b),(c,d) in zip(bounds(before),bounds(after))]
        moves.append(dict(end=sources[i]['period'],quarter=i,quantity=q,price=p,rounding=band))
    checks = []
    for yr,name,rate,_,receipt,url,*rest in rows(folder,'01'):
        if name!='스마트폰' or not 2023<=int(yr)<=2025:
            continue
        i = (int(yr)-2022)*4
        growth = 100*(sums(periods[i:i+4])[1]/sums(periods[i-4:i])[1]-1)
        assert round(growth)==float(rate)
        checks.append(dict(year=yr,dartPct=float(rate),computedPct=growth,url=url))
    assert len(checks)==3
    return dict(sources=sources,annual=checks,moves=moves,months=15)


def extract(path,receipt,year):
    with ZipFile(path) as z:
        raw = z.read(receipt+'.xml')
    xml = raw.decode('utf8' if '오리온'.encode() in raw else 'cp949').encode()
    root = etree.fromstring(xml,etree.XMLParser(no_network=True,resolve_entities=False,recover=True))
    prices, sales = [], []
    for table in root.iter('TABLE'):
        records = [[''.join(''.join(c.itertext()).split()) for c in r] for r in table.iter('TR')]
        if any(r[:2]==['포카칩','내수'] for r in records):
            prices.append(records)
        if any('제품' in r and '(주)오리온' in r for r in records) and ['파이','내수'] in [r[:2] for r in records]:
            sales.append(records)
    assert len(prices)==len(sales)==1,receipt
    p,s = prices[0],sales[0]
    for table in (p,s):
        assert all(str(year-j) in cell for j,cell in enumerate(table[0][-3:] if table==s else table[0][1:4]))
    assert '제품' in s[1] and '상품' in s[16]
    assert s[4][:2]==['파이','내수'] and s[7][:2]==['스낵','내수']
    k = next(i for i,r in enumerate(s) if r[0]=='매출에누리등')
    assert s[k-1][0]=='소계' and s[k+1][0]=='합계'
    def val(row,j):
        return int(row[-3+j].strip('()').replace(',',''))
    for j in range(3):
        gross,allowance,net = [val(r,j) for r in s[k-1:k+2]]
        assert abs(gross-allowance-net)<=1 and gross>net>0
        amount = [val(s[i],j) for i in (4,7)]
        price = [int(next(r for r in p if r[:2]==[name,'내수'])[2+j].replace(',',''))
                 for name in ('초코파이','포카칩')]
        yield dict(year=year-j,amount=amount,price=price,net=sum(amount)*net/gross)


def orion(folder,archive):
    moves,sources,vintages = [],[],{}
    prices = {(r[8],r[1],int(r[3])):int(r[4]) for r in rows(folder,'02') if r[0]=='한국' and r[2]=='원/kg'}
    for year,receipt in enumerate(FILINGS,2021):
        path = next(archive.glob('**/'+receipt+'.zip'))
        data = list(extract(path,receipt,year))
        for row in data:
            assert row['price']==[prices[receipt,key,row['year']] for key in ('초코파이','포카칩')]
        vintages[year] = data
        end,_,start = data
        ratio = end['net']/start['net']
        relatives = [x/y for x,y in zip(end['price'],start['price'])]
        def index(weights):
            return sum(x*y for x,y in zip(weights,relatives))/sum(weights)
        p = index(start['amount'])
        moves.append(dict(end=year,quarter=year*4,price=p-1,quantity=ratio/p-1,net=ratio-1,
                          equalWeightPrice=index([1,1])-1,grossResidual=sum(end['amount'])/sum(start['amount'])/p-1))
        sources.append(dict(year=year,receipt=receipt,xmlZipSha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                            url='https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+receipt))
    return dict(months=24,sources=sources,moves=moves,baseWon=round(end['net']*1e6),
                grossWon=sum(end['amount'])*10**6,
                revised=[y for y in range(2019,2026) if len({tuple(r['price']) for v in vintages.values()
                         for r in v if r['year']==y})>1]),vintages


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Enable assertions')
    folder,archive,output = map(Path,sys.argv[1:])
    samsung = phones(folder)
    snack,private = orion(folder,archive)
    (output/'private.json').write_text(json.dumps(private))
    (output/'issuer.json').write_text(json.dumps({'005930':samsung,'271560':snack},ensure_ascii=False,indent=2)+'\n')
