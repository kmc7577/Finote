"use client";
import { useState } from "react";
import { fmt } from "@/lib/engine";
import type { Input, Output } from "@/lib/report-types";

// Observation prompts, not forecasts. Match only a reviewed issuer and product group.
const clues:Record<string,Record<string,string>>={
 "005930":{
  스마트폰:"새 기능 때문에 휴대폰을 일찍 바꿀까요? 지금 쓰는 기기로 충분하면 교체를 미룰 수도 있어요.",
  메모리:"AI 서비스를 돌리는 서버에는 메모리가 들어가요. 서버를 더 놓는지와 그 안에 삼성 제품을 쓰는지는 따로 생각해 보세요.",
  "TV·모니터":"이사할 때 더 큰 화면을 새로 살지, 쓰던 화면을 가져갈지 떠올려 보세요."},
 "271560":{과자:"편의점에서 초코파이를 집는 사람이 늘었나요? 같은 사람이 더 자주 들르거나 한 번에 두 상자를 살 수도 있어요."},
 "005380":{
  "개인용 신차":"같은 가족이 승용차 대신 SUV를 골라도 팔린 차는 한 대예요. 차를 바꾸는 사람이 늘어날지 생각해 보세요.",
  "사업용 차량":"배달이 늘어도 남는 차량으로 소화할 수 있다면 새 밴이나 트럭을 사지 않을 수 있어요.",
  "자동차 금융":"같은 차 한 대를 사도 현금으로 살 때와 할부를 이용할 때 금융사가 버는 돈은 달라요."},
 "035420":{
  "검색·화면 광고":"검색하는 사람과 돈을 내는 사람은 달라요. 가게 주인이라면 네이버에 광고를 계속할지 떠올려 보세요.",
  "기업용 기술":"기업이 자체 서버를 둘지, 네이버에서 필요한 만큼 빌릴지가 중요해요.",
  "쇼핑":"쇼핑몰에서 결제한 금액이 모두 네이버 몫은 아니에요. 거래가 늘면 중개로 받는 돈이 달라져요."},
 "003490":{"여객":"비행기 한 편이 같아도 빈 좌석 수와 표 한 장에 받는 돈에 따라 매출이 달라져요.","항공화물":"급한 화물은 비행기로 보내지만 시간에 여유가 있으면 배로도 보낼 수 있어요."},
 "323410":{"자체 대출":"돈을 빌린 사람 수가 같아도 원금을 빨리 갚으면 이자를 받는 기간이 짧아져요.","타사 대출 연결":"다른 금융사에서 돈을 빌리도록 연결해 주면 카카오뱅크는 이자 대신 수수료를 받아요."}
};
export default function BusinessLens({input,output}:{input:Input;output?:Output}){
 const [index,setIndex]=useState(0);
 const [direction,setDirection]=useState(1);
 const qs=input.questions.filter(q=>q.active);
 const groups=[...new Set(qs.map(q=>q.group))].map(group=>{
   const items=qs.filter(q=>q.group===group);
   const amount=output?.report.businesses?.find(b=>b.name===group)?.amount;
   return {group,items,name:items[0].product,amount};
 });
 const max=Math.max(...groups.map(g=>g.amount??0));
 const {group,items,name,amount}=groups[index];
 const money=(x:number)=>fmt.krw(x/1e8);
 const revenue=["323410","035420"].includes(input.code)?"영업수익":"매출";
 return <section className="my-9" aria-labelledby="lens-title">
   <h2 id="lens-title" className="text-xl font-bold tracking-tight sm:text-2xl">어떤 제품이 실적을 움직일까요?</h2>
   <p className="mt-2 text-ink-soft">{groups.length>1?"제품을 골라 같은 5%도 얼마나 다르게 작용하는지 살펴보세요.":"한 제품에서도 여러 가지 이유로 매출이 달라져요."}</p>
   <div className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-2">
    <div>
     <p className="text-sm text-muted">{input.period} · 답을 적용할 기준 금액 (계산용)</p>
     <div role="group" aria-label="살펴볼 사업">
     {groups.map((g,i)=><button key={g.group} type="button" aria-pressed={i===index} onClick={()=>setIndex(i)}
      className="w-full py-3.5 text-left group border-b border-line">
      <span className="flex flex-wrap justify-between gap-x-2 font-semibold group-aria-pressed:text-blue">
       <span>{g.name} {groups.length>1&&<span aria-hidden>›</span>}</span>
       {g.amount!=null&&<span>{money(g.amount)}</span>}
      </span>
      {max>0&&g.amount!=null&&<span className="my-2 block h-2 rounded-full bg-line-soft"><span className="block h-full rounded-full bg-blue/35 group-aria-pressed:bg-blue" style={{width:(100*g.amount/max)+"%"}}/></span>}
      <span className="text-sm text-muted">{g.items.map(q=>q.driver).join(" · ")}</span>
     </button>)}
     </div>
     <p className="mt-3 text-sm leading-relaxed text-muted">이 금액은 대표 제품의 답을 적용할 사업 범위예요. 제품 하나의 실제 판매액과는 다를 수 있어요.</p>
    </div>
    <div className="rounded-3xl bg-wash p-5 sm:p-6">
      <h3 className="text-lg font-bold text-blue">{name}</h3>
      <p className="mt-2 whitespace-pre-line leading-relaxed">{clues[input.code]?.[group]??items[0].lead}</p>
      {amount!=null&&<div className="mt-5 border-t border-line pt-4">
       <p className="font-medium">{items[0].driver}만 바꿔 보면</p>
       <div className="flex flex-wrap gap-2 my-3" role="group" aria-label="연습용 변화 폭">
        {[-1,1].map(v=><button type="button" className="min-h-11 rounded-full px-5 font-semibold bg-white text-ink-soft aria-pressed:bg-blue aria-pressed:text-white" key={v} aria-pressed={direction===v} onClick={()=>setDirection(v)}>{v>0?"+5%":"−5%"}</button>)}
       </div>
       <p className="font-bold text-xl" aria-live="polite">{revenue} {direction>0?"+":"−"}{money(amount*0.05)}</p>
       <p className="mt-2 text-sm text-muted">해당 금액의 5%예요. 다른 조건은 그대로 두고, 연습한 내용은 내 답에 반영하지 않아요.</p>
      </div>}
      <details className="mt-3 text-sm text-ink-soft"><summary className="cursor-pointer py-2 font-semibold">어디까지 적용하나요?</summary>
       <p>{items[0].scope}</p>{input.caveat&&<p className="mt-2">{input.caveat}</p>}
      </details>
    </div>
   </div>
 </section>
}
