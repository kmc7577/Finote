"""Q6.21 · Rebuild the five changed sides from archived observations, offline."""
import argparse
import csv
import hashlib
import statistics as st
import sys
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/q615'))
import audit as previous

read = previous.read
check = previous.check
DENTAL = '357550-dental-volume'
# Application scope is the business named in the question. A market index
# determines only the size of the decline, never the amount of revenue exposed.
SUPPLIES = {
    '000020-Q04': '정형외과 수술에 쓰는 임플란트만 고려했어요. 국내외 병원의 수술 건수에 따라 판매량이 달라져요.',
    '048870-stents-volume': '소화기관용 스텐트도 시술에 쓰는 의료용품이에요. 수출국별 수요와 재고에 따라 주문량이 달라져요.',
    '059210-A28-01-total': '충전재 같은 치과용품도 포함하는 통계예요. 치료 건수와 현지 재고에 따라 주문량이 달라져요.',
    '059210-Q03': '수술에 쓰는 봉합실의 재료예요. 실을 만드는 업체가 쌓아 둔 원사에 따라 주문량이 달라져요.',
}
FED = 'https://www.federalreserve.gov/releases/g17/ipdisk/ip_nsa.txt'
KR = 'AV309611AA-24-12'
OUT = ROOT / 'landing/lib/q621-rates.json'


def fed_series(inputs):
    """Read the G.17 release itself, then compare with the original extraction."""
    base = inputs / 'q49/B'
    payload = (base/'ip.txt').read_bytes()
    data = read(base/'series.json')
    check(hashlib.sha256(payload).hexdigest() == data['sources'][FED], '연준 원자료 변경')
    # Industry labels only. BLS producer prices never enter a volume rate.
    names = {'339112':'Surgical and medical instrument', '339113':'Surgical appliance and supplies',
             '339114':'Dental equipment and supplies', '325413':'In-vitro diagnostic substance',
             '334510':'Electromedical apparatus'}
    for identifier, name in names.items():
        check(name in data['meta']['PCU'+identifier*2][0], identifier)
    panels = {}
    for code in ('N3391', 'G3254', 'G3345'):
        name, url = data['meta'][code]
        check(url == FED and f'"{code}: {name}"'.encode() in payload, code)
        levels = {}
        for line in payload.decode('latin1').splitlines():
            if not line.startswith(f'"{code}"'):
                continue
            _, year, *monthly = line.split()
            y = int(year)
            if not 1999 <= y <= 2025:
                continue
            check(y not in levels and len(monthly) == 12, code)
            x = [float(m) for m in monthly]
            check(all(a == data['data'][code][str(12*y+i)] and a > 0
                      for i, a in enumerate(x, 1)), code)
            levels[y] = st.mean(x)
        check(sorted(levels) == list(range(1999, 2026)), code)
        panels[code] = previous.annual_levels(levels)
    return panels


def ecos_series(inputs, folder, indicator):
    base = inputs/'q49/B'
    source = read(base/'evidence.json')[indicator+'-24-12']
    pages = read(base/folder/'ecos.json')['StatisticSearch/'+source['source'].split()[-1]]
    records = [r for page in pages.values() for r in page['rows']]
    values = {int(r['TIME']): float(r['DATA_VALUE']) for r in records}
    check(len(values) == len(records) == pages['1']['total'], indicator)
    rows = previous.annual_levels(values)
    check([list(p) for p in rows] == source['observations'], indicator)
    return rows


def dental_series(inputs):
    """2018–19 rely on the archived correction extract. Reconcile the overlap."""
    sys.path.insert(0, str(ROOT/'tools/q54'))
    from matched import table
    path = inputs/'q54'
    extended = read(inputs/'q524/research/direct.json')[DENTAL]
    check('20211015000017' in extended['source'] and extended['unit'] == 'kg', DENTAL)
    old = table(path/'history', '20230323001562', 4, 'sales')
    new = [r.split('|') for r in read(path/'tables.json')['357550']['Q4'][1:]]
    check('수량' in old[1] and '수량' in new[1], '수량과 금액 열 확인')
    with (path/'dart/facts.csv').open(encoding='utf-8-sig') as f:
        facts = {(int(r['row']), int(r['period_end'][:4])): float(r['value'])
                 for r in csv.DictReader(f) if r['receipt'] == '20260318000416' and
                 r['metric'] == 'sold_quantity' and r['unit'] == 'kg' and r['table'] == '4'}
    for name, row, product in [('YbF3', 4, 'YbF3'), ('glass', 10, 'Glass')]:
        for panel, end in [(old, 2022), (new, 2025)]:
            check(product in str(panel[row-2]) and '소계' in panel[row], name)
            for i in range(3):
                n = int(panel[row][-6+2*i].replace(',', ''))
                y = end-i
                check(n == extended[name][y-2018], (name, y))
                if y >= 2023:
                    check(n == facts[row+1, y], (name, y, '판매량'))
    joined = {y: a+b for y, (a,b) in enumerate(
        zip(extended['YbF3'], extended['glass'], strict=True), 2018)}
    check(joined == {int(y): n for y,n in extended['annual'].items()}, DENTAL)
    check(joined[2020] == 10545 and joined[2025] == 30890, '치과 소재 교차 검산')
    moves = previous.annual_levels(joined)
    saved = read(ROOT/'tools/q54/observed.json')[DENTAL]['moves']
    for item in saved:
        check(item['rate'] == dict(moves)[12*(int(item['end'])+1)], DENTAL)
    return moves


def negative(points):
    return [(t, x) for t,x in points if x < 0]


def build_change(r, q, panels):
    ident = q['id']
    market = ident != DENTAL
    c = deepcopy(q['calibration'])
    check(q['axis'] == 'quantity' and c['horizon'] == 24 and c['parts'] == 1, ident)
    check(r['side'] == 'down' and r['same'] == 0 and r['mode'] == 'log', ident)
    before = c['rates'].copy()
    selected = previous.select(c, 'down')
    check(selected['series'] == 'AV309611AA' and selected['down'] == 0, ident)
    korean = previous.disjoint(panels[KR], 24)
    check(all(x > 0 for _, x in panels[KR]) and len(korean) == 8, KR)
    old = previous.band(korean, 'log', -1)
    check(all(abs(before[1-i]+v) < 2e-7 for i,v in enumerate(old)), ident)
    src = panels['N3391' if market else DENTAL]
    same = negative(src)
    n, distinct = len(same), len(previous.disjoint(same, 24))
    check((n, distinct) == ((8,4) if market else (3,2)), ident)
    raw = previous.band(same, 'quartiles', -1)
    low, high = previous.spaced(raw)
    check(0 < low < high < 1 and (low,high) == raw, ident)
    one, year = previous.sensitivity(same, 'quartiles', -1, 24)
    c['rates'][:2] = [-high, -low]
    years = [t//12-1 for t,x in same]
    if market:
        label = '미국 의료기기·용품 생산량'
        source = '미국 연방준비제도 G.17 N3391 · 1999~2025년 월별 생산지수의 연평균'
        ref = ''
        finding = SUPPLIES[ident]
        limit = '미국 생산량은 이 회사의 판매량과 달라요. 한국 의료기기 수출 통계에 감소 사례가 없어 참고했어요.'
        note = '시장 통계 · 미국 의료기기·용품 생산이 줄어든 8건 중 기간이 겹치지 않는 건 4건이에요. 이 회사 판매량은 다를 수 있어요.'
        # Like Q5.20, keep the top-level sample only for the unmodified side.
        c['why'] = '증가 폭은 한국 의료기기 수출 물량의 24개월 변화를 참고했어요.'
        c['limit'] = '국내 판매와 해외 공장 물량은 빠져 있어요.'
        c.pop('pooled', None)
    else:
        label = '석경에이티 치과용 두 소재의 판매 무게 합계'
        source = '석경에이티 공시 Ⅱ 매출실적 · 2018~2025년 두 소재의 판매 무게(kg)'
        ref = '20211015000017 · 20230323001562 · 20260318000416'
        finding = '두 소재의 판매량 합계가 2022년 22,135kg에서 2024년 20,857kg으로 줄었어요.'
        limit = '두 소재의 가격이 달라 판매 무게와 매출이 같은 비율로 줄지 않을 수 있어요.'
        note = '회사 자료 · 치과 소재 판매 무게가 줄어든 3건 중 기간이 겹치지 않는 건 2건이에요. 두 소재의 가격은 달라요.'
        c.pop('fallback')
        c.update(n=len(src), down=n, up=len(src)-n, years=[t//12-1 for t,x in src],
                 source=source, method='공시한 두 소재의 판매 무게를 합쳐 2년간 변화 폭을 방향별로 비교했어요.',
                 status=['회사 공시로 추정했어요.']*2+c['status'][2:], used=[-1,1])
    review = dict(version529='Q6.21', market=market, revised=True, pooled=False, n=n,
                  ind=distinct, years=years, horizon=24, raw=list(raw), risk=one[1]/100,
                  old=[-before[1], -before[0]], was=r['omitOnePP'][1]/100,
                  label=label, source=source, ref=ref, limit=limit, finding=finding,
                  method521=f'2년 동안 줄어든 폭 {n}개를 작은 순서로 놓고 25%와 75% 지점을 골랐어요.',
                  note521=limit)
    if year:
        review['block521'] = year[1]/100
    c.setdefault('review520', {})['down'] = review
    return dict(code=r['code'], id=ident, before=before, axis=q['axis'],
                calibration=c, notes=dict(down=note))


def load(inputs):
    root = inputs/'q618'
    cat = read(root/'fix/landing/lib/active-catalog.json')
    engine = root/'fix/landing/out/engine/studies'
    questions = {}
    for code, item in cat.items():
        data = read(engine/f"{code}-{item['digest']}.json")
        check(data['code'] == code and data['inputDigest'] == item['digest'], code)
        for q in data['questions']:
            if q['active']:
                check(q['id'] not in questions, q['id'])
                questions[q['id']] = q
    if (inputs/'q626/prior.json').is_file():
        check(cat == read(inputs/'q626/prior.json'), 'Q6.18 카탈로그 대조')
    # Confirm each covered product in the archived FY25 tables independently
    # of the amount allocated to the question (notably Meta's segment scope).
    products = read(inputs/'q54/tables.json')
    for code, name, ident in [('000020','정형외과용임플란트','000020-Q04'),
                              ('048870','비혈관스텐트','048870-stents-volume'),
                              ('059210','근관충전재','059210-A28-01-total'),
                              ('059210','수술용봉합원사','059210-Q03')]:
        check(any(name in row for section in ('P1','P2') for row in products[code].get(section, [])), ident)
        check(ident in SUPPLIES and questions[ident]['base_won'] > 0, ident)
    source = read(root/'q615/directions.json')
    rows = {r['id']: r for r in source if r.get('same') == 0}
    check(len(questions) == 838 and len(rows) == 128, 'Q6.18 입력 대조')
    panels = fed_series(inputs)
    panels[DENTAL] = dental_series(inputs)
    panels[KR] = ecos_series(inputs, 'prices', 'AV309611AA')
    return questions, rows, panels


def assemble(inputs, emit=False):
    questions, rows, panels = load(inputs)
    patches = {k: build_change(rows[k], questions[k], panels) for k in sorted([*SUPPLIES, DENTAL])}
    if emit:
        previous.dump(OUT, patches)
    check(read(OUT) == patches, 'Q6.21 파생값 불일치')
    return questions, rows, panels, patches


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('--emit', action='store_true')
    args = parser.parse_args()
    *_, changes = assemble(args.inputs, args.emit)
    for key, row in changes.items():
        print(key, row['calibration']['rates'][:2])
