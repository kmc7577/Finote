const test = require('node:test');
const assert = require('node:assert/strict');
const {riverHeights} = require('../landing/lib/river.ts');

test('작은 변화가 큰 비교기업 효과에 묻히지 않고 같은 값은 높이가 같다', () => {
  const [base, first, flat, peer] = riverHeights([0, 865, 865, 15826], 17722.9);
  assert.equal(base, 50);
  assert.ok(base - first > 15);
  assert.equal(first, flat);
  assert.ok(first - peer > 10);
});

test('연속 증가와 연속 감소 모두 경계를 넘지 않고 계속 이동한다', () => {
  for (const sign of [1,-1]) {
    const path = [0, 0.1, 1, 4, 5, 10, 15, 18].map(n => sign*n);
    let previous = 50;
    for (let i=1;i<path.length;i++) {
      const y = riverHeights(path.slice(0,i+1), 1).at(-1);
      assert.ok(y>6 && y<94);
      assert.ok(sign*(previous-y)>0);
      previous=y;
    }
  }
});

test('방향 반전, 기준 복귀, 미세한 반올림 오차와 0인 기준', () => {
  assert.deepEqual(riverHeights([0,0,0],0), [50,50,50]);
  const [,up,down,base,again] = riverHeights([0,4,-4,0,4+Number.EPSILON*4],0);
  assert.ok(up<50 && down>50 && up+down===100);
  assert.equal(up,again);
  assert.equal(base,50);
});
