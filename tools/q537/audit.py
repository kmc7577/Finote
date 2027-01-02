"""Private QA: python -B tools/q537/audit.py <Q5.32-engine> <Q5.37-engine> <kseries.json> <run-dir>."""
import csv, json, math, sys
from collections import Counter
from pathlib import Path
from statistics import quantiles
from fractions import Fraction

ROOT=Path(__file__).resolve().parents[2]
def read(p):
    return json.loads(p.read_bytes())

def check(before,after,series,out):
    old,new=(read(ROOT/'landing/lib'/f'{v}-catalog.json') for v in ['q532','active'])
    changes=read(ROOT/'tools/q537/questions.json')
    refs={x['id']:x['ref'] for x in changes}
    assert len(refs)==130 and len(old)==200 and old.keys()==new.keys()
    s=read(series)['AP510112AA']['values']
    moves=[s[str(12*(y+1))]/s[str(12*(y-1))]-1 for y in range(2013,2026,3)]
    assert min(moves)>0 and len(moves)==5
    low,mid,high=quantiles(moves,n=4,method='inclusive')
    grid=[1/(1+high)-1,1/(1+low)-1,0,low,high,0,0]
    price='057680-q537-maintenance-price'
    special={price:3480228000,'094820-Y29-5':round((13400000000*849+10617075000*999)*Fraction(21,113000))}
    for i in ('035420-N01-total','035420-N03'):
        special[i]=round(1808800000000*Fraction(6009-2857,4349))
    for i in ('q21-040420-classes-buyers-total','q21-040420-classes-price'):
        special[i]=(64079897-534605)*1000
    matrix=read(out/'auto/scenarios.json')
    cases={(x['id'],x['index']):x for x in matrix}
    assert len(cases)==len(matrix)==838*7
    companies={row['code']:row['base'] for row in read(out/'auto/companies.json')}
    evidence={};rows=[]; counts=Counter()
    for code,record in sorted(old.items()):
        p=Path('studies')/(code+'-'+record['digest']+'.json')
        assert (before/p).read_bytes()==(after/p).read_bytes(),code
        first=read(before/p)
        second=read(after/'studies'/(code+'-'+new[code]['digest']+'.json'))
        assert second['inputDigest']==new[code]['digest']
        assert first.get('peerProfile')==second.get('peerProfile')
        now={q['id']:q for q in second['questions']}
        for q in first['questions']:
            qid=q['id'];ref=refs.get(qid)
            afterid=price if ref=='A31' else qid
            t=now.pop(afterid,None)
            if ref=='B67':
                assert t is None
                action='제외'
            else:
                assert t
                if ref!='A31':assert q['calibration']['rates']==t['calibration']['rates']
                if afterid not in special:assert q['base_won']==t['base_won']
                if ref=='A31':
                    assert all(abs(a-b)<1e-10 for a,b in zip(grid,t['calibration']['rates'],strict=True))
                    action='대체'
                elif t['question']!=q['question']:action='질문 수정'
                elif t['lead']!=q['lead']:action='설명 수정'
                elif t['base_won']!=q['base_won'] or t['scope']!=q['scope']:action='범위 수정'
                else:action='유지'
                if afterid in special:
                    amt=special[afterid]
                    assert amt==t['base_won']
                    base=companies[code]
                    for idx,rate in enumerate(grid if ref=='A31' else t['calibration']['rates']):
                        row=cases[afterid,idx]
                        assert abs(row['salesWon']-base['salesWon']-rate*amt)<1
                    r=cases[afterid,3]
                    evidence[afterid]=dict(base=amt,sales=r['salesWon']-base['salesWon'],op=r['opWon']-base['opWon'],value=r['value']-base['value'])
            counts[action]+=1
            if ref:
                u=t or {}
                rows.append([ref,code,first['name'],action,qid,q['question'],u.get('id'),u.get('question'),u.get('lead'),q['base_won'],u.get('base_won'),u.get('scope')])
        assert not now
    assert len(rows)==130 and special.keys()==evidence.keys()
    with (out/'questions.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(['번호','코드','기업','판정','기존 ID','기존 질문','변경 ID','최종 질문','판단 설명','기존 적용액(원)','최종 적용액(원)','계산 범위'])
        w.writerows(sorted(rows))
    record=dict(companies=len(old),changed=sum(old[k]!=new[k] for k in old),diff=dict(counts),review=Counter(row[3] for row in rows),changes=moves,grid=grid,checks=evidence)
    (out/'audit.json').write_text(json.dumps(record,ensure_ascii=False,indent=2))
    print(record)

if __name__=='__main__':
    check(*map(Path,sys.argv[1:]))
