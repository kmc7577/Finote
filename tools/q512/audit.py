"""Compare the previous and active generated inputs and verify the new two-year windows."""
from collections import Counter
from pathlib import Path
from statistics import quantiles, mean
import csv, json, math, sys

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT/'landing/lib'
STUDIES = ROOT/'landing/public/engine/studies'

def load(path):
    return json.loads(path.read_text())

def catalog(version):
    return {c:load(STUDIES/(c+'-'+e['digest']+'.json')) for c,e in load(LIB/(version+'-catalog.json')).items()}

def coverage(d):
    groups = {q['group']:q['base_won'] for q in d['questions']}
    amount = sum(groups.values())*(d['scale'] if d['align'] else 1)
    return len(groups),amount/(d['engineSalesWon'] if d['align'] else d['sales'])

def table(folder,name,rows):
    with (folder/(name+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows(rows)

def direction(xs):
    return [sign for sign in (-1,1) if sum(sign*x>0 for x in xs)>=3
            and max(i for i,r in enumerate(xs) if sign*r>0)-min(i for i,r in enumerate(xs) if sign*r>0)>=3]

def study(original,current,folder):
    tests=[['코드','문항','바뀐 방향','같은 방향 구간','2019→21','2020→22','2021→23','2022→24','2023→25','기존 조금','기존 많이','최종 조금','최종 많이','마지막 해 제외 시 유지','출처']]
    for rec in load(ROOT/'tools/q512/series.json'):
        code,key=rec['code'],rec['id']
        def rates(db):
            return next(q for q in db[code]['questions'] if q['id']==key)['calibration']['rates']
        before,after=rates(original),rates(current)
        p=rec['price']
        s=rec['sales']
        # Cross-products avoid replaying the JS level calculation.
        moves=[((s[i]*p[i-2])/(s[i-2]*p[i]) if s else p[i]/p[i-2])-1 for i in range(2,7)]
        sign,=direction(moves)
        sample=[abs(r) for r in moves if sign*r>0]
        lo,_,hi=quantiles(sample,method='inclusive')
        expected=before.copy()
        which=[2+sign,2+sign*2]
        expected[which[0]]=lo*sign
        expected[which[1]]=hi*sign
        assert all(math.isclose(x,y,abs_tol=1e-12) for x,y in zip(expected,after)),key
        tests.append([code,key,'증가' if sign>0 else '감소',len(sample),*moves,
                      *(before[i] for i in which),*(after[i] for i in which),sign in direction(moves[:-1]),' / '.join(rec['receipts'])])
    assert len(tests)==10
    table(folder,'rate-check',tests)
    print('마지막 관측 제외 후 같은 방향의 자료 기준 충족',sum(row[-2] for row in tests[1:]),'/ 9')

def retrospective(history,current,folder):
    selected=load(ROOT/'tools/q55/selected.json')
    comparisons={}
    for row in load(history):
        key=row['id']
        if key not in selected or row['status']!='적용':continue
        data=selected[key]
        q=next(q for q in current[row['code']]['questions'] if q['id']==key)
        assert q['calibration']['version']=='Q5.5'
        for sign,name in ((1,'increase'),(-1,'decrease')):
            if not data[name]:continue
            series={int(y):abs(d) for y,d in row['changes'].items() if sign*d>0}
            for end,value in series.items():
                prior=[v for yr,v in series.items() if yr<=end-3]
                if len(prior)<3:continue
                lo,_,hi=quantiles(prior,method='inclusive')
                def score(l,u):
                    return (u-l)+4*max(0,l-value,value-u)
                # A reused panel is only one observation.
                k=(data['ref'],end,sign)
                scores=(score(lo,hi),score(.05,.10))
                assert comparisons.setdefault(k,scores)==scores
    table(folder,'historical',[['근거','종료년도','방향','분위수 구간 점수','공통 눈금 구간 점수']]+[[*k,*v] for k,v in comparisons.items()])
    print('중복 제거 후 비교',len(comparisons),'평균 구간 점수',*[mean(v) for v in zip(*comparisons.values())])

def main(folder):
    original,current=catalog('q55'),catalog('active')
    assert original.keys()==current.keys() and len(current)==200
    study(original,current,folder)
    if len(sys.argv)>2:retrospective(Path(sys.argv[2]),current,folder)
    companies=[['종목코드','기업명','기존 문항','최종 문항','기존 사업 수','최종 사업 수','기존 기준액 합계/전사','현재 기준액 합계/전사','비용 규칙','사업별 조정','주의사항','변경 여부']]
    questions=[['종목코드','기업명','구분','종전 ID','최종 ID','종전 질문','최종 질문','기준액 원','요인','산정판','기준 기간','접수번호','적용 범위','금액 출처']]
    for code,d in sorted(current.items()):
        old=original[code]
        previous={q['id']:q for q in old['questions']}
        n,r=coverage(old)
        m,t=coverage(d)
        companies.append([code,d['name'],len(previous),len(d['questions']),n,m,r,t,d['cost']['rule'],bool(d['cost'].get('groups')),d.get('reviewNotice',''),d['inputDigest']!=old['inputDigest']])
        for q in d['questions']:
            k=q['id']
            ref=k if k in previous else next((x for x in q.get('oldIds',[]) if x in previous),None)
            was=previous.pop(ref,{})
            status='추가' if not was else '교체' if ref!=k else '유지' if was==q else '수정'
            questions.append([code,d['name'],status,ref,k,was.get('question'),q['question'],q['base_won'],q['driver'],q['calibration']['version'],d['period'],d['receipt'],q['scope'],q['source']])
        for k,q in previous.items():
            assert k in d['retiredIds']
            questions.append([code,d['name'],'제외',k,None,q['question'],None,None,q['driver'],None,d['period'],d['receipt'],'인도 일정 미확인',q['source']])
    table(folder,'companies',companies)
    table(folder,'questions',questions)
    print('문항',Counter(r[2] for r in questions[1:]),'사업 수',sum(r[5] for r in companies[1:]))
    print('비용',Counter(r[8] for r in companies[1:]),'사업 조정',sum(r[9] for r in companies[1:]))
    print('비중 50% 미만',[(r[1],round(r[6]*100,1),round(r[7]*100,1)) for r in companies[1:] if min(r[6],r[7])<.5])

if __name__=='__main__':
    main(Path(sys.argv[1]))
