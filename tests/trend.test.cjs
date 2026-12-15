// S2 추세 모드 검산(docs/s2-trend-mode.md 8장). 기대값은 손으로 세운 식으로 따로 계산한다.
// 실행: node --test tests/trend.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const T = require('../trend/src/model.js');
const DATA = require('../trend/src/data.js');

const near = (actual, expected, label, tol) => assert.ok(Math.abs(actual - expected) <= (tol || 1e-6) * Math.max(1, Math.abs(expected)), `${label || ''} ${actual} ≠ ${expected}`);
const med4 = (a) => { const s = a.slice().sort((x, y) => x - y); return (s[1] + s[2]) / 2; };
const state = (id, per) => { const s = T.newState(id, '2026-12-15'); if (per) s.multiples.per = per; return s; };
const ROWS = Object.fromEntries(DATA.companies.map((c) => [c.id, c.rows]));

/** 손계산: 최근 4년 중간값으로 이어 간 내년 실적. */
function hand(id, per) {
  const r = ROWS[id];
  const c = DATA.companies.find((x) => x.id === id);
  const yoy = [1, 2, 3, 4].map((i) => (r[i][1] / r[i - 1][1] - 1) * 100);
  const opm = [1, 2, 3, 4].map((i) => (r[i][2] / r[i][1]) * 100);
  const g = med4(yoy);
  const m = med4(opm);
  const sales = r[4][1] * (1 + g / 100);
  const op = (sales * m) / 100;
  const eps = c.eps * (op / r[4][2]);
  return { g, m, sales, op, eps, won: per ? Math.round(eps * per) : null };
}

test('자료: 기존 앱(dist/finance.js)의 3사 실적·EPS와 같다', () => {
  const ctx = {};
  vm.runInNewContext(readFileSync(join(__dirname, '..', 'dist', 'finance.js'), 'utf8') + ';this.__c=JSON.stringify(companies);', ctx);
  assert.equal(DATA.companies.length, 3);
  for (const c of JSON.parse(ctx.__c)) {
    const d = DATA.companies.find((x) => x.id === c.id);
    assert.deepEqual(d.rows, c.rows, c.name);
    assert.equal(d.eps, c.eps);
    assert.deepEqual(d.sources, c.sources);
  }
  assert.deepEqual(Object.keys(DATA.ecos.industries).sort(), ['C26', 'C262', 'J63']);
  assert.deepEqual(Object.keys(DATA.kosis.sectors).sort(), ['IT 서비스', '전기·전자']);
  assert.doesNotMatch(JSON.stringify(DATA), /crtfc_key|apiKey|serviceKey/i, '키 문자열이 없어야 함');
});

test('U1 가상 A사 기본 추세: 최근 4번 중간값 → S1 계산', () => {
  const ctx = T.context(state('a'));
  const base = Object.fromEntries(ctx.items.map((it) => [it.key, it.base]));
  // 식품 가격 최근 4번 4.0, 2.5, −1.0, 2.0 → 2.25 / 판매량 1, −2, 3, −6 → −0.5 / 음료 가격 0, 2, −0.5, 1.5 → 0.75 / 판매량 −2, 5, 7, −4 → 1.5
  assert.deepEqual(base, { 'food.price': 2.25, 'food.volume': -0.5, 'beverage.price': 0.75, 'beverage.volume': 1.5 });
  const a = T.analyze(state('a'));
  const food = 600 * 1.0225 * 0.995;
  const bev = 400 * 1.0075 * 1.015;
  const contrib = food - 600 * 0.6 * 0.995 + bev - 400 * 0.6 * 1.015;
  near(a.cur.sales, 1019.4775, '매출');
  near(a.cur.op, contrib - 270, '영업이익');
  near(a.cur.op, 147.6775, '영업이익 손계산');
  near(a.cur.eps, (147.6775 - 5) * 0.8 * 1e8 / 1e7, 'EPS');
  assert.equal(a.cur.perWon, 17121);
  assert.equal(a.cur.evWon, 16414); // (217.6775 × 8 − 100) × 1억 ÷ 1,000만 = 16,414.2
  assert.equal(a.complete, true);
});

test('U2·U3·U4 실제 기업 기본 추세(PER 10배)', () => {
  const expect = { ss: [9.486215, 11.973352, 3652525.14, 437329.70, 6624.98, 66250], sk: [25.269885, 25.356091, 1216955.28, 308572.29, 40556.14, 405561], nv: [14.864101, 17.109653, 138239.03, 23652.22, 13934.44, 139344] };
  for (const id of ['ss', 'sk', 'nv']) {
    const h = hand(id, 10);
    const a = T.analyze(state(id, 10));
    const [g, m, sales, op, eps, won] = expect[id];
    near(h.g, g, `${id} 증가율 손계산`, 1e-7);
    near(h.m, m, `${id} 이익률 손계산`, 1e-7);
    near(a.cur.growth, h.g, `${id} 증가율`);
    near(a.cur.margin, h.m, `${id} 이익률`);
    // 표의 값은 소수 둘째 자리 반올림 → 0.005 이내
    assert.ok(Math.abs(a.cur.sales - sales) <= 0.005, `${id} 매출 ${a.cur.sales}`);
    assert.ok(Math.abs(a.cur.op - op) <= 0.005, `${id} 영업이익 ${a.cur.op}`);
    assert.ok(Math.abs(a.cur.eps - eps) <= 0.005, `${id} EPS ${a.cur.eps}`);
    near(a.cur.sales, h.sales, `${id} 매출 손계산`);
    near(a.cur.op, h.op, `${id} 영업이익 손계산`);
    near(a.cur.eps, h.eps, `${id} EPS 손계산`);
    assert.equal(a.cur.perWon, won, `${id} 주당가치`);
    assert.equal(a.cur.perWon, h.won);
    assert.equal(a.base.perWon, a.cur.perWon, '바꾼 항목이 없으면 기본 = 내 시나리오');
    assert.equal(a.changedCount, 0);
    assert.equal(a.cur.evWon, null);
    assert.match(a.cur.held.ev, /EV\/EBITDA/);
  }
  // SK하이닉스: 기본 추세 영업이익은 2025년보다 34.6% 적다(이익률이 4년 중간값으로 돌아감).
  const sk = T.analyze(state('sk', 10));
  near(sk.cur.op / ROWS.sk[4][2] - 1, -0.346, 'SK 영업이익 변화', 2e-3);
});

test('U5 이익 성격(문서 06 5장 임시 기준)', () => {
  const ss = T.character(ROWS.ss);
  const sk = T.character(ROWS.sk);
  const nv = T.character(ROWS.nv);
  assert.equal(ss.kind, 'cyclical');
  near(ss.range, 18.4667 - 2.5361, '삼성 범위', 1e-4);
  assert.equal(sk.kind, 'cyclical');
  assert.deepEqual(sk.losses, [2023]);
  assert.equal(nv.kind, 'stable');
  assert.ok(nv.range < 5);
  // 5~10%p는 출렁임 주의
  const mid = [[2021, 100, 10, 5], [2022, 100, 12, 5], [2023, 100, 17, 5], [2024, 100, 15, 5], [2025, 100, 14, 5]];
  assert.equal(T.character(mid).kind, 'watch');
});

test('U6 삼성전자 매출 +5%(직접)·이익률 2025년 값(고르기), PER 12배', () => {
  const s = state('ss', 12);
  const ctx = T.context(s);
  s.changes.growth = T.makeChange(ctx, 'growth', 'mine', 5, null, '스마트폰 수요 둔화(가상 이유)');
  s.changes.margin = T.makeChange(ctx, 'margin', 'case', null, '2025', '');
  const r = ROWS.ss[4];
  near(s.changes.margin.value, (r[2] / r[1]) * 100, '고른 이익률');
  const a = T.analyze(s);
  near(a.cur.sales, r[1] * 1.05, '매출');
  near(a.cur.op, r[2] * 1.05, '영업이익 = 2025년 × 1.05');
  near(a.cur.eps, 6605 * 1.05, 'EPS');
  assert.equal(a.cur.perWon, 83223); // 6,935.25 × 12 = 83,223
  assert.equal(a.base.perWon, 79500); // 6,624.98 × 12 = 79,499.8
  // 효과: 그 항목만 기본 추세로 되돌린 주당가치와의 차이(반올림한 주당가치끼리)
  const h = hand('ss');
  const onlyMargin = Math.round(6605 * ((r[1] * (1 + h.g / 100) * (r[2] / r[1])) / r[2]) * 12);
  const onlyGrowth = Math.round(6605 * ((r[1] * 1.05 * h.m) / 100 / r[2]) * 12);
  const eff = Object.fromEntries(a.eff.rows.map((x) => [x.key, x.effect]));
  assert.equal(a.eff.metric, 'per');
  assert.equal(eff.growth, 83223 - onlyMargin);
  assert.equal(eff.margin, 83223 - onlyGrowth);
  assert.equal(a.eff.total, 83223 - 79500);
  assert.notEqual(a.eff.sum, a.eff.total);
  assert.equal(a.eff.mismatch, true);
  assert.match(a.eff.message, /효과의 합이 전체 변화와 달라요/);
  // 근거: 직접 넣은 값은 이유 글, 고른 값은 연도
  const g = a.assumptions.find((x) => x.key === 'growth');
  const m = a.assumptions.find((x) => x.key === 'margin');
  assert.equal(g.tag, 'mine');
  assert.match(g.basis, /스마트폰/);
  assert.match(m.basis, /2025년 실제 값/);
  assert.equal(a.cells[2].filled, true);
});

test('U6 보조: 직접 넣은 값에 이유가 없으면 ③칸이 빈 칸', () => {
  const s = state('nv', 15);
  s.changes.growth = T.makeChange(T.context(s), 'growth', 'mine', 20, null, '');
  const a = T.analyze(s);
  assert.equal(a.cells[2].filled, false);
  assert.deepEqual(a.empty, ['③']);
  s.changes.growth.reason = '커머스 거래액 증가(가상 이유)';
  assert.equal(T.analyze(s).complete, true);
});

test('U7 사업 나누기: 넣은 사업은 따로, 나머지는 회사 흐름', () => {
  const s = state('ss', 10);
  s.segments = [{ id: 's1', name: '가상 부문', sales: '1,000,000' }];
  const ctx = T.context(s);
  assert.deepEqual(ctx.items.map((it) => it.key), ['seg:s1', 'growth', 'margin']);
  assert.match(ctx.items[1].label, /나머지/);
  s.changes['seg:s1'] = T.makeChange(ctx, 'seg:s1', 'mine', 20, null, '가상');
  const a = T.analyze(s);
  const h = hand('ss');
  near(a.cur.sales, 1200000 + (3336059.38 - 1000000) * (1 + h.g / 100), '매출');
  near(a.cur.sales, 3757662.99, '매출 손계산', 1e-9);
  near(a.cur.op, (a.cur.sales * h.m) / 100, '영업이익');
  // 사업을 다 채운 경우(나머지 0)에는 나머지 항목이 없다.
  s.segments = [{ id: 's1', name: 'A', sales: '3000000' }, { id: 's2', name: 'B', sales: '336059.38' }];
  assert.deepEqual(T.context(s).items.map((it) => it.key), ['seg:s1', 'seg:s2', 'margin']);
});

test('U8 사업 매출 합이 회사 매출보다 크거나 빈칸이면 회사 전체로 계산', () => {
  const s = state('ss', 10);
  s.segments = [{ id: 's1', name: '큰 부문', sales: '4000000' }];
  let ctx = T.context(s);
  assert.equal(ctx.segInfo.ok, false);
  assert.match(ctx.segInfo.errors.total, /회사 전체 매출/);
  assert.deepEqual(ctx.items.map((it) => it.key), ['growth', 'margin']);
  assert.equal(T.analyze(s).cur.perWon, hand('ss', 10).won);
  s.segments = [{ id: 's1', name: '', sales: '100' }, { id: 's2', name: 'B', sales: 'abc' }, { id: 's3', name: 'C', sales: '-1' }];
  ctx = T.context(s);
  assert.deepEqual(Object.keys(ctx.segInfo.errors).sort(), ['s1.name', 's2.sales', 's3.sales']);
});

test('U9 업종 값 고르기(한국은행 C262 최근 4년 중간값)', () => {
  const s = state('sk', 10);
  const ctx = T.context(s);
  const m = T.makeChange(ctx, 'margin', 'industry');
  const g = T.makeChange(ctx, 'growth', 'industry');
  near(m.value, med4([8.32, -0.6, 11.26, 19.09]), '이익률');
  near(m.value, 9.79, '이익률 9.79');
  near(g.value, med4([3.06, -11.26, 20.01, 16.11]), '증가율');
  s.changes.margin = m;
  const a = T.analyze(s);
  assert.match(a.assumptions.find((x) => x.key === 'margin').basis, /한국은행 반도체 및 전자부품/);
  assert.equal(a.cells[2].filled, true);
});

test('U10 허용 범위 밖 값은 적용하지 않음, ± 버튼은 범위 끝에서 멈춤', () => {
  const ss = T.context(state('ss'));
  const a = T.context(state('a'));
  assert.equal(T.makeChange(ss, 'growth', 'mine', 201), null);
  assert.equal(T.makeChange(ss, 'growth', 'mine', -91), null);
  assert.equal(T.makeChange(ss, 'margin', 'mine', -51), null);
  assert.equal(T.makeChange(ss, 'margin', 'mine', 81), null);
  assert.equal(T.makeChange(a, 'food.price', 'mine', 51), null);
  assert.ok(T.makeChange(a, 'food.price', 'mine', 50));
  assert.equal(T.makeChange(ss, 'growth', 'case', null, '2019'), null, '없는 연도');
  assert.equal(T.nudge(ss, 'margin', 79.5, 1), 80);
  assert.equal(T.nudge(a, 'food.price', 2.25, 0.5), 2.75);
  assert.equal(T.nudge(a, 'food.price', -49.8, -0.5), -50);
});

test('U11 저장: 내보내기 → 불러오기 후 같은 결과, 고른 값은 내장 자료로 다시 정함, 손상 파일은 거부', () => {
  const s = state('sk', 12);
  const ctx = T.context(s);
  s.changes.margin = T.makeChange(ctx, 'margin', 'case', null, '2024', '사이클 중반(가상 이유)');
  s.changes.growth = T.makeChange(ctx, 'growth', 'mine', 10, null, '가상 이유');
  s.memo = '가상 메모';
  s.next = ['직접 쓴 숫자', null];
  const text = T.serialize(s, '2026-12-15');
  const back = T.parseState(text);
  assert.equal(back.ok, true, back.error);
  assert.deepEqual(T.analyze(back.state).cells, T.analyze(s).cells);
  // 고른 연도의 숫자를 고친 파일 → 내장 자료 값
  const obj = JSON.parse(text);
  obj.changes.margin.value = 99;
  const fixed = T.parseState(JSON.stringify(obj));
  assert.equal(fixed.ok, true);
  near(fixed.state.changes.margin.value, (ROWS.sk[3][2] / ROWS.sk[3][1]) * 100, '2024년 이익률');
  // 업종 PER은 최신 값과 같을 때만 ‘업종’ 출처 유지
  obj.changes.margin.value = 35;
  obj.multiples = { per: 9.33, perSrc: 'sector', ev: null, evSrc: null };
  assert.equal(T.parseState(JSON.stringify(obj)).state.multiples.perSrc, 'sector');
  obj.multiples.per = 9.5;
  assert.equal(T.parseState(JSON.stringify(obj)).state.multiples.perSrc, 'mine');
  // 거부: 다른 형식·버전·기업·범위·실제 기업의 EV 배수
  const bad = [
    '', '{', JSON.stringify({ format: 'finote-simple', version: 1 }),
    JSON.stringify({ ...obj, version: 2 }), JSON.stringify({ ...obj, company: 'xx' }),
    JSON.stringify({ ...obj, changes: { growth: { value: 500, src: 'mine' } } }),
    JSON.stringify({ ...obj, changes: { nope: { value: 1, src: 'mine' } } }),
    JSON.stringify({ ...obj, multiples: { per: 10, ev: 8 } }),
    JSON.stringify({ ...obj, segments: [{ id: 'bad id', name: 'x', sales: '1' }] }),
  ];
  for (const t of bad) {
    const res = T.applyImport(s, t);
    assert.equal(res.ok, false, t.slice(0, 60));
    assert.equal(res.state, s, '지금 상태 유지');
  }
});

test('리포트: 7칸, ⑤ 업종 PER 범위, ⑥ 기준 연도 이익을 지키는 이익률, 바닥글', () => {
  const s = state('sk', 10);
  const a = T.analyze(s);
  assert.equal(a.cells.length, 7);
  assert.equal(a.complete, true);
  const krx = a.ctx.krx;
  assert.equal(krx.sector, '전기·전자');
  assert.deepEqual([krx.range[0], krx.range[1]], [Math.min(...DATA.kosis.sectors['전기·전자'].slice(-12).map((r) => r[1])), Math.max(...DATA.kosis.sectors['전기·전자'].slice(-12).map((r) => r[1]))]);
  assert.equal(a.cross.lo, Math.round(a.cur.eps * krx.range[0]));
  assert.equal(a.cross.hi, Math.round(a.cur.eps * krx.range[1]));
  const need = (ROWS.sk[4][2] / a.cur.sales) * 100;
  assert.ok(a.cells[5].lines.some((l) => l.includes(T.fmtRate(need))), '기준 연도 영업이익을 지키는 이익률');
  assert.ok(a.cells[5].lines.some((l) => /경기를 많이 타는/.test(l)));
  const text = T.reportText(s);
  assert.match(text, /^Finote 추세 모드 리포트 — SK하이닉스\(000660\)/);
  assert.match(text, /규칙 버전: S2-2026-12-15/);
  assert.match(text, /2025년 실적 → 2026년 예상/);
  // 배수를 정하지 않으면 ①⑤⑥이 빈 칸
  const empty = T.analyze(state('nv'));
  assert.deepEqual(empty.empty, ['①', '⑤', '⑥']);
  assert.equal(empty.cur.need.per, '배수를 정해 주세요');
});

test('계산 보류: 예상 매출 0 이하, 예상 영업이익 0 이하', () => {
  const s = state('ss', 10);
  const ctx = T.context(s);
  s.changes.margin = T.makeChange(ctx, 'margin', 'mine', -5, null, '가상');
  const a = T.analyze(s);
  assert.ok(a.cur.eps < 0);
  assert.equal(a.cur.perWon, null);
  assert.match(a.cur.held.per, /이익이 0 이하/);
  s.changes.growth = T.makeChange(ctx, 'growth', 'mine', -90, null, '가상');
  s.changes.margin = T.makeChange(ctx, 'margin', 'mine', 10, null, '가상');
  assert.ok(T.analyze(s).cur.sales > 0);
});

test('단일 HTML: 최신 소스 포함, 외부 파일을 불러오는 태그 없음', () => {
  const file = join(__dirname, '..', 'trend', 'finote-trend.html');
  assert.ok(existsSync(file), 'node trend/build.cjs로 먼저 만들어야 함');
  const html = readFileSync(file, 'utf8');
  for (const [dir, name] of [['trend/src', 'model.js'], ['trend/src', 'app.js'], ['trend/src', 'data.js'], ['trend/src', 'bm.js'], ['trend/src', 'trend.css'], ['simple/src', 'model.js'], ['simple/src', 'style.css']]) {
    assert.ok(html.includes(readFileSync(join(__dirname, '..', dir, name), 'utf8').trim()), `${dir}/${name}가 최신이 아님 — node trend/build.cjs`);
  }
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|<iframe|<img|@import/i);
  assert.doesNotMatch(html, /[^A-Za-z]url\((?!#)/, 'CSS url()은 SVG 안의 #패턴만 허용');
});
