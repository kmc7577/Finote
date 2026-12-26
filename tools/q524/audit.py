"""Reconcile two full checks, never read or export the survey databases.
Usage: python -B tools/q524/audit.py Q520_AUTO Q524_AUTO Q524_OUTPUT
"""
from pathlib import Path
import csv,json,sys
from collections import Counter

def read(p):return json.loads(Path(p).read_bytes())
def index(rows,keys):
    result={tuple(row[k] for k in keys):row for row in rows}
    assert len(result)==len(rows)
    return result
def write(p,rows):
    with p.open('w',encoding='utf-8-sig',newline='') as stream:csv.writer(stream).writerows(rows)

def check(before,after,out):
    stats=read(after/'stats.json')
    assert stats['companies']==stats['workerMatches']==stats['priced']==200
    assert stats['questions']==836 and stats['responses']==7*836 and stats['methods']==3200
    assert not stats['blocked']
    keys=['code','id','index']
    old,now=[index(read(p/'scenarios.json'),keys) for p in (before,after)]
    assert old.keys()==now.keys() and len(now)==5852
    decisions=read('tools/q521/decisions.json')
    diff=[['기업','코드','문항 ID','질문','보기','기존 %','현재 %','기존 매출 원','현재 매출 원','기존 영업이익 원','현재 영업이익 원','기존 예상 한 주 가치 원','현재 예상 한 주 가치 원']]
    cat=read('landing/lib/active-catalog.json')
    companies={k:read(f"landing/public/engine/studies/{k}-{m['digest']}.json") for k,m in cat.items()}
    prior=read('landing/lib/q520-catalog.json')
    change=set()
    for (code,k,i),row in now.items():
        previous=old[(code,k,i)]
        d=companies[code]
        q=next(v for v in d['questions'] if v['id']==k)
        if not decisions.get(k,{}).get('up',{}).get('raw') or i not in (3,4):
            assert row==previous,(code,k,i)
            continue
        assert row['pct']!=previous['pct'] and row['value']!=previous['value']
        change.add(k)
        diff.append([d['name'],code,k,q['question'],q['choices'][i],
            *[x[key] for key in ('pct','salesWon','opWon','value') for x in (previous,row)]])
    assert len(diff)==31 and len(change)==15
    write(out/'impact.csv',diff)
    base={r['code']:r for r in read(before/'companies.json')}
    checked={r['code']:r for r in read(after/'companies.json')}
    reports={r['code']:r for r in read(after/'bulk.json')}
    pdf={r['code']:r for r in map(json.loads,(after/'pdf.jsonl').read_text().splitlines())}
    numerical=read(after/'independent.json')
    assert cat.keys()==companies.keys()==checked.keys()==base.keys()==reports.keys()==pdf.keys()==numerical.keys()
    results=[['기업','코드','문항','기본 평가법','실적 유지 시 예상 한 주 가치 원','Q5.21 검토 방향','보정 변경 방향','한 건 제외 10%p 초과','한 해 제외 10%p 초과','한 해 제외 비교 부족','PDF 페이지','버전','구버전']]
    methods=[['기업','코드','평가법','계산 여부','판정']]
    for code,d in companies.items():
        assert checked[code]['base']==base[code]['base']
        assert d['code']==code and d['inputDigest']==cat[code]['digest']
        assert len(checked[code]['methods'])==len({m['id'] for m in checked[code]['methods']})==16
        assert sum(m['state']=='추천' for m in checked[code]['methods'])==1
        assert not pdf[code]['issues'] and pdf[code]['pages']==reports[code]['pages']
        assert not reports[code]['missing']
        assert numerical[code]['n']==numerical[code]['effective']==len(d['questions'])
        assert numerical[code]['priced']
        for m in checked[code]['methods']:
            methods.append([d['name'],code,m['id'],m['ready'],m['state']])
        sides=[q['calibration']['review520'][side] for q in d['questions'] for side in decisions.get(q['id'],{})]
        results.append([d['name'],code,len(d['questions']),reports[code]['method'],reports[code]['base'],
            len(sides),sum(q['id'] in change for q in d['questions']),sum(r['risk']>.1 for r in sides),
            sum(r.get('block521',0)>.1 for r in sides),sum('block521' not in r for r in sides),
            pdf[code]['pages'],cat[code]['digest'],prior[code]['digest']])
    assert Counter(x[-1] for x in methods[1:])==stats['states']
    write(out/'issuers.csv',results);write(out/'methods.csv',methods)
    print('companies',len(results)-1,'changed single-choice scenarios',len(diff)-1,'identical',len(now)+1-len(diff))
    print('flagged/adjusted/residual/annual sensitive/insufficient',*[sum(bool(row[n]) for row in results[1:]) for n in range(5,10)])
    print('reports',len(pdf),'pages',sum(v['pages']for v in pdf.values()),'methods',len(methods)-1)

if __name__=='__main__':check(*map(Path,sys.argv[1:]))
