const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const simple = require('../dist/simple/model.js');

const read = path => readFileSync(join(__dirname, '..', path), 'utf8');

for (const role of ['beginner', 'expert']) {
  test(`Review instructions link to the ${role} skill`, () => {
    const name = `finote-${role}-review`;
    const path = `.agents/skills/${name}/SKILL.md`;
    const skill = read(path).replaceAll('\r\n', '\n');
    assert.ok(skill.startsWith(`---\nname: ${name}\ndescription: `));
    assert.match(skill, /\ndescription: .+\n---\n[\s\S]*\S/);
    for (const file of ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md']) {
      assert.ok(read(file).includes(`](${path})`), `${file} missing ${name}`);
    }
  });
}

// Shared synthetic case. These checks do not measure actual user understanding.
function scenario() {
  const state = simple.newState('virtual', '2026-12-18');
  state.answers.food = {
    price: simple.setMine(simple.chooseDirection('up', [], 'price'), 10),
    volume: simple.chooseDirection('unsure'),
  };
  return state;
}

test('Beginner report distinguishes a user estimate, uncertainty and skipped answers', () => {
  const report = simple.reportText(scenario());
  assert.match(report, /식품 가격:.*\+10(?:\.0+)?%.*내 가정/);
  assert.match(report, /식품 판매량:.*판단 유보.*0%.*앱 규칙/);
  assert.match(report, /음료 가격:.*미응답/);
  assert.match(report, /음료 판매량:.*미응답/);
});

test('Expert reconciliation of the same case and a missing share count', () => {
  const state = scenario();
  const company = simple.virtualCompany();
  const run = c => simple.compute(c, state.answers, state.multiples);
  const result = run(company);
  // Food price +10%, volume flat. Costs unchanged. Company totals in 억 원.
  const sales = 600 * 1.10 + 400;
  const op = sales - 600 - 270;
  const eps = (op - 5) * 0.8 * 1e8 / 1e7;
  const per = eps * 15;
  const ev = ((op + 70) * 8 - 100) * 1e8 / 1e7;
  assert.deepEqual([result.sales, result.op, result.eps, result.perWon, result.evWon],
    [sales, op, eps, per, ev]);
  const report = simple.reportText(state);
  for (const value of [per, ev]) assert.ok(report.includes(value.toLocaleString('en-US') + '원'));
  const missing = run({ ...company, shares: null });
  assert.equal(missing.perWon, null);
  assert.equal(missing.evWon, null);
});

test('Changing only food price updates EPS and both reported values, then restores them', () => {
  const state = scenario();
  const company = simple.virtualCompany();
  const initial = simple.reportText(state);
  const answer = state.answers.food.price;
  function check(eps, per, ev) {
    const result = simple.compute(company, state.answers, state.multiples);
    assert.deepEqual([result.eps, result.perWon, result.evWon], [eps, per, ev]);
    const conclusion = simple.reportText(state).split('②')[0];
    assert.ok(conclusion.includes('PER 기준 ' + per.toLocaleString('en-US') + '원'));
    assert.ok(conclusion.includes('EV/EBITDA 기준 ' + ev.toLocaleString('en-US') + '원'));
  }
  // Only food prices change. An extra 60억 of revenue yields 48억 after tax.
  check(1480, 22200, 19800);
  state.answers.food.price = simple.chooseDirection('same', [], 'price');
  check(1000, 15000, 15000);
  state.answers.food.price = answer;
  check(1480, 22200, 19800);
  assert.equal(simple.reportText(state), initial);
});
