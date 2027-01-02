// Derive the survey allowlist from the exact rendered studies. Never copy financial inputs.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {peerOptions} from '../../landing/lib/peer-explanation.ts';
import {surveyVersion} from '../../landing/lib/survey-version.ts';
import assert from 'node:assert/strict';
const json=p=>JSON.parse(readFileSync(p,"utf8"));
export function make(base="landing") {
  const catalog=json(base+"/lib/active-catalog.json");
  const names=json(base+"/lib/q4-catalog.json");
  const {issuers}=json(base+"/lib/company-index.json");
  assert.equal(Object.keys(catalog).length,200);
  assert.deepEqual(Object.keys(catalog).sort(),Object.keys(names).sort());
  const result={};
  for (const [code,row] of Object.entries(catalog)) {
    assert.match(code,/^\d{6}$/);
    assert.match(row.digest,/^[0-9a-f]{16}$/);
    const data=json(base+"/public/engine/studies/"+code+"-"+row.digest+".json");
    assert.equal(data.code,code);
    assert.equal(data.name,names[code].name);
    assert(issuers.some(([,id,name])=>id===code && name===data.name));
    assert.equal(data.inputDigest,row.digest);
    assert.equal(data.questions.length,row.questions);
    const items=data.questions.filter(q=>q.active);
    assert(items.length>0);
    const options=Object.create(null);
    for(const q of items){
      assert.match(q.id,/^[\w:.-]{1,100}$/);
      assert(!q.id.startsWith("understand:"));
      assert(!['peer','none','__proto__','constructor','prototype'].includes(q.id));
      assert(!Object.hasOwn(options,q.id) && q.question?.trim() && q.product?.trim());
      options[q.id]=q.question;
    }
    if (data.peerProfile?.question && Object.keys(data.peerProfile.methods??{}).length) options.peer=peerOptions(data).question;
    options.none="어려운 질문은 없었어요";
    const digest=surveyVersion(code,row.digest);
    const changed=options.peer && options.peer!==data.peerProfile.question;
    const expected=changed?createHash("sha256").update(row.digest+"|"+options.peer).digest("hex").slice(0,16):row.digest;
    assert.equal(digest,expected,"설문 문구와 버전 확인 필요 "+code);
    result[code]={name:data.name,digest,options};
  }
  return result;
}
if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const data=make();
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(data),{flag:'wx',mode:0o600});
  const n=Object.values(data).map(r=>Object.keys(r.options).filter(k=>!["peer","none"].includes(k)).length);
  console.log({companies:n.length,active:n.reduce((a,b)=>a+b),under5:n.filter(x=>x<5).length,
    fiveToTen:n.filter(x=>x>=5&&x<=10).length,over10:n.filter(x=>x>10).length});
}