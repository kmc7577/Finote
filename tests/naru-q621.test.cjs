const assert=require("node:assert/strict");
const test=require("node:test");
const {extendRates}=require("../landing/scripts/q621.mjs");
const changes=require("../landing/lib/q621-rates.json");
const {snapshot,compatible}=require("../landing/lib/analysis-library.ts");
const prior=require("../landing/lib/q618-catalog.json");
const active=require("../landing/lib/q626-catalog.json");

const synthetic=code=>({code,inputDigest:prior[code].digest,questions:Object.values(changes)
  .filter(r=>r.code===code).map(({id,before,calibration,axis})=>({id,active:true,axis,question:"수량",choices:["크게 감소","감소","유지","증가","크게 증가","모름","건너뛰기"],
    calibration:{horizon:calibration.horizon,rates:before,review520:{up:calibration.review520.up}}}))});
test("Q6.21 revises only the lower two options and keeps each previous input",()=>{
  assert.equal(Object.keys(active).length,200);
  assert.equal(Object.keys(changes).length,5);
  assert.equal(Object.keys(prior).length,4);
  const untouched={code:"005930"};
  assert.equal(extendRates(untouched),untouched);
  for(const code in prior){
    const input=synthetic(code),copy=structuredClone(input),next=extendRates(input);
    assert.deepEqual(input,copy);
    assert.equal(extendRates(next),next);
    assert.equal(next.inputDigest,active[code].digest);
    assert.notEqual(next.inputDigest,input.inputDigest);
    for(const [i,q] of next.questions.entries()) {
      assert.notDeepEqual(q.calibration.rates.slice(0,2),input.questions[i].calibration.rates.slice(0,2));
      assert.deepEqual(q.calibration.rates.slice(2),input.questions[i].calibration.rates.slice(2));
      const side=q.calibration.review520.down;
      assert.ok(side.limit && side.source && side.finding);
      assert.ok(side.market?side.n>=6&&side.ind>=3:side.n>=3&&side.ind>=2);
    }
    for(const corrupt of [
      q=>q.active=false,q=>q.axis="other",q=>q.calibration.horizon=15,q=>q.calibration.rates=[0]
    ]){
      const wrong=structuredClone(input);
      corrupt(wrong.questions[0]);assert.throws(()=>extendRates(wrong));
    }
    assert.throws(()=>extendRates({...input,questions:[...input.questions,...input.questions]}));
  }
});
test("Q6.21 label tracks the selected direction without invalidating pre-existing answers",()=>{
  const row=synthetic("000020"),next=extendRates(row),q=row.questions[0];
  const output={choice:"default",report:{valuation:{value:123}}};
  const take=(input,i)=>snapshot(input,input.inputDigest,{[q.id]:i},output);
  assert.match(take(next,1).labels[0],/\[Q6.21\]$/);
  assert.match(take(next,3).labels[0],/\[Q4.4-v1\]$/);
  q.calibration.review520.down={method521:"legacy"};
  for(let i=0;i<=6;i++){
    const analysis=take(row,i),item={code:row.code,analysis};
    assert.match(analysis.labels[0],/\[Q5.21\]$/);
    assert.ok(compatible(item,row,row.inputDigest));
    assert.ok(!compatible(item,next,next.inputDigest));
  }
});
test("Q6.22 only revised peer prompts get a new survey identity, separate from saved projections",()=>{
  const {surveyVersion}=require("../landing/lib/survey-version.ts");
  const {peerOptions}=require("../landing/lib/peer-explanation.ts");
  const versions=require("../landing/lib/q622-survey.json");
  const {createHash}=require("node:crypto");
  const changed=[];
  for(const [code,{digest}] of Object.entries(active)){
    const revision=surveyVersion(code,digest);
    if(revision!==digest)changed.push(code);
    assert.equal(surveyVersion(code,"legacy"),"legacy");
    assert.equal(surveyVersion(code,undefined),undefined);
    if(process.env.NARU_Q626_EXPORT){
      const input=require(require("node:path").resolve(process.env.NARU_Q626_EXPORT,"studies",code+"-"+digest+".json"));
      const q=input.peerProfile&&peerOptions(input).question;
      const expected=q && q!==input.peerProfile.question ?
        createHash("sha256").update(digest+"|"+q).digest("hex").slice(0,16) : digest;
      assert.equal(revision,expected,code);
    }
  }
  assert.deepEqual(changed.sort(),["059210","163280","471820"]);
  assert.deepEqual(changed,Object.keys(versions).sort());
});
