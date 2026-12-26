'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applyQ4}=require('../landing/scripts/q4.mjs');
const {studies}=require('../landing/scripts/studies.mjs');
const {automatic}=require('../landing/scripts/automatic.mjs');
const {reviewed}=require('../landing/scripts/reviewed.mjs');
const {aligned}=require('../landing/scripts/aligned.mjs');
const {spaced,spacePair}=require('../landing/scripts/spacing.mjs');
const {basis}=require('../landing/lib/product-story.ts');
const current=require('../landing/lib/active-catalog.json');
const baseline=require('../landing/lib/q517-catalog.json');
const {feedbackOption,feedbackKey,changeFeedback,listFeedback}=require('../landing/lib/feedback.ts');
const inputs=[];
for(let n=1;n<=20;n++)for(const patch of require('../landing/q4/'+String(n).padStart(2,'0')+'.json')){
  const historical=require('../landing/q31/'+patch.code+'.json');
  const q4=applyQ4(historical,patch);
  inputs.push(aligned(reviewed(automatic(q4,studies(q4)))));
}
test('원래 눈금 보존과 삼성전자 메모리 두 구간, 예외, 경계',()=>{
  assert.deepEqual(spacePair(.03,.09),[.03,.09]);
  assert.deepEqual(spacePair(.005,.06),[.005,.06]);
  assert.deepEqual(spacePair(.23,.52),[.23,.52]);
  assert.throws(()=>spacePair(0,.1));
  assert.throws(()=>spacePair(.2,.1));
  const q=spaced(inputs.find(d=>d.code==='005930')).questions[3];
  assert.deepEqual(q.calibration.rates.map(x=>Math.round(x*1e4)),[-4671,-1820,0,851,2935,0,0]);
  for(const x of ['4.71','44.56','8.51','29.35'])assert(basis(q,4).includes(x));
  assert(!basis(q,1).includes('44.56'));
  assert(!basis(q,5).includes('좁'));
});
test('Q5.17 기업 200곳의 자료를 유지하고 바뀐 보기만 새 버전으로 읽는다',()=>{
  const gaps=[], changes=new Set();
  let pairs=0,items=0;
  for(const d of inputs){
    const snapshot=structuredClone(d),next=spaced(d);
    assert.deepEqual(d,snapshot);
    assert.equal(d.inputDigest,baseline[d.code].digest);
    assert.equal(next.inputDigest,current[d.code].digest);
    assert.equal(next===d,d.inputDigest===next.inputDigest);
    assert.equal(d.questions.length,next.questions.length);
    for(const [j,q] of next.questions.entries()){
      const p=d.questions[j];
      assert.equal(p.id,q.id);
      const a=p.calibration.rates,b=q.calibration.rates;
      for(const k of [2,5,6])assert.equal(b[k],0);
      for(const [i,k] of [[1,0],[3,4]]){
        const s=Math.abs(a[i]),l=Math.abs(a[k]);
        gaps.push(l-s);
        const x=Math.abs(b[i]),y=Math.abs(b[k]);
        assert(b[i]*a[i]>0 && b[k]*a[k]>0 && s<=x && x<=2*s && x<y && y<=l && y>l/2);
        if(x>=.16)assert(!q.choices[i].includes('조금'));
        if(!p.calibration.n || p.segments)assert.deepEqual(b,a);
        if(l!==y){
          assert(l>3*s && l-s>.06);
          assert.equal(q.calibration.spacing.version,'Q5.18');
          assert.deepEqual(q.calibration.spacing.original,a);
          changes.add(d.code);pairs++;
        }
      }
      if(q.calibration.spacing)items++;
    }
  }
  gaps.sort((a,b)=>a-b);
  assert.deepEqual([inputs.length,gaps.length,changes.size,items,pairs],[200,1672,150,288,368]);
  assert(Math.abs((gaps[835]+gaps[836])/2-.0604693285537647)<1e-12);
});
test('설문 내보내기는 200개사의 실제 문항과 없음, 비교기업을 보관한다',()=>{
  const map=new Map();
  const storage={get length(){return map.size;},key:i=>Array.from(map.keys())[i],
    getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  for(const old of inputs){
    const d=spaced(old);
    const key=feedbackKey(d.code,d.inputDigest);
    let last=null;
    for(const answer of [...d.questions.map(q=>({id:q.id,text:q.question})),
      {id:'peer',text:'어느 회사가 더 비슷할까요?'},{id:'none',text:'어려운 질문은 없었어요'}]){
      last=changeFeedback(storage,key,last,feedbackOption(d.code,d.name,answer));
      assert.equal(last.id,answer.id);
    }
  }
  assert.equal(listFeedback(storage).rows.length,200);
});
