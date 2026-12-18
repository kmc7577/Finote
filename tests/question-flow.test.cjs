const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const S = require('../dist/simple/samsung.js');
const read = name => fs.readFileSync(require.resolve('../dist/' + name), 'utf8');
const data = vm.runInNewContext(read('data/latest-data.js') + '; FinoteLatestData.companies.ss');
const f = S.baseline({ rows: [] }, data);
const forecast = costRate => S.calculateHorizon(f, {
  answers: {sales: {value: 0}},
  horizon: {receipt: f.receipt, costRate}
});

test('2025년 매출원가를 억 원으로 환산하고 매출과 판관비를 고정한다', () => {
  const base = forecast(null);
  const annual = forecast(f.annualCostRate);
  const expected = 2022355.13 / data.annual.cum.sales * base.sales;
  assert.equal(annual.sales, base.sales);
  assert.equal(annual.selling, base.selling);
  assert.ok(Math.abs(annual.cost - expected) < 1e-6);
  assert.ok(Math.abs(annual.op - (base.op + base.cost - expected)) < 1e-6);
  assert.equal(forecast(100*f.cost/f.sales).op, base.op);
  assert.equal(forecast(0).cost, 0);
  assert.equal(S.costBasis(f, 0), '직접 입력');
  assert.notEqual(S.costBasis(f, null), S.costBasis(f, 100*f.cost/f.sales));
  assert.equal(S.baseline({rows: []}, {...data, annual: null}).annualCostRate, undefined);
});

test('매출 질문의 관찰 단서는 사업별로 다르고 금융사 순이익 질문은 분리한다', () => {
  const profile = vm.runInNewContext(read('company-evidence.js')+';FinoteCompanyEvidence.questionProfile');
  assert.match(profile({code:'005930'}).help, /메모리 가격/);
  assert.match(profile({code:'005380'}).help, /몇 대/);
  assert.match(profile({code:'035420'}).help, /광고주/);
  assert.match(profile({ksic:'26'}).help, /가격/);
  assert.match(profile({ksic:'64'}, 'net').help, /세금까지 뺀 회사 전체 이익/);
});
