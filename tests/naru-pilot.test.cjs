const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { companies, project } = runInNewContext(
  readFileSync(require.resolve("../dist/naru-pilot.js"), "utf8") + "\nNaruPilot"
);
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-5, `${a} != ${b}`);

// NARU-Q2.0 독립 검산표의 +5% 증감값. 억원, 억원, 원, 원 순서.
const expected = {
  "005930": [
    [63237.2,8264.866024,110.324769,2394.435463],
    [52040.6,6801.512192,90.790977,1970.483484],
    [15430.45,2016.702225,26.920244,584.263957],
  ],
  "271560": [[1663.909176,278.741687,493.765553,10615.631189]],
};
for (const [code, groups] of Object.entries(expected)) {
  const base = project(code, {});
  const rows = companies[code].questions;
  assert.equal(rows.length, code === "005930" ? 6 : 4);
  rows.forEach(({id}, i) => test(id + " · 일곱 선택지", () => {
    const delta = groups[code === "005930" ? Math.floor(i/2) : 0];
    [-2,-1,0,1,2,0,0].forEach((step, index) => {
      const result = project(code, {[id]:index});
      ["sales","op","eps","value"].forEach((field,k) =>
        close(result[field] - base[field], step * delta[k]));
    });
    assert.throws(() => project(code,{[id]:7}));
  }));
  test(code + " · 같은 제품의 수량과 가격 결합", () => {
    const price = code === "005930" ? 1 : 3;
    const result = project(code,{[rows[0].id]:3,[rows[price].id]:3});
    close(result.sales - base.sales, groups[0][0] * 2.05);
    close(result.value - base.value, groups[0][3] * 2.05);
  });
}
