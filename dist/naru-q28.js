'use strict';
// Opt-in only. Load after the naru-beta classic scripts. Inputs in KRW,
// engine statements in KRW 100 million, final per-share figures in KRW.
const NaruQ28 = (() => {
  const E = 1e8;
  const rates = Object.freeze([-10,-5,0,5,10,0,0]);
  const finite = Number.isFinite;
  const won = n => finite(n) ? n*E : null;
  function requireThat(test, message) { if (!test) throw new Error(message); }

  function groupAnswers(questions, answers, scale=1) {
    const groups = new Map(), states = Object.create(null);
    requireThat(finite(scale) && scale>0,'기준 비중 오류');
    for (const q of questions) {
      requireThat(q.id && !Object.hasOwn(states,q.id) && q.group && q.driver_key,'문항 ID 또는 요인 오류');
      const i=Object.hasOwn(answers,q.id) ? answers[q.id] : null;
      requireThat(i===null || Number.isInteger(i) && i>=0 && i<7,'선택지 오류');
      const pct=i===null ? 0 : rates[i];
      states[q.id]={index:i,status:i===null?'미응답':i===5?'모름':i===6?'건너뛰기':i===2?'유지':'선택',pct};
      const g=groups.get(q.group) || {name:q.group,base:q.base_won,keys:[],factor:1};
      requireThat(finite(q.base_won) && q.base_won>0 && q.base_won===g.base,'사업 금액 불일치');
      requireThat(!g.keys.includes(q.driver_key),'중복 요인');
      g.keys.push(q.driver_key);
      requireThat(!(g.keys.includes('volume') && g.keys.some(k=>['buyers','frequency','basket'].includes(k))),'총량과 구성요인 중복');
      g.factor*=1+pct/100;
      groups.set(q.group,g);
    }
    requireThat(Object.keys(answers).every(k=>Object.hasOwn(states,k)),'지원하지 않는 과거 문항');
    const steps=Array.from(groups.values(), g=>({...g,amount:g.base*scale,delta:g.base*scale*(g.factor-1)}));
    return {states,steps};
  }
  function operatingDelta(step, policy, sales, op) {
    const rule=policy.groups?.[step.name] || policy;
    if (!rule.ok || rule.rule==='hold') return null;
    if (rule.rule==='margin' && rule.variableWon===undefined) return step.delta*op/sales;
    const base=rule.variableBaseWon ?? sales;
    requireThat(['fixedDep','linked','margin'].includes(rule.rule) && finite(base) && base>0 &&
      finite(rule.variableWon) && rule.variableWon>=0,'변동비 근거 누락');
    return step.delta*(1-rule.variableWon/base);
  }

  // Q2.9 opt-in. Work on the session's copy. Financial evidence never changes the catalog.
  function reconcile(b,h,d) {
    const v=d.verifiedStatement;
    if(!v) return;
    requireThat((v.issued==null && v.own==null || v.common!=null) &&
      (v.parentWon==null || v.netWon!=null) &&
      (d.parentWon==null || v.parentWon==null || Math.abs(v.parentWon-d.parentWon)<1),
      '추가 근거의 필수값 또는 귀속 금액 오류');
    requireThat(h.end===v.end && b.end===v.end && h.scope===v.scope &&
      h.receipts.includes(v.receipt) && v.receipt===d.receipt &&
      typeof v.source==='string' && v.source.trim().length>0,'추가 근거의 기간·범위·출처 오류');
    if(v.netWon!=null) {
      requireThat(finite(v.netWon) && finite(b.net) && Math.abs(won(b.net)-v.netWon)<=10000,'공시 순이익 대조 오류');
      b.net=v.netWon/E;
    }
    if(v.parentWon!=null) {
      requireThat(finite(v.parentWon) && finite(b.net) && b.net!==0,'귀속 이익 대조 오류');
      b.parentNI=v.parentWon/E;
      b.parentRatio=d.allocation==='fixedMinority'?null:b.parentNI/b.net;
      requireThat(b.parentRatio===null?b.annualDifference===true:b.parentRatio>0&&b.parentRatio<=1.5,'지배주주 배분 오류');
    }
    if(v.common!=null || v.observedCommon!=null) {
      const {issued,own,common,preferred=0,additionalCommon=0,splitFactor=1,preferredExtra=0}=v;
      const observed=v.observedCommon!=null;
      if(observed) {
        requireThat([issued,own,common].every(n=>n==null) && Number.isSafeInteger(v.observedCommon) &&
          v.observedCommon>0 && splitFactor===1 && !additionalCommon &&
          typeof v.shareSource==='string' && v.shareSource.startsWith('https://') &&
          /^\d{4}-\d{2}-\d{2}$/.test(v.observedOn) && v.observedOn>v.end,'후속 유통주식 수 근거 오류');
      } else {
        requireThat([issued,own,common].every(Number.isSafeInteger) && own>=0 &&
          issued-own===common && common>0,'유통 수량 또는 배분 오류');
      }
      requireThat([preferred,additionalCommon,splitFactor].every(Number.isSafeInteger)
        && preferred>=0 && additionalCommon>=0 && splitFactor>0 &&
        finite(preferredExtra) && preferredExtra>=0 && (!preferredExtra||preferred>0),'유통 수량 또는 배분 오류');
      const ordinary=observed?v.observedCommon:(common+additionalCommon)*splitFactor, units=ordinary+preferred;
      const equity=v.equityWon??b.book?.parent;
      requireThat(Number.isSafeInteger(units)&&finite(equity)&&equity>0,'자본 또는 환산 분모 오류');
      if(preferred) requireThat(v.equalResidual===true && splitFactor===1,'우선주 잔여 권리 확인 필요');
      b.automatic=true;b.dateKnown=true;
      b.book={type:'verified',common:ordinary,preferred,total:units,asOf:v.end,parent:equity,bps:equity/units,source:v.source};
      b.units=units;b.verifiedEndingCommon=ordinary;b.weightedCommon=ordinary;
      b.equivalentEPS=false;b.singleClass=preferred===0;b.ordinaryRatio=ordinary/units;
      b.commonFraction=ordinary/units;
      b.forecastPreferenceWon=preferredExtra*preferred;
      b.shareNote=b.epsShareNote='전망 기간 보통주 '+ordinary.toLocaleString('ko-KR')+'주와 우선주 '+
        preferred.toLocaleString('ko-KR')+'주 유지 가정. '+(v.shareNote||'기준일 이후 추가 변동 제외.');
    }
    if(v.dividendWon!=null){
      requireThat(finite(v.dividendWon)&&v.dividendWon>=0&&!(b.confirmedDividends||[]).length,'배당 중복 또는 금액 오류');
      b.annualParentDividend=v.dividendWon/E;
      b.dividendBaseParentNI=b.parentNI;
      b.knownCommonDps=null;
      b.dividendLabel=v.dividendNote||'공시한 배당 총액 유지 가정';
    }
    if(v.bridge){
      const z=v.bridge;
      requireThat([z.pretaxWon,z.taxWon,z.discontinuedWon].every(finite) && finite(v.netWon) &&
        Math.abs(z.pretaxWon-z.taxWon+z.discontinuedWon-v.netWon)<1 &&
        z.pretaxWon>0 && z.taxWon>=0 && z.taxWon/z.pretaxWon<=.6 &&
        b.annualDifference && !b.financial && b.automatic,'계속영업 공시 대조 오류');
      b.continuingOnly={pre:z.pretaxWon/E,tax:z.taxWon/E};
    }
  }

  function open(company, input) {
    requireThat(typeof input.code==='string' && /^\d{6}$/.test(input.code) && company.code===input.code && ['Q2.8','Q2.9'].includes(input.version),'기업 또는 버전 오류');
    const data=structuredClone(input);
    const original=FinoteBusiness.prepare(company), {h}=original;
    const p={...original.p,base:{...original.p.base}};
    // Avoid replacing disclosed attributable profit with the balance-sheet equity fraction.
    if (finite(data.parentWon)) {
      const b=p.base;
      b.parentNI=data.parentWon/E;
      b.parentRatio=data.allocation==='ratio' ? b.parentNI/b.net : null;
      requireThat(b.parentRatio===null ? b.annualDifference===true :
        finite(b.parentRatio) && b.parentRatio>0 && b.parentRatio<=1.5,'지배주주 배분 근거');
      b.cautions=(b.cautions||[]).filter(s=>!s.includes('지배주주 자본 비중'));
    }
    const e=data.commonEvidence;
    if(e) {
      const b=p.base;
      requireThat(e.common===true && b.book?.type==='proxy' && b.book.total===e.prior &&
        b.book.asOf===e.date && e.date===h.end && e.receipt===data.receipt &&
        [e.issued,e.own,e.end].every(Number.isSafeInteger) && e.own>=0 && e.end>0 &&
        e.issued-e.own===e.end,'기말 보통주 대조 실패');
      // Future EPS uses the unchanged period-end outstanding count. Historical EPS is untouched.
      b.book={...b.book,total:e.end,bps:b.book.parent/e.end,source:e.source,type:'verified'};
      b.verifiedEndingCommon=e.end;
      b.units=e.end;
      b.singleClass=true;
      b.equivalentEPS=true;
      b.shareNote=b.epsShareNote='사업보고서 기말 유통 보통주 '+e.end.toLocaleString('ko-KR')+
        '주를 전망 기간 내내 유지해요. 과거 가중평균과 다를 수 있어요.';
    }
    if(data.version==='Q2.9') reconcile(p.base,h,data);
    const ctx={...original,p};
    const questions=data.questions.filter(q=>q.active);
    groupAnswers(questions,{});
    const sales=won(h.row[1]), op=won(h.row[2]);
    const rule=data.cost;
    const matches=h.scope===data.engineScope && h.end===data.engineEnd &&
      h.receipts.includes(data.receipt) && sales>0 && finite(op) &&
      finite(data.engineSalesWon) && finite(data.engineOpWon) && Math.abs(sales-data.engineSalesWon)<1 && Math.abs(op-data.engineOpWon)<1;
    const reference=FinoteBusiness.compute(ctx,{});
    const baseline={...p,model:reference.x,r:reference.scenario};
    const token=Symbol(), cache=new WeakMap();
    function project(answers={}) {
      const joined=matches && data.align;
      const {states,steps}=groupAnswers(questions,answers,joined ? data.scale : 1);
      const ds=steps.reduce((s,g)=>s+g.delta,0);
      const gross={states,steps,salesWon:(joined?sales:data.sales)>0 ? (joined?sales:data.sales)+ds:null,
        salesDeltaWon:ds,opWon:null,pretaxWon:null,parentWon:null,netWon:null,commonWon:null,eps:null,bps:null};
      function hold(reason){return Object.freeze({...gross,reason,token,projection:null});}
      if (!questions.length) return hold('채택 문항 없음');
      if (!matches) return hold('공시 버전·범위·기준 금액 대조 필요');
      if (!joined) return hold(data.alignmentNote || '기간·범위·공시 확인 필요');
      if (!(gross.salesWon>0)) return hold('매출 범위 초과');
      let change=0;
      for (const step of steps) {
        // A blocked group may not suppress unrelated, verified unit sensitivities.
        if (!step.delta) continue;
        const increment=operatingDelta(step,rule,sales,op);
        if (!finite(increment)) return hold('해당 사업의 비용·계약 확인 필요');
        change+=increment;
      }
      const scenario={...reference.scenario,sales:gross.salesWon/E,op:(op+change)/E,targetOnly:true,
        holdExceptionalBridge:data.holdExceptionalBridge===true};
      const x=FinoteProjection.derive(p.base,scenario,{});
      if(data.version==='Q2.9' && (data.verifiedStatement?.common || data.verifiedStatement?.observedCommon)){
        x.sharesRule=p.base.shareNote;
        if(x.book) x.bookRule='공시 자본에 누적 지배주주 이익을 더하고 배당을 뺀 뒤, 전망에 적용한 주식 수로 나눠요. 별도 자본 변동은 반영하지 않아요.';
      }
      if(data.version==='Q2.9'&&data.verifiedStatement?.dividendNote) x.payoutRule=data.verifiedStatement.dividendNote;
      return Object.freeze({...gross,token,opWon:won(scenario.op),netWon:won(x.ni),parentWon:won(x.parentNI),
        pretaxWon:won(x.netParts?.pretax ?? (finite(p.base.pretax) ? p.base.pretax+change/E : null)),commonWon:won(x.commonNI),
        eps:x.eps,bps:x.book?.bps??null,projection:{...p,model:x,r:scenario}});
    }
    function methods(result) {
      requireThat(result.token===token,'다른 분석의 전망');
      if(cache.has(result)) return cache.get(result);
      const list=FinoteReview.assess(company,result.projection || baseline).map(m=>{
        const allowed=m.ready && m.unit==='원' && ['추천','사용 가능'].includes(m.state);
        const preferred=allowed && data.recommended===m.id && !!result.projection;
        return {...m,value:m.value??null,referenceOnly:!result.projection,
          state:preferred?'추천':m.state==='추천'?'사용 가능':m.state,
          reason:preferred?data.recommendationReason+' '+m.reason:m.reason};
      });
      list.forEach(Object.freeze);cache.set(result,Object.freeze(list));return list;
    }
    function evaluate(result, method=data.recommended) {
      requireThat(result.token===token,'다른 분석의 전망');
      if (!result.projection || !method) return {method,value:null,reason:result.reason||'추천 보류'};
      const entry=methods(result).find(m=>m.id===method);
      requireThat(entry,'평가법 오류');
      const v=valuationPreview(company,method,result.projection);
      return {method,value:v.result.value??null,unit:entry.unit,reason:entry.reason,state:entry.state,
        inputs:v.data,steps:v.result.steps||[],warnings:v.result.warnings||[]};
    }
    function report(result,method=data.recommended) {
      const valuation=evaluate(result,method), x=result.projection?.model;
      return {code:data.code,version:data.version,period:data.period,target:data.target_period,
        basis:data.alignmentNote,...(data.version==='Q2.9'?{statement:data.verifiedStatement||null,limitations:data.caveat||null}:{}),company:data.name,scope:data.engineScope,engineReceipts:data.engineReceipts,receipt:data.receipt,method,valuation,answers:result.states,
        allocation:data.allocation,businesses:result.steps,salesWon:result.salesWon,opWon:result.opWon,netWon:result.netWon,pretaxWon:result.pretaxWon,parentWon:result.parentWon,
        commonWon:result.commonWon,eps:result.eps,bps:result.bps,cost:rule,
        assumptions:[x?.sharesRule,x?.netRule,x?.bookRule,x?.payoutRule].filter(Boolean),
        note:'가정에 따른 계산값입니다. 같은 사업의 답변은 서로 영향을 주므로 개별 효과의 합이 전체와 다를 수 있어요.'};
    }
    function effect(result,id,method=data.recommended) {
      requireThat(Object.hasOwn(result.states,id),'누락된 문항');
      const prior=project({...Object.fromEntries(Object.entries(result.states).map(([k,v])=>[k,v.index])),[id]:2});
      const delta=(a,b)=>finite(a)&&finite(b)?a-b:null;
      const after=evaluate(result,method), before=evaluate(prior,method);
      return {id,method,choice:result.states[id],scope:questions.find(q=>q.id===id).scope,
        sales:delta(result.salesWon,prior.salesWon),op:delta(result.opWon,prior.opWon),
        value:delta(after.value,before.value),unit:after.unit??null};
    }
    return {project,methods,evaluate,report,effect};
  }
  return {rates,groupAnswers,operatingDelta,open};
})();
