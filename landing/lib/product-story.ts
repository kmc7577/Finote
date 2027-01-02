import { fmt } from "./format.ts";
import { rateText, type Input, type Output, type Question } from "./report-types.ts";

const amount = (v:number) => fmt.krw(v/1e8);
// 큰 사업도 증감액은 모두 같은 단위로 읽는다. 조 단위에서 반올림하면
// 매출과 비용의 작은 차이인 영업이익이 보이지 않을 수 있다.
export function changeAmount(v:number) {
  const x=Math.abs(v)/1e8;
  if (x>=100000) return fmt.krw(x);
  return x<100 ? amount(Math.abs(v)) : fmt.nf(x,Number.isInteger(x)?0:2)+"억 원";
}
export function gapEok(v:number) {
  if (!Number.isFinite(v)) return "미확인";
  if (!v) return "변화 없음";
  if (Math.abs(v)<10000) return v>0?"0.0001억 원 미만 증가":"0.0001억 원 미만 감소";
  return (v>0?"+":"−")+changeAmount(v);
}
const delta=gapEok;
const pct = (x:number) => (100*x).toLocaleString("ko-KR",{maximumFractionDigits:2})+"%";

function alternate(q:Question,index?:number|null) {
  const c=q.calibration;
  if(index==null || !c.fallback || !c.rates[index])return;
  if((["Q5.4","Q5.5","Q5.10"].includes(c.version) && c.status?.[index]?.startsWith("이 방향"))
      || (["Q5.2-issuer","Q5.4-split"].includes(c.version) && c.rates[index]<0))return c.fallback;
}

function sourceBasis(q:Question,index?:number|null) {
  const c=q.calibration;
  const each=c.parts>1 ? " 전체 물량의 변화를 "+c.parts+"개 요인에 같은 비율로 나눠 곱해요." : "";
  const status=index!=null && c.rates[index] && c.status?.[index];
  if(c.version==="Q5.4-split" && (index==null || c.rates[index]>=0)) {
    return (q.axis==="quantity" ? "국내 파이·스낵은 매출에서 가격 영향을 빼고 팔린 양을 추정했어요."
      : "국내 파이·스낵은 초코파이와 포카칩의 무게당 가격을 참고했어요.")+" 나머지 과자와 감소 폭에는 시장 통계를 썼어요.";
  }
  const fallback=alternate(q,index);
  if(fallback) {
    const reason=status==="하락 사례가 적어 시장 통계를 참고했어요."
      ? "회사 자료에서 감소한 사례가 적어 시장 통계를 참고했어요." : status;
    return [reason,fallback.why].filter(Boolean).join(" · ");
  }
  return (status ? status+" · " : "") + c.why.replace(/ 전체 폭을 넘지 않도록 [0-9]+가지에 나눴어요[.]/,"") + each;
}
function checkedSide(q:Question,index?:number|null) {
  const rates=q.calibration.rates;
  if(index==null || !rates[index])return;
  return q.calibration.review520?.[rates[index]>0?"up":"down"];
}

// Q5.27 검토표와 같은 우선순위로, 실제 선택한 방향에 쓰인 자료만 분류한다.
// 회사의 사업 기준 금액과 변화 폭의 근거는 별개다.
export function rateSource(q: Question, index?: number | null) {
  if (index == null || !q.calibration?.rates[index]) return "";
  const side = checkedSide(q, index);
  if (side) return side.market ? "시장 통계" : "회사·제품 자료";
  const c = alternate(q, index) ?? q.calibration;
  if (["Q5.4-split", "Q5.4-mix"].includes(c.version)) return "회사 자료와 시장 통계";
  if (["Q5.4", "Q5.2-issuer", "Q5.10", "Q5.15", "Q5.16"].includes(c.version) ||
      ("kind" in c && c.kind === "issuer")) return "회사·제품 자료";
  if (/^(상세표|연결 수주|II\.4)/.test(c.source)) return "계약 일정";
  return "시장 통계";
}

// Read the series actually used for this side of the scale. A missing count,
// no time series, or an independent-window count of zero is not a zero here.
export function noDirectionNote(q:Question,index?:number|null) {
  if (index == null || !q.calibration?.rates[index] || checkedSide(q,index)) return "";
  const c=alternate(q,index) ?? q.calibration;
  const up=q.calibration.rates[index]>0;
  if (!(c.n>0) || (up ? c.up : c.down)!==0) return "";
  const direction=up?"증가":"감소";
  const source=q.id==="271560-Q51-04" && c.version==="Q5.1-pilot"
    ? "국내 떡·빵·과자류 가격 통계" : rateSource(q,index);
  const intro=`${source} ${c.n}개 구간에는 ${direction} 사례가 없었어요.`;
  if (c.version==="Q5.37" && /거꾸로/.test(c.method))
    return intro+" 올랐을 때의 배율로 나눠 하락 폭을 가정했어요.";
  return intro+" 과거에 변한 폭을 참고해 나루가 정했어요.";
}

export function rateAssumption(q: Question, index?: number | null) {
  const source = rateSource(q, index);
  if (!source) return "";
  const note = noDirectionNote(q,index);
  if (note) return note;
  return source === "시장 통계" ? "시장 통계로 잡은 폭이라 이 회사의 실제 변화와 다를 수 있어요."
    : source + (source === "계약 일정" ? "을" : "를") + " 참고해 나루가 정한 폭이에요.";
}

// Company IR uses a different interval. Its caveat belongs next to the
// cross-check in the sources, never next to the 15-month market calibration.
function samsungContext(q:Question) {
  return q.id==="005930-Q52-03" || q.id==="005930-Q52-04";
}

export function scaleNote(q:Question,index?:number) {
  const side=checkedSide(q,index);
  if(!side)return rateAssumption(q,index);
  const note=(side.market?"시장 통계로 가정 · ":"회사·제품 자료로 가정 · ")+side.label;
  if(side.note521) return note+" · "+side.note521;
  return note+(side.risk>.1?" · 어느 해를 보느냐에 따라 큰 폭이 달라져요.":"");
}

export function basis(q:Question,index?:number|null) {
  const side=checkedSide(q,index);
  if(side && index!=null) {
    const up=q.calibration.rates[index]>0;
    const pair=[up?3:1,up?4:0].map(i=>q.calibration.rates[i]);
    const adjusted=pair.some((v,i)=>Math.abs(Math.abs(v)-side.raw[i])>1e-7);
    if(side.method521) {
      return [(side.market?"시장 자료":"제품 자료")+" · "+side.label,side.method521,
        adjusted && "조정 전 "+side.raw.map(v=>rateText((up?100:-100)*v)).join(" / ")+" →",
        "계산에 쓴 두 값은 "+pair.map(v=>rateText(100*v)).join(" / ")+"예요.",side.note521].filter(Boolean).join(" ");
    }
    return (side.market?"시장 자료":"제품 자료")+"("+side.label+")에서 "+
      (side.pooled?"오르내린":up?"오른":"내린")+" 폭을 작은 순서로 놓고 25%와 75% 지점을 골랐어요. "+
      (adjusted?"두 값("+side.raw.map(v=>rateText((up?100:-100)*v)).join(" / ")+")의 간격을 좁혔어요. ":"")+
      "계산에 쓴 두 값은 "+pair.map(v=>rateText(100*v)).join(" / ")+"입니다. "+
      (samsungContext(q) ? "15개월 간격으로 비교했어요. 삼성전자 실적은 기간이 달라 이 숫자에 섞지 않았어요." : side.limit);
  }
  if(q.calibration.review520 && (index==null || !q.calibration.rates[index]))
    return index==null?"오를 때와 내릴 때 참고한 과거 변화 폭이 달라요. 답을 고르면 어떤 자료를 썼는지 보여 드려요.":"변화 폭을 적용하지 않고 기존 수준을 유지했어요.";
  const explanation=sourceBasis(q,index);
  const {spacing,rates}=q.calibration;
  if(!spacing) return explanation;
  const describe=(a:number,b:number)=>{
    const pair=(v:number[])=>[a,b].map(i=>rateText(v[i]*100)).join(" / ");
    return "원래 두 폭("+pair(spacing.original)+")의 간격이 넓어 보기를 조정했어요("+pair(rates)+").";
  };
  const changed=([[1,0],[3,4]] as const).filter(([a,b])=>
    rates[b]!==spacing.original[b] && (index==null || a===index || b===index));
  if(!changed.length) return explanation;
  return explanation+" "+changed.map(([a,b])=>describe(a,b)).join(" ")+" 조정한 폭은 나루의 가정이에요.";
}
export function evidence(q:Question,index?:number|null) {
  const side=checkedSide(q,index);
  if(side) {
    // Hyundai IR page ID contains a fourteen-digit substring. It is not a DART receipt.
    const refs=side.ref?.split(" · ").filter(x=>/^20[0-9]{12}$/.test(x)).join(" · ");
    const count=side.ind!=null ? " (이 방향에서 기간이 겹치지 않는 구간 "+side.ind+"건)" : "";
    return ["나루의 가정",q.calibration.horizon+"개월 차이로 비교한 "+side.n+"건"+count+(side.pooled?" · 양쪽 방향을 함께 참고":""),
      side.revised && "매년 비교해 같은 해의 실적이 여러 구간에 들어갈 수 있어요.",
      side.source,"별도로 확인한 내용 · "+side.finding+(samsungContext(q) || side.method521?" "+side.limit:""),refs ? "공시 "+refs :
        q.id==="005930-Q52-03" && (index===0 || index===1?"삼성전자 2022년 3분기 실적 발표 31쪽":"삼성전자 2023년 4분기 실적 발표 22~23쪽"),
      (side.method521 || side.risk>.1) && "한 건을 빼면 큰 쪽의 폭이 최대 "+(100*side.risk).toFixed(1)+"%p 달라져요.",
      side.block521!=null && "한 해를 포함하는 구간을 모두 빼고 3건 이상 남은 경우, 큰 쪽의 폭이 최대 "+(100*side.block521).toFixed(1)+"%p 달라졌어요.",
      side.method521 || side.note521 || side.block521!=null ? side.version529 ?? "Q5.21" : q.id==="015760-B28-6" && side.source.includes("한국전력통계 2004") ? "Q6.15" : "Q5.20"].filter(Boolean).join(" · ");
  }
  if(q.calibration.review520 && (index==null || !q.calibration.rates[index]))
    return index==null?"":"기준 실적 유지 · "+q.source;
  const fallback=alternate(q,index);
  const c=fallback ?? q.calibration;
  const span=c.years?.length ? c.years.join(", ")+"년 종료분" : "";
  const flat=c.up!=null && c.down!=null ? c.n-c.up-c.down : 0;
  const sample = c.n ? `${c.horizon}개월 간격 ${c.n}건`+
    (c.up!=null&&c.down!=null?` (증가 ${c.up}건, 감소 ${c.down}건${flat>0?", 보합 "+flat+"건":""})`:"") : "직접 표본 없음";
  return [fallback && "이 방향은 대체 자료를 사용했어요",c.grade,sample,span,c.method,c.source,c.limit,c.version,q.calibration.spacing && "보기 간격 조정 "+q.calibration.spacing.version].filter(Boolean).join(" · ");
}

// 같은 방향의 구간 수는 참고용이다. 겹치는 기간도 들어 있으므로 확률로 쓰지 않는다.
function pairedEvidence(input:Input,group:string,qRate:number,pRate:number) {
  const paired=input.study?.paired;
  if(!paired?.moves.length || paired.group!==group || !qRate || !pRate) return "";
  const matches=paired.moves.filter(([q,p])=>q*qRate>0 && p*pRate>0).length;
  const count=`과거 ${paired.moves.length}개 구간 중 수량과 가격이 내 답과 같은 방향으로 움직인 경우는 ${matches}건이에요.`;
  return count+(matches ? " 기간이 겹쳐서 앞으로 그럴 확률로 볼 수 없어요." : " 같은 사례가 없어도 고른 답은 그대로 계산했어요.");
}

// The bridge follows the actual ordered multiplications. The leave-one-out
// figures in effects have a different counterfactual and must not be summed.
// Stress the disclosure gap without allocating it to either business or changing the forecast.
export function eliminationRange(code:string,amount:number,change:number) {
  const ranges:Record<string,[number,number]>={
    "001680":[876367e6,5277672e6],
    "298050":[573497e6,3856542e6],
  };
  const values=ranges[code];
  if(!values || !change || amount<=0) return "";
  const [removed,gross]=values;
  // Under the stress assumption all adjustments are internal sales, each at most its segment's revenue.
  const minimum=Math.max(0,amount-removed);
  const maximum=Math.min(amount,gross-removed);
  const ends=[change*minimum/amount,change*maximum/amount].sort((a,b)=>a-b);
  // 내부 거래액을 알 수 없어 가정한 범위에는 소수점까지 정밀한 금액을 쓰지 않는다.
  const approx=(v:number)=>gapEok(Math.abs(v)>=100e8?Math.round(v/1e8)*1e8:v);
  return "그룹 안에서 판 몫이 얼마인지 따로 공시하지 않았어요. 조정액을 모두 내부 거래로 보고 외부 판매에만 같은 비율을 적용하면 이 사업의 매출 변화는 약 "+approx(ends[0])+"에서 "+approx(ends[1])+" 사이예요. 이 범위는 계산 결과에 다시 더하지 않아요.";
}

export function productStory(input:Input,output:Output) {
  const {report:r,base}=output;
  const revenue=["323410","035420"].includes(input.code)?"영업수익":"매출";
  const groups=(r.businesses??[]).map(g=>{
    const qs=input.questions.filter(q=>q.active&&q.group===g.name);
    const rows=qs.map(q=>{
      const a=r.answers[q.id];
      const response=a.index==null?"미응답":q.choices[a.index];
      const text=a.status==="선택" ? "나루의 가정 "+rateText(a.pct)+" · "+rateSource(q,a.index) :
        a.status==="유지"?"기준 수준 유지":"판단 보류";
      const why=a.status==="선택" ? [noDirectionNote(q,a.index),basis(q,a.index)].filter(Boolean).join(" ") : a.status==="유지"
        ? "이 항목은 기준과 같다고 봤어요." : "전망에 넣지 않고 계산할 때만 기준 수준을 썼어요.";
      const source=a.status==="선택" ? evidence(q,a.index) : "변화 폭을 쓰지 않았어요.";
      return {id:q.id,driver:q.driver,answer:response+" → "+text,why,source,scope:q.scope};
    });
    const rule=input.cost.groups?.[g.name];
    const qRate=(g.quantity??1)-1, pRate=(g.unitFactor??1)-1;
    const qty=qs.filter(q=>q.axis==="quantity");
    const unit=qs.find(q=>q.axis!=="quantity");
    const qName=qty.length===1?qty[0].driver:"수량 요인을 합친 변화";
    const equation=[g.quantity,g.unitFactor].filter((v):v is number=>v!=null)
      .map(v=>v.toLocaleString("ko-KR",{maximumFractionDigits:7})+"배").join(" × ");
    const factors=[qty.length?qName+" "+rateText(100*qRate):"",unit?unit.driver+" "+rateText(100*pRate):""].filter(Boolean);
    const bridge = g.segments ? g.segments.map(s=>
      s.title+" "+amount(s.base)+" · 판매량 "+rateText(100*(s.quantity-1))+" · 가격 "+rateText(100*(s.unit-1))+
      " → "+amount(s.base*s.quantity*s.unit)).join(". ")+". 두 범위를 더한 매출은 "+amount(g.amount+g.delta)+"이에요."
      : g.delta===0 && !qs.some(q=>r.answers[q.id].pct)
      ? "기준 금액 "+amount(g.amount)+" 그대로 계산했어요."
      : `${factors.join(" · ")}. ${revenue} ${amount(g.amount)} × ${equation} ≈ ${amount(g.amount+g.delta)}`;
    const interaction=qRate && pRate && unit
      ? `기준에서 ${qName}만 바꾸면 ${delta(g.quantityDelta)}, ${unit.driver}만 바꾸면 ${delta(g.unitDelta)}이에요. ${qName} 변화분에도 새 ${unit.axis==="price"?"가격":"금액"}을 적용해 생긴 차이(${delta(g.interaction)})가 전체 변화 ${delta(g.delta)}에 포함돼요.`
      : qty.length>1 && qRate ? "각 요인의 배율을 곱해 전체 변화를 구했어요. 전체 수량을 한 번 더 늘리거나 줄이지 않아요." : "";
    const cost = !g.delta ? "" : `${revenue} ${delta(g.delta)} → 영업비용 ${delta(g.costDelta)} → 영업이익 ${delta(g.opDelta)}`;
    const caution=g.delta>g.amount?"기준 금액의 두 배를 넘었어요. 이만큼 판매할 수 있을지 확인해 보세요.":"";
    const alternative=rule?.segment && g.delta && g.companyMarginDelta!=null
      ? "회사 전체 평균을 대신 쓰면 영업이익 차이는 "+delta(g.companyMarginDelta)+"이에요." : "";
    const limit=[rule?.why,alternative,caution,input.automatic==="Q5.17" && eliminationRange(input.code,g.amount,g.delta),pairedEvidence(input,g.name,qRate,pRate)].filter(Boolean).join(" ");
    return {title:qs[0].product,group:g.name,bridge,interaction,cost,limit,rows,
      scopes:[...new Set(rows.map(row=>row.scope))],source:qs[0].source};
  });
  const change=r.salesWon-base.salesWon, profit=r.opWon-base.opWon;
  const cost=change-profit;
  const general=input.cost.rule==="margin" && !input.cost.groups && input.cost.variableWon==null;
  const rates=input.expenseBasis;
  const ratio=rates && rates.sales>0
    ? `원가율 ${pct(rates.cogs/rates.sales)}와 판매·관리비율 ${pct(rates.sga/rates.sales)}를 유지했어요.`+
      (change ? ` 원가 변화는 ${delta(change*rates.cogs/rates.sales)}, 판매·관리비 변화는 ${delta(change*rates.sga/rates.sales)}이에요.` : "")
    : "세부 비용을 따로 나누지 않고 전체 영업비용의 비율을 유지했어요.";
  const rule=general ? `${input.period}의 회사 전체 비율을 썼어요. ${ratio} 영업비용은 매출의 ${pct(1-base.opWon/base.salesWon)}예요. 매출 변화가 같으면 가격과 수량 중 무엇을 바꿔도 이익에 미치는 영향은 같아요.` : input.cost.why;
  const earnings=change || profit
    ? `${revenue} ${delta(change)} → 영업비용 ${delta(cost)} → 영업이익 ${delta(profit)} → 순이익 ${delta(r.netWon-base.netWon)}`
    : "기준 가정과 비교해 "+revenue+"과 영업이익은 그대로예요.";
  const perShare=(v:number)=>fmt.nf(v,2)+"원";
  const multiple=r.comparison?.value;
  const metric=r.method==="pbr"?"한 주당 순자산":r.method==="per"?"한 주당 이익":"";
  const v=r.method==="pbr"?r.bps:r.eps;
  const original=r.method==="pbr"?base.bps:base.eps;
  const valuation=output.blocked?output.blocked:metric && multiple && r.valuation.value!=null ?
    (r.method==="pbr"?"번 돈에서 배당을 뺀 몫을 순자산에 반영했어요. ":"보통주 몫의 이익을 주식 수로 나눴어요. ")+
    `${metric} ${perShare(original)} → ${perShare(v)}. 여기에 약 ${fmt.nf(multiple,4)}배를 적용한 예상 한 주 가치는 ${fmt.nf(r.valuation.value)}원이에요.`
    : r.valuation.reason;
  const guide=input.questions.some(q=>q.calibration.review520?.up?.method521 || q.calibration.review520?.down?.method521)
    ? "보기의 숫자는 나루가 과거 자료를 참고해 정한 가정이에요. 제품과 방향에 따라 참고한 자료와 변화 폭이 달라요."
    : input.questions.some(q=>q.calibration.spacing)
    ? "과거 자료에서 변화가 작은 쪽과 큰 쪽을 골랐어요. 두 값의 간격이 유난히 넓으면 큰 쪽을 더 많이, 작은 쪽을 조금 안으로 옮겼어요. 적용한 수치는 아래에서 확인할 수 있어요."
    : input.questions.some(q=>q.id==="163280-q516-capture")
    ? "질소 분리 부품에는 과거 변화 폭을, 포집 설비에는 실제 납품 한 건의 크기를 참고했어요. 설비 납품 다섯 건을 금액순으로 놓고 둘째와 넷째 금액을 각각 조금, 많이로 봤어요."
    : input.questions.some(q=>q.calibration.version==="Q5.5")
    ? "과거에 오른 폭과 내린 폭을 따로 봤어요. 작은 순서로 25%와 75% 지점을 두 보기의 기준으로 잡았어요. 사례가 적은 방향은 기존 가정을 유지했어요. 기간이 겹칠 수 있어요."
    : "나루는 과거 변화 폭을 작은 순서로 놓고 25%와 75% 지점을 두 보기의 기준으로 삼았어요. "+
    (input.questions.some(q=>q.calibration.status) ? "기간이 겹치면 같은 실적이 여러 번 포함돼요. 회사 사례가 적은 방향은 시장 자료로 가정했어요."
      : "한 방향의 사례가 3건보다 적으면 두 방향의 변동 크기를 함께 참고해요. "+(input.questions.some(q=>!q.calibration.n && q.calibration.version!=="Q5.4-mix")?"공사 일정은 남은 계약 기간을 써요.":""));
  // Cite the selected sign, never the unused proxy of a two-source question.
  const refs=input.questions.flatMap(q=>{
    const a=r.answers[q.id];
    if(!q.active || a?.status!=="선택") return [];
    const c=alternate(q,a.index) ?? q.calibration;
    const ref=c.provenance;
    return c.version==="Q5.45" && ref?.url.startsWith("https://sdmx.oecd.org/") ? [ref] : [];
  });
  const ref=refs[0];
  const cpi=ref ? {url:ref.url,
    caption:"OECD ("+ref.retrieved.slice(0,4)+") · 한국 소비자물가지수(COICOP 1999) · 국가데이터처 작성 · "+
      ref.from+" ~ "+ref.to+" · "+ref.retrieved+" 조회 · 나루 가공. 재이용할 때도 출처를 함께 밝혀 주세요."} : null;
  return {groups,rule,earnings,valuation,guide,cpi};
}
