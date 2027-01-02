// Apply the same extension used by build-engine to an isolated copy of
// the Q6.18 static export. Retain all previous studies for saved analyses.
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {resolve,join} from "node:path";
import assert from "node:assert/strict";
import {extendRates} from "../../landing/scripts/q621.mjs";
import changes from "../../landing/lib/q621-rates.json" with {type:"json"};
import prior from "../../landing/lib/q618-catalog.json" with {type:"json"};
const engine=resolve(process.argv[2]),catalogPath=new URL("../../landing/lib/active-catalog.json",import.meta.url);
const active=JSON.parse(readFileSync(catalogPath)), write=process.argv.includes("--write-index");
assert.deepEqual(new Set(Object.values(changes).map(r=>r.code)),new Set(Object.keys(prior)));
for(const [code,row] of Object.entries(prior)){
  const file=digest=>join(engine,"studies",code+"-"+digest+".json");
  const before=JSON.parse(readFileSync(file(row.digest)));
  assert.equal(before.inputDigest,row.digest);
  assert.equal(before.code,code);
  const next=extendRates(before);
  assert.notEqual(next.inputDigest,before.inputDigest);
  assert.equal(next.questions.filter(q=>q.active).length,row.questions);
  assert.ok([next.inputDigest,...(write?[row.digest]:[])].includes(active[code].digest));
  const dest=file(next.inputDigest);
  if(!existsSync(dest)) writeFileSync(dest,JSON.stringify(next),{flag:"wx"});
  assert.deepEqual(JSON.parse(readFileSync(dest)),next);
  active[code].digest=next.inputDigest;
  console.log(code,row.digest,next.inputDigest);
}
if(write)writeFileSync(catalogPath,JSON.stringify(active,null,2)+"\n");
