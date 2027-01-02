'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {feedbackKey}=require('../landing/lib/feedback.ts');
process.env.NEXT_PUBLIC_NARU_SURVEY='1';
const {submit,withdraw,readReceipt,receiptKey}=require('../landing/lib/survey.ts');

const key=feedbackKey('000001','0123456789abcdef');
const token='a'.repeat(64);
const pending={token,state:'pending',expires:Date.now()+86400000,id:''};

function sandbox(t,raw) {
  const store=new Map([[receiptKey(key),raw]]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
  }});
  t.after(()=>{delete globalThis.localStorage;});
  const calls=[];
  t.mock.method(globalThis,'fetch',async (_,options)=>{
    calls.push(JSON.parse(options.body));
    return {ok:true,json:async()=>({status:'removed'})};
  });
  return {store,calls};
}

test('빈 기록이나 잘못된 삭제 키를 새 전송으로 덮어쓰지 않는다',async t=>{
  const {store,calls}=sandbox(t,'');
  for (const raw of ['',JSON.stringify({...pending,token:[token]})]) {
    store.set(receiptKey(key),raw);
    assert.throws(()=>readReceipt(key));
    await assert.rejects(submit(key,undefined,{business:'yes'}));
    assert.equal(store.get(receiptKey(key)),raw);
  }
  assert.deepEqual(calls,[]);
});

test('손상된 추가 답은 재전송하지 않고 기존 삭제 키만 보내 철회한다',async t=>{
  const {store,calls}=sandbox(t,'');
  for (const extra of [null,[],{}, {business:'invalid',comment:'가상 의견'}]) {
    store.set(receiptKey(key),JSON.stringify({...pending,extra}));
    const receipt=readReceipt(key);
    assert.equal(receipt.invalidExtra,true);
    assert.equal(receipt.extra,undefined);
    await assert.rejects(submit(key,undefined,{business:'yes'},receipt.token));
    await withdraw(key,receipt.token);
    assert.deepEqual(calls.pop(),{action:'withdraw',token});
    assert.equal(readReceipt(key),null);
  }
  assert.deepEqual(calls,[]);
});

test('접수 완료 또는 철회 중인 기록에 남은 자유 의견은 표시하지 않는다',t=>{
  const {store}=sandbox(t,'');
  for (const state of ['accepted','withdrawing']) {
    store.set(receiptKey(key),JSON.stringify({...pending,state,extra:{again:'no',comment:'가상 의견'}}));
    assert.deepEqual(readReceipt(key).extra,{again:'no'});
  }
});
