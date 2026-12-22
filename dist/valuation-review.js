'use strict';
// Use the same inputs as the calculators. Readiness is separate from suitability.
const FinoteReview=(()=>{
 const finite=Number.isFinite;
 const ids=()=>['pbr',...FinoteValuationLab.order];
 const keyFor={PER:'per',PBR:'pbr',EV:'ev-ebitda',SALES:'ev-sales',PSR:'psr',DCF:'dcf',RIM:'rim',DDM:'ddm',SOTP:'sotp',NAV:'nav',FFO:'pffo'};
 function explain(id,p,v){
  const {data:d,result,init}=v;
  if(!p)return '실적 전망이 보류됐어요. 기준 실적과 변화율을 먼저 확인해 주세요.';
  const {base:b,model:x}=p;
  if(p.peerSet&&'multiple' in d&&!(d.multiple>0))return '같은 기준의 비교기업 배수나 평가 입력이 더 필요해요.';
  if(finite(result.value)){
   if(init.benchmark?.kind==='peer')return '같은 월말을 맞춘 비교기업 배수를 반영했어요. '+(init.benchmark.warning||'');
   if(id==='rim')return x.startingBook?.type==='verified'?'기초 순자산과 예상 이익·배당을 함께 반영해요.':'공시 자본과 주식 수 가정으로 한 주의 순자산을 추정했어요.';
   if(id==='pbr')return (init.benchmark?'업종 배수':'1배 예시')+'로 예상 순자산을 비교해요.';
   if(id==='ddm')return x.config.payoutCash!=null?'배당 금액을 고정해 실적만 바꿔도 값은 같아요.':'이익 중 배당으로 줄 비중을 적용해요.';
   if(id==='nav')return '자산별 시가 대신 장부가를 쓴 추정치예요.';
   if(id==='peg')return '성장률 대비 배수예요. 단위는 원이 아니에요.';
   if(id==='per')return '예상한 한 주 이익에 업종 배수를 곱했어요.';
   if(id==='per-normal')return '여러 해의 이익 가운데 값을 기준으로 봐요.';
   if(id==='psr')return '예상 매출에 이익률 기반 배수를 적용했어요.';
   if(id==='pffo')return '입력한 운영 이익을 매출 변화에 맞춰 조정했어요.';
   if(id==='sotp')return '사업마다 계산한 지분가치를 합쳤어요.';
   if(id.startsWith('ev-'))return '가정한 배수로 사업 가치를 구하고 부채 등을 조정했어요.';
   return '예상 현금흐름을 현재 가치로 환산했어요.';
  }
  if(id==='pffo'&&!b.reit)return '임대 부동산의 운영 이익을 보는 리츠 전용 방법이에요.';
  if((b.financial||b.reit)&&(id.startsWith('ev-')||['psr','dcf','fcfe','reverse-dcf'].includes(id)))
   return '이 업종의 수익과 부채는 일반 기업과 달라 자동 비교에서 제외해요.';
  if(b.reit&&!b.periodConfirmed&&id!=='pffo')return '리츠 공시가 몇 개월치인지 정해야 1년 실적으로 바꿀 수 있어요.';
  if(id==='pffo')return '리츠의 최근 12개월 주당 운영 이익(FFO)을 입력해 주세요.';
  if(id==='sotp')return init.componentBasis?'사업마다 출처 있는 비교 배수 자료가 없어 자동 합산을 보류해요. 사업별 지분가치를 알면 직접 넣을 수 있어요.':'사업별 가치와 회사가 보유한 지분을 확인해야 해요.';
  if(id==='per'&&!finite(d.eps)){
   if(finite(x.eps)&&x.eps<=0)return '예상한 한 주 이익이 0 이하라 이익 배수를 적용할 수 없어요.';
   return finite(x.parentNI)?'보통주 이익 배분과 평균 주식 수가 있어야 한 주 이익을 구해요.':'예상 순이익과 지배주주에게 돌아갈 몫이 필요해요.';
  }
  if(id==='pbr'&&!(d.bps>0))return finite(d.bps)?'한 주의 순자산이 0 이하라 배수를 적용할 수 없어요.':'예상 순자산과 기말 주식 수를 확인해 주세요.';
  if(id==='peg'&&!(d.growth>0))return '기준과 예상 주당이익이 모두 양수이고 이익이 늘어야 해요.';
  if(id==='per-normal'&&!d.earnings)return '비교할 수 있는 여러 해의 이익 기록이 필요해요.';
  if(id==='reverse-dcf'&&!d.sharePrice)return '성장률을 역산하려면 비교할 한 주 가격을 입력해 주세요.';
  if(id==='ev-ebit'&&finite(x.op)&&x.op<=0)return '예상 영업이익이 0 이하라 이 배수를 적용할 수 없어요.';
  if(id==='ev-ebitda'&&finite(x.ebitda)&&x.ebitda<=0)return '상각 전 예상 이익이 0 이하라 이 배수를 적용할 수 없어요.';
  if('multiple' in d&&!(d.multiple>0))return ['per','pbr','per-normal'].includes(id)?
   '같은 시장·업종·기준월의 KOSIS 배수가 확인되지 않아 계산을 보류해요.':
   'Finote에 출처 있는 같은 기준의 업종 배수 자료가 아직 없어 모든 회사에서 이 방법의 자동 계산을 보류해요.';
  if(id==='rim'&&!(d.bps>0))return '출발 시점의 양수인 주당순자산이 필요해요.';
  if(id==='ddm'&&d.termBase===0)return '유지할 수 있는 주당배당이 0원이라 이 방식은 쓸 수 없어요.';
  if(d.flows?.at(-1)<=0&&d.flows)return '마지막 기간에 남는 현금이 0 이하라 이후 가치를 구할 수 없어요.';
  if(id==='ddm'&&p?.model?.config?.dividendUnknown)return 'Finote가 이 회사의 배당 자료를 아직 모으지 못했어요. 배당을 했는지 확인되지 않아 계산을 보류해요. 최근 배당을 직접 넣으면 계산돼요.';
  if(init.debtMax!=null&&d.debt==null)return 'Finote가 이 회사의 총 이자부채(차입금·사채·리스부채)를 아직 다 모으지 못했고, 가능한 범위('+init.debtMin.toLocaleString('ko-KR',{maximumFractionDigits:0})+'~'+init.debtMax.toLocaleString('ko-KR',{maximumFractionDigits:0})+'억 원)에 따라 결과가 크게 달라져 보류해요. 사업보고서의 총차입금을 넣으면 계산돼요.';
  if(result.error?.includes('보통주에 돌아가는 값'))return '계산한 보통주 몫이 0 이하라 양의 주당가치를 표시할 수 없어요.';
  const labels={shares:'주식 수',flows:'기간별 예상 현금흐름',parts:'자산별 가치와 지분',base:'예상 실적',epsList:'기간별 주당이익',dpsList:'기간별 주당배당',dividends:'주당배당 전망',r:'할인율',g:'장기 성장률',cash:'현금',debt:'이자부채',preferred:'우선주 몫',nci:'다른 주주의 몫',parentDebt:'본사 부채',parentClaims:'기타 권리'};
  const missing=Object.keys(labels).filter(k=>k in d&&d[k]==null).map(k=>labels[k]);
  return missing.length?'계산에 필요한 자료를 확인해 주세요 ('+missing.join('·')+').':result.error;
 }
 // Book value under the unsourced 35% comparison payout: the same projection with no dividend, so the
 // screen and report can show how much the assumption moves PBR and RIM. Shown when it moves 5% or more.
 const PAYOUT_MATERIAL=.05;
 function zeroPayout(c,id,p){
  if(!['pbr','rim'].includes(id)||!p?.model?.config?.dividendUnknown)return null;
  const base=valuationPreview(c,id,p).result.value;
  const model=FinoteProjection.derive(p.base,p.r,{...p.opts,payout:{choice:'manual',value:0}});
  const value=valuationPreview(c,id,{...p,model}).result.value;
  if(!finite(base)||!finite(value)||base<=0)return null;
  const diff=(value-base)/base;
  return {value,diff,material:Math.abs(diff)>=PAYOUT_MATERIAL};
 }
 function assess(c,p){
  const cyc=c.id==='ss'||traits(c).cyc;
  const list=ids().map(id=>{
   const v=valuationPreview(c,id,p),ready=finite(v.result.value);
   const excluded=id==='pffo'&&!p?.base.reit||((p?.base.financial||p?.base.reit)&&
    (id.startsWith('ev-')||['psr','dcf','fcfe','reverse-dcf'].includes(id)));
   // PEG divides by growth: below 5%/yr a small change in growth swings the ratio, so it is kept but not recommended.
   const slowPeg=id==='peg'&&ready&&finite(v.data.growth)&&v.data.growth>0&&v.data.growth<5;
   const weak=id==='per'&&(cyc||p?.base.financial)||id==='pbr'&&!v.init.benchmark||slowPeg;
   const impossible=p&&(excluded||v.result.error?.includes('보통주에 돌아가는 값')||
    id==='per'&&p.model.eps!=null&&p.model.eps<=0||id==='pbr'&&v.data.bps!=null&&v.data.bps<=0||
    v.data.flows?.at(-1)<=0&&!!v.data.flows||id==='ddm'&&v.data.termBase===0||
    id==='ev-ebit'&&p.model.op!=null&&p.model.op<=0||id==='ev-ebitda'&&p.model.ebitda!=null&&p.model.ebitda<=0);
   // A non-REIT never qualifies for P/FFO, even while the forecast is held.
   const reitOnly=id==='pffo'&&!(p?p.base.reit:/리츠|\bREIT\b/i.test(c?.name??''));
   const status=ready?(weak?'비추천':'사용 가능'):impossible||reitOnly?'적용 불가':'자료 부족';
   const held=!p&&typeof state!=='undefined'&&state.questions?.[c.id]?.focus==='hold';
   const reason=reitOnly?'임대 부동산의 운영 이익을 보는 리츠 전용 방법이에요.':held?'금융회사는 0보다 큰 기준 순이익이 있어야 전망을 계산할 수 있어요.':
    slowPeg?'예상 이익 증가율이 연 '+v.data.growth.toFixed(1)+'%로 낮아, 성장률이 조금만 달라져도 배수가 크게 흔들려요.':
    ready&&id==='per'&&weak?(cyc?'업황에 따라 이익이 크게 달라져 한 해 이익만으로 판단하기 어려워요.':'금융회사는 자본 대비 이익도 함께 확인하세요.'):explain(id,p,v);
   const zero=ready?zeroPayout(c,id,p):null;
   const payoutNote=zero?' 배당 자료 미수집 · 비교 가정 35%.'+(zero.material?' 배당을 0%로 보면 '+Math.round(zero.value).toLocaleString('ko-KR')+'원('+(zero.diff>0?'+':'')+(zero.diff*100).toFixed(1)+'%)이에요.':''):'';
   return {id,ready,state:status,reason:reason+payoutNote,value:v.result.value,unit:v.result.unit};
  });
  const priority=p?.base.reit?['pffo','ddm']:p?.base.financial||cyc?['pbr','rim']:['per','pbr'];
  const best=priority.map(id=>list.find(x=>x.id===id)).find(x=>x?.state==='사용 가능');
  if(best)best.state='추천';
  return list;
 }
 function impact(c,id,applied,result,touched=new Set(),multiples=null){
  const p=currentProjection(c);
  if(!p||!finite(result.value))return [];
  const current=valuationPreview(c,id,p),d=p.d,ss=c.id==='ss',rows=[];
  const financial=d.focus==='net', driver=financial?'순이익':d.segment?d.segment.name+' 매출':'매출';
  const rate=financial?p.r.netGrowth:p.r.growth;
  const signed=n=>(n>0?'+':'')+n.toLocaleString('ko-KR',{maximumFractionDigits:4})+'%';
  const unit=result.unit==='원'?'원':result.unit==='%'?'%':'';
  const fmt=v=>v.toLocaleString('ko-KR',{maximumFractionDigits:unit==='원'?0:4})+unit;
  const baseline=ss?{...d,answers:{...d.answers,sales:{kind:'same',value:0}}}:
   {...d,answers:{...d.answers,sales:'0'},edits:{...d.edits,sales:undefined}};
  const direct=ss?d.answers.sales.kind==='manual':d.edits.sales?.type==='manual';
  const labels=['많이 감소','조금 감소','비슷함','조금 증가','많이 증가'];
  const verbal=ss?(rate===0?'비슷함':labels[(Math.abs(rate)===SamsungSimple.magnitudes(SamsungSimple.baseline(c,FinoteLatestData.companies.ss).history)?.large?2:1)*Math.sign(rate)+2]):
   d.answers.sales==='unsure'?'과거 추세':labels[Number(d.answers.sales)+2];
  function compare(label,other){
   const before=currentProjection(c,{d:other});
   if(!before)return;
   const v=valuationPreview(c,id,before);
   // Keep every independent calculator override (including a selected industry factor).
   const z={...v.data};
   for(const k of Object.keys(applied)){
    if(k==='periods'||touched.has(k)||k==='multiple'||JSON.stringify(applied[k])!==JSON.stringify(current.data[k]))z[k]=applied[k];
   }
   if(id==='sotp'&&multiples&&v.init.componentBasis)z.parts=partsAt(v.init.componentBasis,multiples);
   const b=FinoteValuationMath.calculate(id,z);
   if(!finite(b.value)){rows.push(label+' · 비교 기준에서는 계산이 어려워요. '+b.error);return;}
   const diff=result.value-b.value;
   const change=unit==='원'?Math.round(result.value)-Math.round(b.value):diff;
   let why='';
   if(diff===0){
    if(id==='ddm'&&p.model.config.payoutCash!=null&&!touched.has('dividends'))why='배당액을 고정해서 실적이 달라도 받는 배당은 같아요.';
    else if(id==='per-normal'&&p.base.normalEarnings?.length>=3)why='여러 해의 공시 이익에서 가운데 값을 쓰기 때문에 이번 전망과 무관해요.';
    else if(touched.size)why='직접 입력한 값은 전망이 달라져도 그대로 써요.';
    else why='두 경우의 계산값이 같아요. 적용한 입력과 상쇄 효과를 확인하세요.';
   }else if(fmt(b.value)===fmt(result.value))why='반올림 전에는 차이가 있어요.';
   else{
    const delta=unit==='%'?fmt(Math.abs(change))+'p':fmt(Math.abs(change));
    why=delta+(change>0?' 높아졌어요.':' 낮아졌어요.');
    if(id==='per'&&!touched.has('eps'))why+=' 같은 배수에서 한 주 이익이 '+nf(z.eps,2)+'원에서 '+nf(applied.eps,2)+'원으로 바뀌었어요.';
    if(id==='pbr')why+=' 같은 배수에서 한 주 순자산이 '+nf(z.bps,2)+'원에서 '+nf(applied.bps,2)+'원으로 바뀌었어요.';
    if(id==='per'&&!financial&&p.base.op<0&&before.r.op>p.r.op&&diff<0&&!touched.has('eps'))why+=' 적자인 상태에서 비용 비율을 유지해 영업손실도 커졌어요.';
   }
   rows.push(label+' · '+fmt(b.value)+' → '+fmt(result.value)+'. '+why);
  }
  if(finite(rate)){
   const label=driver+' · '+(direct?'직접 입력':verbal||'내 답')+' (연 '+signed(rate)+')';
   if(rate===0)rows.push(label+'. 변화율을 0%로 둔 기준과 같아요.');
   else compare(label+' / 유지했을 때와 비교',baseline);
  }
  const options={net:'순이익률',payout:'배당',investment:'재투자'};
  for(const [key,name] of Object.entries(options)){
   if(!d.forecastAnswers?.[key]||!projectionQuestionAvailable(p,id,key))continue;
   const forecastAnswers={...d.forecastAnswers};delete forecastAnswers[key];
   compare(name+' · 기본값과 내 답 비교',{...d,forecastAnswers});
  }
  if(ss&&finite(d.horizon.costRate))compare('원가율 · 공시 비율과 내 답 비교',{...d,horizon:{...d.horizon,costRate:null}});
  if(finite(applied.multiple)&&finite(current.data.multiple)&&current.data.multiple!==applied.multiple){
   const original=FinoteValuationMath.calculate(id,{...applied,multiple:current.data.multiple});
   if(finite(original.value))rows.push('배수만 바꾼 영향 · '+nf(current.data.multiple,5)+'배 → '+nf(applied.multiple,5)+'배. 같은 실적에서 '+fmt(original.value)+' → '+fmt(result.value)+'.');
  }
  return rows;
 }
 function partsAt(basis,multiples){
  return basis.map((row,i)=>({name:row.name,value:Number((row.sales*multiples[i]).toFixed(5)),share:100}));
 }
 return {assess,keyFor,ids,impact,partsAt,zeroPayout};
})();
