"""Q6.15. Rebuild both sides from frozen inputs without changing the engine."""
import argparse
import json
import math
import statistics as st
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
TARGET = '015760-B28-6'
POWER = '한국전력통계 2004~2024 · DART 20260317000686 용도별 판매단가'
GAP = .0604693285537647  # Q5.18
SIDES = {'up': 1, 'down': -1}


def read(path):
    return json.loads(path.read_bytes())


def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1, allow_nan=False) + '\n')


def check(ok, message):
    if not ok:
        raise ValueError(message)


def spaced(pair):
    a, b = pair
    excess = max(0, b - a - max(GAP, 2*a))
    return a + min(a, excess/8), b - excess/2


def band(points, mode, sign):
    """Month serial is year*12+month. Rate is a signed fraction."""
    v = [abs(x) for t, x in points]
    if mode == 'log':
        v = [abs(math.log1p(x)) for t, x in points]
        return tuple(abs(math.expm1(sign*x)) for x in st.quantiles(v, method='inclusive')[::2])
    if mode == 'offset':
        groups = [[(t, x) for t, x in points if (t//12-1) % 3 == i] for i in range(3)]
        return tuple(map(st.median, zip(*(band(g, 'middle', sign) for g in groups))))
    if mode == 'thirds':
        return tuple(st.quantiles(v, n=3, method='inclusive'))
    if mode == 'middle':
        q = st.quantiles(v, n=10, method='inclusive')
        return st.mean(q[1:4]), st.mean(q[5:8])
    return tuple(st.quantiles(v, method='inclusive')[::2])


def disjoint(points, h):
    kept = []
    for t, x in reversed(points):
        if not kept or kept[-1][0]-t >= h+12:
            kept.append((t, x))
    return kept[::-1]


def sensitivity(points, mode, sign, horizon, adjust=True):
    def estimate(window):
        pair = band(window, mode, sign)
        return spaced(pair) if adjust else pair
    pair = estimate(points)
    one = [estimate(points[:i] + points[i+1:]) for i in range(len(points))]
    year = []
    for y in range((points[0][0]-horizon-12)//12, (points[-1][0]-1)//12+1):
        keep = [(t, x) for t, x in points if t <= y*12 or t-12-horizon >= (y+1)*12]
        if 3 <= len(keep) < len(points):
            year.append(estimate(keep))
    def worst(rows):
        return [max(abs(x-z) for x in col)*100 for col, z in zip(zip(*rows), pair)] if rows else None
    return worst(one), worst(year)


def annual_levels(values):
    return [(12*(y+1), values[y]/values[y-2]-1) for y in sorted(values) if y-2 in values]


def load(inputs):
    base = inputs / 'q49/B'
    data = read(base/'evidence.json')
    # Supplement only absent panels, no series substitution for missing dates.
    annual = read(base/'other/kseries.json')['AP510112AA']['values']
    data['AP510112AA-24-12'] = dict(observations=annual_levels({int(k)//12-1: v for k,v in annual.items()}))
    # Published rounded changes from tools/q517/filings.md, not unrounded levels.
    data['ASI51ACAB-24-12'] = dict(observations=[
        (12*(y+1), x/100) for y, x in zip(range(2004, 2026, 3),
            [-6.747, -3.120, -2.416, -1.614, -5.371, -2.331, 7.800, 4.676], strict=True)])
    for k, row in read(inputs/'q545/oecd/extra.json').items():
        v = {int(t): x for t,x in row['values'].items()}
        for h in (15, 24):
            def year(t):
                return sum(v[m] for m in range(t-11, t+1))
            data[f"OECD-KOR-{k.split('.')[5]}-{h}-12"] = dict(observations=[
                (t, year(t)/year(t-h)-1) for t in range(2002*12, 2027*12, 12)])
    return dict(market=data, power=read(inputs/'q520/filings/kepco.json')['series'],
                issuer=read(ROOT/'tools/q52/issuer.json'), movements=read(ROOT/'tools/q54/observed.json'),
                products={r['id']:r for r in read(ROOT/'tools/q512/series.json')},
                panels={r['id']:r for p in ['main','quarter','a/series','b/series','c/series']
                        for r in read(inputs/('q55/'+p+'.json'))})


def issuer_moves(row):
    panels = row.get('panels') or [row['levels']]
    for y in range(2011, 2026):
        if row.get('quarter'):
            a = [f'{y-2}Q4'] + [f'{y-1}Q{q}' for q in (1,2,3)]
            b = [f'{y}Q{q}' for q in (1,2,3,4)]
        elif y>=2012:
            a, b = [str(y-2)], [str(y)]
        else:
            continue
        if all(set(a+b) <= p.keys() for p in panels):
            yield 12*(y+1), st.median(sum(p[x] for x in b)/sum(p[x] for x in a)-1 for p in panels)


def panel(db, code, q, c, review):
    k, v, h = q['id'], c['version'], c['horizon']
    if review.get('source') == POWER:
        return annual_levels({int(t):x for t,x in db['power'][k]['values'].items()})
    if v in ('Q5.2-issuer','Q5.4-split'):
        return [(3*(m['quarter']+1+2022*4) if code=='005930' else 12*(m['end']+1), m[q['axis']])
                for m in db['issuer'][code]['moves']]
    if v == 'Q5.4':
        return [(12*(int(m['end'][:4])+1),m['rate']) for m in db['movements'][k]['moves']]
    if v == 'Q5.5':
        return list(issuer_moves(db['panels'][c['reference']]))
    if v == 'Q5.10':
        r = db['products'][k]
        values = r['price']
        if q['axis']=='quantity':
            values = [a/b for a,b in zip(r['sales'], values, strict=True)]
        return annual_levels(dict(enumerate(values, 2026-len(values))))
    if v == 'Q5.15':
        # tools/q517/four.cjs, DART gas volumes and revenue / switch prices.
        if code=='267290':
            values = [40365,39775,37209,36350,35659,35925,35496,32924]
        else:
            values = [a/b for a,b in zip([1185712,1304186,1363725,2459817,1493938,2258126],
                                          [100,102.19,105.52,106.88,109.21,108.96], strict=True)]
        return annual_levels(dict(enumerate(values, 2026-len(values))))
    key = f"{c['series']}-{h}-{6 if code=='189690' else 12}"
    moves = db['market'][key]['observations']
    return moves if review.get('revised') or v=='Q5.1-pilot' else disjoint(moves, h)


def select(c, side):
    i = 2+SIDES[side]
    use = c.get('fallback') and (c['status'][i].startswith('이 방향') or
                                (i==1 and c['version'] in ('Q5.2-issuer','Q5.4-split')))
    return c['fallback'] if use else c


def mode_for(c, review, s):
    if review.get('version529'):
        return 'offset'
    desc = review.get('method521', '')
    if '세 등분' in desc:
        return 'thirds'
    if '20·30·40%' in desc:
        return 'middle'
    if review.get('pooled', s in c.get('pooled',[])):
        return 'absolute' if c['version']=='Q5.15' else 'log'
    return 'quartiles'


def fit(db, code, q, c, review, side, adjust):
    s = SIDES[side]
    moves = panel(db, code, q, c, review)
    check(moves and sorted({t for t,_ in moves})==[t for t,_ in moves], q['id'])
    same = [(t,x) for t,x in moves if x*s>0]
    clean = disjoint(same, c['horizon'])
    mode = mode_for(c, review, s)
    used = [(t,x) for t,x in moves if x] if mode in ('log','absolute') else same
    raw = band(used, mode, s)
    pair = spaced(raw) if adjust else raw
    one, year = sensitivity(used, mode, s, c['horizon'], adjust)
    return dict(pair=pair, raw=raw, same=len(same), disjoint=len(clean), n=len(moves),
                used=len(used), mode=mode, omitOnePP=one, omitYearPP=year,
                years=[f'{(t-1)//12}-{(t-1)%12+1:02}' for t,x in used],
                lastSame=same[-1][0] if same else None)


def power_patch(db, q):
    c = q['calibration']
    check(q['id']==TARGET and c['horizon']==24 and c['used']==[1], TARGET)
    review = {'source': POWER}
    old_moves = panel(db, '015760', q, c, {})
    new_moves = panel(db, '015760', q, c, review)
    check(len(old_moves)==4 and all(abs(dict(new_moves)[t]-x)<1e-12 for t,x in old_moves), '기간 대조')
    old = fit(db, '015760', q, c, {}, 'up', True)
    new = fit(db, '015760', q, c, review, 'up', True)
    check(list(old['pair']) == c['rates'][3:5] and new['disjoint']>=3 and new['n']==20, '상승 검산')
    check(all(x<y for k in ('omitOnePP','omitYearPP') for x,y in zip(new[k],old[k])), '민감도')
    check(new['pair'][1]-new['pair'][0] < old['pair'][1]-old['pair'][0], '간격')
    review.update(old=old['pair'], horizon=24, revised=True, market=False, raw=new['raw'],
                  was=old['omitOnePP'][1]/100, risk=new['omitOnePP'][1]/100, n=new['same'],
                  ind=new['disjoint'], pooled=False, label='한국전력 일반용 평균 판매단가',
                  ref='20230525000309 · 20260317000686',
                  limit='계약과 사용 시간대가 달라 같은 양을 쓴 한 가게의 요금과 다를 수 있어요.',
                  finding='일반용 전기 1kWh의 평균 가격은 2021년 128.47원에서 2023년 169.46원으로 올랐어요.')
    rates = c['rates'].copy()
    rates[3:5] = new['pair']
    spacing = dict(c['spacing'])
    spacing['original'] = spacing['original'][:3] + list(new['raw']) + spacing['original'][5:]
    cal = dict(rates=rates, spacing=spacing, review520={'up':review}, n=len(new_moves),
               up=new['same'], down=sum(x<0 for t,x in new_moves), years=[t//12-1 for t,x in new_moves],
               source=POWER+' · 반대 방향 '+c['fallback']['source'],
               why='일반용 전기의 2004~2025년 평균 판매단가를 2년 간격으로 비교했어요.',
               method='증가는 2년간 평균 판매단가 상승 폭의 25·75백분위', limit=review['limit'],
               status=['이 방향은 최근 하락 사례가 적어 시장 자료를 유지했어요.']*2 + ['', '회사 평균 가격으로 추정했어요.',
                    '회사 평균 가격으로 추정했어요.', '', ''])
    # Replay the published periods with a three-year gap. Revisions are not vintage-controlled.
    comparison = []
    for t,x in new_moves:
        if x<=0:
            continue
        long = [(j,y) for j,y in new_moves if j<=t-36 and y>0]
        recent = [(j,y) for j,y in long if j>=t-72]
        if len(recent)<3:
            continue
        def error(window):
            low, high = spaced(band(window,'quartiles',1))
            return min(abs(low-x),abs(high-x))*100
        comparison.append(dict(end=t//12-1, recentPP=error(recent), fullPP=error(long)))
    check(comparison, '검증 구간')
    alternatives = {}
    for key, series in db['power'].items():
        vals = annual_levels({int(y):x for y,x in series['values'].items()})
        down = [(t,x) for t,x in vals if x<0]
        alternatives[key] = dict(down=len(down), disjoint=len(disjoint(down,24)),
                                 last=down[-1][0]//12-1, samePeriodPair=spaced(band(down,'quartiles',-1)))
    return dict(id=TARGET, before=c['rates'], calibration=cal), dict(
        before=old, after=new, rolling=comparison, decreases=alternatives)


def category(q, c, review):
    if c.get('series')=='schedule' or c['version']=='Q5.16':
        return '납기·납품 가정'
    if c['version'] in ('Q5.4-split','Q5.4-mix'):
        return '복합 가정'
    if c['version']=='Q5.2-issuer':
        return '판매·출하 혼합' if q['axis']=='quantity' else '회사 평균 가격'
    if review.get('market') or (c.get('kind')!='issuer' and c['version'] not in ('Q5.4','Q5.10','Q5.15')):
        return '대리 지표'
    if q['axis']=='price':
        return '회사 공시 가격'
    if q['id'] in {'002960-B28-1-total','q21-011780-resin-volume','014830-B28-1-total',
                   '015760-B28-1','015760-B28-3','015760-B28-5','075180-B28-1-total',
                   '028260-fashion-buyers-total','273640-q515-low-volume'} or c['version']=='Q5.10':
        return '판매량 추정'
    if c.get('reference') in ('kal-cargo','dongwooSlaughter','hmc-pv','hmc-cv'):
        return '회사 대리 지표'
    if c.get('reference')=='dbh-wafer':
        return '출하량 실측'
    if '가입' in c['why']:
        return '가입자 실측'
    return '회사 물량 실측'


def explanation(q, c, review, side, fit, kind):
    up = side=='up'
    way = '증가' if up else '감소'
    sign = '상승' if up else '하락'
    if kind=='납기·납품 가정':
        if c['version']=='Q5.16':
            return '2025년 설비 납품 5건 중 둘째·넷째 금액만큼 달라진다고 봤어요. 과거 증감률은 아니에요.'
        if q['id']=='094820-Y29-5':
            return '1월에 남은 21일 중 1주 또는 2주 분량의 납품 시점이 달라진다고 봤어요.'
        return '해마다 작업량이 고르다고 보고 한 달 또는 석 달 분량의 작업 시점을 옮겼어요.'
    if kind=='복합 가정':
        if c['version']=='Q5.4-mix':
            return ('국내 판매와 수출 물량 지표를 매출 비중대로 섞었어요. '
                    + ('국내 판매에는 정비용 부품도 들어가요.' if up else '국내 감소 사례가 적어 양쪽 변화를 썼어요.'))
        value = '추정 판매량이 늘어난' if q['axis']=='quantity' else '두 제품의 무게당 가격이 오른'
        return f"국내 파이·스낵은 {value} {fit['same']}건을 봤어요. 나머지 과자는 국내 시장 통계를 썼어요."
    n, distinct = fit['same'], fit['disjoint']
    if q['axis']=='price':
        way = sign
    if c['version']=='Q5.2-issuer':
        label = '판매·출하 대수' if q['axis']=='quantity' else '판매·출하 대수를 반영한 달러 평균 가격'
        note = '출하 후 바로 팔리지 않을 수도 있어요.' if q['axis']=='quantity' else '모델 구성에 따라서도 가격이 달라져요.'
        return f"삼성전자 발표 기준 {label}의 {way} 사례 {n}건 중 기간이 겹치지 않는 건 {distinct}건이에요. {note}"
    if review.get('source')==POWER:
        return (f"2004~2025년 {review['label'].removeprefix('한국전력 ')}가 2년 새 오른 {n}건 중 "
                f"기간이 겹치지 않는 건 {distinct}건이에요. 계약에 따라 요금은 달라져요.")
    if q['id']==TARGET and not up:
        return '최근 일반용 요금 하락 사례가 적어 전력 생산자 가격이 내린 3건을 참고했어요.'
    if review:
        head = review['label']
    else:
        head = c.get('label') or c['why'].split(' 같은 통계로')[0]
    head = head.replace('국내 실질 생산','국내 생산(물가 영향 제외)').replace('국내 실질 판매','국내 판매(물가 영향 제외)')
    head = head.split('의 24개월 변화 폭을 참고했어요.')[0].split('의 15개월 변화 폭을 참고했어요.')[0]
    if fit['mode'] in ('absolute','log'):
        if n==0:
            tail = f"{way} 사례가 없어 반대 방향의 변화 폭으로 가정했어요."
        elif n>distinct:
            tail = f"기간이 겹치지 않는 {way} 사례가 {distinct}건이라 양쪽 변화를 모아 추정했어요."
        else:
            tail = f"{way} 사례가 {n}건뿐이라 양쪽 변화를 모아 추정했어요."
    elif n>distinct:
        tail = f"{way} {n}건 중 기간이 겹치지 않는 건 {distinct}건이에요."
    else:
        tail = f"기간이 겹치지 않는 {way} 사례 {n}건을 참고했어요."
    if fit['mode'] not in ('log','absolute') and fit['omitOnePP'] and max(fit['omitOnePP'])>10:
        tail = f"{way} {n}건 중 한 건만 빼도 보기의 폭이 10%p 넘게 달라질 수 있어요."
    label = kind
    if kind=='대리 지표':
        label = '시장 통계' if c['source'].startswith(('한국은행 ECOS','OECD 한국 소비자물가')) else '대신 쓴 자료'
    if q['id']=='271560-Q51-04':
        head='국내 떡·빵·과자류 생산자 가격'
    if q['id']=='271560-Q51-01':
        head='국내 음식료품 판매(물가 영향 제외)'
    if not head.endswith('.'):
        head += ' ·'
    if fit['mode'] in ('log','absolute') and '실측' in label:
        label = '다른 방향에서 추정'
    return f'{label} · {head} {tail}'


def schedule(q):
    if q['id']=='094820-Y29-5':
        return 7/21, 14/21
    if q['calibration']['version']=='Q5.16':
        a, _, b = st.quantiles([74,275,1150,1260,1314], method='inclusive')
        return a*1e6/q['base_won'], b*1e6/q['base_won']
    return 1/12, 3/12


def direction(db, d, q, side):
    original = q['calibration']
    c = select(original, side)
    review = original.get('review520', {}).get(side, {})
    kind = category(q, c, review)
    s = SIDES[side]
    idx = [2+s, 2+s*2]
    rates = [s*original['rates'][i] for i in idx]
    components = []
    if kind=='납기·납품 가정':
        f = dict(pair=schedule(q), same=None, n=None, disjoint=None, mode='scenario', omitOnePP=None,
                 omitYearPP=None, used=None, years=[])
    elif kind=='복합 가정':
        if q.get('segments'):
            items = [c, c['fallback']]
            weights = [r['base'] for r in q['segments']]
            check(sum(weights)==q['base_won'], q['id'])
        else:
            items = c['inputs']
            weights = [60546308,16120067]
        for item, w in zip(items, weights, strict=True):
            component = fit(db,d['code'],q,item,{},side,False)
            components.append({**component,'base':w,'source':item['source']})
        combined = [sum(r['pair'][j]*r['base'] for r in components)/sum(weights) for j in (0,1)]
        f = dict(pair=combined, n=None, same=None, disjoint=None, mode='mix', used=None, years=[],
                 omitOnePP=None, omitYearPP=None)
    else:
        f = fit(db,d['code'],q,c,review,side,not q.get('segments'))
        if review:
            check(f['used']==review['n'] and review.get('ind') in (None,f['disjoint']),q['id'])
        else:
            check(f['same']==c[side], q['id'])
    err = max(abs(a-b) for a,b in zip(f['pair'],rates,strict=True))
    rounded = c['version']=='Q5.13'
    check(err < (5e-6 if rounded else 1e-6), (q['id'],side,f,rates))
    source = review or c
    text = explanation(q,c,review,side,components[0] if components else f,kind)
    return dict(code=d['code'], name=d['name'], id=q['id'], side=side, driver=q['driver'],
                horizon=c['horizon'], type=kind, fallback=c is not original, reviewed=bool(review),
                source=source['source'].split(' · 반대 방향')[0], limit=source['limit'],
                approximate=rounded, errorPP=err*100, signedPct=[s*x*100 for x in rates],
                note=text, components=components, **f)


def summarize(rows):
    counts = Counter(r['type'] for r in rows)
    by_question = {}
    for r in rows:
        by_question.setdefault(r['id'], {})[r['side']] = r
    same_source = sum(p['up']['source']==p['down']['source'] for p in by_question.values())
    symmetric = sum(all(abs(x+y)<1e-10 for x,y in zip(p['up']['signedPct'],p['down']['signedPct']))
                    for p in by_question.values())
    measurable = [r for r in rows if r['disjoint'] is not None]
    return dict(companies=len(set(r['code'] for r in rows)), questions=len(by_question), directions=len(rows),
                categories=counts, modes=Counter(r['mode'] for r in rows),
                asymmetric=len(by_question)-symmetric, distinctSources=len(by_question)-same_source,
                fallback=sum(r['fallback'] for r in rows), reviewed=sum(r['reviewed'] for r in rows),
                noSameDirection=sum(r['same']==0 for r in measurable),
                sparse=sum(r['disjoint']<3 for r in measurable),
                pooled=sum(r['mode'] in ('log','absolute') for r in measurable),
                singleSeries=len(measurable),
                omitOneOver10=sum(max(r['omitOnePP'])>10 for r in measurable),
                omitYearOver10=sum(max(r['omitYearPP'] or [0])>10 for r in measurable),
                omitYearMissing=sum(r['omitYearPP'] is None for r in measurable),
                rounded=sum(r['approximate'] for r in rows),
                maxErrorPP=max(r['errorPP'] for r in rows),
                unroundedMaxErrorPP=max(r['errorPP'] for r in rows if not r['approximate']))


def audit(inputs, out, emit=False, engine=None):
    db = load(inputs)
    catalog = read(inputs/'q612beta/landing/lib/active-catalog.json')
    evidence, records = {}, []
    active = read(ROOT/'landing/lib/active-catalog.json')
    for code, item in sorted(catalog.items()):
        digest = item['digest']
        d = read(inputs/f'q612/engine/studies/{code}-{digest}.json')
        check(d['code']==code and d['inputDigest']==digest and len(d['questions'])==item['questions'], code)
        for q in d['questions']:
            k = q['id']
            check(k not in evidence and q['base_won']>0 and q['active'], k)
            c = q['calibration']
            if k==TARGET:
                patch, test = power_patch(db,q)
                c.update(patch['calibration'])
            a,b,t,x,y,u,v = c['rates']
            check(-1<a<b<t<x<y and t==u==v==0 and c['parts']==1, k)
            check(c['horizon']==(15 if '2026년 9월' in d['period'] else 24), k)
            pair = {s:direction(db,d,q,s) for s in SIDES}
            evidence[k] = {s:r['note'] for s,r in pair.items()}
            records.extend(pair.values())
        if engine:
            live = read(engine/f"studies/{code}-{active[code]['digest']}.json")
            check(live['inputDigest']==active[code]['digest'],code)
            check({q['id']:q['calibration'] for q in live['questions']}==
                  json.loads(json.dumps({q['id']:q['calibration'] for q in d['questions']})),code)
    check(len(catalog)==200 and len(evidence)==838 and len(records)==1676, '문항 누락')
    out.mkdir(parents=True,exist_ok=True)
    for name,value in (('kepco',patch),('evidence',evidence)):
        path = HERE/'kepco.json' if name=='kepco' else ROOT/'landing/lib/q615-evidence.json'
        if emit:
            dump(path,value)
        check(read(path)==json.loads(json.dumps(value)),name)
    dump(out/'directions.json',records)
    dump(out/'power.json',test)
    summary = summarize(records)
    summary['activeCompared'] = bool(engine)
    dump(out/'summary.json',summary)
    print(json.dumps(summary, ensure_ascii=False))


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('inputs',type=Path)
    parser.add_argument('out',type=Path)
    parser.add_argument('--emit',action='store_true')
    parser.add_argument('--engine',type=Path)
    args = parser.parse_args()
    audit(args.inputs,args.out,args.emit,args.engine)
