"""Run after q512/paths.py. Compare against a completed Q5.12 path export using the same private snapshot."""
from collections import Counter
from pathlib import Path
import csv, json, re, subprocess, sys
HERE=Path(__file__).resolve().parent
import importlib.util
spec=importlib.util.spec_from_file_location('prior_audit',HERE.parent/'q512/audit.py')
prior=importlib.util.module_from_spec(spec)
spec.loader.exec_module(prior)

def index(p):
    with p.open(encoding='utf-8-sig') as fp:
        rows=list(csv.reader(fp))[1:]
    answer={row[0]:row for row in rows}
    assert len(answer)==len(rows)==200
    return answer

def compare(previous,output):
    old=prior.catalog('q512')
    new=prior.catalog('active')
    before=index(previous/'paths.csv')
    after=index(output/'paths.csv')
    proof=index(previous/'companies.csv')
    assert before.keys()==after.keys()==old.keys()==new.keys()==proof.keys()
    few=json.loads(subprocess.check_output(['node','-p',"JSON.stringify(require('./few.cjs').review)"],cwd=HERE))
    more={r.split('rcpNo=')[1][:14]:r.split('|')[3] for r in (HERE/'four.md').read_text().splitlines() if r.startswith('|[')}
    companies=[['종목코드','기업명','검토 구분','실적 전','실적 후','가치 반영 전(비교 포함)','가치 반영 후(비교 포함)','적용액/전사 전','적용액/전사 후','판매 기준 수','비용 기본 규칙','사업별 비용 예외','질문 변경 이유 또는 한계','이어서 확인할 항목','공시','실적 기준','범위','이전 버전','현재 버전']]
    questions=[['종목코드','기업명','문항 ID','판정','기존 문장','현재 문장','단서','첫 변화','제품','적용 범위','계산 기준 원','사업 근거','변화 폭 근거','변화 폭 유형','비용 가정','기존 ID']]
    methods=[['종목코드','기업명','평가법','적용 판정','계산 가능']]
    stats=Counter()
    target=set()
    workers={v['code']:v for v in prior.load(output/'auto/companies.json')}
    for c in sorted(before):
        x,y=old[c],new[c]
        assert x['receipt']==y['receipt'] and x['name']==y['name']==before[c][1]==after[c][1]
        ng,lo=prior.coverage(x)
        groups,hi=prior.coverage(y)
        assert abs(lo-float(proof[c][7]))<1e-9
        n,m=int(before[c][7]),int(after[c][7])
        flags=[]
        if n<5:flags.append('질문')
        if lo<.5:flags.append('적용 범위')
        if lo>1.001:flags.append('내부 거래')
        if flags:target.add(c)
        assert bool(flags)==(x['inputDigest']!=y['inputDigest']),c
        newly=m>=5 and n<5
        stats.update({'실적 전':len(x['questions']),'실적 후':len(y['questions']),'5개 이상 전':int(n>=5),'5개 이상 후':int(m>=5),
          '비교 제외 5개 이상 전':int(len(x['questions'])>=5),'비교 제외 5개 이상 후':int(len(y['questions'])>=5),
          '기준 통과 추가':int(newly),'보강 후 5개 미만':int(m<5),'적용 절반 미만':int(hi<.5),'총액 초과':int(hi>1.00001),
          '영업비용 사업별':int(bool(y['cost'].get('groups'))),'적용 기준 변경':int(lo!=hi),'질문 수 증가':int(len(x['questions'])<len(y['questions']))})
        gate=[]
        if m<5:gate.append('독립적으로 답할 수 있는 추가 요인')
        if hi<.5:gate.append('미반영 사업의 별도 실적과 이익')
        if hi>1.00001:gate.append('외부 매출과 부문별 조정액')
        if c=='471820':gate.append('연결 기준 비교 기간 확대')
        note=few[c][5] if c in few else more.get(y['receipt'],y.get('reviewNotice',''))
        if c=='471820':note='연결 이익으로 비교 가능한 공통 월말은 3개다. 본사 전망으로 연결 이익을 근사한다.'
        if c=='189690':note='월정액을 포함하므로 계약서 발송 건수를 유료 이용 회사 수로 교체했다. 리포트 프로그램 단가를 따로 묻는다.'
        assert not m<5 or note,c
        companies.append([c,x['name'],' · '.join(flags) or '회귀 검사',len(x['questions']),len(y['questions']),n,m,lo,hi,groups,y['cost']['rule'],
          len(y['cost'].get('groups',{})),note,' · '.join(gate),'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+y['receipt'],y['engineEnd'],y['engineScope'],x['inputDigest'],y['inputDigest']])
        for method in workers[c]['methods']:
            methods.append([c,y['name'],method['id'],method['state'],method['usable']])
        a={q['id']:q for q in x['questions']}
        b={q['id']:q for q in y['questions']}
        for key in dict.fromkeys([*b,*a]):
            q=b.get(key,{})
            p=a.get(key,{})
            kind=('이전판에만 보존' if not q else '신규 ID' if not p else '문안 변경' if any(p[k]!=q[k] for k in ('lead','question')) else '근거·계산·범위 변경' if q!=p or x['cost']!=y['cost'] else '유지')
            stats[kind]+=1
            cost=y['cost'].get('groups',{}).get(q.get('group'),y['cost'])
            factor=(y['scale'] if y['align'] else 1)
            questions.append([c,y['name'],key,kind,p.get('question'),q.get('question'),q.get('lead'),q.get('driver'),q.get('product'),
                q.get('scope'),round(q['base_won']*factor) if q else None,q.get('source'),q.get('calibration',{}).get('source'),
                q.get('calibration',{}).get('grade'),cost['why'] if q else None,', '.join(q.get('oldIds',[key]))])
    assert len(methods)==3201 and len(target)==66 and len(few)==41
    for name,rows in [('companies',companies),('questions',questions),('methods',methods)]:
        prior.table(output,name,rows)
    print(dict(stats))
    print('5개 이상 진입', [r[1] for r in companies[1:] if r[5]<5<=r[6]])
    print('저비중',[(r[1],round(100*r[8],2)) for r in companies[1:] if r[8]<.5])
    print('총액 초과',[(r[1],round(100*r[8],3)) for r in companies[1:] if r[8]>1.00001])
    print('계산 가능 조합',sum(r[-1] for r in methods[1:]))
if __name__=='__main__':
    compare(*map(Path,sys.argv[1:]))
