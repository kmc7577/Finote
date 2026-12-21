'use strict';
// Offline planning only. Sample financial amounts are never written to the app.
const assert=require('node:assert/strict');
const {prepare,calculate,report}=require('./naru-report.cjs');
const {index,B}=require('./naru-catalog.cjs');
const {templates,render}=require('./naru-sample-templates.cjs');
const rows=require('./naru-sample-data.cjs');
const release='S30.1';
const valid=Number.isFinite;
const near=(a,b)=>a===b||valid(a)&&valid(b)&&Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b));
function rate(n){
  if(!valid(n))return '산정 보류';
  return n<=.03?'안정':n<=.07?'주의':n<=.15?'범위 표시':'단일값 보류';
}
function weights(raw,scale){
  if(!raw)return null;
  const [total,...part]=raw;
  assert(total>0&&part.every(x=>x>0)&&part.reduce((a,b)=>a+b,0)<=total);
  return part.map(n=>n/total*scale);
}
function replace(plan,ws){
  if(!ws)return plan;
  const {ctx}=plan;
  assert.equal(ctx.plan.group.length,ws.length);
  assert(ws.every(w=>w>=0)&&ws.reduce((s,w)=>s+w,0)<=1+1e-9);
  const group=ctx.plan.group.map((g,i)=>({...g,weight:ws[i]}));
  return {...plan,ctx:{...ctx,plan:{...ctx.plan,group}}};
}
// The assumptions under test are business weights only. Fixed financials, method, multiples and answers.
// For a car company this tests a parent-only mix assumption inside a fixed vehicle/revenue envelope.
function build(raw){
  const [code,names,source,prior,current,older]=raw,p=prepare(code);
  const products=names.split('|'),group=p.ctx.plan.group,original=group.map(g=>g.weight);
  assert.equal(products.length,group.length);
  const car=group[0].kind==='car';
  const scale=car?original[0]*current[0]/current[1]:1;
  const last=weights(prior,scale),observed=weights(current,scale),past=weights(older,scale);
  const scope=observed||original;
  if(car)assert(near(scope[1],original[1]));
  // An aggregated product proxy with an observed narrower sales scope uses that scope.
  const narrowed=observed&&group.length===1&&original[0]===1&&observed[0]<1;
  const baseline=narrowed?replace(p,scope):p;
  const base=calculate(baseline,{});
  const items=[...p.questions,...(p.valuation?[p.valuation]:[])].map(q=>{
    const v=q.variable==='valuation',held=!q.engineKey;
    const i=v?null:held?group.findIndex(g=>g.kind==='chip'):Number(q.engineKey.split('-')[0]);
    const suffix=held&&['serverCount','memoryPerServer'].includes(q.variable)?'.server':
      q.id==='C-02'&&group[i].kind==='goods'?'.device':'';
    const template=q.id+suffix, t=templates.get(template);
    assert(t&&t.source===q.id);
    const product=v?p.company.name:products[i];
    const text=render(t,product,p.company.period,p.company.target);
    let status='계산 연결',issue='단일 판단 · 양방향 단서';
    if(held){status='근거 보류';issue=q.gate;}
    else if(!valid(base.value)){status='실적만';issue=p.company.hold;}
    else if(!v&&base.op<0){status='방향 보류';issue='적자율 유지로 매출이 늘어도 손실 확대. 추가 판매의 원가 근거 필요';}
    else if(!v&&group[i].kind==='supply'&&/소재/.test(product)&&/^B-1[012]$/.test(q.id)){
      status='적용 보류';issue='소재에 완제품 모델 수를 적용하기 어려움. 소재 소요량 양식으로 대체 검토';
    }else if(!v&&group[i].kind==='services'){status='대표성 검토';issue='광고 대행만 설명. 주력 엔터테인먼트 매출을 설명하지 못함';}
    else if(!v&&group[i].kind==='air'){status='범위 검토';issue='여객으로 화물까지 대표. 여객 매출 분리 필요';}
    else if(!v&&group[i].kind==='travel'){status='범위 검토';issue='여행업만 설명. 호텔·카지노는 고정, 수수료 인식 조건 확인 필요';}
    else if(!v&&['B-11','B-12','P-07','P-09','G-04','G-05','B-14','B-18','B-19','B-20','contractPrice','T-04'].includes(q.id)){
      status='단서 보강';issue='고객사·이용자 행동이나 계약을 밖에서 알기 어려움. 실제 예시나 추세 필요';
    }
    return {key:q.key,engine:q.engineKey,template,product,text,hint:t.hint,v,i,status,issue,
      weight:v||held||group[i].kind==='loan'?null:baseline.ctx.plan.group[i].weight};
  });
  assert.equal(new Set(items.map(x=>x.text)).size,items.length);
  return {p,baseline,items,prior,current,older,source,original,scale,last,observed,past,base,car,products};
}
function checkAnswer(s,item){
  if(!item.engine)return;
  const {baseline:p,base}=s;
  const one=v=>calculate(p,{[item.key]:v});
  const plus=one(1),minus=one(-1);
  for(const a of B.directions){
    const ans={[item.key]:a},r=calculate(p,ans);
    const [story,impact,out,other,watch]=report(p,ans);
    const numeric=Number.isInteger(a);
    assert(near(r.value,out.forecast.value)&&near(r.sales,out.forecast.sales));
    assert.equal(story.judgments.length,+numeric);
    assert.equal(watch.watch.length,+numeric);
    if(!numeric||a===0){
      assert(near(r.value,base.value)&&near(r.sales,base.sales)&&near(r.op,base.op));
      assert.equal(impact.winners.length,0);
      continue;
    }
    if(item.v){
      assert(near(r.sales,base.sales)&&near(r.op,base.op));
      if(valid(base.value))assert(near(r.value,base.value*(1+a*.1)));
    }else{
      const change=(item.weight===null?20256.37:item.weight*base.sales)*a*.05;
      assert(near(r.sales,base.sales+change));
      if(item.weight!==null){
        const quote=index.get(item.template.split('.')[0]).variable==='quote';
        assert(near(r.op,base.op+change*(quote?1:base.op/base.sales)));
      }
    }
    if(valid(r.value)&&valid(base.value)&&Math.abs(r.value-base.value)>1e-7){
      assert.equal(impact.winners[0].key,item.key);
      assert(near(impact.winners[0].neutralValue,base.value));
      assert(near(other.scenarios[0].rows[2].value,one(-a).value));
    }
  }
  assert(near(one(0).value,base.value));
  item.plus=plus.value;item.minus=minus.value;
  item.delta=valid(base.value)&&valid(plus.value)?plus.value-base.value:null;
  item.sales=plus.sales-base.sales;item.op=plus.op-base.op;item.net=plus.net-base.net;
  if(item.delta===null||item.delta<=0||!valid(item.minus)||item.minus>=base.value){
    if(item.status==='계산 연결')item.status='방향 보류';
  }
}
// A matched test uses the first operating answer of every business, alternating signs.
// The prior-year estimate never sees the test year's share. Historical ranges use 2023/24 only.
function analyze(s){
  for(const q of s.items)checkAnswer(s,q);
  if(!s.last)return null;
  const first=s.products.map((_,i)=>s.items.find(q=>q.engine&&q.i===i).key);
  const answers=Object.fromEntries(first.map((key,i)=>[key,i%2?-1:1]));
  const price=(ws,a=answers)=>calculate(replace(s.p,ws),a).value;
  const ref=price(s.last),actual=price(s.observed);
  assert(ref>0&&actual>0);
  const errors=s.observed.map((w,i)=>Math.abs(w-s.last[i]));
  const result={answers,ref,actual,error:Math.abs(actual/ref-1),errors,
    reversal:(ref-s.base.value)*(actual-s.base.value)<0};
  if(!s.past)return result;
  const joint=price(s.past);
  assert(joint>0);
  const independent=[],relative=[];
  for(const [i,key] of first.entries()){
    const ws=s.last.slice();ws[i]=s.past[i];
    if(ws.reduce((a,b)=>a+b,0)>1+1e-9)continue;
    const single=price(ws),effect=Math.abs(ref-price(s.last,{...answers,[key]:0}));
    independent.push(Math.abs(single/ref-1));
    if(effect>1e-7)relative.push(Math.abs(single-ref)/effect);
  }
  const both=Math.abs(joint/ref-1),single=Math.max(0,...independent);
  return {...result,joint,both,single:independent.length?single:null,skipped:first.length-independent.length,
    relative:relative.length?Math.max(...relative):null,rating:rate(Math.max(single,both)),
    reversal:result.reversal||(ref-s.base.value)*(joint-s.base.value)<0};
}
// A structural stress test only. 0 and 1 are bounds, neither an estimate nor an active user answer.
function serverBounds(s){
  const idx=s.p.ctx.plan.group.findIndex(g=>g.kind==='chip');
  assert(idx>=0&&s.items.filter(q=>!q.engine).length===2);
  const m=s.original[idx],out=[];
  for(const [d,u] of [[1,0],[0,1],[1,1],[2,2],[-1,-1]]){
    for(const share of [0,1]){
      const group=s.p.ctx.plan.group.map((g,i)=>i===idx?{...g,weight:m*share,ids:['M-01','B-19','M-02']}:g);
      const a={[idx+'-M-01']:d,[idx+'-B-19']:u};
      const r=B.compute({...s.p.ctx,plan:{...s.p.ctx.plan,group}},a);
      assert(near(r.sales,s.base.sales*(1+m*share*((1+d*.05)*(1+u*.05)-1))));
      out.push([d*.05,u*.05,share,r.sales-s.base.sales,r.value,r.value-s.base.value]);
    }
  }
  return out;
}
function run(){
  const cases=rows.map(build);
  const results=cases.map(s=>{
    const analysis=analyze(s);
    const first=s.items.find(q=>q.engine);
    const before=calculate(s.p,{[first.key]:1}).value;
    const {p,baseline,...data}=s;
    return {...data,before,company:p.company,choices:p.active.length*7,analysis,
      metrics:report(baseline,{})[2].valuation};
  });
  const catalog=Array.from(templates.values(),t=>{
    const q=index.get(t.source);
    return {...t,variable:q.variable,choices:q.choices.map(a=>a.label).join(' / '),formula:q.formula,
      watch:t.id.endsWith('.server')?'서버 도입 대수와 서버 한 대의 메모리 사양':q.report.watch,excludes:q.excludes.join(', ')||'같은 범위의 총액'};
  });
  return {release,catalog,results,bounds:serverBounds(cases[0])};
}
if(require.main===module)console.log(JSON.stringify(run()));
module.exports={build,run,rate,replace};
