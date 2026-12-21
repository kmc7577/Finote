'use strict';
const FinoteBusinessView=(()=>{
 const B=FinoteBusiness;
 // A saved draft from the previous PR iteration must keep its own totals,
 // answer IDs and cursor. Never reinterpret a total as one of its factors.
 const context=c=>{
  const draft=state.business?.[c.id];
  return B.select(B.prepare(c,!!draft&&![2,3,4,5].includes(draft.revision),draft?.revision),draft?.method);
 };
 const particle=s=>(s.charCodeAt(s.length-1)-44032)%28?'은':'는';
 const dates=h=>h.kind==='ttm'?'최근 1년':h.row[0]+'년';
 const num=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:d}):'미확인';
 const basis=(c,h)=>c.code==='330590'?'2025년 7~12월 반기':period(h);
 const won=n=>Number.isFinite(n)?num(n,0)+'원':'산정 보류';
 const cash=n=>Number.isFinite(n)?num(n)+'억 원':'미확인';
 const period=h=>h.kind==='ttm'?'최근 1년('+h.end+'까지)':h.row[0]+'년';
 const names=q=>q.variable==='valuation'?B.valueNames:B.names;
 const pct=n=>num(100*n,4)+'%';
 const answer=(q,a)=>{
  const i=B.directions.indexOf(a);
  if(i<0||i>4)return i<0?'미응답':names(q)[i]+' · 답하지 않음';
  return names(q)[i]+' · '+(q.variable==='valuation'?'업종 배수 × '+num(1+a*.1):num(a*5)+'%');
 };
 const result=(ctx,x)=>ctx.kind?won(x.value):cash(x.op??x.sales);
 function lossNote(ctx,x){
  return x.margin<0&&ctx.plan.group.length&&!x.steps.some(s=>s.loan||s.market)?
   '기준 실적은 영업적자예요. 매출에서 손실이 차지하는 비율을 그대로 두면 더 많이 팔수록 손실도 커져요.':'';
 }
 function why(ctx,x){
  if(ctx.plan.hold&&!ctx.kind)return ctx.plan.hold;
  if(ctx.c.code==='323410')return '은행에 맞는 업종 배수가 없어 대출과 이익의 변화까지만 비교해요.';
  if(!ctx.kind){
   if(!ctx.refs.PER&&!ctx.refs.PBR)return '대응 업종에서 최근 12개월 모두 양수인 이익 배수나 순자산 배수가 필요해요.';
   const b=ctx.p.base;
   if(!b.dateKnown)return '연결할 공시의 결산일과 실적 기간이 맞는지 먼저 확인해야 해요.';
   if(!Number.isFinite(x.x.ni))return '기준 실적만으로 순이익을 추정하기 어려워요. 영업 외 손익과 세금이 얼마나 이어질지 확인해야 해요.';
   if(!Number.isFinite(x.x.parentNI))return '순이익 중 이 회사 주주에게 돌아갈 몫을 확인해야 해요.';
   if(!b.units&&!b.book&&!Number.isFinite(x.metrics.PER))return '같은 결산일의 유통 주식 수나 이익을 나눌 평균 주식 수가 필요해요.';
   if(!b.book&&!(x.metrics.PER>0&&ctx.refs.PER))return '이익 기준으로 계산할 수 없어 같은 기간의 주주 몫 순자산과 주식 수를 확인해야 해요.';
   if(!(x.metrics.PER>0)&&!(x.metrics.PBR>0))return '기준 가정에서 한 주당 이익과 순자산 중 양수로 확인된 값이 없어 비교를 보류해요.';
   return '같은 기준에서 양수인 주당이익 또는 주당순자산과 그 지표에 맞는 업종 배수가 필요해요.';
  }
  if(!Number.isFinite(x.value))return '이 가정에서는 '+(ctx.kind==='PER'?'주당이익':'주당순자산')+'이 양수이고 배수가 유효해야 계산할 수 있어요.';
  return '';
 }
 function historyRows(c){
  return c.rows.slice(-3).map(r=>r[0]+'년 · '+(c.code==='323410'||c.code==='330590'?'영업수익 ':'매출 ')+cash(r[1])+' · 영업이익 '+cash(r[2]));
 }
 function comparison(base,x){
  const diff=Math.round(x.value)-Math.round(base.value);
  return '같은 평가법으로 답을 반영하기 전 '+won(base.value)+' → 반영 후 '+won(x.value)+
   (Number.isFinite(x.value)&&Number.isFinite(base.value)?' ('+(diff>0?'+':'')+won(diff)+')':'');
 }
 function report(ctx,a){
  const {c,plan,h,kind}=ctx,x=B.compute(ctx,a),base=B.compute(ctx,{}),book=x.x.book;
  const loan=c.code==='323410',title=loan||ctx.p.base.financial||ctx.p.base.reit?'영업수익':'매출';
  const changes=plan.questions.map(q=>{
   const v=a[q.id],label=q.topic+' · '+q.label+' — '+answer(q,v);
   if(!Number.isFinite(v))return label;
   const instead=v===0?1:0,y=B.compute(ctx,{...a,[q.id]:instead});
   return label+'. 다른 답은 두고 ‘'+answer(q,instead)+'’ 선택 시 '+(kind?'한 주 가치 ':x.op==null?'매출 ':'영업이익 ')+result(ctx,x)+' → '+result(ctx,y);
  });
  const assumption=loan?['조달비용은 대출 이자수익이 전체 이자수익에서 차지하는 몫으로 배분한 추정이에요. 대출 관련 순이자 변동 = 대출 이자 변동 × (1 − 11,382.16 ÷ 24,568.60).',
   '판관비율 5,174.78 ÷ 14,106.63 유지. 대손비용은 대출 잔액에 비례한다고 가정했어요.']:
   ['가격은 할인과 환율을 포함한 원화 기준이에요. 매출 변화에 따라 원가와 판매관리비의 매출 대비 비율을 유지해요.'+
    (x.margin===null?' 영업이익률은 미확인입니다.':' 기준 영업이익률 '+pct(x.margin)+'.')];
  if(lossNote(ctx,x))assumption.push(lossNote(ctx,x));
  if(plan.group.length===2&&plan.group.every(g=>g.kind==='car')){
   const key=plan.questions[0].id;
   const delta=B.compute(ctx,{[key]:1}).sales-h.row[1];
   assumption.push('다른 답이 그대로일 때 승용차 대수가 5% 늘면 매출이 '+cash(delta)+' 늘어요. 연결 실적에서 승용차 비중이 추정의 절반이면 증가액도 '+cash(delta/2)+'으로 줄어요.');
  }
  if(x.margin!==null&&x.priceChange!==0)assumption.push((x.steps.some(s=>s.market)?'메모리 시세 변화는 같은 양을 만드는 비용이 같다고 봐요. ':'')+'가격 변화에 전부 기존 이익률을 쓰면 '+cash(x.sales*x.margin)+', 같은 양의 비용을 고정하면 '+cash(x.sales*x.margin+x.priceChange*(1-x.margin))+'의 영업이익이에요.');
  if(plan.hold&&plan.group.length===0){
   assumption.length=0;
   assumption.push('실적 전망을 조정하지 않았어요. '+plan.hold);
  }
  const valuation=[];
  if(kind){
   const per=kind==='PER';
   valuation.push(per?'한 주가 벌 이익을 비교해요. 업황에 따라 한 해 이익이 달라질 수 있어요.':'이익이 불안정하거나 양수인 이익 배수를 구하기 어려울 때 순자산과 비교해요. 자산을 팔 때 받을 가격과 다를 수 있어요.');
   if(per&&Number.isFinite(x.x.commonNI)&&ctx.p.base.weightedCommon)valuation.push('예상 보통주 이익 '+cash(x.x.commonNI)+' ÷ '+num(ctx.p.base.weightedCommon,0)+'주');
   if(per&&ctx.p.base.equivalentEPS)valuation.push('지배주주 이익 '+cash(x.x.parentNI)+' ÷ 환산 '+num(ctx.p.base.units,0)+'주');
   if(per&&ctx.p.base.sameEpsWindow&&!ctx.p.base.equivalentEPS&&!x.x.commonNI)valuation.push('기준 EPS '+num(ctx.p.base.actualEPS)+'원 × 예상 지배주주 이익 ÷ 기준 지배주주 이익 '+cash(ctx.p.base.parentNI));
   if(per)valuation.push(x.x.sharesRule||'이익 배분과 주식 수 가정을 유지해요.');
   if(!per&&x.x.config.dividendUnknown&&book){
    const none=FinoteProjection.derive(ctx.p.base,x.scenario,{payout:{choice:'manual',value:0}});
    if(none.book)valuation.push('배당이 없다고 가정하면 같은 배수에서 한 주 가치 '+won(none.book.bps*x.multiple)+'.');
   }
   if(!per&&book)valuation.push(x.x.bookRule,x.x.payoutRule,ctx.p.base.shareNote||'기말 주식 수 유지',
    '증자·자사주 등은 별도로 예상하기 어려워 제외한 비교예요. 실제 자본 거래가 있으면 달라져요.','목표 연도 전에는 기준 이익을 유지해요. 기초 '+cash(book.actualBps*book.endingShares/1e8)+' + 누적 이익 '+cash(book.additions)+' − 배당 '+cash(book.dividends)+'을 '+num(book.endingShares,0)+'주로 나눠요.');
   valuation.push('통계 업종은 회사의 산업분류 코드로 나루가 연결한 비교 대상이에요. 거래소가 이 회사를 포함한 업종과 다를 수 있어요.',
    '과거 업종 배수를 미래 실적에 적용한 비교예요. 월별 배수 역수의 평균을 다시 뒤집어 극단적인 달의 영향을 줄여요.',
    '가치 눈금은 업종 평균의 0.8~1.2배예요. 2025년 11월~2026년 10월 업종별 평균 이탈 폭의 중앙값(순자산 기준 13%, 이익 기준 26%)을 참고한 비교 범위예요.',
    x.ref.market+' '+x.ref.sector+' '+x.ref.periodLabel+' '+kind+' '+num(x.ref.multiple,6)+'배 × '+num(x.scale)+' = '+num(x.multiple,6)+'배',
    (per?'예상 주당이익':'예상 주당순자산')+' '+num(x.metrics[kind],4)+'원 × '+num(x.multiple,6)+'배 → '+won(x.value),
    '모든 판단을 유지했다면 '+won(base.value)+'. 중간 계산은 반올림하지 않아요.');
  }
  if(x.x.netParts?.basis==='held-tax')assumption.push('영업 외 손익 '+cash(x.x.config.nonop)+' 유지, 흑자일 때 실효세율 '+num(x.x.config.taxRate,4)+'% 적용.');
  if(Number.isFinite(x.x.config.netDifference))assumption.push('영업이익과 순이익의 차이 '+cash(x.x.config.netDifference)+' 유지.');
  const links=[...plan.links,...x.x.links,...(x.ref?[{text:'KOSIS 한국거래소 · '+x.ref.periodLabel,url:x.ref.url}]:[])];
  return {company:c.name,method:'간단분석 · '+(kind||'실적 검토'),date:basis(c,h)+' → '+h.target.slice(0,4)+'년',
   headline:kind&&x.value!=null?'예상 한 주 가치 '+won(x.value):'한 주 가치 산정 보류',
   sections:[
    {title:'기업·작성 기준',rows:[c.code==='330590'?'반기 금액을 연간 실적으로 환산하지 않았어요.':FinoteForecastHorizon.reason(h),...plan.group.map(g=>g.formula?g.name+' 가정 · '+g.formula+'. '+g.assumption:g.name+' 가정 · '+g.customer+' 기준, '+g.frequency+', '+g.pricing),...plan.notes,plan.hold].filter(Boolean)},
    {title:'대입한 자료와 가정',rows:changes.length?changes:['독립적으로 답할 수 있는 문항을 확인하지 못했어요.']},
    {title:'핵심 전망',rows:[
     ...(kind?[comparison(base,x)]:[]),
     ...plan.group.filter(g=>g.pattern).map(g=>g.formula+' 순서로 기준 금액에 적용한 배율은 '+g.ids.map(id=>{
      const choice=a['0-'+id];
      return Number.isFinite(choice)?num(1+.05*choice,2):'1(미응답)';
     }).join(' × ')+'예요.'),
     ...x.steps.map(s=>s.name+' · '+(s.loan?'대출 이자':pct(s.weight))+' 기준 '+cash(s.amount)+' × ('+num(s.volume,6)+' × '+num(s.price,6)+' − 1) = '+cash(s.delta)),
     title+' '+cash(h.row[1])+(plan.group.length?' → '+cash(x.sales):' (기준 공시)'),
     '영업이익 '+cash(h.row[2])+(plan.group.length?' → '+cash(x.op):' (기준 공시)'),
     (plan.group.length||kind)?'예상 순이익 '+cash(x.x.ni)+' · 지배주주 몫 '+cash(x.x.parentNI):'',...assumption,(plan.group.length||kind)?x.x.netRule:'',...(ctx.p.base.cautions||[])].filter(Boolean)},
    {title:'계산 과정',rows:[...valuation,why(ctx,x)].filter(Boolean)},
    {title:'다음에 확인할 사항',rows:['다음 공시의 매출과 이익률이 가정과 얼마나 다른지 비교해 보세요. 실적은 조금 5%, 많이 10%를 한 번 적용해요. 100에서 5와 10의 차이를 읽기 쉽게 정한 나루 눈금이에요. 주가 예측이 아니에요.',
     '모름과 건너뛰기는 미결이에요. 그 요인은 조정하지 않고 비교하며 업종 배수는 그대로 둬요.']},
    ...(ctx.p.base.reit||c.code==='330590'?[]:[{title:'공시 실적',rows:historyRows(c)}]),
    {title:'공시·통계·평가 방법 출처',rows:[...new Map(links.filter(t=>t.url).map(t=>[t.url,t])).values()]}]};
 }
 function wording(q,ctx){
  const yr=ctx.h.target.slice(0,4),val=q.variable==='valuation';
  if(q.comparison)return yr+'년에 '+q.comparison;
  if(q.subject)return yr+'년에 '+q.subject+particle(q.subject)+' '+dates(ctx.h)+'보다 어떻게 달라질까요?';
  return val?(q.id==='V1'?yr+'년에 같은 업종의 다른 회사와 비교해 얼마나 꾸준히 벌 수 있을까요?':yr+'년에 같은 업종의 다른 회사와 비교해 가진 자산으로 돈을 버는 힘은 어떨까요?'):
    yr+'년에 '+(q.variable==='buyers'?q.topic+((q.topic.charCodeAt(q.topic.length-1)-44032)%28?'을 ':'를 '):'')+q.label+particle(q.label)+' '+dates(ctx.h)+'보다 어떻게 달라질까요?';
 }
 function view(c){
  const ctx=context(c),qs=ctx.plan.questions,d=state.business?.[c.id]||{},a=d.answers||{};
  const i=Math.min(d.at||0,qs.length),q=qs[i],x=B.compute(ctx,a);
  const btn=(key,n,t,cl='soft',active=false)=>'<button class="btn '+cl+'" data-action="business" data-op="'+key+'" data-i="'+n+'"'+(active?' aria-pressed="true"':'')+'>'+esc(t)+'</button>';
  const yr=ctx.h.target.slice(0,4);
  let body='';
  if(q){
   const val=q.variable==='valuation';
   const prompt=wording(q,ctx);
   const scale=val?['×0.8','×0.9','×1','×1.1','×1.2']:['−10%','−5%','0%','+5%','+10%'];
   body=(val&&d.edit&&ctx.methods.length>1?'<div class="biz-method">'+ctx.methods.map(k=>btn('method',ctx.methods.indexOf(k),k==='PBR'?'가진 재산 기준':'이익 기준',ctx.kind===k?'primary':'soft',ctx.kind===k)).join(' ')+'</div>':'')+'<div class="biz-track"><span style="width:'+100*(i+1)/qs.length+'%"></span></div>'+
     '<p class="q-step">'+(i+1)+' / '+qs.length+' · '+esc(q.topic)+'</p>'+
     (q.scene?'<p>'+esc(q.scene)+'</p>':'')+
     '<h2 id="biz-ask">'+esc(prompt)+'</h2>'+
     '<p>'+esc(q.hint)+'</p>'+(q.scope?'<p>'+esc(q.scope)+'</p>':'')+
     '<p class="caption">'+(val?x.ref.sector+' 업종의 12개월 평균 '+ctx.kind+' '+num(x.ref.multiple)+'배에 한 번 곱해요.':'나루 눈금 · 목표 연도까지 한 번만 적용해요.')+'</p>'+
     '<div class="biz-options" role="group" aria-labelledby="biz-ask">'+names(q).map((t,j)=>btn('choose',j,t+(scale[j]?'  '+scale[j]:''),a[q.id]===B.directions[j]?'primary':'soft',a[q.id]===B.directions[j])).join('')+'</div>'+
     (i&&!d.edit?btn('move',i-1,'이전 질문'):'')+
     '<details class="naru-help"><summary>판단이 어려울 때 · 지난 실적 보기</summary><p>지난 실적은 회사 전체의 기록이에요. 이 제품의 변화와 다를 수 있어요. 판단하기 어려우면 잘 모르겠어요를 골라도 돼요.</p>'+
     historyRows(c).map(t=>'<p>'+esc(t)+'</p>').join('')+'</details>';
  }else{
   const base=B.compute(ctx,{});
   body='<div class="naru-result"><p>'+yr+'년 예상 한 주 가치</p><strong>'+won(x.value)+'</strong>'+
    '<p>'+esc(comparison(base,x))+'</p><small>기준 실적과 업종 배수에 내 가정을 반영한 계산값이에요.</small>'+
    (d.change?'<p>직전 결과와 비교 · '+esc(d.change)+'</p>':'')+'</div>'+
    '<div class="biz-metrics"><div>예상 '+(c.code==='323410'?'영업수익':'매출')+'<b>'+cash(x.sales)+'</b></div><div>예상 영업이익<b>'+cash(x.op)+'</b></div></div>'+
    '<p>'+esc(why(ctx,x))+'</p><div class="biz-options">'+btn('save',0,'리포트 저장','primary')+
    (qs.length?btn('move',0,'처음부터 다시 답하기'):'')+'</div>'+
    '<details class="naru-help" open><summary>내 답 수정하기</summary>'+
    (ctx.methods.length>1?'<p class="caption">마지막 질문에서 평가법도 바꿀 수 있어요.</p>':'')+
    qs.map((z,j)=>btn('edit',j,(j+1)+'. '+z.topic+' · '+z.label+' — '+answer(z,a[z.id]))).join('')+'</details>'+
    '<div id="business-report"></div>'+
    (typeof NaruFeedback!=='undefined'?NaruFeedback.form(c,qs):'');
  }
  const status=ctx.plan.hold||'';
  const reason=q?.variable==='valuation'&&!q.comparison?(ctx.kind==='PBR'?'보유 자산을 바탕으로 한 주의 가치를 비교해요.':'회사가 한 주당 벌 수 있는 돈으로 비교해요.'):'';
  const first=ctx.plan.group[0];
  const intro=first?.pattern?first.name+' · '+first.modelLabel+'. '+first.assumption:
   first?.kind==='car'&&ctx.plan.group.length===2?'승용차와 레저용 차의 판매 대수와 가격을 따로 볼게요. 본사 매출에서 차종별 비중을 추정했어요.':
   first?.kind==='otc'?'약국에서 찾는 두 제품을 따로 볼게요. 회사가 받는 가격은 그대로 두어요.':
   c.code==='323410'?'돈을 빌려주고 이자를 받아요. 금리는 유지해요.':
   first?.kind==='general'?'확인된 대표 상품이 없어, 회사 전체가 판 양과 가격으로 나눠 볼게요.':
   first?.kind==='game'?'게임 이용자 수와 이용자 한 명이 쓰는 돈에 따라 매출이 바뀌어요.':
   first?.kind==='supply'?first.name+' 등을 고객에게 납품한다고 보고 수량과 가격을 나눠 볼게요.':
   ctx.plan.group.map(z=>z.name).join(', ')+'에서 생기는 매출을 살펴볼게요.';
  return '<section class="card biz"><div class="row"><h1>'+esc(c.name)+'</h1><button class="link" data-action="search">기업 변경</button></div>'+
   (q&&i===0&&!status?'<p>'+esc((first?.source?'거래소 주요제품을 바탕으로 추정했어요. '+(first.weight<1?'전체 매출 중 '+num(first.weight*100)+'%에만 적용해요. ':''):'')+intro)+'</p>':'')+
   (q&&q.variable!=='valuation'&&lossNote(ctx,x)?'<p class="caption">'+esc(lossNote(ctx,x))+'</p>':'')+
   (reason?'<p>'+esc(reason)+'</p>':'')+
   (status?'<p>'+esc(status)+'</p>':'')+
   '<p class="caption">'+esc(basis(c,ctx.h))+' → '+yr+'년 · '+(ctx.plan.group.length===1&&ctx.plan.group[0].weight===1&&c.code!=='323410'?'회사 전체에 적용':'해당 항목에만 적용')+'</p>'+
   body+'</section>';
 }
 function paint(c){
  const node=document.getElementById('business-report');
  if(node)FinoteValuationJourney.renderReportText(node,report(context(c),state.business?.[c.id]?.answers||{}));
 }
 function action(c,el){
  const {op}=el.dataset,j=Number(el.dataset.i);
  const ctx=context(c),qs=ctx.plan.questions,old=state.business,d=old?.[c.id]||{at:0,answers:{}};
  if(op==='save')return saveVisualization(c,report(ctx,d.answers),'text');
  const next={at:j,edit:op==='edit'||(op==='method'&&!!d.edit),answers:{...d.answers},method:ctx.kind,revision:old?.[c.id]?(d.revision||1):ctx.revision};
  if(op==='method'){
   if(!d.edit||!ctx.methods[j])return;
   next.method=ctx.methods[j];next.at=qs.length-1;
   next.methodChanged=d.methodChanged||next.method!==ctx.kind;
   if(next.method!==ctx.kind){delete next.answers.V1;delete next.answers.V2;}
  }
  if(op==='choose'){
   if(!qs[d.at]||!Object.hasOwn(B.directions,j))return;
   const before=B.compute(ctx,next.answers);
   next.answers[qs[d.at].id]=B.directions[j];next.at=d.edit?qs.length:d.at+1;
   const after=B.compute(ctx,next.answers);
   if(d.edit&&!d.methodChanged&&(before.value!==after.value||before.op!==after.op||before.sales!==after.sales)){
    next.change=(ctx.kind?'한 주 가치 ':after.op==null?'매출 ':'영업이익 ')+result(ctx,before)+' → '+result(ctx,after);
   }
  }
  state.business={...old,[c.id]:next};
  if(!save()){state.business=old;return;}
  render();window.scrollTo(0,0);
  const heading=main.querySelector('#biz-ask,.naru-result');
  if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
 }
 return {view,paint,action,report,context};
})();
