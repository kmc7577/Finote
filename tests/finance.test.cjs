const test = require('node:test');
const assert = require('node:assert/strict');
const { effects, validateRows, makeReference, newEstimate, projection, readAssumptions } = require('./load-model.cjs');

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

test('F07 rejects unread units and metrics, reads decrease words, keeps natural phrasing', () => {
  const co = { id: 'fixture', eps: 1000, rows: [[2024, 90, 9, 8], [2025, 100, 10, 10]] };
  const src = { ...newEstimate(co), pe: 12 };
  const price = (text) => projection(co, readAssumptions(text, src)).p;
  for (const text of ['예상 EPS 8천원, PER 12배', 'PER 12배 EPS 8천원', '영업이익 20% 성장', '세전이익 20% 성장', '목표주가 10만원']) {
    assert.throws(() => readAssumptions(text, src), /해석하지 못했어요/, text);
  }
  for (const text of ['EPS 10% 축소', 'EPS 10% 둔화', 'EPS 10% 후퇴', '순이익 10% 감소', '매출 10% 축소, 순이익률 10%']) {
    assert.equal(price(text), 10800, text);
  }
  for (const text of ['EPS 20% 성장, PER 12배', 'EPS가 20% 늘고 PER이 12배라면?', 'EPS 20% 늘어나면', '이익 20% 성장']) {
    assert.equal(price(text), 14400, text);
  }
  assert.equal(price('예상 EPS 8,000원, PER 12배'), 96000);
});
