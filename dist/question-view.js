'use strict';
const questionView=(()=>{
 const Q=FinoteQuestions;
 const labels={'-2':'많이 줄어들 것 같아요','-1':'조금 줄어들 것 같아요','0':'비슷할 것 같아요','1':'조금 늘어날 것 같아요','2':'많이 늘어날 것 같아요','unsure':'과거 추세를 참고할래요','defer':'잘 모르겠어요','skip':'건너뛰기'};
 const short={'-2':'많이 감소','-1':'조금 감소','0':'비슷','1':'조금 증가','2':'많이 증가','unsure':'과거 추세','defer':'판단 유보','skip':'건너뜀'};
 const origin={same:'내 답 · 유지',history:'회사 기록으로 추정',base:'상장사 일반 폭으로 추정',trend:'과거 추세',manual:'직접 입력',accepted:'과거 한 해를 선택',single:'폭 미정',missing:'폭 미정',defer:'판단 유보',skip:'건너뜀',unverified:'기준 자료 미확인',parts:'사업별 답을 합산','parts-open':'답하지 않은 사업이 있어요'};
 const profile={
  ss:['같은 제품 하나를 팔 때 받는 돈은 어떻게 달라질까요?','메모리 반도체나 스마트폰의 실제 판매 가격을 생각해 보세요.','제품은 얼마나 팔릴까요?','반도체 출하량이나 스마트폰 판매 대수를 떠올려 보세요.','재료비, 인건비, 연구비 등을 모두 합친 비용이에요.'],
  sk:['같은 메모리 칩을 팔 때 받는 돈은 어떻게 달라질까요?','같은 성능의 제품끼리 비교해 보세요.','메모리 칩은 얼마나 팔릴까요?','서버와 스마트폰에 들어갈 메모리 출하량을 생각해 보세요.','재료비와 공장 운영비, 연구비 등을 합쳐서 생각해 보세요.'],
  nv:['같은 광고 한 건에 받는 돈은 어떻게 달라질까요?','광고주가 같은 조건에서 내는 돈을 생각해 보세요.','유료 광고는 얼마나 실릴까요?','광고주가 돈을 내고 노출하는 광고 건수예요.','서버 운영비와 인건비, 제휴사에 내는 돈까지 포함해요.'],
  generic:['같은 상품이나 서비스를 한 번 팔 때 받는 돈은 어떻게 달라질까요?','할인 후 회사가 실제로 받는 금액을 생각해 보세요.','상품이나 서비스는 얼마나 팔릴까요?','돈을 내고 산 개수나 이용한 횟수를 떠올려 보세요.','상품을 만들거나 사 오는 돈과 인건비, 광고비 등을 합친 비용이에요.']
 };
 const names=(c)=>({sales:'내년 매출',price:c.id==='nv'?'광고 단가':'판매 가격',volume:c.id==='nv'?'유료 광고 건수':'판매량',total:'전체 매출',cost:'100원당 비용'});
 function prompts(c,a){
  const p=profile[c.id]||profile.generic;
  const rise=+a.price>0;
  return {
   sales:[FinoteCompanyEvidence.title(c,(Q.baseRow(c)?.[0]??0)+1),FinoteCompanyEvidence.definition],
   price:[p[0],p[1]],
   volume:[rise?(c.id==='nv'?'광고 단가가 오르면 유료 광고 건수는 어떻게 될까요?':'그 가격이면 판매량은 어떻게 달라질까요?'):p[2],p[3]],
   total:['모두 합치면 회사 전체 매출은 어떻게 달라질까요?',c.id==='nv'?'광고 외에 쇼핑, 콘텐츠 등 다른 사업도 포함해요.':'가격과 수량을 함께 생각해 보세요.'],
   cost:['100원어치를 팔 때 드는 비용은 어떻게 달라질까요?',p[4]]
  };
 }
 const title=metric=>metric==='sales'?'전체 매출':Q.isPart(metric)?'사업 매출':'100원당 비용';
 const partName=x=>x.name==='본사 소재지 국가'?'본사가 있는 나라':x.name;
 const partOf=(m,k)=>m.parts?.items.find(x=>x.answerKey===k)??null;
 const partQuestion=(m,x)=>x.kind==='reported-geography'?m.year+'년 말 기준, '+partName(x)+'에서 올리는 매출은 지금보다 어떻게 달라질까요?':
  m.year+'년 말 기준, '+partName(x)+' 매출은 지금보다 어떻게 달라질까요?';
 const unit=metric=>metric==='sales'||Q.isPart(metric)?'%':'원';
 const value=(metric,x)=>x==null?'미정':sign(x)+nf(Math.abs(x),Number.isInteger(x)?0:2)+unit(metric);
 const trigger=(action,txt,cls='link',v='',attrs='')=>`<button type="button" class="${cls}" data-action="qa" data-q="${action}" data-value="${v}" ${attrs}>${txt}</button>`;
 const getDraft=c=>Q.draft(c,state.questions?.[c.id]);
 const archive=c=>state.questionHistory?.[c.id]??[];
 const timed=(c,d,previous=false)=>{
  const item=FinoteScenarioBook.snapshot(Q,c,d,'q-'+(crypto.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)),Date.now(),previous);
  if(item&&d.horizon){const projection=currentProjection(c,{d});item.result.forward=freezeProjection(projection?.model);}
  return item;
 };
 const moneyLine=v=>Number.isFinite(v)?krw(v):'산출 안 함';
 function saveState(c,item,d,msg){
  const before=state.questionHistory,drafts=state.questions;
  if(item)state.questionHistory={...before,[c.id]:[item,...archive(c)]};
  if(d)state.questions={...drafts,[c.id]:d};
  if(save(msg))return true;
  if(before)state.questionHistory=before;else delete state.questionHistory;
  if(drafts)state.questions=drafts;else delete state.questions;
  return false;
 }
 function fresh(c){
  const d=state.questions?.[c.id],hasDraft=!!d&&Object.keys(d.answers).length>0;
  const already=archive(c).some(x=>FinoteScenarioBook.same(x.draft,d));
  const keep=hasDraft&&!already?timed(c,d,true):null;
  const open=()=>{if(saveState(c,keep,Q.empty(c),keep?'이전 결과를 보관하고 새 분석을 시작했어요.':undefined)){dlg.close();render();$('#q-title',main)?.focus();}};
  if(hasDraft&&!already&&!keep)return ask('새 분석을 시작할까요?','저장하지 않은 답변은 초기화돼요. 저장한 분석은 그대로 남아요.',open);
  open();
 }
 function listSaved(c){
  const rows=archive(c);
  popup(c.name+' · 저장한 분석',rows.length?
    rows.map((x,i)=>'<button class="draft" data-action="qa" data-q="open" data-value="'+esc(x.id)+'"><b>분석 '+(rows.length-i)+' · '+esc(moneyLine(x.result.sales))+'</b><small>'+esc(new Date(x.time).toLocaleString('ko-KR'))+(x.previous?' · 이전 결과 보관':'')+'</small></button>').join(''):
    '<p>저장한 분석이 없어요. 결과에서 저장할 수 있어요.</p>',true);
 }
 function openSaved(c,id){
  const x=archive(c).find(v=>v.id===id);if(!x)return;
  const scope=x.draft.parts?'사업별 답을 합친 전체 매출 연 변화율':x.draft.segment?.name?x.draft.segment.name+' 매출 변화율':x.draft.focus==='net'?'당기순이익 변화율':'매출 변화율';
  const a=x.result, rate=(v,u)=>Number.isFinite(v)?signed(v,2,u):'미정';
  const src=a.receipt?'<a href="'+FinoteLatest.link(a.receipt)+'" target="_blank" rel="noopener noreferrer">저장한 DART 원문</a>':'';
  const origin=FinoteScenarioBook.oldBasis(Q,c,x.draft),model=origin?Q.model(origin.c,x.draft):null;
  const basis=model?'<small class="q-evidence">'+esc('매출: '+basisSummary(origin.c,'sales',model.sales)+(model.seq.includes('cost')?' 비용: '+basisSummary(origin.c,'cost',model.cost):''))+'</small>':'';
  const forecast=a.forward?'<p>예상 당기순이익 <strong>'+esc(moneyLine(a.forward.ni))+'</strong> · 예상 기말 지배주주 순자산 <strong>'+esc(moneyLine(a.forward.book))+'</strong></p><p class="caption">'+esc(a.forward.assumption)+'</p>':'';
  popup(c.name+' · 저장한 분석 결과','<p class="caption">'+(x.draft.horizon?esc(FinoteForecastHorizon.reason(x.draft.horizon))+' · '+a.year+'년 말 연간 수준.':a.base+'년 '+(a.estimated?'추정':'실적')+' 기준 · '+a.year+'년 예상.')+' 저장한 시점의 값이에요.</p><p>예상 매출 <strong>'+esc(moneyLine(a.sales))+'</strong> · 예상 영업이익 <strong>'+esc(moneyLine(a.op))+'</strong></p><p>'+esc(scope)+' '+esc(rate(a.growth,'%'))+' · 100원당 비용 변화 '+esc(rate(a.cost,'원'))+'</p>'+forecast+basis+src+'<div class="footbtn">'+trigger('archive','저장 목록으로','btn')+trigger('restart','새 분석','btn primary')+'</div>',true);
 }
 function proof(c,k,x,d=getDraft(c),links=true){
  const p=x.original||x,rate=v=>value(k,v);
  const a=d.answers;
  const rule=!Q.isLegacy(d)?(a.sales==='unsure'?'과거 추세를 쓰기로 골랐어요.':''):
   Q.combine(a)==='ask'?'두 답을 함께 본 뒤 고른 전체 매출 답을 썼어요.':
   a.price==='unsure'?'두 답을 모두 유보해 과거 매출 추세를 참고해요.':
   a.price===a.volume?'두 답의 방향과 폭이 같아서 그대로 한 번만 반영해요.':
   a.price==='0'||a.volume==='0'?'두 답 중 변화가 있는 쪽을 따랐어요.':'같은 방향이라 두 답 중 더 큰 쪽을 따랐어요.';
  const sample=(p.used||[]).map(r=>(r.year-1)+'→'+r.year+'년 '+rate(Math.round(r.rate*100)/100)).join(' · ');
  const sources=links?historyLinks(c):'';
  const desc=p.source==='same'?'비슷하다는 답은 변화가 없는 것으로 계산해요.':
   p.source==='missing'?'이 답에 맞는 과거 기록이 부족하거나 적용할 수 없어요.':
   p.source==='single'||p.source==='accepted'?'참고할 수 있는 기록이 한 해뿐이라 ‘조금’과 ‘많이’를 구분하기 어려워요.':
   p.source==='defer'||p.source==='skip'||p.source==='unverified'?'자동으로 0%나 과거 추세를 적용하지 않았어요.':
   p.source==='trend'?'선택한 과거 추세는 최근 '+p.count+'번의 연간 변화 중 중앙값이에요.':
   p.source==='base'?`이 회사 기록에서 같은 방향으로 움직인 해가 ${p.own}번뿐이라 ‘조금’과 ‘많이’를 나누기 어려워요. 그래서 Finote에 있는 ${p.group==='financial'?'금융 ':''}상장사${p.companies?' '+p.companies.toLocaleString('ko-KR')+'곳':''}의 연간 실적에서 같은 방향으로 움직인 ${p.count.toLocaleString('ko-KR')}번을 크기순으로 반씩 나눠, ‘${Math.abs(+x.choice)===1?'조금’은 작은':'많이’는 큰'} 쪽의 중앙값을 썼어요. 이 회사만의 예측이 아니라 여러 회사의 일반적인 폭이에요.`:
   `같은 방향으로 움직인 ${p.count}번의 변화를 크기순으로 반씩 나눴어요. ${p.count%2?'가운데 한 번은 뺐어요. ':''}‘${Math.abs(+x.choice)===1?'조금’은 작은':'많이’는 큰'} 쪽의 중앙값이에요.`;
  return `<details class="q-proof"><summary>근거 보기</summary>
   <p>${Q.isPart(k)?'이 사업 매출에만 적용해요. 다른 사업은 각자의 질문에서 답한 변화를 따로 적용하고, 모두 더해 회사 전체 매출을 구해요. 같은 매출을 두 번 반영하지 않아요.':k==='sales'?rule+(d.segment?' 고른 사업의 변화만 적용하고 나머지 매출은 유지해요.':d.focus==='net'?' 대출이나 보험수익을 합산해 제조업 매출처럼 쓰지 않아요.':' 회사 전체 매출의 연 변화만 적용하고, 가격과 수량을 중복 반영하지 않아요.'):'매출에서 영업이익을 뺀 비용을 매출 100원 기준으로 환산해 연간 차이를 비교해요.'}</p>
   <p>${desc}${x.source==='manual'?' 직접 정한 값이 우선해요.':''}</p>
   ${sample?`<p>${c.demo?'가상 실적':c.custom?'입력한 실적':'공시에 나온 연간 실적'} · 계산에 쓴 기간: ${sample}</p>`:''}${sources}
  </details>`;
 }
 function historyLinks(c){
  const E=FinoteCompanyEvidence;
  if(c.demo)return '<p>설명용 가상 실적이에요.</p>';
  if(c.custom)return '<p>직접 입력한 실적이에요.</p>';
  const items=c.dart?[E.source(c)].filter(Boolean):(c.sources||[]).filter(([,u])=>E.official(u)).map(([label,url])=>({label,url}));
  return items.length?'<p>'+items.map(x=>`<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.label)}</a>`).join(' · ')+'</p>':'';
 }
 function basisSummary(c,k,x){
  const p=x.original||x,period=(p.used||[]).map(v=>v.year).sort((a,b)=>a-b),window=period.length?period.length===1?(period[0]-1)+'–'+period[0]+'년':(period[0]-1)+'–'+period.at(-1)+'년':'';
  if(x.source==='manual')return '내가 직접 입력한 값이에요.';
  if(x.source==='parts')return '사업마다 고른 변화를 각 사업 매출에 적용해 더한 뒤, 회사 전체의 연 변화율로 환산했어요.';
  if(x.source==='parts-open')return '‘잘 모르겠어요’나 건너뛴 사업이 있어 전체 매출은 계산하지 않았어요. 그 사업에 답하거나 직접 정하면 계산해요.';
  if(x.source==='defer'||x.source==='skip'||x.source==='unverified')return '자동으로 변화율을 정하지 않았어요.';
  if(x.source==='same')return '비슷하다는 답은 변화 없음으로 계산해요.';
  if(x.source==='accepted')return '한 해의 변화('+(window||'연간 실적')+')를 내가 선택했어요.';
  if(x.source==='trend')return '과거 추세 적용을 골라, '+(window?window+' ':'')+'연간 변화의 가운데 값을 썼어요.';
  if(x.source==='base')return '이 회사 기록이 부족해 상장사 전체에서 같은 방향으로 '+(Math.abs(+x.choice)===1?'변화가 작은':'변화가 큰')+' 쪽의 가운데 값을 썼어요.';
  if(x.source==='history')return (window?window+' ':'')+'실적에서 같은 방향으로 바뀐 해 중 '+(Math.abs(+x.choice)===1?'변화가 작은':'변화가 큰')+' 쪽의 가운데 값이에요.';
  if(x.source==='single')return '한 해만 비교할 수 있어 변화폭은 아직 적용하지 않았어요.';
  return '이 답에 맞는 실적이 부족해 변화폭을 적용하지 않았어요.';
 }
 function applied(c,k,x,d){
  const metric=Q.isPart(k)?'sales':k,part=Q.isPart(k)?partOf(Q.model(c,d),k):null;
  const possible=x.source==='single'&&Q.possible(c,metric,x.example);
  const mult=metric==='sales'&&d.horizon&&x.rate!==null?FinoteForecastHorizon.multiplier(x.rate,d.horizon.months):null;
  const changing=part?partName(part)+' 매출':k==='sales'&&d.segment?d.segment.name:k==='sales'&&d.focus==='net'?'당기순이익':title(k);
  const msg=x.rate!==null?`${esc(changing)} <b>${d.horizon&&metric==='sales'?'연 ':''}${value(k,x.rate)}</b>${mult===null?'':` · ${FinoteForecastHorizon.period(d.horizon)} 전체 <b>${value(k,100*(mult-1))}</b>`} · ${origin[x.source]}`:
   possible?'참고할 해가 하나뿐이에요. 선택하지 않으면 폭을 비워 둬요.':'자료가 부족해요. 직접 정하거나 미정으로 두고 넘어갈 수 있어요.';
  return `<div class="q-applied"><p role="status">${['defer','skip','unverified'].includes(x.source)?'숫자 가정 없이 답을 남겼어요.':msg}<small class="q-evidence">${esc(basisSummary(c,k,x))}</small></p>
    ${possible?trigger('accept',value(k,x.example)+' 사례 적용','btn soft tiny',k):''}
    <div class="q-explain">${proof(c,k,x)}
    ${trigger('edit','직접 수정','link',k)}
    ${x.source==='manual'||x.source==='accepted'?trigger('clear','적용 취소','link',k):''}</div></div>`;
 }
 function note(c,d,m){
  if(!d.answers[m.at])return '';
  if(m.legacy&&m.at==='price')return `<p class="q-wait" role="status">${names(c).volume}까지 답하면 전체 매출에 함께 반영해요.</p>`;
  if(m.legacy&&m.at==='volume'&&m.salesKey==='total')return '<p class="q-wait" role="status">두 답만으로 판단하기 어려워요. 다음 질문에서 전체 매출을 정해요.</p>';
  const part=partOf(m,m.at);
  if(part)return applied(c,m.at,part.res,d);
  const k=m.at==='cost'?'cost':'sales';
  return applied(c,k,m[k],d);
 }
 // Where the forecast starts. With an estimate, say which filing it comes from and how.
 function baseLine(c,d){
  const e=c.estimate,r=Q.baseRow(c,d),H=FinoteForecastHorizon;
  if(d.horizon){
   return `<p class="q-base">${esc(H.reason(d.horizon))} ${d.focus==='net'?'당기순이익':'매출'} <b>${krw(d.focus==='net'?r[3]:r[1])}</b> · ${H.period(d.horizon)} 이후 2027년 말의 연간 수준을 비교해요.
    ${d.horizon.receipts.map((v,i)=>` <a href="${FinoteLatest.link(v)}" target="_blank" rel="noopener noreferrer">${i?'기준 연간 공시':'공시 원문'}</a>`).join('')}</p>`;
  }
  if(!e)return Q.hasSales(r)?`<p class="q-base">${r[0]}년 매출은 <b>${krw(r[1])}</b>이었어요.</p>`:'';
  return `<p class="q-base">${e.label} 매출 <b>${krw(r[1])}</b> · ${esc(e.rule)}이에요. <a href="${FinoteLatest.link(e.rcept)}" target="_blank" rel="noopener noreferrer">${esc(e.report)} (${esc(e.filed)} 공시)</a></p>`;
 }
 function askOne(c,d,m){
  const i=m.seq.indexOf(m.at),last=i===m.seq.length-1,a=d.answers[m.at];
  if(Q.isPart(m.at))return askPart(c,d,m,i,a);
  const [defaultQuestion,legacyHelp]=prompts(c,d.answers)[m.at];
  const corporate=m.at==='sales'&&m.horizon?FinoteCompanyEvidence.questionProfile(c,d.focus??'sales'):null;
  // Older drafts that picked one business keep it; otherwise the company-wide question can switch to business questions.
  const byPart=corporate&&!d.focus&&!m.segment&&Q.partChoices(c,m.horizon).length;
  const showSegment=byPart?'<p class="q-mode">'+trigger('mode','사업별로 나눠서 답하기','link','parts')+'</p>':'';
  const track=m.segment?'<p class="q-base">'+esc(m.segment.end)+' · '+esc(m.segment.name)+' '+esc(krw(m.segment.base))+' · <a href="'+esc(m.segment.url)+'" target="_blank" rel="noopener noreferrer">사업별 공시</a></p>':'';
  const question=m.segment?m.year+'년 말 기준, '+m.segment.name+' 매출은 지금보다 어떻게 달라질까요?':corporate?(d.focus==='net'?m.year+'년 말 기준, 이 회사가 비용과 세금을 낸 뒤 남길 돈은 지금보다 어떻게 달라질까요?':
   d.focus==='hold'?c.name+'은 어떤 실적부터 확인할까요?':FinoteCompanyEvidence.title(c,m.year,true)):defaultQuestion;
  const help=m.segment?'다른 사업 변화는 넣지 않아요. 이 사업의 연 변화율은 근거가 없으면 직접 정하거나 보류해요.':corporate?.help??legacyHelp;
  const available=d.focus==='hold'?['defer','skip']:m.segment?Q.choices.filter(x=>x!=='unsure'):m.horizon?Q.choices:Q.choices.slice(0,6);
  const chosen=v=>trigger('pick',`<span>${labels[v]}</span>${a===v?'<span class="choice-selected" aria-hidden="true">✓ 선택됨</span>':''}`,['unsure','defer','skip'].includes(v)?'q-unsure':'q-choice',v,`aria-pressed="${a===v}"`);
  return `<div class="q-step">${m.horizon?(d.focus==='net'?'2/4 · 순이익 가정':d.focus==='hold'?'2/4 · 실적 확인':'2/4 · 매출 가정'):(i+1)+'번째 질문'} <span>·</span> ${esc(corporate?.label??names(c)[m.at])}</div>
  <h1 id="q-title" tabindex="-1">${esc(question)}</h1>${m.at==='sales'?companyEvidence(c):''}<p class="q-help">${esc(help)}</p>${track}${showSegment}${!m.segment&&(m.at==='sales'||m.at==='price')?baseLine(c,d):''}${m.at==='cost'&&typeof costNote==='function'?costNote(c):''}
  <div class="q-choices" role="group" aria-labelledby="q-title">${available.map(chosen).join('')}</div>
  ${note(c,d,m)}
  <div class="q-footer">${trigger('back','이전','btn')}
  ${trigger('next','다음','btn primary','',a?'':'disabled')}</div>`;
 }
 function askPart(c,d,m,i,a){
  const x=partOf(m,m.at);
  if(!x)return '<p>공시된 사업 구성이 바뀌어 이 질문을 다시 확인해야 해요.</p><div class="q-footer">'+trigger('mode','회사 전체로 답하기','btn primary','total')+'</div>';
  const chosen=v=>trigger('pick',`<span>${labels[v]}</span>${a===v?'<span class="choice-selected" aria-hidden="true">✓ 선택됨</span>':''}`,['defer','skip'].includes(v)?'q-unsure':'q-choice',v,`aria-pressed="${a===v}"`);
  const others=m.parts.items.filter(y=>y!==x).map(y=>partName(y)).join(', ');
  const kept=m.parts.kept>0.005?' 묻지 않은 나머지 매출 '+krw(m.parts.kept)+'(작은 사업·기타)은 공시 금액을 유지해요.':'';
  return `<div class="q-step">2/4 · 사업별 매출 ${i+1}/${m.seq.length} <span>·</span> ${esc(partName(x))}</div>
  <h1 id="q-title" tabindex="-1">${esc(partQuestion(m,x))}</h1>${i===0?companyEvidence(c):''}
  <p class="q-help">${esc(partName(x))}만 생각해서 골라요.${others?' '+esc(others)+'은 따로 물어요.':''}</p>
  <p class="q-base">${esc(x.period)} ${esc(partName(x))} 매출 <b>${krw(x.base)}</b> · 회사 매출의 ${nf(x.ratio,1)}% · <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.label||'사업별 공시')}</a></p>
  <div class="q-choices" role="group" aria-labelledby="q-title">${Q.choices.filter(v=>v!=='unsure').map(chosen).join('')}</div>
  ${note(c,d,m)}
  ${i===0?`<p class="q-mode caption">${esc(kept)} ${trigger('mode','회사 전체로 한 번에 답하기','link','total')}</p>`:''}
  <div class="q-footer">${trigger('back','이전','btn')}
  ${trigger('next','다음','btn primary','',a?'':'disabled')}</div>`;
 }
 const money=n=>n===null?'미정':krw(n);
 const effect=n=>Math.abs(n)<1e-8?'변화 없음':cash(n,2,true)+' 원';
 function result(c,d,m,reset){
  const H=FinoteForecastHorizon,cur=Q.baseRow(c,d),base=cur[0],r=Q.forecast(c,m,reset),orig=Q.forecast(c,m),h=m.horizon,split=h?H.split(c,h):null;
  const costLabel=split?'매출원가':'영업비용';
  const actualCost=split?.cost??(cur[1]-cur[2]);
  const nextCost=r.op!==null?(split?r.sales*split.cost/cur[1]:r.sales-r.op):null;
  const forecastYear=m.year;
  const missing=m.focus==='net'?'금융사 공시 순이익에 답변을 적용했어요. 제조업처럼 원가율로 영업이익을 추정하지 않았어요.':m.financial?'금융사의 비용을 일반 제조사 원가처럼 가정하지 않았어요.':!Q.hasCost(cur)?'비용 자료로 이익을 추정하기 어려워 매출만 계산했어요.':m.sales.rate===null?'매출 변화 폭을 정하면 계산할 수 있어요.':'100원당 비용 변화를 정하면 이익도 계산할 수 있어요.';
  const driver=m.focus==='net'?'당기순이익':m.segment?m.segment.name+' 매출':m.parts?'전체 매출 (사업별 합계)':'전체 매출';
  const metric=(key,x)=>`<div class="q-rate"><b>${esc(key==='sales'?driver:title(key))}</b><span>${value(key,x.rate)} · ${origin[x.source]}</span></div>${proof(c,key,x)}`;
  const partRate=x=>`<div class="q-rate"><b>${esc(partName(x)+' 매출')}</b><span>${value('sales',x.res.rate)} · ${origin[x.res.source]}</span></div>${proof(c,x.answerKey,x.res)}`;
  const partTable=m.parts&&Number.isFinite(r.sales)&&!reset?`<div class="q-parts"><h2>사업별로 본 매출</h2><ul class="revenue-amounts">${m.parts.items.map(x=>{
    const next=x.base*FinoteForecastHorizon.multiplier(x.res.rate,h.months);
    return `<li><span>${esc(partName(x))} <small>${short[d.answers[x.answerKey]]}</small></span><b>${krw(x.base)} → ${krw(next)}</b></li>`;}).join('')}
   ${m.parts.kept>0.005?`<li><span>묻지 않은 나머지 <small>공시 금액 유지</small></span><b>${krw(m.parts.kept)}</b></li>`:''}
   <li><span>회사 전체</span><b>${krw(cur[1])} → ${krw(r.sales)}</b></li></ul></div>`:'';
  const explain=r.op===null?missing:[
   Math.abs(r.salesEffect)<1e-8?'':`매출 변화로 ${krw(Math.abs(r.salesEffect))}${r.salesEffect>0?' 더':' 덜'} 남아요.`,
   Math.abs(r.costEffect)<1e-8?'':`100원당 비용이 ${r.costEffect<0?'늘어':'줄어'} ${krw(Math.abs(r.costEffect))}${r.costEffect>0?' 더':' 덜'} 남아요.`
  ].filter(Boolean).join(' ')||'매출과 비용을 반영한 영업이익이 기준 연도와 같아요.';
  const can=k=>m.focus!=='net'&&m[k].rate!==null&&m[k].rate!==0;
  const trial=reset?(r.op!==null?`처음 예상과 비교한 영업이익 차이 ${effect(r.op-orig.op)}`:`처음 예상과 비교한 매출 차이 ${effect(r.sales-orig.sales)}`):'';
  if(h&&!reset&&d.section==='methods')return `<div class="q-step">4/4 · 평가법</div><h1 id="q-title" tabindex="-1">어떤 기준으로 한 주의 가치를 볼까요?</h1>
   ${renderGuidedValue(c)}<details class="q-proof"><summary>공시·업종 통계 참고</summary>${forecastReferences(c)}</details>
   <div class="q-footer">${trigger('outlook','이전','btn soft')}${(Number.isFinite(r.sales)||Q.salesOpen(d)||d.focus==='hold')?trigger('save','이 분석 저장','btn primary'):''}</div>`;
  return `<div class="q-step">${h?'3/4 · 실적 전망':'간단 분석'} · ${forecastYear}년${h?' 말 연간 수준':' 예상'}</div>
  <h1 id="q-title" tabindex="-1">${reset?title(reset)+'이 그대로라면?':'내 답으로 본 '+esc(c.name)}</h1>
  ${h&&!reset?forecastHeadline(c,{d,m,r}):''}
  <div class="q-figures"><div><span></span><small>${h?(h.kind==='ttm'?'최근 4분기':base+'년 공시'):c.estimate?base+'년 추정':base+'년 실적'}</small><small>${forecastYear}년${h?' 말':' 예상'}</small></div>
    <div><span>${m.focus==='net'?'공시 영업수익 · 유지 기준':'매출'}</span><strong>${sizeCell(cur[1],cur[1])}</strong><strong>${m.focus==='net'?'별도 전망 없음':sizeCell(r.sales,r.sales)}</strong></div>
    ${m.focus==='net'?`<div><span>당기순이익</span><strong>${esc(moneyLine(cur[3]))}</strong><strong>${esc(moneyLine(r.forecastNet))}</strong></div>`:''}
    ${Q.hasCost(cur)&&!m.financial?`<div><span>${costLabel}</span><strong>${sizeCell(actualCost,cur[1])}</strong><strong>${sizeCell(nextCost,r.sales)}</strong></div>
    ${split?`<div><span>판매·관리비</span><strong>${sizeCell(split.sga,cur[1])}</strong><strong>${sizeCell(r.op!==null?r.sales*split.sga/cur[1]:null,r.sales)}</strong></div>`:''}
    <div><span>영업이익</span><strong>${sizeCell(cur[2],cur[1])}</strong><strong>${sizeCell(r.op,r.sales)}</strong></div>`:''}
  </div>
  ${partTable}<p class="caption">금액 아래 %는 각 열의 매출 100원 기준이에요.${h?' 연간 수준 전망으로, 달력연도 합계와는 달라요.':''}</p>
  ${r.sales>0&&Number.isFinite(r.op)&&!m.financial?`<p class="valuation-caption q-default-cost">${split?'공시의 원가와 판매·관리비 비중을 유지했어요.':(reset==='cost'||m.cost.rate===0?'전체 영업비용 비중을 유지했어요.':'직접 정한 전체 영업비용 비중을 적용했어요.')}</p>`:''}
  ${r.op!==null?`<div class="q-change">영업이익 변화 <strong>${effect(r.op-cur[2])}</strong></div>`:''}
  ${reset?`<p class="q-trial">${trial}</p>${trigger('compare','원래 예상으로 돌아가기','btn soft')}`:
   `<div class="q-try">${can('sales')?trigger('compare','매출이 그대로라면?','btn soft tiny','sales'):''}
    ${r.op!==null&&can('cost')?trigger('compare','비용 비중이 그대로라면?','btn soft tiny','cost'):''}</div>`}
  <details class="q-proof"><summary>매출과 비용에 사용한 가정</summary><h2>내 답${reset?' · 원래 예상':''}</h2>
  ${m.seq.map(k=>trigger('go',`<span>${esc(Q.isPart(k)?partName(partOf(m,k)??{name:'사업'})+' 매출':k==='sales'?driver:names(c)[k])}</span><b>${short[d.answers[k]]}</b>${icon('pen',16)}`,'q-answer',k)).join('')}
  <h2>적용한 값${reset?' · 원래 예상':''}</h2>
  ${m.parts?m.parts.items.map(partRate).join('')+`<div class="q-rate"><b>${esc(driver)}</b><span>${m.sales.rate===null?'미정':'연 '+value('sales',Math.round(m.sales.rate*100)/100)+' 환산'}</span></div>`:metric('sales',m.sales)}${m.seq.includes('cost')?metric('cost',m.cost):''}
  </details>${h?'':forecastReferences(c)+renderGuidedValue(c)}
  <p class="q-help q-end">${c.id==='nv'&&m.legacy?'이전 광고 질문의 가정이에요. ':''}답을 누르면 바꿀 수 있어요. 표시는 반올림한 값이에요.</p>
  <div class="q-footer">${h&&!reset?trigger('go','이전','btn soft',m.seq.at(-1))+trigger('methods','다음','btn primary'):button('page','기업 분석으로','','soft','data-value="0"')}${!h&&!reset&&Number.isFinite(r.sales)?trigger('save','이 분석 저장','btn primary'):''}</div>`;
 }
 function introView(c,d,m){
  return `<div class="q-step">1/4 · 회사 소개</div><h1 id="q-title" tabindex="-1">${esc(c.name)} 시작하기</h1>${salesOverview(c,true)}${introExpenseBar(c,d,m)}
   <p class="caption">이 자료를 보고 내 생각을 정해요. 다음 화면에서는 질문에 답해요.</p>
   <div class="q-footer">${button('page','기업 분석으로','','','data-value="0"')}${trigger('start','다음','btn primary')}</div>`;
 }
 function view(c,reset=''){
  const d=getDraft(c),m=Q.model(c,d),year=Q.baseRow(c,d)[0];
  const content=!Q.hasSales(Q.baseRow(c,d))?'<p>저장된 매출은 아직 없어요. 평가법을 열어 내가 정한 숫자로 계산해 볼 수 있어요.</p>'+FinoteGuidedValue.methodsHtml(c,'general'):
   m.at==='result'?result(c,d,m,reset):m.at==='intro'?introView(c,d,m):askOne(c,d,m);
  return `<div class="q-shell"><div class="q-top">
   <button class="identity" data-action="search">${logo(c,40)}<span class="name">${esc(c.name)}${icon('down',18)}</span><span class="sr">기업 바꾸기</span></button>
   <span>${c.demo?'연습용 · ':''}${d.horizon?(d.horizon.dateKnown?d.horizon.end:year+'년 공시')+' → 2027년 말':year+'년'+(c.estimate?' 추정':'')+' 대비 '+m.year+'년'}</span>
  </div><div class="scenario-bar" aria-label="분석 관리">${trigger('restart','새 분석','btn primary')}${trigger('archive','저장한 분석 열기'+(archive(c).length?' ('+archive(c).length+')':''),'btn soft')}</div><section class="card q-card">${content}</section></div>`;
 }
 function commit(c,d,focus,selector){
  const restore=selector?FinoteViewportPosition.capture(main.querySelector(selector),main):null;
  state.questions??={};
  state.questions[c.id]=d;
  save();
  render();
  if(restore){restore(main.querySelector(selector)||main.querySelector('[data-q="pick"][aria-pressed="true"]'));return;}
  if(focus==='title')window.scrollTo(0,0);
  $(focus==='title'?'#q-title':'[data-q="pick"][aria-pressed="true"]',main)?.focus({preventScroll:true});
 }
 function edit(c,d,m,k){
  const part=partOf(m,k),metric=part?'sales':k,current=part?part.res:m[k];
  if(Q.isPart(k)&&!part)return;
  popup((part?partName(part)+' 매출':title(k))+' 변화 직접 입력',`<form id="q-edit"><label class="field">${part?esc(partName(part))+' 매출의 연 변화율 (%)':k==='sales'?(d.focus==='net'?'당기순이익 변화율 (%)':m.segment?'고른 사업의 매출 변화율 (%)':'매출 변화율 (%)'):'100원어치 팔 때 드는 비용 변화 (원)'}
   <input name="amount" type="text" autocomplete="off" value="${current.rate??''}" required></label>
   <p class="caption">${metric==='sales'?'5% 감소는 -5, 5% 증가는 5로 적어요.':`기준 비용은 ${nf(Q.ratio(Q.baseRow(c)),2)}원이에요. 1원 감소는 -1, 1원 증가는 1로 적어요.`} 직접 입력한 값으로 계산하고 처음 고른 답은 남겨 둬요.</p>
   <p class="error" role="alert"></p><div class="footbtn">${button('close','취소')}<button class="btn primary" type="submit">적용</button></div></form>`);
  const form=$('#q-edit',dlg),field=form.elements.amount;
  field.select();
  form.onsubmit=e=>{
   e.preventDefault();const n=Q.parseValue(field.value);
   if(!Q.possible(c,metric,n,d)){
    $('.error',form).textContent='소수 둘째 자리까지 숫자로 적어 주세요. '+(metric==='sales'?'매출은 100% 넘게 줄일 수 없어요.':'비용이 음수가 될 수 없어요.');
    field.focus();return;
   }
   dlg.close();commit(c,{...d,edits:{...d.edits,[k]:{type:'manual',value:n}}});
  };
 }
 function action(c,{q,value}){
  const d=getDraft(c),m=Q.model(c,d),i=m.seq.indexOf(m.at);
  const move=at=>commit(c,{...d,at},'title');
  switch(q){
   case 'start':return move(m.seq[0]);
   case 'mode':return commit(c,Q.selectMode(c,d,value),'title');
   case 'segment':return commit(c,Q.selectSegment(c,d,value),null,'[data-q=segment][data-value="'+CSS.escape(value)+'"]');
   case 'pick':return commit(c,Q.choose(d,m.at,value),null,'[data-q="pick"][data-value="'+CSS.escape(value)+'"]');
   case 'next':if(d.answers[m.at]){const step=m.seq[i+1]||m.pending||'result';return commit(c,{...d,at:step,section:'outlook'},'title');}return;
   case 'back':return move(i>0?m.seq[i-1]:'intro');
   case 'outlook':return commit(c,{...d,at:'result',section:'outlook'},'title');
   case 'methods':return commit(c,{...d,at:'result',section:'methods'},'title');
   case 'go':if(m.seq.includes(value))move(value);return;
   case 'edit':return edit(c,d,m,value);
   case 'accept':return commit(c,{...d,edits:{...d.edits,[value]:{type:'accept'}}},null,'[data-q="accept"]');
   case 'clear':{const edits={...d.edits};delete edits[value];return commit(c,{...d,edits},null,'[data-q="clear"]')}
   case 'compare':main.innerHTML=view(c,value);$('#q-title',main)?.focus({preventScroll:true});return;
   case 'restart':return fresh(c);
   case 'archive':return listSaved(c);
   case 'open':return openSaved(c,value);
   case 'save':{
    const item=timed(c,{...d,at:'result'});
    if(item&&saveState(c,item,null,'별도 분석으로 저장했어요.')){render();return openSaved(c,item.id);}
    return;
   }
  }
 }
 function link(c){
  const d=getDraft(c);
  const n=archive(c).length,stored=n?'<button class="draft" data-action="qarchive" data-id="'+esc(c.id)+'"><b>'+esc(c.name)+' · 저장한 분석</b><small>'+n+'건 열기</small></button>':'';
  if(!Object.keys(d.answers).length)return stored;
  const done=Q.model(c,d).at==='result';
  return `<button class="draft" data-action="${c.id==='ss'?'legacy04':'guides'}" data-archive="yes" data-id="${esc(c.id)}"><b>${esc(c.name)} · ${c.id==='ss'?'이전 0.4 ':''}간단 분석</b><small>${done?'작성 중인 결과 보기':'이어서 답하기'}</small></button>${stored}`;
 }
 return {view,action,link};
})();
