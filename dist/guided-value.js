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
// One assessment drives both the cards and the 16-row table.
function guidedMethods(c,mode='general',options={}){
 const rows=options.assessment??FinoteReview.assess(c,currentProjection(c));
 return Object.entries(FINOTE_METHODS).map(([id,[label,need]])=>{
  const row=rows.find(x=>x.id===FinoteReview.keyFor[id]);
  return {...row,id,label,need,primary:row.state==='추천',secondary:false};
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
 const [name,description]=x.label.split(' · ');
 return '<button class="method-pick" type="button" data-action="valuation-card" data-value="'+esc(x.id)+'">'+
  '<span class="method-pick-name">'+esc(name)+' <small>'+esc(description)+'</small></span>'+
  '<span class="method-tag">'+esc(x.state)+'</span><span class="method-pick-reason">'+esc(x.reason)+'</span>'+
  '<span class="method-pick-open" aria-hidden="true">›</span></button>';
};
FinoteGuidedValue.methodsHtml=function(c,mode){
 const rows=FinoteReview.assess(c,currentProjection(c)), list=guidedMethods(c,mode,{assessment:rows});
 const groups=['추천','사용 가능','비추천','자료 부족','적용 불가'].map(state=>{
  const items=list.filter(x=>x.state===state);
  if(!items.length)return '';
  const cards='<div class="method-pick-grid">'+items.map(methodCardBits).join('')+'</div>';
  return state==='추천'||state==='사용 가능'?'<h3>'+state+'</h3>'+cards:
    '<details class="q-proof"><summary>'+state+' · '+items.length+'개</summary>'+cards+'</details>';
 });
 return '<div class="valuation-picker" aria-label="평가법 선택">'+automaticTable(c,rows)+groups.join('')+'</div>';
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
 const x=guidedMethods(c,mode).find(e=>e.id===id);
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
 return FinoteGuidedValue.methodsHtml(c,'general');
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
  impact:(...args)=>FinoteReview.impact(c,id,...args),initial,autoStart:id==='per'&&!!benchmark&&initial.values.eps>0,compact:true,ffoScale:id==='pffo'&&p?.base.reit?p.model.sales/p.base.sales:null,saved:valuationControls(c,id),persist:value=>valuationControls(c,id,value),reportContext:()=>valuationReportContext(c,id),questionKeys:guideKeys,optionalNet:(q[id]??[]).includes('net')&&projectionQuestionAvailable(p,id,'net'),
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
  impact:(...args)=>FinoteReview.impact(c,'pbr',...args),reportContext:()=>valuationReportContext(c,'pbr'),saved:valuationControls(c,'pbr'),persist:value=>valuationControls(c,'pbr',value),saveVisual:model=>saveVisualization(c,model,'text'),
  questionKeys:['payout'].filter(key=>projectionQuestionAvailable(forecast,'pbr',key)),optionalNet:projectionQuestionAvailable(forecast,'pbr','net'),paintQuestion:(host,key,done)=>projectionQuestion(host,c,key,updated=>done(convert(updated))),
  goBack:step.back});
 projectionSettings(c,forecast,step.body,reopen);
}
function openGuidedValue(c){return openValuationLab(c,'per');}
// Same adapter for the picker, the calculation screen and the catalogue audit.
function methodInputs(c,id,p){
 const peer=p?.peerSet;
 if(peer&&p.peerCode!==c.code)throw Error('비교 대상 기업 불일치');
 const refPeer=peer?.[id];
 const years=id==='per-normal'?refPeer?.years:null;
 const base=years?{...p.base,margins:p.base.margins?.slice(-years)}:p?.base;
 const initial=FinoteProjection.seeds(id,p?.model,base);
 if(peer&&['per','per-normal','peg','pbr'].includes(id)){
  initial.benchmark=refPeer??null;
  if(id==='pbr')initial.values={bps:p?.model.book?.bps};
  if(refPeer)initial.values.multiple=refPeer.value;
  else delete initial.values.multiple;
 }else if(['per','per-normal','peg'].includes(id)){
  const ref=industryMultipleFor(c,'PER');
  initial.benchmark=FinoteBookValue.sectorBenchmark(ref,'PER',prdText(ref?.period));
  if(initial.benchmark)initial.values.multiple=initial.benchmark.value;
  else if(id==='per')delete initial.values.multiple;
 }
 if(!peer&&id==='pbr'){
  const ref=industryMultipleFor(c,'PBR');
  initial.benchmark=FinoteBookValue.sectorBenchmark(ref,'PBR');
  initial.values={bps:p?.model.book?.bps,multiple:initial.benchmark?.value??null};
 }
 if(id!=='pbr'&&!initial.benchmark){
  delete initial.values.multiple;
  if(FinoteValuationLab.categories[id]?.fields.some(([k])=>k==='multiple')){
   initial.notes=(initial.notes??[]).filter(t=>!t.includes('배수'));
   initial.reasons=(initial.reasons??[]).filter(x=>x.key!=='multiple');
  }
 }
 if(['dcf','reverse-dcf'].includes(id))applyDebtMateriality(c,id,p,initial);
 return initial;
}
// Materiality rule for an unconfirmed interest-bearing debt total. When both ends of the bounded range
// move the per-share DCF value by at most DEBT_MATERIALITY, the conservative upper end is used and
// labelled; otherwise the range matters and the method stays held until the user supplies debt.
const DEBT_MATERIALITY=.05;
function applyDebtMateriality(c,id,p,initial){
 if(initial.debtMax==null||String(initial.values.debt??'').trim()!=='')return;
 const dcf=id==='dcf'?initial:FinoteProjection.seeds('dcf',p?.model,p?.base);
 if(dcf.debtMax==null)return;
 const M=FinoteValuationMath,data=valuationData('dcf',dcf);
 const [hi,lo]=[dcf.debtMax,dcf.debtMin??0].map(debt=>M.calculate('dcf',{...data,debt}));
 if(hi.error||lo.error||!(hi.value>0)||!(lo.value>0))return;
 const spread=Math.abs(lo.value-hi.value)/hi.value;
 if(spread>DEBT_MATERIALITY)return;
 initial.values.debt=dcf.debtMax;
 initial.debtAssumed={value:dcf.debtMax,spread};
 const range=(dcf.debtMin??0).toFixed(1)+'~'+dcf.debtMax.toFixed(1)+'억 원';
 initial.notes=(initial.notes??[]).map(t=>t.includes('임의의 값을 넣지 않고')?'Finote가 총 이자부채를 아직 모으지 못했어요. 가능한 범위 '+range+'의 양끝으로 계산한 한 주의 가치 차이가 '+(spread*100).toFixed(1)+'%로 작아, 보수적으로 상한 '+dcf.debtMax.toFixed(1)+'억 원을 넣었어요.':t);
}
function valuationData(id,init){
 const M=FinoteValuationMath;
 const fields=id==='pbr'?[['bps','','num'],['multiple','','num']]:FinoteValuationLab.categories[id].fields;
 const data={};
 for(const [k,,type] of fields){
  const raw=init.values[k];
  data[k]=type==='bool'?raw===true:type==='list'?M.readList(raw):type==='parts'?M.readParts(raw):M.readNum(String(raw??''));
 }
 if(init.periods?.length)data.periods=init.periods;
 if(Number.isFinite(init.steady)&&['dcf','fcfe'].includes(id))data.steady=init.steady;
 return data;
}
function valuationPreview(c,id,p){
 const init=methodInputs(c,id,p), M=FinoteValuationMath;
 const data=valuationData(id,init);
 const result=M.calculate(id,data);
 return {result,init,data};
}
function automaticTable(c,rows=FinoteReview.assess(c,currentProjection(c))){
 const buttons=rows.map(({id,value,unit,state,reason,ready})=>{
  const label=id==='pbr'?'PBR':FinoteValuationLab.categories[id].title.split(' · ')[0];
  const amount=ready?nf(value,unit==='원'?0:2)+(unit==='비율'?'':unit):'—';
  return '<button type="button" data-action="'+(id==='pbr'?'valuation-card':'valuation-lab')+'" data-value="'+(id==='pbr'?'PBR':id)+'"><span>'+esc(label)+'</span><small>'+state+'</small><b>'+esc(amount)+'</b><span class="method-why">'+esc(reason)+'</span></button>';
 });
 return '<details class="q-proof auto-values"><summary>16개 평가법 기본 계산 비교</summary><p class="caption">같은 전망에서 계산기별 직접 수정 전의 값이에요. 배수는 전망 시점, 할인한 가치는 공시 기준일을 기준으로 해요. 제목을 누르면 가정과 계산 과정을 볼 수 있어요.</p>'+buttons.join('')+'</details>';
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
