'use strict';
const FinoteGuidedValue=(()=>{
 const positive=n=>Number.isFinite(n)&&n>0;
 function eligibility(c,reference,baseYear){
  if(!c||c.demo||c.quick||c.custom)return '이 기업은 공시된 보통주 기본 EPS와 적용할 업종을 확인할 수 없어요.';
  if(typeof baseYear!=='number'||!positive(c.eps))return '확인된 양수의 연간 보통주 기본 EPS가 있어야 계산할 수 있어요.';
  const type=typeof traits==='function'?traits(c):{};
  if(type.fin||type.cyc||type.loss)return '순자산이나 평소 이익의 근거를 더 확인해야 해 이 방식은 보류해요.';
  if(!positive(reference?.multiple))return '같은 시장·업종의 KOSIS 배수가 확인되지 않아 계산을 보류해요.';
  return null;
 }
 function price(eps,growth,reference){
  if(!positive(eps)||!Number.isFinite(growth)||growth<=-100||growth>1000||!positive(reference?.multiple))return null;
  const estimated=eps*(1+growth/100),won=estimated*reference.multiple;
  return positive(won)?{estimated,won}:null;
 }
 return {eligibility,price};
})();
if(typeof module!=='undefined')module.exports=FinoteGuidedValue;
const FINOTE_METHODS=Object.freeze({
 PER:['PER · 이익으로 비교','평소 벌 수 있는 보통주 이익과 같은 업종 배수가 필요해요.'],
 PBR:['PBR · 가진 순자산으로 비교','같은 날짜의 보통주 순자산·유통 주식 수와 같은 업종 배수가 필요해요.'],
 RIM:['RIM · 순자산과 추가 이익','보통주 순자산과 그 자산으로 앞으로 더 벌 이익을 확인해야 해요.'],
 EV:['EV/EBITDA · 사업 이익으로 비교','감가상각 전 이익, 적합한 업종 배수, 순부채와 다른 주주의 몫을 확인해야 해요.'],
 SALES:['EV/Sales · 기업 매출로 비교','같은 범위에서 확인된 매출과 기업가치 배수가 필요해요.'],
 PSR:['PSR · 보통주 지분과 매출 비교','매출 정의와 비교 기업의 부채 비중이 비슷해야 해요.'],
 DCF:['DCF · 앞으로 남길 현금으로 평가','앞으로 발생할 현금, 필요한 재투자, 현금의 현재 가치를 계산할 기준이 필요해요.'],
 DDM:['DDM · 앞으로 받을 배당으로 평가','보통주가 앞으로 받을 배당과 현재 가치로 바꿀 기준이 필요해요.'],
 SOTP:['SOTP · 사업별 가치 합산','사업별 가치와 보유 지분, 회사 차원의 빚이 필요해요.'],
 NAV:['NAV · 보유 자산 순가치','자산별 평가액과 같은 날짜의 빚을 확인해요.'],
 FFO:['P/FFO · 리츠 운영 이익으로 비교','같은 방법으로 계산한 리츠 운영 이익과 비교 배수가 필요해요.']
});
function notRecommended(c,id,flags){
 const {isFin,cyc,loss,reit,hasBook}=flags;
 const common={
  PER:loss?'현재 공시 이익이 적자라 보통주 이익으로 적용할 양수 배수를 만들 수 없어요.':isFin?'금융회사는 장부상 자본과 그 자본으로 버는 이익을 먼저 보는 게 더 맞아요.':cyc?'이익이 업황에 따라 크게 바뀌어 한 해 이익으로만 비교하면 기준이 흔들려요. 정상화 이익 참고만 가능해요.':'공시 보통주 이익 또는 같은 업종 배수가 확인돼야 해요.',
  PBR:hasBook?'보통주 순자산은 확인했지만 이익을 먼저 보는 회사에선 장부에 잡히지 않는 사업가치를 반영하기 어려워요.':'같은 날짜에 보통주 몫에 해당하는 자본과 유통주식 수를 함께 확인하지 못했어요.',
  RIM:hasBook?'순자산뿐 아니라 앞으로 자본비용보다 더 벌 이익의 근거가 아직 없어요.':'보통주 순자산을 확인하지 못해 초과이익 모형의 출발점이 없어요.',
  EV:isFin?'금융회사의 이자와 조달은 사업 자체라 일반 회사의 기업가치·순부채 방식과 맞지 않아요.':'이 회사와 같은 회계 기준의 예상 EBITDA, 동종 배수 및 순부채·다른 청구권이 함께 검증되지 않았어요.',
  DCF:isFin?'금융 기관은 대출·예금과 현금을 일반 영업기업처럼 나눌 수 없어요. 보통주 현금흐름이나 배당을 따로 분석해야 해요.':cyc?'호황 또는 불황 한 해의 현금으로 계속 낼 수 있는 돈을 대표하기 어려워요.':'미래 영업현금과 재투자, 할인율을 함께 볼 근거가 아직 없어요.',
  SALES:loss?'매출은 볼 수 있지만 현금을 벌어들이는 경로와 비슷한 비교기업의 배수가 먼저 필요해요.':isFin?'금융 수익을 일반 기업의 매출과 같은 값으로 볼 수 없어요.':'이익을 볼 수 있는 기업에 매출 배수만 적용하면 이익률·부채의 차이를 놓쳐요.',
  DDM:'보통주 배당의 지속성, 재투자 계획과 할인율이 확인되지 않았어요.',
  SOTP:'사업별 가치와 지분을 따로 평가할 근거가 필요해요.',
  NAV:'자산별 시가와 채무를 같은 날 기준으로 묶을 자료가 필요해요.',
  PSR:isFin?'금융회사의 영업수익을 일반 매출로 비교하면 맞지 않아요.':'같은 매출이라도 이익률과 빚이 다른 회사는 바로 비교하기 어려워요.',
  FFO:reit?'이 리츠와 비교 리츠가 같은 방식으로 공개한 주당 운영 이익과 배수가 필요해요.':'부동산 리츠에 맞춘 지표여서 이 회사를 일반적으로 비교하는 데 적합하지 않아요.'
 };
 return common[id]||'필요한 자료를 확인해 주세요.';
}
function guidedMethods(c,mode='general',options={}){
 const t=typeof traits==='function'?traits(c):{};
 const k=String(c?.ksic||'');
 const isFin=t.fin||/^6[4-6]/.test(k),cyc=mode==='samsung'||t.cyc;
 const tag=c?.name??'',book=FinoteBookValue.resolve(c);
 const reit=/리츠|REIT/i.test(tag),hasBook=FinoteBookValue.resolve(c)?.type==='verified';
 const order=reit?['FFO','SOTP','DDM','PBR','PER']:isFin?['PBR','RIM','DDM','PER']:cyc?['PBR','PER','EV','DCF']:t.loss?['SALES','DCF','PER','PBR']:['PER','DCF','EV','PBR'];
 const ids=[...new Set([...order,...Object.keys(FINOTE_METHODS)])];
 return ids.map(id=>{
  const [label,need]=FINOTE_METHODS[id];
  const primary=id===ids[0],secondary=id===ids[1];
  const state=id==='PER'&&options.market?'보조 참고 계산 가능':id==='PER'&&options.canInput?'가정을 넣으면 계산':id==='PBR'&&book?.bps>0?'순자산 시나리오':'가정 입력으로 계산';
  const reason=id==='PBR'&&primary?'이 회사 유형에서는 가지고 있는 순자산을 먼저 보는 편이 맞아요. '+(hasBook?'같은 날짜의 보통주 수치가 있어요.':book?.type==='equal'?'공시 자본을 근사해 계산할 수 있어요.':'확인한 보통주 몫이 없으면 가정을 구분해 볼 수 있어요.'):
    id==='PER'&&options.market?'업황 영향을 덜 받도록 평소 수준의 이익을 추정해 업종과 비교했어요.':
    id==='PER'&&options.canInput?'보통주 이익과 같은 업종 배수가 있어요. 추정 이익은 내가 정할 수 있어요.':
    notRecommended(c,id,{isFin,cyc,loss:t.loss||c?.eps<=0,reit,hasBook});
  return {id,label,need,reason,state,primary,secondary};
 });
}
const VALUATION_LAB_LINKS={
 PER:['per','per-normal','peg'],PBR:[],RIM:['rim'],EV:['ev-ebitda','ev-ebit'],SALES:['ev-sales'],PSR:['psr'],
 DCF:['dcf','fcfe','reverse-dcf'],DDM:['ddm'],SOTP:['sotp'],NAV:['nav'],FFO:['pffo']
};
function labButtons(methods){
 return methods.map(id=>`<button type="button" class="btn soft tiny" data-action="valuation-lab" data-value="${id}">${esc(FinoteValuationLab.categories[id].title.split(' · ')[0])} 계산</button>`).join(' ');
}
const methodCardBits=x=>{
 const split=x.label.split(' · '),tag=x.primary?'먼저 볼 방법':x.secondary?'보조 비교':null;
 const full=x.reason||x.need;
 const one=full.split(/(?<=다\.|요\.)\s+/)[0];
 return `<button class="method-pick" type="button" data-action="valuation-card" data-value="${esc(x.id)}"><span class="method-pick-name">${esc(split[0])} <small>${esc(split.slice(1).join(' · '))}</small></span>${tag?`<span class="method-tag">${tag}</span>`:''}
 <span class="method-pick-reason">${esc(one)}</span><span class="method-pick-open" aria-hidden="true">›</span></button>`;
};
FinoteGuidedValue.methodsHtml=function(c,mode,options={}){
 const list=guidedMethods(c,mode,options),top=list.filter(x=>x.primary||x.secondary),rest=list.filter(x=>!x.primary&&!x.secondary);
 return `<div class="valuation-picker" aria-label="평가법 선택"><h3>추천 기법</h3><div class="method-pick-grid recommended">${top.map(methodCardBits).join('')}</div>
 <h3>이외 기법</h3><div class="method-pick-grid">${rest.map(methodCardBits).join('')}</div></div>`;
};
function openValuationMethod(c,id){
 const mode=c.id==='ss'?'samsung':'general';
 const reference=industryMultipleFor(c,'PER'),annual=c.dart?.year??(['sk','nv'].includes(c.id)?2025:null);
 const x=guidedMethods(c,mode,{canInput:!FinoteGuidedValue.eligibility(c,reference,annual)}).find(e=>e.id===id);
 if(!x)return;
 if(id==='PBR')return openBookValue(c);
 const methods=VALUATION_LAB_LINKS[id]||[];
 if(methods.length===1)return openValuationLab(c,methods[0]);
 popup(x.label,`<p>${esc(x.reason)}</p>${x.reason===x.need?'':`<p class="caption">${esc(x.need)}</p>`}<div class="lab-links">${labButtons(methods)}</div><div class="footbtn"><button type="button" class="btn" data-action="close">닫기</button></div>`,true);
}
function renderGuidedValue(c){
 const ref=industryMultipleFor(c,'PER'),year=c.dart?.year??(c.id==='nv'||c.id==='sk'?2025:null);
 const target=FinoteQuestions.currentHorizon(c)?.target?2027:(FinoteQuestions.baseRow(c)?.[0]??year)+1;
 const why=FinoteGuidedValue.eligibility(c,ref,year)||(!(target>year)?'기준 이익의 회계연도를 전망과 맞출 수 없어요.':null);
 const ready=!why;
 return `<section class="guided-bridge"><h2>한 주의 가치는?</h2>${ready?
 `<p><b>지금 볼 수 있는 비교 기준:</b> 같은 업종 PER ${nf(ref.multiple,4)}배. 예상 한 주 이익이 정해지면 참고값을 계산할 수 있어요.</p><p class="valuation-caption">${esc(ref.source)} · ${esc(ref.market+' '+ref.sector)} · ${esc(prdText(ref.period))} · <a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">원문</a></p>`:
 `<p>지금은 자동 평가값을 표시하지 않았어요. 아래에서 다른 방법으로 계산할 수 있어요. <small>${esc(why)}</small></p>`}
 ${bookValueInline(c)} ${FinoteGuidedValue.methodsHtml(c,'general',{canInput:ready})}</section>`;
}
function bookValueInline(c){
 const b=FinoteBookValue.resolve(c);
 if(!b||!Number.isFinite(b.bps)||b.bps<=0)return '';
 const what=b.type==='equal'?'보통주·우선주가 같은 몫을 나눈다고 놓은 근사치':'자기주식을 제외한 공시 보통주 기준';
 return `<p class="valuation-caption">한 주의 순자산 <b>약 ${nf(b.bps)}원</b> · ${esc(b.asOf)} · ${esc(what)}. <a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">공시</a>. PBR 카드에서 적용 배수를 보고 계산할 수 있어요.</p>`;
}
function openValuationPicker(c){
 const catalogue=guidedMethods(c,c.id==='ss'?'samsung':'general');
 const panels=catalogue.map(x=>`<section class="valuation-fallback"><b>${esc(x.label)}${x.primary?' · 먼저 볼 방법':x.secondary?' · 보조 방법':''}</b><p>${esc(x.reason)}</p>
 ${x.id==='PBR'?'<button class="btn soft" type="button" data-action="guidedpbr">PBR 계산</button>':labButtons(VALUATION_LAB_LINKS[x.id]||[])}</section>`);
 popup('평가법 골라 계산',panels.join('')+'<button type="button" class="btn" data-action="close">닫기</button>',true);
}
function openValuationLab(c,id){
 const method=FinoteValuationLab.categories[id];if(!method)return;
 const seed={},refs=[];
 const perRef=['per','per-normal'].includes(id)&&!(c.id==='ss'&&state.samsung?.draft?.horizon?.marketPer===false)?industryMultipleFor(c,'PER'):null;
 const benchmark=FinoteBookValue.sectorBenchmark(perRef,'PER',prdText(perRef?.period));
 if(benchmark)seed.multiple=benchmark.value;
 const E=FinoteCompanyEvidence;
 const actual=c.rows?.at(-1),year=actual?.[0],report=c.dart?.rcept?E.receipt(c.dart.rcept):E.official(c.sources?.at(-1)?.[1]);
 const basis=FinoteBookValue.resolve(c);
 if(id==='rim'&&basis?.type==='verified'&&basis.bps>0){
  seed.bps=basis.bps;refs.push({text:basis.asOf+' 공시 기반 기초 보통주 BPS',url:basis.url});
 }
 if(['ev-sales','psr','ev-ebit'].includes(id)&&Number.isInteger(year)&&!c.custom&&!c.demo){
  const key=id==='ev-ebit'?2:1;
  if(actual?.[key]>0){
   seed.base=actual[key];refs.push({text:year+'년 공시 '+(key===1?'매출':'영업이익')+'이 그대로라고 놓아 채웠어요. 예상치가 있으면 바꿔 주세요.',url:report});
  }
 }
 if(id==='ddm'&&c.id==='ss')refs.push({text:'삼성전자 2025년 보통주 실제 배당은 1,668원이에요. 특별배당을 포함해 미래 반복 배당으로 자동 입력하지 않았어요.',
  url:'https://www.samsung.com/sec/ir/stock-information/shareholder-return/'});
 if(id==='per'&&c.id==='ss'&&state.samsung?.draft?.horizon){
  const b=SamsungSimple.baseline(c,FinoteLatestData.companies.ss);
  const x=SamsungSimple.calculateHorizon(b,state.samsung.draft);
  if(x.eps>0&&benchmark){
   seed.eps=x.eps;
   refs.push({text:'현재 선택으로 계산한 2027년 말 정상화 기본 EPS '+nf(x.eps,2)+'원',url:SamsungSimple.filing.quarter});
  }
  const d=state.samsung.draft,answer=d.answers.per?.value;
  if(Number.isFinite(answer)&&answer>0&&x.eps>0){
   seed.eps=x.eps;seed.multiple=answer;
   refs.push({text:'이 분석에서 직접 정한 PER '+nf(answer,4)+'배. 업종 배수 대신 사용해요.'});
  }
 }
 if(id==='per'&&!seed.eps){
  const reference=perRef,annual=c.dart?.year??(['sk','nv'].includes(c.id)?2025:null);
  if(!FinoteGuidedValue.eligibility(c,reference,annual)){
   if(c.eps>0){
    refs.push({text:annual+'년 보통주 기본 EPS '+nf(c.eps,2)+'원(실제 공시). 미래 입력과 분리해요.',url:report});
    const d=FinoteQuestions.draft(c,state.questions?.[c.id]);
    const m=FinoteQuestions.model(c,d);
    if(m.at==='result'&&m.horizon?.kind==='annual'&&m.horizon.row[0]===annual&&Number.isFinite(m.sales.rate)){
     const projection=FinoteQuestions.forecast(c,m);
     if(m.base[1]>0&&projection?.sales>0){
      seed.eps=c.eps*projection.sales/m.base[1];
      refs.push({text:'같은 사업으로 이익률, 보통주 몫과 유통 주식 비율이 유지된다고 가정해 연간 EPS에 매출 변화율을 적용했어요. 2027년 말 시나리오예요.'});
     }
    }
   }
  }
 }
 if(id==='sotp'||id==='nav'||id==='pffo')refs.push({text:'이 회사의 같은 기준으로 확인한 값이 없어 직접 시나리오에만 사용해요.'});
 popup(method.title,'<div id="valuation-lab"></div><div class="footbtn"><button class="btn" type="button" data-action="close">분석으로 돌아가기</button></div>',true);
 const ctx=valuationReportContext(c);
 FinoteValuationLab.render($('#valuation-lab',dlg),id,{name:c.name,seed,benchmark,refs:[...refs,...ctx.refs],date:ctx.date,context:ctx.rows,
  saveVisual:model=>saveVisualization(c,model)});
}
function openBookValue(c){
 const reference=industryMultipleFor(c,'PBR');
 popup('PBR · 가진 순자산으로 계산','<div id="pbr-calculator"></div><div class="footbtn"><button class="btn" type="button" data-action="close">분석으로 돌아가기</button></div>',true);
 const ctx=valuationReportContext(c);
 FinoteBookValue.render($('#pbr-calculator',dlg),{basis:FinoteBookValue.resolve(c),reference,period:prdText(reference?.period),company:c.name,context:ctx.rows,
  contextRefs:ctx.refs,saveVisual:model=>saveVisualization(c,model),peersHtml:peersCard(c,true)});
}
function openGuidedValue(c){return openValuationLab(c,'per');}
