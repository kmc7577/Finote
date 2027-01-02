'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  mergeLibrary, changeEntry, encodeLibrary, decodeLibrary, readLibrary, snapshot,
  compatible, draftKey, libraryKey, newId,
} = require('../landing/lib/analysis-library.ts');

function storage() {
  const rows = new Map([['finote-preview-03','legacy'],['naru-product-000001','draft']]);
  return {getItem:key=>rows.get(key)??null, setItem:(key,value)=>rows.set(key,value)};
}
const input = {
  code:'000001', name:'가상 과자', receipt:'20260101000000', period:'2025년', target_period:'2026년',
  peerProfile:{digest:'1111111111111111',peers:['000002'],names:['가상 기업']},
  questions:['수량','가격','횟수'].map(id=>({id:'q'+id.length+id.codePointAt(0),question:id,active:true,
    choices:['많이 줄어요','줄어요','비슷해요','늘어요','많이 늘어요','모름','건너뛰기']})),
};
const product = '2222222222222222';
function record() {
  const answers = Object.fromEntries(input.questions.map((q,i)=>[q.id,[3,5,6][i]]));
  const report = {method:'per',salesWon:105e8,opWon:10.5e8,netWon:8.4e8,comparison:{},
    valuation:{value:12600,reason:'예상 한 주당 이익 840원에 15배를 적용했어요.'}};
  return {id:newId(),savedAt:Date.now(),name:input.name,code:input.code,note:'다음 실적 확인',
    analysis:snapshot(input,product,answers,{choice:'000002',report})};
}

test('저장과 복원은 답, 비교 선택, 방법과 결과를 보존하고 다른 탭의 초안을 사용하지 않는다',()=>{
  const source=record();
  const [copy]=decodeLibrary(encodeLibrary([source]));
  assert.deepEqual(copy,source);
  assert.deepEqual(Object.values(copy.analysis.answers),[3,5,6]);
  assert.equal(copy.analysis.value,8.4e8/1000000*15);
  assert.equal(copy.analysis.comparison,'가상 기업');
  assert.ok(compatible(copy,input,product));
  assert.ok(!compatible(copy,input,'3333333333333333'));
  assert.ok(!compatible(copy,{...input,receipt:'20260101000001'},product));
  assert.ok(!compatible(copy,{...input,peerProfile:undefined},product));
  assert.ok(!compatible(copy,{...input,questions:input.questions.slice(1)},product));
  assert.equal(draftKey(input,'d000001'),'naru-product-000001');
  const first=draftKey(input,'saved/1/d000001');
  assert.notEqual(first,draftKey(input,'d000001'));
  assert.notEqual(first,draftKey(input,'saved/2/d000001'));
});

test('중복 복원과 오래된 탭의 수정이 최신 메모를 덮어쓰지 않는다',()=>{
  const store=storage(), first=record(), note={...record(),analysis:null};
  assert.equal(mergeLibrary(store,[first]),1);
  changeEntry(store,first,'수정한 메모');
  assert.equal(mergeLibrary(store,[first,note]),1);
  assert.throws(()=>changeEntry(store,first,'다른 내용'));
  assert.throws(()=>changeEntry(store,first,null));
  changeEntry(store,note,null);
  assert.deepEqual(readLibrary(store),[{...first,note:'수정한 메모'}]);
  assert.equal(store.getItem('finote-preview-03'),'legacy');
  assert.equal(store.getItem('naru-product-000001'),'draft');
});

test('복원은 손상된 기록, 중복 ID, 다른 버전, 저장 실패를 그대로 둔다',()=>{
  const store=storage(), first=record();
  const raw=encodeLibrary([first]);
  const invalid={...first,analysis:{...first.analysis,answers:{x:9}}};
  assert.throws(()=>decodeLibrary(raw.replace('"version":1','"version":2')));
  assert.throws(()=>encodeLibrary([first,first]));
  assert.throws(()=>encodeLibrary([invalid]));
  assert.throws(()=>encodeLibrary([{...first,extra:'x'}]));
  store.setItem(libraryKey,'{');
  assert.throws(()=>mergeLibrary(store,[first]));
  assert.equal(store.getItem(libraryKey),'{');
  store.setItem(libraryKey,raw);
  store.setItem=()=>{throw Error('quota');};
  assert.throws(()=>changeEntry(store,first,null));
  assert.equal(store.getItem(libraryKey),raw);
});

test('계산 보류 시 0원 대신 보류 사유를 남긴다',()=>{
  const row=record();
  row.analysis=snapshot(input,product,row.analysis.answers,{
    choice:'skip',blocked:'이익 자료가 더 필요해요.',
    report:{method:'per',salesWon:10,opWon:0,netWon:-1,valuation:{value:null}},
  });
  const [copy]=decodeLibrary(encodeLibrary([row]));
  assert.equal(copy.analysis.value,null);
  assert.equal(copy.analysis.reason,'이익 자료가 더 필요해요.');
  assert.equal(copy.analysis.op,0);
});
