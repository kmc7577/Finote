"""Join versioned company, response, valuation, PDF and browser results. Private QA output."""
import csv, json, sys
from collections import Counter
from pathlib import Path

if not __debug__:
    raise SystemExit('Enable assertions')
root=Path(sys.argv[1])
def load(p):
    return json.loads(p.read_text())
def index(items):
    result={x['code']:x for x in items}
    assert len(result)==len(items)
    return result
def csvfile(name,labels,rows):
    with (root/name).open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(labels.split('|'))
        writer.writerows(rows)

catalog=load(Path('landing/lib/q4-catalog.json'))
alternatives=load(Path('landing/lib/study-catalog.json'))
verified=load(root/'independent.json')
assert set(verified)==set(catalog) and len(catalog)==200
company,questions,methods=[],[],[]
archives={}
audit=Counter()
for kind in ('classic','focus','study'):
    where=root/kind
    cases=index(load(where/'companies.json'))
    pages=index([json.loads(line) for line in (where/'pdf.jsonl').read_text().splitlines()])
    assert cases.keys()==pages.keys()=={c for c in catalog if kind in verified[c]}
    for c,x in cases.items():
        assert not pages[c]['issues'] and pages[c]['pages']>0
        assert len(x['methods'])==len({m['id'] for m in x['methods']})==16
        audit.update({'versions':1,'pdfPages':pages[c]['pages'],'methodChecks':16})
    archives[kind]=cases
    row=load(where/'stats.json')
    audit.update({k:row[k] for k in ('responses','joint','workerMatches','selections')})

def document(code,mode):
    v=catalog[code] if mode=='classic' else alternatives[code][mode]
    folder='products' if mode=='classic' else 'studies'
    data=load(Path('landing/out/engine')/folder/(code+'-'+v['digest']+'.json'))
    assert data['code']==code and data['inputDigest']==v['digest']
    return data

for code,versions in verified.items():
    kind='focus' if code in alternatives else 'classic'
    assert versions[kind]['primary'] and sum(x['primary'] for x in versions.values())==1
    record=archives[kind][code]
    data=document(code,kind)
    old={q['id']:q for q in document(code,'classic')['questions']}
    name=data['name']
    assert name==catalog[code]['name']
    n=versions[kind]['n']
    assert len(data['questions'])==n
    group=Counter()
    for q in data['questions']:
        ids=q.get('oldIds',[q['id']])
        cal=q['calibration']
        assert cal['parts']==1 and q['base_won']>0
        action='통합' if len(ids)>1 else '변경' if q!=old[ids[0]] else '유지'
        group[action]+=1
        questions.append([name,code,q['id'],action,' / '.join(ids),' / '.join(old[k]['question'] for k in ids),
            q['question'],q['driver'],q['scope'],q['base_won'],data['period'],cal['grade'],cal['version'],
            *[round(v*100,7) for v in cal['rates'][:5]],cal['why'],cal['source'],cal['limit']])
    nready=sum(m['usable'] for m in record['methods'])
    company.append([name,code,kind,len(old),n,versions[kind]['effective'],record['base']['method'],
        record['base']['blocked'] or '산출',nready,data['cost']['rule'],bool(data.get('expenseBasis')),
        '짧은 분석 · 이관 제외' if n<4 else '4문항 예외 심사 필요' if n==4 else '5문항 이상 · 별도 심사',
        data.get('reviewNotice','')])
    for m in record['methods']:
        methods.append([name,code,m['id'],m['state'],m['usable'],m['reason']])
    audit.update(group)
    audit.update({'companies':1,'questions':n,'legacy':len(old),'effective':versions[kind]['effective'],
        'priced':int(versions[kind]['priced']),'otherRoute':int(nready>0),'split':int(bool(data.get('expenseBasis')))})
assert len(questions)==len({r[2] for r in questions})==790 and len(methods)==3200
assert audit['workerMatches']==audit['versions']==324 and audit['responses']==9667 and audit['joint']==1296
if '--finance-only' not in sys.argv:
    browser=[load(p) for p in (root/'browser').glob('*.json')]
    assert all(r.get('ok') and not r['errors'] and 'reopen' in r['steps'] for r in browser)
    assert len(browser)==238
    assert {r['code'] for r in browser if verified[r['code']][r['mode']]['primary']}==set(catalog)
    audit['browser']=len(browser)
    audit['downloaded']=sum('pages' in r for r in browser)
    audit['survey']=sum(bool(r.get('feedback')) for r in browser)
    assert audit['survey']==audit['downloaded']==26
    assert len(load(root/'examples/results.json'))==4
    assert '원' in load(root/'journey.json')['alternate']
csvfile('companies.csv','기업|코드|기준|기존|최종|기본 가치 반응|평가법|기본 결과|선택 가능 수|비용 처리|원가·판관비 표시|문항 수 검토|유의 사항',company)
csvfile('questions.csv','기업|코드|ID|처리|기존 ID|기존 질문|현재 질문|요인|범위|원|기간|근거 수준|규칙|많이 감소 %|조금 감소 %|유지 %|조금 증가 %|많이 증가 %|이유|출처|한계',questions)
csvfile('methods.csv','기업|코드|방법|판정|선택 가능|사유',methods)
summary=dict(audit,levels=Counter(row[4] for row in company),states=Counter(row[3] for row in methods))
print(summary)
(root/'counts.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
