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
 const reit=/리츠|REIT/i.test(tag)&&/^6[48]/.test(k),hasBook=book?.type==='verified'&&book.bps>0;
 const order=reit?['FFO','SOTP','DDM','PBR','PER']:isFin?['PBR','RIM','DDM','PER']:cyc?['PBR','PER','EV','DCF']:t.loss?['SALES','DCF','PER','PBR']:['PER','DCF','EV','PBR'];
 const ids=[...new Set([...order,...Object.keys(FINOTE_METHODS)])];
 return ids.map(id=>{
  const [label,need]=FINOTE_METHODS[id];
  const primary=id===ids[0],secondary=id===ids[1];
  const state=id==='PER'&&options.market?'보조 참고 계산 가능':id==='PER'&&options.canInput?'가정을 넣으면 계산':id==='PBR'&&book?.bps>0?'순자산 시나리오':'가정 입력으로 계산';
  const reason=id==='PBR'&&primary?'이 회사 유형에서는 가지고 있는 순자산을 먼저 보는 편이 맞아요. '+(hasBook?'같은 날짜의 보통주 수치가 있어요.':book?.type?.startsWith('equal')?'공시 자본을 근사해 계산할 수 있어요.':'확인한 보통주 몫이 없으면 가정을 구분해 볼 수 있어요.'):
    id==='PER'&&options.market?'이 회사는 업황에 따라 이익이 달라져요. 일반 PER과 평소 이익으로 보는 방식을 구분해요.':
    id==='PER'&&options.canInput&&!cyc?'내가 예상한 한 주 이익을 같은 업종의 배수로 비교해요.':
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
 return `<div class="valuation-picker" aria-label="평가법 선택">${automaticTable(c)}<h3>추천 기법</h3><div class="method-pick-grid recommended">${top.map(methodCardBits).join('')}</div>
 <h3>이외 기법</h3><div class="method-pick-grid">${rest.map(methodCardBits).join('')}</div></div>`;
};
// The valuation journey lives in the ordinary content area. Menus, saved cases and browser
// draft data stay outside it; repainting a step does not open or resize a dialog.
function mountFinoteValuation(title,entrySelector){
 const J=FinoteValuationJourney, existing=main.querySelector('.inline-valuation');
 let back,deck;
 if(existing){deck=existing;back=deck.leaveJourney;}
 else{
  const slot=main.querySelector('.q-card')??main, selected=entrySelector?main.querySelector(entrySelector):document.activeElement;
  const restore=FinoteViewportPosition.capture(selected,main);
  back=()=>{
   render();
   const target=entrySelector?main.querySelector(entrySelector):null;
   restore(target??main.querySelector('.method-pick,#q-title,h1'));
  };
  deck=J.E('article',null,'inline-valuation');deck.leaveJourney=back;slot.replaceChildren(deck);
 }
 if(dlg.open)dlg.close();
 const h=J.headline('h1',title),mark=J.E('p',active().name,'q-step'),body=J.E('div',null,'inline-valuation-step');
 h.id='q-title';deck.replaceChildren(mark,h,body);window.scrollTo(0,0);h.focus({preventScroll:true});
 return {body,back};
}
function openValuationMethod(c,id){
 const mode=c.id==='ss'?'samsung':'general';
 const reference=industryMultipleFor(c,'PER'),annual=c.dart?.year??(['sk','nv'].includes(c.id)?2025:null);
 const x=guidedMethods(c,mode,{canInput:!FinoteGuidedValue.eligibility(c,reference,annual)}).find(e=>e.id===id);
 if(!x)return;
 const selector='.method-pick[data-value="'+CSS.escape(id)+'"]';
 if(id==='PBR')return openBookValue(c,selector);
 if(id==='PER')return openValuationLab(c,'per',{selector});
 const methods=VALUATION_LAB_LINKS[id]||[];
 if(methods.length===1)return openValuationLab(c,methods[0],{selector});
 const menu=()=>{
  const page=mountFinoteValuation(x.label,selector),J=FinoteValuationJourney;
  const next=J.headline('h2','어떤 숫자를 기준으로 계산할까요?'),grid=J.E('div',null,'method-pick-grid');
  for(const m of methods){
   const label=FinoteValuationLab.categories[m].title;
   const item=J.button(label,'method-pick');item.dataset.variant=m;item.onclick=()=>openValuationLab(c,m,{selector,back:menu});grid.append(item);
  }
  const prev=J.button('이전','btn soft');prev.onclick=page.back;
  const footer=J.E('div',null,'valuation-exchange');footer.append(prev);
  page.body.append(next,grid,footer);
 };
 return menu();
}
function renderGuidedValue(c){
 const p=currentProjection(c),ref=industryMultipleFor(c,'PER'),canInput=Number.isFinite(p?.model.eps)&&p.model.eps>0&&Number.isFinite(ref?.multiple);
 return FinoteGuidedValue.methodsHtml(c,'general',{canInput});
}
function bookValueInline(c){
 const b=FinoteBookValue.resolve(c);
 if(!b||!Number.isFinite(b.bps)||b.bps<=0)return '';
 const what=b.type.startsWith('equal')?'한 주당 같은 몫을 나눈다고 놓은 근사치':'자기주식을 제외한 공시 보통주 기준';
 return `<p class="valuation-caption">한 주의 순자산 <b>약 ${nf(b.bps)}원</b> · ${esc(b.asOf)} · ${esc(what)}. <a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">공시</a>. PBR 카드에서 적용 배수를 보고 계산할 수 있어요.</p>`;
}
function openValuationPicker(c){
 const shell=mountFinoteValuation('평가법 골라 계산','[data-action="guidepick"]');
 shell.body.insertAdjacentHTML('afterbegin',FinoteGuidedValue.methodsHtml(c,c.id==='ss'?'samsung':'general'));
 const back=FinoteValuationJourney.button('이전','btn soft');back.onclick=shell.back;shell.body.append(back);
}
function openValuationLab(c,id,destination={}){
 const method=FinoteValuationLab.categories[id];if(!method)return;
 const getInputs=(p=currentProjection(c))=>methodInputs(c,id,p);
 const q={
  per:['net'],'per-normal':[],peg:['net'],'ev-ebitda':[],'ev-ebit':[],'ev-sales':[],psr:[],
  dcf:['investment'],fcfe:['net','investment'],'reverse-dcf':['investment'],rim:['net','payout'],ddm:['net','payout'],sotp:[],nav:['net','payout'],pffo:[]
 };
 const p=currentProjection(c);
 const reopen=()=>openValuationLab(c,id,destination);
 if(id!=='pffo'&&projectionSetup(c,p,method.title,destination.selector,reopen,destination.back))return;
 const guideKeys=(q[id]??[]).filter(key=>key!=='net'&&projectionQuestionAvailable(p,id,key));
 const step=mountFinoteValuation(method.title,destination.selector),initial=getInputs(p),benchmark=initial.benchmark;
 FinoteValuationLab.render(step.body,id,{name:c.name,benchmark,
  initial,autoStart:id==='per'&&!!benchmark&&initial.values.eps>0,compact:true,ffoScale:id==='pffo'&&p?.base.reit?p.model.sales/p.base.sales:null,saved:valuationControls(c,id),persist:value=>valuationControls(c,id,value),reportContext:()=>valuationReportContext(c),questionKeys:guideKeys,optionalNet:(q[id]??[]).includes('net')&&projectionQuestionAvailable(p,id,'net'),
  paintQuestion:(host,key,done)=>projectionQuestion(host,c,key,next=>done(getInputs(next))),
  goBack:destination.back??step.back,
  saveVisual:model=>saveVisualization(c,model,'text')});
 if(id!=='pffo')projectionSettings(c,p,step.body,reopen);
}
function openBookValue(c,selector='.method-pick[data-value="PBR"]'){
 const reference=industryMultipleFor(c,'PBR');
 const convert=(projection)=>{
  const m=projection?.model,x=m?.book;if(!x)return null;
  const base=m.startingBook,how=base.type==='proxy'?'forecast-proxy':x.type==='verified-scenario'?'forecast-verified':'forecast-equal';
  return {...base,type:how,asOf:x.target,bps:x.bps,formula:[x.start+' 공시 지배주주 자본 '+krw(base.parent/1e8),
   '기준일 이후 예상 지배주주 누적 이익 '+krw(x.additions),'같은 기간 예상 배당 '+krw(x.dividends),
   '기말 기준 주식 수 '+nf(x.endingShares)+'주'],assumption:[m.bookRule,m.payoutRule].filter(Boolean).join(' ')};
 };
 const forecast=currentProjection(c),actual=FinoteBookValue.resolve(c);
 const reopen=()=>openBookValue(c,selector);
 if(projectionSetup(c,forecast,'PBR',selector,reopen))return;
 const step=mountFinoteValuation('PBR · 가진 순자산으로 계산',selector);
 FinoteBookValue.render(step.body,{basis:actual,forward:convert(forecast),reference,period:prdText(reference?.period),company:c.name,
  reportContext:()=>valuationReportContext(c),saved:valuationControls(c,'pbr'),persist:value=>valuationControls(c,'pbr',value),saveVisual:model=>saveVisualization(c,model,'text'),peersHtml:peersCard(c,true),
  questionKeys:['payout'].filter(key=>projectionQuestionAvailable(forecast,'pbr',key)),optionalNet:projectionQuestionAvailable(forecast,'pbr','net'),paintQuestion:(host,key,done)=>projectionQuestion(host,c,key,updated=>done(convert(updated))),
  goBack:step.back});
 projectionSettings(c,forecast,step.body,reopen);
}
function openGuidedValue(c){return openValuationLab(c,'per');}
// Same adapter for the picker, the calculation screen and the catalogue audit.
function methodInputs(c,id,p){
 const initial=FinoteProjection.seeds(id,p?.model,p?.base);
 if(['per','per-normal','peg'].includes(id)){
  const ref=industryMultipleFor(c,'PER');
  initial.benchmark=FinoteBookValue.sectorBenchmark(ref,'PER',prdText(ref?.period));
  if(initial.benchmark)initial.values.multiple=initial.benchmark.value;
  else if(id==='per')delete initial.values.multiple;
 }
 if(id==='pbr'){
  const ref=industryMultipleFor(c,'PBR');
  initial.values={bps:p?.model.book?.bps,multiple:FinoteBookValue.sectorBenchmark(ref,'PBR')?.value??1};
 }
 return initial;
}
function valuationPreview(c,id,p){
 const init=methodInputs(c,id,p), M=FinoteValuationMath;
 const fields=id==='pbr'?[['bps','','num'],['multiple','','num']]:FinoteValuationLab.categories[id].fields;
 const data={};
 for(const [k,,type] of fields){
  const raw=init.values[k];
  data[k]=type==='bool'?raw===true:type==='list'?M.readList(raw):type==='parts'?M.readParts(raw):M.readNum(String(raw??''));
 }
 if(init.periods?.length)data.periods=init.periods;
 const result=M.calculate(id,data);
 return {result,init,data};
}
function automaticTable(c){
 const p=currentProjection(c);if(!p)return '';
 const rows=['pbr',...FinoteValuationLab.order].map(id=>{
  const {result,init}=valuationPreview(c,id,p);
  const label=id==='pbr'?'PBR':FinoteValuationLab.categories[id].title.split(' · ')[0];
  const ready=Number.isFinite(result.value);
  const financial=(p.base.financial||p.base.reit)&&(['psr','dcf','fcfe','reverse-dcf'].includes(id)||id.startsWith('ev-'));
  const reason=financial?'업종 제외':id==='pffo'?p.base.reit?'FFO 확인':'리츠 전용':
   p.base.reit&&!p.base.periodConfirmed?'결산 기간 확인':id==='reverse-dcf'?'비교 주가 입력':
   id==='peg'?'양의 EPS 성장 필요':id==='sotp'?'사업별 가치 확인':id==='ddm'?'배당 확인':id==='pbr'?'자본·주식 수 확인':'입력 확인';
  const desc=init.debtMax!=null?'차입금 가정':id==='pbr'&&!industryMultipleFor(c,'PBR')?'1배 예시':
   id==='pffo'?'입력 FFO':id==='nav'?'장부 기준':id==='sotp'?'동일 배수':id==='peg'?'성장 대비':init.benchmark||id==='pbr'?'업종 배수':'가정 적용';
  const amount=ready?nf(result.value,result.unit==='원'?0:2)+(result.unit==='비율'?'':result.unit):'—';
  return '<button type="button" data-action="'+(id==='pbr'?'valuation-card':'valuation-lab')+'" data-value="'+(id==='pbr'?'PBR':id)+'"><span>'+esc(label)+'</span><small>'+esc(ready?desc:reason)+'</small><b>'+esc(amount)+'</b></button>';
 });
 return '<details class="q-proof auto-values"><summary>16개 평가법 기본 계산 비교</summary><p class="caption">같은 실적 전망에 방법별 기본 가정을 적용했어요. 주식 수·배당·차입금 등 추정 항목이 포함될 수 있어요. 개별 계산기에서 따로 수정한 숫자는 제외해요. 할인 평가는 공시 기준일의 가치이며 매출·이익 배수는 전망치 기준이에요. 각 행에서 가정과 계산 과정을 확인하세요.</p>'+rows.join('')+'</details>';
}
function projectionSetup(c,p,title,selector,reopen,back){
 if(!p?.base.reit||p.base.periodConfirmed)return false;
 const J=FinoteValuationJourney,page=mountFinoteValuation(title,selector);
 page.body.append(J.headline('h3','최근 결산에 몇 개월 실적이 담겼나요?'),J.E('p','리츠는 결산 주기가 짧을 수 있어요. '+p.h.end+' 공시의 기간을 선택하면 매출·이익·배당을 1년으로 환산해요.'));
 const link=J.E('a','공시에서 기간 확인','link');link.href=FinoteLatest.link(p.h.receipts[0]);link.target='_blank';link.rel='noopener noreferrer';page.body.append(link);
 const buttons=J.E('div',null,'forecast-question');
 for(const n of [3,6,12]){
  const pick=J.button(n+'개월','btn soft');pick.onclick=()=>{if(storeForecastAnswer(c,'duration',{choice:'manual',value:n}))reopen();};buttons.append(pick);
 }
 const prev=J.button('이전','btn soft');prev.onclick=back??page.back;page.body.append(buttons,prev);return true;
}
function projectionSettings(c,p,host,reopen){
 if(!p?.base.automatic)return;
 const J=FinoteValuationJourney,wrap=J.E('details',null,'q-proof');
 wrap.append(J.E('summary','기말 주식 수'+(p.base.reit?'·결산 기간':'')+' 확인 및 변경'));
 const n=p.base.units,info=J.E('p',(n?nf(n,0)+'주 · '+p.base.shareNote:'주식 수를 확인할 수 없어요. 공시에서 자기주식을 뺀 수를 확인해 주세요.')+' 변경한 값은 같은 전망의 기말 주식 수에 함께 적용돼요. 공시 기본 EPS의 가중평균 주식 수는 별도로 유지해요.','valuation-caption');
 const field=J.E('label','기말 환산 주식 수 (주)','field'),input=J.E('input');input.type='number';input.min=1;input.step=1;input.value=n??'';field.append(input);
 const save=J.button('주식 수 적용','btn soft'),reset=J.button('자동 기준 복원','link');
 save.onclick=()=>{if(storeForecastAnswer(c,'units',{choice:'manual',value:input.valueAsNumber}))reopen();else info.textContent='1~1,000억 사이의 정수로 입력해 주세요.';};
 reset.onclick=()=>{if(storeForecastAnswer(c,'units',{choice:'unsure'}))reopen();};
 wrap.append(info,field,save,reset);
 if(p.base.reit)for(const n of [3,6,12]){
  const btn=J.button(n+'개월',p.opts.duration?.value===n?'btn primary':'btn soft');
  btn.onclick=()=>{if(storeForecastAnswer(c,'duration',{choice:'manual',value:n}))reopen();};wrap.append(btn);
 }
 host.append(wrap);
}
