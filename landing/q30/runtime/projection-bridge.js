'use strict';
// One dated scenario shared by the performance summary and all valuation methods.
// All statement amounts are in KRW hundred millions. Share counts are never in thousands.
const FinoteProjection=(()=>{
 const is=n=>typeof n==='number'&&Number.isFinite(n),plus=n=>is(n)&&n>0,safe=n=>Number.isSafeInteger(n)&&n>0;
 const f=(n,lo,hi)=>is(n)&&n>=lo&&n<=hi;
 const z=1e8;
 const policy={
  model:'https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/introduction-to-financial-statement-modeling',
  eps:'https://www.ifrs.org/issued-standards/list-of-standards/ias-33-earnings-per-share.html/',
  cash:'https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/free-cash-flow-valuation',
  residual:'https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/residual-income-valuation',
  peer:'https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/market-based-valuation-price-enterprise-value-multiples'
 };
 const picks=['less','same','more','unsure','manual'];
 const valid=s=>s===undefined||s===null||(s&&typeof s==='object'&&!Array.isArray(s)&&
  Object.entries(s).every(([k,v])=>k==='units'?v?.choice==='unsure'||v?.choice==='manual'&&safe(v.value)&&v.value<=1e11:['net','payout','investment','book','duration'].includes(k)&&v&&picks.includes(v.choice)&&(k!=='duration'||v.choice==='manual'&&[3,6,12].includes(v.value))&&
   (v.choice==='manual'?f(v.value,k==='net'?-100:0,k==='payout'?100:k==='book'?1:100):v.value===undefined||v.value===null)));
 const validControls=s=>s===undefined||s===null||(s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length<=22&&
  Object.entries(s).every(([k,d])=>/^[a-z-]{2,20}$/.test(k)&&d&&typeof d==='object'&&Object.keys(d).length<=18&&
   Object.entries(d).every(([name,x])=>/^[a-zA-Z]{1,18}$/.test(name)&&(x===null||is(x)||typeof x==='boolean'||typeof x==='string'&&x.length<=1200))));
 const zeroNear=(a,b)=>Math.abs(a-b)<=Math.max(.0001,Math.abs(a)*1e-7);
 const retaining=(n,r)=>Math.max(n,0)*r;
 function derive(base,scenario,settings={}){
  const actual=base??{}, x=scenario??{}, months=x.months, forecastSales=x.sales, predictedOp=x.op;settings=settings??{};
  const out={sales:forecastSales,op:predictedOp,target:x.target??'2027-12-31',start:actual.end??null,dateKnown:actual.dateKnown===true,months,
   ni:null,parentNI:null,commonNI:null,eps:null,book:null,startingBps:null,startingBook:actual.book??null,payout:null,cumulativeParent:null,
   cumulativeDividends:null,annualDps:null,endShares:null,netRate:null,fcff:null,fcfe:null,da:null,ebitda:null,
   netRule:null,bookRule:null,payoutRule:null,sharesRule:null,links:Array.isArray(actual.links)?actual.links:[],config:{},
   notes:[],knownDividends:0,hasSales:plus(forecastSales)};
  if(!plus(actual.sales)||!plus(forecastSales)||!f(months,.001,48))return out;
  const growth=is(x.growth)&&x.growth>-100?x.growth/100:null;
  const incomeGrowth=actual.financial&&is(x.netGrowth)&&x.netGrowth>=-100&&plus(actual.net)?x.netGrowth/100:null;
  const ongoing=x.targetOnly===true && actual.annualDifference===true ? actual.continuingOnly : null;
  const fixedTax=x.targetOnly===true && actual.fixedCurrentTax===true && actual.annualDifference===true &&
   actual.automatic===true && !actual.financial && is(actual.tax) && actual.tax>=0 &&
   is(actual.pretax) && is(actual.net) && zeroNear(actual.pretax-actual.tax,actual.net);
  const taxRate=fixedTax ? null : ongoing ? ongoing.tax/ongoing.pre : plus(actual.pretax)&&is(actual.tax)&&zeroNear(actual.pretax-actual.tax,actual.net)&&f(actual.tax/actual.pretax,0,.6)?actual.tax/actual.pretax:null;
  const cashTaxPct=taxRate;
  const netRef=is(actual.net)?100*actual.net/actual.sales:null;
  const netOption=settings.net??{}, given=netOption.choice;
  const other=taxRate!==null&&is(actual.op)?(ongoing?.pre??actual.pretax)-actual.op:null;
  let netDefault=null, engine=null;
  if(fixedTax && is(predictedOp) && is(actual.op)){
   engine='actual-bridge';
   out.config.netDifference=actual.net-actual.op;
   netDefault=predictedOp+out.config.netDifference;
   out.netRule='당기 귀속 세금과 영업 외 차이를 금액으로 유지해요.';
  }else if(incomeGrowth!==null){
   engine='financial-net-growth';netDefault=actual.net*(1+incomeGrowth)**(months/12);
   out.netRule='같은 범위의 공시 당기순이익에 선택한 연 변화율을 적용했어요. 매출이나 제조비 비율을 사용한 전망이 아니에요.';
  }else if(is(other)&&is(predictedOp)){
   engine='tax';
   netDefault=(predictedOp+other)-retaining(predictedOp+other,taxRate);
   out.netRule='확인된 공시의 영업 외 손익 총액과 세율을 유지한다고 봤어요. 세전 적자에는 세금 환급을 넣지 않았어요.';
   if(ongoing)out.netRule+=' 중단영업은 기준 실적에만 남기고 목표 연도에는 계속영업만 반영해요.';
   out.config.nonop=other;out.config.taxRate=taxRate*100;
  }else if(is(actual.op)&&is(actual.net)&&is(predictedOp)&&f((actual.net-actual.op)/actual.sales,-.35,.35)){
   engine='actual-bridge';
   netDefault=predictedOp+(actual.net-actual.op);
   out.netRule='공시에서 영업이익과 순이익의 차이(이자·세금·영업 외 손익 등)가 같은 금액이라고 놓았어요. 각 항목을 따로 추정하지 않았어요.';
   out.config.netDifference=actual.net-actual.op;
  }else if(x.holdExceptionalBridge===true && x.targetOnly===true && actual.annualDifference===true &&
           actual.automatic===true && !actual.financial && is(predictedOp) && is(actual.op) &&
           is(actual.net) && is(actual.pretax) && is(actual.tax) && zeroNear(actual.pretax-actual.tax,actual.net)){
   // Opt in only for a separately reviewed expense bridge with a large historical tax credit.
   engine='actual-bridge';
   out.config.netDifference=actual.net-actual.op;
   netDefault=predictedOp+out.config.netDifference;
   out.netRule='영업 외 손익과 세금 효과를 기준 금액에 고정해요. 과거의 큰 세금 혜택이 반복되지 않으면 순이익이 더 낮아질 수 있어요.';
  }else if(is(netRef)&&f(netRef,-35,65)){
   engine='net-margin';
   netDefault=forecastSales*netRef/100;
   out.netRule='공시에서 매출 100원 중 최종으로 남긴 비율을 유지한다고 봤어요. 별도 영업이익·세금 수치를 만든 것은 아니에요.';
  }
  // Only the new annual, target-only scenario may hold an unusually large
  // disclosed difference fixed. Never override a valid tax or margin path.
  const annual=x.targetOnly===true&&actual.annualDifference===true&&actual.automatic===true&&!actual.financial;
  if(annual&&!is(netDefault)&&is(actual.net)&&is(actual.op)&&is(predictedOp)){
   engine='actual-bridge';
   out.config.netDifference=actual.net-actual.op;
   netDefault=predictedOp+out.config.netDifference;
   out.netRule='영업이익과 순이익 차이가 큰 해예요. 이 차이를 같은 금액으로 뒀어요. 일회성 손익이 반복되지 않으면 결과가 크게 달라져요.';
  }
  const baseMargin=is(netDefault)?100*netDefault/forecastSales:null;
  const swing=is(baseMargin)?Math.min(5,Math.max(.5,Math.abs(baseMargin)*.2)):null;
  const options=is(baseMargin)?[baseMargin-swing,baseMargin,baseMargin+swing]:[-3,0,5];
  const idx={less:0,same:1,more:2}[given];
  let customRate=given==='manual'&&f(netOption.value,-100,100)?netOption.value:null;
  if(given==='less'||given==='more'||(given==='same'&&baseMargin===null))customRate=options[idx];
  // One path decides net income. When operating profit already carries the sales and cost answers
  // through non-operating items and tax, a second net-margin answer would overwrite them.
  const bridged=engine==='tax'||engine==='actual-bridge';
  if(bridged)customRate=null;
  if(customRate!==null&&incomeGrowth===null){
   out.ni=forecastSales*customRate/100;engine='manual-margin';
   out.netRule=(baseMargin===null?'회사 실적과 별개의 예시 또는 직접 입력값이에요. ':'선택한 순이익 가정으로 계산했어요. 영업이익·세율을 다시 더하거나 빼지 않아요. ')+
     '매출 100원 중 최종 '+customRate.toLocaleString('ko-KR',{maximumFractionDigits:2})+'원 기준이에요.';
  }else out.ni=netDefault;
  if(is(out.ni)){
   if(is(predictedOp)&&taxRate!==null&&is(other)){
    const pre=customRate===null?predictedOp+other:out.ni>0?out.ni/(1-taxRate):out.ni;
    const tax=retaining(pre,taxRate);
    out.netParts={basis:customRate===null?'held-tax':'user-derived-tax',op:predictedOp,nonop:pre-predictedOp,pretax:pre,tax,ni:out.ni};
   }else if(is(predictedOp)&&(engine==='actual-bridge'||customRate!==null)){
    out.netParts={basis:customRate===null?'held-combined':'user-derived-combined',op:predictedOp,combined:out.ni-predictedOp,ni:out.ni};
   }else out.netParts={basis:customRate===null?'held-margin':'user-margin',sales:forecastSales,ni:out.ni};
  }
  out.netRate=is(out.ni)?100*out.ni/forecastSales:null;
  out.config.netChoices=options;out.config.netDefault=baseMargin;out.config.netActual=netRef;
  const ratio=f(actual.parentRatio,0,1.5)?actual.parentRatio:plus(actual.net)&&is(actual.parentNI)&&f(actual.parentNI/actual.net,0,1.5)?actual.parentNI/actual.net:null;
  const ordinary=f(actual.ordinaryRatio,0,1)?actual.ordinaryRatio:actual.singleClass===true?1:null;
  const w=safe(actual.weightedCommon)?actual.weightedCommon:null;
  if(ratio!==null&&is(out.ni))out.parentNI=out.ni*ratio;
  const fixedMinority=annual&&ratio===null&&is(actual.parentNI)&&is(actual.net)&&is(out.ni);
  if(fixedMinority){
   out.parentNI=actual.parentNI+(out.ni-actual.net);
   out.netRule+=' 자회사 다른 주주 몫은 공시 금액 그대로 두고 순이익 변화만 지배주주 몫에 더했어요.';
  }
  const preference=is(actual.forecastPreferenceWon)?actual.forecastPreferenceWon/z:0;
  const commonPart=n=>(n-Math.min(Math.max(0,n),preference))*ordinary;
  if(ordinary!==null&&is(out.parentNI))out.commonNI=commonPart(out.parentNI);
  if(is(out.commonNI)&&w)out.eps=out.commonNI*z/w;
  else if(is(out.parentNI)&&plus(actual.parentNI)&&plus(actual.actualEPS)&&actual.sameEpsWindow===true){
   out.eps=actual.actualEPS*(out.parentNI/actual.parentNI);
   out.sharesRule='공시 기본 EPS를 출발점으로 지배주주 이익 증가분만 반영했어요. 보통주 몫 비율과 평균 주식 수가 같다는 가정이에요.';
  }
  if(actual.equivalentEPS&&is(out.parentNI)&&safe(actual.units)){
   out.eps=out.parentNI*z/actual.units;
   out.sharesRule=actual.epsShareNote||actual.shareNote;
  }
  if(w&&is(out.eps)&&!out.sharesRule)out.sharesRule='보통주 몫으로 배분한 예상 순이익을 공시 가중평균 유통 보통주 수로 나눴어요. 그 주식 수가 같다는 가정이에요.';
  if(out.sharesRule)out.links=[...out.links,{text:'보통주 EPS의 분자와 가중평균 주식 수 기준',url:policy.eps}];
  const current=actual.book;
  if(current&&is(current.bps))out.startingBps=current.bps;
  const payoutOption=settings.payout??{};
  const dividendsKnown=(actual.confirmedDividends??[]).filter(d=>typeof d.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&
   d.date>actual.end&&d.date<=out.target&&f(d.amount,0,1e8));
  out.knownDividends=dividendsKnown.reduce((a,b)=>a+b.amount,0);
  const disclosedOnlyMonths=f(actual.regularPayoutStartsAfterMonths,0,months)?actual.regularPayoutStartsAfterMonths:0;
  const observedDividend=f(actual.annualParentDividend,0,1e8)?actual.annualParentDividend:null;
  const observedPayout=observedDividend!==null&&plus(actual.dividendBaseParentNI)&&f(observedDividend/actual.dividendBaseParentNI,0,1)?
   observedDividend/actual.dividendBaseParentNI:null;
  const payoutChoices=observedPayout!==null?[Math.max(0,observedPayout*.8),observedPayout,Math.min(1,observedPayout*1.2)]:[.2,.35,.5];
  const payoutChoice=payoutOption.choice;
  const payoutIndex={less:0,same:1,more:2}[payoutChoice];
  let payout=payoutChoice==='manual'&&f(payoutOption.value,0,100)?payoutOption.value/100:null;
  let fixedDividend=null;
  // The less/more answers move the same basis as the default: a fixed cash amount stays a cash
  // amount (±20%), a payout ratio stays a ratio. Mixing them made '덜' raise dividends.
  const cashBasis=observedDividend!==null&&!(actual.automatic&&!is(actual.knownCommonDps)&&observedPayout!==null);
  if(payout===null){
   if(payoutIndex!==undefined&&cashBasis)fixedDividend=observedDividend*[.8,1,1.2][payoutIndex];
   else if(payoutIndex!==undefined)payout=payoutChoices[payoutIndex];
   else if(actual.automatic&&!is(actual.knownCommonDps)&&observedPayout!==null)payout=observedPayout;
   else if(observedDividend!==null)fixedDividend=observedDividend;
   else if(actual.automatic)payout=.35;
  }
  // No dividend amount was collected for this company: Finote does not know whether it pays. The 35% ratio
  // stays only as the book-value comparison assumption; the dividend model itself is held.
  out.config.dividendUnknown=!!actual.automatic&&observedDividend===null&&!is(actual.knownCommonDps)&&payoutChoice!=='manual'&&payoutIndex===undefined;
  if(payout!==null)out.payoutRule=observedPayout!==null?'공시 배당 비중을 기준으로 선택한 배당 비율이에요. 지배주주 이익이 양수인 기간에만 적용해요.':'선택한 배당 비중 가정이에요. 회사가 공시한 배당 정책이 아니에요.';
  else if(fixedDividend!==null&&payoutIndex!==undefined&&payoutIndex!==1)out.payoutRule='최근 연간 현금배당 금액('+observedDividend.toLocaleString('ko-KR',{maximumFractionDigits:2})+'억 원)을 '+(payoutIndex===0?'20% 줄인':'20% 늘린')+' '+fixedDividend.toLocaleString('ko-KR',{maximumFractionDigits:2})+'억 원으로 놓았어요. 공시로 확정된 미래 배당이 아니에요.';
  else if(fixedDividend!==null)out.payoutRule=actual.dividendLabel||'출처가 있는 최근 연간 총 현금배당 금액을 같은 규모로 유지한다고 봤어요. 공시로 확정된 미래 배당이 아니에요.';
  else out.payoutRule='확인된 배당 기준이 없어요. 질문에서 이익 중 배당으로 나눌 비중을 가정할 수 있어요.';
  if(actual.automatic&&observedDividend===null&&payoutIndex===undefined&&payoutChoice!=='manual')
   out.payoutRule='배당 자료 미수집 · 비교 가정 35%: Finote가 배당 자료를 아직 모으지 못해 흑자일 때 이익의 35%를 배당하는 비교 가정을 썼어요. 회사 정책이 아니며 0%도 직접 지정할 수 있어요.';
  if(actual.automatic&&observedPayout!==null&&payout===observedPayout&&payoutChoice!=='manual')
   out.payoutRule='최근 배당 지급액을 같은 기간 지배주주 이익으로 나눈 '+(payout*100).toFixed(2)+'%를 흑자 기간에 유지해요. 지급 시점과 귀속 연도의 차이가 있을 수 있어요.';
  if(out.knownDividends>0)out.payoutRule+=' 기준일 뒤 결정·공시된 배당은 별도로 한 번만 반영했어요. 미확정 주주환원은 넣지 않았어요.';
  out.config.payoutChoices=payoutChoices.map(n=>n*100);
  out.config.payoutDefault=observedPayout===null?null:observedPayout*100;
  out.config.payoutCash=fixedDividend;out.config.cashBasis=cashBasis;out.config.dividendRecord=observedDividend!==null||is(actual.knownCommonDps);out.payout=payout;
  const at=t=>{
   // A directional answer describes the target year once, not a compound annual rate.
   if(x.targetOnly){
    const last=t>=months-12;
    const net=last?out.ni:actual.net;
    const parent=last?out.parentNI:is(actual.parentNI)?actual.parentNI:is(net)&&ratio!==null?net*ratio:null;
    return {sales:last?forecastSales:actual.sales,op:last?predictedOp:actual.op,net,parent,
     common:is(parent)&&ordinary!==null?commonPart(parent):null};
   }
   if(growth===null)return null;
   const scale=(1+growth)**(t/12),s=plus(x.segmentBase)&&x.segmentBase<actual.sales?actual.sales-x.segmentBase+x.segmentBase*scale:actual.sales*scale,
    o=is(predictedOp)?s*predictedOp/forecastSales:null;
   let n=null;
   if(engine==='financial-net-growth')n=actual.net*(1+incomeGrowth)**(t/12);
   else if(engine==='manual-margin'||engine==='net-margin')n=is(out.netRate)?s*out.netRate/100:null;
   else if(engine==='actual-bridge'&&is(o))n=o+out.config.netDifference;
   else if(engine==='tax'&&is(o)){const pretax=o+other;n=pretax-retaining(pretax,taxRate);}
   return {sales:s,op:o,net:n,parent:is(n)&&ratio!==null?n*ratio:null,common:is(n)&&ratio!==null&&ordinary!==null?n*ratio*ordinary:null};
  };
  out.yearPath=[];
  // The existing run-rate forecast targets 2027 end. For stock roll-forwards, sample
  // each future month at its midpoint and use only that month's annualized income/12.
  const endShares=safe(current?.total)?current.total:safe(current?.common)?current.common+(safe(current.preferred)?current.preferred:0):null;
  if(current&&endShares&&is(current.parent)&&actual.dateKnown===true&&current.asOf===actual.end&&(ratio!==null||fixedMinority)&&is(out.ni)&&growth!==null){
   let retained=0, dividends=out.knownDividends, partial=true;
   for(let i=0;i<months-1e-9;i++){
    const piece=Math.min(1,months-i),t=at(i+piece/2);
    if(!is(t?.parent)){partial=false;break;}
    retained+=t.parent*piece/12;
    const ongoing=Math.max(0,i+piece-Math.max(i,disclosedOnlyMonths));
    if(fixedDividend!==null)dividends+=fixedDividend*ongoing/12;
    else if(payout!==null)dividends+=retaining(t.parent,payout)*ongoing/12;
   }
   if(partial){
    out.cumulativeParent=retained;
    if(fixedDividend!==null||payout!==null){
     out.cumulativeDividends=dividends;out.endShares=endShares;
     const parent=current.parent/z+retained-dividends;
     const basisType=current.type==='verified'?'verified-scenario':'equal-scenario';
     out.book={parent, bps:parent*z/endShares, endingShares:endShares, type:basisType,start:current.asOf,target:out.target,actualBps:current.bps,additions:retained,dividends};
     out.bookRule='기준일 지배주주 자본 + 기준일 이후 누적 예상 지배주주 이익 − 예상 배당. 별도 근거가 없어 기타포괄손익·증자·자사주 등은 변동 없는 시나리오이며, 기말 주식 수도 그대로예요.';
     if(out.config.dividendUnknown)out.bookRule+=' 배당 자료 미수집 · 비교 가정 35%: Finote가 이 회사의 배당 자료를 아직 모으지 못해, 흑자일 때 이익의 35%를 배당한다고 놓고 순자산을 계산했어요. 회사 정책이 아니에요.';
    }else out.bookRule='향후 배당 비중을 고르면 누적 순이익에서 배당을 빼서 기말 순자산을 계산할 수 있어요.';
   }
  }else out.bookRule=current?'장부 기준일과 이익 전망의 기간·주식 수를 맞출 때만 순자산을 앞으로 굴려요. 실제 장부 숫자로 계산할 수도 있어요.':'출발점인 장부 금액과 주식 수가 있으면 직접 정해 순자산을 계산할 수 있어요.';
  const proxyEPS=baseIncome=>is(baseIncome)&&plus(actual.parentNI)&&plus(actual.actualEPS)&&actual.sameEpsWindow===true?actual.actualEPS*(baseIncome/actual.parentNI):null;
  const epsBridge=(common,parent)=>w&&is(common)?common*z/w:actual.equivalentEPS&&safe(actual.units)&&is(parent)?parent*z/actual.units:proxyEPS(parent);
  // Pre-tax returns, payouts and cash use one monthly path. A short first
  // period aligns the last full year's cash with the terminal date.
  const auto=actual.automatic===true;
  const split=actual.commonFraction??1;
  const units=actual.units;
  const operating=!actual.financial&&!actual.reit;
  const da=actual.da, hasDa=is(da)&&da>=0;
  if(hasDa&&is(predictedOp)){
   out.da=da*forecastSales/actual.sales;out.ebitda=predictedOp+out.da;
  }
  const history=[actual.capexPpe,actual.capexIntangible];
  const reported=history.every(v=>is(v)&&v>=0);
  const invRef=reported?100*(history[0]+history[1])/actual.sales:
    auto&&operating&&hasDa?100*da/actual.sales+25*Math.max(0,(growth??0)/(1+(growth??0))):null;
  const capexChoice=settings.investment??{};
  const netInvestment=auto&&operating&&!reported&&!hasDa;
  const baseInv=netInvestment?25*Math.max(0,(growth??0)/(1+(growth??0))):invRef;
  const investmentChoices=is(baseInv)?[Math.max(0,baseInv-2),baseInv,baseInv+2]:[3,6,10];
  const capidx={less:0,same:1,more:2}[capexChoice.choice];
  const inv=capexChoice.choice==='manual'&&f(capexChoice.value,0,100)?capexChoice.value:is(capidx)?investmentChoices[capidx]:baseInv;
  out.config.investmentChoices=investmentChoices;out.config.investmentDefault=baseInv;
  out.config.netInvestment=netInvestment;
  out.capex=is(inv)?forecastSales*inv/100:null;
  const tax=cashTaxPct??(auto&&operating ? .25 : null);
  const delta=is(inv)&&(hasDa||netInvestment)?inv/100-(netInvestment?0:da/actual.sales):null;
  out.config.taxCash=tax;out.config.netCapex=delta;
  if(operating&&is(delta)&&is(actual.nwc)){
   const change=1-1/(1+(growth??0));
   const reinvest=forecastSales*(delta+actual.nwc/actual.sales*change);
   if(is(out.op)&&is(tax))out.fcff=out.op-retaining(out.op,tax)-reinvest;
   if(auto&&is(out.parentNI)&&is(ratio))out.fcfe=(out.parentNI-reinvest*Math.min(1,ratio))*split;
   out.notes.push(...[actual.daNote,actual.wcNote,
    !reported?'설비 유지비는 상각비와 같고 매출 증가액의 25%를 추가 투자하는 초기 가정이에요. 투자 답변으로 바꿀 수 있어요.':'공시 설비·무형자산 투자율을 출발점으로 사용해요.',
    '적용 순투자율 '+(100*delta).toFixed(2)+'%, 영업운전자금/매출 '+(100*actual.nwc/actual.sales).toFixed(2)+'%.'].filter(Boolean));
  }
  // A known regular DPS follows the same ±20% cash answer as the total, so the per-share path moves with it.
  const dividendScale=fixedDividend!==null&&observedDividend>0?fixedDividend/observedDividend:1;
  const regularDps=fixedDividend===null?null:f(actual.knownCommonDps,0,1e10)?actual.knownCommonDps*dividendScale:
   auto&&safe(units)?fixedDividend*z/units:null;
  const equivalent=(value)=>is(value)&&safe(units)?value*z/units:null;
  if(payout!==null&&is(out.eps))out.annualDps=retaining(out.eps,payout);
  else out.annualDps=regularDps;
  const monthEnd=i=>{
   const start=new Date(actual.end+'T00:00:00Z');
   return Number.isFinite(+start)?new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+i+1,0)).toISOString().slice(0,10):'';
  };
  function period(from,end){
   let net=0,biz=0,sales=0,dist=0,commonDiv=0;
   let haveNet=true,haveOp=true,haveDiv=true,haveCommon=true;
   for(let i=from;i<end;i++){
    const t=at(i+.5), weight=Math.max(0,i+1-Math.max(i,disclosedOnlyMonths))/12;
    sales+=t.sales/12;
    if(is(t.parent))net+=t.parent/12;else haveNet=false;
    if(is(t.op))biz+=t.op/12;else haveOp=false;
    if(fixedDividend!==null)dist+=fixedDividend*weight;
    else if(is(payout)&&is(t.parent))dist+=retaining(t.parent,payout)*weight;
    else haveDiv=false;
    const ep=epsBridge(t.common,t.parent);
    if(is(regularDps))commonDiv+=regularDps*weight;
    else if(is(ep)&&is(payout))commonDiv+=retaining(ep,payout)*weight;
    else haveCommon=false;
   }
   for(const event of dividendsKnown.filter(v=>v.date>monthEnd(from)&&v.date<=monthEnd(end))){
    dist+=event.amount;
    if(is(event.commonDps))commonDiv+=event.commonDps;else haveCommon=false;
   }
   // A boundary is the close of the preceding month. Q4 changes the cash
   // requirement in the same period as the sales that give rise to it.
   const closing=t=>x.targetOnly && x.alignWorkingCapital ?
     (t===0 ? actual.sales : at(t-.5).sales) : at(t).sales;
   const wc=is(actual.nwc)?actual.nwc*(closing(end)-closing(from))/actual.sales:null;
   const reinvest=operating&&is(wc)&&is(delta)?wc+sales*delta:null;
   const fcff=is(reinvest)&&haveOp&&is(tax)?biz-retaining(biz,tax)-reinvest:null;
   const fcfe=auto&&is(ratio)&&is(reinvest)&&haveNet?(net-reinvest*Math.min(1,ratio))*split:null;
   return {endingMonths:end,months:end-from,eps:haveNet?epsBridge(is(ordinary)?net*ordinary:null,net):null,
    dps:haveCommon?commonDiv:null,bookEps:haveNet?equivalent(net):null,bookDps:haveDiv?equivalent(dist):null,
    fcff,fcfe,parent:haveNet?net:null,op:haveOp?biz:null,reinvest,wc,sales,
    // Earnings before growth reinvestment: the base of the value after the forecast years.
    nopat:haveOp&&is(tax)?biz-retaining(biz,tax):null,commonNet:auto&&haveNet?net*split:null};
  }
  out.periods=[];
  if(growth!==null){
   for(let i=0;i+12<=months;i+=12)out.yearPath.push(period(i,i+12));
   if(Number.isInteger(months)&&months>=12){
    for(let i=0;i<months;){
     const end=i+(i===0&&months%12?months%12:12);
     out.periods.push(period(i,end));i=end;
    }
   }
  }
  if(auto){
   out.shareNote=actual.shareNote;
   out.cautions=[...(actual.cautions??[])];
   if(out.book&&actual.shareNote)out.bookRule+=' '+actual.shareNote;
   if(actual.reit&&!actual.periodConfirmed){
    out.cautions.push('리츠의 사업연도 길이가 확인되지 않았어요. 결산 개월 수를 먼저 골라야 연간 이익과 배당을 전망할 수 있어요.');
    out.book=null;out.eps=null;out.annualDps=null;out.periods=[];
   }
  }
  return out;
 }
 function seeds(kind,x,base={}){
  const q={}, reasons=[];
  if(!x||!plus(x.sales))return {values:q,reasons,notes:['양수인 전망 매출이 필요해요.']};
  const put=(k,v,label,s=plus)=>{if(s(v)){q[k]=v;reasons.push({key:k,value:v,label});}};
  const auto=base.automatic, notes=[...(x.cautions??[])], bal=base.balance, rates=['dcf','fcfe','reverse-dcf','ddm','rim'];
  const ev=kind.startsWith('ev-'), firm=ev||['dcf','reverse-dcf'].includes(kind);
  const business=!base.financial&&!base.reit;
  const timed=rates.includes(kind);
  const years=auto?x.periods??[]:x.yearPath??[];
  const median=a=>{if(!a||a.length<3)return null;const v=[...a].sort((l,r)=>l-r),i=Math.floor(a.length/2);return (v[i]+v[v.length-1-i])/2;};
  const margin=median(base.margins), operating=median(base.opMargins);
  const history='최근 '+(base.margins?.length??0)+'개 결산기 순이익률 중앙값';
  const shares=base.units??base.verifiedEndingCommon;
  const shareRule=base.shareNote||'공시 기말 유통 보통주 수 유지 가정';
  const tax=x.config?.taxCash??.25;
  const rateNote='시장 관측치가 아닌 무성장 비교 가정이에요. 초기 기업 할인율 9%, 주주 요구수익률 10%를 사용해요.';
  const yearList=(type,label,field)=>{
   if(years.length&&years.every(y=>is(y[type]))){
    q[field]=years.map(y=>y[type].toFixed(5)).join(', ');
    reasons.push({key:field,value:q[field],label});
   }
  };
  if(base.reit&&!base.periodConfirmed&&kind!=='pffo')return {values:q,reasons,notes};
  if((firm||kind==='fcfe'||kind==='psr')&&!business)
   return {values:q,reasons,notes:['금융사와 리츠는 일반 기업의 영업현금·순차입 구조로 자동 평가하지 않아요.']};
  if(auto&&timed){
   put('r',firm?9:10,firm?'기업 할인율 9% 비교 가정 · 직접 수정 가능':'주주 요구수익률 10% 비교 가정 · 직접 수정 가능');
   if(kind!=='reverse-dcf')put('g',0,'마지막 온전한 1년 수준 유지',is);
   notes.push('할인 기준은 '+base.end+'예요. '+(years.length?'순서대로 '+years.map(y=>y.months+'개월').join(' + ')+'을 반영해요. ':'')+'할인율과 장기 성장률은 비교 가정이에요.');
  }
  if(kind==='per')put('eps',x.eps,'같은 전망의 예상 EPS');
  if(kind==='per-normal'){
   const normal=base.normalEarnings;
   if(Array.isArray(normal)&&normal.length>=3&&normal.every(is)){
    put('earnings',normal.join(', '),'비교 가능한 연간 보통주 이익',Boolean);
    put('shares',base.weightedCommon,'공시 평균 주식 수',safe);
   }else if(auto&&is(margin)&&is(base.parentRatio)&&plus(x.sales)&&safe(shares)){
    const values=base.margins.map(m=>(x.sales*m*base.parentRatio).toFixed(5));
    put('earnings',values.join(', '),'예상 매출 × 과거 각 순이익률 × 지배주주 배분율. 동일 매출 수준으로 환산한 이익이에요.',Boolean);
    put('shares',shares,shareRule,safe);
    notes.push(history+'을 전망 매출에 적용해요. 경기 한 주기를 포함하는지 살펴보세요.');
   }
  }
  if(kind==='peg'&&plus(x.eps)&&plus(base.actualEPS)&&f(x.months,.001,48)&&x.eps>base.actualEPS)
   put('growth',100*((x.eps/base.actualEPS)**(12/x.months)-1),'같은 전망 EPS의 연환산 증가율');
  if(kind==='peg'&&!q.growth)notes.push('기준 EPS와 예상 EPS가 양수이고 성장할 때만 PEG를 자동 계산해요.');
  if(['ev-sales','psr'].includes(kind))put('base',x.sales,'같은 전망의 매출');
  if(kind==='ev-ebit')put('base',x.op,'같은 전망의 영업이익');
  if(kind==='ev-ebitda')put('base',x.ebitda,'예상 영업이익 + 상각비. '+(base.daNote||'공시 상각비율 유지'));
  if(firm||['psr','fcfe','nav','sotp'].includes(kind))put('shares',shares,shareRule,safe);
  if(kind==='fcfe'&&safe(shares)&&base.commonFraction>0&&base.commonFraction<1){
   q.shares=Math.round(shares*base.commonFraction);
   reasons.find(v=>v.key==='shares').label='전체 환산 주식 수에 보통주 비중을 곱해 분자와 같은 보통주 기준으로 조정했어요.';
  }
  if(auto&&(kind==='psr'||ev)){
   let mult=null, why='';
   if(kind==='psr'&&plus(margin)&&plus(base.parentRatio)){
    mult=margin*base.parentRatio/.10;why=history+' × 지배주주 비율 ÷ 10%';
   }
   if(ev&&is(tax)){
    if(kind==='ev-ebit'){mult=(1-tax)/.09;why='(1 − 영업세율) ÷ 9%';}
    if(kind==='ev-ebitda'&&plus(operating)&&is(base.da)){
     mult=operating/(operating+base.da/base.sales)*(1-tax)/.09;
     why='과거 영업이익률 중앙값을 상각 전 이익률로 나눈 비율 × (1 − 세율) ÷ 9%';
    }
    if(kind==='ev-sales'&&plus(operating)){mult=operating*(1-tax)/.09;why='영업이익률 중앙값 × (1 − 세율) ÷ 9%';}
   }
   put('multiple',mult,'무성장 환산 배수 · '+why);
   notes.push(q.multiple?'순투자 0, 이익 전액 현금화 가정으로 계산한 배수예요. 동종기업 거래 배수는 별도로 입력할 수 있어요. '+rateNote:'양의 정상 이익률이 부족해 같은 기준의 비교 배수를 직접 확인해 주세요.');
   if(ev)notes.push('영업세율 '+(tax*100).toFixed(2)+'%'+(is(x.config.taxRate)?' 유지.':' 가정.'));
  }
  if(['dcf','reverse-dcf'].includes(kind))yearList('fcff','영업이익 − 영업세금 − 순투자 − 운전자금 증가','flows');
  if(kind==='fcfe')yearList('fcfe','지배주주 순이익 − 귀속 재투자 + 순차입(0 가정), 주식 종류별 비례 배분','flows');
  if(auto&&['dcf','reverse-dcf','fcfe'].includes(kind)){
   notes.push(...x.notes);
   if(kind==='fcfe')notes.push('차입금 잔액 유지. 재투자 귀속률은 지배주주 이익 배분율(최대 100%)로 놓았어요.');
   else notes.push('영업세율 '+(tax*100).toFixed(2)+'%'+(is(x.config.taxRate)?' 유지.':' 가정. 적자에는 세금 환급을 넣지 않아요.'));
  }
  let debtMax=null,debtMin=null,componentBasis=null;
  if(firm){
   if(Array.isArray(base.enterpriseClaims)&&base.enterpriseClaims.length===4&&base.enterpriseClaims.every(v=>is(v)&&v>=0)){
    for(const [i,name] of ['cash','debt','preferred','nci'].entries())put(name,base.enterpriseClaims[i],'공시에서 확인한 기업가치 조정 항목',is);
   }else if(auto&&bal){
    const nonnegative=n=>is(n)&&n>=0;
    put('cash',bal.cash,'현금및현금성자산 전액을 비영업 현금으로 보는 가정',nonnegative);
    put('nci',bal.nci,'기준일 비지배지분 장부가 유지 · 별도는 0',nonnegative);
    if(safe(shares))put('preferred',0,'전체 환산 주식 수로 나눠 우선주를 따로 차감하지 않음',is);
    if(nonnegative(bal.debt))put('debt',bal.debt,is(bal.leases)?'차입금·사채 '+bal.borrowings.toFixed(1)+'억 원 + 리스부채 '+bal.leases.toFixed(1)+'억 원 (같은 공시 재무상태표)':'단기차입금 + 유동성 장기부채 + 사채 + 장기차입금',is);
    else if(nonnegative(bal.liabilities)){
     const limit=bal.liabilities-(nonnegative(bal.payables)?bal.payables:0);
     if(limit>=0){
      const observed=nonnegative(bal.debtFloor)&&bal.debtFloor>0&&bal.debtFloor<=limit?bal.debtFloor:0;
      debtMin=observed;
      debtMax=limit;
      // Total liabilities also hold provisions, deferred tax and (for groups with finance arms) deposits
      // and funding of the finance business. Without the disclosed interest-bearing total we do not
      // guess a point inside the range: the debt input stays empty and the method is held.
      notes.push((observed>0?'같은 날짜·범위의 공시 차입금 일부('+observed.toFixed(1)+'억 원)는 확인했지만, Finote가 사채·유동성 장기부채·리스부채까지 모은 총 이자부채는 아직 없어요. ':'Finote가 이 회사의 총 이자부채를 아직 모으지 못했어요. ')+
       '가능한 범위는 '+observed.toFixed(1)+'~'+limit.toFixed(1)+'억 원이라 임의의 값을 넣지 않고 계산을 보류해요. 확인한 총차입금을 직접 넣으면 계산할 수 있어요.');
     }
    }
   }
  }
  if(kind==='rim'&&(base.singleClass||auto&&x.book)){
   put('bps',x.startingBps,'기초 지배주주 자본 ÷ 기준 주식 수');
   yearList(auto?'bookEps':'eps','장부 변동에 사용한 지배주주 이익 ÷ 같은 주식 수','epsList');
   yearList(auto?'bookDps':'dps','같은 기간 배당 총액 ÷ 같은 주식 수','dpsList');
   if(auto)put('clean',true,'기타포괄손익·증자·자사주·주식 수 변동 없음',Boolean);
  }
  if(kind==='ddm'&&x.config?.dividendUnknown){
   notes.push('Finote가 이 회사의 배당 자료를 아직 모으지 못해 배당 전망을 비워 뒀어요. 최근 배당을 직접 넣으면 계산돼요.');
  }else if(kind==='ddm'){
   yearList('dps','기간별 주당 배당. 고정 배당 또는 흑자 이익 배당 비중 적용','dividends');
   if(x.knownDividends>0||auto)put('termBase',x.annualDps,'일회성 배당을 제외한 연간 경상 주당배당',is);
   if(auto&&x.payoutRule)notes.push(x.payoutRule);
  }
  if(auto&&kind==='nav'&&x.book&&bal&&[bal.assets,bal.liabilities,bal.nci].every(v=>is(v)&&v>=0)&&
    zeroNear(bal.assets-bal.liabilities-bal.nci,x.startingBook.parent/z)){
   const assets=bal.assets+x.book.additions-x.book.dividends;
   if(assets>0){
    put('parts','예상 장부자산 | '+assets.toFixed(6)+' | 100','기초 총자산 + 누적 지배이익 − 누적 배당',Boolean);
    put('parentDebt',bal.liabilities,'총부채 장부가 유지',is);put('parentClaims',bal.nci,'비지배지분 장부가 유지',is);
    notes.push('장부가 기준 NAV는 예상 BPS와 같아요. 별도 시가 평가가 필요하면 자산별 평가액으로 교체하세요.');
   }
  }
  if(auto&&kind==='sotp'&&business&&base.mix&&plus(x.sales)){
   // Segment revenue alone does not establish a comparable multiple.
   componentBasis=base.mix.map((row,i)=>({
    name:row.name,
    sales:base.segment?row.amount+(String(i)===base.segment.key?x.sales-base.sales:0):x.sales*row.ratio/100
   }));
   put('parentDebt',0,'사업별로 부채를 반영한 귀속 지분가치 기준',is);
   put('parentClaims',0,'지배주주 귀속분 기준',is);
   notes.push(base.mixPeriod+' 공시 매출 구성에 따른 추정이에요. 같은 배수는 매출을 한 번에 평가한 경우와 같아요.');
  }
  if(auto&&kind==='nav'&&x.book&&!q.parts&&plus(x.book.parent)){
   put('parts','예상 지배주주 순자산 | '+x.book.parent.toFixed(6)+' | 100','부채 차감 후 순장부가액',Boolean);
   put('parentDebt',0,'순자산에 반영 완료',is);put('parentClaims',0,'지배주주 기준',is);
   notes.push('시가 자료 없이 순장부가를 사용해 예상 BPS와 같아요.');
  }
  if(kind==='pffo'&&base.reit){
   if(plus(base.ffoPerShare)&&plus(x.sales))put('ffo',base.ffoPerShare*x.sales/base.sales,'입력한 연간 주당 FFO '+base.ffoPerShare+'원 × 예상 매출 배율 '+(x.sales/base.sales).toFixed(4));
   put('multiple',10,'유지투자 전 FFO 수익률 10% 가정의 역수');
   notes.push('기준 FFO는 실제 연간 주당 금액을 사용하세요. 부동산 처분손익과 상각을 조정하고 같은 정의의 비교 배수를 사용하세요.');
  }
  if(auto&&['dcf','fcfe','reverse-dcf'].includes(kind)&&q.flows){
   for(const y of years){
    const label=y.endingMonths+'개월까지의 '+y.months+'개월분';
    const adjustment=kind==='fcfe'?y.parent-y.fcfe/(base.commonFraction??1):y.reinvest;
    const line=kind==='fcfe'?'지배이익 '+y.parent.toFixed(2)+' − 귀속 재투자 '+adjustment.toFixed(2)+' 후 보통주 비중 '+(100*(base.commonFraction??1)).toFixed(2)+'%':'영업이익 '+y.op.toFixed(2)+' − 영업세금 '+retaining(y.op,tax).toFixed(2)+' − 순투자 '+(y.reinvest-y.wc).toFixed(2)+' − 운전자금 증가 '+y.wc.toFixed(2);
    reasons.push({key:'path',label:label+' · '+line+' = '+(kind==='fcfe'?y.fcfe:y.fcff).toFixed(2)+'억 원'});
   }
  }
  if(auto&&(ev||['per','peg','rim','ddm','fcfe','dcf','reverse-dcf','nav','sotp','psr','per-normal'].includes(kind))&&base.shareNote)notes.push(base.shareNote);
  const steady=auto&&years.length?(['dcf','reverse-dcf'].includes(kind)?years.at(-1).nopat:kind==='fcfe'?years.at(-1).commonNet:null):null;
  return {values:q,reasons,notes,debtMin,debtMax,componentBasis,periods:timed&&auto?years.map(y=>y.months):null,steady:is(steady)?steady:null};
 }
 return {derive,seeds,valid,validControls,policy};
})();
if(typeof module!=='undefined')module.exports=FinoteProjection;
