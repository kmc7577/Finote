"""Run with python -B tools/q512/additions_check.py [folder containing archived DART ZIPs]."""
from pathlib import Path
from subprocess import run
import json
import sys

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'tools/q4verify'))
from verify import build, close, TOL

# Independent transcriptions. All DART values in thousands of KRW except T31 and T35
# (millions). JYP O48:O49 in KRW. SM IR p.5 in KRW 100 million.
evidence = {
    '035900': {30: ['257893193'], 42: ['84928504','70317590','563961442']},
    '000020': {31: ['26126', '41628'], 101: ['388156091', '6339124', '(7744287)']},
    '079430': {127: ['448984970', '10129067'], 110: ['설치가 완료되는 시점']},
    '041510': {34: ['502803528', '59102583', '277804578'], 1011: ['812500854342']},
    '002390': {35: ['14100', '24777'], 89: ['미쎄라']},
    '032850': {253: ['17969931', '13652127'], 260: ['(2337831)'], 355: ['31622058', '5734814']},
    '057680': {246: ['10505038', '2391', '3153172'], 248: ['16139174']},
}
expected = {
    '035900': {'음반':206574192722, '음원':51319000743},
    '000020': {'상처 치료제':26126*10**6, '잇몸약':41628*10**6},
    '079430': {'빌트인 가구':448984970000},
    '041510': {'본사 콘서트':1596*10**8, '광고 대행':59102583000},
    '002390': {'빈혈 치료 주사':24777*10**6, '소화제':14100*10**6},
    '032850': {'의료정보 프로그램 기간 이용':(28467927-10497996-2337831)*1000},
    '057680': {'security':(10507429-2391)*1000, 'coupon':3153172000},
}
margins = {'035900':84928504/257893193, '000020':6339124/388156091,
           '079430':10129067/448984970, '032850':5734814/31622058}
worker = """
const assert = require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const {productStory}=require('./landing/lib/product-story.ts');
const input=JSON.parse(fs.readFileSync(0, 'utf8'));
let answer;
const read=f=>fs.readFileSync('landing/out/engine/'+f,'utf8');
const context=vm.createContext({URL,console,structuredClone,self:{postMessage:x=>answer=x},
    importScripts:f=>vm.runInContext(read('projection-core.js'),context)});
vm.runInContext(read('company/'+input.code+'.js'),context);
function project(data){
  context.self.onmessage({data}); assert(!answer.error,answer.error);
  const r=answer.report, story=productStory(input,answer);
  assert.deepEqual(Array.from(story.groups).flatMap(g=>[...g.rows.map(q=>q.id)]).sort(),input.questions.map(q=>q.id).sort());
  return {salesWon:r.salesWon,opWon:r.opWon,netWon:r.netWon,commonWon:r.commonWon,
      eps:r.eps,bps:r.bps,value:r.valuation.value};
}
let base=project({input}), rows=[];
for (const q of input.questions) {
  const cases=q.choices.map((v,i)=>project({answers:{[q.id]:i}}));
  for (const i of [2,5,6]) assert.deepEqual(cases[i],base);
  assert.deepEqual(project({answers:{}}),base);
  rows.push(cases);
}
const joint=project({answers:Object.fromEntries(input.questions.map(q=>[q.id,q.axis==='quantity'?3:1]))});
console.log(JSON.stringify({base,rows,joint}));
"""
engine = root / 'landing/out/engine'
catalog = json.loads((root/'landing/lib/q55-catalog.json').read_text())
patches = json.loads(Path(__file__).with_name('additions.json').read_text())
for code,p in patches.items():
    d = json.loads((engine/f"studies/{code}-{catalog[code]['digest']}.json").read_text())
    if len(sys.argv) > 1:
        from finance_check import xml_tables
        tables = xml_tables(Path(sys.argv[1]), d['receipt'])
        for no, tokens in evidence[code].items():
            for token in tokens:
                assert token in tables[no], (code,no,token)
    d.update({k:v for k,v in p.items() if k not in ['add','questions']})
    for q in d['questions']:
        q.update(p['questions'].get(q['id'],{}))
    d['questions'] += p['add']
    groups = {q['group']:q['base_won'] for q in d['questions']}
    assert expected[code].items() <= groups.items()
    if code in margins:
        for name in expected[code]:
            c = d['cost']['groups'][name]
            assert abs(1-c['variableWon']/c['variableBaseWon']-margins[code]) < 1e-12
    if code == '035900':
        for name in ['콘서트','광고']:
            c = d['cost']['groups'][name]
            assert c['variableBaseWon'] == 563961442000 and c['variableWon'] == 493643852000
    result = json.loads(run(['node','-e',worker], input=json.dumps(d), text=True,
                        stdout=-1, cwd=root,check=True).stdout)
    oracle = build(engine,d,{})
    def check(actual, changes):
        forecast = oracle(changes)
        for name, value in actual.items():
            assert close(value,forecast[name],TOL[name]), (code,name,value,forecast[name])
    check(result['base'],{})
    qs = d['questions']
    print(code,len(qs),d['recommended'],round(result['base']['value'],5))
    for q,cases in zip(qs,result['rows'],strict=True):
        for r,row in zip(q['calibration']['rates'],cases,strict=True):
            check(row, {q['id']:r})
        a,b,c,d0,e,f,g = [row['value'] for row in cases]
        assert a < b < c < d0 < e and c == f == g
        if '-q59-' in q['id'] or code == '035900':
            print(q['id'], *(round((cases[3][name]-result['base'][name])/1e8,6)
                              for name in ['salesWon','opWon']), round(d0,5))
    check(result['joint'], {q['id']:q['calibration']['rates'][3 if q['axis']=='quantity' else 1] for q in qs})
