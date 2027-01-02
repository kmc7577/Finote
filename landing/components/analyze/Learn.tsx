"use client";
import {useState} from "react";
import {methodName, type Input, type Report} from "@/lib/report-types";
import {plainReason} from "@/lib/report-story";
import {blockedReason} from "@/lib/value-bridge";
import MethodLesson from "./MethodLesson";
import {lessons} from "@/lib/method-lessons";
import ValueBridge from "./ValueBridge";

const groups = [
 { title: "이익·순자산·매출로 비교하기", ids: ["per", "pbr", "per-normal", "psr", "peg"] },
 { title: "사업 가치에서 주주 몫 구하기", ids: ["ev-sales", "ev-ebit", "ev-ebitda"] },
 { title: "미래에 받을 돈과 현재 가치", ids: ["dcf", "fcfe", "ddm", "rim", "reverse-dcf"] },
 { title: "자산·사업별 가치와 임대 수익", ids: ["nav", "sotp", "pffo"] },
];

export function MethodIntro({input,report,blocked}:{input:Input;report:Report;blocked?:string|null}){
 const id=report.method;
 const reason=id===input.recommended ? plainReason(input) : undefined;
 return <section className="mt-7 max-w-3xl rounded-2xl bg-blue-tint p-3 leading-relaxed sm:p-6">

  <p className="text-lg font-bold text-blue-deep">{input.name} · {reason?"기본 평가법":"내가 고른 평가법"} · {methodName(id)}</p>
  {reason && <p className="mt-1">{reason}</p>}
  <MethodLesson key={id} id={id}/>
  {blocked ? <p className="mt-1"><b>계산을 보류했어요.</b> {blockedReason(id,blocked)}</p>
    : <details className="mt-2"><summary className="cursor-pointer py-2 font-semibold text-blue-deep">{input.name} 계산 과정</summary><ValueBridge input={input} report={report} preview/></details>}
 </section>;
}
export default function Learn(){
 const [book,setBook]=useState(false);
 const [profitStep,setProfitStep]=useState(0);
 const [bookStep,setBookStep]=useState(1);
 const [multiple,set]=book?[bookStep,setBookStep] as const:[profitStep,setProfitStep] as const;
 const base=book?10000:1000;
 const factor=(book?1:10)*(1+multiple/2);
 return <article className="max-w-3xl mx-auto pb-8">
  <h1 className="text-[1.625rem] leading-snug font-bold tracking-[-0.035em] text-ink sm:text-4xl">밸류에이션 기법</h1>
  <p className="mt-2 text-lg leading-relaxed text-ink-soft">
    기업 가치를 살펴보는 {Object.keys(lessons).length}가지 방법이에요. 기법을 누르면 가상 회사의 계산 예시를 볼 수 있어요.
  </p>
  <div className="mt-8 grid gap-x-10 gap-y-8 @[44rem]:grid-cols-2">
    {[groups.slice(0, 2), groups.slice(2)].map(column => (
      <div key={column[0].title} className="min-w-0 space-y-8">
        {column.map(({title, ids}) => (
          <section key={title}>
            <h2 className="border-b border-muted/60 pb-3 text-[1.125rem] font-bold tracking-tight text-blue-deep">{title}</h2>
            {ids.map(id => <MethodLesson key={id} id={id} manualOnly/>)}
          </section>
        ))}
      </div>
    ))}
  </div>
  <h2 className="text-2xl font-bold mt-10">PER과 PBR 비교하기</h2>
  <p className="mt-3 text-lg text-ink-soft leading-relaxed">작은 빵집의 주식이 총 100주라고 해 볼게요. 일 년에 10만 원을 벌고, 가진 것에서 빚을 빼면 100만 원이 남아요.</p>
  <section className="mt-6 bg-wash p-5 sm:p-8 rounded-3xl">
   <div className="flex flex-wrap gap-2">{["PER · 번 돈","PBR · 순자산"].map((s,i)=><button key={s} type="button" aria-pressed={book===!!i} onClick={()=>setBook(!!i)} className="font-semibold rounded-lg min-h-11 px-4 bg-white border border-control aria-pressed:border-blue aria-pressed:text-blue-deep aria-pressed:ring-1 aria-pressed:ring-blue">{s}</button>)}</div>
   <p className="my-5">{book?"순자산 100만 원 ÷ 100주 = 한 주당 순자산 10,000원":"순이익 10만 원 ÷ 100주 = 한 주당 이익 1,000원"}</p>
   <label className="font-semibold">이 금액의 몇 배로 볼까요?
   <input className="block w-full accent-blue my-2 h-10" aria-valuetext={factor+"배"} type="range" min="0" max="3" step="1" value={multiple} onChange={e=>set(Number(e.target.value))}/></label>
   <p className="text-blue font-bold text-2xl" aria-live="polite">{base.toLocaleString("ko-KR")}원 × {factor}배 = {(base*factor).toLocaleString("ko-KR")}원</p>
   <p className="mt-3 text-ink-soft">{book?"순자산에 곱한 배수를 PBR이라고 불러요.":"이익에 곱한 배수를 PER이라고 불러요."} 배수가 커져도 빵집이 실제로 번 돈은 그대로예요.</p>
   <p className="mt-3 text-note text-muted">가상의 연습이에요. 같은 기법으로 이 회사와 비교기업을 함께 볼 때는 이 회사의 과거 배수를 40%, 비교기업의 과거 배수를 합쳐서 60% 반영해요. 한 곳을 고르면 그 회사만 두 몫으로 계산해요.</p>
  </section>
  <a className="inline-block rounded-[10px] bg-blue text-white font-bold px-6 py-3 mt-8" href="#">회사 고르기</a>
 </article>
}
