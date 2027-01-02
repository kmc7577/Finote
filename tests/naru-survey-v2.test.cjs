'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {feedbackKey,feedbackOption,changeFeedback,encodeFeedback,listFeedback}=require('../landing/lib/feedback.ts');
process.env.NEXT_PUBLIC_NARU_SURVEY='1';
const {commentError,discardExpiredComment,submit,withdraw,receiptKey,readReceipt,receiptKeys}=require('../landing/lib/survey.ts');

const code='000001', digest='0123456789abcdef', key=feedbackKey(code,digest);
const none=feedbackOption(code,'가상 과자',{id:'none',text:'어려운 질문은 없었어요'});
const hard=feedbackOption(code,'가상 과자',{id:'test',text:'과자를 더 많이 살까요?'});

function sandbox(t) {
  const calls=[];
  const store={
    'naru-analysis-library-v1':'private-memo',
    'naru-product-000001':'private-forecast',
  };
  Object.defineProperties(store,{
    length:{get:()=>Object.keys(store).length},
    key:{value:i=>Object.keys(store)[i]},
    setItem:{value:(key,val)=>{store[key]=val;},writable:true},
    getItem:{value:key=>store[key]??null},
    removeItem:{value:key=>{delete store[key];}},
  });
  Object.defineProperty(globalThis,'localStorage',{value:store,configurable:true});
  t.after(()=>{delete globalThis.localStorage;});
  const fetch=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'/api/naru-survey/v1');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.method,'POST');
    const body=JSON.parse(options.body);
    calls.push(body);
    if (fetch.drop) throw Error('offline');
    return {ok:true,json:async()=>({status:body.action==='withdraw'?'removed':'accepted'})};
  });
  return {calls,store,fetch};
}

test('기존 설문은 consent-v1로 유지하고 이전 수신증으로 보낸 응답을 철회한다',async t=>{
  const {calls,store}=sandbox(t);
  const row=changeFeedback(store,key,null,none);
  await submit(key,row,{comment:' '});
  const {token}=readReceipt(key);
  assert.deepEqual(calls,[{action:'consent-v1',id:'none',code,digest,token}]);
  assert.deepEqual(Object.keys(readReceipt(key)).sort(),['expires','id','state','token']);
  changeFeedback(store,key,row,null);
  assert.deepEqual(receiptKeys(),[key]);
  await withdraw(key,token);
  assert.deepEqual(calls[1],{action:'withdraw',token});
  assert.equal(readReceipt(key),null);
});

test('미응답과 모름을 구분하고 추가 답만 보낸 경우 재시도 시 사용자 선택과 삭제 키를 유지한다',async t=>{
  const {calls,store,fetch}=sandbox(t);
  await assert.rejects(submit(key));
  await assert.rejects(submit(key,undefined,{comment:'  '}));
  await assert.rejects(submit(key,undefined,{business:'none'}));
  assert.equal(readReceipt(key),null);
  assert.equal(calls.length,0);
  fetch.drop=true;
  const extra={business:'unsure',value:'no',again:'yes',comment:'가상 의견 <b>테스트</b>'};
  await assert.rejects(submit(key,undefined,{...extra,memo:'private'}));
  const pending=readReceipt(key);
  const {token}=pending;
  assert.deepEqual(calls,[{action:'consent-v2',id:'',code,digest,token,extra}]);
  assert.equal(pending.state,'pending');
  assert.deepEqual(pending.extra,extra);
  assert.equal(store.getItem(key),null);
  await assert.rejects(submit(key,undefined,{...extra,value:'yes'},token));
  await assert.rejects(submit(key,undefined,extra));
  assert.equal(calls.length,1);
  fetch.drop=false;
  await submit(key,undefined,readReceipt(key).extra,token);
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(readReceipt(key).state,'accepted');
  assert.equal(readReceipt(key).commentSent,true);
  assert.equal(readReceipt(key).extra.comment,undefined);
  assert.ok(!store.getItem(receiptKey(key)).includes(extra.comment));
  await assert.rejects(submit(key,undefined,extra,token));
  fetch.drop=true;
  await assert.rejects(withdraw(key,token));
  assert.equal(readReceipt(key).state,'withdrawing');
  fetch.drop=false;
  await withdraw(key,token);
  await assert.rejects(submit(key,undefined,extra,token));
  assert.deepEqual(calls[2],calls[3]);
  assert.equal(calls.length,4);
  assert.equal(readReceipt(key),null);
});

test('30일 뒤 접수 미확인 의견을 지우고 선택과 삭제 권한은 보존한다',async t=>{
  const {calls,store,fetch}=sandbox(t);
  const row=changeFeedback(store,key,null,none);
  const extra={business:'yes',comment:'가상 의견'};
  fetch.drop=true;
  await assert.rejects(submit(key,row,extra));
  const {token,expires}=readReceipt(key);
  let now=expires-1;
  t.mock.method(Date,'now',()=>now);
  await discardExpiredComment(key);
  assert.equal(readReceipt(key).extra.comment,extra.comment);
  now=expires;
  assert.equal(readReceipt(key).extra.comment,undefined);
  await discardExpiredComment(key);
  assert.ok(!store.getItem(receiptKey(key)).includes(extra.comment));
  assert.deepEqual(readReceipt(key).extra,{business:'yes'});
  assert.equal(readReceipt(key).token,token);
  await assert.rejects(submit(key,row,{business:'yes'},token));
  assert.equal(calls.length,1);
  fetch.drop=false;
  await withdraw(key,token);
  assert.deepEqual(calls[1],{action:'withdraw',token});
  assert.equal(readReceipt(key),null);
  assert.equal(JSON.parse(store.getItem(key)).id,'none');
});

test('다른 탭의 변경과 저장 실패 때 전송하지 않고 추가 답과 키를 분석·설문 내보내기에 넣지 않는다',async t=>{
  const {calls,store}=sandbox(t);
  const original=changeFeedback(store,key,null,none);
  const selected=changeFeedback(store,key,original,hard);
  const extra={comment:'가상 의견'};
  await assert.rejects(submit(key,original,extra));
  await assert.rejects(submit(key,undefined,extra));
  const save=store.setItem;
  store.setItem=()=>{};
  await assert.rejects(submit(key,selected,extra));
  assert.equal(calls.length,0);
  store.setItem=save;
  await submit(key,selected,extra);
  const {token}=readReceipt(key);
  assert.deepEqual(calls,[{action:'consent-v2',code,digest,id:hard.id,token,extra}]);
  const exported=encodeFeedback(listFeedback(store).rows);
  for (const value of [extra.comment,token,'private']) assert.ok(!exported.includes(value));
  assert.equal(store['naru-analysis-library-v1'],'private-memo');
});

test('자유 의견 160자 경계와 연락처·링크·제어문자 제한은 전송 전에 확인한다',async t=>{
  const {calls}=sandbox(t);
  assert.equal(commentError('안녕\n👨‍👧\t가상 의견'),'');
  const comment='🍪'.repeat(160);
  for (const text of [comment+'가','a@b','０１０-００００-００００','가상example.com내용','\u0000','\u200b','\ud800']) {
    assert.ok(commentError(text));
    await assert.rejects(submit(key,undefined,{comment:text}));
  }
  assert.equal(calls.length,0);
  await submit(key,undefined,{comment});
  assert.deepEqual(calls[0].extra,{comment});
});

test('보고서에서 대체 자료를 쓴 방향만 해당 표본과 출처를 표시한다',()=>{
  const {evidence}=require('../landing/lib/product-story.ts');
  const q={calibration:{version:'Q5.4',rates:[-.3,-.12,0,.08,.21,0,0],
    status:['이 방향 자료 부족','이 방향 자료 부족'],n:14,horizon:24,source:'제품 근거',
    fallback:{horizon:24,n:9,source:'시장 표본'}}};
  for(const i of [0,1]){
    assert.match(evidence(q,i),/대체 자료.*9건.*시장 표본/);
    assert.doesNotMatch(evidence(q,i),/14건|제품 근거/);
  }
  for(const i of [2,3,4,5,6])assert.doesNotMatch(evidence(q,i),/대체 자료|시장 표본/);
  assert.match(evidence(q,3),/14건.*제품 근거/);
  q.calibration.version='Q5.2-issuer';
  delete q.calibration.status;
  assert.match(evidence(q,0),/9건.*시장 표본/);
  assert.match(evidence(q,4),/14건.*제품 근거/);
});
