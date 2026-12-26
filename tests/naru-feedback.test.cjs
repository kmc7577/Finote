'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {
  changeFeedback,encodeFeedback,feedbackKey,feedbackOption,listFeedback,matchingOption,readFeedback,
}=require('../landing/lib/feedback.ts');

function storage(){
  const items=new Map([['naru-analysis-library-v1','private-memo'],['naru-product-000001','private-draft']]);
  return {
    get length(){return items.size;},
    key:i=>[...items.keys()][i]??null,
    getItem:key=>items.get(key)??null,
    setItem:(key,value)=>items.set(key,value),
    removeItem:key=>items.delete(key)
  };
}

const code='000001', name='가상 과자', digest='abcdef0123456789';
const key=feedbackKey(code,digest);
const options=[{id:'q1',text:'과자를 더 많이 살까요?'},{id:'none',text:'어려운 질문은 없었어요'}];
const answer=feedbackOption(code,name,options[0]);
const none=feedbackOption(code,name,options[1]);

test('설문 미응답, 응답 저장, 어려운 질문 없음으로 수정, 재조회와 삭제를 구분한다',()=>{
  const store=storage();
  assert.equal(key,'naru-feedback-v1-000001:abcdef0123456789');
  assert.equal(readFeedback(store,key),null);
  changeFeedback(store,key,null,answer);
  const saved=readFeedback(store,key);
  assert.equal(saved.text,'가상 과자 (000001) · 가장 어려웠던 질문 — 과자를 더 많이 살까요?');
  assert.ok(saved.savedAt>0);
  assert.equal(matchingOption(saved,code,name,options,digest),options[0]);
  changeFeedback(store,key,saved,none);
  const changed=readFeedback(store,key);
  assert.equal(changed.text,'가상 과자 (000001) · 어려운 질문은 없었어요');
  assert.equal(matchingOption(changed,code,name,options,digest),options[1]);
  assert.equal(listFeedback(store).rows.length,1);
  changeFeedback(store,key,changed,null);
  assert.equal(store.getItem(key),null);
  assert.equal(store.getItem('naru-analysis-library-v1'),'private-memo');
});

test('기존 회사·버전 키를 유지하고 버전이나 문안이 달라진 질문에 이전 응답을 배정하지 않는다',()=>{
  const store=storage();
  const classic='naru-feedback-v1-000001';
  const old='naru-feedback-v1-000001:1111111111111111';
  const text=JSON.stringify({id:'q1',text:'가상 과자 (000001) · 가장 어려웠던 질문 — 과자를 더 많이 살까요?'});
  for (const oldKey of [classic,old]) {
    store.setItem(oldKey,text);
    const previous=readFeedback(store,oldKey);
    const version=oldKey.split(':')[1];
    assert.equal(matchingOption(previous,code,name,options,version),options[0]);
    assert.ok(!matchingOption(previous,code,name,options,digest));
    assert.ok(!matchingOption(previous,code,name,[{id:'q1',text:'과자가 비싸질까요?'}],version));
    assert.ok(!matchingOption(previous,code,name,[{id:'q2',text:options[0].text}],version));
    assert.ok(!matchingOption(previous,code,name,options.slice(1),version));
  }
  assert.equal(readFeedback(store,key),null);
  changeFeedback(store,key,null,none);
  const {rows}=listFeedback(store);
  assert.equal(rows.length,3);
  assert.equal(rows[0].key,key);
  changeFeedback(store,old,rows.find(r=>r.key===old),null);
  assert.equal(store.getItem(classic),text);
  assert.equal(store.getItem(old),null);
  assert.equal(readFeedback(store,key).id,'none');
});

test('응답 목록은 손상된 기록을 보존하고 내보내기는 설문 필드만 포함한다',()=>{
  const store=storage();
  const invalid='naru-feedback-v1-000001';
  store.setItem(invalid,'{');
  store.setItem(key,JSON.stringify({...answer,note:'private-note'}));
  const {rows,skipped}=listFeedback(store);
  assert.equal(skipped,1);
  assert.equal(rows.length,1);
  assert.deepEqual(JSON.parse(encodeFeedback(rows)),{
    format:'naru-feedback',version:1,responses:[{code,digest,...answer}],
  });
  assert.throws(()=>changeFeedback(store,invalid,null,none));
  assert.equal(store.getItem(invalid),'{');
});

test('다른 탭의 변경을 덮어쓰거나 삭제하지 않고 권한·용량 오류와 조용한 실패를 감지한다',()=>{
  const store=storage();
  const saved=changeFeedback(store,key,null,answer);
  const newer=changeFeedback(store,key,saved,none);
  assert.throws(()=>changeFeedback(store,key,saved,null));
  assert.throws(()=>changeFeedback(store,key,saved,answer));
  store.setItem=()=>{throw Error('quota');};
  assert.throws(()=>changeFeedback(store,key,newer,answer));
  store.setItem=store.removeItem=()=>{};
  assert.throws(()=>changeFeedback(store,key,newer,answer));
  assert.throws(()=>changeFeedback(store,key,newer,null));
  assert.deepEqual(readFeedback(store,key),newer);
  store.getItem=()=>{throw Error('denied');};
  assert.throws(()=>readFeedback(store,key));
  assert.throws(()=>changeFeedback(store,key,newer,null));
});
