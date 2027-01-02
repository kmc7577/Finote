import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {addOctober} from '../../landing/scripts/peer-months.mjs';

test('No migration without documented evidence or for another company',()=>{
  const input={code:'002390'};
  assert.equal(addOctober(input,null),input);
  const other={code:'005930'};
  assert.equal(addOctober(other,{}),other);
  assert.throws(()=>addOctober(input,{}));
});
test('Only verified October values may be added once. Study and old answers stay immutable',
  {skip:!process.env.NARU_Q559_FILE},()=>{
    const load=p=>JSON.parse(readFileSync(p,'utf8'));
    const read=id=>load(new URL('../../landing/public/engine/studies/002390-'+id+'.json',import.meta.url));
    const old=read('41865161316e11c7'),proof=load(process.env.NARU_Q559_FILE);
    const copy=structuredClone(old),next=addOctober(old,proof);
    assert.deepEqual(copy,old);
    assert.deepEqual(next,read('e83ee9ab94c46765'));
    assert.deepEqual(next.questions,old.questions);
    assert.throws(()=>addOctober(next,proof));
    assert.throws(()=>addOctober(old,{...proof,dates:['20260930','20261130']}));
    assert.throws(()=>addOctober(old,{...proof,own:0}));
    assert.throws(()=>addOctober(old,{...proof,extra:true}),/Unverified month/);
  });
