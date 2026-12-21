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
 const ctx=B.prepare(firms.get('005930'),false,4),old=B.compute(ctx,{}),x=B.compute(ctx,{'1-M-01':2,'1-M-02':-1});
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
 close(v.sales,1862544.72+1456318.18*20546829/78766791*.045);
 const legacy=B.prepare(firms.get('005380'),false,2);
 close(B.compute(legacy,{'0-A-01':2,'0-A-03':-1}).sales,1862544.72+1456318.18*.045);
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
 assert.equal(factory.plan.group[0].pattern,'brand');
 assert.ok(factory.plan.questions.some(q=>q.id.endsWith('B-07')));
});
test('airline overview supplies an everyday ticket decision, no invented product cell',()=>{
 const ctx=get('091810');
 assert.equal(ctx.plan.questions[0].id,'0-L-03');
 assert.ok(ctx.plan.notes.some(n=>n.includes('개요 첫 부분')));
});

test('the common catalog uses one independent set per model and preserves the former path',()=>{
 const expected={
  brand:['192820','161890'],supply:['001440','093380'],parts:['012330'],equipment:['140860'],
  input:['101490'],freight:['000120'],store:['004170'],air:['272450'],game:['036570'],
  course:['133750'],service:['347740'],ads:['010470'],pharmacy:['000100']
 };
 const used=new Set();
 for(const [key,[title,ids,formula,reason]] of Object.entries(B.patterns)){
  assert.ok(title&&reason&&formula.split(' × ').length===ids.length,key);
  assert.equal(new Set(ids.map(id=>B.record(id)[0])).size,ids.length);
  for(const id of ids){
   const [,label,hint,hold]=B.record(id);
   assert.ok(label&&hint&&!hold&&!/2025|증가할까요|늘어날까요/.test(label),id);
   used.add(id);
  }
  for(const code of expected[key]||[]){
   const p=get(code);
   assert.equal(p.plan.group[0].pattern,key);
   const old=B.prepare(firms.get(code),true),a=B.compute(old,{}),b=B.compute(p,{});
   close(a.sales,b.sales);
   if(a.value!==null)close(a.value,b.value);
   const changed=Object.fromEntries(ids.map((id,i)=>['0-'+id,[1,-1,2,-2][i]]));
   const calc=B.compute(p,changed);
   const ratio=ids.length===4 ? .987525 : 1.09725;
   close(calc.sales,b.sales+b.steps[0].amount*(ratio-1));
   close(calc.op,calc.sales*b.op/b.sales);
   assert.ok(JSON.stringify(V.report(p,changed)).includes(formula));
  }
 }
 for(const id of Object.keys(B.drivers))assert.ok(used.has(id),id);
});
test('retired aggregate is not applied twice, a pre-expansion draft retains its original question',()=>{
 const c=firms.get('192820'),expanded=get(c.code),old=B.prepare(c,true);
 assert.equal(old.plan.questions[0].id,'0-shipments');
 const before=B.compute(old,{}),answers={'0-shipments':2};
 close(B.compute(old,answers).sales,before.sales+.10*before.steps[0].amount);
 close(B.compute(expanded,answers).sales,before.sales);
 const state=vm.runInContext('state',context);
 state.business[c.id]={at:0,answers};
 assert.ok(V.view(c).includes('고객사에 납품할 수량'));
 state.business[c.id]={at:0,answers:{},revision:2};
 assert.ok(V.view(c).includes('생산을 맡기는 브랜드 수'));
 delete state.business[c.id];
});
test('more frequent smaller orders, a narrower business and value-only toggles',()=>{
 const p=get('000120'),old=B.compute(p,{});
 const x=B.compute(p,{'0-F-04':2,'0-F-05':-1,'V1':1});
 close(x.sales,old.sales+37457.35628*.045);
 close(x.value,x.x.eps*p.refs.PER.multiple*1.1);
 const neutral=B.compute(p,{'0-F-04':'unknown','0-F-05':'skip','V1':'skip'});
 close(neutral.value,old.value);
 const loss=get('272450'),more=B.compute(loss,{'0-L-03':1});
 assert.ok(more.op<B.compute(loss,{}).op&&more.value<B.compute(loss,{}).value);
 assert.ok(V.view(firms.get('272450')).includes('손실도 커져요'));
 assert.ok(JSON.stringify(V.report(loss,{'0-L-03':1})).includes('손실도 커져요'));
 assert.ok(!V.view(firms.get('192820')).includes('손실도 커져요'));
});
test('a multi-business route stays compact and avoids both baskets and their components',()=>{
 for(const code of ['005930','035420','004370','259960','011200']){
  const plan=get(code).plan;
  assert.ok(plan.group.length>1&&plan.questions.length<=10);
  assert.ok(plan.group.every(g=>!g.pattern));
 }
});
test('same-date treasury reconciliation repairs a missing denominator, older drafts remain unchanged',()=>{
 const c=firms.get('000040'),ctx=get(c.code),prev=B.prepare(c,false,2);
 assert.equal(prev.kind,null);
 assert.equal(ctx.kind,'PBR');
 assert.equal(ctx.p.base.units,86375184-11608);
 assert.equal(ctx.p.base.book.asOf,ctx.h.end);
 close(ctx.p.base.book.bps,ctx.p.base.book.parent/86363576);
 assert.match(JSON.stringify(V.report(ctx,{})),/유통 86,363,576주/);
 const row=vm.runInContext("FinoteShareTotals['000040']",context);
 for(const [i,bad] of [[0,'20250101000000'],[1,'2024-12-31'],[3,0]]){
  const saved=row[i];
  try{row[i]=bad;assert.equal(get(c.code).kind,null);}finally{row[i]=saved;}
 }
});
test('cross-section matches reuse drivers without changing a revision 2 answer',()=>{
 for(const [code,key] of Object.entries({'053800':'license','199480':'license','000520':'prescription',
  '200470':'processing','234340':'payment','030000':'ads','282330':'store','001210':'supply'})){
  const ctx=B.prepare(firms.get(code),false,3),plan=ctx.plan;
  assert.equal(plan.group[0].pattern,key);
  assert.equal(get(code).plan.group[0].pattern,({license:'software',prescription:'pharmacySales'})[key]||key);
  assert.ok(plan.notes.some(n=>n.includes('자째')));
  assert.equal(plan.questions.filter(q=>q.variable!=='valuation').length,B.patterns[key][1].length);
 }
 for(const code of ['001130','035720','066570'])assert.equal(get(code).plan.group[0].kind,'general');
 for(const code of ['394280','419120'])assert.notEqual(get(code).plan.group[0].pattern,'license');
 const c=firms.get('000520'),state=vm.runInContext('state',context);
 try{
  state.business[c.id]={at:0,answers:{'0-volume':1},revision:2};
  assert.match(V.view(c),/전체 수량이나 이용 건수/);
  assert.equal(B.compute(get(c.code),{'0-volume':1}).sales,get(c.code).h.row[1]);
  state.business[c.id]={at:0,answers:{},revision:3};
  assert.match(V.view(c),/병원이나 약국 수/);
 }finally{delete state.business[c.id];}
});
test('industry comparisons use the correct market and never substitute for bank or holding-company peers',()=>{
 const c=get('030000');
 assert.equal(c.refs.PER.sector,'일반서비스');
 assert.match(JSON.stringify(V.report(c,{})),/산업분류 코드/);
 for(const code of ['323410','003550'])assert.equal(get(code).refs.PBR,null);
 for(const code of ['003540','039490'])assert.equal(get(code).refs.PBR.sector,'증권');
 for(const ksic of ['651','652']){
  const ref=vm.runInContext(`industryMultipleFor({ksic:'${ksic}',market:'KOSPI'},'PBR')`,context);
  assert.equal(ref.sector,'보험');
 }
});
test('item pairs apply to distinct, reconciled revenue slices with no extra total',()=>{
 for(const code of ['005380','000270','000020']){
  const ctx=get(code),g=ctx.plan.group;
  assert.equal(g.length,2);
  assert.equal(ctx.plan.questions.length,5);
  assert.ok(g[0].weight+g[1].weight<1);
  const base=B.compute(ctx,{}),a=B.compute(ctx,{['0-'+g[0].ids[0]]:2,['1-'+g[1].ids[1]]:-1});
  const amt=code==='000020'?[826.17,578.58]:code==='005380'?
   [20546829,40474018].map(n=>n/78766791*1456318.18):[8289084,42830165].map(n=>n/65148676*1089825.53);
  close(a.sales,base.sales+amt[0]*.1-amt[1]*.05);
  assert.match(JSON.stringify(V.report(ctx,{})),code==='000020'?/다른 약과 의료기기/:/해외 공장/);
 }
});
test('factory sockets are delivered to a plant, never counted per finished device',()=>{
 for(const code of ['080580','098120','101160','252990']){
  const g=get(code).plan.group[0];
  assert.equal(g.pattern,'supply');
  assert.ok(!g.ids.includes('B-11'));
  assert.match(JSON.stringify(V.report(get(code),{})),/공장에서 쓰는 제품/);
  assert.equal(B.prepare(firms.get(code),false,2).plan.group[0].pattern,'parts');
 }
 assert.equal(get('024850').plan.group[0].pattern,'parts');
});

test('v4 uses one chain per sale, v3 restores the earlier total and cursor',()=>{
 const state=vm.runInContext('state',context);
 const ids=vm.runInContext('Object.keys(FinoteTemplates)',context);
 assert.ok(Object.keys(B.drivers).every(k=>!ids.includes(k)));
 for(const [code,pattern] of Object.entries({'032350':'travel','079160':'cinema','253450':'studio','187220':'testing',
   '002700':'outlet','030520':'software','002800':'pharmacySales','072870':'lessons'})){
  const c=firms.get(code),ctx=get(code),g=ctx.plan.group[0];
  assert.equal(g.pattern,pattern);
  assert.ok(g.source&&ctx.plan.links.some(l=>l.url.startsWith('https://kind.krx.co.kr/')));
  assert.ok(V.view(c).includes('거래소 주요제품'));
  const prior=B.prepare(c,false,3);
  const old=prior.plan.questions[1];
  try{
   state.business[c.id]={revision:3,answers:{[old.id]:1},at:1};
   assert.ok(V.view(c).includes(old.label));
  }finally{delete state.business[c.id];}
  const base=B.compute(ctx,{});
  const changed=B.compute(ctx,Object.fromEntries(g.ids.map((id,i)=>['0-'+id,[1,2,-1,-2][i]])));
  close(changed.sales,base.sales*(1+g.weight*(1.05*1.1*.95*.9-1)));
  close(B.compute(ctx,{'0-volume':2,'0-S-11':2,'0-P-08':2}).sales,base.sales);
 }
});
test('a verified segment only moves its own share and cannot silently become the whole company',()=>{
 const ctx=get('032350'),base=B.compute(ctx,{}),x=B.compute(ctx,{'0-T-01':1});
 close(x.sales-base.sales,base.sales*.05*89141435/653447659);
 assert.match(JSON.stringify(V.report(ctx,{})),/표 578.*13.64%/);
 const family=vm.runInContext("FinoteFamilies['032350']",context);
 const [receipt,,,,scope]=family,total=scope[4];
 try{
  scope[4]=total*2;
  assert.equal(get('032350').plan.group.length,0);
  assert.equal(get('032350').kind,null);
  scope[4]=total;
  family[0]='20250101000000';
  assert.equal(get('032350').plan.group[0].kind,'general');
 }finally{scope[4]=total;family[0]=receipt;}
});
test('annual net and minority differences are opt-in, with no fabricated parent or reinvestment share',()=>{
 for(const code of ['009270','013720']){
  const ctx=get(code),b=ctx.p.base,previous=B.prepare(firms.get(code),false,3);
  assert.equal(previous.kind,null);
  assert.equal(ctx.kind,'PBR');
  const initial=B.compute(ctx,{}),changed=B.compute(ctx,{[ctx.plan.questions[0].id]:1});
  close(initial.x.ni,b.net);
  if(code==='009270'){
   close(changed.x.parentNI-changed.x.ni,b.parentNI-b.net);
   assert.match(changed.x.netRule,/다른 주주 몫/);
   assert.equal(changed.x.fcfe,null);
   assert.ok(changed.x.yearPath.every(s=>s.fcfe==null));
   const incomplete={...ctx,p:{...ctx.p,base:{...b,parentNI:null}}};
   assert.equal(B.compute(incomplete,{}).x.parentNI,null);
  }else{
   close(changed.x.ni-initial.x.ni,changed.op-initial.op);
   assert.match(changed.x.netRule,/일회성/);
  }
  close(changed.x.book.additions-initial.x.book.additions,changed.x.parentNI-initial.x.parentNI);
 }
});

test('retired sheet ID S-02 is read only as a previous service answer',()=>{
 const c=firms.get('347740'),old=B.prepare(c,false,3),fresh=get(c.code);
 assert.equal(old.plan.questions[0].id,'0-S-02');
 assert.equal(fresh.plan.questions[0].id,'0-S-15');
 const base=B.compute(fresh,{});
 close(B.compute(fresh,{'0-S-02':2}).sales,base.sales);
 close(B.compute(old,{'0-S-02':2}).sales,B.compute(fresh,{'0-S-15':2}).sales);
});
test('v4 keeps existing segment boundaries and factory-use exceptions',()=>{
 for(const [code,ratio] of [['003490',23970496/25225542],['128940',1134973905/1547531099]]){
  const ctx=get(code),previous=B.prepare(firms.get(code),false,3);
  close(ctx.plan.group[0].weight,ratio);
  close(previous.plan.group[0].weight,ratio);
  assert.equal(ctx.plan.questions.length,5);
 }
 for(const code of ['122990','131290']){
  const ctx=get(code);
  assert.notEqual(ctx.plan.group[0].pattern,'parts');
  assert.ok(ctx.plan.notes.some(n=>n.includes('공장에서 쓰는 제품')));
  assert.ok(ctx.plan.notes.every(n=>!n.includes('거래소 목록')));
 }
});

test('Samsung pilot identifies each product without the step heading and keeps existing analyses intact',()=>{
 const c=firms.get('005930'),drafts=context.state||vm.runInContext('state',context);
 const original=drafts.business;
 try{
  drafts.business={};
  const ctx=V.context(c);
  assert.equal(ctx.revision,5);
  const products=[/갤럭시.*사람 수/,/갤럭시.*내는 돈/,/한 대.*메모리 용량/,/같은 용량의 삼성 메모리.*가격/,/삼성 TV.*사람 수/,/삼성 TV.*내는 돈/,/삼성전자.*이익/];
  assert.equal(ctx.plan.questions.length,products.length);
  for(const [at,product] of products.entries()){
   drafts.business[c.id]={revision:5,at,answers:{}};
   const screen=V.view(c),heading=screen.match(/id="biz-ask">([^<]+)/)[1];
   assert.match(heading,product);
   assert.ok(heading.includes(ctx.h.target.slice(0,4)));
   if(at<6)assert.match(heading,/최근 1년/);
   if(at===2)assert.match(screen,/AI로 사진.*서버.*삼성전자.*삼성 메모리 전체 판매량/);
  }
  const answers={'1-M-01':-2,'1-M-03':2,'1-M-02':-1};
  const amount=5944634.94*336314110/500626123;
  const x=B.compute(ctx,answers);
  close(x.sales,5944634.94+.045*amount);
  close(x.op,2742393.51+amount*(.1*2742393.51/5944634.94-.055));
  assert.equal(Math.round(x.value),437334);
  assert.equal(Math.round(B.compute(ctx,{'1-M-03':1}).value),442589);
  const written=JSON.stringify(V.report(ctx,answers));
  assert.match(written,/기기 대수와 삼성의 판매 비중.*컴퓨터 한 대에 들어가는 메모리 용량/);
  assert.doesNotMatch(written,/기기마다 쓰는 양 유지|기기의 생산 대수/);
  const alternate=B.select(ctx,'PER');
  assert.match(alternate.plan.questions.at(-1).comparison,/삼성전자.*꾸준히/);
  close(B.compute(alternate,answers).sales,x.sales);
  drafts.business[c.id]={revision:4,at:2,answers};
  const old=V.context(c);
  assert.match(V.view(c),/기기의 생산 대수/);
  close(B.compute(old,answers).sales,5944634.94+(.9*.95-1)*amount);
  assert.doesNotMatch(JSON.stringify(V.report(old,answers)),/AI로 사진|한 대에 들어가는 메모리 용량/);
  assert.equal(get('000660').revision,4);
 }finally{drafts.business=original;}
});
