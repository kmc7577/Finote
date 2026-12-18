const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

// Regression checks for the decisions in docs/decisions-v25.md. Synthetic inputs only.
const context = vm.createContext({});
for (const file of ['shared/engine.js', 'valuation-math.js']) {
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', file), 'utf8'), context, { filename: file });
}
const { M, E } = vm.runInContext('({ M: FinoteValuationMath, E: createEngine([]) })', context);
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('D1 FCFE terminal at g = 0 uses steady earnings, not the growth-year reinvestment', () => {
  // Two yearly flows of 50 억 after heavy growth investment; steady common earnings 100 억, r 10%, g 0%.
  const z = { flows: [50, 50], r: 10, g: 0, shares: 1e6, steady: 100 };
  const out = M.calculate('fcfe', z);
  const pv = 50 / 1.1 + 50 / 1.1 ** 2;
  const terminal = 100 / 0.1 / 1.1 ** 2;
  near(out.value, ((pv + terminal) * 1e8) / 1e6, 1e-3);
  // Without the steady base the last flow (50) would be capitalised instead: lower value.
  const old = M.calculate('fcfe', { ...z, steady: undefined });
  assert.ok(old.value < out.value);
});

test('D1 steady flow keeps reinvestment g / r when growth continues', () => {
  const z = { flows: [50], r: 10, g: 2, shares: 1e6, steady: 100 };
  const out = M.calculate('fcfe', z);
  const base = 100 * (1 - 2 / 10); // 80
  const expected = 50 / 1.1 + (base * 1.02) / (0.1 - 0.02) / 1.1;
  near(out.value, (expected * 1e8) / 1e6, 1e-3);
});

test('D2 "평균" uses the arithmetic mean and "기준" keeps the median, with the basis shown', () => {
  const own = E.makeReference('비교군', '10 12 80', '2026-01-01');
  const mean = E.readSentence('업종 평균보다 20% 할인', { sector: 'own', own, pe: 10 }).items[0];
  const median = E.readSentence('업종 기준보다 20% 할인', { sector: 'own', own, pe: 10 }).items[0];
  near(mean.v, 27.2);
  near(median.v, 9.6);
  assert.match(mean.raw, /산술평균 34배/);
  assert.match(median.raw, /중앙값 12배/);
});

test('D3 debt range: both ends are calculated so the screen can compare them', () => {
  const base = { flows: [100, 100], r: 8, g: 0, cash: 0, preferred: 0, nci: 0, shares: 1e6, steady: 100 };
  const lo = M.calculate('dcf', { ...base, debt: 0 });
  const hi = M.calculate('dcf', { ...base, debt: 50 });
  assert.ok(lo.value > hi.value);
  assert.ok((lo.value - hi.value) / hi.value < 0.05); // 50 억 of a ~1,250 억 firm: immaterial, upper end used.
  const wide = M.calculate('dcf', { ...base, debt: 900 });
  assert.ok((lo.value - wide.value) / wide.value > 0.05); // material: the app holds the method.
});

test('D4 debt collector: borrowings, bonds net of discount and leases; subtotals and receivables excluded', () => {
  const { summarize } = require('../scripts/collect-debt.cjs');
  const row = (ord, id, name, v) => ({ sj_div: 'BS', ord: String(ord), account_id: id, account_nm: name, thstrm_amount: String(v) });
  const list = [
    row(1, 'ifrs-full_Borrowings', '차입금', 300), // subtotal of the two lines below
    row(2, 'ifrs-full_ShorttermBorrowings', '단기차입금', 100),
    row(3, 'ifrs-full_LongtermBorrowings', '장기차입금', 200),
    row(4, 'ifrs-full_TradeAndOtherCurrentPayables', '매입채무', 999),
    row(5, '-표준계정코드 미사용-', '사채', 50),
    row(6, '-표준계정코드 미사용-', '사채할인발행차금', -2),
    row(7, 'ifrs-full_TradeAndOtherCurrentPayables', '미지급금', 5),
    row(8, 'ifrs-full_NoncurrentLeaseLiabilities', '리스부채', 30),
    row(9, 'ifrs-full_NoncurrentFinanceLeaseReceivables', '리스채권', 40),
    row(10, '-표준계정코드 미사용-', '미지급이자', 7),
  ];
  const r = summarize(list);
  assert.equal(r.debt, 100 + 200 + 50 - 2);
  assert.equal(r.lease, 30);
});
