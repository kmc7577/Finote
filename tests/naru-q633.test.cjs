const assert=require("node:assert/strict");
const test=require("node:test");
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const prior=require("../landing/lib/q626-catalog.json");
const current=require("../landing/lib/active-catalog.json");
const edits=require("../landing/lib/q629-questions.json");
const patches=require("../tools/q628/patch.json");
const {refineAnalysis}=require("../landing/scripts/q633.mjs");
const {surveyVersion}=require("../landing/lib/survey-version.ts");
const {peerOptions}=require("../landing/lib/peer-explanation.ts");
const {reviewedCheck}=require("../landing/lib/q631-checks.ts");
const caution=require("../landing/lib/q628-rates.json");

test("Q6.33 only reviewed studies get new versions",()=>{
  const companies=new Set([...Object.keys(edits),...Object.values(patches).map(r=>r.code)]);
  assert.deepEqual(Object.keys(prior).sort(),Object.keys(current).sort());
  assert.equal(companies.size,72);
  assert.equal(Object.values(edits).flatMap(Object.keys).length,100);
  assert.equal(Object.keys(current).length,200);
  for(const [code,entry] of Object.entries(current)){
    assert.equal(entry.questions,prior[code].questions);
    assert.equal(entry.digest!==prior[code].digest,companies.has(code));
    assert.throws(()=>refineAnalysis({code,inputDigest:"outdated"}));
  }
});
test("Q6.31 a material observation gap follows only that answer, issuer and version",()=>{
  assert.equal(Object.keys(caution).length,14);
  for(const [id,r] of Object.entries(caution)){
    const input={code:r.code,inputDigest:current[r.code].digest};
    assert.equal(input.inputDigest,r.digest);
    for(const [index,pct] of [-2,-1,0,1,2,0,0].entries()){
      const report={answers:{[id]:{index,pct}}};
      const show=reviewedCheck(input,report,{id});
      assert.equal(Boolean(show),r.direction==="down"?pct<0:pct>0);
      assert.equal(reviewedCheck({...input,inputDigest:"stale"},report,{id}),undefined);
      assert.equal(reviewedCheck({...input,code:"000000"},report,{id}),undefined);
    }
  }
});
const engine=process.env.NARU_Q633_EXPORT;
test("Q6.33 replay every original study and diff against its exported and survey versions",
 {skip:engine?false:"requires NARU_Q633_EXPORT with historical and current studies"},()=>{
  let n=0,changes=0;
  const load=(code,rev)=>JSON.parse(fs.readFileSync(path.join(engine,"studies",code+"-"+rev.digest+".json")));
  for(const [code,entry] of Object.entries(current)){
    const old=load(code,prior[code]),copy=structuredClone(old);
    const next=refineAnalysis(old);
    assert.deepEqual(old,copy);
    assert.deepEqual(next,load(code,entry));
    assert.equal(refineAnalysis(next),next);
    assert.equal(next.inputDigest,entry.digest);
    const prompt=next.peerProfile?.question && peerOptions(next).question;
    const version=prompt && prompt!==next.peerProfile.question ?
      crypto.createHash("sha256").update(entry.digest+"|"+prompt).digest("hex").slice(0,16):entry.digest;
    assert.equal(surveyVersion(code,entry.digest),version);
    for(const [i,q] of next.questions.entries()){
      const first=old.questions[i];
      const patch=patches[q.id],text=edits[code]?.[q.id];
      assert.deepEqual(q,{...first,...text,...(patch?{calibration:patch.calibration}:{})});
      if(q.active)n++;
      for(const [index,rate] of q.calibration.rates.entries()){
        if(rate!==first.calibration.rates[index]){
          assert.ok(patch && patch.code===code && index<2 && rate<0);
          changes++;
        }
      }
    }
  }
  assert.deepEqual([n,changes],[838,4]);
});
