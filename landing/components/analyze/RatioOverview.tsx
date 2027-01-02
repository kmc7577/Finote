import type { CSSProperties } from "react";
import { income, percent } from "@/lib/common-size";
import { planningNote } from "@/lib/operating-bridge";
import type { Input, Output, Report } from "@/lib/report-types";
import { chartRows, revenueCoverage, type Part, type Remainder } from "@/lib/revenue-coverage";
import styles from "./CompanyInsights.module.css";

type Mix = {period: string; scope: string; kind: string; rows: Part[]};
const colors = ["var(--color-blue)", "#88afff", "#20365f", "#5673aa", "#b4c7e9", "#72849e"];

function Breakdown({parts,title,caption,remainder,note}:{parts:Part[];title:string;caption:string;remainder?:Remainder;note?:string}){
  const {rows,rest}=chartRows(parts,remainder);
  const splitAt=rows.length-(remainder?.breakdown?.length ?? 0);
  const deduction=rows.findIndex(p=>p.ratio<0);
  const signed=deduction>=0;
  const fixedCount=(signed ? deduction : rows.length)-splitAt;
  const color=(i:number)=>i>=splitAt
    ? `hsl(214 25% ${37+45*(i-splitAt)/Math.max(1,fixedCount-1)}%)`
    : rows[i]===remainder ? "#9ca7ba" : colors[i] ?? "#47769b";
  const legend=(start:number,end:number)=><ul className={styles.legend}>
    {rows.slice(start,end).map(({name,ratio,contents},i)=>
      <li key={i}>
        <div className={styles.legendRow}>
          {!signed && <i aria-hidden="true" style={{background:color(start+i)}}/>}
          <span>{name}</span>
          <b>{percent(ratio,100)}</b>
        </div>
        {signed && <div aria-hidden="true" className="mt-1 h-1.5 rounded-sm bg-wash">
          <div className="h-full rounded-sm" style={{background:ratio<0?"#9c4d37":start+i<splitAt?colors[0]:"#7589ab",width:Math.abs(ratio)*100/scale+"%"}}/>
        </div>}
        {contents && <p className="mt-1 text-sm text-muted">{contents.join(", ")}</p>}
      </li>)}
  </ul>;
  const scale=Math.max(100,...rows.map(p=>Math.abs(p.ratio)));
  const offset=rows.reduce((sum,p)=>sum+p.ratio,0);
  let cursor=0;
  const stops=signed ? [] : rows.map(({ratio},i)=>{
    const start=cursor;
    cursor+=ratio*100/offset;
    return color(i)+" "+start+"% "+cursor+"%";
  });
  return <section>
    <h2>{title}</h2>
    {Math.abs(offset-100)<0.01 && rows.every(p=>Number.isFinite(p.ratio)) && (!signed || !!remainder?.breakdown) ?
    <div className={styles.composition} data-grouped={remainder?.breakdown ? "" : undefined}>
      {!signed && <div aria-hidden="true" style={{"--segments":stops.join(",")} as CSSProperties} className={styles.donut}>
        <span>100%</span>
      </div>}
      <div>
        {remainder?.breakdown && <h3 className="mb-2 font-semibold text-blue-deep">내 답에 따라 달라져요</h3>}
        {legend(0,splitAt)}
        {remainder?.breakdown && <>
          <h3 className="mt-3 mb-2 border-t border-line pt-3 font-semibold text-ink-soft">기준 금액을 그대로 둬요</h3>
          {legend(splitAt,signed ? deduction : rows.length)}
          {signed && <>
            <h3 className="mt-3 mb-2 border-t border-line pt-3 font-semibold text-ink-soft">합계에서 빼는 금액</h3>
            {legend(deduction,rows.length)}
          </>}
        </>}
      </div>
    </div> : <p className="mt-4">같은 기준으로 나눌 수 있는 구성 자료가 부족해요.</p>}
    <p className={styles.source}>{caption}</p>
    {note && <p className="mt-2 text-note leading-relaxed text-ink-soft">{note}</p>}
    {!!rest.length && <details><summary className="cursor-pointer py-3 font-semibold text-blue">묶은 항목 보기</summary>
      {rest.map((p,i)=><p key={i}>{p.name} · {percent(p.ratio,100)}</p>)}</details>}
  </section>;
}

// The statement bridge stores sales and operating income to the nearest 10,000 won.
function expenseSplit(input?:Input) {
  const x=input?.expenseBasis;
  if(!input || !x || input.cost.rule!=="margin" || input.cost.groups || input.cost.variableWon!=null ||
    x.end!==input.engineEnd || x.sales<=0 || Math.abs(x.sales-input.engineSalesWon)>5000 ||
    Math.abs(x.sales-x.cogs-x.sga-input.engineOpWon)>5000 || ![x.cogs,x.sga,x.sales].every(Number.isFinite)) return;
  return x;
}

export function RatioOverview({mix,input,output,sales,op,revenue,period}:{mix?:Mix|null;input?:Input;output?:Output;sales:number;op:number;revenue:string;period:string}){
  const coverage=(!mix || input?.automatic==="Q5.17") && input ? revenueCoverage(input,output?.report.businesses ?? [],sales,revenue) : undefined;
  const valid=sales>0 && Number.isFinite(op);
  const profit=100*op/sales;
  const split=expenseSplit(input);
  const costs=split ? [["매출원가",percent(split.cogs,split.sales)],["판매·관리비",percent(split.sga,split.sales)]] :
    [["영업비용",percent(sales-op,sales)]];
  const palette=[colors[2],...(split?[colors[1]]:[]),colors[0]];
  return <div className={styles.overview}>
    {mix && !coverage?.remainder?.breakdown ? <Breakdown parts={mix.rows} title={(mix.kind==="reported-geography"?"지역별 ":"공시 항목별 ")+revenue+" 구성"} caption={mix.period+" · "+mix.scope+" · "+(mix.kind.startsWith("reported-")?"OpenDART":"회사 공시")}/>
      : coverage?.parts.length ? <Breakdown parts={coverage.parts} remainder={coverage.remainder} note={coverage.note}
          title={coverage.remainder?.breakdown ? input?.code==="323410" ? "카카오뱅크는 어디서 돈을 벌까요?" : input?.name+"의 "+revenue+" 구성" : "내 답을 적용하는 범위"}
          caption={input?.code==="323410" && coverage.remainder?.breakdown ? period+" 영업수익에서 차지하는 비중이에요." : period+" · "+(coverage.excess
            ? "사업 금액 합계가 전사 수익을 넘어, 선택한 사업 합계 안에서만 나눴어요."
            : "전체 "+revenue+" 대비 나루 계산용 비중이에요.")}/>
      : <section><h2>{revenue} 구성</h2><p className="mt-3 text-ink-soft">사업별 비중은 확인되지 않아 회사 전체의 수익성을 보여 드려요.</p></section>}
    <section>
      <h2>{revenue}에서 영업이익은 얼마나 남을까요?</h2>
      {valid ? <>
        {profit>=0 && profit<=100 && <div aria-hidden="true" className={styles.costBar} style={{background:palette[0]}}>
          {split && <span style={{width:100*split.cogs/split.sales+"%"}}/>}
          {split && <span style={{background:palette[1],width:100*split.sga/split.sales+"%"}}/>}
          <span className="ml-auto bg-blue" style={{width:profit+"%"}}/>
        </div>}
        <dl className={styles.costs}>
          {[...costs,["영업이익",percent(op,sales)]].map(([k,v],i)=>
            <div key={k}><dt><i aria-hidden="true" style={{background:palette[i]}}/>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </> : <p className="mt-4">비율을 계산할 수 없어요.</p>}
      <p className={styles.source}>{period} · OpenDART</p>
      {valid && <p className="mt-2 text-note leading-relaxed text-ink-soft">{profit<0?"비용이 "+revenue+"보다 커서 영업손실이 났어요.":split?"제품을 만드는 데 쓴 돈과 판매·관리에 쓴 돈을 빼면 영업이익이 남아요.":revenue+"에서 영업이익을 뺀 나머지를 영업비용으로 묶었어요."}</p>}
    </section>
  </div>;
}

export function CommonSize({base,report,revenue,period,target,input}:{input:Input;base:Report;report:Report;revenue:string;period:string;target:string}){
  const rows=(r:Report)=>income(r.salesWon,r.opWon,r.netWon,revenue);
  const after=rows(report);
  const split=expenseSplit(input);
  const adjusted=!!planningNote(input);
  return <section className="mt-7 @container">
    <h2 className="text-xl font-bold tracking-tight">{revenue}을 100%로 보면</h2>
    <p className="mt-2 text-note leading-relaxed text-ink-soft">
      {adjusted ? "각 열에서 "+revenue+" 100원 중 비용과 이익이 얼마인지 비교해 보세요." :
        "기준 가정은 "+period+" 실적 수준이 이어진다고 본 경우예요."}
    </p>
    <table className={`naru-ratios ${styles.ratios}`}>
      <caption className="sr-only">{target} 기준 가정과 내 전망 비교</caption>
      <thead><tr>
        <th scope="col">항목</th>
        <th scope="col">기준 가정</th>
        <th scope="col">내 전망</th>
      </tr></thead>
      <tbody>{rows(base).flatMap(([k,value],i)=>[
        <tr key={k}>
          <th scope="row">{k}</th>
          <td>{value}</td>
          <td>{after[i][1]}</td>
        </tr>,
        ...(i===1 && split ? [["매출원가",split.cogs],["판매·관리비",split.sga]].map(([title,cost])=>
          <tr key={title} className={styles.subcost}>
            <th scope="row">{title}</th>
            <td>{percent(Number(cost),split.sales)}</td><td>{report.salesWon>0?percent(Number(cost),split.sales):"산출 불가"}</td>
          </tr>) : [])
      ])}</tbody>
    </table>
    {split && <p className="mt-3 text-note text-ink-soft">매출원가와 판매·관리비는 영업비용에 포함돼요. 전망에도 같은 비율을 적용했어요.</p>}
    {!(base.salesWon>0 && report.salesWon>0) && <p>기준으로 나눌 {revenue}이 0보다 커야 비율을 구할 수 있어요.</p>}
    {base.salesWon!==report.salesWon && rows(base)[2][1]===after[2][1] && <p className="mt-3 font-semibold">금액이 달라도 {revenue}에서 영업이익이 차지하는 몫은 표시한 자리까지 같아요.</p>}
    <p className="mt-3 text-sm leading-relaxed text-muted">기간마다 그때의 {revenue}을 기준으로 나눴어요. 영업비용은 {revenue}에서 영업이익을 뺀 값이에요. 순이익은 이자와 세금 등까지 반영한 결과라 영업이익과 더하지 않아요.</p>
  </section>;
}
