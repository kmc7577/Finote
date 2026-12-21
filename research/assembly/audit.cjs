'use strict';
const {plan,forms,rules,report,data,near}=require('./pilot.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const totals={companies:0,candidates:0,locked:0,active:0,linked:0,financial:0,value:0,five:0,fiveValue:0,allLocked:0,choices:0,loss:0,proxy:0};
const rows=[],finite=Number.isFinite;
assert(data.length===300&&new Set(data.map(r=>r.code)).size===300);
const scale=[-2,-1,0,1,2,'unknown','skip'];
const fill=(p,v)=>Object.fromEntries(p.act.map(q=>[q.id,v]));
function confirm(z){
 assert(finite(z.sales)&&finite(z.op));
 if(z.value!=null){assert(z.metric>0&&z.multiple>0);near(z.value,z.metric*z.multiple);}
}
function check(p){
 const {r,act,asks,evaluate}=p,b=evaluate(),sample=fill(p,0);
 assert.throws(()=>evaluate({'stale-C-01':1}));
 for(const q of asks){
  assert(q.ask.includes(q.product)&&q.ask.includes('2027년')&&!/어떻게 달라|자동차이|undefined|X@|X#/.test(q.ask)&&q.ask.endsWith('까요?'));
  if(q.locked)assert.throws(()=>evaluate({[q.id]:1}));
 }
 const n=act.length;
 if(n){
  confirm(b);near(b.sales,p.ctx.h.row[1]);near(b.op,p.ctx.h.row[2]);
  for(const v of [0,'skip','unknown']){
   const s=report(p,fill(p,v));assert.deepEqual(s.r3.end,b);assert.equal(s.r4,null);
   if(v!==0)assert(s.r1.includes('미반영 '+n));
  }
  for(const v of [-2,2])confirm(evaluate(fill(p,v)));
  for(const v of [3,-3,0.3,'0',null,NaN])assert.throws(()=>evaluate({[act[0].id]:v}));
  sample[act[0].id]=1;
 }else assert.equal(b,null);
 for(const q of act){
  q.values=[];
  for(const v of scale){
   const a={[q.id]:v},z=evaluate(a),s=report(p,a);
   confirm(z);assert.deepEqual(s.r3.end,z);
   if(v===0||!finite(v)){assert.deepEqual(z,b);assert.equal(s.r4,null);continue;}
   const delta=b.sales*q.weight*.05*v;
   near(z.sales,b.sales+delta);
   const op=q.mode==='bank'?b.op+delta*(1-11382.16/24568.6)*(1-5174.78/(6493.71+2438.14+5174.78))-2438.14*.05*v:
    b.op+delta*(q.key==='M02'?1:b.op/b.sales);
   near(z.op,op);
   assert(s.r4.id===q.id&&s.r2.includes(q.label)&&s.r5.includes(q.watch)&&s.r1.includes(q.label));
   const f=s.r4.field;
   assert.equal(s.r4.flat,b[f]);assert.equal(s.r4.reverse,evaluate({[q.id]:-v})[f]);
   q.values.push(z.value);
   if(v===1){q.delta=delta;q.gain=z.op-b.op;q.per=finite(z.value)&&finite(b.value)?z.value-b.value:null;}
  }
  q.linked=finite(b.value)&&q.values.every(x=>finite(x)&&Math.abs(x-b.value)>1e-6)&&
   (q.values[0]-b.value)*(q.values[3]-b.value)<0;
 }
 const linked=act.filter(q=>q.linked).length;
 if(n>1){
  const mixed=Object.fromEntries(act.map((q,j)=>[q.id,[-1,1,2][j%3]]));
  const {r4}=report(p,mixed),field=r4.field;
  const gains=act.map(q=>Math.abs(r4.selected-evaluate({...mixed,[q.id]:0})[field])).filter(finite);
  near(Math.abs(r4.selected-r4.flat),Math.max(...gains));
  const q=act[0];assert.deepEqual(evaluate({...mixed,[q.id]:'skip'}),evaluate({...mixed,[q.id]:0}));
 }
 const rep=report(p,sample),proxy=act.some(q=>q.weight===1);
 const why=!n?[...new Set(asks.map(q=>q.locked))].join(' · '):
  !finite(b.value)?(!p.ctx.refs.PER&&!p.ctx.refs.PBR?'업종 배수 근거 부족':'양수인 주당 지표와 적용 가능한 배수 조합 없음'):
  linked<n?'일부 선택지에서 주당가치 변화 미확인':n<5?'독립 요인 '+n+'개만 연결. '+[...new Set(act.map(q=>rules[q.mode].title))].join('·')+'의 추가 요인은 범위·중복 검토 필요':'문항 수 충족. 이해도와 대표성 확인 필요';
 const status=!n?'계산 보류':!finite(b.value)?'실적만':linked>=5?'5개 이상 연결':'1~4개 연결';
 const ref=p.ctx.refs[p.ctx.kind],note=(p.ctx.plan.notes||[]).filter(x=>!/기업에 공급한다고|판매량을 가늠|대표 품목을 확인|거래소 목록/.test(x)).join(' ');
 const source=!n?why:proxy?'대표 제품 변화가 전체 매출을 대표한다는 가정':note||'기존 엔진의 부문 비중 사용. 대표성 재검토 필요';
 const tr={...r,end:p.ctx.h.end,target:p.ctx.h.target,status,source,proxy,why,linked,n,asks,rep,method:p.ctx.kind,ref:ref?.periodLabel,sector:ref?.sector};
 return tr;
}
for(const r of data){
 const p=plan(r),out=check(p),t=totals;
 rows.push(out);
 t.companies++;t.candidates+=out.asks.length;t.active+=out.n;t.locked+=out.asks.length-out.n;t.linked+=out.linked;
 t.financial+=+(out.n>0);t.value+=+finite(out.rep.r3?.first.value);t.allLocked+=+!out.n;t.five+=+(out.n>=5);t.fiveValue+=+(out.linked>=5);t.choices+=out.n*7;t.loss+=+(out.rep.r3?.first.op<0);t.proxy+=+out.proxy;
}
const ai=plan(data[0],.2),[servers,capacity,price]=ai.act.slice(2,5),initial=ai.evaluate();
assert(ai.act.length===7&&rows[0].n===5&&rows[0].asks.length===7);
const mult=ai.evaluate({[servers.id]:2,[capacity.id]:1,[price.id]:1});
near(mult.sales-initial.sales,initial.sales*price.weight*(.2*1.1*1.05*1.05+.8*1.05-1));
for(const v of [0,-.1,1.1,NaN])assert.throws(()=>plan(data[0],v));
check(ai);
assert.equal(rows.find(x=>x.name==='롯데리츠').n,0);
assert.equal(rows.find(x=>x.name==='카카오뱅크').method,null);
const orion=rows.find(x=>x.name==='오리온');
near(orion.rep.r3.end.sales,33324.4254*1.05);
const file=process.argv[2];
if(file)fs.writeFileSync(file,JSON.stringify({totals,forms,rules,rows,ai:check(ai)}));
console.log(totals);
