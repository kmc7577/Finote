'use strict';
// Adapter for the actual app's two company routes; no separate projection assumptions per method.
function currentProjection(c,override=null){
 const P=FinoteProjection,F=FinoteCorporateFacts,A=F.source(c),startingBook=FinoteBookValue.resolve(c),money=F.toEok;
 const refs=[];
 const base={book:startingBook,verifiedEndingCommon:startingBook?.type==='verified'?startingBook.common:null,
  singleClass:startingBook?.type==='verified',links:refs,financial:FinoteForecastHorizon.financial(c)};
 let d,h,r;
 if(c.id==='ss'){
  d=override?.d??state.samsung?.draft;
  if(!d?.horizon||!d.answers?.sales)return null;
  const S=SamsungSimple,data=FinoteLatestData.companies.ss,b=S.baseline(c,data),x=override?.r??S.calculateHorizon(b,d);
  if(x.hold||!Number.isFinite(x.sales)||!b.end)return null;
  const a=data.annual,q=data.latest;
  const same=[a?.cum?.net,q?.prevCum?.net,q?.cum?.net].every(Number.isFinite);
  h={target:b.target,end:b.end,months:b.months,dateKnown:true,kind:'ttm',scope:q.fs,receipts:[q.rcept,a.rcept]};
  r={sales:x.sales,op:x.op,growth:x.annual,target:b.target,months:b.months};
  const actualNet=same?a.cum.net-q.prevCum.net+q.cum.net:null;
  const recentParent=S.filing.eps.parent/100,recentNet=q?.cum?.net;
  // The official annual and interim statements use KRW millions. Form a comparable rolling year.
  const roll=(full,prior,current)=>(full-prior+current)/100;
  const equityEvent={date:'2026-11-27',amount:30003024457217/1e8,commonDps:4601};
  Object.assign(base,{sales:b.sales,op:b.op,net:actualNet,end:b.end,dateKnown:true,sameEpsWindow:false,
   pretax:roll(49481471,28453268,251800461),tax:roll(4274666,2888208,57814590),
   parentRatio:recentNet>0?recentParent/recentNet:null,ordinaryRatio:x.commonRatio/100,weightedCommon:x.shares,
   da:roll(43605740+3320852,32248891+2445669,35482069+2654854),
   capexPpe:roll(47522179,37640726,58153127),capexIntangible:roll(4630970,3420768,2474519),
   nwc:(106097351+71995171-16647408)/100,
   knownCommonDps:1446,regularPayoutStartsAfterMonths:3,confirmedDividends:[equityEvent],
   annualParentDividend:98000,dividendBaseParentNI:442609.56,
   dividendLabel:'2024~2026년 공시의 연간 정규 배당 총액 9.8조 원을 2027년 이후에 유지하는 비교 가정이에요. 차기 정책으로 발표된 값은 아니에요.'});
  refs.push({text:'삼성전자 2026년 3분기 연결 공시 · 지배주주·보통주 이익 배분과 기본 EPS 주식 수',url:S.filing.quarter+'#page=61'},
   {text:'삼성전자 2026년 3분기 연결 공시 · 세전이익·세금·운전자금과 투자',url:S.filing.quarter+'#page=8'},
   {text:'삼성전자 2025년 연결 사업보고서 · 세전이익·세금과 최근 네 분기 비교',url:S.filing.annual+'#page=50'},
   {text:'삼성전자 2026년 10월 배당 결정 · 11월 27일 지급 예정, 총 30.003조 원 및 보통주 4,601원/주',url:'https://www.samsung.com/sec/ir/reports-disclosures/public-disclosure/4083/'},
   {text:'삼성전자 주주환원 · 2024년 보통주 실제 배당 1,446원, 2025년 추가 배당과 구분',url:'https://www.samsung.com/sec/ir/stock-information/shareholder-return/'},
   {text:'삼성전자 2025년 결산배당 결정 · 정규 연간 총액 9.8조 원과 결산 추가 배당 1.3조 원',url:'https://www.samsung.com/sec/ir/reports-disclosures/public-disclosure/3711/'});
 }else{
  d=override?.d??FinoteQuestions.draft(c,state.questions?.[c.id]);const m=override?.m??FinoteQuestions.model(c,d);
  h=m.horizon;if(!h||m.pending)return null;
  const y=override?.r??FinoteQuestions.forecast(c,m);if(!y||!Number.isFinite(y.sales))return null;
  r={...y,growth:m.focus==='net'?0:m.sales.rate,months:h.months,target:h.target};
  const exact=F.onHorizon(c,h), real=Number.isFinite, clean=h.kind==='annual'&&h.dateKnown&&!!exact;
  Object.assign(base,{sales:h.row[1],op:h.row[2],net:h.row[3],end:h.end,dateKnown:h.dateKnown,
    parentNI:money(exact?.parentNI),pretax:money(exact?.pretax),tax:money(exact?.tax),
    weightedCommon:exact?.weightedCommon??null,actualEPS:c.eps,sameEpsWindow:clean&&c.dart?.year===h.row[0],
    ordinaryRatio:null,
    da:money(exact?.da),capexPpe:money(exact?.capexPpe),capexIntangible:money(exact?.capexIntangible),
    nwc:[exact?.receivables,exact?.inventory,exact?.payables].every(real)?money(exact.receivables+exact.inventory-exact.payables):null});
  // A separate parent-only statement already excludes non-controlling interests,
  // without asserting the company's obligations to another class of share.
  if(exact?.scope==='OFS'&&Number.isFinite(h.row[3])){base.parentNI=h.row[3];base.parentRatio=1;}
  if(clean&&c.code==='005380'){
   // Reported EPS has its own weighted shares and share-class denominator. Do not invent the earnings split.
   base.knownCommonDps=10000;
   refs.push({text:'현대자동차 2025년 보통주 배당 발표',url:'https://www.hyundai.com/worldwide/en/company/ir/notices/view-0000000352-en-50-1-2026'});
  }
  for(const [i,k] of h.receipts.entries())refs.push({text:i?'연간 비교 공시':'전망 기준 공시',url:FinoteLatest.link(k)});
  if(m.segment)base.segment=m.segment;
  if(m.segment)refs.push({text:m.segment.name+' · 같은 기간 전체 매출과 합계가 맞는 사업 공시',url:m.segment.url});
 }
 if(!Number.isFinite(base.annualParentDividend)&&Number.isFinite(A?.dividendParent)&&F.onHorizon(c,h)){
  base.annualParentDividend=money(A.dividendParent);base.dividendBaseParentNI=money(A.parentNI);
  refs.push({text:A.periodEnd+' 지배주주 현금배당 지급액: 미래 배당 시나리오 출발값',url:A.url});
 }
 const opts=P.valid(d.forecastAnswers)?d.forecastAnswers??{}:{};
 enrichProjection(c,h,base,A,opts);
 if(base.automatic&&!base.financial&&!Number.isFinite(r.op)&&Number.isFinite(base.op)&&base.sales>0){
  r={...r,op:base.op*r.sales/base.sales};base.cautions.push('별도 원가 전망이 없어 공시 영업이익률을 유지했어요.');
 }
 if(base.reit&&opts.duration){
  const months=opts.duration.value, scale=12/months;
  base.periodConfirmed=true;
  for(const k of ['sales','op','net','pretax','tax','parentNI','annualParentDividend','dividendBaseParentNI','actualEPS'])
   if(Number.isFinite(base[k]))base[k]*=scale;
  r={...r,sales:r.sales*scale,op:Number.isFinite(r.op)?r.op*scale:null};
  base.cautions.push('선택한 '+months+'개월 실적을 12개월로 단순 환산했어요. 배당과 일회성 손익도 반복된다는 가정이에요.');
 }
 const model=P.derive(base,r,opts);
 if(model.netRule)model.links=[...model.links,{text:'재무제표 전망 방법',url:P.policy.model}];
 return {c,d,h,r,base,opts,model};
}
function scenarioDraft(c){
 return c.id==='ss'?state.samsung?.draft:FinoteQuestions.draft(c,state.questions?.[c.id]);
}
function saveScenarioDraft(c,d){
 if(c.id==='ss'){
  const previous=state.samsung;if(!previous)return false;state.samsung={...previous,draft:d};
  if(!save()){state.samsung=previous;return false;}
 }else{
  const previous=state.questions;state.questions={...previous,[c.id]:d};
  if(!save()){state.questions=previous;return false;}
 }
 return true;
}
function storeForecastAnswer(c,k,v){
 const p=currentProjection(c);if(!p)return null;
 const ans={...p.opts,[k]:v};
 return FinoteProjection.valid(ans)&&saveScenarioDraft(c,{...p.d,forecastAnswers:ans})?currentProjection(c):null;
}
function valuationControls(c,k,value){
 const d=scenarioDraft(c);
 if(!d)return null;
 if(value===undefined)return d.valuationInputs?.[k]??null;
 const next={...(d.valuationInputs??{}),[k]:value};
 return FinoteProjection.validControls(next)&&saveScenarioDraft(c,{...d,valuationInputs:next});
}
function freezeProjection(m){
 if(!m)return null;
 const values=[m.ni,m.parentNI,m.eps,m.book?.parent,m.book?.bps].map(n=>Number.isFinite(n)?n:null);
 if(values.every(n=>n===null))return null;
 return {ni:values[0],parentNI:values[1],eps:values[2],book:values[3],bps:values[4],
  assumption:[m.netRule,m.sharesRule,m.bookRule,m.payoutRule].filter(Boolean).join(' ').slice(0,1600)};
}
function projectionNetLines(x){
 const a=x?.netParts;
 if(!a)return [];
 const signedMoney=n=>(n<0?'− ':'+ ')+krw(Math.abs(n));
 if(Number.isFinite(a.tax)){
  const question=a.basis==='user-derived-tax';
  return [
   ['영업 외 합계',null,a.nonop,question?'내가 고른 순이익 수준과 기존 세율에서 역산한 영업 외 합계예요. 이자·환율 등을 따로 예측하지 않았어요.':'영업 외 합계를 기준 공시와 같은 금액으로 놓았어요.'],
   ['세전이익',null,a.pretax,'예상 영업이익 '+krw(a.op)+' '+signedMoney(a.nonop)+' = 세전이익 '+krw(a.pretax)+'.'],
   ['법인세',null,a.tax,'공시 세율 '+nf(x.config.taxRate,2)+'% 유지. 세전이익 '+krw(a.pretax)+' − 예상 법인세 '+krw(a.tax)+' = 당기순이익 '+krw(a.ni)+'.']
  ];
 }
 if(Number.isFinite(a.combined))return [['영업 외·세금 합계',null,a.combined,'예상 영업이익 '+krw(a.op)+' '+signedMoney(a.combined)+' = 당기순이익 '+krw(a.ni)+'. '+(a.basis==='user-derived-combined'?'내 답에서 역산한 전체 차이예요.':'공시의 전체 차이를 유지한다고 봤어요.')+' 세금과 다른 손익 항목은 따로 구하지 않았어요.']];
 return [];
}
function forecastHeadline(c,override=null){
 const p=currentProjection(c,override);
 if(!p)return '';
 if(p.base.reit&&!p.base.periodConfirmed)return '<p class="caption">리츠는 결산 주기가 다를 수 있어요. 평가법에서 결산 기간을 선택하면 연간 전망을 계산해요.</p>';
 const x=p.model,a=(n,f=krw)=>Number.isFinite(n)?f(n):'가정 정하기';
 const share=n=>nf(n,0)+'원/주';
 const label=x.startingBook?.type==='proxy'?'예상 주당 순자산 · 주식 수 가정':x.book?.type==='verified-scenario'?'예상 주당 순자산':'예상 주당 순자산 · 한 주당 같은 몫 가정';
 const date=new Date(x.target+'T00:00:00Z').getUTCFullYear()+'년 말';
 return `<section class="forecast-highlight" aria-label="예상 순이익과 순자산">
  <div class="forecast-kicker">${esc(date)} 전망 · ${esc(p.h.dateKnown?p.h.end+' 공시 기준':p.h.row[0]+'년 공시')}</div>
  <div class="forecast-metrics"><div><small>예상 당기순이익</small><strong data-scenario="net">${esc(a(x.ni))}</strong><span>연간 수준</span></div>
   <div><small>예상 기말 지배주주 순자산</small><strong data-scenario="book">${esc(a(x.book?.parent))}</strong><span>기준일 이후 누적 이익·배당 반영</span></div>
   ${Number.isFinite(x.eps)?`<div><small>${p.base.equivalentEPS?'주식 수 가정으로 계산한 EPS':'예상 한 주의 보통주 이익 (EPS)'}</small><strong data-scenario="eps">${esc(a(x.eps,share))}</strong><span>연간 수준</span></div>`:''}
   ${Number.isFinite(x.book?.bps)?`<div><small>${esc(label)}</small><strong data-scenario="bps">${esc(a(x.book.bps,share))}</strong><span>${esc(date)} 기말</span></div>`:''}</div>
 </section>`;
}
// A visible prompt must have a numerical route to this method. One-sided values
// are allowed when a scenario legitimately fails the method's economic validity gate.
function projectionQuestionAvailable(p,method,key){
 if(!p||key==='net'&&Number.isFinite(p.r?.netGrowth))return false;
 // Ask about dividends only when a disclosed dividend record gives the user something to judge against.
 if(key==='payout'&&!p.model?.config?.dividendRecord)return false;
 const P=FinoteProjection, fields={per:{net:'eps'},peg:{net:'growth'},rim:{net:'epsList',payout:'dpsList'},
  nav:{net:'parts',payout:'parts'},fcfe:{net:'flows',investment:'flows'},ddm:{net:'dividends',payout:'dividends'},dcf:{investment:'flows'},'reverse-dcf':{investment:'flows'},pbr:{net:'book',payout:'book'}};
 const field=fields[method]?.[key];if(!field)return false;
 const results=['less','more'].map(choice=>{
  const model=P.derive(p.base,p.r,{...p.opts,[key]:{choice}});
  return method==='pbr'?model.book?.bps??null:P.seeds(method,model,p.base).values[field]??null;
 });
 return results[0]!==results[1];
}
function projectionQuestion(host,c,key,onChange,method){
 const P=FinoteProjection,J=FinoteValuationJourney;
 const labels={net:'이자와 세금까지 낸 뒤, 매출 100원 중 최종 얼마가 남을까요?',payout:'흑자일 때 이익 100원 중 얼마를 주주에게 나눌까요?',investment:'사업에 다시 넣을 돈은 매출 100원 중 얼마일까요?'};
 if(!labels[key])return false;
 const name=c.name??'이 회사',sector=String(c.ksic??''),code=String(c.code??c.stockCode??'');
 const defaultPrompt=key==='net'&&/^6[4-6]/.test(sector)?'이자·보험금 같은 사업비용과 세금까지 빼면, 수익 100원 중 얼마가 남을까요?':labels[key];
 const business=key==='investment'&&/^(26)/.test(sector)||key==='investment'&&['005930','000660'].includes(code)?'공장과 생산설비를 늘리거나 바꾸는 데 드는 돈을 떠올려 보세요.':
  key==='investment'&&/^6[2-3]/.test(sector)?'서버·시스템처럼 서비스 운영에 다시 넣을 돈을 떠올려 보세요.':'';
 const label=k=>k==='payout'?'%':'원';
 const format=(n,k)=>Number.isFinite(n)?J.n(n,2)+label(k):'미정';
 function paint(p,focus){
  if(!p)return;
  const x=p.model, opt=p.opts[key]?.choice??'unsure';
  const key0={net:'netChoices',payout:'payoutChoices',investment:'investmentChoices'}[key],def=x.config[{net:'netDefault',payout:'payoutDefault',investment:'investmentDefault'}[key]];
  const cash=key==='payout'&&x.config.cashBasis;
  const prompt=cash?'한 해 배당 총액은 어떻게 달라질까요?':defaultPrompt;
  const purpose=key!=='payout'?'':method==='ddm'?'앞으로 한 주당 받을 배당을 지금 가치로 계산해요. ':
   '배당으로 더 나누면 회사에 남는 이익이 줄어요. 이 금액으로 앞으로의 순자산을 계산해요. ';
  const hist=x.config.netActual, snapshots=key==='net'&&Number.isFinite(hist)?'최근 확인한 '+name+' 공시에서는 매출 100원 중 최종 '+format(hist,key)+'이 남았어요. ':
    cash?'연간 '+krw(p.base.annualParentDividend)+' 기준으로 비교해요. 20%는 Finote 예시예요. ':
    key==='payout'&&Number.isFinite(def)?(p.base.dividendLabel||'확인한 연간 배당 지급은 지배주주 이익의 약 '+format(def,key)+'였어요. ')+' ':
    key==='investment'&&Number.isFinite(def)?'기본 투자 가정은 매출 100원 중 '+format(def,key)+'이었어요. ':'';
  const options=x.config[key0]??[],example=!cash&&!Number.isFinite(def);
  const title=J.headline('h3',key==='investment'&&x.config.netInvestment?'기존 설비를 유지하는 비용 외에 매출 100원 중 얼마를 더 투자할까요?':name+' · '+prompt);title.tabIndex=-1;
  const note=J.E('p',purpose+snapshots+(business?business+' ':'')+(example?'아래 숫자는 회사 공시를 대신한 값이 아니라 선택할 수 있는 예시 가정이에요.':''),'valuation-caption');
  const group=J.E('div',null,'forecast-question');group.setAttribute('role','group');group.setAttribute('aria-label',prompt);
  for(const [i,k] of ['less','same','more','unsure'].entries()){
   const t=k==='unsure'?'잘 모르겠어요'+(cash?' · 배당 금액 유지':key==='payout'&&example&&p.base.automatic?' · 35% 가정':!example?' · 기본 가정':' · 숫자는 아직 적용하지 않음'):
    key==='payout'&&x.config.cashBasis?['연 배당 금액 20% 줄어요','연 배당 금액 그대로','연 배당 금액 20% 늘어요'][i]:
    (example?'가정':'전망')+' '+format(options[i],key)+(example?'':k==='less'?' · 덜':k==='more'?' · 더':key==='payout'?' · 배당 비중 유지':' · 기본');
   const b=J.button(t+(opt===k?' ✓':''),'btn '+(opt===k?'primary':'soft'));b.dataset.forecastChoice=k;b.setAttribute('aria-pressed',String(opt===k));
   b.onclick=()=>{const remain=FinoteViewportPosition.capture(b,host);const next=storeForecastAnswer(c,key,{choice:k});
    if(next){paint(next);onChange?.(next);remain(host.querySelector('[data-forecast-choice="'+k+'"]'));}};
   group.append(b);
  }
  const detail=J.E('details',null,'q-proof');
  detail.append(J.E('summary','직접 정하기'));const form=J.E('form'),lbl=J.E('label',key==='payout'?'이익 중 배당할 비중 (%)':'직접 정할 숫자 ('+label(key)+')','field'),inn=J.E('input'),msg=J.E('p',null,'error');
  inn.type='number';inn.step='any';inn.inputMode='decimal';lbl.append(inn);
  if(opt==='manual')inn.value=p.opts[key].value;
  const commit=J.button('적용','btn soft');commit.type='submit';commit.dataset.forecastApply='true';form.append(lbl,commit,msg);detail.append(form);
  form.onsubmit=e=>{e.preventDefault();const v=inn.valueAsNumber, status={choice:'manual',value:v};
   if(!P.valid({[key]:status})){msg.textContent='순이익은 -100~100, 배당과 투자는 0~100 사이의 숫자로 적어 주세요.';return;}
   const remain=FinoteViewportPosition.capture(commit,host),next=storeForecastAnswer(c,key,status);
   if(next){paint(next,'manual');onChange?.(next);remain(host.querySelector('[data-forecast-apply]'));}
  };
  const applied=key==='net'?x.netRule:key==='payout'?x.payoutRule:x.notes.join(' ');
  const effect=key==='net'&&Number.isFinite(x.ni)?'적용 예상 순이익 '+krw(x.ni)+'. ':key==='payout'&&Number.isFinite(x.cumulativeDividends)?
   '적용 예상 누적 배당 '+krw(x.cumulativeDividends)+'. ':key==='investment'&&Number.isFinite(x.capex)?(x.config.netInvestment?'적용 연간 순투자 ':'적용 예상 연간 투자 ')+krw(x.capex)+'. ':'';
  const status=J.E('p',effect+(applied??'아래 예시 또는 직접 넣을 숫자를 정해 주세요.'),'valuation-caption');status.setAttribute('role','status');
  const sources=J.E('details',null,'q-proof');sources.append(J.E('summary','가정의 기준과 출처'));
  if(!example)sources.append(J.E('p',key==='net'?'최근 손익 구조를 기본으로, 조금 다르게 보는 폭은 기본 순이익률의 20%를 참고해 최대 5%p·최소 0.5%p로 제한했어요. 공시의 미래 예상이 아니에요.':
   key==='payout'?(p.base.dividendLabel||x.payoutRule):
   '기본값에서 2%p씩 조정하며 0 아래로 낮추지 않아요. '+x.notes.join(' ')+'','valuation-caption'));
  for(const x of p.base.links??[]){if(!x?.url)continue;const a=J.E('a',x.text,'link');a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';const li=J.E('p');li.append(a);sources.append(li);}
  // Each individual source stays actionable while the default page is short.
  host.replaceChildren(title,note,group,detail,status,sources);
  if(focus==='manual')detail.open=true;
 }
 const p=currentProjection(c);if(!p)return false;paint(p);return true;
}

// Input enrichment is limited to matched filings. Never write estimates into the archive.
function enrichProjection(c,h,b,a,opts){
 const ok=Number.isFinite, money=FinoteCorporateFacts.toEok, unit=1e8;
 const matched=FinoteCorporateFacts.onHorizon(c,h);
 const info=FinoteLatest.info(c), ttm=h.kind==='ttm', latest=info?.latest;
 const prior=ttm&&a&&a.receipt===info?.annual?.rcept&&a.scope===h.scope&&a.periodEnd===info.annual.end?a:null;
 const facts=matched||prior;
 if(!facts||!h.dateKnown||ttm&&(latest?.end!==h.end||!h.receipts.includes(latest.rcept)))return;
 b.automatic=true;b.cautions=[];b.reit=/리츠|REIT/i.test(c.name)&&/^6[48]/.test(c.ksic);
 b.links.push({text:facts.periodEnd+' '+facts.scopeLabel+' 재무제표 및 주당이익 기준',url:facts.url});
 const annualNI=money(facts.parentNI)??(facts.scope==='OFS'?h.row[3]:null);
 if(ttm){
  const p=[info.annual.cum.parent,latest.prevCum.parent,latest.cum.parent];
  if(p.every(ok))b.parentNI=p[0]-p[1]+p[2];
  if(c.id!=='ss'&&ok(b.parentNI)&&b.net>0&&b.parentNI>0&&b.parentNI<=1.5*b.net)b.parentRatio=b.parentNI/b.net;
 }
 if(!ok(b.parentRatio)){
  const fraction=ok(b.parentNI)&&b.net!==0?b.parentNI/b.net:null;
  if(ok(fraction)&&fraction>0&&fraction<=1.5)b.parentRatio=fraction;
  else if(ok(facts.parentEquity)&&facts.equity>0&&facts.parentEquity>0&&facts.parentEquity<=facts.equity){
   b.parentRatio=facts.parentEquity/facts.equity;
   b.cautions.push('이익 배분율이 불안정해 지배주주 자본 비중으로 이익을 배분했어요.');
  }
 }
 // A denominator inferred from rounded EPS is an equivalent share count only.
 const old=b.book;
 if(b.reit){
  const entered=valuationControls(c,'pffo');
  if(entered&&Number.isFinite(entered.referenceFfo)&&entered.referenceFfo>0)b.ffoPerShare=entered.referenceFfo;
 }
 let shares=old?.total??(old?.common?old.common+(old.preferred||0):null);
 let explanation='';
 // A same-date disclosed outstanding count beats one implied from rounded EPS.
 if(!shares&&Number.isSafeInteger(facts.shares)&&facts.shares>0){
  shares=facts.shares;
  explanation=facts.periodEnd+' 공시 유통 주식 수'+(facts.sharePreferred>0?'(보통주 '+facts.shareCommon.toLocaleString('ko-KR')+'주 + 우선주 '+facts.sharePreferred.toLocaleString('ko-KR')+'주, 한 주당 같은 몫 가정)':'')+'가 유지된다고 봤어요.';
 }
 if(!shares&&Number.isSafeInteger(facts.weightedCommon)&&facts.weightedCommon>0){
  shares=facts.weightedCommon;
  explanation='공시 평균 보통주 수가 기말에도 유지된다고 가정했어요.';
 }
 if(!shares&&ok(annualNI)&&ok(c.eps)&&Math.abs(c.eps)>=10&&annualNI*c.eps>0&&
    (ttm||c.dart?.year===h.row[0])){
  const implied=Math.round(annualNI*unit/c.eps);
  if(Number.isSafeInteger(implied)&&implied>=10000&&implied<=1e11){
   shares=implied;
   explanation=facts.periodEnd+' 지배주주 이익 '+annualNI.toFixed(2)+'억 원 ÷ 기본 EPS '+c.eps+'원으로 역산한 환산 주식 수예요. 우선주 배분·EPS 반올림·자기주식 변동에 따라 기말 실제 수와 다를 수 있어요.';
  }
 }
 if(opts.units?.choice==='manual'){
  shares=opts.units.value;explanation='직접 입력한 기말 환산 주식 수가 유지된다고 가정했어요.';
 }
 if(shares&&Number.isSafeInteger(shares)&&shares>0){
  if(ttm&&old?.asOf!==h.end&&opts.units?.choice!=='manual')explanation+=' 전기 주식 수를 최근 분기까지 유지한다고 봤어요.';
  // IFRS: equity attributable to owners of the parent = total equity − non-controlling interests (same statement).
  const parentFromTotal=ok(facts.equity)&&ok(facts.nci)&&facts.nci>=0&&facts.equity-facts.nci>0?money(facts.equity-facts.nci):null;
  const equity=ttm?latest.equity?.equityParent:ok(facts.parentEquity)?money(facts.parentEquity):parentFromTotal;
  if(ok(equity)&&(!old||old.asOf!==h.end||opts.units?.choice==='manual')){
   b.book={type:'proxy',total:shares,parent:equity*unit,asOf:h.end,bps:equity*unit/shares,
    source:ttm?'최근 분기 지배주주 자본':ok(facts.parentEquity)?'사업보고서 지배주주 자본':'사업보고서 자본총계 − 비지배지분',url:ttm?FinoteLatest.link(latest.rcept):facts.url};
  }
  b.units=shares;
  b.shareNote=explanation||(b.singleClass?'공시의 기말 유통 보통주 수를 유지했어요.':'모든 종류의 주식이 한 주당 같은 경제적 몫을 가진다고 놓고, 공식 기말 전체 유통 주식 수로 나눴어요.');
  b.epsShareNote=explanation?explanation+' EPS에서는 이 환산 수가 기간 평균에도 같다고 놓은 비교 시나리오예요.':'가중평균 자료가 없어 기말 주식 수가 평균에도 같다고 놓은 EPS 비교 시나리오예요. '+b.shareNote;
  if(!b.weightedCommon&&!(b.sameEpsWindow&&b.parentNI>0&&b.actualEPS>0)){
   b.equivalentEPS=true;
  }
  if(old?.preferred>0)b.commonFraction=old.common/(old.common+old.preferred);
  else b.commonFraction=1;
 }
 if(ttm){
  b.actualEPS=ok(annualNI)&&annualNI>0&&c.eps>0&&ok(b.parentNI)?c.eps*b.parentNI/annualNI:null;
  if(ok(b.actualEPS))b.cautions.push('PEG 기준 EPS는 전기 기본 EPS에 최근 4분기 지배주주 이익 변화를 반영한 추정치예요.');
 }
 if(!ok(b.annualParentDividend)&&ok(facts.dividendParent)){
  b.annualParentDividend=money(facts.dividendParent);b.dividendBaseParentNI=annualNI;
 }
 b.margins=c.rows.slice(-5).filter(row=>row[1]>0&&ok(row[3])&&Math.abs(row[3]/row[1])<=1).map(row=>row[3]/row[1]);
 b.opMargins=c.rows.slice(-5).filter(row=>row[1]>0&&ok(row[2])&&Math.abs(row[2]/row[1])<=1).map(row=>row[2]/row[1]);
 const mix=FinoteRevenueComposition.match(c);
 if(mix&&mix.kind!=='gross'&&mix.rows.length>=2&&mix.rows.length<=20&&mix.end<=h.end&&
  mix.scope===facts.scopeLabel&&mix.rows.every(row=>row.name.length<=60&&!/[|\r\n]/.test(row.name))){
  b.mix=mix.rows;b.mixPeriod=mix.period;b.links.push({text:mix.period+' 매출 구성',url:mix.url});
 }
 const balance=matched?{assets:money(matched.assets),liabilities:money(matched.liabilities),cash:money(matched.cash),
  debtFloor:money(matched.debtFloor),debtTags:matched.debtTags,
  // Same filing's balance sheet: borrowings, bonds (net of discounts) and lease liabilities (IFRS 16).
  ...(ok(matched.debtTotal)&&ok(matched.leaseTotal)&&matched.debtTotal>=0&&matched.leaseTotal>=0?{debt:money(matched.debtTotal+matched.leaseTotal),borrowings:money(matched.debtTotal),leases:money(matched.leaseTotal)}:{}),
  payables:money(matched.payables),nci:matched.scope==='OFS'?0:money(matched.nci??(ok(matched.parentEquity)?matched.equity-matched.parentEquity:null))}:null;
 if(c.id==='ss'){
  b.balance={assets:791841881/100,liabilities:177730304/100,cash:90800375/100,
   debt:(8582230+1067406+6768+7534829)/100,nci:8667593/100};
  b.links.push({text:'삼성전자 2026년 9월 연결 재무상태표 · 현금·차입금·지분',url:'https://images.samsung.com/kdp/ir/financial-info/2026/2026_con_quarter03_bs.pdf'});
 }else{
  b.balance=balance;
  if(Number.isFinite(balance?.debt))b.links.push({text:matched.periodEnd+' 재무상태표 차입금·사채·리스부채',url:matched.url});
  else if(Number.isFinite(balance?.debtFloor))b.links.push({text:matched.periodEnd+' 공시 차입금 확인액 · 총 이자부채와 다를 수 있음',url:matched.url});
 }
 if(b.financial||b.reit)return;
 // Keep the actual operating margin when a separate cost slider was unavailable.
 if(!ok(b.da)){
  const peers=projectionIndustry(c);
  if(peers.da!==null){b.da=b.sales*peers.da;b.daNote=peers.label+' 감가상각비율 중앙값 '+(100*peers.da).toFixed(2)+'% 적용';}
 }
 if(!ok(b.nwc)){
  const peers=projectionIndustry(c);
  b.nwc=b.sales*(peers.wc??0);b.wcNote=peers.wc===null?'운전자금 증감 0 가정':peers.label+' 영업운전자금 비율 중앙값 '+(100*peers.wc).toFixed(2)+'% 적용';
 }
}
const projectionIndustry=(()=>{
 let groups;
 const median=xs=>{const a=xs.sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length<5?null:(a[i]+a[a.length-1-i])/2;};
 return c=>{
  if(!groups){
   const raw=new Map();groups=new Map();
   for(const x of pubCompanies()){
    const a=FinoteCorporateFacts.source(x),s=x.rows.at(-1)?.[1]*1e8;
    if(!a||a.receipt!==x.dart.rcept||a.scope!==x.dart.fs||!(s>0)||a.periodEnd!=='2025-12-31')continue;
    const k=String(x.ksic).slice(0,2);
    if(!raw.has(k))raw.set(k,{da:[],wc:[]});
    const g=raw.get(k),d=a.da/s,w=(a.receivables+a.inventory-a.payables)/s;
    if(d>=0&&d<=.5)g.da.push(d);
    if(w>=-1&&w<=1)g.wc.push(w);
   }
   for(const [k,g] of raw)groups.set(k,{da:median(g.da),wc:median(g.wc),label:'2025년 업종 '+k+' 공시 표본(상각 '+g.da.length+'곳, 운전자금 '+g.wc.length+'곳)'});
  }
  return groups.get(String(c.ksic??'').slice(0,2))??{da:null,wc:null};
 };
})();
