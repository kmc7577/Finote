const test = require('node:test');
const assert = require('node:assert/strict');
const { effects, judge, validateRows, makeReference, newEstimate, projection, readAssumptions, readSentence, justified, normalizedEps, recommend, companies } = require('./load-model.cjs');

// Annual totals in 억 원, EPS in 원 per share. Synthetic data only.
const company = { id: 'fixture', eps: 1000, rows: [[2024, 90, 9, 8], [2025, 100, 10, 10]] };
const base = newEstimate(company);
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);
}

test('F01 accepts consecutive years, rejects gaps, missing income and zero sales', () => {
  const [first, last] = company.rows;
  assert.ok(validateRows(company.rows));
  for (const row of [[2026, 100, 10, 10], [2025, 100, 10, null], [2025, 0, 10, 10]]) {
    assert.equal(validateRows([first, row]), false);
  }
  assert.equal(validateRows([last]), false);
});

test('F03 R1 sales effect 2 + margin effect 6 = operating profit change 8', () => {
  const { x, y, d } = effects([2024, 100, 10, 7], [2025, 120, 18, 9]);
  near(x, 2);
  near(y, 6);
  near(x + y, d);
  near(d, 8);
});

test('T01 loss to profit: +30, with opposite effects (amounts only)', () => {
  const { x, y, d, opposed } = effects([2024, 100, -20, -21], [2025, 120, 10, 9]);
  near(x, -4);
  near(y, 34);
  near(d, 30);
  assert.equal(opposed, true);
});

test('F05 sales method scales EPS by projected net income / base net income', () => {
  const result = projection(company, { ...base, mode: 'sales', sales: 10, margin: 15, pe: 12 });
  near(result.rev, 110);
  near(result.net, 16.5);
  near(result.projected, 1650);
  assert.equal(result.p, 19800);
});

test('F05–06 R1 discounted peer PER and positive price difference', () => {
  const own = makeReference('가상 비교군', '10,12,14', '');
  const scenario = readAssumptions('EPS 20% 성장, 비교군 평균보다 20% 할인', {
    ...base, sector: 'own', own, quote: 10000,
  });
  const result = projection(company, scenario);
  near(own.pe, 12);
  near(scenario.pe, 9.6);
  near(result.projected, 1200);
  assert.equal(result.p, 11520);
  near(result.delta, 15.2);
});

test('F06 empty quote omits comparison, zero is invalid, higher quote gives negative delta', () => {
  assert.equal(projection(company, base).delta, null);
  assert.ok(projection(company, { ...base, quote: 0 }).error);
  near(projection(company, { ...base, quote: 20000 }).delta, -25);
});

test('F07 direct EPS ignores earlier growth and does not mutate source', () => {
  const source = { ...base, g: 20 };
  const s = readAssumptions('예상 EPS 8,000원, PER 12배', source);
  assert.equal(projection(company, s).p, 96000);
  assert.equal(source.mode, 'growth');
  assert.equal(source.g, 20);
  assert.throws(() => readAssumptions('EPS 20% 성장, 예상 EPS 8000원', source), /한 가지/);
});

test('F05 non-positive net income blocks sales method, direct positive EPS remains possible', () => {
  for (const net of [0, -10]) {
    const loss = { ...company, rows: [company.rows[0], [2025, 100, 5, net]] };
    assert.ok(projection(loss, { ...base, mode: 'sales', margin: 10 }).error);
    assert.equal(projection(loss, { ...base, mode: 'direct', direct: 500, pe: 12 }).p, 6000);
  }
});

test('F07 reads 천원·만원 and decrease words, rejects unread metrics, keeps natural phrasing', () => {
  const co = { id: 'fixture', eps: 1000, rows: [[2024, 90, 9, 8], [2025, 100, 10, 10]] };
  const src = { ...newEstimate(co), pe: 12 };
  const price = (text) => projection(co, readAssumptions(text, src)).p;
  for (const text of ['예상 EPS 8천원, PER 12배', 'PER 12배 EPS 8천원', '예상 EPS 8,000원, PER 12배']) assert.equal(price(text), 96000, text);
  assert.equal(readAssumptions('예상 EPS 1.2만원', src).direct, 12000);
  assert.equal(readAssumptions('비교 주가 10만원', src).quote, 100000);
  assert.throws(() => readAssumptions('영업이익 20% 성장', src), /영업이익 증가율은 EPS 성장률로 쓸 수 없어요/);
  for (const text of ['세전이익 20% 성장', '목표주가 10만원', '예상 EPS 8천', '예상 EPS 2억원']) {
    assert.throws(() => readAssumptions(text, src), /해석하지 못했어요/, text);
  }
  for (const text of ['EPS 10% 축소', 'EPS 10% 둔화', 'EPS 10% 후퇴', '순이익 10% 감소', '매출 10% 축소, 순이익률 10%', 'EPS △10%']) {
    assert.equal(price(text), 10800, text);
  }
  for (const text of ['EPS 20% 성장, PER 12배', 'EPS가 20% 늘고 PER이 12배라면?', 'EPS 20% 늘어나면', '이익 20% 성장']) {
    assert.equal(price(text), 14400, text);
  }
});

test('F07 confirmation lists what was read without touching the source', () => {
  const co = { id: 'fixture', eps: 1000, rows: [[2024, 90, 9, 8], [2025, 100, 10, 10]] };
  const src = { ...newEstimate(co), pe: 12 };
  const { s, items } = readSentence('EPS 10% 축소, PER 12배', src);
  assert.equal(JSON.stringify(items.map(({ k, v }) => [k, v])), '[["g",-10],["pe",12]]'); // vm realm: compare as JSON
  assert.equal(s.mode, 'growth');
  assert.equal(src.g, 0);
});

test('P01 status follows the 12-row table and hides % when the base is not positive', () => {
  const rows = [
    [-20, 10, '흑자 전환', 30], [-20, -50, '적자 확대', -30], [-20, -10, '적자 축소', 10], [-20, -20, '적자 지속', 0],
    [-20, 0, '손익분기(적자 해소)', 20], [10, 0, '손익분기(100% 감소)', -10], [10, -20, '적자 전환', -30],
    [0, 10, '이익 발생', 10], [0, -10, '손실 발생', -10], [0, 0, '변동 없음', 0],
  ];
  for (const [a, b, label, delta] of rows) {
    const j = judge(a, b);
    assert.equal(j.label, label, `${a} → ${b}`);
    near(j.delta, delta);
    if (a <= 0) assert.equal(j.pct, null);
  }
  const up = judge(10, 15);
  assert.equal(up.label, '');
  near(up.pct, 50);
  assert.equal(judge(null, 10).label, '전년 자료 없음');
  assert.equal(judge(null, 10).delta, null);
  assert.equal(judge(-0.04, 10).label, '흑자 전환');
});

test('P1-3 peer PER uses the median and counts excluded loss-makers', () => {
  const wide = makeReference('비교군', '10, 12, 80', '');
  assert.equal(wide.pe, 12);
  assert.equal(wide.mean, 34);
  const loss = makeReference('비교군', '10, 12, 14, -5', '', 'trailing');
  assert.equal(loss.pe, 12);
  assert.equal(loss.count, 3);
  assert.equal(loss.excluded, 1);
  assert.equal(loss.basis, 'trailing');
  assert.throws(() => makeReference('비교군', '-5, 0', ''), /하나 이상/);
});

test('Theoretical PER: ROE 10%, r 9%, g 3% gives payout 70%, PER 11.67, PBR 1.17', () => {
  const t = justified(10, 9, 3);
  assert.equal(t.payout, 70);
  assert.equal(t.pe, 11.67);
  assert.equal(t.pbr, 1.17);
  assert.equal(justified(8, 9, 3).pbr, 0.83);
  assert.ok(justified(10, 9, 9).error);
  assert.ok(justified(3, 9, 4).error);
  assert.equal(justified(10, 9, 7.5).narrow, true);
});

test('Method recommendation: cyclical first gets normalized earnings, loss excludes trailing PER', () => {
  const cyc = { industry: '반도체', eps: 3000, rows: [[2021, 100, 5, 5], [2022, 100, 5, 5], [2023, 100, 5, 5], [2024, 100, 5, 5], [2025, 100, 30, 15]] };
  near(normalizedEps(cyc, 3000).eps, 1400);
  assert.equal(recommend(cyc, newEstimate(cyc)).first.map((m) => m.name).join(), '정상화 이익 PER');
  const loss = { industry: '바이오', eps: -100, rows: [[2024, 100, -5, -5], [2025, 100, -10, -10]] };
  const rec = recommend(loss, newEstimate(loss));
  assert.ok(rec.hard.some((m) => m.name === 'PER' && m.skip));
  assert.ok(!rec.first.some((m) => m.name === 'PER'));
});

test('R3 practice company A사: margin 10% → 16,500원, 12% → 19,800원', () => {
  const a = companies.find((c) => c.id === 'demo');
  const s = { ...newEstimate(a), mode: 'sales', sales: 10, pe: 15 };
  assert.equal(projection(a, { ...s, margin: 10 }).p, 16500);
  assert.equal(projection(a, { ...s, margin: 12 }).p, 19800);
});

test('Shared web and mobile A-company results and rounding agree', () => {
  const { firms, defaults, scenario, engine } = require('../mobile/model.cjs');
  const demo = companies.find(c => c.id === 'demo');
  const firm = firms.find(c => c.name === '가상 A사');
  for (const margin of [10, 12]) {
    const web = projection(demo,{...newEstimate(demo),mode:'sales',sales:10,margin,pe:15});
    const app = engine.projection(firm,scenario(firm,{...defaults(firm),mode:'sales',margin:String(margin)}));
    assert.equal(app.p, web.p);
  }
  assert.equal(makeReference('test','10,10.01','').pe,10.01);
  assert.throws(()=>readSentence('예상 EPS 8,5원',newEstimate(demo)));
});
