'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {
  changeFeedback,encodeFeedback,feedbackKey,feedbackOption,listFeedback,matchingOption,readFeedback,
  understandingKey,readUnderstanding,saveUnderstanding,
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

test('새 설문은 첫 저장 이후 재선택과 삭제를 막고 새 질문 버전은 별도로 다룬다',()=>{
  const s=storage();
  const original=changeFeedback(s,key,null,answer,true);
  assert.equal(readFeedback(s,key).locked,true);
  assert.throws(()=>changeFeedback(s,key,original,none,true));
  assert.throws(()=>changeFeedback(s,key,original,null));
  assert.equal(readFeedback(s,key).id,answer.id);
  const next=feedbackKey(code,'1111111111111111');
  assert.equal(changeFeedback(s,next,null,none,true).id,'none');
  assert.equal(listFeedback(s).rows.length,2);
});

test('기존 기기 전용 이해도 응답만 있어도 조회하고 난이도와 함께 내보낸다',()=>{
  const s=storage(), local=understandingKey(code,digest);
  assert.equal(local,'naru-local-understanding:000001:abcdef0123456789');
  assert.equal(readUnderstanding(s,local),null);
  s.setItem(local,'understand:partly');
  const previous=readUnderstanding(s,local);
  assert.deepEqual(listFeedback(s),{rows:[previous],skipped:0});
  assert.equal(previous.text,'결과는 알겠지만 이유가 헷갈려요');
  assert.equal(previous.locked,true);
  assert.equal(previous.localOnly,true);
  assert.equal(saveUnderstanding(s,local,'understand:clear').id,'understand:partly');
  assert.equal(s.getItem(local),'understand:partly');
  assert.throws(()=>changeFeedback(s,local,previous,null));
  assert.throws(()=>readFeedback(s,local));
  const saved=changeFeedback(s,key,null,none,true);
  const {rows,skipped}=listFeedback(s);
  assert.equal(skipped,0);
  assert.equal(rows.length,2);
  assert.deepEqual(JSON.parse(encodeFeedback(rows)).responses,[
    {code,digest,...none,savedAt:saved.savedAt},
    {code,digest,id:'understand:partly',text:previous.text},
  ]);
});

test('이해도는 버전별 최초 선택만 저장하고 손상·저장 실패 시 기존 기록을 보존한다',()=>{
  const s=storage(), base=understandingKey(code), current=understandingKey(code,digest);
  assert.equal(saveUnderstanding(s,base,'understand:unread').id,'understand:unread');
  assert.equal(saveUnderstanding(s,current,'understand:unclear').id,'understand:unclear');
  assert.equal(listFeedback(s).rows.length,2);
  assert.throws(()=>saveUnderstanding(s,key,'understand:clear'));
  assert.throws(()=>saveUnderstanding(s,understandingKey('000002'),'unknown'));
  s.setItem(base,'private-memo');
  assert.throws(()=>saveUnderstanding(s,base,'understand:clear'));
  assert.equal(s.getItem(base),'private-memo');
  const {rows,skipped}=listFeedback(s);
  assert.equal(skipped,1);
  assert.equal(rows.length,1);
  assert.ok(!encodeFeedback(rows).includes('private'));
  s.setItem=()=>{};
  assert.throws(()=>saveUnderstanding(s,understandingKey('000002'),'understand:clear'));
});
