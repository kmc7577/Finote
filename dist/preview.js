'use strict';
function routePage(){
 const route=location.hash.slice(1);
 if(route==='from-simple')return 2;
 const i=hashes.indexOf(route);
 return i>=0&&i<6?i:5;
}
function simpleDraft(){
 try{
  const loaded=FinoteSimple.parseState(localStorage.getItem(FinoteSimple.STORAGE_KEY));
  if(loaded.ok)return {draft:loaded.state,analysis:FinoteSimple.analyze(loaded.state)};
 }catch{}
 return {};
}
function transferSimple(){
 const {draft,analysis:a}=simpleDraft();
 if(!a?.ok || !allowed(a.cur.eps,.01,1e9) || !allowed(draft.multiples.per,.01,500)){
  page=5;toast('이어서 계산할 수 없어요. 간단 모드의 EPS와 PER을 확인하세요.');return;
 }
 fastCo={id:'tmp',custom:true,quick:true,fromSimple:true,rows:[[a.company.year||'기준']],name:a.company.name,industry:'간단 모드',code:'',eps:a.base.eps};
 scenarios.tmp={...newEstimate(fastCo),mode:'direct',direct:a.cur.eps,pe:draft.multiples.per,example:false,quote:a.company.price||''};
}
function recentCompanies(){
 try{
  const ids=JSON.parse(localStorage.getItem('finote-03-recent')||'[]');
  return ids.map(get).filter(Boolean);
 }catch{return []}
}
function rememberCompany(id){
 try{localStorage.setItem('finote-03-recent',JSON.stringify([...new Set([id,...recentCompanies().map(c=>c.id)])].slice(0,4)))}catch{}
}
function modeLinks(c){
 if(c.fromSimple)return `<div class="bridge"><span>간단 모드에서 가져온 예상 EPS와 PER입니다. 여기서 조정한 값은 화면을 나가면 사라져요.</span><a href="./simple/#report">간단 리포트로 돌아가기 →</a></div>`;
 const {analysis:a}=simpleDraft();
 if(page===4)return a?.ok?`<div class="bridge"><span>간단 모드 · ${esc(a.company.name)}</span><a href="./simple/#report">한 장 리포트 열기 →</a></div>`:'';
 if(page===2)return '';
 return `<div class="bridge"><span>${esc(c.name)} · 기준 연도와 매출을 간단 모드로 가져갈 수 있어요.</span><button class="link" data-action="toSimple">간단 모드 →</button><button class="link" data-action="page" data-value="2">전문가 모드(최신 연도) →</button></div>`;
}
function trendLine(c){
 const series=c.rows.map(r=>r[1]),min=Math.min(...series),range=Math.max(...series)-min;
 const pts=series.map((x,i)=>[2+i*108/(series.length-1),range?32-28*(x-min)/range:18]);
 const path='M'+pts.map(p=>p.join(',')).join(' L');
 return `<svg class="homeSpark" viewBox="0 0 114 38" aria-hidden="true"><path d="${path} V38 H2Z" fill="#edf4ff"/><path d="${path}" fill="none" stroke="#306aff" stroke-width="2.4" stroke-linejoin="round"/><circle cx="110" cy="${pts.at(-1)[1]}" r="3.2" fill="#306aff"/></svg>`;
}
function previewHome(){
 const {draft,analysis:a}=simpleDraft(),recent=recentCompanies();
 const firms=[...new Set([...recent.map(c=>c.id),...companies.map(c=>c.id)])].slice(0,4).map(get);
 const reports=Object.entries(state.reports||{}).filter(([id])=>get(id)).sort((x,y)=>y[1].savedAt-x[1].savedAt);
 const start=draft?'./simple/':'./simple/#virtual';
 const hero=`<section class="welcome">
  <div><div class="version">FINOTE &nbsp; / &nbsp; 0.3 PREVIEW</div>
  <h1>${draft?'분석을 이어가세요':'가격이 오르면, 이익은<br>얼마나 달라질까요?'}</h1>
  <p>${draft?esc(a?.company?.name||'직접 입력')+' · 마지막으로 작업한 화면을 엽니다.':'가상 A사(식품)의 가격과 판매량을 바꾸고 주당가치를 확인해 보세요.'}</p>
  <div class="startlinks"><a class="btn primary" href="${start}">${draft?'간단 모드 이어서 보기':'가상 A사로 시작'} &nbsp; →</a><a href="./simple/#start">다른 방법으로 시작</a></div></div>
  <div class="example"><div>가상 A사(식품) &nbsp;·&nbsp; 식품 가격과 영업이익</div>
    <div class="exrow"><span>가격 유지</span><i style="width:76%"></i><b>130억</b></div>
    <div class="exrow"><span>2% 인상</span><i style="width:83%"></i><b>142억</b></div>
    <div class="gain">영업이익 <strong>+12억 원</strong></div><small>판매량과 단위당 변동비가 그대로인 경우</small>
  </div></section>`;
 return hero+`<div class="homecols"><section class="desk"><div class="row"><h2>${recent.length?'최근 본 기업과 기본 기업':'기업 실적 살펴보기'}</h2><button data-action="add" class="link">${icon('add',16)} 기업 추가</button></div>
 ${firms.map(c=>{const row=c.rows.at(-1); return `<button class="firm" data-action="openCompany" data-id="${esc(c.id)}">${logo(c,43)}<span><b>${esc(c.name)}</b><small>${esc(c.industry||c.code)} · ${row[0]}년</small></span>${trendLine(c)}<span><small>매출</small><b>${cash(row[1])} 원</b></span><span>›</span></button>`}).join('')}
 </section><section class="desk"><div class="row"><h2>내 리포트</h2>${icon('doc',21)}</div>
 ${a?.ok?`<a class="draft" href="./simple/#report"><b>${esc(a.company.name)} · 간단 모드</b><small>${esc(a.status)}</small></a>`:''}
 ${reports.slice(0,3).map(([id,r])=>`<button class="draft" data-action="reportFor" data-id="${esc(id)}"><b>${esc(get(id).name)}</b><small>${esc(r.hypothesis||r.question||'작성 중')}</small></button>`).join('')}
 ${!a?.ok&&!reports.length?`<p class="emptymsg">아직 작성한 리포트가 없어요.<br>기업을 고르고 실적에 대한 생각을 기록해 보세요.</p>`:''}
 <button class="btn soft" data-action="page" data-value="4">${reports.length?'리포트 열기':'기업 리포트 작성'} →</button></section></div>
 <div class="homebar">${button('lessonList','평가법 배우기','book')}${button('pubsources','공공 자료','list')}${button('backup','백업 및 복원','db')}</div>`;
}
