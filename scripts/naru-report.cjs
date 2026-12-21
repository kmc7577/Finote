'use strict';
// Standalone review/export tool. No web routes, API calls, browser storage or writes.
const {version,B,companies,filings,holdReason,families,reports,catalog,helpers,index,topics,samsungCards}=require('./naru-catalog.cjs');
const finite=Number.isFinite;
const won=n=>finite(n)?Math.round(n).toLocaleString('ko-KR')+'원':'산정 보류';
const titles=reports.map((title,i)=>({id:'REPORT-0'+(i+1),title}));
const collector={
  fact:['기업명·종목코드','공시 접수번호·URL·표 위치','기준 기간·연결 범위·단위','대표 제품과 세부 품목',
    '주요 고객과 최종 제품','판매 단위','사업 매출과 전사 매출','가격의 귀속 주체'],
  interpretation:['사업 유형','증가·감소 요인','수요·공급 근거','일상적 사례','관찰 주제','가격 전가와 공급 점유율 가정'],
  binding:['질문 ID','사업 범위','대체 질문','매출 인식 기간','필수 근거','보류 사유','보고서 문구'],
  evidenceRule:'수치와 추정은 구분한다. 근거가 없는 비중은 null로 저장한다. 품목과 기간·단위·출처를 대조한 뒤에만 연결한다.'
};
function dates(ctx){
  const h=ctx.h;
  return {period:h.kind==='ttm'?'최근 1년('+h.end+' 기준)':ctx.c.code==='330590'?'2025년 7~12월':h.row[0]+'년',
    target:h.target.slice(0,4)+'년',end:h.end};
}
function adapt(q,ctx,period,target){
  const key=q.id, id=key.replace(/^\d+-/,'');
  const src=index.get(id);
  if(!src||src.gate)throw Error('비활성 문항 '+id);
  const value=src.variable==='valuation',g=value?null:ctx.plan.group[Number(key.split('-')[0])];
  const label=value?(key==='V1'?'이익의 꾸준함':'자산으로 돈을 벌 힘'):q.topic+' · '+q.label;
  return {...src,key,engineKey:key,label,scope:q.topic,hint:q.hint,
    question:value?target+' 이후 '+ctx.c.name+(key==='V1'?
      '의 이익은 같은 업종과 비교해 얼마나 꾸준할까요?':particle(ctx.c.name)+' 가진 자산으로 같은 업종에 비해 얼마나 잘 벌까요?'):
      q.topic+' · '+target+'에는 '+q.label+particle(q.label)+' '+period+'보다 어떻게 달라질까요?',
    report:{...src.report,watch:value?src.report.watch:q.topic+' · '+src.report.watch},
    unit:value?'배':g.unit,description:value?'같은 업종의 최근 12개월 배수에 한 번만 적용해요.':
      g.assumption||g.customer+' 기준으로 판단해요. '+g.pricing+'.',
    activation:ctx.plan.hold?'기존 경로 검토':'기존 경로',formula:g?.formula||src.formula};
}
function particle(s){return (s.charCodeAt(s.length-1)-44032)%28?'은':'는';}
function prepare(code,method){
  const firm=companies.get(code)||filings.get(code);
  if(!firm||!filings.has(code))throw Error('대상 회사 확인 필요');
  let ctx=B.prepare(firm);
  if(method){
    if(!ctx.methods.includes(method))throw Error('사용할 수 없는 평가법');
    ctx=B.select(ctx,method);
  }
  const {period,target,end}=dates(ctx);
  const original=ctx.plan.questions.map(q=>adapt(q,ctx,period,target));
  const valuation=original.find(q=>q.variable==='valuation')||null;
  let questions=original.filter(q=>q.variable!=='valuation');
  const notes=[...ctx.plan.notes];
  if(code==='005930'){
    questions=samsungCards(period,target);
    // Never reinterpret v4 device production as AI demand or retain a hidden total.
    const group=ctx.plan.group.map(g=>({...g,ids:g.ids.filter(id=>id!=='M-01')}));
    ctx={...ctx,plan:{...ctx.plan,group,questions:ctx.plan.questions.filter(q=>q.id!=='1-M-01')}};
    notes.push('갤럭시와 삼성 TV로 스마트폰 등과 TV·모니터 등을 각각 대표해요. 구매자당 대수는 유지해요.',
      '유통 마진율이 같아 할인 후 가격과 회사가 받는 가격의 변화율이 같다고 가정해요.',
      'AI 서버용 매출 비중을 확인하지 못해 메모리 판매량은 그대로 둬요. 같은 규격의 가격 변화만 메모리 매출에 한 번 적용해요.');
  }
  const fields=valuation?[...questions,valuation]:questions;
  const active=fields.filter(q=>q.engineKey);
  if(new Set(fields.map(q=>q.key)).size!==fields.length||
     active.length!==ctx.plan.questions.length||active.some(q=>!ctx.plan.questions.some(p=>p.id===q.engineKey)))
    throw Error('중복 또는 연결 누락 '+code);
  for(const g of ctx.plan.group){
    if(g.ids.some(id=>index.get(id).excludes.some(k=>g.ids.includes(k))))throw Error('동일 사업 내 중복 '+code);
  }
  const company={code,name:firm.name,period,target,end,method:ctx.kind,
    receipt:filings.get(code).dart.rcept,scope:ctx.h.scope,hold:ctx.plan.hold||(!ctx.kind?holdReason(ctx):null),
    sources:[...ctx.plan.links],assumptions:notes,
    businesses:ctx.plan.group.map(g=>({product:g.name,customer:g.customer,model:g.modelLabel||g.kind,
      unit:g.unit,price:g.pricing,weight:g.weight,source:g.source||null,formula:g.formula||g.ids.join(' × ')}))};
  if(code==='005930'){
    company.composition={period:'2026년 1~9월',receipt:'20261116001482',table:'연결 주석 27',unit:'백만원',
      appliedTo:period,source:ctx.plan.links[0].url};
    company.aiMemory={
      product:'AI 서버용 메모리',examples:['DRAM','HBM'],customer:'서버 제조사 등',endProduct:'AI 서버',
      period,unit:'동일 규격 GB/대',shareOfMemory:null,amount:null,amountSource:null,
      contextEvidence:{receipt:'20260310002820',period:'2025년 사업보고서',section:'사업의 내용',
        url:'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260310002820',
        finding:'서버용 DRAM 고용량화와 HBM4 전망은 산업 설명으로만 사용해요. AI 서버용 매출액을 확인한 자료는 아니에요.'},
      demand:['AI 서비스 이용 확대','연산 효율 개선'],supply:['생산시설 확장','공급 지연'],
      review:'제품 예시와 관찰 가설이다. HBM과 DRAM을 서로 독립된 매출로 합산하지 않는다. AI용 금액과 같은 규격의 기준 가격을 확인해야 한다.'
    };
  }
  return {company,questions,valuation,active,ctx};
}
function calculate(plan,answers){
  if(!answers||typeof answers!=='object'||Array.isArray(answers))throw Error('답은 질문 키와 선택값 쌍이어야 합니다.');
  const input={};
  for(const [key,v] of Object.entries(answers)){
    const q=plan.active.find(q=>q.key===key);
    if(!q||!B.directions.includes(v))throw Error('미등록·보류 문항 또는 잘못된 답 '+key);
    input[q.engineKey]=v;
  }
  const r=B.compute(plan.ctx,input);
  return {sales:r.sales,op:r.op,net:r.x.ni,value:r.value,
    multiple:r.multiple,perShare:r.metrics[plan.ctx.kind]??null,steps:r.steps,netRule:r.x.netRule};
}
function summary(r){return {sales:r.sales,op:r.op,net:r.net,value:r.value};}
function report(plan,answers={}){
  const {company,active,questions,ctx}=plan;
  const current=calculate(plan,answers), neutral=calculate(plan,{});
  const judgments=[],omitted=[],impacts=[];
  for(const q of active){
    const a=answers[q.key];
    if(!Number.isInteger(a)){
      omitted.push({key:q.key,label:q.label,state:a==='unknown'?'모름':a==='skip'?'건너뛰기':'미응답'});
      continue;
    }
    const choice=q.choices.find(x=>x.answer===a);
    const text=q.report[a>0?'increase':a<0?'decrease':'same'];
    judgments.push({key:q.key,scope:q.scope,answer:a,label:q.label,choice:choice.label,factor:choice.factor,
      text:company.code==='005930'||q.variable==='valuation'?text:q.scope+' · '+text});
    if(a===0)continue;
    const other=calculate(plan,{...answers,[q.key]:0});
    const delta=finite(current.value)&&finite(other.value)?current.value-other.value:null;
    impacts.push({key:q.key,label:q.label,neutralValue:other.value,delta});
  }
  // These are marginal, one-at-a-time effects, never additive attributions.
  const comparable=impacts.filter(i=>finite(i.delta)&&Math.abs(i.delta)>1e-7);
  const largest=Math.max(0,...comparable.map(i=>Math.abs(i.delta)));
  const winners=comparable.filter(i=>Math.abs(Math.abs(i.delta)-largest)<1e-7);
  const impactText=winners.map(i=>i.label+' 답만 기준으로 되돌리면 '+won(current.value)+'에서 '+won(i.neutralValue)+
    '으로 바뀌어요. 차이는 '+won(Math.abs(i.delta))+'이에요.');
  const scenarios=winners.map(i=>{
    const q=active.find(x=>x.key===i.key),v=answers[i.key];
    return {key:i.key,question:q.report.counterfactual,
      rows:[v,0,-v].map((a,n)=>({role:['내 답','기준','반대 가정'][n],answer:a,
        choice:q.choices.find(c=>c.answer===a).label,...summary(calculate(plan,{...answers,[i.key]:a}))}))};
  });
  const watch=[];
  for(const {key} of judgments){
    const q=active.find(x=>x.key===key),topic=q.report.watch;
    let w=watch.find(x=>x.topic===topic&&x.scope===q.scope);
    if(!w){w={scope:q.scope,topic,keys:[]};watch.push(w);}
    w.keys.push(key);
  }
  const ref=ctx.refs[ctx.kind];
  const metric=ctx.kind==='PER'?'예상 주당이익':'예상 주당순자산';
  const advice=ctx.kind==='PBR'?'순자산이 양수이고 같은 업종의 자산 기준 배수를 확인할 수 있어요.':
    '이익이 양수이고 업종 이익 배수를 확인할 수 있어요.';
  const base={sales:ctx.h.row[1],op:ctx.h.row[2],net:ctx.h.row[3]??null,value:neutral.value};
  const changes=Object.fromEntries(Object.keys(base).map(k=>[k,finite(base[k])&&finite(current[k])?current[k]-base[k]:null]));
  const reason=!finite(current.value)?'한 주 가치가 보류되어 영향 순위를 매기지 않았어요.':
    !judgments.length?'아직 반영할 판단이 없어요.':!impacts.length?'답한 항목은 모두 기준과 같아요.':
    !winners.length?'비교 가능한 가치 변화가 없어요.':null;
  return [
    {...titles[0],judgments,omitted,held:questions.filter(q=>q.gate).map(q=>({key:q.key,reason:q.gate})),
      overview:company.businesses.map(b=>b.product),note:judgments.length?'명시한 답만 반영했어요.':'직접 예상한 내용이 없어요.'},
    {...titles[1],impacts,winners,impactText,reason,limit:'다른 답을 그대로 둔 차이예요. 여러 차이를 합산하지 않아요.'},
    {...titles[2],company:company.name,period:company.period,target:company.target,units:'실적은 억 원, 주당가치는 원',
      base,forecast:summary(current),changes,steps:current.steps,
      note:'가치의 기준은 모든 답을 중립으로 둔 비교값이며 현재 주가가 아니에요. 실적은 목표 기간까지 ±5% 또는 ±10%를 한 번 반영해요.',
      valuation:ref?{method:ctx.kind,metric,perShare:current.perShare,multiple:current.multiple,
        selection:advice,scaleRule:'업종 배수에 0.8, 0.9, 1, 1.1, 1.2 중 하나를 한 번 적용해요.',
        equation:finite(current.value)?current.perShare+' × '+current.multiple+' ≈ '+won(current.value):null,
        sourceMultiple:ref.multiple,period:ref.periodLabel,source:ref.url,
        explanation:ctx.kind==='PER'?'한 주가 벌 것으로 본 이익에 같은 업종 배수를 곱해요.':'한 주에 남을 순자산에 같은 업종 배수를 곱해요.'}:null,
      assumptions:company.assumptions,netRule:current.netRule,
      hold:company.hold||(ctx.kind&&!finite(current.value)?'선택한 답에서 평가 기준이 양수가 아니거나 계산에 필요한 자료가 없어요.':null),sources:company.sources},
    {...titles[3],scenarios,reason},
    {...titles[4],watch,note:watch.length?'아래 항목을 다음 공시와 비교해 보세요.':'답에 따른 관찰 항목이 아직 없어요.'}
  ];
}
function exportPlan(plan,answers={}){
  return {version,company:plan.company,questions:plan.questions,valuation:plan.valuation,report:report(plan,answers)};
}
if(require.main===module){
  const [code='005930',input='{}',method]=process.argv.slice(2);
  const data=code==='catalog'?{version,topics,families,catalog,helpers,collector,reports:titles}:
    exportPlan(prepare(code,method),JSON.parse(input));
  console.log(JSON.stringify(data,null,2));
}
module.exports={prepare,calculate,report,exportPlan,collector};
