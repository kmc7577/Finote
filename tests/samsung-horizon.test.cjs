const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../dist/simple/samsung');
const data=require('../dist/data/latest-data').companies.ss;
const ss=require('./load-model.cjs').companies.find(c=>c.id==='ss');
const f=S.baseline(ss,data);
const close=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const draft=(sales=5,costRate=null)=>({...S.initial(),horizon:{version:S.horizonVersion,receipt:f.receipt,costRate,commonRatio:null,shares:null},
 answers:{sales:{kind:'manual',value:sales,source:'test'}}});

test('15개월과 세 가지 연 성장률',()=>{
 assert.equal(f.months,15);
 assert.equal(S.monthsBetween('2026-12-31',f.target),12);
 assert.equal(S.monthsBetween('2026-09-29',f.target),null);
 assert.equal(S.monthsBetween('2026-02-30',f.target),null);
 close(S.annualMultiplier(5,15),1.0628858461504913);
 close(S.annualMultiplier(-5,15),0.9378956176563621);
 assert.equal(S.annualMultiplier(0,15),1);
 assert.equal(S.annualMultiplier(-100,15),0);
 assert.equal(S.annualMultiplier(-101,15),null);
});
test('같은 연결 기간의 4개 확정 분기를 사용하고 누락 또는 기준 변경을 보류',()=>{
 close(f.sales,5944634.94);
 close(f.cost,2137347.83);
 close(f.selling,1064893.6);
 close(f.op,2742393.51);
 for(const patch of [{fs:'OFS'},{prevCum:null},{rcept:'corrected'},{end:'2026-12-31',quarter:4}]){
  const b=S.baseline(ss,{...data,latest:{...data.latest,...patch}});
  assert.equal(b.sales,null);
  assert.equal(b.quarterSales,5006261.23);
  assert.ok(S.calculateHorizon(b,draft()).hold);
 }
});
test('원가율 수정과 판관비 물가 1회 적용',()=>{
 const x=S.calculateHorizon(f,draft()),y=S.calculateHorizon(f,draft(5,40));
 close(x.sales,6318468.338257676);
 close(x.cost,x.sales*f.cost/f.sales);
 close(x.selling,f.selling*1.024**1.25);
 close(x.op,x.sales-x.cost-x.selling);
 close(y.cost,x.sales*.4);
 assert.equal(y.sales,x.sales);
 assert.equal(y.selling,x.selling);
 assert.ok(y.op<x.op);
 assert.notEqual(S.calculateHorizon(f,draft(35)).sales,x.sales);
 assert.equal(S.calculateHorizon(f,draft(-100)).sales,0);
});
test('확정 표본, 단일 표본, 상한 충돌과 표시 정밀도',()=>{
 assert.deepEqual(S.magnitudes(f.history),{small:9.4862,large:15.2604,count:4});
 assert.deepEqual(S.magnitudes([-14]),{small:7,large:14,count:1});
 assert.deepEqual(S.magnitudes([40,80]),{small:15,large:30,count:2});
 assert.deepEqual(S.magnitudes([2,10,80]),{small:2,large:30,count:3});
 assert.equal(S.magnitudes([]),null);
 const tiny=S.magnitudes([.00008]);
 assert.notEqual(tiny.small.toFixed(5),tiny.large.toFixed(5));
});
test('주석 23 기본·희석 EPS와 보통주 기준',()=>{
 assert.equal(f.basic,29381);
 assert.equal(f.diluted,29012);
 assert.equal(f.shares,5784810000);
 const d=draft(),x=S.calculateHorizon(f,d);
 const y=S.calculateHorizon(f,{...d,horizon:{...d.horizon,shares:f.shares*2}});
 assert.equal(y.eps,x.eps/2);
 assert.equal(y.op,x.op);
 assert.ok(S.valid(d));
 assert.equal(S.valid({...d,horizon:{...d.horizon,shares:-2}}),false);
});
test('독립 가격·판매량, 같은 방향 제안과 직접 매출은 서로 중복하지 않는다',()=>{
 const a=(value,kind='manual')=>({kind,value,source:'test'});
 const annual=(price,volume)=>S.revenuePlan({answers:{price,volume}}).annual;
 close(annual(a(3),a(-2)),.94);
 close(annual(a(3),a(2)),5.06);
 close(annual(a(3,'proposal'),a(-2,'proposal')),.94);
 close(annual(a(3,'proposal'),a(2,'proposal')),3);
 close(annual(a(3),a(null,'skip')),3);
 close(annual(a(null,'unsure'),a(null,'skip')),0);
});
