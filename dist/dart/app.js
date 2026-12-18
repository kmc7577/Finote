'use strict';
(()=>{
 const $=(s,p=document)=>p.querySelector(s);
 const el=(tag,value,klass)=>{const node=document.createElement(tag);if(value!==null&&value!==undefined)node.textContent=String(value);if(klass)node.className=klass;return node;};
 const num=(n,d=2)=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:d});
 const E=FinoteCompanyEvidence;
 const urlDart='https://dart.fss.or.kr/';
 let salesChoice=null, dartIntro=true;
 const choiceText={down:'줄어들 것 같아요',same:'비슷할 것 같아요',up:'늘어날 것 같아요',unsure:'잘 모르겠어요'};
 function products(){
  const p=E.lookup(company),line=el('p',p?'하는 일 · '+p.items.join(' · ')+' ('+p.period+') · ':E.noProducts,'caption');
  const href=p?E.official(p.url):E.receipt(data?.receipt);
  if(href){
   const a=el('a',p?'출처':' DART 원문에서 확인');a.href=href;a.target='_blank';a.rel='noopener noreferrer';line.append(a);
  }
  return line;
 }
 function question(){
  const div=$('#dart-question');div.replaceChildren();
  if(!company||data?.reportCode!=='11011'||!(data.statement?.sales?.value>0))return;
  const heading=E.title(company,FinoteForecastHorizon.year,true);
  if(dartIntro){
  const match=FinoteRevenueComposition.match(company);
  const pre=block(div,'dart-revenue-brief',FinoteRevenueComposition.title);
  if(match&&match.rows.length&&match.scope===(data.fs==='CFS'?'연결':'별도')){
   const total=match.kind==='gross'?match.rows.reduce((n,x)=>n+x.amount,0):match.totalEok;
   const note=el('p',match.period+' '+match.scope+' 공시 기준 · ','caption');const a=el('a',match.label||'공시 원문');a.href=match.url;a.rel='noopener noreferrer';a.target='_blank';note.append(a);pre.append(note);
   const wrap=el('figure',null,'revenue-pie');wrap.setAttribute('aria-label','매출 구성 원형 그래프');
   const svg=(name,attrs)=>{const v=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [k,x] of Object.entries(attrs))v.setAttribute(k,String(x));return v;};
   const plot=svg('svg',{viewBox:'0 0 120 120','aria-hidden':true}),g=svg('g',{transform:'rotate(-90 60 60)',fill:'none','stroke-width':24});
   const shape=el('div',null,'revenue-pie-chart'),groups=el('ul',null,'revenue-pie-key');let off=0;
   match.rows.filter(v=>v.amount>0).forEach((row,i)=>{
    const r=100*row.amount/total,color='revenue-pie-c'+i%6;
    g.append(svg('circle',{class:color,cx:60,cy:60,r:44,pathLength:100,'stroke-dasharray':r+' '+(100-r),'stroke-dashoffset':-off}));off+=r;
    const li=el('li');li.append(el('i',null,color),el('span',row.name),el('b',num(r,1)+'%'));groups.append(li);
   });
   plot.append(g);shape.append(plot);wrap.append(shape,groups);pre.append(wrap);
   if(match.kind==='gross')pre.append(el('p','내부거래 조정 전 부문 합계를 원형의 기준으로 썼어요.','caption'));
  }else{
   const note=el('p','사업별 비중 미확인 · '+data.year+'년 전체 매출 '+shorten(data.statement.sales)+' · ','caption');note.append(refLink('공시 원문',data.url));pre.append(note);
  }
  const v=data.statement.sales,op=data.statement?.operating;
  if(!/^6[4-6]/.test(company.ksic??'')&&FinoteCommonSize.currencyEqual(v,op)&&v.value>0&&op.value>=0&&op.value<=v.value){
   const band=el('div',null,'expense-preview'),bar=el('div',null,'expense-preview-bar');
   const opRatio=100*op.value/v.value;
   for(const [i,r] of [[0,100-opRatio],[2,opRatio]]){const segment=el('i',null,'expense-c'+i);segment.style.width=r+'%';bar.append(segment);}
   band.append(el('h2',v.currency==='KRW'?'매출 100원 중':'매출 100 기준'),bar,el('p','전체 영업비용 '+num(100-opRatio,1)+' · 영업이익 '+num(opRatio,1)+'. 별도 원가·판관비는 확인하지 못했어요.','caption'));pre.append(band);
  }
  const start=el('button','간단분석 시작','btn primary');start.type='button';
  start.addEventListener('click',()=>{dartIntro=false;question();renderForecast();$('#dart-sales-question h2')?.focus();});pre.append(start);
  return;
  }
  const box=block(div,'dart-sales-question',heading);
  box.querySelector('h2').tabIndex=-1;const t=FinoteDartModel.forecast(data,{},company);
  box.append(products(),el('p',E.definition+' '+(t.baseKnown?t.baseEnd+' 공시 기준':data.year+'년 연간 공시(전망 계산상 '+t.baseEnd+' 가정)')+'에서 2027년 말까지'+(t.months?' '+num(t.months,1)+'개월':'')+'.','caption'));
  const group=el('div',null,'dart-hits');group.setAttribute('role','group');group.setAttribute('aria-label',heading);
  for(const [id,label] of Object.entries(choiceText)){
   const on=salesChoice===id,b=el('button',label+(on?'  ✓ 선택됨':''),'btn '+(on?'primary':'soft'));
   b.type='button';b.dataset.choice=id;b.setAttribute('aria-pressed',String(on));
   b.addEventListener('click',()=>{salesChoice=id;$('#dart-sales').value=id==='same'?'0':'';question();renderForecast();$('#dart-question [data-choice="'+id+'"]')?.focus();});
   group.append(b);
  }
  box.append(group);
  if(salesChoice){
   const p=el('p',salesChoice==='same'?'매출 변화율 0%. 비슷하다는 답으로 변화 없음이 적용돼요.':'비교할 연간 변화 자료가 없어 변화폭을 적용하지 않았어요. 필요하면 직접 정할 수 있어요.','caption');
   p.setAttribute('role','status');p.append(document.createTextNode(' '),refLink(data.year+'년 공시 원문',data.url));box.append(p);
  }else if(Number.isFinite(args().sales)){
   const p=el('p','매출 변화율 '+num(args().sales)+'% · 직접 입력한 가정','caption');p.setAttribute('role','status');box.append(p);
  }
 }

 const shareKey='finote-dart-live-reports-v1';
 const messages={
  'needs-key':'서버에 OpenDART 인증키가 없어 전체 기업 조회가 아직 연결되지 않았어요.',
  'key-unavailable':'서버의 OpenDART 인증키를 확인해 주세요.',
  quota:'OpenDART 조회 한도에 도달했어요. 나중에 다시 확인해 주세요.',
  busy:'동시에 요청이 많아요. 잠시 후 다시 시도해 주세요.',
  'invalid-query':'기업명 2글자 이상 또는 종목코드·고유번호를 확인해 주세요.',
  'upstream-error':'OpenDART가 제시간에 응답하지 않았어요. 기존 저장 자료는 유지돼요.',
  unavailable:'이 환경에는 실시간 OpenDART 서버가 연결되지 않았어요. 저장한 기업 자료는 기존 화면에서 볼 수 있어요.'
 };
 function status(message){$('#dart-status').textContent=message;}
 const shorten=v=>Number.isFinite(v?.value)?(v.currency==='KRW'?num(v.value/1e8)+'억 원':num(v.value)+' '+v.currency):'자료 없음';
 const refLink=(label,href)=>{
  try {const u=new URL(href);if(u.protocol!=='https:'||!['dart.fss.or.kr','opendart.fss.or.kr','kosis.kr'].includes(u.hostname))return el('span',label);
   const a=el('a',label);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a;
  }catch{return el('span',label);}
 };
 async function get(path,signal){
  let r;
  try {r=await fetch('../api/dart/'+path,{signal,cache:'no-store',headers:{Accept:'application/json'}});}
  catch(e){if(signal?.aborted)throw e;throw new Error('unavailable');}
  let j;try{j=await r.json();}catch{throw new Error('unavailable');}
  if(!r.ok)throw new Error(j?.code||'unavailable');
  return j;
 }
 const cell=(parent,tag,text)=>{const n=el(tag,text);parent.append(n);if(tag==='th')n.scope=parent.parentElement?.tagName==='THEAD'?'col':'row';return n;};
 const block=(parent,id,title)=>{const section=el('section',null,'card');if(id)section.id=id;section.append(el('h2',title));parent.append(section);return section;};
 let company=null,data=null,controller=null,searchController=null,profileVersion=0;
 function args(){
  const g=k=>{const t=$('#dart-'+k);return t.validity.valid&&t.value!==''?t.valueAsNumber:null;};
  return {sales:g('sales'),eps:g('eps'),bps:g('bps')};
 }
 function valuationLine(panel,title,n,reason,period){
  const p=el('p');const strong=el('strong',title+': ');
  p.append(strong,document.createTextNode(n?num(n.metric)+'원 × '+num(n.multiple,4)+'배 = '+num(n.won,0)+'원':reason));panel.append(p);
  if(n){
   const p=el('p',n.source+' · '+n.market+' '+n.sector+' · '+n.period.slice(0,4)+'년 '+Number(n.period.slice(4))+'월'+(n.extracted?' · 추출 '+n.extracted:'')+' · ','caption');
   p.append(refLink('통계표 원문',n.url));panel.append(p);
  }
 }
 function renderForecast(){
  const div=$('#dart-result');div.replaceChildren();
  if(!data)return;
  const annual=data.reportCode==='11011'&&data.statement?.sales?.value>0;
  $('#dart-manual').hidden=annual&&dartIntro;$('#dart-save-action').hidden=annual&&dartIntro;
  if(annual&&dartIntro)return;
  const a=args(),model=FinoteDartModel.forecast(data,a,company);
  const co={market:company.market,ksic:company.ksic};
  const perReason=FinoteDartModel.perEligibility(company,data);
  const per=perReason?null:FinoteDartModel.valuation(model.eps,industryMultipleFor(co,'PER'));
  const pbr=null; // Do not auto-multiply a company book value by an unverified index-denominator convention.
  const first=block(div,'dart-outlook','내 가정으로 본 2027년 말');
  if(!model.annual)first.append(el('p','중간 공시 수치를 연간으로 늘려 채우지 않아요. 전망과 배수 평가는 사업보고서에서 할 수 있어요.'));
  else if(model.sales===null)first.append(el('p','공시 매출과 매출 성장률이 있으면 2027년 말의 연간 매출 수준을 보여줘요.'));
  else{
   first.append(el('p','매출 '+shorten({value:model.sales,currency:model.currency})+' · 영업이익 '+shorten({value:model.op,currency:model.currency})));
   first.append(el('p','적용한 연간 매출 변화율 '+num(a.sales)+'% · '+num(model.months,1)+'개월 복리. '+(model.op===null?(/^6[4-6]/.test(company.ksic??'')?'금융회사의 비용과 이익은 일반 기업과 달라 자동 영업이익 전망은 하지 않았어요.':'같은 기간의 영업이익 또는 통화가 확인되지 않아 영업이익 전망은 보류했어요.'):model.sales>0?'예상 매출 100원 중 영업이익 '+num(FinoteCommonSize.percent(model.op,model.sales))+'원(공시 이익 비율을 유지한다고 가정).':'예상 매출이 0이라 매출 대비 비율은 표시하지 않아요.'),'caption'));
  }
  const values=block(div,'dart-values','한 주의 가치는?');
  const raw=FinoteBookValue.resolve(company), c={...company,code:company.stockCode,eps:data.common?.basicEps,
   rows:[[data.year,data.statement.sales?.value??null,data.statement.operating?.value??null,data.statement.net?.value??null]]};
  const ref=industryMultipleFor(co,'PBR'),year=String(data.year)+'년 '+data.reportName;
  const bps=Number.isFinite(data.common?.bps)?{type:'verified',bps:data.common.bps,parent:data.statement.parentEquity?.value,
   common:data.common.shares,asOf:model.baseKnown?model.baseEnd:year,url:E.receipt(data.receipt),source:'DART 공시 원문'}:raw;
  const baseRef=[{text:year+' '+(data.fs==='CFS'?'연결':'별도')+' 공시',url:E.receipt(data.receipt)}];
  const peer=FinotePeerIndex.recommend(c,PUB.dart,3);
  if(peer.length){const det=el('details',null,'q-proof');det.append(el('summary','비슷한 회사 참고'));
   for(const x of peer){const a=el('a',x.name+' · '+x.reason);a.href='../#company/d'+x.code;const p=el('p');p.append(a);det.append(p);}values.append(det);}
  const stage=el('div');const methodCards=el('div');values.append(methodCards,stage);
  const cards=guidedMethods(c,/^(19|20|24|26|30|31|41|42|50|51)/.test(company.ksic??'')?'samsung':'general',{canInput:!perReason,market:!!per});
  const ctx={date:year+' 실제 공시 → '+(model.annual?'2027년 말 시나리오':'연간 비교 자료 미확인'),refs:baseRef,
   context:Number.isFinite(model.sales)?['2027년 말 기준 연간 매출 수준 '+shorten({value:model.sales,currency:model.currency})+'.']:[]};
  const saveVisual=model=>{try{
   const prior=reports(),normalized=FinoteResearchVisual.normalize(model);
   localStorage.setItem(shareKey,JSON.stringify([{version:1,savedAt:Date.now(),company,data,scenario:{visual:normalized,renderAs:'text',assumptions:a,forecast:FinoteDartModel.forecast(data,a,company)}},...prior]));
   archive();status('이 리포트를 이 브라우저에 따로 저장했어요.');return true;
  }catch{status('기존 기록을 유지했어요. 이 리포트를 저장할 공간을 확인해 주세요.');return false;}};
  const run=key=>{
   const lab=el('div');stage.append(lab);
   const seed={},refs=[...baseRef];
   const r=['per','per-normal'].includes(key)?industryMultipleFor(co,'PER'):null;
   const benchmark=FinoteBookValue.sectorBenchmark(r,'PER',prdText(r?.period));
   if(benchmark)seed.multiple=benchmark.value;
   if(['psr','ev-sales'].includes(key)&&model.sales>0&&model.currency==='KRW')seed.base=model.sales/1e8;
   if(key==='rim'&&data.common?.bps>0)seed.bps=data.common.bps;
   if(key==='per'&&model.eps>0&&!perReason)seed.eps=model.eps;
   FinoteValuationLab.render(lab,key,{...ctx,name:company.name,seed,benchmark,refs,saveVisual,goBack:()=>stage.querySelector('button')?.click()});
  };
  const open=card=>{
   stage.replaceChildren();const back=el('button','평가법으로 돌아가기','btn soft');back.type='button';
   back.onclick=()=>{stage.replaceChildren();methodCards.hidden=false;methodCards.querySelector('button')?.focus();};
   methodCards.hidden=true;stage.append(el('h3',card.label),back);
   if(card.id==='PBR'){
    const box=el('div');stage.append(box);FinoteBookValue.render(box,{...ctx,company:company.name,basis:bps,reference:ref,period:prdText(ref?.period),contextRefs:baseRef,saveVisual,goBack:back.onclick});
   }else{
    const ids=VALUATION_LAB_LINKS[card.id]||[];
    if(ids.length===1)run(ids[0]);
    else for(const id of ids){const b=el('button',FinoteValuationLab.categories[id].title.split(' · ')[0],'btn soft');b.type='button';
     b.onclick=()=>{stage.replaceChildren(el('h3',FinoteValuationLab.categories[id].title),back);run(id);};stage.append(b);}
   }
   back.focus();
  };
  for(const [title,found] of [['추천 기법',cards.filter(x=>x.primary||x.secondary)],['이외 기법',cards.filter(x=>!x.primary&&!x.secondary)]]){
   methodCards.append(el('h3',title));const grid=el('div',null,'method-pick-grid');methodCards.append(grid);
   for(const x of found){const b=el('button',null,'method-pick');b.type='button';b.append(el('strong',x.label,'method-pick-name'),el('span',x.reason.split(/(?<=요\.)\s+/)[0],'method-pick-reason'));b.onclick=()=>open(x);grid.append(b);}
  }
  return {assumptions:a,forecast:model,per,pbr,restrictions:{per:perReason}};
 }
 function showAnalysis(){
  const panel=$('#dart-analysis'),result=$('#dart-result');
  panel.replaceChildren();result.replaceChildren();
  $('#dart-question').replaceChildren();$('#dart-manual').hidden=!data;$('#dart-save-action').hidden=!data;
  $('#dart-controls').hidden=!company;
  if(!company)return;
  const section=block(panel,'dart-company',''+company.name);
  section.append(el('p',[company.stockCode?'종목 '+company.stockCode:'종목코드 없음','고유번호 '+company.corpCode,company.market,company.ksic?'업종 '+company.ksic:null,company.closingMonth?company.closingMonth+'월 결산':null].filter(Boolean).join(' · ')));
  if(!data){section.append(products());section.append(el('p','조회할 회계연도와 보고서 종류를 선택하세요. OpenDART 고유번호 등록이 재무제표 제공을 보장하지 않아요.'));return;}
  section.append(products());
  const filing=el('p',data.year+' 회계연도 '+data.reportName+' · '+(data.fs==='CFS'?'연결':'별도')+' · ','caption');
  filing.append(refLink('DART 원문 (접수 '+data.receipt+')',data.url));section.append(filing);
  const t=el('table',null,'dart-table'),head=t.createTHead(),row=head.insertRow();
  cell(row,'th','항목');cell(row,'th',data.accumulated?'보고 누적값':'보고 연간값');
  const body=t.createTBody();
  const m=data.statement;
  for(const [title,amount] of [['매출',m.sales],['영업이익',m.operating],['당기순이익',m.net],['자본총계',m.equity],['지배기업 소유주 자본',m.parentEquity]]){
   const row=body.insertRow();cell(row,'th',title);cell(row,'td',shorten(amount));
  }
  const C=FinoteCommonSize;
  const add=(title,row,base)=>{
   if(!C.currencyEqual(row,base))return;
   const rate=C.percent(row.value,base.value);if(rate===null)return;
   const tr=body.insertRow();cell(tr,'th',title);cell(tr,'td',num(rate,1)+'%');
  };
  add('영업이익 · 매출 100원 기준',m.operating,m.sales);
  add('당기순이익 · 매출 100원 기준',m.net,m.sales);
  if(m.assets){add('자본총계 · 자산 100원 기준',m.equity,m.assets);add('부채총계 · 자산 100원 기준',m.liabilities,m.assets);}
  const c=data.common;
  for(const [title,amount,unit] of [['기본 보통주 EPS',c.basicEps,'원'],['희석 보통주 EPS',c.dilutedEps,'원'],['기말 유통 보통주',c.shares,'주'],['보통주 BPS',c.bps,'원']]){
   const row=body.insertRow();cell(row,'th',title);cell(row,'td',Number.isFinite(amount)?num(amount)+' '+unit:'자료 부족');
  }
  section.append(t);
  section.append(el('p','EPS는 연간 보통주 지표를 확인할 때만 표시해요. BPS는 보통주 단일 종류와 기말 유통주식 수가 확인될 때만 자본에서 계산해요. 다른 종류 주식의 몫을 추정해 채우지 않아요.','caption'));
  $('#dart-assumptions').hidden=false;
  $('#dart-sales').disabled=data.reportCode!=='11011'||!(m.sales?.value>0);
  $('#dart-eps').disabled=data.reportCode!=='11011'||!Number.isFinite(c.basicEps);
  $('#dart-bps').disabled=data.reportCode!=='11011'||!Number.isFinite(c.bps);
  question();renderForecast();
 }
 async function select(c){
  const i=++profileVersion;controller?.abort();
  company=c;data=null;salesChoice=null;dartIntro=true;$('#dart-assumptions').hidden=true;showAnalysis();
  const abort=new AbortController();controller=abort;
  try{
   const r=await get('companies/'+encodeURIComponent(c.corpCode),abort.signal);
   if(i!==profileVersion)return;
   if(r.data)company={...c,...r.data};
   showAnalysis();status(company.name+' · 재무제표 조건을 선택하세요.');
  }catch(e){if(!abort.signal.aborted)status(messages[e.message]||messages.unavailable);}
 }
 async function search(e){
  e.preventDefault();searchController?.abort();
  const abort=new AbortController();searchController=abort;
  const input=$('#dart-query'),q=input.value.trim(),hits=$('#dart-hits');
  hits.replaceChildren();status('OpenDART 기업 목록에서 검색 중이에요.');
  try{
   const r=await get('companies?q='+encodeURIComponent(q),abort.signal);
   if(abort.signal.aborted)return;
   status('고유번호 등록 기업 '+num(r.count,0)+'개 중 '+num(r.matched,0)+'개 일치'+(r.matched>r.companies.length?' · 최대 40개 표시':'')+'.');
   for(const c of r.companies){
    const b=el('button',[c.name,c.stockCode||'종목코드 없음',c.corpCode].join(' · '),'btn soft');
    b.type='button';b.addEventListener('click',()=>select(c));hits.append(b);
   }
   if(!r.matched)hits.append(el('p','일치하는 기업이 없어요.'));
  }catch(e){if(!abort.signal.aborted)status(messages[e.message]||messages.unavailable);}
 }
 async function fetchFinance(e){
  e.preventDefault();if(!company)return;
  const cur=company, i=++profileVersion;controller?.abort();
  const abort=new AbortController();controller=abort;
  const params=new URLSearchParams({year:$('#dart-year').value,report:$('#dart-report').value,scope:$('#dart-scope').value});
  data=null;salesChoice=null;dartIntro=true;$('#dart-assumptions').reset();$('#dart-assumptions').hidden=true;showAnalysis();status(cur.name+' 공시를 확인하고 있어요.');
  try{
   const r=await get('companies/'+encodeURIComponent(cur.corpCode)+'/finance?'+params,abort.signal);
   if(abort.signal.aborted||i!==profileVersion)return;
   data=r.data;showAnalysis();
   status(data?cur.name+' 공시를 불러왔어요.':cur.name+'의 이 기간·기준 재무제표가 OpenDART에 없어요. 다른 기간이나 별도를 선택할 수 있어요.');
  }catch(e){if(!abort.signal.aborted)status(messages[e.message]||messages.unavailable);}
 }
 function reports(){
  const raw=localStorage.getItem(shareKey);if(raw===null)return [];
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.some(r=>r?.version!==1||!Number.isFinite(r.savedAt)||typeof r.company?.name!=='string'||typeof r.data?.receipt!=='string'))throw new Error('bad-backup');
  return rows;
 }
 function archive(){
  const root=$('#dart-saved');root.replaceChildren();
  let old;try{old=reports();}catch{root.append(el('p','저장한 기록을 읽을 수 없어 원본을 수정하지 않았어요.'));return;}
  if(!old.length){root.append(el('p','저장한 실시간 공시 분석이 없어요.'));return;}
  for(const r of old){
   const box=el('details');box.append(el('summary',r.company.name+' · '+r.data.year+' '+r.data.reportName+' · '+new Date(r.savedAt).toLocaleDateString('ko-KR')));
   const p=el('p','저장한 공시 기준 · '+(r.data.fs==='CFS'?'연결':'별도')+' · ');p.append(refLink('DART 원문',r.data.url));box.append(p);
   for(const [k,label] of [['sales','매출'],['operating','영업이익'],['net','순이익']])box.append(el('p',label+': '+shorten(r.data.statement?.[k])));
   if(r.scenario?.visual){const panel=el('div');box.append(panel);box.addEventListener('toggle',()=>{if(box.open&&!panel.children.length){if(r.scenario.renderAs==='text')FinoteValuationJourney.renderReportText(panel,r.scenario.visual);else FinoteResearchVisual.render(panel,r.scenario.visual);}});}
   const a=r.scenario?.assumptions??{},x=r.scenario?.forecast??{};
   box.append(el('p','저장한 변화율 · 매출 '+(Number.isFinite(a.sales)?num(a.sales)+'%':'미입력')+' · EPS '+(Number.isFinite(a.eps)?num(a.eps)+'%':'미입력')+' · BPS '+(Number.isFinite(a.bps)?num(a.bps)+'%':'미입력')));
   box.append(el('p','예상 매출 '+shorten({value:x.sales,currency:x.currency})+' · 예상 영업이익 '+shorten({value:x.op,currency:x.currency})));
   valuationLine(box,'PER',r.scenario?.per,'보류');
   valuationLine(box,'PBR',r.scenario?.pbr,'보류');
   root.append(box);
  }
 }
 $('#dart-search').addEventListener('submit',search);
 $('#dart-controls').addEventListener('submit',fetchFinance);
 $('#dart-assumptions').addEventListener('input',e=>{if(e.target.id==='dart-sales'){salesChoice=null;question();}renderForecast();});
 $('#dart-assumptions').addEventListener('submit',e=>{
  e.preventDefault();if(!data||!company)return;
  try {
   const prior=reports(),scenario=renderForecast();
   localStorage.setItem(shareKey,JSON.stringify([{version:1,savedAt:Date.now(),company,data,scenario},...prior]));
   archive();status('공시 자료와 가정, 계산 결과를 이 브라우저에 저장했어요.');
  }catch{status('기록을 저장하지 못했어요. 이전 기록은 변경하지 않았어요.');}
 });
 $('#dart-export').addEventListener('click',()=>{
  try {
   const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(reports(),null,2)],{type:'application/json'}));
   a.href=url;a.download='Finote-OpenDART-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{status('백업을 만들지 못했어요. 저장한 기록은 변경하지 않았어요.');}
 });
 const yr=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format());
 $('#dart-year').max=String(yr);$('#dart-year').value=String(yr-1);
 get('status').then(r=>{if(!r.configured)status(messages['needs-key']);}).catch(()=>status(messages.unavailable));
 archive();
})();
