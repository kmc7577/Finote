// Run the same classic scripts as the browser, without personal state or network access.
// node scripts/finote-business-qa.cjs [local-ledger.json]
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function context(){
 const root=path.join(__dirname,'../dist'),cx=vm.createContext({URL,console,structuredClone});
 const files=['shared/engine','finance','data/latest-data','latest','estimate','forecast-horizon','questions','simple/samsung',
  'data/public-data','data/dart-archive','data/segment-bulk','market-multiples','public','company-evidence','revenue-composition',
  'peer-index','common-size','book-value','valuation-math','valuation-journey','valuation-lab','data/audit-statements','corporate-facts',
  'projection-bridge','projection-app','research-app','research-visual','valuation-review','guided-value','scenario-book','backup',
  'business-templates','data/business-evidence','data/product-families','business-model','business-view'];
 for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),cx,{filename:file});
 const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
 vm.runInContext("const state={questions:{},business:{}};\n"+app.match(/^const esc=.*$/m)[0]+'\n'+
  app.slice(app.indexOf('const nf='),app.indexOf('const krw=')).concat(app.match(/^const krw=.*$/m)[0]),cx);
 return cx;
}
function audit(){
 const B=FinoteBusiness,V=FinoteBusinessView,seen=new Set(),pairs=new Set(),ledger=[];
 const result={companies:0,methods:{},paths:{},groups:{},patterns:{},simultaneous:0,questions:0,checks:0,joint:0,alternates:0,holds:0,noSales:0,errors:[],zero:0,below:0,target:0,above:0};
 const add=(o,k)=>o[k]=(o[k]||0)+1;
 const same=(a,b)=>a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<Math.max(1e-8,Math.abs(a)*1e-10);
 for(const row of pubCompanies()){
  const c=companies.find(x=>x.code===row.code&&!x.demo)||row,code=c.code;
  const assert=(ok,msg)=>{if(!ok)result.errors.push(code+' '+msg);};
  assert(!seen.has(code),'duplicate company');seen.add(code);
  const ctx=B.prepare(c),{plan,kind}=ctx,qs=plan.questions;
  const answers=Object.fromEntries(qs.map(q=>[q.id,0]));
  const before=B.compute(ctx,answers);
  const source=plan.group[0]?.source;
  const item={code,source,pattern:plan.group[0]?.pattern||null,name:c.name,method:kind,base:before.value,
   receipt:row.dart.rcept,topics:plan.group.map(g=>g.name),candidate:qs.length,models:plan.group.map(g=>g.kind),exposed:[],effects:{},effective:0,reflected:0,hold:plan.hold};
  if(source){
   const family=FinoteFamilies[code],prior=B.prepare(c,false,3);
   assert(family[0]===row.dart.rcept&&family[1]===item.models[0]&&family[2]===item.topics[0],'family mismatch');
   assert(!prior.plan.hold&&prior.plan.group.length===1&&!prior.plan.group[0].pattern,'overrode verified plan');
   const report=JSON.stringify(V.report(ctx,answers));
   if(family[4]){
    const [,title,part,,total]=family[4];
    assert(same(plan.group[0].weight,part/total)&&report.includes(title)&&report.includes('다른 사업 매출은 그대로'),'wrong segment');
   }
   assert(report.includes('거래소 목록')&&report.includes(family[3]?'같은 단어':'대조되지 않은 추정'),'source missing');
  }
  if(ctx.p.base.annualDifference){
   const b=ctx.p.base;
   if(before.x.netRule?.includes('차이가 큰 해')){
    assert(same(before.x.ni,b.net),'reported difference');
    item.largeDifference=true;
   }
   if(before.x.netRule?.includes('자회사 다른 주주')){
    assert(same(before.x.ni-before.x.parentNI,b.net-b.parentNI),'non-controlling amount');
    item.fixedMinority=true;
   }
  }
  assert(Object.keys(answers).length===qs.length,'duplicate question');
  assert(same(before.sales,ctx.h.row[1])&&same(before.op,ctx.h.row[2]),'initial amounts');
  const projection={...ctx.p,model:before.x,r:before.scenario};
  const matrix=FinoteReview.assess(c,projection);
  item.methods=matrix.map(m=>[m.id,m.state,m.value,m.reason]);
  for(const m of matrix){
   pairs.add(code+'/'+m.id);add(result.methods,m.state);
   const v=valuationPreview(c,m.id,projection);
   assert(m.ready===Number.isFinite(m.value)&&m.value===v.result.value&&!!m.reason,'valuation '+m.id);
   if(kind?.toLowerCase()===m.id)assert(same(before.value,m.value),'default valuation mismatch');
  }
  if(!kind)result.holds++;
  if(!plan.group.length)result.noSales++;
  add(result.groups,item.models.join('+')||'hold');
  if(item.pattern){
   add(result.patterns,item.pattern);
   const g=plan.group[0],previous=B.prepare(c,true);
   const retired=Object.fromEntries(previous.plan.questions.filter(q=>!(q.id in answers)).map(q=>[q.id,2]));
   const ignored=B.compute(ctx,retired);
   assert(same(ignored.sales,before.sales)&&same(ignored.value,before.value),'retired total still applied');
   assert(plan.group.length===1&&new Set(g.ids.map(id=>B.record(id)[0])).size===g.ids.length,'factor collision');
   const factors=[2,-1,1,-2].slice(0,g.ids.length);
   const response=Object.fromEntries(g.ids.map((id,i)=>['0-'+id,factors[i]]));
   const both=B.compute(ctx,response);
   const ratio=factors.length===4 ? .987525 : 1.09725;
   assert(same(both.sales,before.sales+before.steps[0].amount*(ratio-1)),'combined drivers');
   const written=JSON.stringify(V.report(ctx,response));
   assert(written.includes(g.formula)&&written.includes(g.assumption),'scope or formula missing');
   result.simultaneous++;
  }
  for(const [i,q] of qs.entries()){
   state.business[c.id]={at:i,answers,revision:ctx.revision};
   const screen=V.view(c);
   assert(screen.includes('id="biz-ask"')&&screen.includes(esc(q.hint))&&screen.includes(esc(q.topic))&&screen.includes(ctx.h.target.slice(0,4))&&(screen.match(/data-op="choose"/g)||[]).length===7,'screen '+q.id);
   item.exposed.push(q.id);
   result.questions++;
   const effects=[];
   const shown=V.report(ctx,answers);
   assert(shown.sections[1].rows[i].includes(q.label),'missing base entry');
   for(const choice of B.directions){
    const alt={...answers,[q.id]:choice},x=B.compute(ctx,alt);
    const valueQuestion=q.variable==='valuation',level=Number.isFinite(choice)?choice:0;
    const amount=valueQuestion?0:before.steps[Number(q.id[0])].amount;
    assert(same(x.sales,before.sales+amount*.05*level),'sales '+q.id);
    assert(same(x.multiple,before.multiple===null?null:before.multiple*(valueQuestion?1+level/10:1)),'multiple '+q.id);
    if(!level)assert(same(x.value,before.value),'unknown or skip '+q.id);
    if(kind&&x.metrics[kind]>0)assert(same(x.value,x.metrics[kind]*x.multiple),'value '+q.id);
    effects.push(x.value);result.checks++;
   }
   const changed={...answers,[q.id]:1},x=B.compute(ctx,changed),report=V.report(ctx,changed);
   const normalized=FinoteResearchVisual.normalize(report,{retainRowBreaks:true});
   const text=JSON.stringify(normalized);
   assert(!/NaN|undefined|Infinity/.test(text)&&text.includes(q.label),'report '+q.id);
   assert(normalized.sections[1].rows[i].includes(q.variable==='valuation'?'1.1':'5%'),'selected answer');
   if(x.value!==null)assert(normalized.headline.includes(nf(x.value,0)+'원'),'headline '+q.id);
   if(Number.isFinite(before.value)&&effects.some(n=>Number.isFinite(n)&&!same(n,before.value)))item.effective++;
   assert(same(B.compute(ctx,answers).value,before.value),'restore '+q.id);
   item.effects[q.id]=effects;
  }
  for(const [i,g] of plan.group.entries()){
   assert(g.unit&&g.pricing&&g.frequency&&g.customer,'missing model');
   if(g.ids.length<2)continue;
   const one=i+'-'+g.ids[0],two=i+'-'+g.ids.at(-1);
   const combined=B.compute(ctx,{...answers,[one]:2,[two]:-1});
   const amount=before.steps[i].amount;
   assert(same(combined.sales,before.sales+.045*amount),'joint '+one+' '+two);
   assert(combined.steps.every((s,k)=>k===i||same(s.delta,0)),'scope leak '+one);
   if(!before.steps[i].loan&&before.margin!==null){
    const delta=before.steps[i].market ? .1*before.margin-.055:.045*before.margin;
    assert(same(combined.op,before.op+amount*delta),'operating change '+one);
   }
   result.joint++;
  }
  // Individual sensitivity can still leave EPS nonpositive when all factors fall.
  item.bounds=[-2,2].map(n=>B.compute(ctx,Object.fromEntries(qs.map(q=>[q.id,n]))).value);
  item.reflected=item.effective;
  item.block=plan.hold?'자료·계약':!kind?(!ctx.refs.PER&&!ctx.refs.PBR?'업종 배수':'주당 지표·배수'):
   item.effective>=5?'문안 확인':item.models.includes('general')?'대표 품목':'독립 요인';
  const allUnknown=Object.fromEntries(qs.map(q=>[q.id,'unknown']));
  const blank=V.report(ctx,allUnknown);
  assert(blank.sections[1].rows.filter(line=>line.includes('답하지 않음')).length===qs.length,'unanswered count');
  assert(qs.length<=10&&new Set(qs.map(z=>z.id)).size===qs.length,'duplicate or crowded route');
  assert(plan.group.every(g=>g.weight>0&&new Set(g.ids).size===g.ids.length),'empty group');
  if(ctx.methods.length===2){
   result.alternates++;
   const alt=B.select(ctx,ctx.methods[1]);
   const other=B.compute(alt,{V1:1,V2:-1});
   assert(alt.plan.questions.filter(q=>q.variable==='valuation').length===1,'two value questions');
   for(const q of alt.plan.questions){
    const altered={[q.id]:-1};
    const test=B.compute(alt,altered),r=V.report(alt,altered);
    assert(JSON.stringify(r).includes(q.label),'alternate report '+q.id);
    if(test.value!==null)assert(r.headline.includes(nf(test.value,0)+'원'),'alternate value '+q.id);
   }
   assert(same(other.sales,before.sales)&&same(other.x.ni,before.x.ni),'method replaced earnings');
   assert(same(other.value,other.metrics[alt.kind]*ctx.refs[alt.kind].multiple*(alt.kind==='PER'?1.1:.9)),'method factor');
  }
  item.reason=kind?null:V.report(ctx,answers).sections[3].rows.at(-1);
  if(!kind)assert(!!item.reason,'no hold reason');
  const n=item.effective;
  if(!n)result.zero++;
  result[n<5?'below':n<=10?'target':'above']++;
  add(result.paths,n);
  ledger.push(item);
 }
 result.companies=seen.size;result.pairs=pairs.size;
 if(seen.size!==2446||pairs.size!==2446*16)result.errors.push('incomplete catalogue');
 return {result,ledger};
}
function appendix({result,ledger}){
 if(result.errors.length||result.companies!==2446||result.pairs!==39136)throw Error('incomplete audit');
 const file=path.join(__dirname,'../docs/finote-questions-2446.md');
 const marker='<!-- business-audit -->';
 const out=[fs.readFileSync(file,'utf8').split(marker)[0].trimEnd(),'',
  marker,'## 부록 1. 원본 49개 ID의 처리 기준','',
  '원문 UI 문장을 그대로 복사하지 않고 기준 기간·목표 연도·기업·대표 제품을 화면에서 붙인다. 실제 노출 수는 기본 경로에서의 횟수다. V1과 V2는 대안이며 S-01은 구성 규칙이다. 후보는 자료를 대조한 뒤 해당 경로에 배치한 항목만 센다.','',
  '| ID | 판단 대상 | 조건 또는 처리 | 노출 |','|---|---|---|---:|'];
 const freq={};
 for(const r of ledger)for(const id of r.exposed){
  const k=id.replace(/^\d+-/,'');freq[k]=(freq[k]||0)+1;
 }
 for(const [id,[,label,,gate]] of Object.entries(require('../dist/business-templates.js'))){
  const reason=gate||(id==='V1'||id==='V2'?'12개월 배수 및 양수 지표':freq[id]?'사업 범위 일치':'연결 근거 추가 검토');
  out.push('|'+[id,label||'복수 사업 구성',reason,freq[id]||0].join('|')+'|');
 }
 const cx=context();
 const B=vm.runInContext('FinoteBusiness',cx);
 // Use the saved v3 contract so the comparison can be rebuilt without an old JSON export.
 const previous=vm.runInContext(`new Map(pubCompanies().map(row=>{
  const c=companies.find(x=>x.code===row.code&&!x.demo)||row;
  const ctx=FinoteBusiness.prepare(c,false,3),base=FinoteBusiness.compute(ctx,{}).value;
  const count=Number.isFinite(base)?ctx.plan.questions.filter(q=>FinoteBusiness.directions.some(v=>{
   const amount=FinoteBusiness.compute(ctx,{[q.id]:v}).value;
   return Number.isFinite(amount)&&Math.abs(amount-base)>=Math.max(1e-8,Math.abs(base)*1e-10);
  })).length:0;
  return [c.code,count];
 }))`,cx);
 out.push('','### 사업 방식별 공통 질문 조합','',
  '기업명을 규칙에 넣지 않는다. 먼저 매출을 설명할 사업 방식을 하나 고른다. 한 사업의 총량은 아래 구성 요소와 함께 묻지 않는다. 여러 사업을 나눠 물을 때는 종전의 짧은 질문을 유지한다. V1·V2는 적용할 수 있는 한 가지 방식만 마지막에 더한다.','',
  '|공통 조합|질문 순서|매출을 바꾸는 항목|적용 기업|5~10개 연결|','|---|---|---|---:|---:|');
 for(const [k,[title,ids,formula]] of Object.entries(B.patterns)){
  const rows=ledger.filter(r=>r.pattern===k);
  out.push('|'+[title,ids.join(' → '),formula,rows.length,rows.filter(r=>r.effective>=5&&r.effective<=10).length].join('|')+'|');
 }
 out.push('','### 추가 문항과 판단 단서','',
  '화면은 기업·사업 이름과 비교 기간을 붙여 어떻게 달라질지 묻는다. 아래 노출은 전체 기본 경로를 자동으로 실행한 횟수다. 0회는 자료 조건이 맞는 경로가 없어 실제 기업 연결을 검증하지 못한 문안이다.','',
  '|ID|판단 대상|사용자가 볼 단서|노출|','|---|---|---|---:|');
 for(const [id,[,label,hint]] of Object.entries(B.drivers)){
  out.push('|'+[id,label,hint,freq[id]||0].join('|')+'|');
 }
 out.push('','기존 양식 외에 앞서 추가한 입력은 한 번에 사는 개수(units), 기업의 납품량과 납품 가격(shipments, contractPrice), 광고주당 지출(adSpend), 이용 횟수(usage), 전체 판매 건수와 가격(volume, fee)이다. 모두 대상 사업 안에서만 한 번 반영한다.','',
  '## 부록 2. 기업별 기본 경로 검산','',
  '코드 순으로 전체 '+result.companies+'개사를 포함했다. 0은 계산을 실행했으나 한 주 가치까지 확인한 입력이 없다는 뜻이다. 대표성·이해도는 별도 검토가 필요하다. 아래 수치는 실제 사용자 통과 판정에 쓰지 않는다.','',
  '- 이전 연결은 v3 기본 경로를 다시 계산한 수다. 이번 노출과 이번 연결은 v4 기준이다. KIND는 거래소 주요제품으로 추정한 경우다. +단어는 사업보고서에도 같은 단어가 있고 +부문은 금액 적용 범위를 연결 주석으로 제한한 경우다.',
  '- 노출은 자동으로 렌더링한 문항 수다. 연결은 다른 답을 고정하고 해당 답 하나만 바꿨을 때 한 주 가치가 달라지고 보고서에 반영되는 문항 수다. 분석 경로의 모든 답을 명시적으로 유지로 선택해 반영 수와 연결 수가 같다.',
  '- 변화는 문항별로 조금 증가 또는 조금 더를 선택한 주당가치와 유지한 주당가치의 차이다. 각 값은 원 단위로 표시한다. 0으로 보일 때도 검산에는 반올림 전 값을 쓴다. 대시는 주당가치 산정 보류다. 영업이익 변화는 이 표에 더하지 않는다.',
  '- 각 ID의 앞 숫자는 0부터 시작하는 사업 순번이다. 사업명이 달라도 같은 금액을 두 번 쓰지 않는다. 기본 문안은 기업별 대표성이 미확인된 경로다. 자료·계약은 금융 수익, 임대 조건, 주문의 매출 인식 등 근거가 필요한 경우다. 독립 요인은 별도 판단 가능한 요인을 더 찾아야 하는 경우다.','');
 const escape=s=>String(s).replaceAll('|','/').replace(/[\r\n]/g,' ');
 for(const [i,item] of ledger.slice().sort((a,b)=>a.code.localeCompare(b.code)).entries()){
  if(i%100===0)out.push('','### '+(i+1)+'~'+Math.min(i+100,ledger.length)+'번째 기업','',
   '| 코드 | 기업 | 질문 대상 | 평가 | 이전 연결 | 이번 노출 | 이번 연결 | 판단별 변화(원) | 점검 |','|---|---|---|---|---:|---:|---:|---|---|');
  const effects=item.exposed.map(k=>{
   const x=item.effects[k][3];
   return k+' '+(x==null||item.base==null?'–':Math.round(x-item.base).toLocaleString('ko-KR'));
  });
  out.push('|'+[item.code,item.name,item.models.includes('general')?'기본 문안':item.topics.join('·')||'보류',item.method||'–',previous.get(item.code),item.exposed.length,item.effective,effects.join(' / ')||'–',[item.source,item.largeDifference?'손익 차이 유지':'',item.fixedMinority?'다른 주주 몫 유지':'',item.block].filter(Boolean).join(' · ')+(item.reason?' · '+item.reason:'')].map(escape).join('|')+'|');
 }
 fs.writeFileSync(file,out.join('\n')+'\n');
}
module.exports=context;
if(require.main===module){
 const data=vm.runInContext('('+String(audit)+')()',context());
 if(process.argv.includes("--appendix")&&!data.result.errors.length)appendix(data);
 if(process.argv[2]&&!process.argv[2].startsWith("--"))fs.writeFileSync(process.argv[2],JSON.stringify(data));
 console.log(JSON.stringify(data.result,null,2));
 if(data.result.errors.length)process.exitCode=1;
}
