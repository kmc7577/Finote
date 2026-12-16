// S1 간단 모드 인수 테스트(docs/s1-simple-mode.md 9장). 가상 데이터만 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const S = require('../dist/simple/model.js');

const A = S.virtualCompany();
const MULT = { per: 15, ev: 8 };
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label || ''} ${actual} ≠ ${expected}`);
const applied = (pct, dir) => ({ dir: dir || (pct > 0 ? 'up' : 'down'), pct, src: 'mine' });
const answersOf = (spec) => {
  const out = {};
  for (const [seg, item, pct] of spec) {
    out[seg] = out[seg] || {};
    out[seg][item] = applied(pct);
  }
  return out;
};
const T1 = answersOf([['food', 'price', 2]]);
const T2 = answersOf([['food', 'price', 2], ['beverage', 'volume', 5]]);
const T3 = answersOf([['food', 'price', 2], ['beverage', 'volume', 5], ['food', 'volume', -5]]);
const B_INPUT = {
  name: 'B사', year: '2025',
  segments: [{ id: 's1', name: '본업', sales: '500', v: '', casesPrice: '', casesVolume: '' }],
  cogs: '300', sga: '150', da: '20', pretax: '45', taxExpense: '9', taxRate: '', controllingNI: '',
  issued: '5000000', treasury: '0', netDebt: '-50', price: '',
};

test('T0 답이 없으면 기준 실적 그대로', () => {
  const r = S.compute(A, {}, MULT);
  near(r.op, 130, 'OP');
  near(r.eps, 1000, 'EPS');
  near(r.ebitda, 200, 'EBITDA');
  near(r.ni, 100, 'NI');
  assert.equal(r.perWon, 15000);
  assert.equal(r.evWon, 15000);
});

test('T1 식품 가격 +2.0%', () => {
  const r = S.compute(A, T1, MULT);
  near(r.op, 142, 'OP');
  assert.equal(r.perWon, 16440);
  assert.equal(r.evWon, 15960);
});

test('T2 T1 + 음료 판매량 +5.0%', () => {
  const r = S.compute(A, T2, MULT);
  near(r.op, 150, 'OP');
  near(r.eps, 1160, 'EPS');
  near(r.ebitda, 220, 'EBITDA');
  assert.equal(r.perWon, 17400);
  assert.equal(r.evWon, 16600);
});

test('T3 T2 + 식품 판매량 −5.0%', () => {
  const r = S.compute(A, T3, MULT);
  near(r.op, 137.4, 'OP');
  assert.equal(r.perWon, 15888);
  assert.equal(r.evWon, 15592);
});

test('T4 식품 판매량 −5.0%, 식품 가격 ‘오를 것 같아요’ → 중앙값 2.25% 자동 적용', () => {
  const food = A.segments[0];
  const price = S.chooseDirection('up', food.cases.price, 'price');
  assert.deepEqual(price, { dir: 'up', pct: 2.25, src: 'rule' });
  const answers = { food: { price, volume: applied(-5) } };
  const r = S.compute(A, answers, MULT);
  near(r.op - 130, 0.825, 'OP 변화');
  assert.equal(r.perWon, 15099);
  assert.equal(r.evWon, 15066);
});

test('T5 T4에서 가격을 2.00% / 2.50%로 바꾸면', () => {
  const food = A.segments[0];
  const rule = S.chooseDirection('up', food.cases.price, 'price');
  const down = S.setMine(rule, 2); // 직접 입력 2.00
  const up = S.setMine(rule, 2.5); // 직접 입력 2.50
  assert.equal(down.pct, 2);
  assert.equal(up.pct, 2.5);
  assert.equal(down.src, 'mine');
  for (const [price, per, ev] of [[down, 14928, 14952], [up, 15270, 15180]]) {
    const r = S.compute(A, { food: { price, volume: applied(-5) } }, MULT);
    assert.equal(r.perWon, per);
    assert.equal(r.evWon, ev);
  }
  // ±0.5%p 버튼과 직접 입력도 같은 결과
  const viaButton = S.nudge(S.nudge(rule, 0.5), -0.5);
  assert.equal(viaButton.pct, 2.25);
  assert.equal(S.setMine(rule, 2.5).pct, 2.5);
  assert.equal(S.setMine(rule, 50.5), null, '허용 범위 밖은 거부');
  assert.equal(S.nudge({ dir: 'up', pct: 50, src: 'mine' }, 0.5).pct, 50, '상한에서 멈춤');
});

test('T6 방향 → 숫자 규칙', () => {
  const [food, bev] = A.segments;
  const fp = S.suggest(food.cases.price, 'up', 'price');
  assert.equal(fp.status, 'auto');
  assert.equal(fp.value, 2.25);
  assert.equal(fp.matched.length, 4);
  assert.match(fp.text, /지난 5번 중 4번 올랐고 그때 상승률 중앙값은 2\.25%였어요\. 이번 계산에 이만큼 적용했어요\./);

  const fpDown = S.suggest(food.cases.price, 'down', 'price');
  assert.equal(fpDown.status, 'pick');
  assert.deepEqual(fpDown.matched, [-1]);
  const pending = S.chooseDirection('down', food.cases.price, 'price');
  assert.deepEqual(pending, { dir: 'down', pct: null, src: null }, '1건이면 자동 반영하지 않음');
  assert.equal(S.appliedPct(pending), 0);
  assert.equal(S.answerStatus(pending), 'pending');
  const picked = S.pickCase(pending, -1);
  assert.equal(picked.pct, -1);
  assert.equal(S.answerTag(picked), 'mine');

  const fv = S.chooseDirection('down', food.cases.volume, 'volume');
  assert.equal(fv.pct, -5);
  const bv = S.chooseDirection('up', bev.cases.volume, 'volume');
  assert.equal(bv.pct, 5);
  const bp = S.suggest(bev.cases.price, 'up', 'price');
  assert.equal(bp.value, 1.5);
  assert.deepEqual(bp.matched, [1, 2, 1.5], '0.0은 제외');
  assert.match(bp.text, /지난 5번 중 3번 올랐고/);

  // 반대 방향 중앙값을 부호만 바꿔 쓰지 않는다: 음료 가격 내림은 1건(−0.5)뿐이라 보류
  assert.equal(S.suggest(bev.cases.price, 'down', 'price').status, 'pick');
  const none = S.suggest([], 'up', 'price');
  assert.equal(none.status, 'none');
  assert.equal(none.text, '근거가 될 과거 사례가 없어요.');
  // 비슷함 = 0%, 유보·미응답도 계산은 0%이지만 상태는 따로
  assert.deepEqual(S.chooseDirection('same', [], 'price'), { dir: 'same', pct: 0, src: 'rule' });
  assert.equal(S.answerStatus(S.chooseDirection('unsure', [], 'price')), 'unsure');
  assert.equal(S.answerStatus(undefined), 'none');
  assert.equal(S.describeAnswer(food, 'price', undefined).thought, '기준 실적 유지(미응답)');
  assert.equal(S.describeAnswer(food, 'price', S.chooseDirection('unsure', [], 'price')).thought, '판단 유보');
});

test('T7 손익분기 문장', () => {
  const be1 = S.breakEven(A, answersOf([['food', 'volume', -5]]));
  assert.equal(be1.length, 1);
  assert.match(be1[0].text, /가격을 2\.11%보다 많이 올려야 이 사업 이익이 유지돼요/);
  const be2 = S.breakEven(A, answersOf([['food', 'price', 2]]));
  assert.match(be2[0].text, /판매량이 4\.76%보다 많이 줄면 이 사업 이익이 지금보다 줄어요/);
  near(be2[0].threshold, 0.02 / 0.42);
  // 공헌이익률이 0 이하면 생략
  const thin = { ...A, segments: A.segments.map((s) => ({ ...s, v: 1 })) };
  assert.equal(S.breakEven(thin, answersOf([['food', 'price', 2]])).length, 0);
});

test('T8 T2의 답별 효과: 합 = 전체 변화', () => {
  const e = S.effects(A, T2, MULT);
  assert.equal(e.metric, 'per');
  const by = Object.fromEntries(e.rows.map((r) => [`${r.segId}.${r.item}`, S.roundWon(r.effect)]));
  assert.deepEqual(by, { 'food.price': 1440, 'beverage.volume': 960 });
  assert.equal(S.roundWon(e.sum), 2400);
  assert.equal(S.roundWon(e.total), 2400);
  assert.equal(e.mismatch, false);
  assert.equal(e.message, '');
});

test('T9 T3의 답별 효과: 합 ≠ 전체 변화면 안내', () => {
  const e = S.effects(A, T3, MULT);
  const by = Object.fromEntries(e.rows.map((r) => [`${r.segId}.${r.item}`, S.roundWon(r.effect)]));
  assert.deepEqual(by, { 'food.price': 1368, 'food.volume': -1512, 'beverage.volume': 960 });
  assert.equal(S.roundWon(e.sum), 816);
  assert.equal(S.roundWon(e.total), 888);
  assert.equal(e.mismatch, true);
  assert.equal(e.message, '답끼리 서로 영향을 줘서 합이 전체 변화와 달라요');
});

test('T10 직접 입력 B사', () => {
  const built = S.buildCompany(B_INPUT);
  assert.deepEqual(built.errors, {});
  const c = built.company;
  near(c.segments[0].v, 0.6, '변동비율');
  assert.equal(c.segments[0].vTag, 'rule');
  near(c.nonOp, -5, '영업외손익');
  near(c.tax, 0.2, '세율');
  assert.equal(c.attrib, 1);
  assert.equal(c.shares, 5000000);
  const r = S.compute(c, {}, { per: 10, ev: 6 });
  near(r.op, 50, 'OP');
  near(r.eps, 720, 'EPS');
  assert.equal(r.perWon, 7200);
  assert.equal(r.evWon, 9400);
  // 배수를 넣기 전에는 EPS·EBITDA까지만
  const noMult = S.compute(c, {}, { per: null, ev: null });
  near(noMult.eps, 720);
  near(noMult.ebitda, 70);
  assert.equal(noMult.perWon, null);
  assert.equal(noMult.need.per, '배수를 정해 주세요');
  assert.equal(noMult.need.ev, '배수를 정해 주세요');
  // 직접 입력 회사의 새 상태에는 배수 기본값이 없다
  const st = S.newState('direct', '2026-12-15');
  assert.equal(st.multiples.per, null);
  assert.equal(st.multiples.ev, null);
});

test('T10 보조: 세율·귀속비율·입력 오류', () => {
  // 세전 0 이하 → 세율 직접 입력 요구, 없으면 순이익부터 보류
  const loss = S.buildCompany({ ...B_INPUT, pretax: '-10', taxExpense: '1' });
  assert.ok(loss.company);
  assert.equal(loss.derived.taxNeeded, true);
  assert.equal(loss.company.tax, null);
  const r = S.compute(loss.company, {}, { per: 10, ev: 6 });
  assert.equal(r.ni, null);
  assert.match(r.held.per, /세율이 정해지지 않아/);
  assert.equal(r.evWon, 9400, 'EV/EBITDA는 순이익과 무관하게 계산');
  // 세율 50% 초과도 직접 입력 요구
  assert.equal(S.buildCompany({ ...B_INPUT, taxExpense: '30' }).derived.taxNeeded, true);
  // 직접 넣은 세율은 ‘내 가정’
  const manual = S.buildCompany({ ...B_INPUT, pretax: '-10', taxExpense: '1', taxRate: '22' });
  near(manual.company.tax, 0.22);
  assert.equal(manual.company.tags.tax, 'mine');
  // 지배 순이익 → 귀속비율
  const ctrl = S.buildCompany({ ...B_INPUT, controllingNI: '27' });
  near(ctrl.company.attrib, 27 / 36);
  near(S.compute(ctrl.company, {}, { per: 10, ev: 6 }).eps, 540);
  // 자기주식은 주식 수에서 뺀다
  assert.equal(S.buildCompany({ ...B_INPUT, treasury: '1000000' }).company.shares, 4000000);
  // 사업별 변동비율 수정
  const custom = S.buildCompany({ ...B_INPUT, segments: [{ ...B_INPUT.segments[0], v: '55' }] });
  near(custom.company.segments[0].v, 0.55);
  assert.equal(custom.company.segments[0].vTag, 'mine');
  near(custom.company.fixed,175);
  near(S.compute(custom.company,{},{}).op,50);
  near(S.compute(custom.company,answersOf([['s1','volume',10]]),{}).op,72.5);
  near(S.compute(S.buildCompany(B_INPUT).company,answersOf([['s1','volume',10]]),{}).op,70);
  assert.ok(!S.buildCompany({...B_INPUT,segments:[{...B_INPUT.segments[0],v:'99'}]}).company);
  // 순현금 −50억은 EV 가치를 키운다. 빼기 기호(−)와 쉼표도 읽는다
  const typed = S.buildCompany({ ...B_INPUT, netDebt: '−50', issued: '5,000,000' });
  assert.equal(typed.company.netDebt, -50);
  assert.equal(typed.company.shares, 5000000);
  // 막는 오류
  const bad = S.buildCompany({ ...B_INPUT, name: '', cogs: 'abc', treasury: '6000000', segments: [] });
  assert.equal(bad.company, null);
  for (const key of ['name', 'cogs', 'treasury', 'segments']) assert.ok(bad.errors[key], key);
  // 과거 사례 입력
  const cases = S.buildCompany({ ...B_INPUT, segments: [{ ...B_INPUT.segments[0], casesPrice: '1.5, 4, −1, 2', casesVolume: '-5 1 -2' }] });
  assert.deepEqual(cases.company.segments[0].cases, { price: [1.5, 4, -1, 2], volume: [-5, 1, -2] });
  assert.ok(S.buildCompany({ ...B_INPUT, segments: [{ ...B_INPUT.segments[0], casesPrice: '1,2,3,4,5,6' }] }).errors['seg0.casesPrice']);
});

test('T11 계산 보류', () => {
  // 식품·음료 판매량 −50% → 영업이익 −70억, 순이익 0 이하 → PER 보류, EBITDA 0 → EV/EBITDA 보류
  const crash = S.compute(A, answersOf([['food', 'volume', -50], ['beverage', 'volume', -50]]), MULT);
  near(crash.op, -70);
  assert.ok(crash.ni <= 0);
  assert.equal(crash.perWon, null);
  assert.equal(crash.held.per, '이익이 0 이하라 PER로 계산하지 않아요');
  near(crash.ebitda, 0);
  assert.equal(crash.evWon, null);
  assert.match(crash.held.ev, /EBITDA가 0 이하/);
  // 순이익은 0 이하지만 EBITDA는 양수 → PER만 보류
  const perOnly = S.compute({ ...A, nonOp: -200 }, {}, MULT);
  assert.equal(perOnly.perWon, null);
  assert.equal(perOnly.evWon, 15000);
  // EBITDA × 배수 − 순차입금 ≤ 0 → EV/EBITDA 보류
  const debt = S.compute({ ...A, netDebt: 1600 }, {}, MULT);
  assert.equal(debt.evWon, null);
  assert.match(debt.held.ev, /순차입금을 빼면 0 이하/);
  assert.equal(debt.perWon, 15000);
  // 매출 합 0 이하 → 전체 보류
  const zero = S.compute({ ...A, segments: A.segments.map((s) => ({ ...s, sales: 0 })) }, {}, MULT);
  assert.ok(zero.held.all);
  assert.equal(zero.op, null);
  assert.equal(zero.perWon, null);
});

test('T12 저장: 내보내기 → 불러오기 후 같은 결과, 손상 파일은 거부하고 기존 상태 유지', () => {
  const state = S.newState('virtual', '2026-12-15');
  const food = A.segments[0];
  state.answers = {
    food: { price: S.chooseDirection('up', food.cases.price, 'price'), volume: S.setMine(S.chooseDirection('down', food.cases.volume, 'volume'), -5) },
    beverage: { price: S.chooseDirection('unsure', [], 'price'), volume: S.chooseDirection('up', A.segments[1].cases.volume, 'volume') },
  };
  state.multiples = { per: 14.5, ev: 8, perSrc: 'mine', evSrc: 'example' };
  state.memo = '가격 인상이 판매량을 얼마나 줄일지가 핵심';
  state.memoSig = S.assumptionSig(state);
  state.next = ['식품 판매가격', null];
  const before = S.analyze(state);
  const text = S.serialize(state, '2026-12-16');
  const json = JSON.parse(text);
  assert.equal(json.rules, 'S1-2026-12-15');
  assert.equal(json.applied.food.price.appliedPct, 2.25);
  assert.match(json.applied.food.price.basis, /중앙값은 2\.25%/);

  const loaded = S.applyImport(S.newState('direct', '2026-12-15'), text);
  assert.equal(loaded.ok, true, loaded.error);
  const after = S.analyze(loaded.state);
  assert.equal(after.cur.perWon, before.cur.perWon);
  assert.equal(after.cur.evWon, before.cur.evWon);
  assert.equal(S.reportText(loaded.state).replace(/작성일: \S+/, ''), S.reportText(state).replace(/작성일: \S+/, ''));
  assert.equal(loaded.state.memo, state.memo);
  assert.deepEqual(loaded.state.next, state.next);
  assert.equal(after.memoStale, false);

  // 직접 입력 회사도 왕복
  const direct = S.newState('direct', '2026-12-15');
  direct.input = { ...S.emptyInput(), ...B_INPUT };
  direct.multiples = { per: 10, ev: 6, perSrc: 'mine', evSrc: 'mine' };
  const round = S.applyImport(state, S.serialize(direct, '2026-12-15'));
  assert.equal(round.ok, true, round.error);
  assert.equal(S.analyze(round.state).cur.perWon, 7200);
  assert.equal(S.analyze(round.state).cur.evWon, 9400);

  const current = state;
  const broken = [
    '',
    '{"format":"finote-simple"',
    'null',
    JSON.stringify({ ...json, format: 'other' }),
    JSON.stringify({ ...json, version: 2 }),
    JSON.stringify({ ...json, answers: { ghost: {} } }),
    JSON.stringify({ ...json, answers: { food: { price: { dir: 'up', pct: 80, src: 'mine' } } } }),
    JSON.stringify({ ...json, multiples: { per: -1, ev: 8 } }),
    JSON.stringify({ ...json, kind: 'direct', input: { segments: [] } }),
    text.slice(0, text.length / 2),
  ];
  for (const bad of broken) {
    const res = S.applyImport(current, bad);
    assert.equal(res.ok, false, bad.slice(0, 60));
    assert.ok(res.error);
    assert.equal(res.state, current, '기존 상태를 그대로 돌려준다');
  }
  // 파일 속 ‘앱 규칙’ 숫자를 믿지 않고 다시 계산한다
  const tampered = S.applyImport(current, JSON.stringify({ ...json, answers: { food: { price: { dir: 'up', pct: 9, src: 'rule' } } } }));
  assert.equal(tampered.state.answers.food.price.pct, 2.25);
});

test('리포트 7칸·메모·바닥글', () => {
  const state = S.newState('virtual', '2026-12-15');
  let a = S.analyze(state);
  assert.equal(a.cells.length, 7);
  assert.equal(a.complete, false);
  assert.deepEqual(a.empty, ['③', '⑦'], '답이 없으면 가정과 다음 확인 숫자가 빈 칸');
  assert.match(a.cells[0].lines.join(' '), /PER 기준 15,000원, EV\/EBITDA 기준 15,000원/);
  assert.match(a.cells[0].lines.join(' '), /투자 권유가 아닙니다/);
  assert.match(a.cells[1].lines.join(' '), /매출 = 가격 × 판매량/);

  state.answers = answersOf([['food', 'price', 2], ['beverage', 'volume', 5]]);
  a = S.analyze(state);
  assert.equal(a.complete, true, a.empty.join());
  assert.match(a.next[0], /식품 판매가격/, '효과가 큰 답부터 미리 채움');
  assert.match(a.next[1], /음료 판매량/);
  assert.match(a.cells[4].lines[0], /EV\/EBITDA 기준 16,600원은 PER 기준 17,400원보다 800원/);
  assert.match(a.cells[5].lines.join(' '), /판매량이 4\.76%보다 많이 줄면/);
  assert.match(a.cells[5].lines.join(' '), /모든 답이 ‘비슷함’이면: PER 기준 15,000원/);
  assert.deepEqual(a.footer, { year: '가상(연도 없음)', source: '가상', rules: 'S1-2026-12-15', date: '2026-12-15' });

  // 방향만 고르고 숫자를 정하지 않으면 ③이 빈 칸
  state.answers.food.volume = { dir: 'down', pct: null, src: null };
  assert.deepEqual(S.analyze(state).empty, ['③']);
  delete state.answers.food.volume;

  // 메모를 쓴 뒤 가정이 바뀌면 다시 확인 안내
  state.memo = '음료 판매량이 핵심';
  state.memoSig = S.assumptionSig(state);
  assert.equal(S.analyze(state).memoStale, false);
  state.multiples = { ...state.multiples, per: 16, perSrc: 'mine' };
  assert.equal(S.analyze(state).memoStale, true);
  assert.match(S.reportText(state), /메모를 다시 확인하세요/);

  // 사용자가 고친 ⑦은 그대로 두고, 비운 칸은 빈 칸으로 표시
  state.next = ['재고 일수', ''];
  a = S.analyze(state);
  assert.equal(a.next[0], '재고 일수');
  assert.deepEqual(a.empty, ['⑦']);

  const text = S.reportText(state);
  for (const mark of ['①', '②', '③', '④', '⑤', '⑥', '⑦']) assert.ok(text.includes(mark), mark);
  assert.match(text, /규칙 버전: S1-2026-12-15/);
});

test('현재 주가 대비, 배수 없는 직접 입력 회사의 리포트', () => {
  const st = S.newState('direct', '2026-12-15');
  st.input = { ...S.emptyInput(), ...B_INPUT, price: '8,000' };
  let a = S.analyze(st);
  assert.match(a.cells[0].lines[0], /PER 기준 미정\(배수를 정해 주세요\)/);
  assert.ok(a.empty.includes('①'));
  st.multiples = { per: 10, ev: 6, perSrc: 'mine', evSrc: 'mine' };
  a = S.analyze(st);
  assert.match(a.cells[0].lines.join(' '), /현재 주가 8,000원 대비 PER 기준 −10\.0%, EV\/EBITDA 기준 \+17\.5%/);
  assert.equal(a.footer.source, '직접 입력(미검증)');
  assert.equal(a.footer.year, '2025');
});

test('표시 형식과 반올림', () => {
  assert.equal(S.fmtNum(15888), '15,888');
  assert.equal(S.fmtEok(137.4), '137.4억');
  assert.equal(S.fmtEok(130.825), '130.825억');
  assert.equal(S.fmtPct(2.25), '+2.25%');
  assert.equal(S.fmtPct(-5), '−5.0%');
  assert.equal(S.fmtRatio(0.02 / 0.95), '2.11%');
  assert.equal(S.roundWon(15098.999999999998), 15099);
  assert.equal(S.parseNum('1,234.5'), 1234.5);
  assert.equal(S.parseNum('−3'), -3);
  assert.equal(S.parseNum(''), null);
  assert.ok(Number.isNaN(S.parseNum('1.2.3')));
});

test('배수 입력의 모호한 쉼표·공백과 과도한 숫자는 거부한다',()=>{
 for(const x of ['8,5','8 5','1,,200','1,2,123','9'.repeat(350)])assert.ok(Number.isNaN(S.parseNum(x)));
 assert.equal(S.parseNum('8.5'),8.5);
 assert.equal(S.parseNum('5,000,000'),5000000);
});
test('가정 없이 판단 유보만 한 경우 완성으로 표시하지 않는다',()=>{
 const st=S.newState('virtual','2026-12-15');
 st.answers={food:{price:S.chooseDirection('unsure',[],'price'),volume:S.chooseDirection('unsure',[],'volume')}};
 const a=S.analyze(st);
 assert.equal(a.complete,false);
 assert.match(a.status,/미응답 2건 · 판단 유보 2건/);
});
