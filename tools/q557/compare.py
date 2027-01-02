"""Verify a private full-input build against a frozen pre-integration run."""
import argparse, csv, json, hashlib, math
from pathlib import Path
from collections import Counter
import fitz

def read(p):
    return json.loads(p.read_bytes())

def compact(s):
    return ''.join(s.split())

def insist(condition,*details):
    if not condition:raise ValueError(details)

def inspect(out,prior,browser,pdf,october=None):
    lib=Path('landing/lib')
    studies=Path('landing/public/engine/studies')
    index=read(lib/'active-catalog.json')
    stat=read(out/'stats.json')
    rows={r['code']:r for r in read(out/'companies.json')}
    bulk={r['code']:r for r in read(out/'bulk.json')}
    verified=read(out/'independent.json')
    insist(set(rows)==set(bulk)==set(verified)==set(index) and len(index)==200,'coverage')
    digest={}
    exceptions=None
    if october:
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'q559'))
        from regression import verify
        exceptions=verify(out,prior,read(october))
    for name in ['stats','companies','scenarios','joint','independent','bulk']:
        fn=name+'.json'
        if not october:insist(read(prior/fn)==read(out/fn),'baseline',fn)
        digest[name]=hashlib.sha256((out/fn).read_bytes()).hexdigest()
    joint={(r['code'],r['index']):r for r in read(out/'joint.json')}
    checks=Counter()
    answers=Counter()
    methods=Counter()
    details=[]
    matrix=[]
    if browser:
        insist({p.stem for p in browser.glob("??????.json")}==set(index),"browser coverage")
    ids=set()
    for code,r in rows.items():
        data=read(studies/(code+'-'+index[code]['digest']+'.json'))
        active=[q for q in data['questions'] if q['active']]
        qids={q['id'] for q in active}
        insist(len(qids)==len(active)>0 and not ids.intersection(qids),code,'id')
        ids.update(qids)
        insist(verified[code]['n']==verified[code]['effective']==len(active) and verified[code]['priced'],code,'independent')
        states=r['methods']
        insist(len(states)==len({s['id'] for s in states})==16,code,'methods')
        methods.update(m['state'] for m in states)
        answers[len(active)]+=1
        b=bulk[code]
        insist(b['name']==data['name'] and b['base'] is not None and b['final'] is not None and not b['blocked'],code,'default')
        for method in states:
            matrix.append([code,b["name"],method["id"],method["state"],method["reason"]])
        c=b.get('comparison')
        if c:
            peers=c['peers']
            weights=[2 if p['id']==c['choice'] else 1 for p in peers]
            expected=.4*c['own']+.6*sum(p['multiple']*w for p,w in zip(peers,weights))/sum(weights)
            insist(math.isclose(expected,c['value'],rel_tol=1e-10,abs_tol=1e-9),code,'peer')
            checks['comparisons']+=1
        with fitz.open(pdf/(code+'.pdf')) as doc:
            content=compact(''.join(page.get_text() for page in doc))
            insist(len(doc)==b['pages'] and not b['missing'],code,'page count')
            for label in [code,'2027','예상 한 주 가치',*[q['question'] for q in active],*[f'{math.floor(v+.5):,}원' for v in [b['base'],b['final']]]]:
                insist(compact(label) in content,code,'missing',label)
            insist(not any(v in content for v in ['NaN','undefined','Infinity','연습용눈금','동의하고설문보내기']),code,'text')
            for page in doc:
                words=page.get_text('words')
                insist(words and all(min(x,y)>=13 and X<=page.rect.width-13 and Y<=page.rect.height-13 for x,y,X,Y,*_ in words),code,'page border',page.number)
            checks['pdfPages']+=len(doc)
            checks['pdfFiles']+=1
        row=[code,b['name'],len(active),b['method'],math.floor(b['base']+.5),math.floor(b['final']+.5),
             c['choice'] if c else '',c['count'] if c else '',b['pages']]
        if browser:
            case=read(browser/(code+'.json'))
            value=joint[code,case['choice']]['value']
            insist(case['code']==code and case['reopened'] and case['questions']==len(active) and case['peer']==bool(c),code,'web')
            insist(value is not None and case['value']==f'{math.floor(value+.5):,}원',code,'web value')
            checks['webPdfPages']+=case['pages']
            checks['webReopened']+=1
            checks['webPeerQuestions']+=case['peer']
            row.extend([case['width'],case['height'],{0:'많이 감소',1:'조금 감소',3:'조금 증가',4:'많이 증가'}[case['choice']],case['value'],case['pages']])
        details.append(row)
    insist(stat['methods']==3200 and methods==stat['states'] and stat['workerMatches']==200,'states')
    insist(len(ids)==stat['questions']==838 and stat['responses']==len(ids)*7 and len(joint)==800,'checks')
    if browser:
        insist(checks["webReopened"]==200 and checks["webPeerQuestions"]==stat["compared"],"browser")
    with (out/"methods.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.writer(f)
        w.writerow(["종목코드","회사","평가법","기준 답변 판정","이유"])
        w.writerows(matrix)
    report=dict(stats=stat,tests=checks,distribution=answers,blockedJoint=[dict(code=r['code'],choice=r['index'],reason=r['blocked']) for r in joint.values() if r['blocked']],baselineEqual=digest)
    if exceptions:
        report['outputHashes']=report.pop('baselineEqual')
        report['verifiedPbrDifference']=exceptions
    (out/'comparison.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    with (out/'companies.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(['종목코드','회사','문항 수','기본 평가법','유지 시 가치(원)','첫 질문 조금 증가 및 해당 시 첫 비교기업 선택(원)','선택한 비교기업 코드','공통 월말 수','엔진 PDF 쪽수']+(['화면 폭','화면 높이','웹 실적 답변 방향','웹·저장·PDF 일치 금액','웹 PDF 쪽수'] if browser else []))
        w.writerows(details)
    print(dict(checks),dict(answers))

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    for key in ['out','prior','pdf']:ap.add_argument(key,type=Path)
    ap.add_argument('--browser',type=Path)
    ap.add_argument('--october',type=Path)
    inspect(**vars(ap.parse_args()))
