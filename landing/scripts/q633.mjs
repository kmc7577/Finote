// Build new analyses from a frozen input. Never mutate a version used by a saved report.
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {applyQ628Rates} from "./q628.mjs";
import {applyQ629Questions} from "./q629.mjs";
import prior from "../lib/q626-catalog.json" with {type:"json"};

export function refineAnalysis(input) {
  if (input.parent626) {
    assert.equal(input.parent626,prior[input.code]?.digest);
    return input;
  }
  assert.equal(input.inputDigest,prior[input.code]?.digest,"Q6.26 기준 자료를 확인하세요. "+input.code);
  const next=applyQ629Questions(applyQ628Rates(input));
  if (next===input) return input;
  assert.equal(next.questions.length,input.questions.length);
  const delta=[];
  next.questions.forEach((q,i)=>{
    const old=input.questions[i];
    assert.equal(old.id,q.id);
    const change={};
    for(const key of ["question","lead","calibration"]) {
      if(JSON.stringify(old[key])!==JSON.stringify(q[key])) change[key]=q[key];
    }
    assert.deepEqual({...old,...change},q);
    if(Object.keys(change).length)delta.push([q.id,change]);
  });
  assert.ok(delta.length>0);
  const inputDigest=createHash("sha256").update(JSON.stringify([input.inputDigest,"Q6.33",delta])).digest("hex").slice(0,16);
  return {...next,parent626:input.inputDigest,inputDigest};
}
