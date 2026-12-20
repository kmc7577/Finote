const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const context=require('../scripts/finote-business-qa.cjs')();
const {B,V,firms,backup,source}=vm.runInContext(`({
 B:FinoteBusiness,V:FinoteBusinessView,backup:webBackup,source:FinoteBusinessEvidence,
 firms:new Map([...pubCompanies(),...companies.filter(c=>!c.demo)].map(c=>[c.code,c]))
})`,context);
const get=code=>B.prepare(firms.get(code));
const close=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<Math.max(1e-6,Math.abs(y)*1e-11),x+' differs from '+y);

test('47 templates and two value decisions, no implicit activation for gated rows',()=>{
 const rows=require('../dist/business-templates.js');
 assert.equal(Object.keys(rows).length,49);
 for(const id of Object.values(B.sets).flat())if(rows[id])assert.ok(!rows[id][3],id);
 for(const [code,[receipt]] of Object.entries(source)){
  const row=vm.runInContext('pubCompanies().find(c=>c.code==="'+code+'")',context);
  assert.equal(row.dart.rcept,receipt);
 }
});
test('Nongshim split before discounts, single compounding, no spill to snacks',()=>{
 const ctx=get('004370'),s=B.compute(ctx,{'0-C-01':1,'0-C-02':1});
 const ramen=35143.155*2990975651/4082094544;
 close(s.sales,35143.155+ramen*.1025);
 close(s.op,1839.3303*s.sales/35143.155);
 close(s.steps[1].delta,0);
 close(s.value,s.x.eps*21.499335324614723);
 const unknown=B.compute(ctx,{'0-C-01':'unknown','V1':'skip'});
 close(unknown.sales,35143.155);close(unknown.scale,1);
 assert.ok(JSON.stringify(V.report(ctx,{V1:'skip'})).includes('답하지 않음'));
});
test('Samsung memory quote applies only to memory, volume and price interact',()=>{
 const ctx=get('005930'),old=B.compute(ctx,{}),x=B.compute(ctx,{'1-M-01':2,'1-M-02':-1});
 const amount=5944634.94*336314110/500626123;
 close(x.sales,5944634.94+.045*amount);
 close(x.op,2742393.51+amount*(.1*2742393.51/5944634.94-.055));
 close(x.x.book.additions-old.x.book.additions,x.x.parentNI-old.x.parentNI);
 const alt=B.select(ctx,'PER');
 assert.equal(alt.plan.questions.at(-1).id,'V1');
 const v=B.compute(alt,{'1-M-01':2,'1-M-02':-1,V1:1,V2:2});
 close(v.sales,x.sales);close(v.x.ni,x.x.ni);
 close(v.value,v.x.commonNI*1e8/5784810000*21.703516682953662*1.1);
});
test('Hyundai changes only vehicles. A PBR answer cannot rewrite prior-year profit',()=>{
 const ctx=B.select(get('005380'),'PBR'),base=B.compute(ctx,{}),v=B.compute(ctx,{'0-A-01':2,'0-A-03':-1,V2:-1});
 close(v.sales,1862544.72+1456318.18*.045);
 close(v.x.book.additions,94459.87+v.x.parentNI);
 close(base.x.book.additions,94459.87+base.x.parentNI);
 close(v.value,v.x.book.bps*1.345218101729114*.9);
});
test('KakaoBank holds securities income and fee amounts, scales credit loss, no industry PBR',()=>{
 const ctx=get('323410'),s=B.compute(ctx,{'0-N-01':1,'0-N-06':1});
 close(s.sales,30862.91+20256.37*.1025);
 const spread=20256.37*.1025*(1-11382.16/24568.60);
 close(s.op,6493.71+spread*(1-5174.78/14106.63)-2438.14*.1025);
 close(s.x.ni,(s.op-93.38)*(1-1597.53/6400.33));
 assert.equal(s.value,null);
});
test('ship orders do not multiply sales, leased properties do not receive fictitious rent',()=>{
 const ship=get('329180'),reit=get('330590');
 assert.equal(ship.plan.questions.length,1);
 assert.equal(ship.plan.questions[0].id,'V2');
 close(B.compute(ship,{'0-O-01':2}).sales,175806.3326);
 assert.equal(reit.plan.questions.length,0);
 assert.equal(B.compute(reit,{}).value,null);
 assert.ok(JSON.stringify(V.report(reit,{})).includes('반기'));
 assert.ok(!JSON.stringify(V.report(reit,{})).includes('연간 공시'));
});
test('new answers survive backup and invalid directions are rejected',()=>{
 const data={current:'ss',custom:[],notes:{},business:{ss:{at:1,method:'PBR',answers:{'0-C-01':'skip'}}}};
 const result=backup.decode(backup.encode(data));
 assert.equal(result.business.ss.answers['0-C-01'],'skip');
 data.business.ss.answers['0-C-01']=9;assert.equal(backup.validate(data),false);
});
test('each supported group separates customer, unit, repeat behavior and pricing',()=>{
 for(const code of ['005930','004370','005380','035420','323410','000020','000050']){
  for(const g of get(code).plan.group){
   assert.ok(g.customer && g.unit && g.frequency && g.pricing);
  }
 }
});
test('entertainment firm with a similar name is not a REIT',()=>{
 assert.ok(!get('369370').plan.hold);
});
test('cosmetics customer is a brand in contract production and a buyer in retail',()=>{
 const retail=get('090430'),factory=get('192820');
 assert.equal(retail.plan.group[0].kind,'repeat');
 assert.equal(factory.plan.group[0].kind,'supply');
 assert.ok(!factory.plan.questions.some(q=>q.id.endsWith('C-01')));
 assert.ok(factory.plan.questions.some(q=>q.id.endsWith('shipments')));
});
test('airline overview supplies an everyday ticket decision, no invented product cell',()=>{
 const ctx=get('091810');
 assert.equal(ctx.plan.questions[0].id,'0-L-01');
 assert.ok(ctx.plan.notes.some(n=>n.includes('개요 첫 부분')));
});
