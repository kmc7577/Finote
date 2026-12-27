"""Re-evaluate Q5.21 decisions using three calendar offsets, without changing historical inputs."""
import csv
import math
import statistics as st
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'q521'))
from compare import GAP, accept, band, evaluate, independent, read, sample, save, spacing
from decide import one

MODES = ('quartiles', 'thirds', 'middle')
# Overrides supplement the product-level conflicts recorded in Q5.21.
HOLD = {
    '075180-B28-1-total': '2021~2023년 회사 추정 수량은 1.87% 늘고 시장 지표는 3.8% 줄었다. 회사의 다른 증가 사례가 필요하다.',
    '082210-A28-01-total': '렌즈 매출에 감시카메라용 제품도 들어간다. 자동차용 납품 범위를 분리해야 한다.',
    '006910-Y29-5': '2025년 변압기 제품이 내수 전용이라 수출 물량과 다르다.',
    '033100-transformers-volume-total': '2023~2025년 변압기 판매 대수 감소와 한국 수출 물량 증가가 반대다.',
    '424980-Q03': '위탁생산 공시 표 사이의 금액 차이를 먼저 확인해야 한다.',
}


def offsets(rows, horizon, sign, gap, method):
    # With December endpoints, 15 or 24 months plus the annual base spans 3 calendar years.
    assert horizon in (15, 24)
    points = [(y, abs(v)) for y, v in rows if sign*v > 0]
    counts = [sum(y % 3 == j for y, _ in points) for j in range(3)]
    if min(counts) < 3:
        return dict(counts=counts)

    def estimate(kept):
        groups = [[v for y, v in kept if y % 3 == j] for j in range(3)]
        assert min(map(len, groups)) >= 2
        return list(map(st.median, zip(*(band(g, method) for g in groups))))

    raw = estimate(points)
    a, b = spacing(raw, gap)
    if not 0 < a < b or (sign < 0 and b >= 1):
        return dict(counts=counts, invalid=True)

    def risk(removals):
        pairs = [spacing(estimate(rem), gap) for rem in removals]
        return max(abs(l-b) for _, l in pairs), max(abs(s-a) for s, _ in pairs)

    far, near = risk(points[:i]+points[i+1:] for i in range(len(points)))
    years = [y for y, _ in points]
    block, near_block = risk([(y, v) for y, v in points if not y-2 <= t <= y]
                             for t in range(min(years)-2, max(years)+1))
    nonoverlap = independent([(y*12, v) for y, v in points], horizon)
    return dict(counts=counts, n=len(points), ind=len(nonoverlap), years=years, mixed=False,
                raw=raw, pair=[a, b], gap=b-a, risk=far, near=near, block=block, nearBlock=near_block)


def compare(before, result):
    if result.get('invalid'):
        return '두 폭 구분 불가'
    if 'pair' not in result:
        return '세 묶음 각각 같은 방향 3건 미만인 곳이 있음'
    reason = accept(before, result)
    if reason != '후보':
        return reason
    if max(result['risk'], result['near']) > .1:
        return '한 건을 빼면 10%p 초과'
    if result['block'] >= before['block']:
        return '한 해 제외 영향이 줄지 않음'
    return '후보'


def select(before, options):
    eligible = [m for m in options if compare(before, options[m]) == '후보']
    return min(eligible, key=lambda m: max(options[m][k] for k in ('risk','near','block','nearBlock')),
               default=None)


def run(out, baseline):
    previous = read(HERE.parent / 'q520/basis.json')
    checks = read(HERE.parent / 'q521/additional.json')
    details, patches, report = {}, {}, []
    with baseline.open(encoding='utf-8-sig') as f:
        reference = {(r['문항ID'], r['방향']):r for r in csv.DictReader(f)}
    for series, panel in read(HERE.parent / 'q521/panels.json').items():
        for q, sign in panel['targets']:
            side = 'up' if sign > 0 else 'down'
            direction = '상승' if sign > 0 else '하락'
            original = reference[q, direction]
            _, d = one(series, panel, q, sign, previous[q][side])
            old = d['after']
            assert old['n'] == int(original['표본']) and old['ind'] == int(original['비중첩'])
            for key, name in [('risk','한건큰pp'), ('near','한건작은pp'),
                              ('block','한해큰pp'), ('nearBlock','한해작은pp')]:
                if old[key] is None:
                    assert not original[name]
                else:
                    assert math.isclose(100*old[key], float(original[name]), abs_tol=.00051), (q, name, old[key], original[name])
            for i, name in enumerate(['작은폭pct','큰폭pct']):
                assert abs(100*sign*old['pair'][i] - float(original[name])) < .0001
            candidates = {m:offsets(panel['changes'], panel['horizon'], sign, GAP, m) for m in MODES}
            reason = HOLD.get(q) or (checks[q]['limit'] if d['scopeConflict'] else '')
            method = None if reason else select(old, candidates)
            tests = {m:compare(old, result) for m, result in candidates.items()}
            new = candidates[method] if method else old
            if method:
                assert sign > 0 and method == 'middle' and series == 'AV31213AA-24-12'
                assert new['pair'] == new['raw']
                patches[q] = dict(side=side, expected=old['pair'], raw=new['raw'], n=new['n'],
                                  ind=new['ind'], risk=new['risk'], block521=new['block'],
                                  near529=new['near'], nearBlock529=new['nearBlock'], years529=new['years'])
                reason = '세 시작점의 가운데 값으로 두 보기 모두 한 건과 한 해의 영향 감소'
            reason = reason or ' / '.join(dict.fromkeys(tests.values()))
            details[q+':'+side] = dict(series=series, before=old, alternatives=candidates, tests=tests,
                                       hold=reason if not method else None, choice=method, after=new)
            row = {key:original[key] for key in ('코드','기업','문항ID','방향','출처','회사대조','한계')}
            row.update(계열=series, 적용=method or '유지', 판정=reason,
                       묶음별건수='/'.join(map(str,candidates['thirds']['counts'])))
            for label, p in [('전', old), ('후', new)]:
                row.update({label+'표본':p['n'], label+'비중첩':p['ind'],
                            label+'작은폭pct':100*sign*p['pair'][0], label+'큰폭pct':100*sign*p['pair'][1]})
                for k, field in [('near','한건작은pp'), ('risk','한건큰pp'),
                                 ('nearBlock','한해작은pp'), ('block','한해큰pp')]:
                    row[label+field] = None if p[k] is None else 100*p[k]
            report.append(row)
    assert len(reference) == len(details) == len(report) == 47
    assert sum(r['전한건큰pp'] > 10 for r in report) == 32
    assert {r['문항ID'] for r in report if r['적용'] != '유지'} == {
        'q21-011320-electric-volume', '021650-A28-01-total', '021650-interior-volume'}
    with (out/'directions.csv').open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=report[0])
        w.writeheader()
        w.writerows(sorted(report, key=lambda x:(x['코드'], x['문항ID'], x['방향'])))
    save(out/'sensitivity.json', details)
    save(out/'decisions.json', patches)
    print(Counter(r['적용'] for r in report))
    for label in ('전','후'):
        for stat in ('한건큰pp','한해큰pp'):
            high = [r for r in report if (r[label+stat] or 0) > 10]
            print(label, stat, len(high), len({r['코드'] for r in high}))


if __name__ == '__main__':
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    run(output, Path(sys.argv[2]))
