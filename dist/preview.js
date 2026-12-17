'use strict';
function routeIssuer(){return location.hash.match(/^#(?:simple|company)\/(ss|sk|nv|d\d{6})$/)?.[1];}
function routePage(){
 const route=location.hash.slice(1);
 if(route==='from-simple')return 2;
 if(routeIssuer())return route.startsWith('simple/')?6:0;
 const i=hashes.indexOf(route);
 return i>=0&&i<=7?i:0;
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
  return ids.map(get).filter(c=>c&&!c.demo);
 }catch{return []}
}
function rememberCompany(id){
 try{localStorage.setItem('finote-03-recent',JSON.stringify([...new Set([id,...recentCompanies().map(c=>c.id)])].slice(0,4)))}catch{}
}
function modeLinks(c){
 if(c.fromSimple)return `<div class="bridge"><span>간단 모드에서 가져온 예상 EPS와 PER입니다. 여기서 조정한 값은 화면을 나가면 사라져요.</span><a href="./simple/#report">간단 리포트로 돌아가기 →</a></div>`;
 if(page!==4)return '';
 const {analysis:a}=simpleDraft();
 const links=[c.id==='ss'?samsungFlow.links():'',questionView.link(c),a?.ok?`<a class="link" href="./simple/#report">간단 리포트 · ${esc(a.company.name)}</a>`:'',trendDraftLink()].filter(Boolean);
 return links.length?`<div class="bridge">${links.join('')}</div>`:'';
}
function trendDraftLink(){
 try{
  const data=JSON.parse(localStorage.getItem('finote-preview-03-trend'));
  const name=data.company==='a'?'이전 계산 예시':get(data.company)?.name;
  return name?`<a class="link" href="./trend/#report">이전 추세 리포트 · ${esc(name)}</a>`:'';
 }catch{return ''}
}
function guidePopup(){navigate(6)}
function trendLine(c){
 const series=c.rows.map(r=>r[1]),min=Math.min(...series),range=Math.max(...series)-min;
 const pts=series.map((x,i)=>[2+i*108/(series.length-1),range?32-28*(x-min)/range:18]);
 const path='M'+pts.map(p=>p.join(',')).join(' L');
 return `<svg class="homeSpark" viewBox="0 0 114 38" aria-hidden="true"><path d="${path} V38 H2Z" fill="#edf4ff"/><path d="${path}" fill="none" stroke="#306aff" stroke-width="2.4" stroke-linejoin="round"/><circle cx="110" cy="${pts.at(-1)[1]}" r="3.2" fill="#306aff"/></svg>`;
}
function previewHome(){
 const {draft,analysis:a}=simpleDraft(),recent=recentCompanies();
 const replies=visualReportLinks()+samsungFlow.links()+Array.from(new Set([...Object.keys(state.questions||{}),...Object.keys(state.questionHistory||{})])).map(get).filter(Boolean).map(questionView.link).join('');
 const firms=[...new Set([...recent.map(c=>c.id),...companies.filter(c=>!c.demo).map(c=>c.id)])].slice(0,4).map(get);
 const reports=Object.entries(state.reports||{}).filter(([id])=>get(id)).sort((x,y)=>y[1].savedAt-x[1].savedAt);
 return `<div class="title-row"><h1>최근 기록</h1>${button('guides','간단 분석','calc','primary')}</div>
 <div class="homecols"><section class="card desk"><div class="row"><h2>${recent.length?'최근 본 기업과 기본 기업':'기업 실적 살펴보기'}</h2><button data-action="add" class="link">${icon('add',16)} 기업 추가</button></div>
 ${firms.map(c=>{const row=c.rows.at(-1); return `<button class="firm" data-action="openCompany" data-id="${esc(c.id)}">${logo(c,43)}<span><b>${esc(c.name)}</b><small>${esc(c.industry||c.code)} · ${row[0]}년</small></span>${trendLine(c)}<span><small>매출</small><b>${cash(row[1])} 원</b></span></button>`}).join('')}
 </section><section class="card desk"><h2>내 리포트</h2>
 ${replies}
 ${a?.ok?`<a class="draft" href="./simple/#report"><b>${esc(a.company.name)} · 이전 간단 모드</b><small>${esc(a.status)}</small></a>`:draft?'<a href="./simple/#archive" class="draft">직접 입력 이어서 하기</a>':''}
 ${trendDraftLink()}
 ${reports.map(([id,r])=>`<button class="draft" data-action="reportFor" data-id="${esc(id)}"><b>${esc(get(id).name)}</b><small>${esc(r.hypothesis||r.question||'작성 중')}</small></button>`).join('')}
 ${!draft&&!replies&&!reports.length&&!trendDraftLink()?'<p class="caption">저장한 리포트가 없어요.</p>':''}
 <button class="btn soft" data-action="page" data-value="4">기업 리포트 열기</button></section></div>
 <div class="homebar"><a class="btn" href="./dart/#dart-archive">저장한 OpenDART 분석</a>${button('practice','가상 상점 연습','light')}${button('lessonList','평가법 배우기','book')}${button('pubsources','공공 자료','list')}${button('backup','백업 및 복원','db')}</div>`;
}
