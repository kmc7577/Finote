'use strict';
// 코스피 전체 갱신(scripts/collect-latest.cjs 시장 모드)을 가상 다트 응답으로 검산한다. 실제로 접속하지 않는다.
process.env.DART_API_KEY = 'TESTKEY-not-real';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
const C = require('../scripts/collect-latest.cjs');
const close = (v, x, tol = 1e-6) => assert.ok(Math.abs(v - x) < tol, v + ' != ' + x);

// One fnlttSinglAcntAll list: amounts in 원 as strings, like DART.
function statement(rcept, { sales, op, net, q = 3 }) {
  const won = x => String(Math.round(x * 1e8));
  const row = (id, v) => ({ rcept_no: rcept, sj_div: 'CIS', account_id: id,
    thstrm_amount: won(v / q), thstrm_add_amount: won(v), frmtrm_q_amount: won(v / q * 0.9), frmtrm_add_amount: won(v * 0.9) });
  return [row('ifrs-full_Revenue', sales), row('dart_OperatingIncomeLoss', op), row('ifrs-full_ProfitLoss', net),
    row('ifrs-full_ProfitLossAttributableToOwnersOfParent', net),
    { rcept_no: rcept, sj_div: 'BS', account_id: 'ifrs-full_EquityAttributableToOwnersOfParent', thstrm_amount: won(sales * 2) }];
}

const universe = [
  { id: 'd000001', stock: '000001', name: '가상 연결', fs: 'CFS' },
  { id: 'd000002', stock: '000002', name: '가상 별도', fs: 'OFS' },
  { id: 'd000003', stock: '000003', name: '가상 3월 결산', fs: 'CFS' },
  { id: 'd000004', stock: '000004', name: '가상 미제출', fs: 'CFS' },
  { id: 'd000005', stock: '000005', name: '가상 반기', fs: 'CFS' },
  { id: 'd000006', stock: '000006', name: '가상 연결 없음', fs: 'CFS' },
];
const filing = (stock, report_nm, rcept_no) => ({ corp_code: '9' + stock.padStart(7, '0'), stock_code: stock, corp_cls: 'Y', report_nm, rcept_no, rcept_dt: rcept_no.slice(0, 8) });

// A fake DART: periodic and exchange filings by date, statements by corp/year/report/basis. Every call is logged.
function fakeDart(world) {
  const calls = [];
  global.fetch = async url => {
    const u = new URL(url), p = Object.fromEntries(u.searchParams);
    calls.push({ api: u.pathname.split('/').pop(), ...p });
    let body;
    if (u.pathname.endsWith('list.json')) {
      const rows = (p.pblntf_ty === 'A' ? world.periodic : world.exchange).filter(r => r.rcept_dt >= p.bgn_de && r.rcept_dt <= p.end_de);
      const per = +p.page_count, page = +p.page_no, total = Math.max(1, Math.ceil(rows.length / per));
      body = rows.length ? { status: '000', total_page: total, list: rows.slice((page - 1) * per, page * per) } : { status: '013' };
    } else {
      const s = world.statements[`${p.corp_code}/${p.bsns_year}/${p.reprt_code}/${p.fs_div}`];
      body = typeof s === 'string' ? { status: s, message: '가상 오류' } : s ? { status: '000', list: s } : { status: '013' };
    }
    return { ok: true, json: async () => body };
  };
  return calls;
}

function world1() {
  return {
    periodic: [
      filing('000001', '분기보고서 (2026.09)', '20261114000001'),
      // 더 늦게 낸 정정이라도 더 오래된 기간이면 최신 보고서가 아니다.
      filing('000001', '[기재정정]반기보고서 (2026.06)', '20261210000009'),
      filing('000002', '분기보고서 (2026.09)', '20261114000002'),
      filing('000003', '분기보고서 (2026.06)', '20260814000003'),
      filing('000005', '반기보고서 (2026.06)', '20260814000005'),
      filing('000006', '분기보고서 (2026.09)', '20261114000006'),
      filing('999999', '분기보고서 (2026.09)', '20261114000099'),
    ],
    exchange: [
      filing('000001', '연결재무제표기준영업(잠정)실적(공정공시)', '20261030000100'),
      // 4분기가 끝나기 전 같은 이름의 공시는 월별 판매실적 같은 것이라 알리지 않는다.
      filing('000001', '영업(잠정)실적(공정공시)', '20261201000100'),
      filing('000001', '현금ㆍ현물배당결정', '20261215000101'),
      // 반기보고서(6월 말)가 최신인 회사가 3분기 끝(9월 30일) 뒤에 낸 잠정실적은 알린다.
      filing('000005', '연결재무제표기준영업(잠정)실적(공정공시)', '20261028000105'),
      filing('999999', '영업(잠정)실적(공정공시)', '20261215000199'),
    ],
    statements: {
      '90000001/2026/11014/CFS': statement('20261114000001', { sales: 300, op: 30, net: 21 }),
      '90000002/2026/11014/OFS': statement('20261114000002', { sales: 90, op: 9, net: 6 }),
      '90000002/2026/11014/CFS': statement('20261114000002', { sales: 999, op: 99, net: 66 }),
      '90000005/2026/11012/CFS': statement('20260814000005', { sales: 200, op: 20, net: 14, q: 2 }),
      '90000006/2026/11014/OFS': statement('20261114000006', { sales: 50, op: 5, net: 4 }),
    },
  };
}
const now1 = new Date('2026-12-16T00:30:00Z');
const span = c => (Date.UTC(+c.end_de.slice(0, 4), +c.end_de.slice(4, 6) - 1, +c.end_de.slice(6)) - Date.UTC(+c.bgn_de.slice(0, 4), +c.bgn_de.slice(4, 6) - 1, +c.bgn_de.slice(6))) / 864e5;

test('첫 실행 · 시장 전체 목록에서 고르고, 새 보고서가 있는 회사의 같은 기준 재무제표만 받는다', async () => {
  const calls = fakeDart(world1());
  const m = await C.collectMarket(null, now1, { universe, gap: 0 });
  assert.deepEqual(m.stats, { universe: 6, fetched: 3, kept: 0, notFiled: 1, fiscalYear: 1, basis: 1, failed: 0 });
  assert.deepEqual(Object.keys(m.companies).sort(), ['d000001', 'd000002', 'd000003', 'd000005', 'd000006']);
  const a = m.companies.d000001.latest;
  assert.equal(a.rcept, '20261114000001'); assert.equal(a.quarter, 3); assert.equal(a.fs, 'CFS');
  close(a.cum.sales, 300); close(a.last.sales, 100); close(a.cum.op, 30); close(a.prevCum.sales, 270);
  // 별도 기준 회사는 연결이 있어도 별도만 받는다.
  close(m.companies.d000002.latest.cum.sales, 90);
  assert.equal(m.companies.d000002.latest.fs, 'OFS');
  assert.equal(m.companies.d000005.latest.quarter, 2);
  assert.equal(m.companies.d000003.skip, '결산월이 12월이 아님');
  assert.equal(m.companies.d000006.skip, '연결 재무제표 없음'); assert.equal(m.companies.d000006.latest, undefined);
  // 잠정실적은 정기보고서 뒤, 다음 분기가 끝난 뒤에 낸 것만. 목록 밖 회사와 다른 공시는 뺀다.
  assert.deepEqual(m.companies.d000001.prelim, []);
  assert.deepEqual(m.companies.d000005.prelim.map(p => p.rcept), ['20261028000105']);
  assert.equal(C.nextQuarterEnd('2026-09-30'), '2026-12-31');
  assert.equal(C.nextQuarterEnd('2026-12-31'), '2027-03-31');
  assert.equal(C.nextQuarterEnd('2026-06-30'), '2026-09-30');
  const st = calls.filter(c => c.api === 'fnlttSinglAcntAll.json').map(c => `${c.corp_code}/${c.reprt_code}/${c.fs_div}`);
  assert.deepEqual(st, ['90000001/11014/CFS', '90000002/11014/OFS', '90000005/11012/CFS', '90000006/11014/CFS']);
  const lists = calls.filter(c => c.api === 'list.json');
  assert.ok(lists.every(c => c.corp_cls === 'Y' && !c.corp_code && span(c) <= 89), '회사 없이 89일 이하로만 검색');
  assert.deepEqual(lists.filter(c => c.pblntf_ty === 'A').map(c => [c.bgn_de, c.end_de]), [['20260620', '20260917'], ['20260918', '20261216']]);
  assert.deepEqual(lists.filter(c => c.pblntf_ty === 'I').map(c => [c.bgn_de, c.end_de]), [['20260918', '20261216']]);
});

test('다음 날 · 바뀐 공시가 없으면 재무제표를 다시 받지 않고, 지난 확인일 앞뒤만 본다', async () => {
  fakeDart(world1());
  const first = await C.collectMarket(null, now1, { universe, gap: 0 });
  const calls = fakeDart(world1());
  const m = await C.collectMarket({ market: first }, new Date('2026-12-17T00:30:00Z'), { universe, gap: 0 });
  assert.equal(calls.filter(c => c.api === 'fnlttSinglAcntAll.json').length, 0);
  assert.equal(m.stats.kept, 5); assert.equal(m.stats.fetched, 0);
  assert.deepEqual(m.companies.d000001, first.companies.d000001);
  assert.deepEqual(calls.filter(c => c.pblntf_ty === 'A').map(c => c.bgn_de), ['20261209']);
  assert.deepEqual(calls.filter(c => c.pblntf_ty === 'I').map(c => c.bgn_de), ['20261213']);
});

test('같은 기간 정정공시는 다시 받고, 새 보고서 뒤에 남지 않는 잠정실적 알림은 지운다', async () => {
  fakeDart(world1());
  const first = await C.collectMarket(null, now1, { universe, gap: 0 });
  assert.equal(first.companies.d000005.prelim.length, 1);
  const w = world1();
  w.periodic.push(filing('000001', '[기재정정]분기보고서 (2026.09)', '20261217000005'), filing('000005', '분기보고서 (2026.09)', '20261217000007'));
  w.statements['90000001/2026/11014/CFS'] = statement('20261217000005', { sales: 330, op: 33, net: 23 });
  w.statements['90000005/2026/11014/CFS'] = statement('20261217000007', { sales: 310, op: 31, net: 21 });
  const calls = fakeDart(w);
  const m = await C.collectMarket({ market: first }, new Date('2026-12-17T09:00:00Z'), { universe, gap: 0 });
  assert.deepEqual(calls.filter(c => c.api === 'fnlttSinglAcntAll.json').map(c => c.corp_code), ['90000001', '90000005']);
  assert.equal(m.companies.d000001.latest.rcept, '20261217000005');
  close(m.companies.d000001.latest.cum.sales, 330);
  // 3분기 잠정실적(10월 28일)은 3분기보고서가 나오면 더 새로운 소식이 아니다.
  assert.equal(m.companies.d000005.latest.quarter, 3);
  assert.deepEqual(m.companies.d000005.prelim, []);
});

test('하루 호출 한도(020)에 닿으면 멈추고 남은 회사는 이전 자료에 오래됨 표시', async () => {
  fakeDart(world1());
  const first = await C.collectMarket(null, now1, { universe, gap: 0 });
  const w = world1();
  w.periodic.push(filing('000002', '[기재정정]분기보고서 (2026.09)', '20261217000006'), filing('000005', '분기보고서 (2026.09)', '20261217000007'));
  w.statements['90000002/2026/11014/OFS'] = '020';
  const calls = fakeDart(w);
  const m = await C.collectMarket({ market: first }, new Date('2026-12-17T09:00:00Z'), { universe, gap: 0 });
  assert.deepEqual(calls.filter(c => c.api === 'fnlttSinglAcntAll.json').map(c => c.corp_code), ['90000002']);
  assert.equal(m.companies.d000002.stale, true); assert.equal(m.companies.d000005.stale, true);
  assert.equal(m.companies.d000005.latest.quarter, 2);
  assert.match(m.errors.join(' '), /하루 호출 한도/);
  assert.equal(m.stats.failed, 1);
});

test('다트 상장사 목록이 없으면 시장 모드는 아무것도 하지 않는다', async () => {
  const calls = fakeDart(world1());
  assert.equal(await C.collectMarket(null, now1, { universe: [], gap: 0 }), undefined);
  assert.equal(calls.length, 0);
  // 지금 저장소의 public-data.js에는 다트 목록이 없다.
  assert.ok(Array.isArray(C.kospiUniverse()));
});

test('코스피·종목코드·재무제표 기준이 있는 회사만, 기본 3사는 빼고 대상에 넣는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finote-'));
  const file = path.join(dir, 'public-data.js');
  const row = (code, market, fsDiv) => [code, '회사' + code, market, '', '', null, fsDiv, '20260310000001', [[2024, 1, 1, 1], [2025, 1, 1, 1]]];
  fs.writeFileSync(file, 'var FINOTE_DATA=' + JSON.stringify({ dart: { status: 'ok', companies: [
    row('000100', 'KOSPI', 'CFS'), row('000200', 'KOSDAQ', 'CFS'), row('005930', 'KOSPI', 'CFS'), row('000300', 'KOSPI', ''), row('A00400', 'KOSPI', 'OFS'), row('000500', 'KOSPI', 'OFS'),
  ] } }) + ';');
  assert.deepEqual(C.kospiUniverse(file).map(u => u.id), ['d000100', 'd000500']);
  fs.writeFileSync(file, 'var FINOTE_DATA=' + JSON.stringify({ dart: { status: 'needs-key' } }) + ';');
  assert.deepEqual(C.kospiUniverse(file), []);
});

test('저장 파일 · 시장 회사는 한 줄에 하나, 다시 읽으면 같은 값이고 키가 없다', async () => {
  fakeDart(world1());
  const market = await C.collectMarket(null, now1, { universe, gap: 0 });
  const data = { built: '2026-12-16', source: 'OpenDART', errors: [], companies: { ss: { id: 'ss', latest: null } }, market };
  const text = C.render(data);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finote-'));
  const file = path.join(dir, 'latest-data.js');
  fs.writeFileSync(file, text);
  assert.deepEqual(C.previous(file), JSON.parse(JSON.stringify(data)));
  assert.equal(text.split('\n').filter(l => /^ "d0000\d\d":\{/.test(l)).length, 5);
  assert.ok(!text.includes('TESTKEY'));
  // 앱: 시장 회사도 기본 3사처럼 최신 공시와 2026년 추정을 붙인다.
  const ctx = vm.createContext({});
  for (const f of ['shared/engine.js', 'finance.js', 'estimate.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist', f), 'utf8'), ctx);
  vm.runInContext(text, ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/latest.js'), 'utf8'), ctx);
  ctx.FINOTE_DATA = { ecos: { industries: {}, industryList: [] }, dart: { status: 'ok', year: 2025, extracted: '2026-12-01', companies: [
    ['000001', '가상 연결', 'KOSPI', '', '', 100, 'CFS', '20260310000001', [[2024, 1000, 100, 70], [2025, 1100, 110, 77]]],
    ['000003', '가상 3월 결산', 'KOSPI', '', '', 100, 'CFS', '20260610000001', [[2024, 1000, 100, 70], [2025, 1100, 110, 77]]],
  ] } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/public.js'), 'utf8'), ctx);
  const [a, c3] = vm.runInContext('pubCompanies()', ctx);
  assert.equal(a.estimate.year, 2026); assert.equal(a.estimate.rest, 1);
  close(a.estimate.row[1], 300 + 100); close(a.estimate.row[2], 30 + 10);
  assert.equal(vm.runInContext('FinoteLatest.summary(pubCompanies()[0]).period', ctx), '2026년 1~3분기');
  assert.equal(c3.estimate, undefined);
  assert.equal(vm.runInContext('FinoteLatest.summary(pubCompanies()[1])', ctx), null);
});
