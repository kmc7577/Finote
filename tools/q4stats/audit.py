"""Cross-checks only. No aggregate or mixed-price growth enters the widths."""
import csv
from collections import defaultdict, Counter
import hashlib
import json
from math import prod
from pathlib import Path
import sqlite3
import sys
from calibration import nonoverlap, P_KEYS
from special import CARBON

def write(path,rows):
    with path.open('w',encoding='utf-8-sig') as fp:
        w=csv.DictWriter(fp,fieldnames=rows[0])
        w.writeheader()
        w.writerows(rows)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def issuers(dest,files):
    data=defaultdict(dict)
    for path in files:
        for r in csv.DictReader(path.open(encoding='utf-8-sig')):
            if r['period_kind']!='FY' or r['metric'] not in ['price','price_change','volume','transport_distance']:continue
            if r['filed_date']>'2026-12-22':continue
            key=tuple(r[k] for k in ['code','product','metric','unit','scope','receipt'])
            data[key][int(r['period_end'][:4])]=r
    allrows=defaultdict(dict)
    for (*series,receipt),years in data.items():
        for year,r in years.items():
            item=dict(code=r['code'],product=r['product'],metric=r['metric'],unit=r['unit'],scope=r['scope'],end=year,
                      receipt=receipt,published=r['filed_date'],url=r['source_url'])
            if r['metric']=='price_change':
                item.update(months=12,start_value='',end_value='',change=float(r['value'])/100)
            elif year-2 in years:
                first,last=float(years[year-2]['value']),float(r['value'])
                if first<=0 or last<=0:continue
                item.update(months=24,start_value=first,end_value=last,change=last/first-1)
            else:continue
            byyear=allrows[tuple(series)]
            if year not in byyear or item['published']<byyear[year]['published']:
                byyear[year]=item
    entries=[]
    for series,years in sorted(allrows.items()):
        first=next(iter(years.values()))
        obs=[(y*12+12,x['change']) for y,x in years.items()]
        selected=nonoverlap(obs,first['months'])
        for y,r in sorted(years.items()):
            flag=first['code']=='272450' and r['end_value'] and r['end_value']<1000
            entries.append(dict(**r,disjoint=(y*12+12,r['change']) in selected,n_disjoint=len(selected),
                                check='단위 재검토 · 학습 제외' if flag else '혼합 단가 또는 부족 표본 · 학습 제외'))
    write(dest/'issuer-check.csv',entries)
    print('issuer ratios',len(entries),'firms',len({r['code'] for r in entries}),'max disjoint',max(r['n_disjoint'] for r in entries))

def company_history(db_file):
    db=sqlite3.connect(db_file.resolve().as_uri()+'?mode=ro',uri=True)
    db.row_factory=sqlite3.Row
    table=defaultdict(dict)
    for r in db.execute("""SELECT code,scope,receipt,eligible_calendar_date as known,
                            period_start as start,period_end as end,amount,basis
                     FROM facts JOIN filings USING(receipt)
                     WHERE field='sales' AND currency='KRW' AND statement='IS'
                     AND basis IN ('fiscal_year','year_to_date')
                     AND eligible_calendar_date<='2026-12-22'
                     ORDER BY eligible_calendar_date,receipt"""):
        if r['start'][5:] not in ('01-01','07-01') or r['end'][5:] not in ('09-30','12-31','06-30'):continue
        if r['basis']=='year_to_date' and (r['start'][5:]!='01-01' or r['end'][5:]!='09-30'):continue
        if r['basis']=='fiscal_year' and (r['start'][5:],r['end'][5:]) not in [('07-01','06-30'),('01-01','12-31')]:continue
        key=(r['code'],r['scope'])
        if float(r['amount'])>0:table[key].setdefault(r['end'],dict(r))
    db.close()
    return table

def changes(c,table,h):
    fiscal='06-30' if '6월' in c['target_period'] else '12-31'
    scope=c['engineScope']
    rows=table[c['code'],scope]
    out=[]
    for key,r in sorted(rows.items()):
        if key[5:]!=fiscal:continue
        y=int(key[:4])
        terms=[(1,f'{y-2}-{fiscal}')]
        if h==15:terms.extend([(1,f'{y-1}-09-30'),(-1,f'{y-2}-09-30')])
        if any(k not in rows for _,k in terms):continue
        base=sum(s*float(rows[k]['amount']) for s,k in terms)
        known=max(rows[k]['known'] for s,k in terms)
        if base<=0 or known>=r['known'] or known>=r['end']:continue
        out.append(dict(code=c['code'],scope=scope,months=h,base=base,then_known=known,
                       base_receipts='|'.join(rows[k]['receipt'] for s,k in terms),
                       end=key,actual=float(r['amount']),actual_known=r['known'],actual_receipt=r['receipt'],
                       sales_change=float(r['amount'])/base-1))
    return out

def extremes(dest,folder,db_file):
    rates=json.loads((dest/'rates.json').read_text())
    table=company_history(db_file)
    histories=[]
    pairs=[]
    combos=[]
    for path in sorted(folder.glob('??????.json')):
        c=json.loads(path.read_text())
        qs=c['questions']
        h=rates[qs[0]['id']]['horizon']
        hist=changes(c,table,h)
        histories.extend(hist)
        effects=[0.,0.]
        for group in dict.fromkeys(q['group'] for q in qs):
            items=[q for q in qs if q['group']==group]
            base=items[0]['base_won']
            assert all(q['base_won']==base for q in items)
            rateset=[rates[q['id']] for q in items]
            assert sum(q['driver_key'] in P_KEYS for q in items)<=1
            components=Counter(r['series'] for r in rateset)
            assert all(r['parts']==components[r['series']] for r in rateset)
            a,b=[prod(1+r['rates'][i] for r in rateset)-1 for i in [0,4]]
            assert -1<a<0<b
            effects[0]+=a*base;effects[1]+=b*base
            pairs.append(dict(code=c['code'],group=group,ids='|'.join(q['id'] for q in items),
                              series='|'.join(components),base_won=base,joint_down=a,joint_up=b,
                              more_than_double=b>=1,scope='개별 상품 · 다른 조건 유지'))
        if c['sales'] and c['sales']>0:
            low,high=[x/c['sales'] for x in effects]
            combos.append(dict(code=c['code'],horizon=h,annual_reference=c['sales'],low=low,high=high,n=len(hist),
                               historical_min=min((r['sales_change'] for r in hist),default=None),
                               historical_max=max((r['sales_change'] for r in hist),default=None),
                               note='기존 연간 금액 고정 스트레스 · 영업모형 검증과 분리'))
    write(dest/'issuer-sales.csv',histories)
    write(dest/'joint.csv',pairs)
    write(dest/'stress.csv',combos)
    print('annual disclosures',len(histories),len({r['code'] for r in histories}),'groups',len(pairs),'doubled',sum(r['more_than_double'] for r in pairs))

def registry(dest):
    merged={}
    for file in sorted(dest.glob('*/kseries.json')):
        merged.update(json.loads(file.read_text()))
    foreign=json.loads((dest/'series.json').read_text())
    extra=json.loads((dest/'extra.json').read_text())
    rows=[]
    for key,r in json.loads((dest/'evidence.json').read_text()).items():
        k=key.split('-')[0]
        if k in merged:
            url='https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10'+merged[k]['query']
        elif k in CARBON:url=CARBON[k][-1]
        elif k in extra:url=extra[k]['url']
        elif k in ('uses','loanCount','memory'):
            keys={'uses':['ACB072a0000','ACB071_0000'],'loanCount':['AB1100000','AH0000'],'memory':['QE30911201AA','QE30911202AA']}
            url=' | '.join('https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10'+merged[x]['query'] for x in keys[k])
        else:url=foreign['meta'][r['source'].split()[-1]][1]
        rows.append(dict(key=key,name=r['label'],source=r['source'],url=url,horizon=r['horizon'],
                         first_end_month=r['observations'][0][0],last_end_month=r['observations'][-1][0],
                         count=len(r['nonoverlap']),sha256_changes=hashlib.sha256(json.dumps(r['observations']).encode()).hexdigest()))
    write(dest/'sources.csv',rows)
    print('sources',len(rows))

if __name__=='__main__':
    folder,dest,db,*files=map(Path,sys.argv[1:])
    issuers(dest,files)
    extremes(dest,folder,db)
    registry(dest)
