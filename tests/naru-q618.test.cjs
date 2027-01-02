const {test}=require("node:test");
const assert=require("node:assert/strict");
const {salesDrivers}=require("../landing/lib/sales-drivers.ts");
const {summarize}=require("../tools/q618/feedback.cjs");
const {extendTariff}=require("../landing/scripts/q615.mjs");
const tariff=require("../tools/q615/kepco.json");
const catalog=require("../landing/lib/q626-catalog.json");
const notes=require("../landing/lib/q615-evidence.json");
const leads=require("../landing/lib/q614-guidance.json");
const options=require("../landing/lib/understanding.json").options;

test("Q6.14·15 도움말과 양 방향 자료를 모두 보존한다",()=>{
  const pairs=Object.keys(catalog).filter(c=>catalog[c].questions===2);
  assert.equal(pairs.length,36);
  assert.deepEqual(Object.keys(leads).sort(),pairs.sort());
  for(const c of pairs) {
    assert.equal(Object.keys(leads[c]).length,2);
    for(const [id,text] of Object.entries(leads[c]))assert.ok(id.includes(c)&&notes[id]&&text.trim());
  }
  assert.equal(Object.keys(notes).length,838);
  for(const row of Object.values(notes))assert.ok(row.up.trim()&&row.down.trim());
});
test("Q6.15 일반용 요금 상승만 바꾸고 예전 저장본은 그대로 둔다",()=>{
  const price={active:true,axis:"price",id:tariff.id,calibration:{horizon:24,rates:[...tariff.before]}};
  const old={code:"015760",inputDigest:"6c9adc09c1344d7b",questions:[price]};
  const next=extendTariff(old);
  assert.equal(next.inputDigest,catalog[old.code].digest);
  assert.equal(extendTariff(next),next);
  assert.deepEqual(price.calibration.rates,tariff.before);
  for(const [i,v] of next.questions[0].calibration.rates.entries()){
    if([3,4].includes(i))assert.ok(v>0 && v<tariff.before[i]);
    else assert.equal(v,tariff.before[i]);
  }
  assert.throws(()=>extendTariff({...old,questions:[]}));
});
test("Q6.16 가격과 수량이 동시에 바뀌어도 겹친 금액은 한 번만 반영한다",()=>{
  const input={questions:["quantity","price"].map(axis=>({id:axis,axis,active:true,driver:axis,group:"A",product:"가방"}))};
  const report={answers:{quantity:{index:3,pct:10},price:{index:1,pct:-10}},businesses:[
    {name:"A",amount:10000,quantityDelta:1000,unitDelta:-1000,interaction:-100,delta:-100}]};
  const [row]=salesDrivers(input,report,-100);
  assert.equal(row.end,110*90);
  assert.equal(row.parts.quantity+row.parts.unit+row.parts.interaction,row.delta);
  assert.equal(row.width,50);
  assert.deepEqual(salesDrivers(input,report,300),[]);
  report.answers.quantity={index:5,pct:0};
  report.answers.price={index:6,pct:0};
  Object.assign(report.businesses[0],{delta:0,quantityDelta:0,unitDelta:0,interaction:0});
  assert.deepEqual(salesDrivers(input,report,0),[]);
});
test("Q6.17 설문별 분모를 보존하고 지난 질문 버전과 읽기 전 응답을 분리한다",()=>{
  const code="000890",id="q21-000890-wine-price";
  const comprehension={total:3,options:options.map(({id},i)=>({id,n:[1,1,0,1][i]}))};
  const row={code,version:catalog[code].digest,questions:[{id,n:2}],total:4,none:2,comprehension};
  const data={companies:[row],comprehension,previous:1,total:4,none:2};
  const out=summarize(data);
  assert.deepEqual(out.understanding,{answered:3,read:2,unread:1,unsure:1});
  assert.deepEqual(out.questions,[{code,id,selected:2,responses:4}]);
  assert.equal(out.results.length,1);
  const changed={...comprehension,options:options.map(({id},i)=>({id,n:[0,2,0,1][i]}))};
  assert.throws(()=>summarize({...data,comprehension:changed}));
  row.questions=[{id:"retired",n:2}];
  assert.throws(()=>summarize(data));
  row.version="old";
  assert.equal(summarize(data).difficultyResponses,0);
  assert.equal(summarize(data).understanding.answered,0);
  assert.equal(summarize(data).none,0);
  assert.deepEqual(summarize(data).questions,[]);
  assert.equal(summarize(data).excluded,8);
  assert.throws(()=>summarize({...data,total:1}));
});
