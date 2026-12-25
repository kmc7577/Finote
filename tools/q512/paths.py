"""Reconcile the default path after the worker and independent checks."""
import json, sys
from pathlib import Path
from collections import Counter
from audit import catalog, table, load

def check(output):
    inputs=catalog('active')
    folder=output/'auto'
    workers={d['code']:d for d in load(folder/'companies.json')}
    summaries={d['code']:d for d in load(folder/'bulk.json')}
    oracles=load(folder/'independent.json')
    assert workers.keys()==summaries.keys()==oracles.keys()==inputs.keys()
    pdf=[json.loads(s) for s in (folder/'pdf.jsonl').read_text().splitlines()]
    assert len(pdf)==200 and {x['code'] for x in pdf}==inputs.keys() and not any(x['issues'] for x in pdf)
    for entry in pdf:
        report=summaries[entry['code']]
        assert not report['missing'] and report['pages']==entry['pages']
    methods=set()
    cases=load(folder/'scenarios.json')
    answers={(x['code'],x['id'],x['index']):x for x in cases}
    assert len(answers)==len(cases)
    rows=[['코드','기업명','실적 문항','비교 질문','기본 경로 노출','가치 변화 실적 문항','가치 변화 비교 문항','가치 반영 가능 합계','가치 보류 사유']]
    values=[['코드','문항','요인','조금 증가 적용률(%)','매출 증감 원','영업이익 증감 원','예상 한 주 가치 증감 원','실적 변화','가치 변화']]
    for code,data in inputs.items():
        company=workers[code]
        for method in company['methods']:
            assert (code,method['id']) not in methods
            methods.add((code,method['id']))
        assert len(company['methods'])==16
        effective=0
        for q in data['questions']:
            group=[answers.pop((code,q['id'],i)) for i in range(7)]
            base=group[2]
            plus=group[3]
            sales=len({x['salesWon'] for x in group})>1
            assert sales and group[1]['salesWon']<base['salesWon']<plus['salesWon']
            reacts=len({x['value'] for x in group})>1
            effective+=reacts
            values.append([code,q['id'],q['driver'],plus['pct'],plus['delta'],plus['opWon']-base['opWon'],
                           plus['value']-base['value'] if plus['value'] is not None else None,sales,reacts])
        assert effective==oracles[code]['effective']
        peer=summaries[code].get('comparison')
        linked=bool(peer and abs(peer['change'])>1e-8)
        n=len(data['questions'])
        rows.append([code,data['name'],n,int(bool(peer)),n+bool(peer),effective,int(linked),effective+linked,summaries[code].get('blocked')])
    assert len(methods)==3200 and not answers
    table(output,'paths',rows)
    table(output,'impacts',values)
    print('PDF',len(pdf),sum(r['pages'] for r in pdf),'pages')
    print('평가법',len(methods),'기본 경로별 합계', [sum(r[i] for r in rows[1:]) for i in range(2,8)])
    print('가치 반영 가능 수 분포',dict(sorted(Counter(r[7] for r in rows[1:]).items())))
    print('가치 반영 가능 5개 이상',sum(r[7]>=5 for r in rows[1:]))

if __name__=='__main__':
    check(Path(sys.argv[1]))
