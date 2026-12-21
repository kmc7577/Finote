'use strict';
const Naru=(()=>{
 const picks=[
  ['005930','갤럭시와 메모리','phone'],['271560','초코파이와 포카칩','pie'],
  ['005380','승용차와 SUV','car'],['035420','검색 광고와 쇼핑','web']
 ];
 // Keep the annual filing attached to the public entry even for ss/sk/nv.
 let filings;
 function count(c){
  if(!c||c.custom||c.demo||c.quick||typeof NaruCatalog==='undefined')return 0;
  filings??=new Map(pubCompanies().map(r=>[r.code,r.dart.rcept]));
  const record=NaruCatalog[c.code];
  return record&&record[0]===filings.get(c.code)?record[1]:0;
 }
 function ready(c){
  if(!count(c))return false;
  const ctx=FinoteBusinessView.context(c);
  return !!ctx.kind&&!ctx.plan.hold&&ctx.plan.questions.length===count(c);
 }
 function entry(c){
  const ok=ready(c),draft=state.business?.[c.id];
  return `<section class="naru-entry"><div><h2>${ok?'내 생각으로 한 주 가치 알아보기':'간단분석 준비 중'}</h2><p>${ok?'제품과 사업에 관한 질문 '+count(c)+'개에 답하면 예상 실적과 리포트를 볼 수 있어요.':'질문과 계산 근거를 확인하고 있어요. 기업 정보와 저장한 리포트는 계속 볼 수 있어요.'}</p></div>${
    ok?'<button class="btn primary" data-action="guides">'+(draft?.at>=count(c)?'결과 다시 보기':draft?.at?'분석 이어서 하기':'간단분석 시작')+' →</button>':'<button class="btn soft" data-action="search">다른 기업 찾기</button>'}</section>`;
 }
 function home(){
  const recent=recentCompanies().slice(0,4);
  const cards=picks.map(([code,text,picture])=>{
   const c=get(canonicalIssuer('d'+code));
   if(!ready(c))return '';
   return `<button class="naru-firm" data-action="pick" data-id="${esc(c.id)}">
    <img src="naru-products.svg#${picture}" alt="" width="84" height="76">
    <strong>${esc(code==='005380'?'현대차':c.name)}</strong><span>${text}</span>
    <small>질문 ${count(c)}개 <b aria-hidden="true">→</b></small></button>`;
  }).join('');
  return `<section class="naru-hero">
   <div><h1>내 생각으로 그려보는<br><em>한 주의 가치</em></h1>
   <p>익숙한 제품에 대한 질문에 답하고<br>나만의 기업 분석 리포트를 만들어 보세요.</p>
   <button class="naru-search" data-action="search">${icon('search',23)}<span>기업명 또는 종목코드 검색</span><b>검색</b></button></div>
   </section>
   ${recent.length?'<div class="naru-recent">최근 본 기업 '+recent.map(c=>'<button data-action="pick" data-id="'+esc(c.id)+'">'+esc(c.name)+'</button>').join('')+'</div>':''}
   <section class="naru-picks"><div><h2>익숙한 기업으로 시작하기</h2><button data-action="browse">전체 기업 보기 <span aria-hidden="true">→</span></button></div>
   <div class="naru-grid">${cards}</div></section>
   <section class="naru-learn"><div>${icon('book',24)}<h2>기업 분석이 처음이라면</h2></div>
   <button data-action="about">나루 사용법 <span>›</span></button>
   <button data-action="lessonList">가치 평가법 배우기 <span>›</span></button>
   <button data-action="page" data-value="5">저장한 리포트 보기 <span>›</span></button></section>`;
 }
 function about(){
  popup('나루 사용법','<div class="naru-about"><h3>1. 아는 기업을 찾아보세요</h3><p>기업이 무엇을 팔고 얼마나 벌었는지 먼저 살펴볼 수 있어요. 준비 중인 기업은 자료만 열려 있어요.</p><h3>2. 한 번에 하나씩 답해 보세요</h3><p>제품을 살 사람 수나 가격을 떠올려 보세요. 모르는 질문은 넘겨도 돼요. 그 부분은 조정하지 않아요.</p><h3>3. 내 생각이 만든 차이를 확인하세요</h3><p>같은 평가법으로 내 답을 반영하기 전과 후를 비교해요. 예상 가치는 가정에 따라 달라져요. 실제 주가를 예측하거나 투자를 권하지 않아요.</p><p>나루는 여의나루에서 이름을 따왔어요. 여의도의 전문가들이 하는 기업 분석을 누구나 직접 해 볼 수 있도록 돕고 싶어요.</p></div>');
 }
 return {home,count,ready,entry,about};
})();
