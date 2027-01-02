// One session per issuer. Legacy stored reports never pass through the peer calculation.
let session, data, baseline;
const peerMethods = ["per","pbr","per-normal","peg"];
const diff = (x,y) => Number.isFinite(x) && Number.isFinite(y) ? x-y : null;
// Only pass through the figures used by this projection. Model amounts are in
// 억 원, except the opening balance (won), per-share metrics and share counts.
function explainProjection(projection) {
  const x = projection?.model, b = projection?.base;
  if (!x || !b) return;
  const won = amount => Number.isFinite(amount) ? amount * 1e8 : null;
  const book = x.book, opening = x.startingBook, periods = x.periods || [];
  const last = periods.at(-1);
  const issue = data.rollForward;
  const adjusted = issue && opening?.parent === issue.adjustedEquityWon &&
    issue.equityWon + issue.proceedsWon === opening.parent;
  const known = x.knownDividends;
  const target = last?.months === 12 ? last.parent : null;
  return {
    start:book?.start ?? x.start, end:book?.target ?? x.target,
    startWon:adjusted ? issue.equityWon : opening?.parent,
    issueWon:adjusted ? issue.proceedsWon : 0,
    interimMonths:x.months - 12, interimWon:won(diff(book?.additions,target)),
    targetWon:won(target), knownWon:won(known), estimatedWon:won(diff(book?.dividends,known)),
    endWon:won(book?.parent), endShares:book?.endingShares,
    preferred:opening?.preferred, payout:x.payout, assumedPayout:x.config?.dividendUnknown,
    epsShares:b.weightedCommon || (b.equivalentEPS ? b.units : null),
    weighted:!!b.weightedCommon, baseEps:b.actualEPS, baseParentWon:won(b.parentNI),
    nopatWon:won(last?.nopat), commonNetWon:won(last?.commonNet),
    fixedDividend:Number.isFinite(x.config?.payoutCash),
  };
}

self.onmessage = ({data: request}) => {
  const {input, answers = {}, method, id, sensitivity, choice = "default"} = request;
  try {
    if (input) {
      const row = pubCompanies().find(c => c.code === input.code);
      const company = companies.find(c => c.code === input.code && !c.demo) || row;
      if (input.modelVersion && input.modelVersion !== "Q4.9") throw Error("계산 버전을 확인해 주세요.");
      if (!row || row.dart.rcept !== input.receipt || company.name !== input.name)
        throw Error("기업과 공시 정보를 확인해 주세요.");
      const p = input.peerProfile;
      if (p && (p.code !== input.code || p.receipt !== input.receipt ||
          p.recommended !== input.recommended || !["Q3.23","Q3.24"].includes(p.version)))
        throw Error("비교기업 자료의 회사와 기준을 확인해 주세요.");
      data = input;
      session = NaruQ28.open(company, data);
      baseline = session.project();
    }
    const profile = data.peerProfile;
    // Original Q3.0 embeds its engine without the peer module. A current build
    // always loads it, including when a private dataset is unavailable.
    const legacy = typeof NaruPeers === "undefined" && !profile;
    // Even an empty peerSet disables historical sector defaults in methodInputs.
    const price = (f, pick = choice) => !f.projection || legacy ? f : profile ?
      NaruPeers.apply(f,profile,pick) :
      {...f, projection:{...f.projection,peerSet:{},peerCode:data.code}};
    const result = price(session.project(answers));
    if (!result.projection) throw Error(result.reason);
    const active = data.questions.filter(q => q.active);
    const usable = m => m.ready && m.unit === "원" && !m.referenceOnly &&
      ["추천", "사용 가능"].includes(m.state);
    const methods = session.methods(result).map(m => {
      if (!legacy && m.state!=="적용 불가" && peerMethods.includes(m.id) && !result.projection.peerSet[m.id])
        return {...m,ready:false,usable:false,value:null,state:"자료 부족",
          reason:profile?.missing[m.id] || "비교기업과 같은 기준으로 확인한 과거 배수가 필요해요."};
      // PEG can be a valid diagnostic, but the result is a ratio. Never label
      // it as an available won-denominated valuation in this workflow.
      if (m.ready && m.id==="peg" && m.unit==="비율")
        return {...m,usable:false,referenceOnly:true,state:"적용 불가",
          reason:"PEG는 이익이 늘어나는 속도에 비해 배수가 얼마나 큰지 보는 비율이에요. 한 주의 가치를 원으로 계산할 수 없어요."};
      return {...m,usable:usable(m)};
    });
    const chosen = methods.find(m=>m.id === (method || data.recommended));
    if (!chosen) throw Error("평가법을 다시 선택해 주세요.");
    const valueAt = step => step.projection && chosen.usable ?
      (step===result ? chosen.value : session.evaluate(step,chosen.id).value) : null;
    const one = (q,i) => price(session.project({...answers,[q.id]:i}));
    if (sensitivity) {
      const rows = active.map(q=>({id:q.id,values:[0,1,2,3,4].map(i=>valueAt(one(q,i))??null)}));
      self.postMessage({id,sensitivity:rows});
      return;
    }
    const report = session.report(result,chosen.id);
    if (data.modelVersion && !chosen.usable) {
      report.valuation={method:chosen.id,state:chosen.state,value:null,steps:[],warnings:[],reason:chosen.reason};
    }
    const base = session.report(price(baseline,"default"),chosen.id);
    report.bridge = explainProjection(result.projection);
    base.bridge = explainProjection(baseline.projection);
    const group = result.projection.peerSet?.[chosen.id];
    if (chosen.usable && group) {
      const previous = choice==="default" ? chosen.value : valueAt(price(result,"default"));
      const change = diff(report.valuation.value,previous);
      const visible = previous !== null && previous !== 0 && group.peers.some(p=>Math.abs(NaruPeers.blend(profile,chosen.id,p.id).value-group.base)>1e-12);
      if (visible) {
        let larger = false;
        if (change && request.explain) {
          // Hold the final peer weights fixed. From "slightly lower", both
          // "much lower" and "unchanged" are one step away. A deferred
          // answer has no selected point on the five-step scale.
          const deltas = active.flatMap(q=>{
            const current = answers[q.id];
            if (!Number.isInteger(current) || current<0 || current>4) return [];
            return [current-1,current+1].filter(i=>i>=0 && i<=4)
              .map(i=>diff(valueAt(one(q,i)),chosen.value));
          });
          larger = deltas.length>0 && deltas.every(Number.isFinite) &&
            Math.abs(change)>Math.max(...deltas.map(Math.abs));
        }
        report.comparison = {...group,previous,change,larger};
      } else report.noDifference = true;
    }
    const effects = active.map(q=>{
      const before = [undefined,2,5,6].includes(answers[q.id]) ? result : one(q,2);
      return {id:q.id,method:chosen.id,choice:result.states[q.id],scope:q.scope,
        sales:diff(result.salesWon,before.salesWon),op:diff(result.opWon,before.opWon),
        value:diff(valueAt(result),valueAt(before)),unit:chosen.unit??null};
    });
    // Only the final leg belongs to the peer decision. Do not attribute the
    // choice to the first product answer in the river chart.
    const prefix = {};
    let step = price(baseline,"default");
    const path = active.map(q=>{
      if (answers[q.id] !== undefined) prefix[q.id] = answers[q.id];
      if (![undefined,2,5,6].includes(answers[q.id])) step = price(session.project(prefix), "default");
      return {op:step.opWon,value:valueAt(step)};
    });
    self.postMessage({id,choice,report,effects,path,methods,base,
      blocked:chosen.usable ? null : chosen.reason || "이 전망에 적용할 평가 자료가 더 필요해요."});
  } catch (e) {
    self.postMessage({id,error:e.message});
  }
};
