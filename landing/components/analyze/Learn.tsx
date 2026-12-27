"use client";
import {useState} from "react";
import {methodName, peerSummary, type Input, type Report} from "@/lib/report-types";
import {plainReason} from "@/lib/report-story";

const guides:Record<string,[string,string]>={
 per:["한 해에 번 돈으로 보면","보통주 한 주에 돌아오는 이익(EPS)에 몇 배를 인정할지 정해요. 적자거나 이익이 유난히 큰 해라면 한 해만으로 판단하기 어려워요."],
 "per-normal":["평소만큼 벌었다면","호황과 불황을 함께 담은 평소 이익에 배수를 곱해요. 사업이 바뀌었다면 예전 이익이 지금과 맞지 않을 수 있어요."],
 pbr:["빚을 갚고 남는 장부상 몫","보통주 한 주당 순자산(BPS)에 배수를 곱해요. 순자산이 같아도 그 돈으로 꾸준히 더 벌 수 있는지에 따라 평가가 달라져요."],
 peg:["이익이 커지는 속도","이익 기준 배수(PER)를 이익 성장률의 숫자와 비교해요. 예를 들어 15배를 10%의 10으로 나누면 1.5예요. 성장률이 0에 가까우면 불안정해요."],
 psr:["얼마나 파는지","한 주당 매출에 배수를 곱해요. 100원어치를 팔아 1원이 남는 가게와 30원이 남는 가게를 같은 기준으로 비교하기는 어려워요."],
 "ev-sales":["회사 전체를 매출로 비교","회사의 매출에 배수를 곱해 사업 전체를 평가해요. 빚이 많은 회사라면 주주에게 돌아갈 몫이 작아질 수 있어요."],
 "ev-ebitda":["장비 비용을 나눠 적기 전","영업이익에 감가상각비 등을 더한 금액에 배수를 곱해요. 장비를 새로 살 돈까지 빠진 현금으로 보면 안 돼요."],
 "ev-ebit":["영업에서 번 돈으로 비교","이자와 세금을 빼기 전 이익에 배수를 곱해요. 회사 전체 가치에서 빚 등을 빼고 사업 외 현금 등을 더해 주주 몫을 구해요."],
 dcf:["앞으로 남을 돈을 오늘로","사업을 유지하고 투자한 뒤 남을 현금을 예상해요. 멀리 있는 돈일수록 오늘 가치로 작게 환산해 합칩니다. 먼 미래 가정에 민감해요."],
 fcfe:["주주에게 돌아갈 현금","투자와 대출·상환까지 반영한 뒤 주주에게 남는 현금을 오늘 가치로 바꿔요. 빚을 더 내서 늘어난 현금인지 살펴보세요."],
 "reverse-dcf":["얼마나 성장해야 할까","가정한 가치가 성립하려면 미래 현금이 얼마나 커져야 할지 거꾸로 계산해요. 출발할 가치가 있어야 해요."],
 rim:["기대 이상으로 번 돈","지금 순자산에 주주가 기대한 수준을 넘어 벌 이익의 현재 가치를 더해요. 기대한 만큼만 벌면 추가 가치는 0이에요."],
 ddm:["주주가 받을 배당","앞으로 받을 배당을 오늘 가치로 환산해 합해요. 배당이 불규칙하거나 지급 정책이 자주 바뀌면 추정하기 어려워요."],
 sotp:["서로 다른 사업을 따로","사업마다 맞는 방식으로 가치를 계산한 뒤 합쳐요. 같은 지분이나 빚을 두 번 반영하지 않도록 주의해요."],
 nav:["가진 자산부터 다시 보기","부동산이나 보유 지분을 다시 평가한 뒤 빚 등을 빼요. 장부상 순자산과 다를 수 있고, 매각 비용도 고려해야 해요."],
 pffo:["임대 사업에서 번 돈","부동산 감가상각과 매각 손익 등을 조정한 한 주당 운영 이익에 배수를 곱해요. 실제로 받을 배당과는 달라요."]
};
export function MethodIntro({input,report,blocked}:{input:Input;report:Report;blocked?:string|null}){
 const {method:id,valuation,comparison}=report;
 const reason=id===input.recommended ? plainReason(input) : undefined;
 const unit:Record<string,string>={per:"한 주당 이익","per-normal":"평소 한 주당 이익",pbr:"한 주당 순자산",psr:"한 주당 매출",pffo:"한 주당 운영 이익"};
 const amount=valuation.steps.find(([k,,u])=>k==="주당 기준" && u==="원")?.[1];
 const multiple=comparison?.base ?? valuation.inputs?.multiple;
 const formula=!blocked && typeof amount==="number" && typeof multiple==="number";
 return <section className="mt-7 max-w-3xl rounded-2xl bg-blue-tint p-4 leading-relaxed sm:p-6">
  <h2 className="text-xl font-bold">한 주의 가치는 어떻게 구할까요?</h2>
  <p className="mt-3 font-bold text-blue-deep">{reason?"나루의 추천":"내가 고른 방법"} · {methodName(id)}</p>
  <p className="mt-1">{id==="pbr"?"회사가 가진 자산에서 빚 등을 빼고 보통주 한 주에 돌아가는 장부상 몫을 봐요.":id==="per"?"회사가 한 해에 번 이익 중 보통주 한 주에 돌아가는 몫을 봐요.":guides[id]?.[1]}</p>
  {unit[id] && <>
    <p className="mt-3 rounded-xl bg-paper p-3 font-bold">
      {unit[id]}{formula && <> {amount.toLocaleString("ko-KR",{maximumFractionDigits:2})}원</>} × {comparison?"기본 배수":"평가 배수"}
      {formula && <> {multiple.toLocaleString("ko-KR",{maximumFractionDigits:4})}배</>} = 예상 한 주 가치
    </p>
    {comparison && <>
      <p className="mt-2">배수는 한 주를 {unit[id]}의 몇 배로 볼지 나타내요. 우선 비슷한 회사들을 똑같이 반영했어요. 다음에 한 곳을 고르면 그 회사의 과거 배수를 더 많이 반영해요.</p>
      <p className="mt-1 text-[0.8125rem] text-muted">{peerSummary(input,comparison).source}</p>
    </>}
  </>}
  {reason && <div className="mt-4 border-t border-blue/20 pt-3"><h3 className="font-bold">이 방법을 쓰는 이유</h3><p className="mt-1">{reason}</p></div>}
  {blocked && <p className="mt-3"><b>계산을 보류했어요.</b> {blocked}</p>}
 </section>;
}
export function MethodHint({id}:{id:string}){
 const guide=guides[id];
 return guide?<details className="my-3 text-ink-soft">
  <summary className="cursor-pointer py-2.5 font-semibold text-blue">{methodName(id)}, 쉽게 이해하기</summary>
  <p className="max-w-2xl leading-relaxed">{guide[1]}</p>
 </details>:null;
}
export default function Learn(){
 const [book,setBook]=useState(false),[multiple,set]=useState(1);
 const base=book?10000:1000;
 const factor=(book?1:10)*(1+multiple/2);
 return <article className="max-w-3xl mx-auto pb-8">
  <h1 className="font-bold text-3xl tracking-tight">같은 가게, 두 가지 계산법</h1>
  <p className="mt-3 text-lg text-ink-soft leading-relaxed">작은 빵집을 100명이 똑같이 나눠 가졌다고 해 볼게요. 일 년에 10만 원을 벌고, 가진 것에서 빚을 빼면 100만 원이 남아요.</p>
  <section className="mt-6 bg-wash p-5 sm:p-8 rounded-3xl">
   <div className="flex flex-wrap gap-2">{["번 돈으로 보기","가진 돈으로 보기"].map((s,i)=><button key={s} type="button" aria-pressed={book===!!i} onClick={()=>setBook(!!i)} className="font-semibold rounded-full min-h-11 px-4 bg-white aria-pressed:bg-blue aria-pressed:text-white">{s}</button>)}</div>
   <p className="my-5">{book?"순자산 100만 원 ÷ 100주 = 한 주당 순자산 10,000원":"순이익 10만 원 ÷ 100주 = 한 주당 이익 1,000원"}</p>
   <label className="font-semibold">이 금액의 몇 배를 인정할까요?
   <input className="block w-full accent-blue my-2 h-10" aria-valuetext={factor+"배"} type="range" min="0" max="3" step="1" value={multiple} onChange={e=>set(Number(e.target.value))}/></label>
   <p className="text-blue font-bold text-2xl" aria-live="polite">{base.toLocaleString("ko-KR")}원 × {factor}배 = {(base*factor).toLocaleString("ko-KR")}원</p>
   <p className="mt-3 text-ink-soft">{book?"순자산에 곱한 배수를 PBR이라고 불러요.":"이익에 곱한 배수를 PER이라고 불러요."} 배수가 커져도 빵집이 실제로 번 돈은 그대로예요.</p>
   <p className="mt-3 text-note text-muted">가상의 연습이에요. 나루에서는 분석하는 회사의 과거 배수를 40%, 비슷한 회사들의 과거 배수를 합쳐서 60% 반영해요. 한 곳을 고르면 그 회사만 두 몫으로 계산해요.</p>
  </section>
  <h2 className="text-2xl font-bold mt-10">기업을 보는 16가지 방법</h2>
  <p className="mt-2 mb-4 text-muted">회사의 특성과 자료에 따라 실제로 쓸 수 있는 방법은 달라요.</p>
  {Object.entries(guides).map(([key,[title,body]])=><details key={key} className="group border-b border-line">
    <summary className="flex cursor-pointer items-center gap-4 py-4 list-none"><span className="flex flex-1 flex-wrap justify-between gap-x-3"><b>{methodName(key)}</b>{title}</span><span aria-hidden className="text-blue text-xl group-open:rotate-45">+</span></summary>
    <p className="pb-5 text-ink-soft leading-relaxed">{body}</p>
  </details>)}
  <a className="inline-block rounded-full bg-blue text-white font-bold px-6 py-3 mt-8" href="#">회사 고르기</a>
 </article>
}
