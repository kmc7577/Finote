const test = require("node:test");
const assert = require("node:assert/strict");
const { income, percent } = require("../landing/lib/common-size.ts");
test("각 기간 수익을 분모로 사용하며 순이익을 비용 구성에 합산하지 않는다",()=>{
  assert.deepEqual(income(200,40,15,"영업수익"),[["영업수익","100.0%"],["영업비용","80.0%"],["영업이익","20.0%"],["순이익","7.5%"]]);
  assert.equal(income(250,40,15,"매출")[2][1],"16.0%");
});
test("손실과 초과 비용, 0, 미확인 값을 구분한다",()=>{
  assert.deepEqual(income(100,-5,NaN,"매출").map(row=>row[1]),["100.0%","105.0%","-5.0%","산출 불가"]);
  for(const n of [0,-2,NaN,Infinity]) assert.equal(percent(1,n),"산출 불가");
  assert.equal(percent(0,1),"0.0%");
  assert.notEqual(percent(-1,10000),"0.0%");
});
