"""Summarize automatic inputs with clear separation of observations, estimates and assumptions."""
import json,csv,sys
from collections import Counter
from pathlib import Path
def read(path):
    return json.loads(path.read_text())
def rows(path):
    with path.open(encoding='utf-8-sig') as src:
        return list(csv.DictReader(src))
def main(out):
    scope=Path(__file__).parent
    cat=Path('landing/lib')
    active=read(cat/'active-catalog.json')
    prev=read(cat/'study-catalog.json')
    classic=read(cat/'q4-catalog.json')
    short=read(scope/'short.json')
    facts={x['code']:x for x in rows(out/'dart/status.csv')}
    other=rows(out/'units.csv')
    observed=read(scope/'observed.json')
    assert set(facts)==set(active)==set(classic) and len(facts)==200
    questions=[]; companies=[]; totals=Counter()
    for code,entry in sorted(active.items()):
        def load(m,ver):
            return read(Path('landing/out/engine')/m/(code+'-'+ver['digest']+'.json'))
        x=load('studies',entry)
        baseline=load('studies',prev[code]['focus']) if code in prev else load('products',classic[code])
        original={q['id']:q for q in baseline['questions']}
        f=facts[code]
        assert f['receipt']==x['receipt'] and x['name']==f['name']
        matched=0
        panel=0
        counts=Counter()
        def pp(c):
            return [round(c['rates'][i]*100,6) for i in (0,1,3,4)] if c else ['']*4
        for q in x['questions']:
            id=q['id']; c=q['calibration']; ver=c['version']
            before=original.pop(q.get('previousId',id),None)
            if not before: assert q['oldIds']==[]
            applied=ver in ('Q5.4','Q5.2-issuer','Q5.4-split')
            matched+=applied
            panel+=id in observed
            metric='수량·이용' if q['axis']=='quantity' else '가격·금액'
            if applied:
                counts[metric]+=1
                totals[metric]+=1
            kind='기존' if before else '신규'
            for field in ('lead','question'):
                if before and before[field]!=q[field]:
                    totals[field]+=1
                    if code in short: totals['short_'+field]+=1
            if before and pp(before['calibration'])!=pp(c): totals['rates']+=1
            if not before: totals['new']+=1
            if code in short and before:totals['reviewed']+=1
            used={(-1,):'감소',(1,):'증가',(-1,1):'양방향'}.get(tuple(c.get('used',[])),'')
            if ver=='Q5.2-issuer': used='양방향'
            if ver=='Q5.4-split':used='국내 파이·스낵 증가만'
            questions.append([code,x['name'],kind,before['id'] if before else '',id,q['product'],q['driver'],before['question'] if before else '',q['question'],q['lead'],q['base_won'],q['scope'],q['source'],
                    *pp(before['calibration'] if before else None),*pp(c),used,ver,c['method'],c['why'],c['source'],c['limit'],q.get('holdReason','')])
        assert not original
        more=sorted({r['product'] for r in other if r['code']==code})
        has=any(int(f[m]) for m in ['price_cells','price_changes','quantity_cells'])
        totals['facts']+=has
        totals['supplemental']+=bool(more) and not has
        totals['panel_companies']+=panel>0
        totals['applied_companies']+=matched>0
        totals['applied_questions']+=matched
        totals['both']+=all(counts.values()) and len(counts)==2
        totals['short']+=len(x['questions'])<4
        totals['more']+=len(x['questions'])>len(baseline['questions'])
        why=short.get(code,{}).get('gap','')
        if code in ('267290','273640','033240','004170','023530'):why='초기 검토 의견. 보강 후 신규 문항 및 적용 범위는 문항별 비교 참조. '+why
        issue='회사 근거 일부 적용' if matched else '기간·방향·거래 조건 확인 필요' if panel else '질문과 맞는 장기 시계열 부족' if has or more else '이번 대상 표에서 비교 가능한 값 미확보'
        companies.append([code,x['name'],len(baseline['questions']),len(x['questions']),counts['가격·금액'],counts['수량·이용'],f['price_cells'],f['price_changes'],f['quantity_cells'],' / '.join(more),issue,why,f['receipt'],f['source_url']])
    def write(name,header,data):
        with (out/name).open('w',encoding='utf-8-sig',newline='') as f:
            w=csv.writer(f)
            w.writerow(header.split('|'))
            w.writerows(data)
    write('companies.csv','코드|기업명|이전 문항|현재 문항|기업 자료 적용 가격·금액 질문|기업 자료 적용 수량·이용 질문|가격 수준 관측|가격 변화율 관측|수량 관측|특수 단위 추가 대조|판정|초기 보강 검토|공시 접수번호|공시 링크',companies)
    write('questions.csv','코드|기업명|종류|기존 ID|현재 ID|상품|판단|이전 문안|현재 문안|도움말|기준 원|적용 범위|근거|이전 큰 감소 %|이전 작은 감소 %|이전 작은 증가 %|이전 큰 증가 %|큰 감소 %|작은 감소 %|작은 증가 %|큰 증가 %|회사 자료 적용 방향|보정 버전|산식|이유|보정 출처|한계|보류 사유',questions)
    print(totals)
    (out/'summary.json').write_text(json.dumps(totals,ensure_ascii=False,indent=2))
if __name__=='__main__':main(Path(sys.argv[1]))
