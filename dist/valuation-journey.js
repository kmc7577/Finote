'use strict';
const FinoteValuationJourney=(()=>{
 const introKey='finote-valuation-intro-v1';
 let memorySeen=false;
 const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
 const button=(t,cls='btn')=>{const x=E('button',t,cls);x.type='button';return x;};
 const n=(x,d=2)=>Number(x).toLocaleString('ko-KR',{maximumFractionDigits:d});
 const view=(container,pane)=>{for(const el of container.children)el.hidden=el!==pane;const H=pane.querySelector('[tabindex="-1"]');
  if(container.closest('.inline-valuation')){window.scrollTo(0,0);H?.focus({preventScroll:true});}
  else H?.focus({preventScroll:false});};
 const headline=(tag,t)=>{const x=E(tag,t);x.tabIndex=-1;return x;};
 function intro(method='배수'){
  const block=E('details',null,'valuation-intro');
  const message=E('p',method+'는 기준 숫자 1원에 값을 몇 배로 붙여 볼지 정하는 숫자예요. 예를 들어 순자산 100원에 1.2배를 놓으면 참고값은 120원이에요.');
  block.append(E('summary','처음이라면: 배수는 뭐예요?'),message);
  let seen=memorySeen;try{seen=seen||localStorage.getItem(introKey)==='yes';}catch{}
  if(!seen){
   memorySeen=true;try{localStorage.setItem(introKey,'yes');}catch{}
   block.open=true;const done=button('이해했어요','btn soft tiny');const skip=button('설명 건너뛰기','link');
   const acknowledge=()=>{try{localStorage.setItem(introKey,'yes');}catch{}block.open=false;done.remove();skip.remove();};
   done.onclick=acknowledge;skip.onclick=acknowledge;block.append(done,skip);
  }
  return block;
 }
 const formulas={
  per:'보통주 예상 이익(1주) × 적용 PER', 'per-normal':'보통주 이익의 가운데 값 ÷ 보통주 수 × 적용 PER',
  pbr:'보통주 주당 순자산 × 적용 PBR',peg:'PER ÷ 예상 이익 성장률(%)',
  'ev-ebitda':'예상 EBITDA × 적용 배수 = 영업기업 가치. 현금 등을 더하고 빚·우선주·비지배 몫을 뺀 뒤 보통주 수로 나눔',
  'ev-ebit':'예상 EBIT × 적용 배수 = 영업기업 가치. 현금 등을 더하고 빚·우선주·비지배 몫을 뺀 뒤 보통주 수로 나눔',
  'ev-sales':'예상 매출 × 적용 EV/Sales = 영업기업 가치. 보통주 지분가치로 조정 ÷ 보통주 수',
  psr:'예상 매출 × 적용 PSR = 보통주 지분가치. 유통 보통주 수로 나눔',
  dcf:'각 연도 FCFF ÷ (1 + 기업 할인율)^기간 및 이후 현금의 현재가치를 합침. 보통주 지분가치로 조정 ÷ 보통주 수',
  fcfe:'각 연도 보통주 현금 ÷ (1 + 요구수익률)^기간 및 이후 현금의 현재가치를 합침 ÷ 보통주 수',
  'reverse-dcf':'검토할 가치에서 명시적 기간 현금을 빼고, 남는 이후 가치에 필요한 장기 성장률을 역산',
  rim:'기초 보통주 순자산 + 각 연도의 초과이익과 이후 초과이익을 현재가치로 바꾼 합계',
  ddm:'예상 보통주 배당과 이후 계속 받을 배당을 요구수익률로 현재가치 환산',
  sotp:'각 사업 지분가치 × 보유 지분율의 합계 − 본사 빚 − 다른 청구권. 나머지 ÷ 보통주 수',
  nav:'자산별 가치 × 보유 비율의 합계 − 아직 빠지지 않은 부채·다른 청구권. 나머지 ÷ 보통주 수',
  pffo:'예상 주당 FFO × 같은 정의로 비교한 배수'
 };
 function renderReportText(host,model){
  const doc=E('article',null,'finote-written-report');
  doc.append(E('p',model.company+' · '+model.method,'q-step'),E('h2',model.headline,'written-result'),E('p',model.date,'valuation-caption'));
  for(const section of model.sections??[]){
   const box=E('section'),label=E('h3',section.title),lines=E('ul');
   for(const row of section.rows??[]){
    const item=E('li',typeof row==='string'?row:row.text);
    if(typeof row==='object'&&/^https:\/\//.test(row.url??'')){
     const a=E('a','원문');a.href=row.url;a.target='_blank';a.rel='noopener noreferrer';item.append(document.createTextNode(' · '),a);
    }
    lines.append(item);
   }
   box.append(label,lines);doc.append(box);
  }
  host.replaceChildren(doc);
  if(typeof FinoteReportPdf!=='undefined')FinoteReportPdf.mount(host,model);
 }
 function makeReport({company,date,method,kind,estimate,context=[],inputs=[],steps=[],refs=[],warning=[],pdfSummary=null,pdfMultiple=null,pdfCharts=null}){
  return {company,date,method,headline:estimate,pdfSummary,pdfMultiple,pdfCharts,
   sections:[{title:'기업·작성 기준',rows:[date,...context]}, {title:'계산식',rows:[formulas[kind]||'입력 조건이 충족될 때만 계산합니다.']},
    {title:'대입한 자료와 가정',rows:inputs.length?inputs:['확인할 수 있는 입력이 부족합니다.']},
    {title:'계산 과정',rows:steps.length?steps:['이 단계에서는 계산을 표시하지 않아요.']},
    {title:'해석과 적용 조건',rows:warning.length?warning:['실제 주가나 투자 권유가 아니에요.']},
    {title:'공시·통계·평가 방법 출처',rows:refs.length?refs:['직접 입력한 가정이에요. 시장 가격으로 확인되지 않았어요.']} ]};
 }
 return {E,button,n,view,headline,intro,formulas,makeReport,renderReportText};
})();
if(typeof module!=='undefined')module.exports=FinoteValuationJourney;
