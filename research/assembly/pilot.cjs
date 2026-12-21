'use strict';
// Offline research. No startup script, UI writes, API calls or personal answers.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8').trim().split(/\r?\n/);
const original=require('../../dist/business-templates.js');
const cx=require('../../scripts/finote-business-qa.cjs')();
const {B,companies}=vm.runInContext('({B:FinoteBusiness,companies:new Map([...pubCompanies(),...companies.filter(c=>!c.demo)].map(c=>[c.code,c]))})',cx);
const receipts=vm.runInContext('new Map(pubCompanies().map(x=>[x.code,x.dart.rcept]))',cx);
const rules={},forms={},data=read('sample.jsonl').map(x=>JSON.parse(x));
const short=x=>x.replace('-','');
const pricing=new Set('C02 C09 M02 A03 R02 E02 E04 D03 U02 G02 G05 K02 L02 H02 F02 P02 V02 I02 N05 B07 B10 T03 T05 Z06 Z08 Z10'.split(' '));
const gates={S01:'구성 규칙',V1:'PER 평균 자동',V2:'PBR 평균 자동',C04:'기준 비중·가격 차이',C05:'신제품 분리 및 출시 후 동일 기간',A04:'기준 비중·차량별 가격',M01:'AI 서버용 비중',M03:'AI 서버용 비중',D01:'클릭 과금 범위',V02:'요금 확정 여부와 적용일',P03:'해외 기술료 조건',P02:'제조사와 약국 가격 연동',K03:'상품 정산액',N07:'신용거래 이자 범위',N04:'보험수익 인식',N05:'보장 기간별 보험수익',G01:'유료 고객 경로와 택일',G02:'결제액 분해와 택일',L01:'여행객과 빈도 분해 시 제외',E02:'횟수와 건당액 분해 시 제외'};
for(const line of read('forms.txt')){
 const [id,label,ask,hint,watch]=line.split('|'),k=short(id);
 assert(!forms[k]&&watch);
 forms[k]={id,label,ask,hint,watch,old:original[id]?.[1]|| (id==='S-01'?'분기 규칙':'신설'),price:pricing.has(k),gate:gates[k]};
}
assert.equal(Object.keys(original).length,49);
for(const id of Object.keys(original))assert.equal(forms[short(id)].id,id);
for(const line of read('recipes.txt')){
 const [modes,title,customer,unit,ids,cue,stop]=line.split('|');
 for(const mode of modes.split(' ')){
  assert(!rules[mode]);
  const keys=ids.split(' ');
  assert(keys.every(k=>forms[k])&&new Set(keys).size===keys.length);
  assert(keys.filter(k=>pricing.has(k)).length<=1);
  for(const pair of ['E02 E03','G01 G03','M01 M05','L01 L03','C03 C08','Z07 B04'])assert(!pair.split(' ').every(k=>keys.includes(k)));
  rules[mode]={mode,title,customer,unit,keys,cue,stop};
 }
}
const match=(tpl,p)=>{
 const last=p.slice(-1),final=/[가-힣]/.test(last)?(last.charCodeAt(0)-44032)%28!==0:/[LMNR]|RAM|JYP|컴$/i.test(last);
 return tpl.replace(/X([@#]?)/g,(_,s)=>p+(s==='@'?(final?'을':'를'):s==='#'?(final?'이':'가'):''));
};
const number=x=>Number.isFinite(x)?Math.round(x).toLocaleString('ko-KR')+'원':'산정 보류';
const pct=x=>Math.round(10000*x)/100+'%';
const near=(x,y)=>assert(Math.abs(x-y)<Math.max(.000001,Math.abs(y)*1e-9),x+' vs '+y);
const details={
 phone:['새 휴대폰을 살 때 갤럭시를 고를지, 지금 쓰는 폰을 더 쓸지 떠올려요.','저장 용량이 비슷한 갤럭시끼리 비교해요. 출시 가격이 같아도 할인 폭은 바뀔 수 있어요.'],
 screen:['이사할 때 TV를 바꾸거나 책상에 모니터를 놓을 때 삼성 제품을 고를지 생각해요.','크기와 화질이 비슷한 화면을 골라 행사 때 받은 할인까지 비교해요.'],
 otc:['몸이 불편할 때 약국에서 이 약을 찾을지, 다른 약을 고를지 떠올려요.','한 번에 사는 양은 같다고 보고 약국에서 다시 살 때까지의 간격을 생각해요.']
};
function period(ctx){
 const end=ctx.h.end, target=ctx.h.target;
 return (end.slice(5,7)!=='12'?end.slice(0,4)+'년 '+Number(end.slice(5,7))+'월까지의 1년':end.slice(0,4)+'년')+'보다 '+target.slice(0,4)+'년에';
}
const topicRules=[
 [/양극재|리튬|배터리|분리막|전해액|전구체|보호회로/,'전기차와 저장 장치의 생산 계획이 바뀌어도 기존 재고로 버틸 수 있어요.','배터리 제조사의 발주'],
 [/반도체|칩 생산|테크윙|프로브|웨이퍼|진공펌프/,'AI용 칩을 만드는 공장에서 새 설비를 들일지, 기존 장비를 더 쓸지 떠올려요.','반도체 회사의 설비 투자와 납품 일정'],
 [/건축|시멘트|철강|창호|합판|인테리어|철근/,'새 공사가 시작되는 시점과 자재를 들이는 시점은 달라요.','착공 실적과 자재 출하'],
 [/카메라|렌즈|패널|디스플레이|휴대폰|필름/,'새 스마트폰이나 화면을 만들 때 어떤 부품을 채택할지 생각해요.','신제품에 채택된 부품'],
 [/소주|맥주/,'집에서 장볼 때와 식당에서 주문할 때 고르는 상표가 다를 수 있어요.','가정용과 음식점 판매 추이'],
 [/과자|초코파이|스낵|라면|불닭/,'간식을 고를 때 늘 사던 제품과 새로 나온 제품을 비교해 보세요.','대형마트와 편의점 판매 동향'],
 [/전력|변압기|케이블|전선/,'새 공장에 전기를 보내거나 낡은 전력망을 바꿀 때 쓰여요.','송배전 투자 및 교체 계획']
];
function scene(g){
 const special=topicRules.find(([re])=>re.test(g.product)&&['food','material','part','equip'].includes(g.mode));
 return special?special[1]:rules[g.mode].cue;
}
function plan(r,aiShare){
 const c=companies.get(r.code);
 assert(c&&receipts.get(r.code)===r.receipt&&r.groups.length);
 const ctx=B.prepare(c),base=B.compute(ctx,{}),raw=ctx.plan.group,asks=[],groups=[];
 if(aiShare!==undefined)assert(r.code==='005930'&&Number.isFinite(aiShare)&&aiShare>0&&aiShare<=1);
 const same=raw.length===r.groups.length;
 for(const [i,g] of r.groups.entries()){
  const rule=rules[g.mode],old=raw[i];
  assert(rule&&g.pos>0&&g.word&&g.section);
  const stop=ctx.plan.hold||rule.stop||(!same?'공시상 사업과 질문의 범위 불일치':'');
  const weight=stop?null:old.weight;
  const ids=[],index=groups.length;
  let n=0;
  for(const k of rule.keys){
   const f=forms[k],ai=k==='M01'||k==='M03',locked=stop||(ai&&!aiShare?'메모리 중 AI 서버용 매출 비중 미확인':'');
   const slot=k==='M02'?'M-02':f.price?'C-02':['C-01','C-03','units','volume'][n++];
   assert(slot);
   if(!locked)ids.push(slot);
   const id=r.code+'-'+i+'-'+f.id;
   const hint=details[g.mode]?.[rule.keys.indexOf(k)]||f.hint;
   const wording=g.mode==='otc'&&k==='P04'?'한 사람이 X@ 더 자주 살까요?':f.ask;
   const question=match(wording,g.product);
   const ask=period(ctx)+' '+question;
   asks.push({id,key:k,form:f.id,label:f.label,price:f.price,product:g.product,mode:g.mode,ask,question,cue:scene(g),hint,watch:f.watch,
    options: /오를까요|더 낼까요/.test(question)?'크게 내려요 / 조금 내려요 / 그대로 / 조금 올라요 / 크게 올라요':'많이 줄어요 / 조금 줄어요 / 그대로 / 조금 늘어요 / 많이 늘어요',
    slot:index+'-'+slot,locked,weight:locked?null:g.mode==='bank'?20256.37/ctx.h.row[1]:weight*(ai?aiShare:1),
    group:i,scope:locked?'보류':g.mode==='bank'?'대출 이자 수익':ai?'AI 서버용 메모리 가정':weight===1?'연결 또는 별도 기준 매출 전체를 대표한다고 가정':(g.mode==='memory'?'삼성 메모리 전체':old.name)+'에 한정'});
  }
  if(stop)continue;
  const segment={name:g.product,weight,kind:g.mode==='bank'?'loan':'pilot',ids};
  if(g.mode==='memory'&&aiShare){
   groups.push({...segment,weight:weight*aiShare});
   if(aiShare<1){
    groups.push({...segment,ids:['M-02'],weight:weight*(1-aiShare)});
    asks.at(-1).second=(index+1)+'-M-02';
   }
  }else groups.push(segment);
 }
 const act=asks.filter(a=>!a.locked);
 assert(new Set(asks.map(a=>a.ask)).size===asks.length&&new Set(act.map(a=>a.slot)).size===act.length);
 assert(groups.reduce((t,g)=>t+g.weight,0)<=1.000001&&groups.every(g=>g.weight>0));
 const calc={...ctx,plan:{...ctx.plan,group:groups}};
 const answers=new Set(act.map(q=>q.id));
 function evaluate(a={}){
  const d={};
  for(const [key,x] of Object.entries(a))assert(answers.has(key)&&B.directions.includes(x),'허용되지 않은 응답 '+key);
  if(!act.length)return null;
  for(const q of act){d[q.slot]=a[q.id];if(q.second)d[q.second]=a[q.id];}
  const z=B.compute(calc,d);
  return {sales:z.sales,op:z.op,ni:z.x.ni??null,value:z.value,metric:z.metrics[ctx.kind]??null,multiple:z.multiple};
 }
 return {r,ctx,base,asks,act,evaluate,aiShare};
}
function report(p,a){
 const {act,evaluate}=p,first=evaluate({}),end=evaluate(a);
 if(!end)return {r1:'모든 질문의 계산을 보류했어요.',r2:'적용할 범위를 먼저 확인해요.',r3:null,r4:null,r5:p.asks[0].locked};
 const filled=act.filter(q=>Number.isFinite(a[q.id])),changed=filled.filter(q=>a[q.id]!==0);
 const field=Number.isFinite(end.value)?'value':'sales';
 const show=x=>field==='value'?number(x):Math.round(x).toLocaleString('ko-KR')+'억 원';
 const summary=changed.map(q=>q.product+'의 '+q.label+' '+(a[q.id]>0?'증가':'감소')+'('+pct(.05*Math.abs(a[q.id]))+')');
 const note=act.length-filled.length;
 const one=(!filled.length?'방향을 선택하지 않았어요.':!changed.length?'답한 항목은 모두 유지했어요.':summary.join(', '))+(note?' 미반영 '+note+'개.':'')+(first.op<0?' 기존 손실률을 유지해 판매가 늘면 손실도 커질 수 있어요.':'');
 const impacts=changed.map(q=>{
  const other=evaluate({...a,[q.id]:0}),reverse=evaluate({...a,[q.id]:-a[q.id]});
  return {q,other,reverse,diff:Number.isFinite(other[field])?end[field]-other[field]:null};
 });
 const ordered=impacts.filter(x=>x.diff!==null).sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff));
 const top=ordered[0],tie=top?ordered.filter(x=>Math.abs(Math.abs(x.diff)-Math.abs(top.diff))<1e-6).length:0;
 return {r1:one,r2:!top?'비교할 변화가 없어요.':(field==='value'?'한 주 가치':'매출·영업수익')+' 영향'+(tie>1?' 공동 1위 중 하나':'')+' · '+top.q.product+' / '+top.q.label+' · 이 답만 변화 없음으로 바꾸면 '+show(top.other[field]),r3:{first,end},
  r4:top?{id:top.q.id,field,selected:end[field],flat:top.other[field],reverse:top.reverse[field],from:a[top.q.id],to:-a[top.q.id]}:null,
  r5:changed.length?[...new Set(ordered.map(x=>x.q.product+' · '+x.q.watch))].slice(0,3).join(' / '):'다음 사업보고서에서 같은 사업의 실적을 확인해 보세요.'};
}
module.exports={plan,forms,rules,report,data,near};
