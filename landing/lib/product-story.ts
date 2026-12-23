import { fmt } from "./format.ts";
import { rateText, type Input, type Output, type Question } from "./report-types.ts";

const amount = (v:number) => fmt.krw(v/1e8);
const delta = (v:number) => Math.abs(v)<1 ? "변화 없음" :
  (v>0?"+":"−")+amount(Math.abs(v));
const pct = (x:number) => (100*x).toLocaleString("ko-KR",{maximumFractionDigits:2})+"%";

export function basis(q:Question) {
  const c=q.calibration;
  const each=c.parts>1 ? " 전체 물량의 변화를 "+c.parts+"개 요인에 같은 비율로 나눠 곱해요." : "";
  return c.why.replace(/ 전체 폭을 넘지 않도록 [0-9]+가지에 나눴어요[.]/,"") + each;
}
export function evidence(q:Question) {
  const c=q.calibration;
  const span=c.years?.length ? c.years.join(", ")+"년 종료분" : "";
  const sample = c.n ? `${c.horizon}개월 간격 ${c.n}건`+
    (c.up!=null&&c.down!=null?` (증가 ${c.up}건, 감소 ${c.down}건)`:"") : "직접 표본 없음";
  return [c.grade,sample,span,c.method,c.source,c.limit].filter(Boolean).join(" · ");
}

// The bridge follows the actual ordered multiplications. The leave-one-out
// figures in effects have a different counterfactual and must not be summed.
export function productStory(input:Input,output:Output) {
  const {report:r,base}=output;
  const bank=input.code==="323410";
  const revenue=bank?"영업수익":"매출";
  const groups=(r.businesses??[]).map(g=>{
    const qs=input.questions.filter(q=>q.active&&q.group===g.name);
    const rows=qs.map(q=>{
      const a=r.answers[q.id];
      const response=a.index==null?"미응답":q.choices[a.index];
      const text=a.status==="선택" ? q.driver+" "+rateText(a.pct) :
        a.status==="유지"?"기준 수준 유지":"판단을 보류해 계산할 때만 그대로 뒀어요.";
      return {id:q.id,driver:q.driver,answer:response+" → "+text,why:basis(q),source:evidence(q),scope:q.scope};
    });
    const rule=input.cost.groups?.[g.name];
    const qRate=(g.quantity??1)-1, pRate=(g.unitFactor??1)-1;
    const qty=qs.filter(q=>q.axis==="quantity");
    const unit=qs.find(q=>q.axis!=="quantity");
    const qName=qty.length===1?qty[0].driver:"수량 요인을 합친 변화";
    const equation=[
      qty.length ? qName+" "+(1+qRate).toFixed(5)+"배" : "",
      unit ? unit.driver+" "+(1+pRate).toFixed(5)+"배" : "",
    ].filter(Boolean).join(" × ");
    const factors=[qty.length?qName+" "+rateText(100*qRate):"",unit?unit.driver+" "+rateText(100*pRate):""].filter(Boolean);
    const bridge = g.delta===0 && !qs.some(q=>r.answers[q.id].pct)
      ? "기준 금액 "+amount(g.amount)+" 그대로 계산했어요."
      : `${factors.join(" · ")}. ${revenue} 계산은 ${amount(g.amount)} × ${equation} ≈ ${amount(g.amount+g.delta)}이에요.`;
    const interaction=qRate && pRate && unit
      ? `수량 쪽만 바꾸면 ${delta(g.quantityDelta)}, ${unit.driver}만 바꾸면 ${delta(g.unitDelta)}이에요. 바뀐 수량에도 새 금액이 적용돼 두 변화가 겹치는 부분(${delta(g.interaction)})까지 한 번 반영해요.`
      : qty.length>1 && qRate ? "각 요인의 배율을 곱해 전체 변화를 구했어요. 전체 수량을 한 번 더 늘리거나 줄이지 않아요." : "";
    const cost = !g.delta ? "" : `${revenue} ${delta(g.delta)}에서 비용 변화(${delta(g.costDelta)})를 빼면 영업이익 차이는 ${delta(g.opDelta)}이에요.`;
    const caution=g.delta>g.amount?"여러 답이 겹쳐 기준의 두 배를 넘었어요. 이만큼 공급할 수 있는지 별도 확인이 필요해요. ":"";
    const limit=rule?.segment ? rule.why+(g.delta?" 전사 평균을 대신 쓰면 영업이익 차이는 "+delta(g.companyMarginDelta??0)+"이에요.":"") : rule?.why??"";
    return {title:qs[0].product,group:g.name,bridge,interaction,cost,limit:caution+limit,rows,
      scopes:[...new Set(rows.map(row=>row.scope))],source:qs[0].source};
  });
  const change=r.salesWon-base.salesWon, profit=r.opWon-base.opWon;
  const cost=change-profit;
  const general=input.cost.rule==="margin" && !input.cost.groups && input.cost.variableWon==null;
  const rates=input.expenseBasis;
  const ratio=rates ? `원가율 ${pct(rates.cogs/rates.sales)}와 판매·관리비율 ${pct(rates.sga/rates.sales)}를 유지했어요. 원가는 ${delta(change*rates.cogs/rates.sales)}, 판매·관리비는 ${delta(change*rates.sga/rates.sales)}로 계산돼요.` : "세부 비용을 따로 나누지 않고 전체 영업비용의 비율을 유지했어요.";
  const rule=general ? `${ratio} 영업비용은 매출의 ${pct(1-base.opWon/base.salesWon)}예요. 매출 증가액이 같으면 가격과 수량 중 무엇을 바꿔도 이익에 미치는 영향은 같아요.` : input.cost.why;
  const earnings=change || profit
    ? `${revenue} ${delta(change)} → 영업비용 ${delta(cost)} → 영업이익 ${delta(profit)} → 순이익 ${delta(r.netWon-base.netWon)}`
    : "기준 가정과 비교해 영업이익은 그대로예요.";
  const perShare=(v:number)=>fmt.nf(v)+"원";
  const multiple=r.comparison?.value;
  const metric=r.method==="pbr"?"한 주당 순자산":r.method==="per"?"한 주당 이익":"";
  const v=r.method==="pbr"?r.bps:r.eps;
  const original=r.method==="pbr"?base.bps:base.eps;
  const valuation=output.blocked?output.blocked:metric && multiple && r.valuation.value!=null ?
    (r.method==="pbr"?"번 돈에서 배당을 뺀 몫을 순자산에 반영했어요. ":"보통주 몫의 이익을 주식 수로 나눴어요. ")+
    `${metric}은 ${perShare(original)}에서 ${perShare(v)}으로 계산돼요. 여기에 ${fmt.nf(multiple,4)}배를 적용한 예상 한 주 가치는 ${perShare(r.valuation.value)}이에요.`
    : r.valuation.reason;
  const guide="비슷한 제품이나 업종의 과거 변화를 크기 순서로 놓고, 아래쪽 ¼ 지점을 ‘조금’, 위쪽 ¼ 지점을 ‘많이’로 삼았어요. 한 방향의 사례가 3건보다 적으면 두 방향의 변동 크기를 함께 참고해요. "+(input.questions.some(q=>!q.calibration.n)?"공사 일정은 남은 계약 기간을 써요.":"");
  return {groups,rule,earnings,valuation,guide};
}
