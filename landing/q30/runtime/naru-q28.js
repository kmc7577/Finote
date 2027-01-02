'use strict';
// Opt-in only. Load after the naru-beta classic scripts. Inputs in KRW,
// engine statements in KRW 100 million, final per-share figures in KRW.
const NaruQ28 = (() => {
  const E = 1e8;
  const legacyRates = Object.freeze([-10,-5,0,5,10,0,0]);
  const finite = Number.isFinite;
  const won = n => finite(n) ? n*E : null;
  function requireThat(test, message) { if (!test) throw new Error(message); }

  // A Q4 company cannot silently inherit the Q3 practice scale.
  function movement(q, index, q4) {
    if (!q4) return index===null ? 0 : legacyRates[index];
    const c=q.calibration, r=c?.rates;
    requireThat(c?.why && c.source && c.method && c.version && Array.isArray(r) &&
      r.length===7 && r.every(finite) && r[0]>-1 && r[0]<r[1] && r[1]<0 &&
      r[2]===0 && r[3]>0 && r[3]<r[4] && r[5]===0 && r[6]===0,
      '답변 폭과 산정 근거를 확인해 주세요.');
    return index===null ? 0 : r[index]*100;
  }
  function groupAnswers(questions, answers, scale=1, q4=false) {
    const groups = new Map(), states = Object.create(null);
    requireThat(finite(scale) && scale>0,'기준 비중 오류');
    for (const q of questions) {
      requireThat(q.id && !Object.hasOwn(states,q.id) && q.group && q.driver_key,'문항 ID 또는 요인 오류');
      const i=Object.hasOwn(answers,q.id) ? answers[q.id] : null;
      requireThat(i===null || Number.isInteger(i) && i>=0 && i<7,'선택지 오류');
      const pct=movement(q,i,q4);
      states[q.id]={index:i,status:i===null?'미응답':i===5?'모름':i===6?'건너뛰기':i===2?'유지':'선택',pct};
      const g=groups.get(q.group) || {name:q.group,base:q.base_won,keys:[],factor:1};
      requireThat(finite(q.base_won) && q.base_won>0 && q.base_won===g.base,'사업 금액 불일치');
      requireThat(!g.keys.includes(q.driver_key),'중복 요인');
      g.keys.push(q.driver_key);
      requireThat(!(g.keys.includes('volume') && g.keys.some(k=>['buyers','frequency','basket'].includes(k))),'총량과 구성요인 중복');
      if (q4) {
        requireThat(['quantity','price','spend','balance'].includes(q.axis),'실적 요인 구분 오류');
        const isQ=q.axis==='quantity';
        if (isQ) g.quantity=(g.quantity??1)*(1+pct/100);
        else {
          requireThat(!g.unitAxis,'금액 요인 중복');
          g.unitAxis=q.axis;
          g.unitFactor=1+pct/100;
        }
      }
      if (q.segments) {
        requireThat(q4 && scale===1 && q.segments.length===2,'세부 매출 범위 오류');
        g.segments ??= q.segments.map(({title,base})=>({title,base,quantity:1,unit:1}));
        let weighted=0;
        for (const [n,s] of q.segments.entries()) {
          const part=g.segments[n];
          requireThat(part.title===s.title && part.base===s.base && finite(s.base) && s.base>0,'세부 금액 불일치');
          const factor=i===null ? 1 : 1+s.rates[i];
          requireThat(finite(factor) && factor>0,'세부 변화 폭 오류');
          part[q.axis==='quantity'?'quantity':'unit']*=factor;
          weighted+=s.base*(factor-1);
        }
        requireThat(Math.abs(weighted/g.base-pct/100)<1e-10 && g.segments.reduce((t,s)=>t+s.base,0)===g.base,'가중 변화 폭 불일치');
      }
      g.factor*=1+pct/100;
      groups.set(q.group,g);
    }
    requireThat(Object.keys(answers).every(k=>Object.hasOwn(states,k)),'지원하지 않는 과거 문항');
    for (const g of groups.values()) if (g.segments) {
      const inputs=questions.filter(q=>q.group===g.name);
      requireThat(inputs.length===2 && inputs.every(q=>q.segments) && g.quantity!=null && g.unitFactor!=null,'세부 수량과 가격을 함께 확인해 주세요');
      // Apply each price to its own quantity, then sum the sales once.
      g.factor=g.segments.reduce((sum,s)=>sum+s.base*s.quantity*s.unit,0)/g.base;
    }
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

  // Only replace an undated annual fallback. The catalog amount and receipt still
  // have to match. Both periods must be whole fiscal years, two years apart.
  function fiscalHorizon(h,d) {
    const f=d.fiscalWindow;
    if(!f) return h;
    const y=h.row[0], month=f.endMonth;
    requireThat(h.kind==='annual' && h.dateKnown===false && h.end===y+'-12-31' &&
      Number.isInteger(y) && Number.isInteger(month) && month>=1 && month<12 &&
      h.receipts.includes(d.receipt) && d.receipt===f.receipt && f.scope===h.scope &&
      typeof f.source==='string' && f.source.trim() && d.align,'결산 근거 오류');
    const end=n=>new Date(Date.UTC(n,month,0)).toISOString().slice(0,10);
    const start=new Date(Date.UTC(y-1,month,1)).toISOString().slice(0,10);
    requireThat(f.start===start && d.engineEnd===end(y) && f.target===end(y+2) &&
      d.verifiedStatement?.end===d.engineEnd && d.verifiedStatement?.common>0 &&
      f.target.slice(0,4)==='2027','결산 기간 오류');
    return {...h,end:d.engineEnd,target:f.target,dateKnown:true,months:24};
  }

  // Keep the historical row intact. Only the two future fiscal years use the
  // stated operating add-back and current-period tax expense assumption.
  function planningBase(b,h,d) {
    const n=d.planning, v=d.verifiedStatement;
    if(!n) return;
    requireThat(h.kind==='annual' && h.dateKnown===true && h.months===24 &&
      b.automatic===true && !b.financial && !v?.bridge && d.allocation==='ratio' &&
      [v?.parentWon,v?.netWon,n.pretaxWon,n.taxWon,n.currentTaxWon,n.expenseWon,
       n.operatingWon,n.expenseCeilingWon].every(finite) &&
      n.pretaxWon-n.taxWon===v.netWon && n.currentTaxWon>=0 &&
      n.expenseWon>=0 && n.expenseWon<=n.expenseCeilingWon &&
      n.expenseCeilingWon<=won(b.sales)-n.operatingWon &&
      n.operatingWon===d.op && Math.abs(won(b.op)-n.operatingWon)<=10000 &&
      typeof n.source==='string' && n.source.trim() && typeof n.note==='string' &&
      n.note.trim() && finite(b.parentRatio) && b.parentRatio>0,'미래 손익 조정 근거 오류');
    if(finite(b.pretax)) requireThat(Math.abs(won(b.pretax)-n.pretaxWon)<=10000,'세전손익 대조 오류');
    b.op=(n.operatingWon+n.expenseWon)/E;
    b.pretax=(n.pretaxWon+n.expenseWon)/E;
    b.tax=n.currentTaxWon/E;
    b.net=b.pretax-b.tax;
    b.parentNI=b.net*b.parentRatio;
    b.annualDifference=true;
    b.fixedCurrentTax=true;
  }

  // A September update and a paid common issue. The catalog filing remains
  // the identity check, while the new filing is mandatory for the roll-forward.
  function rollForward(h,b,d) {
    const r=d.rollForward, issuance=r.additionalCommon>0;
    requireThat(!d.fiscalWindow && !d.planning && !d.commonEvidence && !d.verifiedStatement &&
      h.kind==='annual' && h.dateKnown && h.end==='2025-12-31' && h.scope===r.scope &&
      h.receipts.includes(d.receipt) && r.end==='2026-09-30' && r.receipt!==d.receipt &&
      r.receipts.length===2 && r.receipts.includes(r.receipt) && r.receipts.includes(d.receipt) &&
      /^2026(10|11|12)\d{8}$/.test(r.receipt) && r.source?.trim() && !b.financial,'분기 출처 오류');
    const rows=[r.annual,r.recent,r.previous];
    requireThat(rows.every(a=>Array.isArray(a) && a.length===6 && a.every(Number.isSafeInteger) &&
      a[0]>0 && a[2]-a[3]===a[4] && a[4]===a[5]) &&
      [0,1,4].every((j,i)=>Math.abs(r.annual[j]-won(h.row[i+1]))<=10000),'연간·분기 합계 오류');
    const amounts=[r.salesWon,r.opWon,r.pretaxWon,r.taxWon,r.netWon,r.parentWon];
    requireThat(amounts.every((x,i)=>x===r.annual[i]+r.recent[i]-r.previous[i]) &&
      d.sales===r.salesWon && d.op===r.opWon && d.parentWon===r.parentWon &&
      r.taxWon>=0 && (issuance ? r.netWon<0 && r.pretaxWon<0 && r.dividendWon===0 :
        r.netWon>0 && r.pretaxWon>0 && r.taxWon/r.pretaxWon<=.6 &&
        r.dividendWon>=0 && r.dividendWon<=r.parentWon),'최근 네 분기 대조 오류');
    const fees=r.issueFeesWon??0;
    requireThat([r.common,r.issued,r.own,r.additionalCommon,r.equityWon,r.issuePriceWon,fees,
        r.forecastCommon,r.adjustedEquityWon,r.proceedsWon].every(Number.isSafeInteger) &&
      r.common>0 && r.own>=0 && r.issued-r.own===r.common && r.additionalCommon>=0 &&
      r.common+r.additionalCommon===r.forecastCommon && r.equityWon>0 &&
      r.proceedsWon===r.issuePriceWon*r.additionalCommon &&
      fees>=0 && r.equityWon+r.proceedsWon-fees===r.adjustedEquityWon && r.shareNote?.trim() &&
      (issuance ? r.issuePriceWon>0 && fees<r.proceedsWon &&
      /^2026-(10|11|12)-[0-3]\d$/.test(r.paidDate) &&
      Number.isFinite(Date.parse(r.paidDate)) && new Date(r.paidDate).toISOString().slice(0,10)===r.paidDate &&
      r.paidDate<=r.asOf && r.asOf<='2026-12-31' : fees===0 && r.issuePriceWon===0 && r.paidDate==null),'납입 또는 자본 조정 오류');
    Object.assign(b,{sales:r.salesWon/E,op:r.opWon/E,net:r.netWon/E,pretax:r.pretaxWon/E,
      tax:r.taxWon/E,end:r.end,dateKnown:true,automatic:true,annualDifference:true,
      da:null,capexPpe:null,capexIntangible:null,nwc:null,actualEPS:null,sameEpsWindow:false,
      fixedCurrentTax:issuance});
    d.verifiedStatement={...r,receipt:d.receipt,equityWon:r.adjustedEquityWon,quarterReceipt:r.receipt};
    return {...h,kind:'ttm',end:r.end,months:15,receipts:r.receipts,row:[2026,b.sales,b.op,b.net]};
  }

  function open(company, input) {
    requireThat(typeof input.code==='string' && /^\d{6}$/.test(input.code) && company.code===input.code && ['Q2.8','Q2.9','Q2.9.1'].includes(input.version),'기업 또는 버전 오류');
    const data=structuredClone(input);
    const original=FinoteBusiness.prepare(company), update=data.version==='Q2.9.1';
    const dated=update ? fiscalHorizon(original.h,data) : original.h;
    const p={...original.p,base:{...original.p.base}};
    const rolled=update && !!data.rollForward;
    let h=rolled ? rollForward(dated,p.base,data) : dated;
    // Reconcile only a reviewed statement, never the original company singleton.
    if(data.statementCorrection) {
      const a=data.statementCorrection;
      const {engineSalesWon:sales,engineOpWon:op}=data;
      requireThat(data.modelVersion==='Q4.9' && !rolled && !data.planning &&
        h.end===data.engineEnd && h.scope===data.engineScope && h.receipts.includes(data.receipt) &&
        Math.abs(won(h.row[1])-a.previousSales)<1 && Math.abs(won(h.row[2])-a.previousOp)<1 &&
        [sales,op,a.cogs,a.sga,a.pretax,a.tax,a.net].every(Number.isSafeInteger) &&
        a.source && sales-a.cogs-a.sga===op && a.pretax-a.tax===a.net &&
        Math.abs(won(p.base.net)-a.net)<10000,'손익계산서 교체 근거 불일치');
      Object.assign(p.base,{sales:sales/E,op:op/E,net:a.net/E,tax:a.tax/E,pretax:a.pretax/E});
      h={...h,row:[h.row[0],sales/E,op/E,a.net/E]};
    }
    if(h!==original.h) {
      p.h=h;
      Object.assign(p.base,{end:h.end,dateKnown:true,annualDifference:true});
    }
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
    if(data.version!=='Q2.8') reconcile(p.base,h,data);
    if(rolled) data.verifiedStatement=data.rollForward;
    if(update) planningBase(p.base,h,data);
    const ctx={...original,h,p};
    const questions=data.questions.filter(q=>q.active);
    const q4=data.modelVersion==='Q4.9';
    requireThat(q4 || (!data.modelVersion && !questions.some(q=>q.calibration)), '계산 자료 버전 오류');
    if(q4) requireThat(questions.length && questions.every(q=>q.calibration?.horizon===h.months),
      '전망 기간과 답변 폭의 기준이 달라요.');
    groupAnswers(questions,{},1,q4);
    const sales=won(h.row[1]), op=won(h.row[2]);
    const rule=data.cost;
    const planned=update && !!data.planning;
    const operating=planned ? won(p.base.op) : op;
    if(planned && data.planning.expenseWon) requireThat(finite(rule.variableWon) && rule.rule==='linked' &&
      rule.variableBaseWon===data.sales && !rule.groups,'조정 비용의 연동 범위 오류');
    const matches=h.scope===data.engineScope && h.end===data.engineEnd &&
      h.receipts.includes(data.receipt) && sales>0 && finite(op) &&
      finite(data.engineSalesWon) && finite(data.engineOpWon) && Math.abs(sales-data.engineSalesWon)<1 && Math.abs(op-data.engineOpWon)<1;
    const reference=FinoteBusiness.compute(ctx,{});
    const baseline={...p,model:reference.x,r:reference.scenario};
    const token=Symbol(), cache=new WeakMap();
    function project(answers={}) {
      const joined=matches && data.align;
      const {states,steps}=groupAnswers(questions,answers,joined ? data.scale : 1,q4);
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
        if(q4) {
          const q=(step.quantity??1)-1, p=(step.unitFactor??1)-1;
          step.quantityDelta=step.amount*q;
          step.unitDelta=step.amount*p;
          step.interaction=step.segments ? step.segments.reduce((sum,s)=>sum+s.base*(s.quantity-1)*(s.unit-1),0) : step.amount*q*p;
          step.opDelta=step.costDelta=0;
        }
        if (!step.delta) continue;
        const increment=operatingDelta(step,rule,sales,op);
        if (!finite(increment)) return hold('해당 사업의 비용·계약 확인 필요');
        if(q4) {
          step.opDelta=increment;
          step.costDelta=step.delta-increment;
          if(rule.groups?.[step.name]?.segment)
            step.companyMarginDelta=step.delta*op/sales;
        }
        change+=increment;
      }
      const scenario={...reference.scenario,sales:gross.salesWon/E,op:(operating+change)/E,targetOnly:true,alignWorkingCapital:q4,
        holdExceptionalBridge:data.holdExceptionalBridge===true};
      const x=FinoteProjection.derive(p.base,scenario,{});
      if(data.version!=='Q2.8' && (data.verifiedStatement?.common || data.verifiedStatement?.observedCommon)){
        x.sharesRule=p.base.shareNote;
        if(x.book) x.bookRule='공시 자본에 누적 지배주주 이익을 더하고 배당을 뺀 뒤, 전망에 적용한 주식 수로 나눠요. 별도 자본 변동은 반영하지 않아요.';
      }
      if(data.version!=='Q2.8'&&data.verifiedStatement?.dividendNote) x.payoutRule=data.verifiedStatement.dividendNote;
      if(rolled && data.rollForward.additionalCommon>0) {
        x.netRule='최근 네 분기의 영업 외 손익과 세금을 같은 금액으로 유지해요.';
        x.bookRule='9월 말 자본에 납입된 신주대금을 한 번 더하고, 직전 1년 손익의 ¼과 목표 연도 손익을 반영해요.';
      }
      if(planned) {
        requireThat(Math.abs(won(x.ni)-(won(p.base.net)+change))<.01,'당기세금 유지 대조 오류');
        x.netRule=data.planning.note;
      }
      return Object.freeze({...gross,token,opWon:won(scenario.op),netWon:won(x.ni),parentWon:won(x.parentNI),
        pretaxWon:won(x.netParts?.pretax ?? (finite(p.base.pretax) ? p.base.pretax+change/E : null)),commonWon:won(x.commonNI),
        eps:x.eps,bps:x.book?.bps??null,projection:{...p,model:x,r:scenario}});
    }
    function methods(result) {
      requireThat(result.token===token,'다른 분석의 전망');
      if(cache.has(result)) return cache.get(result);
      const list=FinoteReview.assess(company,result.projection || baseline).map(m=>{
        if(rolled && !['pbr','nav'].includes(m.id)) return {...m,ready:false,value:null,
          referenceOnly:false,state:'자료 부족',reason:'분기 기준 변경 후 해당 방법의 기간별 보정 입력을 확인하지 못했어요.'};
        const allowed=m.ready && m.unit==='원' && ['추천','사용 가능'].includes(m.state);
        const preferred=allowed && data.recommended===m.id && !!result.projection;
        return {...m,value:m.value??null,referenceOnly:!result.projection,
          state:preferred?'추천':m.state==='추천'?'사용 가능':m.state,
          reason:preferred?data.recommendationReason+' '+m.reason:m.reason};
      });
      list.forEach(Object.freeze);cache.set(result,Object.freeze(list));return list;
    }
    // Keep the model's inputs, units and cash-flow timing in the saved report.
    // These explanatory rows never replace the valuation or its period totals.
    function explainValuation(method, v, projection) {
      if (!finite(v.result.value)) return {};
      const {base,model}=projection;
      const {flows,periods,r,debt}=v.data;
      const detail={epsBasis:base.equivalentEPS?'equivalent':
        base.weightedCommon && finite(model.commonNI)?'weighted':'scaled'};
      if (method==='dcf' || method==='fcfe') {
        if (periods?.length && periods.length===flows?.length && finite(r)) {
          let elapsed=0;
          detail.cashTimeline=flows.map((cash,i)=>{
            const months=periods[i];
            elapsed+=months;
            return {months,cash,present:cash/(1+r/100)**(elapsed/12)};
          });
        }
        const {debtAssumed,debtMin,debtMax}=v.init;
        if (method==='dcf' && debtAssumed && debt===debtMax) {
          // The debt range and relative difference come from applyDebtMateriality.
          detail.debtRange={min:debtMin??0,max:debtMax,spread:debtAssumed.spread,
            valueAtMin:v.result.value*(1+debtAssumed.spread)};
        }
      }
      if (method==='rim' || method==='ddm') {
        detail.bookShares=base.units;
        if (method==='ddm' && finite(model.config?.payoutCash)) {
          detail.dividendBasis=finite(base.knownCommonDps)?'common':'equivalent';
        }
      }
      return detail;
    }
    function evaluate(result, method=data.recommended) {
      requireThat(result.token===token,'다른 분석의 전망');
      if (!result.projection || !method) return {method,value:null,reason:result.reason||'추천 보류'};
      const entry=methods(result).find(m=>m.id===method);
      requireThat(entry,'평가법 오류');
      if(rolled && !['pbr','nav'].includes(method)) return {method,value:null,state:entry.state,reason:entry.reason};
      const v=valuationPreview(company,method,result.projection);
      return {method,value:v.result.value??null,unit:entry.unit,reason:entry.reason,state:entry.state,
        inputs:v.data,steps:v.result.steps||[],warnings:v.result.warnings||[],
        ...explainValuation(method,v,result.projection)};
    }
    function report(result,method=data.recommended) {
      const valuation=evaluate(result,method), x=result.projection?.model;
      return {code:data.code,version:data.version,...(q4?{modelVersion:data.modelVersion,inputDigest:data.inputDigest}:{}),period:data.period,target:data.target_period,
        basis:data.alignmentNote,...(update?{window:{end:h.end,target:h.target,months:h.months,aligned:!!data.align && matches},
          planning:data.planning||null}:{}),...(data.version!=='Q2.8'?{statement:data.verifiedStatement||null,limitations:data.caveat||null}:{}),company:data.name,scope:data.engineScope,engineReceipts:data.engineReceipts,receipt:data.receipt,method,valuation,answers:result.states,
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
  return {rates:legacyRates,groupAnswers,operatingDelta,open};
})();
