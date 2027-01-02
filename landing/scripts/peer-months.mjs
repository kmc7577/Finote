// Optional internal input. No market data is fetched or embedded in this module.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16);
export function addOctober(input,proof){
  if(!proof||input.code!=='002390')return input;
  const p=input.peerProfile,m=p?.methods?.pbr;
  assert.equal(input.inputDigest,'41865161316e11c7');
  assert.equal(input.recommended,'pbr');
  assert.equal(input.code,proof.code);
  assert.deepEqual(proof.sources,['20260810800584','20260814004216']);
  assert.deepEqual(proof.peers,p.peers);
  assert.deepEqual(proof.before,m.dates);
  assert.deepEqual(m.dates,['20261130']);
  assert.deepEqual(proof.dates,['20261030','20261130']);
  assert.deepEqual(proof.prior,[m.own,...m.values]);
  assert.equal(m.weight,.4);
  assert.equal(proof.october.length,4);
  assert.equal(proof.values.length,3);
  const numbers=[proof.own,...proof.values];
  for(const [i,value] of numbers.entries()){
    assert(Number.isFinite(proof.october[i])&&proof.october[i]>0);
    assert.equal(value,(proof.october[i]+proof.prior[i])/2);
  }
  assert.equal(createHash("sha256").update(JSON.stringify(proof)).digest("hex"),
    "150eb790b4d8b90a93a5adfb8e1ca249770e65d4eb06b1cab949a1d5f849902b","Unverified month input");
  const result=structuredClone(input);
  const profile=result.peerProfile;
  Object.assign(profile.methods.pbr,{dates:proof.dates,common:2,own:proof.own,values:proof.values,
    warning:'두 달만 비교해 시기에 따라 차이가 클 수 있어요. JW중외제약은 새 보통주가 상장된 뒤부터 비교했어요. 10월에는 주식 종류가 바뀌어도 순자산 총액은 그대로이고, 남은 우선주는 보통주와 한 주당 같은 몫을 갖는다고 봤어요.'});
  delete profile.digest;
  profile.digest=digest(profile);
  result.inputDigest=digest(['Q5.59',input.inputDigest,profile.digest]);
  return result;
}
