import estimates from "./q537-mix.json" with {type:"json"};
import extra from "./q530-mix.json" with {type:"json"};
import aligned from "./q517-mix.json" with {type:"json"};
import updated from "./reviewed-mix.json" with {type:"json"};
import disclosures from "./disclosure-mix.json" with {type:"json"};
import type { Input } from "./report-types";

export type Part = { name: string; ratio: number; contents?: string[] };
export type Remainder = Part & { breakdown?: Part[] };
type Business = { name: string; amount: number };

// Keep the part held at its baseline out of both the ranking and the overflow group.
export function chartRows(parts:Part[], remainder?:Remainder) {
  const sorted=parts.filter(p=>p.ratio>0).sort((a,b)=>b.ratio-a.ratio);
  const slots=remainder?.breakdown ? sorted.length : remainder ? 5 : 6;
  const visible=sorted.length>slots ? slots-1 : slots;
  const rows=sorted.slice(0,visible);
  const rest=sorted.slice(visible);
  if(rest.length) rows.push({name:"그 외 "+rest.length+"개 항목",ratio:rest.reduce((s,p)=>s+p.ratio,0)});
  if(remainder) rows.push(...(remainder.breakdown ?? [remainder]));
  return {rows,rest};
}

// 2025 별도 포괄손익계산서와 이자·수수료 주석 (DART 20260318000884).
// 항목이나 기준 연도가 달라지면 과거의 설명을 재사용하지 않는다.
const bankRows=new Map([
  ["자체 대출",{amount:2025637000000,label:"대출 이자"}],
  ["결제 수수료",{amount:172964000000,label:"카드 수수료"}],
  ["타사 대출 연결",{amount:43690000000,label:"대출 중개 수수료"}],
]);

// 공시의 영업수익 항목과 주석 중 질문에 연결하지 않은 금액 (백만원).
// 비용이나 매각대금 전체를 더하지 않는다. 매각·거래 항목은 이익만 포함한다.
const bankIncome=[
  {name:"채권·예치금 등에서 받은 이자",amount:6130+10452+258336+148170+8135},
  {name:"금융상품 거래·평가 이익 등",amount:221269+43205},
  {name:"전자금융·광고·송금 수수료 등",amount:55849+18877+2238+10544+6297},
  {name:"대출금을 받을 권리를 팔아 얻은 이익",amount:39863},
  {name:"외화 거래 이익 등",amount:14394+241},
];

type CoverageInput = Pick<Input,"automatic"|"code"|"receipt"|"engineScope"|"engineEnd"> & {
  questions: Pick<Input["questions"][number],"active"|"group"|"product">[];
};

type Disclosure = {
  receipt:string; scope:string; end:string; sales:number; groups:Record<string,number>;
  rows:Business[]; rounding:number; source:string; note:string;
};
const byCode:Record<string,Disclosure>=disclosures;
const revised:Record<string,Disclosure>=updated;
const revised530:Record<string,Disclosure>=extra;
const latest:Record<string,Disclosure>=aligned;
export const hasBreakdown=(code:string)=>Object.hasOwn(revised,code);

// Never carry an old filing across a changed basis, even if the overall total still agrees.
function matchDisclosure(input:CoverageInput, businesses:Business[], sales:number, sum:number) {
  const previous=input.automatic==="Q5.17" ? latest[input.code] ?? revised[input.code] :
    input.automatic==="Q5.12" ? revised[input.code] : undefined;
  const revised537:Record<string,Disclosure>=estimates;
  const d=[revised537[input.code],revised530[input.code],previous,byCode[input.code]].find(record=>
    record && Object.keys(record.groups).length===businesses.length &&
    businesses.every(b=>record.groups[b.name]===Math.round(b.amount)));
  if(!d || sales<=0 || d.receipt!==input.receipt || d.scope!==input.engineScope || d.end!==input.engineEnd ||
    d.sales!==Math.round(sales) || businesses.length!==Object.keys(d.groups).length ||
    new Set(businesses.map(b=>b.name)).size!==businesses.length ||
    !businesses.every(b=>Object.hasOwn(d.groups,b.name) && d.groups[b.name]===Math.round(b.amount)) ||
    Math.abs(d.rounding)>2e6 || Math.abs(d.rounding)>=sales/10000 ||
    Math.abs(sales-sum-d.rounding-d.rows.reduce((s,r)=>s+r.amount,0))>=1) return;
  return d;
}

// Display policy only. Keep deductions, scope differences and estimates separate.
function fixedParts(d:Disclosure):Part[] {
  const parts=d.rows.map(r=>({name:r.name,ratio:100*r.amount/d.sales})).sort((a,b)=>b.ratio-a.ratio);
  const small:Part[]=[];
  let ratio=0;
  for(const p of [...parts].reverse()){
    if(p.ratio<=0 || /차이|조정|추정|차감/.test(p.name)) continue;
    if(p.ratio>=1 || ratio+p.ratio>3) break;
    small.unshift(p);
    ratio+=p.ratio;
  }
  if(small.length<2) return parts;
  return [
    ...parts.filter(p=>p.ratio>0 && !small.includes(p)),
    {name:"기타",ratio,contents:small.map(p=>p.name)},
    ...parts.filter(p=>p.ratio<0),
  ];
}

export function revenueCoverage(input:CoverageInput, businesses:Business[], sales:number, revenue:string) {
  const sum=businesses.reduce((s,b)=>s+b.amount,0);
  // 전사 기준값은 만 원 단위로 반올림된다. 그 오차를 별도 사업으로 표시하지 않는다.
  const detail=matchDisclosure(input,businesses,sales,sum);
  const unitOnly=detail?.rows.length===0;
  const total=unitOnly || (sales>=10000 && sum>0 && Math.abs(sum-sales)<=5000) ? sum : sales;
  const bank=input.code==="323410" && input.receipt==="20260318000884" &&
    input.engineEnd==="2025-12-31" && input.engineScope==="OFS" && sales===3086291000000 &&
    bankIncome.reduce((s,item)=>s+item.amount,0)*1e6===sales-sum &&
    businesses.length===bankRows.size && new Set(businesses.map(b=>b.name)).size===bankRows.size &&
    businesses.every(b=>bankRows.get(b.name)?.amount===b.amount);
  const parts=businesses.map(b=>({
    name:(bank ? bankRows.get(b.name)?.label : undefined) ??
      input.questions.find(q=>q.active&&q.group===b.name)?.product ?? b.name,
    ratio:100*b.amount/Math.max(sum,total),
  }));
  const remainder:Remainder|undefined=sum>0 && sum<total ? {
    name:"질문에 없는 "+revenue+" (세부 내역 미확인)",ratio:100*(total-sum)/total,
    breakdown:bank ? bankIncome.map(({name,amount})=>({name,ratio:100*amount*1e6/total})) : detail ? fixedParts(detail) : undefined,
  } : undefined;
  const note=detail?.note || undefined;
  return {parts,remainder,excess:sum>total,note};
}
