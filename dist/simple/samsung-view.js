'use strict';
const samsungLegacyFlow=(()=>{
 const S=SamsungSimple;
 const factor=x=>1+x/100;
 const ss=companies.find(c=>c.id==='ss'),f=S.sample(ss);
 // Base year and the next year asked about. B is the filing the base comes from.
 const B=S.basis,base=B.label,next=B.year+1,infl=S.inflation,wageText=(+S.wage.toFixed(1))+'%';
 // 한국은행 ECOS 참고 문구(public.js). 계산에는 쓰지 않고, 자료가 없으면 빈 문자열.
 const ref=(name,...a)=>typeof globalThis[name]==='function'?' '+globalThis[name](...a):'';
 // A filing newer than the base (collected by latest.js) is named, never applied silently.
 function newer(){
  const i=typeof FinoteLatest!=='undefined'?FinoteLatest.info(ss):null;
  const l=i?.latest,p=i?.prelim?.[0];
  if(l&&l.rcept>B.rcept)return `${l.report} (${l.filed} 공시)`;
  if(p&&p.rcept>B.rcept)return `${p.title} (${p.filed})`;
  return '';
 }
 function basisNote(){
  const n=newer();
  return `<p class="q-base">${base}: ${B.rule}이에요. <a href="https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${B.rcept}" target="_blank" rel="noopener noreferrer">${B.report} (${B.filed} 공시)</a></p>`+
   (n?`<p class="latestnew">더 새로운 공시가 있어요: ${esc(n)}. 삼성전자 세부 계산은 아직 ${B.report} 기준이에요.</p>`:'');
 }
 // Drafts from before the sales question open at a screen that no longer exists. Move them to the first question.
 const draft=()=>{
  const s=state.samsung||{draft:S.initial(),saved:[],open:null},d=s.draft;
  if(S.fields.includes(d.at)&&![...S.sequence(d),...S.valuationSteps(d)].includes(d.at))d.at=S.sequence(d)[0];
  return s;
 };
 const title={sales:'내년 매출',driver:'매출 변화의 원인',price:'판매 가격',volume:'판매량',total:'전체 매출',material:'개당 재료값',rd:'연구개발비',other:'그 밖의 비용',g:'장기 성장률',r:'바라는 수익률',roe:'자본 100원당 이익',per:'직접 정한 PER',pbr:'직접 정한 PBR'};
 const method={PER:'이익으로 보기 · PER',PBR:'순자산으로 보기 · PBR',RIM:'순자산과 내년 이익 · RIM',directPER:'직접 정한 PER',directPBR:'직접 정한 PBR'};
 const kinds={manual:'직접 입력',proposal:'앱 제안 선택',same:'내 판단',unsure:'판단 유보',skip:'건너뜀 · 정하지 않음'};
 const explain=d=>({
  sales:['내년 삼성전자 매출은 어떻게 될 것 같나요?',`반도체와 스마트폰, TV, 가전을 모두 합친 회사 전체 매출을 생각해 주세요. ${base} 매출은 ${krw(f.sales)}이에요. ${next}년 물가 전망은 ${infl}%지만 매출에 자동으로 더하지 않아요.${ref('fxNote',B.year)}`],
  driver:[`매출이 ${(d.answers.sales?.value??0)>0?'늘어나는':'줄어드는'} 건 주로 무엇 때문일까요?`,'제품 가격 때문인지, 팔리는 개수 때문인지에 따라 재료비가 달라져요. 개수가 달라지면 재료비도 함께 달라지고, 가격만 달라지면 재료비는 그대로예요. 잘 모르겠으면 반반으로 계산해요.'],
  price:['같은 제품 하나를 팔 때 받는 돈은 어떻게 달라질까요?',`반도체와 스마트폰 등을 함께 생각해 주세요. ${next}년 물가 전망은 ${infl}%예요. 판매 가격에 자동으로 더하지 않아요.`],
  volume:['그 가격이면 판매량은 어떻게 달라질까요?','같은 제품을 몇 개나 팔 수 있을지 생각해 보세요.'],
  total:['가격과 판매량을 합치면 전체 매출은 어떻게 될까요?','가격 변화는 유지하고 나머지를 판매량에 반영해요. 모르면 두 답의 변화를 곱해요.'],
  material:['제품 하나에 들어가는 재료값은 어떻게 달라질까요?','판매량에 따라 달라지는 재료비는 따로 계산해요. 공장 인건비와 설비 비용은 다시 곱하지 않아요.'],
  rd:['새 기술과 제품 개발에 쓰는 돈은 어떻게 될까요?',`${base} 연구개발비는 ${krw(f.rd)}이에요. 회사 전체의 1년 예산을 생각해 보세요.`],
  other:['그 밖의 비용은 물가보다 더 늘까요, 덜 늘까요?',`급여와 광고비, 연구개발비, 감가상각·상각비를 뺀 연간 비용이에요. ${base} ${krw(f.other)}이에요. ${next}년 물가 전망은 ${infl}%(한국은행 2026-11-26)예요.${ref('cpiNote')}`],
  g:['앞으로 10년 넘게 이익은 매년 얼마나 달라질까요?',`장기 물가 목표 2%와 비교해 보세요. ${next}년 한 해의 성장률과는 달라요.${ref('gdpNote')}`],
  r:['삼성전자에 투자하면 1년에 최소 몇 %를 벌고 싶나요?','정하지 않아도 실적과 리포트는 남길 수 있어요. 직접 정한 배수에는 이 값이 필요 없어요.'+ref('rateNote')],
  roe:['자본 100원으로 해마다 얼마를 벌 수 있을까요?',`최근 3개 연도의 수익률을 낮은 순서로 놓으면 가운데 값은 100원당 ${nf(f.roe,2)}원이에요.`],
  per:['한 주당 이익의 몇 배로 볼까요?','직접 정한 배수를 선택한 이익에 곱해요.'],
  pbr:['한 주당 순자산의 몇 배로 볼까요?','보통주에 배분할 순자산이 확인되기 전까지 값은 보류해요.']
 });

 const buttonSS=(a,label,v='',cls='btn',attrs='')=>`<button type="button" class="${cls}" data-action="ss" data-ss="${a}" data-value="${v}" ${attrs}>${label}</button>`;
 const go=(where,label,cls='btn')=>buttonSS('go',label,where,cls);
 const line=(k,v)=>`<div class="ss-line"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
 const foot=(left,right)=>`<div class="q-footer">${left}${right}</div>`;
 const head=(step,t,help='')=>`<div class="q-step">${step}</div><h1 tabindex="-1" id="q-title">${t}</h1>${help?`<p class="q-help">${help}</p>`:''}`;
 const money=x=>x==null?'보류':krw(x);
 const unit=k=>k==='per'||k==='pbr'?'배':k==='roe'?'원':'%';
 const driverText=x=>x===0?'가격 때문':x===100?'판매량 때문':x===50?'가격과 판매량 반반':'판매량 몫 '+x+'%';
 const settle=(d,k)=>{if(k==='sales'&&d.answers.driver?.kind==='manual')delete d.answers.driver};
 const formatted=(k,x)=>x==null?'미정':k==='driver'?driverText(x):(+x.toFixed(4))+unit(k);
 const shown=(k,d,x)=>k==='driver'&&d.answers.driver?.kind==='manual'&&x!=null?'판매량 '+signed(x,2):formatted(k,x);
 const reason=(k,d)=>{
  const a=d.answers[k];
  if(!a)return '미응답';
  const from=a.kind==='skip'||a.kind==='unsure';
  const basis=k==='total'?'두 답의 곱':k==='driver'?'가격과 판매량 반반':k==='other'?'물가 전망':k==='g'?'장기 물가 목표':k==='roe'?'최근 3년 중앙값':'변화 없음';
  return kinds[a.kind]+(from?(S.applied(f,d,k)==null&&k!=='total'?' · 기본값 없음':' · 앱 기본값 '+basis):' · '+a.source);
 };
 function start(c,s){
  return head(`간단 분석 · ${base}으로 ${next}년 전망`,'삼성전자는 어떻게 돈을 벌까요?',
   '반도체와 스마트폰, TV, 가전 등을 만들어 팔아요. 반도체 가격에 따라 이익이 크게 달라져요. 이번에는 회사 전체를 살펴봐요.')+
   `<div class="ss-mix"><b>${base} 매출 100원 중</b><div aria-hidden="true"><i style="width:${100*f.cogs/f.sales}%"></i><i style="width:${100*f.sg/f.sales}%"></i></div>
   ${[['만드는 비용',f.cogs],['판매와 관리 비용',f.sg],['영업이익',f.op]].map(([k,v])=>line(k,nf(100*v/f.sales,1)+'원')).join('')}</div>
   ${basisNote()}
   <p class="q-help">내년 매출을 먼저 답하고, 비용을 거쳐 보통주 한 주의 가치를 살펴볼 수 있어요.</p>
   ${foot(button('page','기업 분석','','','data-value="0"'),go('sales','시작하기','btn primary'))}${s.saved.length?links():''}`;
 }
 function options(k,d){
  if(k==='per'||k==='pbr')return [];
  if(k==='driver'){
   const up=(d.answers.sales?.value??0)>0;
   return [[0,up?'주로 가격이 오르기 때문이에요':'주로 가격이 내리기 때문이에요'],[50,'가격과 판매량이 비슷하게 영향을 줘요'],[100,up?'주로 더 많이 팔리기 때문이에요':'주로 덜 팔리기 때문이에요']]
    .map(([value,label])=>({label,kind:'same',value,source:'내가 고른 보기'}));
  }
  if(['g','r','roe'].includes(k)){
   const list=k==='g'?[0,1,2,3,4]:k==='r'?[8,10,12]:[f.roe];
   return list.map((v,i)=>({label:k==='roe'?'지금처럼 · '+nf(v,2)+'원':k==='g'?['제자리','물가보다 느리게','물가만큼','조금 빠르게','훨씬 빠르게'][i]+' · '+v+'%':v+'%',kind:'proposal',source:k==='roe'?S.sources.history:'내가 고른 보기',value:v}));
  }
  const labels=k==='other'?['물가보다 많이 덜','물가보다 조금 덜','물가만큼','물가보다 조금 더','물가보다 많이 더']:['많이 줄어들 것 같아요','조금 줄어들 것 같아요','비슷할 것 같아요','조금 늘어날 것 같아요','많이 늘어날 것 같아요'];
  return [-2,-1,0,1,2].map((n,i)=>{
   const a=n?S.suggest(f,k,n):{kind:'same',value:k==='other'?infl:0,source:k==='other'?S.sources.inflation:'변화 없음'};
   return {...a,label:labels[i],level:n};
  });
 }
 function question(d,seq){
  const k=d.at,i=seq.indexOf(k);
  const [t,help]=explain(d)[k];
  const opts=options(k,d);
  const pending=opts[d.pending];
  const a=pending?null:d.answers[k];
  const chosen=x=>`aria-pressed="${pending?pending===x:!!a&&a.kind===x.kind&&a.value===x.value&&a.level===x.level}"`;
  const next=seq[i+1];
  const direct=`<form id="ss-number"><label class="field">직접 입력 (${unit(k)})<input type="text" inputmode="text" autocomplete="off" name="number" required placeholder="${['per','pbr','r'].includes(k)?'숫자만 입력':'감소는 − 부호를 붙여 주세요'}" value="${a?.kind==='manual'?a.value:''}"></label><button class="btn soft">적용</button></form><p class="error" role="alert" id="ss-error"></p>`;
  const note=k==='total'&&a?.value==null?'두 답의 곱':shown(k,d,S.applied(f,d,k));
  const typed=k==='sales'&&d.answers.driver?.kind==='manual';
  const q=d.answers.driver?.value,g=S.applied(f,d,'sales');
  const pair=k!=='sales'?'':`<details class="q-proof" ${typed?'open':''}><summary>가격과 판매량을 따로 정할래요</summary>
    <form id="ss-pair"><p class="q-help">가격이 오르는데 판매량은 줄어드는 것처럼 서로 반대로 움직일 때 적어요. 매출은 두 변화를 곱해서 정해요.</p>
    <label class="field">판매 가격 변화 (%)<input type="text" inputmode="text" autocomplete="off" name="price" required placeholder="감소는 − 부호를 붙여 주세요" value="${typed?+(100*(factor(g)/factor(q)-1)).toFixed(4):''}"></label>
    <label class="field">판매량 변화 (%)<input type="text" inputmode="text" autocomplete="off" name="volume" required placeholder="감소는 − 부호를 붙여 주세요" value="${typed?q:''}"></label>
    <button class="btn soft">적용</button></form><p class="error" role="alert" id="ss-pair-error"></p></details>`;
  return head((i<seq.indexOf('forecast')?'실적 전망':'한 주의 가치')+' · '+title[k],t,help)+
   `<div class="q-choices">${opts.map((x,j)=>buttonSS('pick',x.label,j,'q-choice',chosen(x))).join('')}</div>
    ${pending?`<div class="q-applied" role="status"><p>과거 사례가 한 건이라 ‘조금’과 ‘많이’를 구분하기 어려워요. 이 사례를 쓰거나 직접 정해 주세요.</p>
    ${buttonSS('accept',formatted(k,pending.value)+' 사례 적용','','btn soft tiny')}</div>`:''}
    ${k==='driver'?'':opts.length?`<details class="q-proof" ${a?.kind==='manual'&&!typed?'open':''}><summary>직접 정할래요</summary>${direct}</details>`:direct}
    ${pair}
    <div class="ss-tools">${buttonSS('unsure','잘 모르겠어요','','q-unsure',chosen({kind:'unsure',value:null}))}
    ${buttonSS('skip','건너뛰기','','q-unsure',chosen({kind:'skip',value:null}))}</div>
    ${a?`<div class="q-applied" role="status">${esc(note)} · ${esc(reason(k,d))}${k==='sales'?`<br>내년 매출 ${esc(money(f.sales*factor(S.applied(f,d,'sales'))))}`:''}
    <details class="q-proof"><summary>근거 보기</summary>${['price','volume','total'].includes(k)?'전사 가격과 수량의 독립 이력이 없어 방향 선택에는 2021~25년 전체 매출 변화율을 참고해요. 두 값을 직접 입력하면 각각 그대로 사용해요.':esc(a.source||reason(k,d))}</details></div>`:''}
    ${foot(go(seq[i-1],'이전'),buttonSS('next',d.edit?'변경 반영':next==='forecast'?'실적 전망 보기':next==='result'?'결과 보기':'다음','','btn primary',a?'':'disabled'))}`;
 }
 function estimates(x){
  return [['매출',x.sales],['매출원가',x.cost],['판매비와 관리비',x.selling],['영업이익',x.op],['세전이익',x.pretax],['순이익',x.net],['지배주주 순이익',x.parent]].map(([k,v])=>line(k,money(v))).join('')+
   line('영업이익률 · 5년 중앙값 '+pct(f.normal*100),x.sales>0?pct(100*x.op/x.sales):'매출 없음');
 }
 const allocationText=d=>d.allocation===true?`내 선택 · ${base} 보통주 귀속 비중과 9월 말 유통 주식 수 유지`:'보통주 배분 가정 미선택';
 function sources(c){
  return `<details class="q-proof"><summary>계산 근거와 공시</summary>
   <p>${S.sources.reporting}. 주석 18·19에서 인건비를 나눴어요. 재료·상품 매입 ${krw(f.materials)}에만 판매량과 단가를 곱해요. 공장 급여 ${krw(f.pay)}는 ${wageText}, 나머지 공장 경비는 ${infl}% 올리고 감가상각비는 유지해요.</p>
   <p>판관비 중 직원 수와 광고비, 상각비는 유지하고 직원 1인 급여는 ${wageText} 올려요. 연구개발비와 나머지 비용은 별도예요.</p>
   <p>${S.sources.inflation} · ${S.sources.wage}</p>
   <p>${S.sources.history} · 영업외손익 ${krw(f.nonOp)}, 세율 ${pct(f.tax*100)}, 지배주주 몫 ${pct(f.parent*100)}. 적자 시 세금 효과는 보류해요.</p>
   ${c.sources.slice(0,3).map(([l,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(l)}</a>`).join(' · ')}</details>`;
 }
 function answers(d,x,keys){
  return keys.map(k=>buttonSS('edit',`<span>${title[k]}<small>${esc(reason(k,d))}</small></span><b>${esc(k==='total'&&d.answers[k]?.value==null?'두 답의 곱':shown(k,d,x.used[k]))}</b>${icon('pen',15)}`,'edit-'+k,'q-answer')).join('');
 }
 function effects(x){
  return `<details class="q-proof"><summary>영업이익은 왜 달라졌나요?</summary>
   <p>${base}보다 ${cash(x.op-f.op,2,true)} 원. 판매량은 기존 가격과 재료값으로 먼저 계산하고, 바뀐 수량에 가격과 재료값 변화를 적용해요.</p>
   ${x.effects.map(([k,n])=>line(k,Math.abs(n)<1e-6?'변화 없음':cash(n,2,true)+' 원')).join('')}
   <p>이익 변화의 합계는 반올림 때문에 조금 다를 수 있어요.</p></details>`;
 }
 function forecast(c,d,x){
  return head(`${next}년 실적 전망`,'삼성전자는 얼마나 남길까요?',`매출 ${signed(100*(x.sales/f.sales-1),2)} · 가격 ${signed(x.parts.p,2)} · 판매량 ${signed(x.parts.q,2)} · ${x.parts.rule}`)+
   estimates(x)+effects(x)+sources(c)+`<h2>내 답과 앱이 채운 값</h2>${answers(d,x,S.sequence(d))}
    <h2>보통주 몫을 어떻게 볼까요?</h2>
    <p class="q-help">${base} 지배주주 이익 중 보통주 ${krw(f.ordinary)}, 우선주 ${krw(f.preferred)}이에요. 보통주 비중 ${pct(100*f.ordinary/f.parentProfit)}와 9월 말 유통 보통주 ${nf(f.ordinaryShares)}주를 유지할까요?</p>
    <div class="q-choices">${[true,false].map((v,i)=>buttonSS('allocate',i?'정하지 않고 계속할래요':'공시 비중과 주식 수를 유지할게요',String(v),'q-choice',`aria-pressed="${d.allocation===v}"`)).join('')}</div>
    ${x.eps===null?'<p class="q-help">배분 가정이나 이익 근거가 없으면 주당 계산만 보류해요.</p>':line('예상 보통주 한 주당 이익',nf(x.eps,2)+'원')}
    ${foot(go('other','이전'),go('methods','평가법 고르기','btn primary'))}`;
 }
 function methods(d){
  const toggle=m=>buttonSS('method',method[m]+(d.methods.includes(m)?' ✓':''),m,'q-choice',`aria-pressed="${d.methods.includes(m)}"`);
  const usesIncome=d.methods.some(m=>m.endsWith('PER'));
  return head('평가법 선택','한 주의 가치를 어떻게 볼까요?','삼성전자는 이익 변동이 커서 보통 해 이익으로 보는 PER을 먼저 제안해요. 여러 방법을 선택할 수 있어요.')+
   `<div class="q-choices">${toggle('PER')}</div>
   <details class="q-proof" ${d.expanded?'open':''}><summary>다른 방법 보기</summary>
    <div class="q-choices">${S.methods.slice(1).map(toggle).join('')}</div>
    <p>순자산을 쓰는 PBR과 RIM은 보통주 몫을 구분할 근거가 없어 보류해요. 직접 정한 PER은 수익률 없이도 볼 수 있어요.</p></details>
    ${usesIncome?`<h2>어느 이익에 곱할까요?</h2><div class="q-choices">${['normal','next'].map((k,i)=>buttonSS('basis',i?next+'년 예상 이익':'보통 해 이익 · 최근 5년 영업이익률 중앙값',k,'q-choice',`aria-pressed="${d.basis===k}"`)).join('')}</div>`:''}
    ${foot(go('forecast','실적 전망'),go(S.valuationSteps(d)[0]||'result',S.valuationSteps(d).length?'다음':'결과 보기','btn primary'))}`;
 }
 function comparison(x){
  const v=Object.values(x.values).filter(m=>m.won!==null).map(m=>m.won);
  if(!v.length)return '지금은 실적 전망과 가정만 저장할 수 있어요.';
  return '보통주 한 주 '+nf(Math.min(...v))+(Math.min(...v)===Math.max(...v)?'':'~'+nf(Math.max(...v)))+'원';
 }
 function breakdown(d,x){
  return Object.entries(x.values).map(([m,v])=>{
   const eps=d.basis==='normal'?x.normal.eps:x.eps;
   const calc=m.endsWith('PER')&&v.won!==null?`${d.basis==='normal'?'보통 해':'내년'} EPS ${nf(eps,2)}원 × ${nf(v.multiple,3)}배`:'';
   return `<div class="ss-val">${line(method[m],v.won===null?'계산 보류':nf(v.won)+'원')}
    <p class="q-help">${v.reason||calc}</p>
    ${v.implied!=null?`<small>이 배수에 해당하는 장기 성장률 ${nf(v.implied,2)}% · 선택한 수익률과 ROE 기준</small>`:''}
    ${v.low!=null?`<div class="ss-range"><i style="left:${100*(v.won-v.low)/(v.high-v.low||1)}%"></i></div><small>가정 변화 · ${nf(v.low)}~${nf(v.high)}원 · 9개 중 ${v.excluded}개 제외</small>`:''}</div>`;
  }).join('');
 }
 function report(d,x){
  const lines=Object.entries(x.values).map(([m,v])=>method[m]+' · '+(v.reason?'보류 — '+v.reason:nf(v.won)+'원'+(v.multiple?' ('+nf(v.multiple,3)+'배)':'')+(v.low==null?'':' · 가정 범위 '+nf(v.low)+'~'+nf(v.high)+'원, '+v.excluded+'개 제외')+(v.implied==null?'':' · 배수가 뜻하는 장기 성장률 '+nf(v.implied,2)+'%')));
  const diff=S.calculate(f,d,{p:0,q:x.parts.q,rule:'가격 유지'});
  const keys=S.sequence(d).concat(S.valuationSteps(d));
  return [
   `삼성전자 · ${base}(${B.rule}) → ${next}년 전망 · `+S.version,
   '① '+comparison(x)+'  ·  투자 권유가 아닙니다.',
   '② 사업과 실적','반도체·스마트폰·가전 등을 판매해요. 매출 '+money(x.sales)+' · 원가 '+money(x.cost)+' · 판관비 '+money(x.selling)+' · 영업이익 '+money(x.op),
   '③ 내 답과 기본값',...keys.map(k=>title[k]+' '+(k==='total'&&d.answers[k]?.value==null?'두 답의 곱':shown(k,d,x.used[k]))+' · '+reason(k,d)),
   '매출 '+signed(100*(x.sales/f.sales-1),4)+' · 가격 '+signed(x.parts.p,4)+' · 판매량 '+signed(x.parts.q,4)+' · '+x.parts.rule,
   `앱 기본값 · 공장과 판매 인건비 +${wageText}, 공장 잔여 경비 +${infl}%, 광고비·상각비 유지`,
   S.sources.inflation,S.sources.wage,
   '④ 주주에게 돌아가는 이익',S.sources.history+' · 영업외손익 '+krw(f.nonOp)+' · 지배주주 비율 '+pct(f.parent*100)+' · 세율 '+pct(f.tax*100)+'(회사가 밝힌 2026년 예상 연간 세율)',
   '세전이익 '+money(x.pretax)+' → 순이익 '+money(x.net)+' → 지배주주 '+money(x.parent)+' → 보통주 '+money(x.common),
   allocationText(d)+' · 공시 보통주 '+krw(f.ordinary)+' / 지배주주 '+krw(f.parentProfit)+' · 유통 보통주 '+nf(f.ordinaryShares)+'주',
   '내년 보통주 EPS '+(x.eps===null?'보류':nf(x.eps,2)+'원')+' · 보통 해 EPS '+(x.normal.eps===null?'보류':nf(x.normal.eps,2)+'원'),
   '⑤ 평가법별 결과 · PER 기준은 '+(d.basis==='normal'?'보통 해':'내년')+' 이익',...lines,
   ...(d.methods.includes('PER')?['이론 PER = (1 − 성장률 ÷ 자본 수익률) ÷ (바라는 수익률 − 성장률). 보통 해 이익에는 최근 5년 영업이익률 중앙값 '+pct(f.normal*100)+'를 써요.']:[]),
   '순자산 배분 자료 부족으로 PBR·RIM은 보류합니다.',
   '⑥ 가격이 그대로라면','적용한 판매량은 유지하고 가격만 원래대로 두면 영업이익은 '+money(diff.op)+'이에요.',
   ...x.effects.map(([key,n])=>key+' 효과 · '+(Math.abs(n)<1e-6?'변화 없음':cash(n,2,true)+' 원')),
   '⑦ 다음에 확인할 것',`4분기 잠정실적(1월 초)과 ${next}년 반도체 판매단가·출하량, 매출원가율을 확인하세요.`,S.sources.reporting,d.memo
  ].join('\n');
 }
 function result(c,d,x){
  return head(`${next}년 전망 · 평가 결과`,comparison(x),'각 방법의 결과를 따로 표시해요. 투자 권유가 아닙니다.')+
   breakdown(d,x)+`${x.eps==null&&x.normal.eps>0&&d.basis==='next'?'<p class="q-help">보통 해 이익은 양수예요. 평가법 변경에서 선택할 수 있어요.</p>':''}
    ${x.normal.eps!=null?line('보통 해 EPS',nf(x.normal.eps,2)+'원')+line(next+'년 예상 EPS',x.eps==null?'보류':nf(x.eps,2)+'원'):''}
    <p class="q-help">이론 PER은 다시 투자할 몫을 빼고, 직접 정한 PER은 선택한 배수를 그대로 써요. 범위는 성장률과 바라는 수익률을 각각 ±1%p 바꾼 값이에요.</p>
    ${go('methods','평가법 변경','link')} ${go('forecast','보통주 가정 확인','link')}
    <h2>평가 가정</h2>${answers(d,x,S.valuationSteps(d))}
    <h2>실적 전망</h2>${estimates(x)}${effects(x)}${answers(d,x,S.sequence(d))}${sources(c)}
    ${foot(go('methods','이전'),go('report','리포트 보기','btn primary'))}`;
 }
 function pageReport(d,x,snap){
  const text=snap?snap.text:report(d,x);
  return head(snap?'저장된 리포트 · '+new Date(snap.time).toLocaleDateString('ko-KR'):'내 리포트','삼성전자')+
    `<div class="ss-text">${esc(text)}</div>
    ${snap?go('start','새 분석 시작','link'):`<label class="field">메모<textarea id="ss-memo" maxlength="3000">${esc(d.memo)}</textarea></label>`}
    <div class="ss-tools">${buttonSS('copy','복사','','link')}${buttonSS('export','파일 내보내기','','link')}</div>
    ${snap?foot(go('history','최근 기록'),snap.version===S.version?buttonSS('revise','답 바꾸기','','btn primary'):''):
     foot(go('result','결과 보기'),buttonSS('save','리포트 저장','','btn primary'))}`;
 }
 function links(){
  const s=draft();
  return s.saved.map((snap,i)=>buttonSS('load','<b>삼성전자 · 간단 리포트</b><small>'+new Date(snap.time).toLocaleString('ko-KR')+' · '+esc(snap.version)+'</small>',i,'draft')).join('')+
   (state.samsung&&s.draft.at!=='start'?buttonSS('resume','삼성전자 · 답변 이어서 보기','','draft'):'');
 }
 function order(d){return ['start',...S.sequence(d),'forecast','methods',...S.valuationSteps(d),'result','report']}
 function view(c){
  const s=draft(),d=s.draft,snap=s.saved[s.open];
  const body=()=>{
   if(snap)return pageReport(d,null,snap);
   if(d.at==='start')return start(c,s);
   if(d.at==='methods')return methods(d);
   if(S.fields.includes(d.at))return question(d,order(d));
   const x=S.calculate(f,d);
   if(d.at==='forecast')return forecast(c,d,x);
   if(d.at==='result')return result(c,d,x);
   return pageReport(d,x);
  };
  return `<div class="q-shell ss"><div class="q-top">
    <button class="identity" data-action="search">${logo(c,40)}<span class="name">삼성전자${icon('down',18)}</span><span class="sr">기업 바꾸기</span></button>
    ${buttonSS('go','최근 기록','history','link')}</div><section class="card q-card">${body()}</section></div>`;
 }
 function commit(s,move=true){
  state.samsung=s;
  save();
  render();
  if(move){window.scrollTo(0,0);$('#q-title',main)?.focus({preventScroll:true})}
 }
 function action({ss,value}){
  const s=structuredClone(draft()),d=s.draft,k=d.at;
  const jump=at=>{d.at=at;commit(s)};
  switch(ss){
   case 'load':case 'resume':
    s.open=ss==='load'?+value:null;state.samsung=s;save();navigate(6,'ss');return;
   case 'revise':{
    const copy=()=>{s.draft=structuredClone(s.saved[s.open].draft);s.open=null;s.draft.at='result';commit(s)};
    if(s.draft.at!=='start'&&s.draft.at!=='report')return ask('저장한 답 불러오기','작성 중인 답을 이 기록으로 교체해요. 저장한 원본은 그대로 남아요.',copy);
    return copy();
   }
   case 'go':
    delete d.pending;
    if(value==='history')return navigate(5);
    if(value==='start'&&s.open!==null){return ask('새 분석 시작','작성 중인 답을 초기화해요. 저장한 리포트는 유지됩니다.',()=>commit({...s,draft:S.initial(),open:null}))}
    delete d.edit;return jump(value);
   case 'edit':d.edit=k;return jump(value.slice(5));
   case 'pick':{
    const option=options(k,d)[+value];
    if(option.source.includes('단일 사례')){d.pending=+value;break}
    delete d.pending;
    d.answers[k]=option;settle(d,k);break;
   }
   case 'accept':{
    const option=options(k,d)[d.pending];
    d.answers[k]={...option,source:option.label+' · '+option.source};
    delete d.pending;settle(d,k);break;
   }
   case 'unsure':case 'skip':
    delete d.pending;d.answers[k]={kind:ss,value:null,source:'앱 기본값'};settle(d,k);break;
   case 'next':{
    const seq=order(d);
    if(!d.answers[k])return;
    if(d.edit){
     if(S.needsTotal(d)&&!d.answers.total)return jump('total');
     if(S.needsDriver(d)&&!d.answers.driver)return jump('driver');
     const dest=d.edit;delete d.edit;return jump(dest);
    }
    return jump(seq[seq.indexOf(k)+1]);
   }
   case 'allocate':d.allocation=value==='true';break;
   case 'method':
    d.methods=d.methods.includes(value)?d.methods.filter(m=>m!==value):[...d.methods,value];
    d.expanded=true;break;
   case 'basis':d.basis=value;break;
   case 'save':{
    const x=S.calculate(f,d);
    const snap={version:S.version,time:Date.now(),draft:structuredClone(d),result:x,inputs:f,sources:S.sources,text:report(d,x)};
    s.saved.unshift(snap);s.open=0;
    const previous=state.samsung;state.samsung=s;
    if(!save('리포트를 저장했어요.')){state.samsung=previous;return}
    render();window.scrollTo(0,0);return;
   }
   case 'copy':case 'export':{
    const text=s.saved[s.open]?.text??report(d,S.calculate(f,d));
    if(ss==='copy')return copyText(text,'리포트를 복사했어요.','삼성전자 리포트');
    const link=document.createElement('a');link.download=`Finote-삼성전자-${next}.txt`;
    link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1500);return;
   }
  }
  commit(s,false);
 }
 function manual(form){
  const s=structuredClone(draft()),d=s.draft,k=d.at;
  const t=form.elements.number.value.trim().replace(/^−/,'-');
  const value=Number(t);
  if(!/^[+-]?\d+(?:\.\d+)?$/.test(t)||!S.inputOK(k,value)){
   $('#ss-error',main).textContent='숫자를 확인해 주세요. 감소 폭은 100% 이내, 수익률과 배수는 양수로 적어요.';return;
  }
  const pending=options(k,d)[d.pending];
  const match=pending&&Math.sign(value-(k==='other'?infl:0))===Math.sign(pending.level);
  d.answers[k]={kind:'manual',value,source:match?pending.label:'내 판단'};
  delete d.pending;settle(d,k);commit(s,false);
 }
 // Price and volume typed together: sales is their product, volume stays as the typed driver.
 function pair(form){
  const s=structuredClone(draft()),d=s.draft;
  if(d.at!=='sales')return;
  const read=n=>{const t=form.elements[n].value.trim().replace(/^−/,'-');return /^[+-]?\d+(?:\.\d+)?$/.test(t)?Number(t):NaN};
  const p=read('price'),q=read('volume');
  const sales=Math.round(100*(factor(p)*factor(q)-1)*1e6)/1e6;
  if(!(p>-100)||!S.inputOK('driver',q,'manual')||!S.inputOK('sales',sales)||!S.inputOK('driver',p,'manual')){
   $('#ss-pair-error',main).textContent='숫자를 확인해 주세요. 가격과 판매량 모두 −100%보다 큰 숫자로 적어요.';return;
  }
  d.answers.sales={kind:'manual',value:sales,source:'가격 '+signed(p,2)+' · 판매량 '+signed(q,2)+' 직접 입력'};
  d.answers.driver={kind:'manual',value:q,source:'가격과 판매량을 따로 정함'};
  delete d.pending;commit(s,false);
 }
 return {view,action,manual,pair,links};
})();

// Keep previous drafts and report snapshots on their original calculation path.
const samsungFlow=(()=>{
 const S=SamsungSimple,L=samsungLegacyFlow,V=S.horizonVersion;
 const filing=S.filing;
 const company=companies.find(c=>c.id==='ss');
 const f=S.baseline(company,FinoteLatestData.companies.ss);
 const saved=()=>state.samsung?.saved??[];
 const open=()=>saved()[state.samsung?.open];
 const current=()=>state.samsung?.draft;
 const modern=()=>open()?open().version===V:!!current()?.horizon||!current();
 const fresh=()=>({...S.initial(),methods:[],horizon:{version:V,receipt:f.receipt,costRate:null,commonRatio:null,shares:null}});
 const getDraft=()=>current()?.horizon?current():fresh();
 const btn=(action,label,value='',css='btn',pressed=null)=>`<button class="${css}" data-action="ss" data-ss="${action}" data-value="${value}"${pressed===null?'':' aria-pressed="'+pressed+'"'}>${label}${pressed?'<span class="choice-selected" aria-hidden="true">✓ 선택됨</span>':''}</button>`;
 const heading=t=>`<h1 tabindex="-1" id="q-title">${t}</h1>`;
 const line=(label,value)=>`<div class="ss-line"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
 const money=x=>x==null?'자료 부족':krw(x);
 const p=n=>Number.isFinite(n)?nf(n,5)+'%':'자료 부족';
 const growthLabel='2027년 말 기준 연간 매출 수준';
 const period='2025-10-01~2026-09-30 연결 실적';
 const heldBps='PBR은 공시 순자산과 주식 수로 근사 시나리오를 계산해요. 보통주 순자산이 필요한 RIM에서 같은 값을 자동으로 쓰지 않아요.';
 const sourceLinks=()=>`<a href="${filing.quarter}" target="_blank" rel="noopener">2026년 3분기 연결 공시</a> · <a href="${filing.annual}" target="_blank" rel="noopener">2025년 연결 연간 공시</a>`;
 const basisText=()=>`실적 기준일 ${f.end??'미확인'} · 공시일 ${f.filed??'미확인'} · 앱 자료 반영일 ${FinoteLatestData.built??'미확인'}`;
 const valuation=(d,x)=>{
  if(x.hold||!(x.eps>0))return [];
  return d.methods.filter(m=>['PER','directPER'].includes(m)).map(m=>{
   const a=Object.fromEntries(['r','g','roe','per'].map(k=>[k,d.answers[k]?.value??null]));
   return {method:m,...S.evaluate(m,{eps:x.eps,...a}),assumptions:a};
  });
 };
 const marketPerReference=()=>typeof industryMultipleFor==='function'?industryMultipleFor(company,'PER'):null;
 const marketPer=(d,x)=>d.horizon.marketPer!==false&&typeof FinoteMultiples!=='undefined'?FinoteMultiples.value(x.eps,marketPerReference()):null;
 const marketBasis=v=>v.source+' · '+v.market+' '+v.sector+' · '+prdText(v.period);
 const marketTitle=v=>nf(v.metric,2)+'원 × '+nf(v.multiple,4)+'배 = '+nf(v.won)+'원';
 const bpsScenario=()=>f.receipt===filing.current?FinoteBookValue.resolve(company)?.bps??null:null;
 function salesEvidence(d){
  const a=d.answers.sales;if(!a)return '';
  const x=S.calculateHorizon(f,d);
  if(x.hold)return `<p class="q-applied" role="status">${esc(x.hold)}</p>`;
  const why=a.kind==='manual'?'직접 정한 연간 변화율이에요.':
   a.kind==='same'?'비슷하다는 답은 변화가 없는 것으로 계산해요.':
   a.kind==='skip'||a.kind==='unsure'?'숫자가 정해지지 않아 매출이 그대로라고 놓았어요. 과거에 0%였다는 뜻은 아니에요.':
   '2021~2025년 공시 매출의 해마다 달라진 폭을 작은 쪽과 큰 쪽으로 나눠, 선택한 쪽의 가운데 폭을 참고했어요.';
  const sample=(f.history||[]).map((n,i)=>(2022+i)+'년 '+signed(n,2)).join(' · ');
  return `<div class="q-applied"><p role="status">1년에 <b>${signed(x.annual,4)}</b> · ${f.months}개월 전체 <b>${signed((x.multiplier-1)*100,4)}</b><small class="q-evidence">${esc(why)}</small></p>
   <details class="q-proof"><summary>적용한 값과 출처</summary><p>${f.months}개월 변화 = (1 + 연 변화율) ^ (${f.months} ÷ 12) − 1이에요.</p>${a.kind==='proposal'&&sample?`<p>공시 매출의 연간 변화: ${esc(sample)}. 변화폭의 절댓값을 쓰며 제안 범위는 최대 30%로 제한해요.</p>`:''}
   ${sourceLinks()}${company.sources.slice(0,2).map(([t,u])=>` · <a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`).join('')}</details></div>`;
 }
 function methodsCard(d,x,market){
  const ref=marketPerReference(),manual=valuation(d,x);
  const choice=market?`<p class="valuation-caption">보조 비교 · 예상 한 주 이익 ${nf(market.metric,2)}원, 업종 PER ${nf(market.multiple,4)}배. <a href="${esc(market.url)}" target="_blank" rel="noopener noreferrer">${esc(marketBasis(market))}</a></p>`:
   `<p class="valuation-caption">${d.horizon.marketPer===false&&x.eps>0&&ref?'이 분석에서는 업종 PER 참고를 제외했어요.':'지금 자료로 업종 PER을 자동으로 넣지 않아요.'}</p>`;
  return `<h2>한 주의 가치는?</h2><p class="valuation-caption">경기 변화가 큰 기업이어서 가진 순자산을 먼저 봐요. ${heldBps}</p>${choice}
   ${bookValueInline(company)}${bpsScenario()!==null?`<details class="q-proof"><summary>순자산을 나눠 본 참고 계산</summary><p>2026년 9월 말 순자산을 보통주와 우선주가 주당 똑같이 나눈다고 가정하면 약 ${nf(bpsScenario())}원/주예요. 공식 보통주 순자산은 아니며 PBR의 가정 시나리오에만 쓰여요. <a href="${esc(filing.quarter)}" target="_blank" rel="noopener noreferrer">연결 공시</a></p></details>`:''}
   ${FinoteGuidedValue.methodsHtml(company,'samsung',{market:!!market})}
   <details class="q-proof" id="samsung-value-options"><summary>가정을 직접 바꾸기</summary>
    ${x.eps>0?`<p>공시 기본 EPS ${nf(f.basic)}원, 희석 EPS ${nf(f.diluted)}원(2026년 1~3분기). 예상 기본 EPS ${nf(x.eps,2)}원은 5개 확정 연도의 영업이익률 가운데 값과 2023~25년 지배기업 이익 비율, 공시 주식 수를 적용했어요.</p>
    ${form('eps',input('commonRatio','예상 이익 중 보통주 몫 (%)',d.horizon.commonRatio)+input('shares','예상 기간 평균 보통주 수 (주)',d.horizon.shares))}
    ${form('directPER',input('per','직접 정한 PER (배)',d.answers.per?.value))}
    ${form('PER',['r','g','roe'].map((k,i)=>input(k,['요구수익률 (%)','장기 성장률 (%)','평소 ROE (%)'][i],d.answers[k]?.value)).join(''))}${sourceLinks()}
    ${ref?btn('h-market',d.horizon.marketPer===false?'업종 참고 포함':'업종 참고 제외','','btn soft'):''}`:'<p>확인한 양수의 정상화 이익이 있어야 PER 가정을 바꿀 수 있어요.</p>'}
   </details>${manual.length?labButtons(['per']):''}`;
 }
 const sections=(d,x,time)=>{
  const results=valuation(d,x),market=marketPer(d,x);
  return [
   ['기업과 작성 기준',`삼성전자 (005930) · ${new Date(time).toLocaleDateString('ko-KR')}`,basisText()],
   ['핵심 전망',x.hold||`${growthLabel} ${money(x.sales)} · 영업이익 ${money(x.op)}`],
   ['공시 실적',`${period} · 매출 ${money(f.sales)} · 매출원가 ${money(f.cost)} · 판관비 ${money(f.selling)} · 영업이익 ${money(f.op)}`],
   ['매출과 비용 가정',...(x.hold?[]:[
    `${d.answers.sales?.source??'앱 기본값'} · 연 성장률 ${p(x.annual)} → ${f.months}개월 적용 배율 ${nf(x.multiplier,9)} → ${growthLabel} ${money(x.sales)}`,
    `${d.horizon.costRate===null?'앱 기본값 · 공시 원가율':'사용자 선택 · 원가율'} ${p(x.costRate)} → 매출원가 ${money(x.cost)}`,
    `앱 기본값 · 판관비 전체에 연 물가 ${p(S.inflation)}를 한 번 적용 → ${money(x.selling)}. 매출에서 원가와 판관비를 빼면 영업이익 ${money(x.op)}.`
   ])],
   ['한 주의 가치',heldBps,...(bpsScenario()!==null?['PBR에 쓸 수 있는 장부 기준 약 '+nf(bpsScenario())+'원/주. 2026-09-30 공시로 두 주식의 주당 몫이 같다고 놓은 가정이에요. 공식 보통주 BPS 또는 현재 주가가 아니에요.']:[]),...(x.eps==null?[]:[
    `정상화 기본 EPS ${nf(x.eps,2)}원. 예상 매출 × 연간 영업이익률 중앙값 ${p(100*f.normal)} × 2023~25년 지배주주 이익/영업이익 중앙값 ${p(100*f.normalNetConversion)} × 보통주 귀속률 ${p(x.commonRatio)} ÷ 가중평균 유통 보통주 ${nf(x.shares)}주.`,
    `귀속률 및 주식 수 · ${d.horizon.commonRatio!==null||d.horizon.shares!==null?'사용자 수정 포함':'앱 기본값 · 2026년 1~3분기 공시 주석 23의 기준 유지'}. 전망 희석 EPS는 미래 희석 자료가 없어 보류.`
   ]),...results.map(v=>v.won==null?v.reason:
    `${v.method==='PER'?'이론':'직접 입력'} PER ${nf(v.multiple,2)}배 × 정상화 EPS → ${nf(v.won)}원${v.low==null?'':` · 요구수익률 ${p(v.assumptions.r)}, 성장률 ${p(v.assumptions.g)}, ROE ${p(v.assumptions.roe)} · 민감도 ${nf(v.low)}~${nf(v.high)}원`}`)],
   ...(d.horizon.marketPer!==false?[['업종 PER 참고',market?`${marketTitle(market)} · 정상화 기본 EPS × 업종 배수. ${marketBasis(market)}. 현재 주가가 아니에요.`:'같은 시장·산업의 양수 PER 또는 정상화 기본 EPS가 없어 계산을 보류했어요.',...(market?[market.url]:[])]]:[]),
   ['다음에 확인할 사항','가격과 제품 구성이 달라지면 실제 원가율도 달라질 수 있어요. 2026년 4분기 정기공시와 2027년 실제 비용을 확인하세요.'],
   ['출처와 작성 원칙',filing.quarter,filing.annual,'2026년 4분기는 공란으로 두었어요. 2027년 말 수준은 2027년 달력 연도 합계와 구분합니다. 투자 권유가 아닙니다.',d.memo]
  ];
 };
 function comparisonChart(x,base){
  if(!Number.isFinite(x?.sales)||!Number.isFinite(base?.sales)||!(base.sales>0))return '';
  const scale=Math.max(x.sales,base.sales);
  return `<figure class="ss-compare"><figcaption>기준 매출과 전망 매출</figcaption>
   ${[['최근 공시 4개 분기',base.sales],['2027년 말 연간 수준',x.sales]].map(([label,n])=>
    `<div>${esc(label)} · ${esc(money(n))}<meter min="0" max="${scale}" value="${n}" aria-label="${label}"></meter></div>`).join('')}</figure>`;
 }
 function showReport(d,x,snap){
  const blocks=snap?snap.sections:sections(d,x,Date.now());
  const asSource=v=>/^https:\/\/(?:dart\.fss\.or\.kr|kosis\.kr|images\.samsung\.com)\//.test(v)?`<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>`:esc(v);
  const displayed=snap?.result??x, base=snap?.inputs??f;
  const metrics=displayed?.hold||!Number.isFinite(base?.sales)?'':`<div class="scrolltable"><table class="ss-research-table common-size"><caption>공시 실적과 전망 · 각 기간 매출 대비 %</caption><thead><tr><th scope="col">연결 · 억 원</th><th scope="col">최근 공시 4개 분기</th><th scope="col">2027년 말 연간 수준</th></tr></thead><tbody>${[['매출','sales'],['매출원가','cost'],['판관비','selling'],['영업이익','op']].map(([title,k])=>`<tr><th scope="row">${title}</th><td>${sizeCell(base[k],base.sales,n=>nf(n,2))}</td><td>${sizeCell(displayed?.[k],displayed?.sales,n=>nf(n,2))}</td></tr>`).join('')}</tbody></table></div>`;
  const readable=Array.isArray(blocks)&&blocks.every(b=>Array.isArray(b));
  const visualModel={company:'삼성전자',date:base?.end?base.end+' 공시 기준 · 2027년 말 전망':'저장한 전망 기준',method:'기업 전망',
   headline:displayed?.industryPer?.won?('PER 참고 '+nf(displayed.industryPer.won)+'원'):displayed?.hold?'추정 보류':Number.isFinite(displayed?.sales)?'예상 매출 '+money(displayed.sales):'저장한 전망',
   sections:readable?blocks.map(([title,...rows])=>({title,rows:rows.filter(Boolean).map(String)})):[]};
  return heading('삼성전자 리포트')+(readable?`<div data-visual-report="${esc(JSON.stringify(visualModel))}"></div>`:'')+`<article class="ss-report"><div class="ss-research-kicker">FINOTE · 기업 리서치</div>${Array.isArray(blocks)&&blocks.every(b=>Array.isArray(b))?blocks.map(([name,...rows],index)=>
   `<section><h2>${esc(name)}</h2>${rows.filter(Boolean).map(v=>`<p>${asSource(v)}</p>`).join('')}${index===2?metrics+comparisonChart(displayed,base):''}</section>`).join(''):`<p class="ss-text">${esc(snap?.text)}</p>`}</article>
   <div class="ss-report-actions">${snap?'':`<label class="field">메모<textarea id="ss-memo" maxlength="3000">${esc(d.memo)}</textarea></label>`}
   <div class="q-footer">${snap?'':btn('h-go','결과 보기','result')}
   ${snap?(snap.inputs?.receipt===f.receipt?btn('h-revise','가정 바꾸기','','btn primary'):''):btn('h-save','리포트 저장','','btn primary')}</div>
   ${btn('h-print','인쇄 / PDF','','link')} ${btn('h-export','텍스트 내려받기','','link')}</div>`;
 }
 function market(){
  const labels=['모바일·가전 DX','반도체 DS','디스플레이 SDC','하만'];
  const amounts=filing.segments.slice(0,4);
  const total=amounts.reduce((a,b)=>a+b,0);
  const adjustment=filing.segments[4];
  if(!(total>0)||!amounts.every(n=>Number.isFinite(n)&&n>=0)||!Number.isFinite(adjustment))return '';
  const parts=amounts.map((value,i)=>({label:labels[i],value,share:100*value/total,index:i})).sort((a,b)=>b.value-a.value);
  let offset=0;
  const arcs=parts.map(({share,index})=>{
   const arc=`<circle class="ss-part-${index}" cx="60" cy="60" r="49" pathLength="100"
    stroke-dasharray="${share} ${100-share}" stroke-dashoffset="${-offset}"/>`;
   offset+=share;
   return arc;
  }).join('');
  return `<section class="ss-revenue">
   <h2>사업부별 매출 구성</h2>
   <p class="ss-period">2026년 1~3분기 · 내부거래 조정 전</p>
   <div class="ss-distribution">
    <div class="ss-wheel">
     <svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)" fill="none" stroke="currentColor" stroke-width="21">${arcs}</g></svg>
     <span>부문 합계<b>${money(total)}</b></span>
    </div>
    <ul>${parts.map(({label,share,index})=>`<li><i class="ss-part-${index}"></i>${label}<b>${nf(share,1)}%</b></li>`).join('')}</ul>
   </div>
   <div class="ss-adjust"><span>내부거래 조정 등 ${money(adjustment)}</span><b>연결 매출 ${money(total+adjustment)}</b></div>
   <div class="ss-net-bar" aria-hidden="true"><i style="width:${100*(total+adjustment)/total}%"></i></div>
  </section>`;
 }
 function hundredWon(){
  if(!(f.sales>0))return line('확인된 누적 매출',money(f.quarterSales));
  const parts=[['매출원가',f.cost],['판관비',f.selling],['영업이익',f.op]];
  return `<section class="ss-hundred"><h2>매출 100원 중</h2>
   <p class="ss-period">2025년 10월~2026년 9월 · 최근 4개 분기 연결</p>
   <div class="ss-cost-bar" aria-hidden="true">${parts.map(([,value])=>`<i style="width:${100*value/f.sales}%"></i>`).join('')}</div>
   <div class="ss-cost-labels">${parts.map(([name,value])=>`<span><i></i>${name}<b>${nf(100*value/f.sales,1)}원</b></span>`).join('')}</div>
  </section>`;
 }
 function composition(){
  if(f.receipt!==filing.current)return hundredWon();
  return `<div class="ss-composition">${market()}${hundredWon()}</div>`;
 }
 const input=(name,label,value)=>`<label class="field">${label}<input name="${name}" type="number" step="any" value="${esc(value??'')}"></label>`;
 const form=(kind,body)=>`<form id="ss-horizon-form" data-kind="${kind}">${body}<button class="btn soft">적용</button><p class="error" role="alert"></p></form>`;
 function body(d,snap){
  if(snap)return showReport(d,null,snap);
  if(d.at==='start')return heading('삼성전자는 어떻게 돈을 버나요?')+
   `<div class="ss-intro">${composition()}
    ${btn('h-go','간단 분석 시작','sales','btn primary')}
    <details class="q-proof"><summary>공시 기준과 출처</summary>
     <p>${esc(basisText())}</p>
     <p>원형은 내부거래를 빼기 전 네 부문의 합계를 기준으로 그렸어요. 부문 합계와 연결 매출은 달라요. 매출 100원 막대는 최근 네 분기 연결 실적이에요.</p>
     ${sourceLinks()}</details></div>`;
  if(d.at==='sales'){
   const steps=S.magnitudes(f.history??[]);
   const labels=['많이 줄어들 것 같아요','조금 줄어들 것 같아요','비슷할 것 같아요','조금 늘어날 것 같아요','많이 늘어날 것 같아요'];
   const a=d.answers.sales;
   const proposed=i=>i===2?a?.kind==='same':a?.kind==='proposal'&&a.value===[-steps?.large,-steps?.small,0,steps?.small,steps?.large][i];
   return heading(esc(FinoteCompanyEvidence.title(company,Number(f.target.slice(0,4)),true)))+companyEvidence(company)+
    `<p class="q-help">${FinoteCompanyEvidence.definition} ${esc(f.end??'기준일 미확인')}부터 ${esc(f.target)}까지${f.months?` ${f.months}개월`:''}이에요.</p>
    <div class="q-choices">${labels.map((k,i)=>steps||i===2?btn('h-pick',k,i,'q-choice',proposed(i)):'').join('')}</div>
    ${salesEvidence(d)}
    <details class="q-proof"><summary>직접 정할래요</summary>${form('sales',input('sales','1년에 몇 %씩 달라질까요?',a?.kind==='manual'?a.value:null))}</details>
    <div class="ss-tools">${btn('h-uncertain','잘 모르겠어요','unsure','q-unsure',a?.kind==='unsure')}${btn('h-uncertain','건너뛰기','skip','q-unsure',a?.kind==='skip')}</div>
    <div class="q-footer">${btn('h-go','기업 소개','start')}${a?btn('h-go',d.edit?'변경 반영':'실적 전망 보기',d.edit||'forecast','btn primary'):''}</div>`;
  }
  const x=S.calculateHorizon(f,d);
  if(d.at==='report')return showReport(d,x);
  const results=valuation(d,x),market=marketPer(d,x);
  return heading(d.at==='result'?'실적 전망과 한 주의 가치':'실적 전망')+
   (x.hold?`<p>${esc(x.hold)}</p>${line('확인된 누적 매출',money(f.quarterSales))}`:
   `<div class="scrolltable"><table class="common-size ss-projections"><caption>매출 100원 기준 · 금액과 비율</caption><thead><tr><th scope="col">항목</th><th scope="col">최근 4분기 실적</th><th scope="col">2027년 말 전망</th></tr></thead><tbody>
    ${[['매출','sales'],['매출원가','cost'],['판매·관리비','selling'],['영업이익','op']].map(([title,k])=>`<tr><th scope="row">${title}</th><td>${sizeCell(f[k],f.sales)}</td><td>${sizeCell(x[k],x.sales)}</td></tr>`).join('')}</tbody></table></div>
    <p class="caption">각 열의 매출을 100으로 놓았어요. 실제와 전망의 분모를 섞지 않아요.</p>
    <p class="valuation-caption ss-default-cost">${d.horizon.costRate===null?
    `<b>원가율 ${nf(x.costRate,2)}%는 최근 4분기 연결 실적과 같다고 가정했어요.</b> 비용이 더 효율적으로 바뀐다는 가정은 하지 않았어요.`:
    `<b>원가율 ${nf(x.costRate,2)}%는 내가 바꾼 가정이에요.</b> 최근 4분기 공시는 ${nf(100*f.cost/f.sales,2)}%예요.`}
    <a href="${esc(filing.quarter)}" target="_blank" rel="noopener noreferrer">공시</a></p>
    <p class="q-help">연 성장률 ${p(x.annual)} · ${f.months}개월 적용 배율 ${nf(x.multiplier,9)}. 2027년 1~12월 합계와는 별개예요.</p>
    <details class="q-proof"><summary>원가율을 바꿔 보기</summary><p>${period} 원가율 ${p(100*f.cost/f.sales)} · 적용 ${p(x.costRate)}. 가격이나 제품 구성이 바뀌면 실제 원가율도 달라져요.</p>
    ${form('cost',input('costRate','매출원가율 (%)',d.horizon.costRate))}<p>빈칸이면 공시 원가율을 사용해요.</p></details>
    <p class="q-help">판관비에는 연 물가 가정 ${p(S.inflation)}를 한 번 반영했어요. 연구개발비 등은 공시 판관비에 포함된 범위에서 반영돼요.</p>`)+
   (d.at==='result'?forecastReferences(company)+methodsCard(d,x,market):'')+
   `<div class="q-footer">${btn('h-go','매출 가정 바꾸기','sales')}${d.at==='result'?btn('h-go','리포트 보기','report','btn primary'):btn('h-go','평가법 보기','result','btn primary')}</div>`;
 }
 const shelf=()=>'<div class="scenario-bar" aria-label="분석 관리">'+btn('h-new','새 분석','','btn primary')+btn('h-list','저장한 분석 열기'+(saved().length?' ('+saved().length+')':''),'','btn soft')+(open()?btn('resume','작성 중인 분석 이어하기','','btn soft'):'')+'</div>';
 function view(c){
  if(!modern())return '<div class="q-shell">'+shelf()+'</div>'+L.view(c);
  return `<div class="q-shell ss ss-horizon"><div class="q-top">
   <button class="identity" data-action="search">${logo(c,40)}<span>기업 찾기</span></button>
   </div>${shelf()}<section class="card q-card">${body(getDraft(),open())}</section></div>`;
 }
 function update(d,index=null,newSaved=saved(),message){
  const previous=state.samsung;
  state.samsung={draft:d,saved:newSaved,open:index};
  if(!save(message)){state.samsung=previous;return}
  render();$('#q-title',main)?.focus({preventScroll:true});window.scrollTo(0,0);
 }
 const answer=(kind,value,source)=>({kind,value,source});
 function action(a){
  const {ss,value}=a;
  if(!ss.startsWith('h-'))return L.action(a);
  const d=structuredClone(getDraft()),snap=open();
  if(ss==='h-history')return navigate(5);
  if(ss==='h-openvaluation'){
   const node=main.querySelector('#samsung-value-options');if(node){node.open=true;node.querySelector('summary')?.focus();}return;
  }
  if(ss==='h-list')return popup('삼성전자 · 저장한 분석',saved().length?L.links():'<p>저장한 분석이 없어요. 결과에서 리포트를 저장할 수 있어요.</p>',true);
  if(ss==='h-market'){d.horizon.marketPer=d.horizon.marketPer===false;return update(d);}
  if(ss==='h-print')return window.print();
  if(ss==='h-export'){
   const text=snap?.text??sections(d,S.calculateHorizon(f,d),Date.now()).flat().join('\n');
   const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download='Finote-삼성전자.txt';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1500);return;
  }
  if(ss==='h-new'){
   const prior=current(),inProgress=prior&&prior.at!=='start'&&Object.keys(prior.answers).length&&!saved().some(x=>JSON.stringify(x.draft)===JSON.stringify(prior));
   const start=()=>{dlg.close();return update({...fresh(),at:'start'});};
   return inProgress?ask('새 분석을 시작할까요?','저장하지 않은 초안은 초기화돼요. 저장한 리포트는 그대로 남아요.',start):start();
  }
  if(ss==='h-revise'&&snap?.inputs?.receipt===f.receipt){
   const copy=()=>update({...structuredClone(snap.draft),at:'result'});
   return current()?.at==='report'?copy():ask('저장한 가정으로 분석','작성 중인 초안을 불러온 가정으로 교체해요.',copy);
  }
  if(ss==='h-go'){
   if(value==='sales'&&d.horizon.receipt!==f.receipt)return ask('공시 기준 변경','새 공시 기준으로 연 성장률을 다시 정해 주세요.',()=>update({...fresh(),at:'sales'}));
   if(value==='sales'&&['forecast','result'].includes(d.at))return update({...d,at:value,edit:d.at});
   delete d.edit;
   return update({...d,at:value});
  }
  if(ss==='h-pick'){
   const sizes=S.magnitudes(f.history??[]),i=Number(value);
   if(i!==2&&!sizes)return;
   d.answers.sales=i===2?answer('same',0,'사용자 선택 · 비슷함'):
    answer('proposal',[-sizes.large,-sizes.small,0,sizes.small,sizes.large][i],`앱 제안 선택 · 확정 연간 매출 변화 ${sizes.count}건`);
  }
  if(ss==='h-uncertain')d.answers.sales=answer(value,null,(value==='skip'?'건너뜀':'잘 모르겠어요')+' · 앱 기본값 적용');
  if(ss==='h-save'){
   const result=S.calculateHorizon(f,d),time=Date.now(),blocks=sections(d,result,time);
   const record={version:V,time,draft:d,result:{...result,valuation:valuation(d,result),industryPer:marketPer(d,result)},inputs:f,sources:filing,
    sections:blocks,text:blocks.flat().join('\n')};
   return update(d,0,[record,...saved()],'리포트를 저장했어요.');
  }
  update(d);
  if(ss==='h-pick'||ss==='h-uncertain')main.querySelector('[data-ss="'+ss+'"][data-value="'+value+'"]')?.focus({preventScroll:true});
 }
 function submit(form){
  const d=structuredClone(getDraft()),kind=form.dataset.kind;
  const read=k=>{const field=form.elements[k];return !field.validity.valid?NaN:field.value===''?null:Number(field.value)};
  const error=()=>{form.querySelector('[role=alert]').textContent='입력 값과 범위를 확인해 주세요.'};
  if(kind==='sales'){
   const n=read('sales');if(!S.inputOK('sales',n))return error();
   d.answers.sales=answer('manual',n,'사용자 직접 입력');
  }else if(kind==='cost'||kind==='eps'){
   for(const k of kind==='cost'?['costRate']:['commonRatio','shares']){
    const n=read(k);
    if(n!==null&&(!Number.isFinite(n)||(k==='shares'?(!Number.isSafeInteger(n)||n<=0):n<0||n>100)))return error();
    d.horizon[k]=n;
   }
  }else{
   for(const k of kind==='directPER'?['per']:['r','g','roe']){
    const n=read(k);
    if(n!==null&&!S.inputOK(k,n))return error();
    if(n===null)delete d.answers[k];
    else d.answers[k]=answer('manual',n,'사용자 직접 입력');
   }
   if(!d.methods.includes(kind))d.methods.push(kind);
  }
  update(d);
 }
 return {view,action,submit,modern,composition,links:L.links,manual:L.manual,pair:L.pair};
})();
