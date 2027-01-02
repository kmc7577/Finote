"""Review every Q6.18 missing side and publish only aggregate evidence."""
import argparse
import csv
import gzip
import json
import math
import statistics as st
from pathlib import Path

from rates import DENTAL, KR, SUPPLIES, assemble, check, ecos_series, negative, previous, read

# Product-level exclusions matter even when an industry series has many observations.
SPECIAL = {
    '206640-N01-total': '면역진단 카트리지의 재주문은 기기 수출과 다르다. 미국 의약품 생산에는 검사와 무관한 약이 포함된다. 회사의 카트리지별 판매 수량이 필요하다.',
    'q21-303360-kits-buyers-total': '회사의 키트 매출에는 가격이 섞인다. 미국 전체 의약품 생산은 알레르기 진단용 키트의 주문 수를 대표하기 어렵다.',
    '048870-media-volume': '검사 배지는 산업체도 사용한다. 미국 의약품 생산이 배지 구매를 뒷받침하기 어렵다. BAP 외 품목의 수량이 필요하다.',
    '214150-units-volume': '미국 전자 의료장비 통계에는 항법·제어장치가 섞인다. 미용 시술 장비의 국가별 설치 대수가 필요하다.',
    '214150-tips-frequency-total': '전용 소모품 주문은 기설치 장비의 사용 빈도에 좌우된다. 일반 의료용품 생산이 이 사용량의 변화를 보여 주지는 않는다.',
    '002390-Q04': '공급한 검사장비와 시약을 함께 묻는다. 미국 의약품 생산은 이 두 품목을 함께 나타내기 어렵다.',
    '058470-N01-total': '초음파 기기 전체와 부품 납품량은 다르다. 기기당 부품 수와 회사 공급 비중이 필요하다.',
    '206640-Q03': '면역검사 장비 주문을 항법·계측·제어기기가 섞인 미국 지수로 옮기기 어렵다.',
    'q21-303360-instruments-volume': '검사실의 장비 교체와 미국 계측기 전반의 생산은 다르다. 장비 대수와 사양별 판매량이 필요하다.',
    '419540-home-volume': '유축기 판매는 가정 수요가 좌우한다. 2022년과 2023년 이후 수량 표의 단위 연결을 확인하지 못했다.',
    '419540-birth-volume': '태아감시장치와 보육기의 가격·대수 차이가 크다. 2022년과 2023년 이후 수량 표의 단위 연결도 미확인이다.',
    '419540-monitors-volume': '미국 제어기기 생산은 환자감시장치 판매와 다르다. 2022년 수량 단위와 모델별 비교가 필요하다.',
    'q21-019210-tools-price': '절삭공구 국내 생산자 가격도 하락이 없다. 국내 공구류 전체와 수출 드릴의 납품가 차이가 남는다.',
    '000080-soju-price': '내수 참이슬 공시는 2년간 가격이 내린 경우가 2024년 종료 한 번뿐이다. 두 하락 폭을 정하기에 부족하다.',
    '000120-contract-volume': '기존 소화물은 기업 물류와 범위가 다르다. 도로 화물도 보관·하역을 포괄하지 않고 2021~25년 종료 감소가 없다.',
    '271560-Q51-04': '국내 파이·스낵의 2025년 종료 하락 한 건만으로 해외 과자의 할인 후 가격까지 대표하기 어렵다.',
    '009070-parcel-volume': '소화물 전체에서 2023년 종료 한 건만 감소했다. 일반 화물을 섞으면 별도 운송 사업과 기준이 겹친다.',
    '017670-mobile-buyers': '회사 회선 수의 2025년 종료 감소 한 건만으로 두 폭을 정할 수 없다. 한 사람이 여러 회선을 쓰기도 한다.',
    '079430-q59-built-in-price': '세대당 평균은 공사 사양과 설치 개수에 따라 달라진다. 붙박이장 한 개 가격과 다르고, 두 공시의 2021년 비교액도 다르다.',
    '415380-Q03': '국내 침대·소파 생산자 가격의 하락은 2013~14년 종료 두 건에 집중된다. 온라인 할인과 배송 조건이 빠진다.',
    '323410-Q02': '차주당 잔액이 줄어든 2023년 종료 한 건만으로 두 폭을 정하기 어렵다. 국내 전체의 대출 종류도 회사와 다르다.',
    '003100-A28-01-total': '회사 공시의 국내 항만 하역량은 2022년 종료 한 건만 감소했다. 전국 항만 지표도 감소가 두 건이고 인천항 비중이 다르다.',
    '267290-q515-vehicle-volume': '차량용 도시가스 판매는 여섯 구간 모두 줄었다. 전체 도시가스에 섞인 가정 난방 수요로 대체하지 않았다.',
    DENTAL: '치과 소재 두 가지의 공시 판매 무게를 합쳤다. 과거 공시 2년을 보태 2년간 감소 3건을 확인했다. 가격과 구성 차이가 남는다.',
}


def furniture(inputs):
    """Counterexample: annual revenue per household is sensitive to contract specs."""
    from matched import table
    reports = [(2021, table(inputs/'q55','20220321001411',5)),
               (2022, table(inputs/'q54/history','20230321001080',5)),
               (2025, [r.split('|') for r in read(inputs/'q54/tables.json')['079430']['P5'][1:]])]
    values = {}
    for year, panel in reports:
        check(panel[1][0] == '가구류' and panel[2][0] == '주방류', '붙박이 가구')
        for i in range(3):
            value = [int(r[1+i].replace(',', '').removesuffix('천원')) for r in panel[1:3]]
            if year == 2022 and i == 1:
                check(values[2021] == [2048,2115] and value == [2051,2101], '리바트 비교액')
            values[year-i] = value
    return [((y+1)*12, st.median(x/b-1 for x,b in zip(values[y],values[y-2],strict=True)))
            for y in range(2021,2026)]


def summarize(points, sign, horizon):
    same = [(m,x) for m,x in points if x*sign > 0]
    distinct = previous.disjoint(same, horizon)
    def year(t):
        return (t-1)//12
    facts = dict(n=len(points), same=len(same), distinct=len(distinct),
                 last=year(same[-1][0]) if same else None)
    if len(same) >= 3:
        unadjusted = previous.band(same, 'quartiles', sign)
        pair = previous.spaced(unadjusted)
        obs, block = previous.sensitivity(same,'quartiles',sign,horizon)
        facts.update(smallPct=100*sign*pair[0], largePct=100*sign*pair[1],
                     omitOnePP=obs, omitYearPP=block)
    return facts


def challenge(panels, target):
    """Compare two rules, always fitting through at most target end minus 3 years."""
    results = []
    for t, x in negative(panels[target]):
        earlier = negative([(m,v) for m,v in panels['N3391'] if m <= t-36])
        korean = previous.disjoint([(m,v) for m,v in panels[KR] if m <= t-36], 24)
        if min(len(earlier), len(korean)) < 3:
            continue
        a = previous.spaced(previous.band(korean,'log',-1))
        b = previous.spaced(previous.band(earlier,'quartiles',-1))
        results.append(dict(endYear=t//12-1, proxyTraining=len(earlier),
                            disjoint=len(previous.disjoint(earlier,24)),
                            oldDistancePP=100*min(abs(y+x) for y in a),
                            proxyDistancePP=100*min(abs(y+x) for y in b)))
    return dict(n=len(results), oldMAE=st.mean(r['oldDistancePP'] for r in results),
                proxyMAE=st.mean(r['proxyDistancePP'] for r in results), folds=results)


def choices(inputs, q, row, panels, db):
    key, code, h = row['id'], row['code'], row['horizon']
    c = q['calibration']
    source = previous.select(c, row['side'])
    sign = previous.SIDES[row['side']]
    def option(title, points):
        return dict(source=title, **summarize(points,sign,h))
    items = []
    name = f"{source.get('series')}-{h}-{6 if code=='189690' else 12}"
    if name in db['market']:
        items.append(option(row['source']+' · 매년 비교', db['market'][name]['observations']))
    else:
        check(key == '267290-q515-vehicle-volume', key)
        items.append(option(row['source'], previous.panel(db,code,q,c,{})))
    if row['fallback']:
        items.append(option(c['source'].split(' · 반대 방향')[0],
                            previous.panel(db,code,q,c,{})))
    elif key in db['movements']:
        item = db['movements'][key]
        moves = [(12*(int(m['end'])+1),m['rate'])
                 for m in item['moves']]
        items.append(option(item['source'], moves))
    if name == KR:
        if key in ('206640-N01-total','q21-303360-kits-buyers-total','002390-Q04','048870-media-volume'):
            alt = 'G3254'
        elif key in SUPPLIES or key in (DENTAL, '419540-home-volume','214150-tips-frequency-total'):
            alt = 'N3391'
        else:
            alt = 'G3345'
        items.append(option('미국 연준 G.17 '+alt, panels[alt]))
        check(key in SPECIAL or key in SUPPLIES, key)
    if key == DENTAL:
        items.append(option('석경에이티 2018~25년 두 치과 소재 판매 무게',panels[DENTAL]))
    elif key in ('000120-contract-volume','009070-parcel-volume'):
        items.append(option('한국은행 901Y038 I51ACAC 도로 화물 운송업',panels['road']))
    elif key == '079430-q59-built-in-price':
        items.append(option('현대리바트 빌트인 가구류·주방류 세대당 가격 변동의 중앙값',panels['furniture']))
    return items


def reason(ident, options):
    if ident in SPECIAL:
        return SPECIAL[ident]
    if ident in SUPPLIES:
        return SUPPLIES[ident]+' 한국 수출에서 확인할 수 없는 감소 폭에 미국 의료용품 생산량을 참고했다.'
    most = max(options, key=lambda x:x['same'])
    if most['same'] == 0:
        return '종료 연도를 한 해씩 옮겨도 같은 방향의 사례를 확인하지 못했다. 해당 상품·기간의 반대 방향 가정을 유지한다.'
    if most['same'] < 3:
        return f"같은 방향이 최대 {most['same']}건으로 두 폭의 기준을 정하기에 부족하다. 다른 상품의 자료로 바꾸지 않았다."
    if most['last'] < 2021:
        return f"같은 방향의 마지막 사례가 {most['last']}년에 끝났다. 최근 같은 방향의 근거를 확인하지 못했다."
    return f"같은 방향이 {most['same']}건이지만 기간이 겹치지 않는 경우는 {most['distinct']}건이다. 연도에 따른 편차가 남는다."


def audit(inputs, directory):
    questions, rows, panels, patches = assemble(inputs)
    db = previous.load(inputs)
    panels['road'] = ecos_series(inputs, 'sectors','ASI51ACAC')
    panels['furniture'] = furniture(inputs)
    root = inputs/'q618/review2'
    notices = read(root/'explain.json')['notices']
    with gzip.open(root/'final-evidence.json.gz') as stream:
        evidence = json.load(stream)['evidence']
    check(len(evidence)==len({k for code,k,*_ in evidence})==838, '증빙 중복')
    lookup = {k: (code,m,b,a) for code,k,m,b,a in evidence}
    check(len(notices)==len({(r['id'],r['index']) for r in notices})==256, '방향 중복')
    check(set(rows) == {r['id'] for r in notices}, '문항 누락')
    ranking, details = [], {}
    for key, row in rows.items():
        q = questions[key]
        code, method, base, answers = lookup[key]
        indices = [1,0] if row['side']=='down' else [3,4]
        source = previous.select(q['calibration'],row['side'])
        group = [r for r in notices if r['id']==key]
        check(code == row['code'] and base > 0 and sorted(r['index'] for r in group)==sorted(indices), key)
        for item in group:
            index = item['index']
            check(item['code']==code and item['n']==source['n'] and source[row['side']]==0, key)
            check(math.isclose(answers[index][0], item['rate']*100, abs_tol=1e-8), key)
        a,b = [answers[i] for i in indices]
        score = max(abs(a[3]/base),abs(b[3]/base))
        options = choices(inputs, q, row, panels, db)
        reason_text = reason(key, options)
        if score >= .05:
            check(key in SPECIAL or key in SUPPLIES, key)
        details[key] = dict(name=row['name'], code=code, horizon=row['horizon'],
                            side=row['side'], exposure=q['scope'], used=row['source'],
                            candidates=options, reason=reason_text)
        def short(opt):
            return f"{opt['source']} ({opt['n']}/{opt['same']}/{opt['distinct']})"
        change = patches.get(key)
        pair = (change or q)['calibration']['rates']
        ranking.append(dict(code=code,name=row['name'],id=key,product=q['product'],
                       side=row['side'],months=row['horizon'],method=method,baseWon=base,
                       oldSmallPct=a[0],oldLargePct=b[0],smallDeltaWon=a[3],largeDeltaWon=b[3],
                       maxImpactPct=score*100,priority=score>=.05,
                       currentSmallPct=100*pair[indices[0]],currentLargePct=100*pair[indices[1]],
                       action='변경' if change else '유지',checked=' / '.join(map(short,options)),reason=reason_text))
    ranking.sort(key=lambda item: (-item['maxImpactPct'],item['id']))
    summary = dict(questions=len(rows), companies=len({r['code'] for r in ranking}),
                   answers=len(notices), high=sum(r['priority'] for r in ranking),
                   highAnswers=sum(abs(lookup[n['id']][3][n['index']][3]/lookup[n['id']][2])>=.05
                                   for n in notices),
                   changes=len(patches), changedCompanies=len({p['code'] for p in patches.values()}),
                   remaining=len(rows)-len(patches),
                   remainingCompanies=len({r['code'] for r in ranking if r['action']=='유지'}),
                   alternatives=sum(len(v['candidates']) for v in details.values()),
                   remainingHighAnswers=sum(abs(lookup[n['id']][3][n['index']][3]/lookup[n['id']][2])>=.05
                                            for n in notices if n['id'] not in patches),
                   remainingHigh=sum(r['priority'] and r['action']=='유지' for r in ranking))
    check((summary['high'], summary['remainingHigh'])==(19,15), summary)
    summary['tests'] = {k:challenge(panels,k) for k in ('N3391', DENTAL)}
    summary['panels'] = {k:summarize(v,-1,24) for k,v in panels.items()}
    directory.mkdir(exist_ok=True,parents=True)
    with (directory/'ranking.csv').open('w', encoding='utf-8-sig',newline='') as f:
        writer = csv.DictWriter(f, fieldnames=['rank',*ranking[0]])
        writer.writeheader()
        for n,r in enumerate(ranking,1):
            writer.writerow(dict(rank=n,**r))
    with (directory/'decisions.csv').open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow(['순위','코드','기업','문항','항목','방향','개월','최대 절대 영향(%)','변경 여부','검토 자료(전체/같은 방향/비중복)','판단 근거'])
        for n, r in enumerate(ranking,1):
            writer.writerow([n,r['code'],r['name'],r['id'],r['product'],
                             '감소' if r['side']=='down' else '증가',r['months'],
                             f"{r['maxImpactPct']:.4f}",r['action'],r['checked'],r['reason']])
    previous.dump(directory/'review.json', details)
    previous.dump(directory/'summary.json', summary)
    print(json.dumps(summary,ensure_ascii=False,indent=1))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs',type=Path)
    parser.add_argument('out',type=Path)
    args = parser.parse_args()
    audit(args.inputs,args.out)
