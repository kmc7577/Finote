// Feed an isolated copy of the Q6.26 export through the same step as build-engine.
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {resolve,join} from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {refineAnalysis} from "../../landing/scripts/q633.mjs";
import {peerOptions} from "../../landing/lib/peer-explanation.ts";
import frozen from "../../landing/lib/q626-catalog.json" with {type:"json"};
import edits from "../../landing/lib/q629-questions.json" with {type:"json"};
import risks from "../../landing/lib/q628-rates.json" with {type:"json"};
import survey from "../../landing/lib/q622-survey.json" with {type:"json"};
const engine=resolve(process.argv[2]), active={}, revisions={}, write=process.argv.includes("--write-index");
const read=path=>JSON.parse(readFileSync(path,"utf8"));
assert.equal(Object.keys(frozen).length,200);
for (const code of Object.keys(edits)) assert.ok(frozen[code],code);
let changed=0;
for (const [code,row] of Object.entries(frozen)) {
  const path=digest=>join(engine,"studies",code+"-"+digest+".json");
  const input=read(path(row.digest)),before=structuredClone(input);
  assert.equal(input.code,code);
  const next=refineAnalysis(input);
  assert.deepEqual(input,before);
  assert.equal(next.questions.filter(q=>q.active).length,row.questions);
  active[code]={...row,digest:next.inputDigest};
  if(next!==input) {
    changed++;
    assert.notEqual(next.inputDigest,row.digest);
    assert.deepEqual(refineAnalysis(next),next);
    const file=path(next.inputDigest);
    if(!existsSync(file))writeFileSync(file,JSON.stringify(next),{flag:"wx"});
    assert.deepEqual(read(file),next);
  }
  const question=next.peerProfile?.question && peerOptions(next).question;
  if(question && question!==next.peerProfile.question) {
    const version=createHash("sha256").update(next.inputDigest+"|"+question).digest("hex").slice(0,16);
    if(survey[code]?.input===next.inputDigest)assert.equal(survey[code].version,version);
    else revisions[code]={input:next.inputDigest,version};
  }
}
for (const [id,r] of Object.entries(risks)) {
  assert.ok(active[r.code]);
  const d=active[r.code].digest;
  assert.ok(read(join(engine,"studies",r.code+"-"+d+".json")).questions.some(q=>q.id===id && q.active));
  r.digest=d;
}
for (const [key,data] of Object.entries({"active-catalog":active,"q633-survey":revisions,"q628-rates":risks})) {
  const file=new URL("../../landing/lib/"+key+".json",import.meta.url);
  if(write)writeFileSync(file,JSON.stringify(data,null,2)+"\n");
  assert.deepEqual(read(file),data,key);
}
console.log({companies:Object.keys(active).length,changed,risks:Object.keys(risks).length});
