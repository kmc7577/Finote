'use strict';
// 한국은행 ECOS 확장 자료를 화면 참고 문구로 쓰는 부분(dist/public.js)을 검산한다. docs/ecos-use.md
// 기대값은 수집 파일을 다시 읽지 않고 ECOS 원값(2026-12-16 직접 조회)에서 손으로 계산했다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const dist = f => readFileSync(join(__dirname, '..', 'dist', f), 'utf8');
const app = dist('app.js');
const helpers = ['esc', 'nf'].map(n => app.match(new RegExp(`^const ${n}=.*$`, 'm'))[0]).join('\n') + '\nfunction icon(){return ""}';

function load(data) {
  const ctx = vm.createContext({});
  if (data === undefined) vm.runInContext(dist('data/public-data.js'), ctx);
  else ctx.FINOTE_DATA = data;
  vm.runInContext(helpers, ctx);
  vm.runInContext(dist('public.js'), ctx);
  return code => vm.runInContext(code, ctx);
}
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test('금리·물가·환율·성장률 참고값을 수집 파일에서 그대로 읽는다', () => {
  const run = load();
  const m = run('macroRef(2026)');
  same(m.gov10, { value: 3.573, date: '2026-12-16' });
  same(m.corpAA, { value: 4.171, date: '2026-12-16' });
  // 소비자물가지수 2026년 11월 120.40, 2025년 11월 117.20 → 120.40 ÷ 117.20 − 1 = 2.730%
  assert.equal(m.cpi.month, '202611');
  assert.ok(Math.abs(m.cpi.value - (120.4 / 117.2 - 1) * 100) < 0.005);
  same(m.usd, { value: 1330.64, from: '2026-11-17', to: '2026-12-16', days: 22 });
  // 2026년 1~11월 월평균 환율 11개의 단순평균
  const months = [1456.51, 1449.32, 1486.64, 1487.39, 1490.11, 1527.3, 1497.43, 1406.3, 1359, 1337.66, 1340.6];
  assert.equal(m.usdYear.from, 1);
  assert.equal(m.usdYear.to, 11);
  assert.ok(Math.abs(m.usdYear.value - months.reduce((a, b) => a + b) / 11) < 1e-9);
  same(m.gdp, [['2023', 1.482], ['2024', 2.193], ['2025', 1.139]]);
});

test('참고 문구는 단위와 기준일을 함께 보이고 계산값을 바꾸지 않는다', () => {
  const run = load();
  const rate = run('rateNote()');
  assert.match(rate, /국고채 금리는 연 3\.57%/);
  assert.match(rate, /AA− 회사채\(3년\)는 연 4\.17%/);
  assert.match(rate, /2026-12-16/);
  assert.match(run('rateRef()'), /국고채 10년 3\.573% · 회사채 3년 AA− 4\.171% \(2026-12-16\)/);
  assert.match(run('cpiNote()'), /2026년 11월에 1년 전보다 2\.7% 올랐어요/);
  assert.match(run('gdpNote()'), /2023~2025년 1\.5%, 2\.2%, 1\.1%였어요/);
  // 1,330.64 < 1,439.84 → 낮음. 답하기 전 질문이라 변화율(%)은 보이지 않는다.
  const fx = run('fxNote(2026)');
  assert.match(fx, /평균 1,331원으로, 2026년 1~11월 월평균 1,440원보다 낮아요/);
  assert.doesNotMatch(fx, /%/);
  // 기준 연도 자료가 없으면 비교 없이 최근 값만 말한다.
  assert.match(run('fxNote(2099)'), /평균 1,331원이에요\./);
});

test('환율이 기준 연도와 같으면 높다·낮다 대신 비슷하다고 말한다', () => {
  const run = load({ ecos: { macro: { series: { usdKrw: {
    monthly: [['209901', 1000], ['209902', 1200]], avg30: { from: '2099-03-01', to: '2099-03-30', days: 20, value: 1100.4 },
  } } } } });
  // 1,100.4 ÷ 1,100 − 1 = 0.036% → 0.05% 미만
  assert.match(run('fxNote(2099)'), /2099년 1~2월 월평균 1,100원과 비슷해요/);
  // 1,100.6 ÷ 1,100 − 1 = 0.055% → 높음
  const up = load({ ecos: { macro: { series: { usdKrw: {
    monthly: [['209901', 1000], ['209902', 1200]], avg30: { from: '2099-03-01', to: '2099-03-30', days: 20, value: 1100.6 },
  } } } } });
  assert.match(up('fxNote(2099)'), /1,100원보다 높아요/);
});

test('업종 비용 참고: 100원당 비용은 100 − 영업이익률, 제조원가 구성은 제조업만', () => {
  const run = load();
  // C26 2025년: 영업이익률 14.03% → 100원당 비용 85.97원, 인건비 8.91원, 연구개발비 8.74원
  // 제조원가 C26 2025년(백만원): 재료비 133,555,210 · 노무비 26,897,947 · 경비 146,268,198 · 감가상각비 51,624,016 ÷ 당기총제조비용 306,721,356
  const ss = run(`costNote({id:'ss',ecos:'C26'})`);
  assert.match(ss, /매출 100원당 비용 86\.0원 · 그중 인건비 8\.9원 · 연구개발비 8\.7원/);
  assert.match(ss, /만드는 데 100원이 들면 재료비 43\.5원, 노무비 8\.8원, 경비 47\.7원\(그중 감가상각비 16\.8원\)이에요/);
  assert.doesNotMatch(ss, /%/);
  // J63 2025년: 영업이익률 13.37% → 86.63원. 정보서비스업은 제조원가 구성을 보이지 않는다.
  const nv = run(`costNote({id:'nv',ecos:'J63'})`);
  assert.match(nv, /매출 100원당 비용 86\.6원/);
  assert.doesNotMatch(nv, /재료비/);
  assert.equal(run(`costNote({id:'demo',demo:true,ecos:'C26'})`), '');
  assert.equal(run(`costNote({id:'x1',custom:true})`), '');
});

test('분위수는 표에 있는 업종만 쓰고 상위 업종으로 바꾸지 않는다', () => {
  const run = load();
  same(run(`quantileOf('C26',2025,'opm')`), [-6.8, 3.1, 8.4]);
  assert.equal(run(`quantileOf('C262',2025,'opm')`), null);
  same(run(`quantileOf('J63',2025,'opm')`), [-51, -1.8, 10.6]);
  // 경계값은 위쪽 구간에 넣는다.
  const at = v => run(`quartileText(${v},[-6.8,3.1,8.4])`);
  assert.equal(at(8.4), '위쪽 25%에 들어요');
  assert.equal(at(8.39), '가운데 값보다 높고 위쪽 25%보다는 낮아요');
  assert.equal(at(3.1), '가운데 값보다 높고 위쪽 25%보다는 낮아요');
  assert.equal(at(3.09), '가운데 값보다 낮고 아래쪽 25%보다는 높아요');
  assert.equal(at(-6.8), '가운데 값보다 낮고 아래쪽 25%보다는 높아요');
  assert.equal(at(-6.81), '아래쪽 25%에 들어요');
  assert.equal(at('NaN'), '');
  const bad = load({ ecos: { quantiles: { X: { 2099: { opm: [5, 1, 9], npm: [1, null, 2], sales: [1, 2] } } } } });
  assert.equal(bad(`quantileOf('X',2099,'opm')`), null);
  assert.equal(bad(`quantileOf('X',2099,'npm')`), null);
  assert.equal(bad(`quantileOf('X',2099,'sales')`), null);
});

test('ECOS 자료가 없으면 참고 문구를 모두 비운다', () => {
  for (const data of [{}, { ecos: { status: 'needs-key' } }, { ecos: { macro: { series: {} } } }]) {
    const run = load(data);
    for (const f of ['rateNote()', 'rateRef()', 'cpiNote()', 'gdpNote()', 'fxNote(2026)', `costNote({id:'ss',ecos:'C26'})`]) assert.equal(run(f), '', f);
  }
});

test('삼성전자 물가·급여 가정은 기획서 기재값과 같다', () => {
  const run = load();
  const plan = run('FINOTE_DATA.plan');
  const S = require('../dist/simple/samsung.js');
  assert.equal(S.basis.year + 1, 2027);
  assert.equal(S.inflation, plan.inflationOutlook.cpi['2027']);
  assert.equal(plan.inflationOutlook.announced, '2026-11-26');
  assert.match(S.sources.inflation, /2026-11-26/);
  assert.equal(S.wage, plan.wageDefault.value);
  assert.equal(plan.wageDefault.year, 2027);
});
