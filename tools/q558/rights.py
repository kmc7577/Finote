"""Fail closed when provenance, amounts, or local packaging conditions drift."""
import csv
import gzip
import json
import sys
from collections import Counter
from pathlib import Path


def run(cards,pack,out):
    read=lambda p:json.loads(p.read_bytes())
    ledger=json.loads(gzip.decompress(cards.read_bytes()))
    assert ledger['internal'] and ledger['releaseApproved'] is False
    cfg=read(pack/'wrangler.json')
    assert cfg['workers_dev'] is cfg['preview_urls'] is cfg['observability']['enabled'] is False
    assert not cfg.get('routes') and not cfg.get('route') and cfg['assets']['run_worker_first']
    assert cfg['vars']['RELEASE']=='local'
    assert [d['database_id'] for d in cfg['d1_databases']]==['00000000-0000-0000-0000-000000000000']
    dirs=pack/'site/engine/studies'
    expected=read(Path('landing/lib/active-catalog.json'))
    assert {f.name for f in dirs.iterdir()}=={f"{c}-{item['digest']}.json" for c,item in expected.items()}
    assert len(ledger['companies'])==len(expected)==200
    assert {c['code'] for c in ledger['companies']}==set(expected)
    totals=Counter()
    by_table={}
    rows=[]
    for card in ledger['companies']:
        code=card['code']
        data=read(dirs/f"{code}-{card['version']}.json")
        assert data['name']==card['name'] and card['version']==data['inputDigest']
        assert set(data['peerProfile']['methods'])==set(card['methods'])
        qs={q['id']:q for q in data['questions']}
        assert set(qs)=={q['id'] for q in card['questions']} and len(qs)==len(card['questions'])
        group=Counter()
        for q in card['questions']:
            original=qs[q['id']]
            assert original['question']==q['question']
            rates=original['calibration']['rates']
            for side,indices in [('up',(3,4)),('down',(1,0))]:
                ref=q[side]
                assert ref['pct']==[rates[i]*100 for i in indices]
                group[ref['category']]+=1
                group['원조회일 없음']+=not bool(ref['retrieved'])
                for k in set(ref['tables']):
                    entry=by_table.setdefault(k,{'codes':set(),'uses':0,'missing':0})
                    entry['codes'].add(code)
                    entry['uses']+=1
                    entry['missing']+=not bool(ref['retrieved'])
        group['배수 방법']=len(card['methods'])
        group['배수 회사']=int(bool(card['methods']))
        totals.update(group)
        rows.append((code,card['name'],len(qs),group))
    keys=['한국은행 표만','타기관 포함','미확정','ECOS 외','원조회일 없음','배수 방법']
    for k in keys+['배수 회사']:
        if k!='원조회일 없음': assert totals[k]==ledger['totals'][k]
    assert sum(totals[k] for k in keys[:4])==1676
    with (out/'rights.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(['코드','회사','문항',*keys,'공개 판정'])
        for c,n,count,g in rows:
            w.writerow([c,n,count,*[g[k] for k in keys],'보류'])
    with (out/'tables.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(['ECOS 표','회사 수','사용 방향 수(표 간 중복 있음)','원조회일 없음','대조 코드'])
        for k,x in sorted(by_table.items(),key=lambda i:-i[1]['uses']):
            w.writerow([k,len(x['codes']),x['uses'],x['missing'],' '.join(sorted(x['codes']))])
    print('Internal only',totals)
if __name__=='__main__':
    if not __debug__:raise SystemExit('Enable assertions')
    run(*map(Path,sys.argv[1:]))
