'use strict';
function routePage(){
 const route=location.hash.slice(1);
 if(route==='from-simple')return 2;
 const i=hashes.indexOf(route);
 return i>=0&&i<6?i:0;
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
 if(page!==4)return '';
 const {analysis:a}=simpleDraft();
 const links=[a?.ok?`<a class="link" href="./simple/#report">간단 리포트 · ${esc(a.company.name)}</a>`:'',trendDraftLink()].filter(Boolean);
 return links.length?`<div class="bridge">${links.join('')}</div>`:'';
}
function trendDraftLink(){
 try{
  const data=JSON.parse(localStorage.getItem('finote-preview-03-trend'));
  const name=data.company==='a'?'가상 A사(식품)':get(data.company)?.name;
  return name?`<a class="link" href="./trend/#report">추세 리포트 · ${esc(name)}</a>`:'';
 }catch{return ''}
}
function guidePopup(){
 const c=get(state.current)||companies[0];
 const hasHistory=['ss','sk','nv'].includes(c.id);
 const trend=hasHistory?'./trend/#'+c.id:'./trend/';
 const title=hasHistory?esc(c.name)+' 추세 보기':'기업 추세 보기';
 const y=c.rows.find(r=>r[0]===year)?.[0]||c.rows.at(-1)[0];
 popup('간단 분석',`<div class="paths">
 <button data-action="practice">${icon('light',22)}<span><b>처음이라면 · 가격과 판매량</b><small>가상 상점에서 답 하나를 바꾸고 이익이 달라진 이유를 확인해요.</small></span></button>
 <a href="${trend}">${icon('list',22)}<span><b>${title}</b><small>2022~2025년 흐름을 출발점으로 삼고 달라질 부분만 바꿔요. 실제 기업 3곳과 연습용 A사를 지원해요.</small></span></a>
 <a href="./simple/">${icon('calc',22)}<span><b>사업별 가격과 판매량</b><small>식품·음료 예시 또는 직접 입력한 기업으로 시작해요. 답하지 않은 항목은 기준 실적을 유지해요.</small></span></a>
 <button data-action="toSimple">${icon('pen',22)}<span><b>${esc(c.name)} 매출로 직접 입력</b><small>${y}년 매출을 가져와요. 비용과 주식 수는 직접 확인해 주세요.</small></span></button>
 </div><div class="footbtn"><a href="./trend/" class="btn">추세 모드 목록</a>${button('page','최근 기록','doc','soft','data-value="5"')}</div>`);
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
 return `<div class="title-row"><h1>최근 기록</h1>${button('guides','간단 분석','calc','primary')}</div>
 <div class="homecols"><section class="card desk"><div class="row"><h2>${recent.length?'최근 본 기업과 기본 기업':'기업 실적 살펴보기'}</h2><button data-action="add" class="link">${icon('add',16)} 기업 추가</button></div>
 ${firms.map(c=>{const row=c.rows.at(-1); return `<button class="firm" data-action="openCompany" data-id="${esc(c.id)}">${logo(c,43)}<span><b>${esc(c.name)}</b><small>${esc(c.industry||c.code)} · ${row[0]}년</small></span>${trendLine(c)}<span><small>매출</small><b>${cash(row[1])} 원</b></span></button>`}).join('')}
 </section><section class="card desk"><h2>내 리포트</h2>
 ${a?.ok?`<a class="draft" href="./simple/#report"><b>${esc(a.company.name)} · 간단 모드</b><small>${esc(a.status)}</small></a>`:draft?'<a href="./simple/" class="draft">직접 입력 이어서 하기</a>':''}
 ${trendDraftLink()}
 ${reports.map(([id,r])=>`<button class="draft" data-action="reportFor" data-id="${esc(id)}"><b>${esc(get(id).name)}</b><small>${esc(r.hypothesis||r.question||'작성 중')}</small></button>`).join('')}
 ${!draft&&!reports.length&&!trendDraftLink()?'<p class="caption">저장한 리포트가 없어요.</p>':''}
 <button class="btn soft" data-action="page" data-value="4">기업 리포트 열기</button></section></div>
 <div class="homebar">${button('lessonList','평가법 배우기','book')}${button('pubsources','공공 자료','list')}${button('backup','백업 및 복원','db')}</div>`;
}
