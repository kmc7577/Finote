'use strict';
function valuationReportContext(c){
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
    '연 매출 변화 '+signed(x.annual,4)+' · 매출원가율 '+nf(x.costRate,2)+'%'+(objects.horizon.costRate===null?'(공시와 동일 가정)':'(직접 입력)')+'.',
    '2027년 말 영업이익 전망 '+krw(x.op)+'. 사진의 가치평가 입력과 실적 추정의 시점을 구분해요.');
  }
 }else{
  const d=FinoteQuestions.draft(c,state.questions?.[c.id]), m=FinoteQuestions.model(c,d);
  if(m.horizon){
   date=(m.horizon.dateKnown?m.horizon.end:m.horizon.row[0]+'년 연간 기준')+' → 2027년 말 실적 전망';
   rows.push(FinoteForecastHorizon.reason(m.horizon));
   for(const r of m.horizon.receipts)refs.push({text:'실적 전망에 사용한 DART 공시',url:FinoteLatest.link(r)});
  }
  const proj=FinoteQuestions.forecast(c,m);
  if(Number.isFinite(proj?.sales))rows.push('기준 연간 매출 '+krw(m.base[1])+' → 예상 '+krw(proj.sales)+'.');
  if(Number.isFinite(proj?.op))rows.push('예상 영업이익 '+krw(proj.op)+' · 공시 영업비용 비율을 같은 범위로 유지했어요.');
 }
 return {rows,date,refs};
}
function saveVisualization(c,data){
 const old=state.visualReports??[];
 if(old.length>=80){toast('저장 공간이 제한돼요. 기존 리포트를 그대로 유지했어요.');return false;}
 const model=FinoteResearchVisual.normalize(data);
 const item={id:'vr-'+(crypto.randomUUID?.()??Date.now().toString(36)+Math.random().toString(36).slice(2)),time:Date.now(),companyId:c.id,model};
 state.visualReports=[item,...old];
 if(!webBackup.validate(state)){state.visualReports=old;toast('리포트 일부가 저장 형식의 길이 제한을 넘어요. 이전 저장본은 그대로예요.');return false;}
 if(save('리포트 이미지를 저장했어요.'))return true;
 state.visualReports=old;return false;
}
function visualReportLinks(){
 return (state.visualReports??[]).map(x=>`<button class="draft" type="button" data-action="open-visual-report" data-value="${esc(x.id)}"><b>${esc(x.model.company)} · 이미지 리포트</b><small>${esc(x.model.method)} · ${esc(new Date(x.time).toLocaleDateString('ko-KR'))}</small></button>`).join('');
}
function openVisualReport(id){
 const m=state.visualReports?.find(x=>x.id===id);if(!m)return;
 popup(m.model.company+' 리서치 리포트','<div id="saved-image-report"></div><button class="btn" type="button" data-action="close">닫기</button>',true);
 FinoteResearchVisual.render($('#saved-image-report',dlg),m.model);
}
function paintInlineResearch(){
 $$('[data-visual-report]',main).forEach(p=>{
  if(p.childNodes.length)return;
  try{FinoteResearchVisual.render(p,JSON.parse(p.dataset.visualReport));}catch{p.textContent='이미지 형식을 읽을 수 없어 아래 텍스트 리포트를 표시했어요.';}
 });
}
