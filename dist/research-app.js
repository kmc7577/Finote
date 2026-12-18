'use strict';
// Limit notes and sources to inputs that feed the selected valuation.
function reviewNote(id,text){
 if(!id)return true;
 if(/PEG/.test(text))return id==='peg';
 if(id==='per'&&/배당|순자산|기말 전체 유통|기말 유통 보통주|자본변동|현금·차입금|매출 구성|자본변화/.test(text)&&!/EPS|환산 주식|평균 주식/.test(text))return false;
 if(!['pbr','rim','ddm','nav'].includes(id)&&/총 현금배당|배당 지급액|배당 결정|주주환원|결산배당/.test(text))return false;
 return true;
}
function valuationReportContext(c,id){
 const rows=[],refs=[];let date='공시 기준일 미확인 · 사용자가 넣은 계산 가정';
 const source=FinoteCompanyEvidence.source(c);
 if(source)refs.push({text:source.label,url:source.url});
 if(c.id==='ss'){
  const objects=state.samsung?.draft;
  if(objects?.horizon){
   const inputs=SamsungSimple.baseline(c,FinoteLatestData.companies.ss);
   const x=SamsungSimple.calculateHorizon(inputs,objects);
   date=(inputs.end||'공시 기간 미확인')+' 최근 4분기 기준 → 2027년 말 실적 전망';
   refs.push({text:'삼성전자 2026년 3분기 연결 공시',url:SamsungSimple.filing.quarter});
   if(!x.hold)rows.push('기준 연간 매출 '+krw(inputs.sales)+' → 전망 '+krw(x.sales)+'.',
    '연 매출 변화 '+(x.annual>0?'+':'')+x.annual.toLocaleString('ko-KR',{maximumFractionDigits:4})+'%'+' · 매출원가율 '+nf(x.costRate,2)+'%'+'('+SamsungSimple.costBasis(inputs,objects.horizon.costRate)+')'+'.',
    '연 변화율을 '+inputs.months+'개월 복리로 적용한 배율은 '+nf(x.multiplier,9)+'배예요. 2027년 1~12월 합계가 아니라 연간 수준이에요.',
    '판관비는 연 물가 가정 '+nf(SamsungSimple.inflation,2)+'%를 한 번 반영했어요. 연구개발비 등은 공시 판관비에 포함된 범위에서 반영했어요.',
    '2027년 말 영업이익 전망 '+krw(x.op)+'. 당시 공시와 전망의 시점을 구분해요.');
  }
 }else{
  const d=FinoteQuestions.draft(c,state.questions?.[c.id]), m=FinoteQuestions.model(c,d);
  if(m.horizon){
   date=(m.horizon.dateKnown?m.horizon.end:m.horizon.row[0]+'년 연간 기준')+' → 2027년 말 실적 전망';
   rows.push(FinoteForecastHorizon.reason(m.horizon) + " " + FinoteForecastHorizon.period(m.horizon) + " 동안 연 변화율을 복리로 적용했어요.");
   for(const r of m.horizon.receipts)refs.push({text:'실적 전망에 사용한 DART 공시',url:FinoteLatest.link(r)});
  }
  const proj=FinoteQuestions.forecast(c,m);
  if(Number.isFinite(proj?.sales)&&m.focus!=='net'&&!state.questions?.[c.id]?.forecastAnswers?.duration)rows.push('기준 연간 매출 '+krw(m.base[1])+' → 예상 '+krw(proj.sales)+'.');
  if(m.focus==='net'&&Number.isFinite(proj?.forecastNet))rows.push('같은 기간 공시 당기순이익 '+krw(m.base[3])+' → 예상 '+krw(proj.forecastNet)+'. 영업수익은 별도 전망하지 않았어요.');
  if(m.segment&&Number.isFinite(proj?.sales)){
   const other=m.base[1]-m.segment.base;
   rows.push(m.segment.name+' 공시 매출 '+krw(m.segment.base)+' → 예상 '+krw(proj.sales-other)+'. 남은 사업 '+krw(other)+'를 유지해서 전체 '+krw(proj.sales)+'에 한 번만 반영했어요.');
   refs.push({text:m.segment.name+' 기준일 '+m.segment.end+' 사업별 공시',url:m.segment.url});
  }
  if(Number.isFinite(proj?.op)&&!state.questions?.[c.id]?.forecastAnswers?.duration){
   const split=m.horizon&&FinoteForecastHorizon.split(c,m.horizon), rate=FinoteQuestions.ratio(m.base), adjusted=rate+(m.cost?.rate??0);
   const assumptions=split&&m.base[1]>0?'공시 원가율 '+nf(100*split.cost/m.base[1],2)+'%, 판매·관리비 비율 '+nf(100*split.sga/m.base[1],2)+'%를 유지했어요.':Number.isFinite(rate)?'매출 100원당 전체 영업비용 '+nf(rate,2)+'원 → '+nf(adjusted,2)+'원. 제조원가만의 비율은 아니에요.':'';
   rows.push('예상 영업이익 '+krw(proj.op)+'. '+assumptions);
   if(split?.url&&!refs.some(x=>x.url===split.url))refs.push({text:'매출원가와 판매·관리비 연결 손익계산서',url:split.url});
  }
 }
 const scenario=typeof currentProjection==='function'?currentProjection(c):null,model=scenario?.model;
 if(model){
  rows.push(...(model.cautions??[]).filter(t=>reviewNote(id,t)));
  if(scenario.base.periodConfirmed)rows.push('연 환산 기준 매출 '+krw(scenario.base.sales)+' → 예상 '+krw(model.sales)+'.');
  for(const t of projectionNetLines(model))rows.push(t[3]);
  if(Number.isFinite(model.ni))rows.push('같은 안의 예상 연간 당기순이익 '+krw(model.ni)+'. '+model.netRule);
  if(Number.isFinite(model.parentNI))rows.push('예상 연간 지배주주 순이익 '+krw(model.parentNI)+'.');
  if(Number.isFinite(model.eps))rows.push('예상 연간 보통주 기본 EPS '+nf(model.eps,2)+'원. '+model.sharesRule);
  if(model.book&&['pbr','rim','nav'].includes(id)){rows.push('기준일 '+model.book.start+' 공시 지배주주 자본 '+krw(model.startingBook.parent/1e8)+' + 누적 예상 이익 '+krw(model.book.additions)+' − 예상 배당 '+krw(model.book.dividends)+' = '+model.book.target+' 예상 지배주주 자본 '+krw(model.book.parent)+'.');
   rows.push('기말 기준 주식 수 '+nf(model.book.endingShares)+'주 · '+model.bookRule+' '+(model.startingBook.type==='proxy'?'환산 주식 수 기준이에요.':model.book.type==='equal-scenario'?'보통주와 우선주가 한 주당 같은 순자산을 갖는 시나리오예요.':'공시 보통주 기준으로 나눠요.'));}
  if(['pbr','rim'].includes(id)&&typeof FinoteReview!=='undefined'){
   const zero=FinoteReview.zeroPayout(c,id,scenario);
   if(zero?.material)rows.push('배당 자료 미수집 · 비교 가정 35%의 영향: 배당을 0%로 보면 같은 계산의 한 주 가치는 '+nf(zero.value,0)+'원('+(zero.diff>0?'+':'')+(zero.diff*100).toFixed(1)+'%)이에요.');
  }
  for(const a of model.links??[])if(a?.url&&reviewNote(id,a.text)&&!refs.some(r=>r.url===a.url))refs.push(a);
 }
 let pdfSummary=null,pdfCharts=null;
 if(model){
  const h=scenario.h,asOf=h?.end?String(h.end).slice(0,7):(h?.row?.[0]??'공시 기준');
  const a=n=>Number.isFinite(n)?krw(n):'—';
  const base=scenario.base;
  const split=scenario.c.id==='ss'||base.reit||scenario.d.focus==='net'?null:FinoteForecastHorizon.split(scenario.c,h), ss=scenario.c.id==='ss'?SamsungSimple.baseline(scenario.c,FinoteLatestData.companies.ss):null;
  const sx=ss?SamsungSimple.calculateHorizon(ss,scenario.d):null;
  const signed=n=>Number.isFinite(n)?(n<0?'−':'')+krw(Math.abs(n)):'—';
  const expense=ss&&sx&&!sx.hold?[['매출원가',a(ss.cost),a(sx.cost)],['판관비',a(ss.selling),a(sx.selling)]]:
   split&&base.sales>0&&model.sales>0?[['매출원가',a(split.cost),a(split.cost*model.sales/base.sales)],['판관비',a(split.sga),a(split.sga*model.sales/base.sales)]]:[];
  const costActual=ss&&Number.isFinite(ss.sales)?{sales:ss.sales,parts:[ss.cost,ss.selling,ss.op]}:
   split?{sales:base.sales,parts:[split.cost,split.sga,base.op]}:null;
  const anchored=base.end??asOf;
  const cleanCosts=costActual&&costActual.sales>0&&costActual.parts.every(n=>Number.isFinite(n)&&n>=0)&&
   Math.abs(costActual.parts.reduce((a,b)=>a+b,0)-costActual.sales)<=Math.max(.02,costActual.sales*1e-7);
  const marginRows=(c.rows??[]).filter(r=>Number.isInteger(r[0])&&r[0]<=Number(String(anchored).slice(0,4))&&r[1]>0&&Number.isFinite(r[2]))
   .sort((a,b)=>a[0]-b[0]).slice(-5).map(([year,sales,op])=>[String(year),100*op/sales]);
  if(cleanCosts||source&&marginRows.length>=3)
   pdfCharts={cost:cleanCosts?{period:String(anchored)+' 기준 연결',parts:costActual.parts.map(n=>100*n/costActual.sales)}:null,
    margins:source&&marginRows.length>=3?{label:'저장한 연간 공시 · 영업이익 ÷ 매출',points:marginRows}:null};
  const history={ '세전이익':base.pretax,'법인세':base.tax,'영업 외 합계':Number.isFinite(base.pretax)&&Number.isFinite(base.op)?base.pretax-base.op:null,
   '영업 외·세금 합계':Number.isFinite(base.net)&&Number.isFinite(base.op)?base.net-base.op:null };
  pdfSummary={from:asOf+' 공시',to:'2027년 말 연간 수준',lines:[
   [scenario.d.focus==='net'?'공시 영업수익':'연간 매출 수준',a(base.sales),scenario.d.focus==='net'?'별도 전망 없음':a(model.sales)],...expense,['연간 영업이익 수준',signed(base.op),signed(model.op)],
   ...projectionNetLines(model).map(([key,,v])=>[key,signed(history[key]),signed(v)]),
   ['연간 당기순이익 수준',signed(base.net),signed(model.ni)],
   ['지배주주 순이익',signed(base.parentNI),signed(model.parentNI)],
   ['예상 보통주 EPS','—',Number.isFinite(model.eps)?nf(model.eps,2)+'원/주':'—'],
   ['기말 지배주주 순자산',a(model.startingBook?.parent/1e8),a(model.book?.parent)],
   ['주당 순자산',Number.isFinite(model.startingBps)?nf(model.startingBps,2)+'원':'—',Number.isFinite(model.book?.bps)?nf(model.book.bps,2)+'원':'—']
  ].filter(row=>(row[1]!=='—'||row[2]!=='—')&&(!row[0].includes('순자산')||['pbr','rim','nav'].includes(id)))};
 }
 return {rows,date,refs,pdfSummary,pdfCharts};
}
function saveVisualization(c,data,renderAs){
 const old=state.visualReports??[];
 if(old.length>=80){toast('저장 공간이 제한돼요. 기존 리포트를 그대로 유지했어요.');return false;}
 const model=FinoteResearchVisual.normalize(data,{retainRowBreaks:renderAs==='text'});
 if(renderAs==='text'){if(data.pdfSummary)model.pdfSummary=data.pdfSummary;if(data.pdfMultiple)model.pdfMultiple=data.pdfMultiple;if(data.pdfCharts)model.pdfCharts=data.pdfCharts;}
 const item={id:'vr-'+(crypto.randomUUID?.()??Date.now().toString(36)+Math.random().toString(36).slice(2)),time:Date.now(),companyId:c.id,model,...(renderAs==='text'?{renderAs}:{} )};
 state.visualReports=[item,...old];
 if(!webBackup.validate(state)){state.visualReports=old;toast('리포트 일부가 저장 형식의 길이 제한을 넘어요. 이전 저장본은 그대로예요.');return false;}
 if(save('리포트를 저장했어요.'))return true;
 state.visualReports=old;return false;
}
function visualReportLinks(){
 return (state.visualReports??[]).map(x=>`<button class="draft" type="button" data-action="open-visual-report" data-value="${esc(x.id)}"><b>${esc(x.model.company)} · ${x.renderAs==='text'?'리서치 리포트':'이미지 리포트'}</b><small>${esc(x.model.method)} · ${esc(new Date(x.time).toLocaleDateString('ko-KR'))}</small></button>`).join('');
}
function openVisualReport(id){
 const m=state.visualReports?.find(x=>x.id===id);if(!m)return;
 popup(m.model.company+' 리서치 리포트','<div id="saved-image-report"></div><button class="btn" type="button" data-action="close">닫기</button>',true);
 if(m.renderAs==='text')FinoteValuationJourney.renderReportText($('#saved-image-report',dlg),m.model);else FinoteResearchVisual.render($('#saved-image-report',dlg),m.model);
}
function paintInlineResearch(){
 $$('[data-pdf-report]',main).forEach(p=>{
  if(p.childNodes.length||typeof FinoteReportPdf==='undefined')return;
  try{FinoteReportPdf.mount(p,JSON.parse(p.dataset.pdfReport));}catch{}
 });
 $$('[data-visual-report]',main).forEach(p=>{
  if(p.childNodes.length)return;
  try{FinoteResearchVisual.render(p,JSON.parse(p.dataset.visualReport));}catch{p.textContent='이미지 형식을 읽을 수 없어 아래 텍스트 리포트를 표시했어요.';}
 });
}
