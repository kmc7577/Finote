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
  if(!d.horizon&&S.fields.includes(d.at)&&![...S.sequence(d),...S.valuationSteps(d)].includes(d.at))d.at=S.sequence(d)[0];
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
 const data=typeof FinoteLatestData==='undefined'?null:FinoteLatestData;
 const f=S.baseline(company,data?.companies?.ss);
 const saved=()=>state.samsung?.saved??[];
 const open=()=>saved()[state.samsung?.open];
 const current=()=>state.samsung?.draft;
 const modern=()=>open()?open().version===V:!!current()?.horizon||!current();
 const fresh=()=>({...S.initial(),methods:[],horizon:{version:V,receipt:f.receipt,costRate:null,commonRatio:null,shares:null}});
 const getDraft=()=>current()?.horizon?current():fresh();
 const btn=(action,label,value='',css='btn')=>`<button class="${css}" data-action="ss" data-ss="${action}" data-value="${value}">${label}</button>`;
 const heading=t=>`<h1 tabindex="-1" id="q-title">${t}</h1>`;
 const line=(label,value)=>`<div class="ss-line"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
 const money=x=>x==null?'자료 부족':krw(x);
 const p=n=>Number.isFinite(n)?compact(n)+'%':'자료 부족';
 const growthLabel='2027년 말 기준 연간 매출 수준';
 const period='2025-10-01~2026-09-30 연결 실적';
 const heldBps='보통주 귀속 순자산이 확인되지 않아 PBR과 RIM을 보류했어요.';
 const sourceLinks=()=>`<a href="${filing.quarter}" target="_blank" rel="noopener">2026년 3분기 연결 공시</a> · <a href="${filing.annual}" target="_blank" rel="noopener">2025년 연결 연간 공시</a>`;
 const basisText=()=>`실적 기준일 ${f.end??'미확인'} · 공시일 ${f.filed??'미확인'} · 앱 자료 반영일 ${data?.built??'미확인'}`;
 const valuation=(d,x)=>{
  if(x.hold||!(x.eps>0))return [];
  return d.methods.filter(m=>['PER','directPER'].includes(m)).map(m=>{
   const a=m==='PER'?valueInputs(d):{per:d.answers.per?.value??null};
   return {method:m,...S.evaluate(m,{eps:x.eps,...a}),assumptions:a};
  });
 };
 const sections=(d,x,time)=>{
  const results=valuation(d,x);
  return [
   ['기업과 작성 기준',`삼성전자 (005930) · ${new Date(time).toLocaleDateString('ko-KR')}`,basisText()],
   ['핵심 전망',x.hold||`${growthLabel} ${money(x.sales)} · 영업이익 ${money(x.op)}`],
   ['공시 실적',x.hold?'확인된 누적 매출 '+money(f.quarterSales):`${period} · 매출 ${money(f.sales)} · 매출원가 ${money(f.cost)} · 판관비 ${money(f.selling)} · 영업이익 ${money(f.op)}`],
   ['내 답과 앱이 채운 값',...factors(d).map(k=>names[k]+' · '+provenance(d,k)+' · '+amount(k,applied(d,k)))],
   ['매출과 비용 가정',...(x.hold?[x.hold]:[
    `${revenueText(d)} → ${f.months}개월 적용 배율 ${nf(x.multiplier,9)} → ${growthLabel} ${money(x.sales)}`,
    `${d.horizon.costRate===null?'앱 기본값 · 공시 원가율':'사용자 선택 · 원가율'} ${p(x.costRate)} → 매출원가 ${money(x.cost)}`,
    `앱 기본값 · 판관비 전체에 연 물가 ${p(S.inflation)}를 한 번 적용 → ${money(x.selling)}. 매출에서 원가와 판관비를 빼면 영업이익 ${money(x.op)}.`
   ])],
   ['한 주의 가치',heldBps,...(!(x.eps>0)?['한 주에 돌아오는 양수의 이익을 확인하기 전까지 PER을 보류해요.']:[]),...(x.eps==null?[]:[
    `정상화 기본 EPS ${nf(x.eps,2)}원. 예상 매출 × 연간 영업이익률 중앙값 ${p(100*f.normal)} × 2023~25년 지배주주 이익/영업이익 중앙값 ${p(100*f.normalNetConversion)} × 보통주 귀속률 ${p(x.commonRatio)} ÷ 가중평균 유통 보통주 ${nf(x.shares)}주.`,
    `귀속률 및 주식 수 · ${d.horizon.commonRatio!==null||d.horizon.shares!==null?'사용자 수정 포함':'앱 기본값 · 2026년 1~3분기 공시 주석 23의 기준 유지'}. 전망 희석 EPS는 미래 희석 자료가 없어 보류.`
   ]),...results.map(v=>v.won==null?statusText(v):
    `${v.method==='PER'?'이론':'직접 입력'} PER ${nf(v.multiple,2)}배 × 정상화 EPS → ${nf(v.won)}원${v.low==null?'':` · 요구수익률 ${p(v.assumptions.r)}, 성장률 ${p(v.assumptions.g)}, ROE ${p(v.assumptions.roe)} · 민감도 ${nf(v.low)}~${nf(v.high)}원`}`)],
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
 // Freeze display values alongside the numeric snapshot. Reopening never calls the live model.
 function researchModel(d,x,time,blocks){
  const vals=valuation(d,x);
  const theory=vals.find(v=>v.method==='PER');
  const best=vals.find(v=>v.won!=null);
  const sign=(n,unit='%')=>(n>=0.005?'+':'')+nf(n,2)+unit;
  const change=(a,b)=>sign(100*(a/b-1));
  const tr=n=>nf(n/10000,2);
  const valid=!x.hold;
  const rows=valid?['sales','cost','selling','op'].map((k,i)=>[
   ['매출','매출원가','판매관리비','영업이익'][i],tr(f[k]),tr(x[k]),change(x[k],f[k])
  ]):[];
  const margin=100*x.op/x.sales,prior=100*f.op/f.sales;
  if(valid)rows.push(['영업이익률',nf(prior,2)+'%',x.sales?nf(margin,2)+'%':'—',x.sales?sign(margin-prior,'%p'):'—']);
  const assumptions=factors(d).map(k=>{
   const raw=applied(d,k);
   const used=k==='price'?x.parts?.p:k==='volume'?x.parts?.q:null;
   return [names[k],amount(k,used??raw),provenance(d,k)+(used!=null&&used!==raw?' · 제안 '+p(raw):'')];
  });
  if(valid)assumptions.push(['매출 100원당 만드는 비용',nf(x.costRate,2)+'원',d.horizon.costRate==null?'앱 기본값 · 최근 네 분기':'직접 입력'],
   ['판매와 관리에 드는 돈','연 '+p(S.inflation),'앱 기본값 · 물가 가정']);
  const grid=[];
  if(theory?.won!=null){
   const a=theory.assumptions;
   const rates=[a.g-1,a.g,a.g+1];
   grid.push(['수익률 ＼ 성장률',...rates.map(p)]);
   for(const r of [a.r-1,a.r,a.r+1]){
    grid.push([p(r),...rates.map(g=>{
     const {won}=S.value('PER',{...a,r,g,eps:x.eps});
     return won==null?'—':nf(won);
    })]);
   }
  }
  const segments=filing.segments.slice(0,4),total=segments.reduce((a,b)=>a+b,0);
  const mix=segments.map((n,i)=>[['모바일·가전','반도체','디스플레이','하만'][i],n/total*100,tr(n)]).sort((a,b)=>b[1]-a[1]);
  const target=best?nf(best.won)+'원':vals.length||!(x.eps>0)?'평가 보류':'실적만 분석';
  const direction=n=>Math.abs(n)<.005?'유지':n>0?'증가':'감소';
  const headline=valid?`매출 ${direction(100*(x.sales/f.sales-1))}, 영업이익 ${direction(100*(x.op/f.op-1))}`:'실적 자료 확인 필요';
  const insight=valid&&x.sales>0?`매출 100원당 영업이익은 ${nf(prior,2)}원에서 ${nf(margin,2)}원으로 ${Math.abs(margin-prior)<.005?'유지돼요':margin>prior?'늘어요':'줄어요'}.`:'';
  const summary=valid?`매출 ${change(x.sales,f.sales)} · 영업이익 ${change(x.op,f.op)}`:x.hold;
  const explanation=valid?`${revenueText(d)}. 이 속도가 ${f.months}개월 이어지면 연간 매출은 ${tr(x.sales)}조 원이에요. 매출 100원당 ${nf(x.costRate,2)}원을 제품을 만드는 데 쓰고 판매·관리 비용 ${tr(x.selling)}조 원을 빼면 ${tr(x.op)}조 원이 남아요. ${insight}`:
   '확인된 누적 매출 '+money(f.quarterSales);
  return {edition:1,date:new Date(time).toLocaleDateString('ko-KR'),basis:basisText(),headline,summary,explanation,rows,mix,
   adjustment:tr(filing.segments[4]),net:tr(total+filing.segments[4]),
   target,method:best?.method==='directPER'?'직접 정한 배수':'내 답으로 본 가치',
   assumptions,grid,range:grid.length?`${nf(theory.low)}~${nf(theory.high)}원 · ${9-theory.excluded}개 조합`:'',
   values:vals.map(v=>[v.method==='PER'?'이익 기준 가치 (PER)':'직접 정한 배수 적용',
    v.won==null?statusText(v):`${nf(x.eps,2)}원 × ${nf(v.multiple,2)}배 ≈ ${nf(v.won)}원`]),
   note:x.eps>0?'평소 이익률로 한 주의 이익을 계산해요. 만드는 비용만 바꾸면 영업이익은 달라지지만 한 주의 가치는 그대로예요.':
    '보통주 한 주에 돌아오는 양수의 이익이 확인될 때까지 이익 기준 평가를 보류해요.',
   basisEPS:x.eps!=null?blocks.find(([title])=>title==='한 주의 가치').slice(2,4):[],held:heldBps,
   risk:blocks.find(([title])=>title==='다음에 확인할 사항')[1],sources:[filing.quarter,filing.annual],memo:d.memo};
 }
 function research(m){
  const table=(title,head,rows,cls='')=>`<table class="${cls}" aria-label="${title}"><thead><tr>${head.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
   <tbody>${rows.map(([k,...cells])=>`<tr><th scope="row">${esc(k)}</th>${cells.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const mast=(title,num)=>`<div class="fr-mast"><b>Finote</b><span>${title}</span><small>${num} / 02</small></div>`;
  const links=m.sources.map((url,i)=>{
   const title=i?'2025년 연간 보고서':'2026년 3분기 연결재무제표';
   return /^https:\/\/images\.samsung\.com\//.test(url)?`<a href="${esc(url)}" target="_blank" rel="noopener">${title}</a>`:esc(title);
  }).join(' · ');
  return `<article class="ss-report fr">
   <div class="fr-sheet">
    ${mast('기업분석 리포트','01')}
    <div class="fr-name"><h1 id="q-title" tabindex="-1">삼성전자 <small>005930</small></h1><span>작성일 ${esc(m.date)}</span></div>
    <div class="fr-headline">${esc(m.headline)}</div>
    <div class="fr-lead"><div><small>최근 네 분기 대비 2027년 말 연간 수준</small>
     <strong>${esc(m.summary)}</strong></div>
     <div><small>${esc(m.method)} · 보통주 한 주</small><strong>${esc(m.target)}</strong></div></div>
    <p class="fr-intro">${esc(m.explanation)}</p>
    <h2>사업별 매출 구성 <small>2026년 1~3분기 · 조정 전</small></h2>
    ${m.mix.map(([name,v,amt])=>`<div class="fr-bar"><span>${esc(name)}</span><i><i style="width:${Number(v)}%"></i></i><b>${nf(v,1)}%</b><span>${esc(amt)}조</span></div>`).join('')}
    <p class="fr-fine">사업부 간 거래 등을 조정한 금액은 ${esc(m.adjustment)}조 원이며 연결 매출은 ${esc(m.net)}조 원이에요.</p>
    ${m.rows.length?`<h2>연결 실적과 전망 <small>단위 · 조 원</small></h2>
     ${table('연결 실적과 전망',['구분','공시 실적','내 전망','변화'],m.rows,'fr-income')}
     <p class="fr-fine">공시 실적은 2025년 10월부터 2026년 9월까지의 합계예요. 내 전망은 2027년 말의 매출과 비용을 1년 단위로 나타낸 값이에요. 2027년 1~12월 합계와는 달라요.</p>`:''}
    <div id="ss-print-note"${m.memo?'':' hidden'}><h2>내 메모</h2><p>${esc(m.memo)}</p></div>
    <div class="fr-foot">${esc(m.basis)}</div>
   </div>
   <div class="fr-sheet">
    ${mast('삼성전자  /  005930','02')}
    <h2>무엇을 가정했나요?</h2>
    ${table('내 답과 앱이 채운 값',['항목','적용값','근거'],m.assumptions,'fr-assume')}
    <h2>보통주 한 주의 가치 <small>이익 기준 평가</small></h2>
    ${m.values.length?m.values.map(([name,v])=>`<div class="fr-value"><span>${esc(name)}</span><b>${esc(v)}</b></div>`).join(''):'<p>이번 보고서는 실적 전망까지만 담았어요.</p>'}
    <p>${esc(m.note)}</p>
    ${m.grid.length?`<h2>가정에 따른 한 주의 가치 <small>단위 · 원</small></h2>
     ${table('수익률과 성장률에 따른 가치',m.grid[0],m.grid.slice(1),'fr-grid')}
     <p class="fr-fine">원하는 연 수익률과 이익 성장률을 각각 1%p씩 바꿔 봤어요. 가운데가 내 가정이에요. 계산 가능한 범위는 ${esc(m.range)}입니다.</p>`:''}
    <h2>위험 요인과 다음 공시에서 볼 것</h2><p>${esc(m.risk)}</p>
    <div class="fr-sources"><b>계산 근거와 출처</b>
     ${m.basisEPS.map(v=>`<p>${esc(v)}</p>`).join('')}
     <p>${esc(m.held)}</p><p>삼성전자 IR · ${links}</p></div>
    <div class="fr-foot">Finote에서 개인이 작성한 모의 분석입니다. 매매를 권유하지 않습니다.</div>

   </div></article>`;
 }

 function showReport(d,x,snap){
  const time=Date.now(),blocks=snap?snap.sections:sections(d,x,time);
  const model=snap?snap.research:researchModel(d,x,time,blocks);
  const ready=model?.edition===1&&['rows','mix','assumptions','values','grid','basisEPS','sources'].every(k=>Array.isArray(model[k]))&&
   ['rows','mix','assumptions','values','grid'].every(k=>model[k].every(Array.isArray));
  const report=ready?research(model):heading('삼성전자 리포트')+`<article class="ss-report">${Array.isArray(blocks)&&blocks.every(b=>Array.isArray(b))?blocks.map(([name,...rows],index)=>
   `<section><h2>${esc(name)}</h2>${rows.filter(Boolean).map(v=>`<p>${esc(v)}</p>`).join('')}${index===2?comparisonChart(snap?.result??x,snap?.inputs??f):''}</section>`).join(''):`<p class="ss-text">${esc(snap?.text)}</p>`}</article>`;
  return report+`<div class="ss-report-actions">${snap?'':`<label class="field">메모<textarea id="ss-memo" maxlength="3000">${esc(d.memo)}</textarea></label>`}
   <div class="q-footer">${snap?'':btn('h-go','결과 보기','result')}
   ${snap?(snap.inputs?.receipt===f.receipt?btn('h-revise','가정 바꾸기','','btn primary'):''):btn('h-save','리포트 저장','','btn primary')}</div>
   ${snap?btn('h-new','새 분석 시작','','link'):''} ${btn('h-print','인쇄 / PDF','','link')} ${btn('h-export','텍스트 내려받기','','link')}</div>`;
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
 const form=(kind,body)=>`<form class="ss-horizon-form" data-kind="${kind}">${body}<button class="btn soft">적용</button><p class="error" role="alert"></p></form>`;
 const history=S.sample(company);
 const salesKeys=['price','volume','sales'];
 const valueKeys=['g','r','roe'];
 const names={price:'판매 가격',volume:'판매량',sales:'전체 매출',g:'앞으로 이익이 늘어나는 속도',r:'매년 벌고 싶은 최소 수익률',roe:'주주가 맡긴 100원으로 버는 돈'};
 const compact=n=>Number(n.toFixed(5)).toLocaleString('ko-KR',{maximumFractionDigits:5});
 const applied=(d,k)=>S.applied(history,d,k);
 const amount=(k,n)=>n==null?'정하지 않음':k==='roe'?nf(n,2)+'원':compact(n)+'%';
 const valueInputs=d=>Object.fromEntries(valueKeys.map(k=>[k,d.answers[k]?applied(d,k):null]));
 function wording(k,d){
  const price=applied(d,'price');
  const volumeHint=price>0?'가격이 올라도 지금만큼 팔릴까요?':price<0?'가격이 내려가면 더 많이 팔릴까요?':'지금과 같은 가격이라면 몇 개나 팔릴까요?';
  return {
   price:['삼성전자가 파는 물건 가격이 올라갈 것 같나요?','2027년 말까지, 지금 파는 반도체나 스마트폰 한 개를 팔 때 받는 돈을 생각해 보세요.'],
   volume:['그 가격이면 판매량은 어떻게 될 것 같나요?',volumeHint],
   sales:['삼성전자가 물건을 팔아 받는 돈은 얼마나 달라질까요?','2027년 말까지 회사 전체가 1년에 파는 금액을 생각해 보세요.'],
   g:['앞으로 10년 넘게 삼성전자가 남기는 이익은 어떻게 될까요?','오래 두고 봤을 때 물가는 한 해에 2%씩 오른다고 가정해요.'],
   r:['삼성전자에 투자한다면 1년에 최소 몇 %는 벌고 싶나요?','100만 원을 투자했을 때를 생각해 보세요. 아래 금액은 예시예요. 정하지 않아도 리포트를 저장할 수 있어요.'],
   roe:['주주가 맡긴 돈 100원으로 삼성전자가 매년 얼마를 벌 수 있을까요?',`최근 3년에는 한 해에 약 ${nf(history.roe,1)}원을 벌었어요. 세 해를 작은 순서로 놓았을 때 가운데 값이에요.`]
  }[k];
 }
 function choices(k){
  if(k==='g')return ['제자리일 것 같아요','물가보다 천천히 늘 거예요','물가만큼 늘 거예요','조금 더 빨리 늘 거예요','훨씬 더 빨리 늘 거예요'].map((label,value)=>({label,value}));
  if(k==='r')return [8,10,12].map(value=>({label:`${value}만 원 · ${value}%`,value}));
  if(k==='roe')return [...history.returns].sort((a,b)=>a-b).map((value,i)=>({
   label:['저조한 해만큼','평소만큼','잘된 해만큼'][i]+' · '+nf(value,1)+'원',value
  }));
  const sizes=S.magnitudes(f.history??[]);
  const labels=k==='price'?['많이 내려갈 것 같아요','조금 내려갈 것 같아요','비슷할 것 같아요','조금 올라갈 것 같아요','많이 올라갈 것 같아요']:
   ['많이 줄어들 것 같아요','조금 줄어들 것 같아요','비슷할 것 같아요','조금 늘어날 것 같아요','많이 늘어날 것 같아요'];
  if(!sizes)return [{label:labels[2],value:0}];
  return [-sizes.large,-sizes.small,0,sizes.small,sizes.large].map((value,i)=>({value,label:labels[i]}));
 }
 function provenance(d,k){
  const a=d.answers[k];
  if(!a)return '미응답';
  if(a.kind==='manual')return '직접 입력';
  if(a.kind==='same')return '내 판단 · 비슷함';
  if(a.kind==='proposal')return a.source;
  const why={g:'장기 물가 목표',r:'기본값 없음',roe:'최근 3년 가운데 값'}[k]||'변화 없음';
  return (a.kind==='skip'?'건너뜀':'판단 유보')+' · '+(k==='r'?why:'앱 기본값 · '+why);
 }
 function factors(d){
  const keys=d.answers.price||d.answers.volume?['price','volume']:['sales'];
  if(d.methods.includes('PER'))keys.push(...valueKeys.filter(k=>d.answers[k]&&(k!=='roe'||applied(d,'r')!=null)));
  return keys;
 }
 function summaryRows(d,keys){
  return keys.map(k=>btn('h-edit',`<span>${names[k]}<small>${esc(provenance(d,k))}</small></span><b>${amount(k,applied(d,k))}</b>${icon('pen',14)}`,k,'q-answer')).join('');
 }
 function revenueText(d){
  const {parts,annual}=S.revenuePlan(d);
  if(!parts)return '전체 매출 변화 · 연 '+p(annual);
  return `가격 ${p(parts.p)} · 판매량 ${p(parts.q)} → 매출 연 ${p(annual)}`+
   (parts.rule.includes('반씩')?' · 같은 매출 이력을 두 번 세지 않도록 큰 변화 폭을 반씩 나눴어요.':'');
 }
 function forward(d){
  if(d.edit&&d.at==='r'&&applied(d,'r')!=null&&!d.answers.roe)return 'roe';
  if(d.edit)return d.edit;
  if(d.at==='price')return d.answers.volume?'forecast':'volume';
  if(salesKeys.includes(d.at))return 'forecast';
  if((d.at==='r'||(d.at==='g'&&d.answers.r))&&applied(d,'r')==null)return 'result';
  return valueKeys.slice(valueKeys.indexOf(d.at)+1).find(k=>!d.answers[k])||'result';
 }
 function askOne(d){
  const k=d.at,a=d.answers[k],operating=salesKeys.includes(k);
  const [title,hint]=wording(k,d);
  const dest=forward(d);
  const back=d.edit||({price:'start',volume:'price',sales:'start',g:'forecast',r:'g',roe:'r'})[k];
  const nextLabel=d.edit?'변경 반영':dest==='forecast'?'실적 전망 보기':dest==='result'?'한 주의 가치 보기':'다음';
  const choicesHtml=choices(k).map(({label,value},i)=>{
   const on=a?.value===value&&['proposal','same'].includes(a.kind);
   return `<button class="q-choice" type="button" data-action="ss" data-ss="h-pick" data-value="${i}" aria-pressed="${on}">${label}</button>`;
  }).join('');
  const directLabel=k==='roe'?'100원으로 버는 돈 (원)':k==='r'?'한 해에 벌고 싶은 비율 (%)':'한 해 변화 (%)';
  const explanation=operating?'가격과 수량을 따로 확인하기 어려워, 2021~2025년 삼성전자 매출이 변한 폭을 참고했어요. 방향은 내 답을 따르고, 두 제안의 방향이 같으면 더 큰 폭을 반씩 나눠요. 직접 정한 값은 그대로 써요.':'';
  return `<div class="q-step">${operating?(k==='sales'?'전체 매출':k==='price'?'물건 가격 · 1 / 2':'판매량 · 2 / 2'):'한 주의 가치 · '+(valueKeys.indexOf(k)+1)+' / 3'}</div>
   ${heading(title)}<p class="q-help">${hint}</p>
   <div class="q-choices">${choicesHtml}</div>
   <div class="ss-tools">${btn('h-uncertain','잘 모르겠어요','unsure','q-unsure')}${btn('h-uncertain','건너뛰기','skip','q-unsure')}</div>
   ${a?`<div class="q-applied" role="status">${esc(provenance(d,k))} · ${amount(k,applied(d,k))}
    ${k==='volume'?`<small>${revenueText(d)}</small>`:''}</div>`:''}
   <details class="q-proof"><summary>직접 정할래요</summary>${form(k,input(k,directLabel,a?.kind==='manual'?a.value:null))}</details>
   ${operating?`<details class="q-proof"><summary>숫자는 어떻게 정하나요?</summary>${explanation}</details>`:''}
   <div class="q-footer">${btn('h-go','이전',back)}${a?btn('h-next',nextLabel,dest,'btn primary'):'<button class="btn primary" disabled>다음</button>'}</div>`;
 }
 function statusText(v){
  if(v.won!==null)return nf(v.won)+'원';
  if(v.method==='directPER')return '이익의 몇 배로 볼지 정해 주세요.';
  const {r,g,roe}=v.assumptions;
  if(r==null)return '매년 최소 얼마를 벌고 싶은지 정하면 계산할 수 있어요.';
  if(g==null||roe==null)return '남은 질문에 답하면 한 주의 가치를 계산할 수 있어요.';
  if(r-g<2-1e-10)return '벌고 싶은 비율이 이익이 늘어나는 속도보다 2%p 이상 높아야 계산할 수 있어요.';
  return '100원으로 버는 돈이 양수이고, 이익이 늘어나는 비율보다 높아야 계산할 수 있어요.';
 }
 function worth(d,x,results){
  const can=x.eps>0;
  return `<h2>삼성전자 한 주는 얼마일까요?</h2>
   ${!can?'<p class="q-help">평소 한 주에 돌아오는 이익이 0원보다 커야 계산할 수 있어요.</p>':''}
   ${results.map(v=>`<div class="ss-val">${line(v.method==='PER'?'내 답으로 본 가치':'내가 정한 배수로 본 가치',statusText(v))}
    ${v.won!==null?`<p>한 주가 버는 돈 ${nf(x.eps,2)}원 × ${nf(v.multiple,2)}배</p>`:''}
    ${v.low!=null?`<small>이익이 늘어나는 속도와 원하는 수익을 각각 1%p씩 바꾸면 ${nf(v.low)}~${nf(v.high)}원이에요.</small>`:''}</div>`).join('')}
   ${can?`<p class="q-help">반도체 경기에 따라 이익이 크게 달라져요. 평소처럼 벌면 한 주에 ${nf(x.eps,2)}원이 돌아온다고 봤어요. 평소 이익률을 쓰기 때문에 이번 비용만 바꿔도 이 값은 그대로예요.</p>
   ${summaryRows(d,valueKeys.filter(k=>d.answers[k]&&(k!=='roe'||applied(d,'r')!=null)))}
   ${!d.methods.includes('PER')||!d.answers.g||!d.answers.r||applied(d,'r')!=null&&!d.answers.roe?btn('h-value','질문으로 한 주의 가치 알아보기','','btn primary'):''}
   <details class="q-proof"><summary>이익의 몇 배인지 직접 정하기</summary>${form('directPER',input('per','한 주가 버는 돈의 몇 배로 볼까요?',d.answers.per?.value))}</details>`:''}
   ${!x.hold?`<details class="q-proof"><summary>한 주에 돌아오는 돈의 근거와 가정 바꾸기</summary>
    <p>2026년 1~3분기 공시 기본 EPS ${nf(f.basic)}원 · 희석 EPS ${nf(f.diluted)}원. 전망 희석 EPS는 미래 희석 자료가 필요해요.</p>
    <p>최근 5년 영업이익률 중앙값 ${p(100*f.normal)}, 2023~25년 지배주주 이익/영업이익 중앙값 ${p(100*f.normalNetConversion)}를 사용해요.</p>
    <p>보통주 귀속률 ${p(x.commonRatio)} · 가중평균 유통 보통주 ${nf(x.shares)}주. 비워 두면 공시 기준으로 돌아가요.</p>
    ${form('eps',input('commonRatio','보통주 귀속률 (%)',d.horizon.commonRatio)+input('shares','가중평균 유통 보통주 (주)',d.horizon.shares))}${sourceLinks()}</details>`:''}
   <details class="q-proof"><summary>계산 방법과 보류한 평가</summary><p>${heldBps} 이론 PER은 (1 − 장기 성장률 ÷ 평소 ROE) ÷ (요구수익률 − 장기 성장률)로 구해요.</p></details>`;
 }

 function body(d,snap){
  if(snap)return showReport(d,null,snap);
  if(d.at==='start')return heading('삼성전자는 어떻게 돈을 버나요?')+
   `<div class="ss-intro">${composition()}
    ${btn('h-go','간단 분석 시작','price','btn primary')}
    ${btn('h-go','전체 매출을 한 번에 정할래요','sales','link')}
    <details class="q-proof"><summary>공시 기준과 출처</summary>
     <p>${esc(basisText())}</p>
     <p>사업부별 비중은 내부거래 조정 전 네 부문의 합계를 기준으로 계산해요. 매출 100원 구조는 전망에 쓰는 최근 네 분기 연결 실적 기준이에요.</p>
     ${sourceLinks()}</details></div>`;
  if(salesKeys.includes(d.at)||valueKeys.includes(d.at))return askOne(d);
  const x=S.calculateHorizon(f,d);
  if(d.at==='report')return showReport(d,x);
  const result=d.at==='result';
  const answers=summaryRows(d,factors(d).filter(k=>salesKeys.includes(k)));
  const forecast=x.hold?`<p>${esc(x.hold)}</p>${line('확인된 누적 매출',money(f.quarterSales))}`:
   `${line('2027년 말에 예상하는 1년 매출',money(x.sales))}
    ${line('제품을 만드는 비용',money(x.cost))}${line('판매와 관리에 드는 돈',money(x.selling))}
    ${line('사업으로 남는 돈',money(x.op))}
    <p class="q-help">${revenueText(d)}. 2026년 9월 말부터 15개월 동안 이 속도로 변한다고 봤어요.</p>
    <details class="q-proof"><summary>제품을 만드는 비용 바꾸기</summary>
    <p>매출 100원 중 ${nf(x.costRate,2)}원을 만드는 데 써요. 최근 네 분기에는 ${nf(100*f.cost/f.sales,2)}원이었어요. 가격이나 제품 구성이 달라지면 이 비용도 달라질 수 있어요.</p>
    ${form('cost',input('costRate','매출 100원 중 만드는 데 드는 돈 (원)',d.horizon.costRate))}<p>비우면 공시 기준을 적용해요.</p></details>
    <details class="q-proof"><summary>앱이 계산한 비용과 기간</summary>${period}을 출발점으로 삼았어요. 판매와 관리에 드는 돈은 물가만큼 매년 ${p(S.inflation)}씩 늘린 값이에요. 연구개발비는 다시 더하지 않아요. 매출은 2027년 말 기준의 연간 수준이에요.</details>`;
  if(result)return heading('내 생각으로 본 삼성전자')+worth(d,x,valuation(d,x))+
   `<h2>실적 전망</h2>${forecast}${answers}
    <div class="q-footer">${btn('h-go','실적 전망','forecast')}${btn('h-go','리포트 보기','report','btn primary')}</div>`;
  return heading('삼성전자는 얼마나 남길까요?')+forecast+answers+
   `<div class="q-footer">${btn('h-go','리포트 보기','report',x.eps>0?'btn':'btn primary')}
    ${x.eps>0?btn('h-value','한 주의 가치 알아보기','','btn primary'):btn('h-go','계산 근거','result')}</div>`;
 }
 function view(c){
  if(!modern())return btn('h-new','새 질문으로 분석 시작','','btn soft')+L.view(c);
  return `<div class="q-shell ss ss-horizon"><div class="q-top">
   <button class="identity" data-action="search">${logo(c,40)}<span>기업 찾기</span></button>
   ${!open()&&getDraft().at!=='start'?btn('h-new','새로 시작','','link'):''}
   ${btn('h-history','저장한 분석','','link')}</div><section class="card q-card">${body(getDraft(),open())}</section></div>`;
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
  if(ss==='h-print')return window.print();
  if(ss==='h-export'){
   const text=snap?.text??sections(d,S.calculateHorizon(f,d),Date.now()).flat().join('\n');
   const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download='Finote-삼성전자.txt';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1500);return;
  }
  if(ss==='h-new')return ask('새 분석 시작','작성 중인 초안을 새 기준으로 다시 시작해요. 저장한 리포트는 보존돼요.',()=>update(fresh()));
  if(ss==='h-revise'&&snap?.inputs?.receipt===f.receipt){
   const copy=()=>update({...structuredClone(snap.draft),at:'result'});
   return current()?.at==='report'?copy():ask('저장한 가정으로 분석','작성 중인 초안을 불러온 가정으로 교체해요.',copy);
  }
  if(ss==='h-value'){
   if(!d.methods.includes('PER'))d.methods.push('PER');
   const next=valueKeys.find(k=>!d.answers[k]&&(k!=='roe'||applied(d,'r')!=null));
   return update({...d,at:next||'result'});
  }
  if(ss==='h-edit'){
   d.edit=d.at;
   return update({...d,at:value});
  }
  if(ss==='h-go'||ss==='h-next'){
   if(salesKeys.includes(value)&&d.horizon.receipt!==f.receipt)return ask('공시 기준 변경','새 공시 기준으로 다시 정해 주세요.',()=>update({...fresh(),at:value}));
   if(ss==='h-next'&&d.at==='volume'&&!d.answers.price)return update({...d,at:'price'});
   if(ss==='h-next'&&d.at==='r'&&applied(d,'r')==null&&!d.edit)return update({...d,at:'result'});
   delete d.edit;
   return update({...d,at:value});
  }
  if(ss==='h-pick'){
   const k=d.at,choice=choices(k)[Number(value)];
   if(!choice)return;
   const same=salesKeys.includes(k)&&choice.value===0;
   const source=salesKeys.includes(k)?'앱 제안 선택 · '+choice.label:'내 선택 · '+choice.label;
   recordAnswer(d,k,answer(same?'same':'proposal',choice.value,source));
  }
  if(ss==='h-uncertain')recordAnswer(d,d.at,answer(value,null,value==='skip'?'건너뜀':'판단 유보'));
  if(ss==='h-save'){
   const result=S.calculateHorizon(f,d),time=Date.now(),blocks=sections(d,result,time);
   const record={version:V,time,draft:d,result:{...result,valuation:valuation(d,result)},inputs:f,sources:filing,
    research:researchModel(d,result,time,blocks),sections:blocks,text:blocks.flat().join('\n')};
   return update(d,0,[record,...saved()],'리포트를 저장했어요.');
  }
  update(d);
 }
 function recordAnswer(d,k,a){
  if(k==='sales'){
   delete d.answers.price;
   delete d.answers.volume;
  }else if(k==='price'||k==='volume')delete d.answers.sales;
  d.answers[k]=a;
 }
 function submit(form){
  const d=structuredClone(getDraft()),kind=form.dataset.kind;
  const read=k=>{const field=form.elements[k];return !field.validity.valid?NaN:field.value===''?null:Number(field.value)};
  const error=()=>{form.querySelector('[role=alert]').textContent='입력 값과 범위를 확인해 주세요.'};
  if(salesKeys.includes(kind)||valueKeys.includes(kind)){
   const n=read(kind);
   if(!S.inputOK(kind,n))return error();
   recordAnswer(d,kind,answer('manual',n,'사용자 직접 입력'));
  }else if(kind==='cost'||kind==='eps'){
   for(const k of kind==='cost'?['costRate']:['commonRatio','shares']){
    const n=read(k);
    if(n!==null&&(!Number.isFinite(n)||(k==='shares'?(!Number.isSafeInteger(n)||n<=0):n<0||n>100)))return error();
    d.horizon[k]=n;
   }
  }else{
   const multiple=read('per');
   if(multiple===null){
    delete d.answers.per;
    d.methods=d.methods.filter(m=>m!=='directPER');
   }else{
    if(!S.inputOK('per',multiple))return error();
    d.answers.per=answer('manual',multiple,'사용자 직접 입력');
    if(!d.methods.includes('directPER'))d.methods.push('directPER');
   }
  }
  update(d);
 }
 return {view,action,submit,modern,composition,links:L.links,manual:L.manual,pair:L.pair};
})();
