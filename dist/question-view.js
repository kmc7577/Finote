'use strict';
const questionView=(()=>{
 const Q=FinoteQuestions;
 const labels={'-2':'많이 줄어들 것 같아요','-1':'조금 줄어들 것 같아요','0':'비슷할 것 같아요','1':'조금 늘어날 것 같아요','2':'많이 늘어날 것 같아요','unsure':'잘 모르겠어요'};
 const short={'-2':'많이 감소','-1':'조금 감소','0':'비슷','1':'조금 증가','2':'많이 증가','unsure':'잘 모르겠어요'};
 const origin={same:'내 답 · 유지',history:'회사 기록으로 추정',trend:'과거 추세',manual:'직접 입력',accepted:'과거 한 해를 선택',single:'폭 미정',missing:'폭 미정'};
 const profile={
  ss:['같은 제품 하나를 팔 때 받는 돈은 어떻게 달라질까요?','메모리 반도체나 스마트폰의 실제 판매 가격을 생각해 보세요.','제품은 얼마나 팔릴까요?','반도체 출하량이나 스마트폰 판매 대수를 떠올려 보세요.','재료비, 인건비, 연구비 등을 모두 합친 비용이에요.'],
  sk:['같은 메모리 칩을 팔 때 받는 돈은 어떻게 달라질까요?','같은 성능의 제품끼리 비교해 보세요.','메모리 칩은 얼마나 팔릴까요?','서버와 스마트폰에 들어갈 메모리 출하량을 생각해 보세요.','재료비와 공장 운영비, 연구비 등을 합쳐서 생각해 보세요.'],
  nv:['같은 광고 한 건에 받는 돈은 어떻게 달라질까요?','광고주가 같은 조건에서 내는 돈을 생각해 보세요.','유료 광고는 얼마나 실릴까요?','광고주가 돈을 내고 노출하는 광고 건수예요.','서버 운영비와 인건비, 제휴사에 내는 돈까지 포함해요.'],
  generic:['같은 상품이나 서비스를 한 번 팔 때 받는 돈은 어떻게 달라질까요?','할인 후 회사가 실제로 받는 금액을 생각해 보세요.','상품이나 서비스는 얼마나 팔릴까요?','돈을 내고 산 개수나 이용한 횟수를 떠올려 보세요.','상품을 만들거나 사 오는 돈과 인건비, 광고비 등을 합친 비용이에요.']
 };
 const names=(c)=>({sales:'내년 매출',price:c.id==='nv'?'광고 단가':'판매 가격',volume:c.id==='nv'?'유료 광고 건수':'판매량',total:'전체 매출',cost:'100원당 비용'});
 const salesHelp={
  ss:'반도체와 스마트폰, TV, 가전을 모두 합친 회사 전체 매출을 생각해 보세요. 가격과 판매량의 변화가 이미 들어 있어요.',
  sk:'메모리 가격과 출하량이 모두 반영된 회사 전체 매출을 생각해 보세요.',
  nv:'광고뿐 아니라 쇼핑과 콘텐츠 등 다른 사업까지 합친 회사 전체 매출을 생각해 보세요.',
  generic:'상품 가격이 오르거나 더 많이 팔리면 매출이 늘어요. 둘을 합친 회사 전체 매출을 생각해 보세요.'
 };
 // 해외 매출 비중이 큰 기본 기업. 매출 질문에 환율 참고(한국은행 ECOS)를 붙인다.
 const exporters=['ss','sk'];
 function prompts(c,a){
  const p=profile[c.id]||profile.generic;
  const rise=+a.price>0;
  return {
   sales:['내년 '+c.name+' 매출은 어떻게 될 것 같나요?',(salesHelp[c.id]||salesHelp.generic)+(exporters.includes(c.id)&&typeof fxNote==='function'?' '+fxNote(Q.baseRow(c)[0]):'')],
   price:[p[0],p[1]],
   volume:[rise?(c.id==='nv'?'광고 단가가 오르면 유료 광고 건수는 어떻게 될까요?':'그 가격이면 판매량은 어떻게 달라질까요?'):p[2],p[3]],
   total:['모두 합치면 회사 전체 매출은 어떻게 달라질까요?',c.id==='nv'?'광고 외에 쇼핑, 콘텐츠 등 다른 사업도 포함해요.':'가격과 수량을 함께 생각해 보세요.'],
   cost:['100원어치를 팔 때 드는 비용은 어떻게 달라질까요?',p[4]]
  };
 }
 const title=metric=>metric==='sales'?'전체 매출':'100원당 비용';
 const unit=metric=>metric==='sales'?'%':'원';
 const value=(metric,x)=>x==null?'미정':sign(x)+nf(Math.abs(x),Number.isInteger(x)?0:2)+unit(metric);
 const trigger=(action,txt,cls='link',v='',attrs='')=>`<button type="button" class="${cls}" data-action="qa" data-q="${action}" data-value="${v}" ${attrs}>${txt}</button>`;
 const getDraft=c=>Q.draft(c,state.questions?.[c.id]);
 function proof(c,k,x){
  const p=x.original||x,rate=v=>value(k,v);
  const a=getDraft(c).answers;
  const rule=!Q.isLegacy(getDraft(c))?(a.sales==='unsure'?'잘 모르겠다는 답이라 과거 매출 추세를 참고해요.':''):
   Q.combine(a)==='ask'?'두 답을 함께 본 뒤 고른 전체 매출 답을 썼어요.':
   a.price==='unsure'?'두 답을 모두 유보해 과거 매출 추세를 참고해요.':
   a.price===a.volume?'두 답의 방향과 폭이 같아서 그대로 한 번만 반영해요.':
   a.price==='0'||a.volume==='0'?'두 답 중 변화가 있는 쪽을 따랐어요.':'같은 방향이라 두 답 중 더 큰 쪽을 따랐어요.';
  const sample=x.points.map(r=>r.year+'년 '+rate(Math.round(r.rate*100)/100)).join('  ·  ');
  const desc=p.source==='same'?'비슷하다는 답은 변화가 없는 것으로 계산해요.':
   p.source==='missing'?'이 답에 맞는 과거 기록이 부족하거나 적용할 수 없어요.':
   p.source==='single'||p.source==='accepted'?'참고할 수 있는 기록이 한 해뿐이라 ‘조금’과 ‘많이’를 구분하기 어려워요.':
   p.source==='trend'?'잘 모르겠다는 답에는 최근 '+p.count+'번의 연간 변화 중 중앙값을 써요.':
   `같은 방향으로 움직인 ${p.count}번의 변화를 크기순으로 반씩 나눴어요. ${p.count%2?'가운데 한 번은 뺐어요. ':''}‘${Math.abs(+x.choice)===1?'조금’은 작은':'많이’는 큰'} 쪽의 중앙값이에요.`;
  return `<details class="q-proof"><summary>근거 보기</summary>
   <p>${k==='sales'?rule+' 가격과 수량의 개별 실적이 없어 회사 전체의 연간 매출 변화율을 써요.':'매출에서 영업이익을 뺀 비용을 매출 100원 기준으로 환산해 연간 차이를 비교해요.'}</p>
   <p>${desc}${x.source==='manual'?' 직접 정한 값이 우선해요.':''}</p>
   ${sample?`<p>${c.demo?'가상 실적':c.custom?'입력한 실적':'연간 실적'} · ${sample}</p>`:''}
  </details>`;
 }
 function applied(c,k,x){
  const possible=x.source==='single'&&Q.possible(c,k,x.example);
  const msg=x.rate!==null?`${title(k)} <b>${value(k,x.rate)}</b> · ${origin[x.source]}`:
   possible?'참고할 해가 하나뿐이에요. 선택하지 않으면 폭을 비워 둬요.':'자료가 부족해요. 직접 정하거나 미정으로 두고 넘어갈 수 있어요.';
  return `<div class="q-applied"><p role="status">${msg}</p>
    ${possible?trigger('accept',value(k,x.example)+' 사례 적용','btn soft tiny',k):''}
    <div class="q-explain">${proof(c,k,x)}
    ${trigger('edit','직접 수정','link',k)}
    ${x.source==='manual'||x.source==='accepted'?trigger('clear','적용 취소','link',k):''}</div></div>`;
 }
 function note(c,d,m){
  if(!d.answers[m.at])return '';
  if(m.legacy&&m.at==='price')return `<p class="q-wait" role="status">${names(c).volume}까지 답하면 전체 매출에 함께 반영해요.</p>`;
  if(m.legacy&&m.at==='volume'&&m.salesKey==='total')return '<p class="q-wait" role="status">두 답만으로 판단하기 어려워요. 다음 질문에서 전체 매출을 정해요.</p>';
  const k=m.at==='cost'?'cost':'sales';
  return applied(c,k,m[k]);
 }
 // Where the forecast starts. With an estimate, say which filing it comes from and how.
 function baseLine(c){
  const e=c.estimate,r=Q.baseRow(c);
  if(!e)return Q.hasSales(r)?`<p class="q-base">${r[0]}년 매출은 <b>${krw(r[1])}</b>이었어요.</p>`:'';
  return `<p class="q-base">${e.label} 매출 <b>${krw(r[1])}</b> · ${esc(e.rule)}이에요. <a href="${FinoteLatest.link(e.rcept)}" target="_blank" rel="noopener noreferrer">${esc(e.report)} (${esc(e.filed)} 공시)</a></p>`;
 }
 function askOne(c,d,m){
  const i=m.seq.indexOf(m.at),last=i===m.seq.length-1,a=d.answers[m.at];
  const [question,help]=prompts(c,d.answers)[m.at];
  const chosen=v=>trigger('pick',`<span>${labels[v]}</span>${a===v?icon('check',19):''}`,v==='unsure'?'q-unsure':'q-choice',v,`aria-pressed="${a===v}"`);
  return `<div class="q-step">${i+1}번째 질문 <span>·</span> ${names(c)[m.at]}</div>
  <h1 id="q-title" tabindex="-1">${question}</h1><p class="q-help">${help}</p>${m.at==='sales'||m.at==='price'?baseLine(c):''}${m.at==='cost'&&typeof costNote==='function'?costNote(c):''}
  <div class="q-choices" role="group" aria-labelledby="q-title">${Q.choices.map(chosen).join('')}</div>
  ${note(c,d,m)}
  <div class="q-footer">${i?trigger('back','이전','btn'):button('page','기업 분석','','','data-value="0"')}
  ${trigger('next',last?'결과 보기':'다음','btn primary','',a?'':'disabled')}</div>`;
 }
 const money=n=>n===null?'미정':krw(n);
 const effect=n=>Math.abs(n)<1e-8?'변화 없음':cash(n,2,true)+' 원';
 function result(c,d,m,reset){
  const cur=Q.baseRow(c),base=cur[0],r=Q.forecast(c,m,reset),orig=Q.forecast(c,m);
  const missing=!Q.hasCost(cur)?'비용 자료로 이익을 추정하기 어려워 매출만 계산했어요.':m.sales.rate===null?'매출 변화 폭을 정하면 계산할 수 있어요.':'100원당 비용 변화를 정하면 이익도 계산할 수 있어요.';
  const metric=(key,x)=>`<div class="q-rate"><b>${title(key)}</b><span>${value(key,x.rate)} · ${origin[x.source]}</span></div>${proof(c,key,x)}`;
  const explain=r.op===null?missing:[
   Math.abs(r.salesEffect)<1e-8?'':`매출 변화로 ${krw(Math.abs(r.salesEffect))}${r.salesEffect>0?' 더':' 덜'} 남아요.`,
   Math.abs(r.costEffect)<1e-8?'':`100원당 비용이 ${r.costEffect<0?'늘어':'줄어'} ${krw(Math.abs(r.costEffect))}${r.costEffect>0?' 더':' 덜'} 남아요.`
  ].filter(Boolean).join(' ')||'매출과 비용을 반영한 영업이익이 기준 연도와 같아요.';
  const can=k=>m[k].rate!==null&&m[k].rate!==0;
  const trial=reset?(r.op!==null?`처음 예상과 비교한 영업이익 차이 ${effect(r.op-orig.op)}`:`처음 예상과 비교한 매출 차이 ${effect(r.sales-orig.sales)}`):'';
  return `<div class="q-step">간단 분석 · ${base+1}년 예상</div>
  <h1 id="q-title" tabindex="-1">${reset?title(reset)+'이 그대로라면?':'내 답으로 본 '+esc(c.name)}</h1>
  <div class="q-figures"><div><span></span><small>${c.estimate?base+'년 추정':base+'년 실적'}</small><small>${base+1}년 예상</small></div>
    <div><span>매출</span><strong>${money(cur[1])}</strong><strong>${money(r.sales)}</strong></div>
    ${Q.hasCost(cur)?`<div><span>영업이익</span><strong>${money(cur[2])}</strong><strong>${money(r.op)}</strong></div>`:''}
  </div>
  ${c.estimate?`<p class="caption q-basis">${esc(c.estimate.label)}: ${esc(c.estimate.rule)}. ${esc(c.estimate.report)} ${esc(c.estimate.filed)} 공시 기준이에요.</p>`:''}
  ${r.op!==null?`<div class="q-change">영업이익 변화 <strong>${effect(r.op-cur[2])}</strong></div>`:''}
  <p class="q-help">${explain}</p>
  ${reset?`<p class="q-trial">${trial}</p>${trigger('compare','원래 예상으로 돌아가기','btn soft')}`:
   `<div class="q-try">${can('sales')?trigger('compare','매출이 그대로라면?','btn soft tiny','sales'):''}
    ${r.op!==null&&can('cost')?trigger('compare','비용 비중이 그대로라면?','btn soft tiny','cost'):''}</div>`}
  <h2>내 답${reset?' · 원래 예상':''}</h2>
  ${m.seq.map(k=>trigger('go',`<span>${names(c)[k]}</span><b>${short[d.answers[k]]}</b>${icon('pen',16)}`,'q-answer',k)).join('')}
  <h2>적용한 값${reset?' · 원래 예상':''}</h2>
  ${metric('sales',m.sales)}${m.seq.includes('cost')?metric('cost',m.cost):''}
  <p class="q-help q-end">${c.id==='nv'?'광고에 대한 답을 회사 전체에 적용한 단순 가정이에요. ':''}답을 누르면 바꿀 수 있어요. 표시는 반올림한 값이에요.</p>
  <div class="q-footer">${trigger('restart','처음부터','btn')}${button('page','기업 분석으로','','primary','data-value="0"')}</div>`;
 }
 function view(c,reset=''){
  const d=getDraft(c),m=Q.model(c,d),year=Q.baseRow(c)[0];
  const content=!Q.hasSales(Q.baseRow(c))?'<p>최근 매출을 확인할 수 없어요. 위에서 다른 기업을 선택해 주세요.</p>':
   m.at==='result'?result(c,d,m,reset):askOne(c,d,m);
  return `<div class="q-shell"><div class="q-top">
   <button class="identity" data-action="search">${logo(c,40)}<span class="name">${esc(c.name)}${icon('down',18)}</span><span class="sr">기업 바꾸기</span></button>
   <span>${c.demo?'연습용 · ':''}${year}년${c.estimate?' 추정':''} 대비 ${year+1}년</span>
  </div><section class="card q-card">${content}</section></div>`;
 }
 function commit(c,d,focus){
  state.questions??={};
  state.questions[c.id]=d;
  save();
  render();
  if(focus==='title')window.scrollTo(0,0);
  $(focus==='title'?'#q-title':'[data-q="pick"][aria-pressed="true"]',main)?.focus({preventScroll:true});
 }
 function edit(c,d,m,k){
  popup(title(k)+' 변화 직접 입력',`<form id="q-edit"><label class="field">${k==='sales'?'매출 변화율 (%)':'100원어치 팔 때 드는 비용 변화 (원)'}
   <input name="amount" type="text" autocomplete="off" value="${m[k].rate??''}" required></label>
   <p class="caption">${k==='sales'?'5% 감소는 -5, 5% 증가는 5로 적어요.':`기준 비용은 ${nf(Q.ratio(Q.baseRow(c)),2)}원이에요. 1원 감소는 -1, 1원 증가는 1로 적어요.`} 직접 입력한 값으로 계산하고 처음 고른 답은 남겨 둬요.</p>
   <p class="error" role="alert"></p><div class="footbtn">${button('close','취소')}<button class="btn primary" type="submit">적용</button></div></form>`);
  const form=$('#q-edit',dlg),field=form.elements.amount;
  field.select();
  form.onsubmit=e=>{
   e.preventDefault();const n=Q.parseValue(field.value);
   if(!Q.possible(c,k,n)){
    $('.error',form).textContent='소수 둘째 자리까지 숫자로 적어 주세요. '+(k==='sales'?'매출은 100% 넘게 줄일 수 없어요.':'비용이 음수가 될 수 없어요.');
    field.focus();return;
   }
   dlg.close();commit(c,{...d,edits:{...d.edits,[k]:{type:'manual',value:n}}});
  };
 }
 function action(c,{q,value}){
  const d=getDraft(c),m=Q.model(c,d),i=m.seq.indexOf(m.at);
  const move=at=>commit(c,{...d,at},'title');
  switch(q){
   case 'pick':return commit(c,Q.choose(d,m.at,value));
   case 'next':if(d.answers[m.at])move(m.seq[i+1]||m.pending||'result');return;
   case 'back':if(i>0)move(m.seq[i-1]);return;
   case 'go':if(m.seq.includes(value))move(value);return;
   case 'edit':return edit(c,d,m,value);
   case 'accept':return commit(c,{...d,edits:{...d.edits,[value]:{type:'accept'}}});
   case 'clear':{const edits={...d.edits};delete edits[value];return commit(c,{...d,edits})}
   case 'compare':main.innerHTML=view(c,value);$('#q-title',main)?.focus({preventScroll:true});return;
   case 'restart':return ask('처음부터 다시 답하기',c.name+'의 간단 분석 답변과 직접 입력한 값이 지워져요. 다시 시작할까요?',()=>commit(c,Q.empty(c),'title'));
  }
 }
 function link(c){
  const d=getDraft(c);
  if(!Object.keys(d.answers).length)return '';
  const done=Q.model(c,d).at==='result';
  return `<button class="draft" data-action="${c.id==='ss'?'legacy04':'guides'}" data-id="${esc(c.id)}"><b>${esc(c.name)} · ${c.id==='ss'?'이전 0.4 ':''}간단 분석</b><small>${done?'결과 보기':'이어서 답하기'}</small></button>`;
 }
 return {view,action,link};
})();
