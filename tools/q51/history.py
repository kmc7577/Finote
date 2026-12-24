"""Issuer checks on conceptually close series, not proof of user accuracy."""
import csv
import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'q4stats'))
from calibration import widths
from check import derive


def study(folder, evidence):
    def read(name):
        with (folder / name).open(encoding='utf-8-sig') as f:
            return list(csv.reader(f))[1:]
    samples = []
    def evaluate(product, end, key, actual, source):
        series = evidence[key]
        h = series['horizon']
        assert end <= 2025 and actual != 0
        # For 15m ending in December use no annual endpoints after the previous September.
        last = (end*12 + 12 - h - 12)//12
        old = [(t,v) for t,v in series['observations'] if t <= 12*(last+1)]
        baseline = widths(old,h)[0]
        rolling = derive(series,last,1)
        indices = (3,4) if actual>0 else (0,1)
        def distance(rates):
            return min(abs(actual-rates[i]) for i in indices)*100
        samples.append(dict(product=product,period=end,months=h,source=source,cutoff=last,
                            actual_pct=actual*100,old_pp=distance(baseline),rolling_pp=distance(rolling)))

    phones=read('04-Samsung-phones.csv')
    assert [x[0] for x in phones]==[f'{y}Q{q}' for y in range(2022,2026) for q in range(1,5)]
    def weighted(block):
        units=sum(float(r[2]) for r in block)
        return units, sum(float(r[2])*float(r[3]) for r in block)/units
    for year in (2024,2025):
        start=(year-2022)*4
        before=weighted(phones[start-5:start-1])
        after=weighted(phones[start:start+4])
        for i,(key,name) in enumerate([('QV309512AA','스마트폰 수량'),('QE30951201AA','스마트폰 평균가격')]):
            evaluate(name,year,key+'-15-12',after[i]/before[i]-1,'삼성 IR '+phones[start-5][0]+' ~ '+phones[start+3][0])
    for name,first,end,a,b,rate,note in read('03-Orion-24m.csv'):
        if '보류' in note or '2022' in [first,end]:
            continue
        assert int(end)-int(first)==2 and abs(100*(int(b)/int(a)-1)-float(rate))<.0001
        evaluate(name,int(end),'AP301151AA-24-12',int(b)/int(a)-1,'오리온 내수 원/kg')
    groups = {}
    for name, rows in [('삼성 스마트폰',samples[:4]),('스마트폰 수량',samples[:4:2]),
                       ('스마트폰 평균가격',samples[1:4:2]),('오리온 국내',samples[4:])]:
        groups[name]={'n':len(rows),'endpoints':len({x['period'] for x in rows}),
                      **{k:statistics.mean(x[k] for x in rows) for k in ('old_pp','rolling_pp')}}
    annual = [(int(y),float(r)) for y,n,r,*rest in read('01-Samsung-ASP.csv') if n=='메모리' and r]
    return dict(summary=groups, observations=samples, memory_12m_only=annual,
                limits='최신 개정 통계의 과거 구간 사용. 동일 기간 관측은 독립적이지 않음. 12개월 등락률은 15개월 보정에서 제외.')


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Enable Python assertions')
    print(json.dumps(study(Path(sys.argv[1]),json.loads(Path(sys.argv[2]).read_text())),
                     ensure_ascii=False,indent=2))
