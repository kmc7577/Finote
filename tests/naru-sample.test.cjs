'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {run,rate,build,replace}=require('../scripts/naru-sample.cjs');
const {render,templates}=require('../scripts/naru-sample-templates.cjs');
const rows=require('../scripts/naru-sample-data.cjs');
const sample=run();
test('모든 문항은 등록된 양식과 사업 입력에서 재현된다',()=>{
  assert.equal(new Set(sample.results.map(s=>s.company.code)).size,30);
  const used=new Set();
  for(const [n,s] of sample.results.entries()){
    const p=build(rows[n]);
    for(const item of s.items){
      const t=templates.get(item.template);
      used.add(t.id);
      const target=item.v?s.company.name:rows[n][1].split('|')[item.i];
      assert.equal(render(t,target,s.company.period,s.company.target),item.text);
      assert.equal(t.hint,item.hint);
      assert.equal(t.source,p.p.questions.concat(p.p.valuation||[]).find(q=>q.key===item.key).id);
      assert(!rows.some(([code])=>t.text.includes(code)||t.hint.includes(code)));
    }
  }
  assert.equal(used.size,templates.size);
  assert.throws(()=>render(templates.get('C-01'),'완성된 문장인가요?','2025년','2027년'));
  assert.throws(()=>render({text:'{누락}'},'사과','2025년','2027년'));
});
test('전년 추정치와 당년 대조값을 분리하고 비교군과 결측을 보존한다',()=>{
  const cases=sample.results;
  assert.equal(cases.filter(s=>s.analysis).length,28);
  assert.equal(cases.filter(s=>s.past).length,20);
  const nav=cases.find(s=>s.company.code==='035420');
  assert.equal(nav.last[0],3946166/10737719);
  assert.equal(nav.observed[1],3688407/12035007);
  assert.equal(nav.analysis.joint,undefined);
  assert.throws(()=>replace(build(rows[0]).p,[.4,.7,.1]));
  assert.equal(cases.at(-1).base.value,null);
  assert(cases.at(-1).items.every(q=>q.status==='실적만'&&q.delta===null));
  assert(cases.flatMap(s=>s.items).filter(q=>q.delta<0).every(q=>q.status==='방향 보류'));
  const samyang=cases.find(s=>s.company.code==='003230');
  assert(Math.abs(samyang.items[0].delta/(samyang.before-samyang.base.value)-2155518/2351785)<1e-5);
});
test('서버 수와 대당 용량은 한 번만 곱하고 실제 응답과 구분한다',()=>{
  const s=sample.results[0];
  assert.equal(s.items.filter(q=>!q.engine).length,2);
  const r=sample.bounds[5];
  assert(Math.abs(r[3]-s.base.sales*336314110/500626123*.1025)<1e-6);
  assert.equal(sample.bounds[4][3],0);
  assert.equal(sample.bounds[1][4],sample.bounds[3][4]);
});
test('잠정 경계값은 원 단위 반올림 전에 판정한다',()=>{
  assert.deepEqual([.03,.03001,.07,.07001,.15,.15001,null].map(rate),
    ['안정','주의','주의','범위 표시','범위 표시','단일값 보류','산정 보류']);
});
