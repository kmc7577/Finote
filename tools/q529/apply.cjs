'use strict';

const assert = require('node:assert/strict');
const decisions = require('./decisions.json');

// Build-time only. The caller owns the new study and hashes it after all edits.
// Both near choices remain above Q5.18's large-first-step cutoff on the revised side.
module.exports = function apply(study) {
  for (const q of study.questions) {
    const patch = decisions[q.id];
    if (!patch) continue;
    const c = q.calibration;
    const {side, expected, ...data} = structuredClone(patch);
    const old = c.review520[side];
    const [near, far] = data.raw;
    assert.equal(side, 'up');
    assert(!q.segments && q.axis === 'quantity' && c.parts === 1 && c.horizon === 24);
    assert(old.market && old.source === '한국은행 ECOS 403Y002/A/1999/2025/31213AA');
    assert(expected.every((value, i) => Math.abs(value - c.rates[i + 3]) < 1e-6));
    assert(near > 0 && near < far && far - near <= expected[1] - expected[0]);
    assert(data.risk <= .10 && data.risk < old.risk && data.block521 < old.block521);
    assert(data.ind >= 3 && data.n === data.years529.length && data.n > old.n);
    assert(q.relativeLabels && !q.choices[3].startsWith('조금 ') && q.choices[4].startsWith('크게 '));
    c.rates[3] = near;
    c.rates[4] = far;
    c.review520 = {...c.review520, up: {
      ...old, ...data, version529: 'Q5.29', revised: true, pooled: false,
      method521: '2002~2025년에 끝난 2년 비교 중 수출 물량이 늘어난 경우를 봤어요. 첫해를 달리해 3년 간격으로 세 묶음을 만들었어요. 각 묶음에서 증가 폭을 순서대로 놓고 20·30·40% 지점의 평균과 60·70·80% 지점의 평균을 구했어요. 작은 쪽과 큰 쪽마다 세 평균 중 가운데를 썼어요.',
      note521: '증가 사례 15건 중 13건은 2014년까지예요. 어느 해를 빼느냐에 따라 큰 폭이 달라져요.',
      limit: old.limit + ' 한국 자동차부품 전체 수출과 이 회사의 납품량은 다르게 움직일 수 있어요.'
    }};
  }
  return study;
};
