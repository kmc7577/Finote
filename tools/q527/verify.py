"""Second pass from exported CSVs, separate from the company screening code."""
from collections import Counter, defaultdict
import csv
import json
import math
from pathlib import Path
import sys


def records(path):
    with path.open(encoding='utf-8-sig', newline='') as stream:
        return list(csv.DictReader(stream))


def read(path):
    return json.loads(path.read_bytes())


def audit(old, out, current=None):
    listed = read(out/'issuers.json')
    selected = read(out/'codes.json')
    waiting = records(out/'waiting.csv')
    assert len(listed) == len({r['코드'] for r in listed}) == 200
    assert all(type(code) is str and len(code)==6 for code in selected)
    assert {r['코드'] for r in waiting}.isdisjoint(selected)
    assert len(selected)==3 and len(waiting)==197
    assert set(selected)=={'004370','014680','038680'}
    assert set(selected) | {r['코드'] for r in waiting} == {r['코드'] for r in listed}
    paths = {r['코드']:r for r in records(old/'paths.csv')}
    count = Counter(r['코드'] for r in records(out/'questions.csv'))
    for r in records(old/'issuers.csv'):
        code = r['코드']
        row = next(x for x in listed if x['코드']==code)
        assert row['실적']==count[code]==int(r['문항'])
        assert row['경로']==int(paths[code]['가치 반영 가능 합계'])
    assert sum(x['실적']<=3 for x in listed)==43
    assert sum(x['경로']<=3 for x in listed)==39
    assert len(records(out/'short-periods.csv'))==9
    def method_keys(rows):
        return {(x['코드'],x['평가법']):x.get('상태',x.get('판정')) for x in rows}
    states = method_keys(records(out/'methods.csv'))
    assert len(states)==3200 and states==method_keys(records(old/'methods.csv'))
    raw = read(old/'auto/scenarios.json')
    joint = read(old/'auto/joint.json')
    assert len(joint)==800
    totals = {r['code']:r['base'] for r in read(old/'auto/companies.json')}
    for case in joint:
        code = case['code']
        if code not in selected:
            continue
        groups = defaultdict(list)
        for x in raw:
            if x['code']==code and x['index']==case['index']:
                groups[x['amount']].append(x['pct']/100)
        assert len(groups)==(2 if code=='004370' else 3)
        diff = sum(amount*(math.prod(1+r for r in rates)-1) for amount,rates in groups.items())
        assert abs(totals[code]['salesWon']+diff-case['salesWon'])<.1
    risk = records(out/'sensitivity.csv')
    assert len({(r['문항ID'],r['방향']) for r in risk})==47
    one = {r['코드'] for r in risk if float(r['한건큰pp'])>10}
    assert one=={r['코드'] for r in records(old/'issuers.csv') if int(r['한 건 제외 10%p 초과'])}
    if current:
        for f in ['companies.json','scenarios.json','joint.json','independent.json']:
            assert read(current/'auto'/f) == read(old/'auto'/f), f
        before, after = [read(v/'auto'/'bulk.json') for v in (old,current)]
        assert len(before)==len(after)==200
        for x,y in zip(before,after):
            assert {k:v for k,v in x.items() if k!='pages'}=={k:v for k,v in y.items() if k!='pages'}
        for run in (old,current):
            pdf = list(map(json.loads,(run/'auto/pdf.jsonl').read_text(encoding='utf8').splitlines()))
            assert len(pdf)==len({x['code'] for x in pdf})==200 and not any(x['issues'] for x in pdf)
            print(run.name,'PDF',len(pdf),'건',sum(x['pages'] for x in pdf),'쪽')
        summary = read(current/'auto/stats.json')
        assert sorted(summary['performanceUnder4'])==sorted(k for k,n in count.items() if n<4)
        assert sorted(summary['peerMonthsUnder6'])==sorted(r['코드'] for r in records(out/'short-periods.csv'))
    print('기준 경로 200, 질문 836, 방법 3200, 보정 47방향, 세 회사의 12개 복합 시나리오와 리허설 명단 일치')


if __name__=='__main__':
    if not __debug__ or len(sys.argv) not in (3,4):
        raise SystemExit('python -B tools/q527/verify.py Q524 OUTPUT [Q527]')
    audit(*map(Path,sys.argv[1:]))
