"use client";

import { useState } from "react";
import { AnswerScale } from "./AnswerScale";
import { links } from "@/lib/links";
import River from "./River";

/*
  가상 회사로 보여 주는 계산 예시. 실제 기업 자료가 아니다.
  기준(최근 1년): 매출 100억 원, 순이익률 10% 유지, 보통주 100만 주, PER 15배.
  두 답은 서로 다른 판단이라 같은 매출에 한 번씩 곱한다(국내 식품 판매량·과자류 가격의 대리 지표로 각각 산출).
    매출 = 100억 × (1 + 판매량) × (1 + 값)
    한 주당 이익 = 매출 × 10% ÷ 100만 주
    한 주의 가치 = 한 주당 이익 × 15배
*/
const QUESTIONS = [
  {
    text: "이 회사 과자가 더 많이 팔릴까요?",
    hint: "편의점이나 주변에서 본 모습을 떠올려 보세요.",
    name: "판매량",
    choices: ["많이 줄어요", "조금 줄어요", "비슷해요", "조금 늘어요", "많이 늘어요", "잘 모르겠어요"],
  },
  {
    text: "과자 한 봉지에 회사가 받는 값이 오를까요?",
    hint: "가격을 올려도 할인 행사를 늘리면 덜 받을 수 있어요.",
    name: "과자 값",
    choices: ["많이 내려요", "조금 내려요", "비슷해요", "조금 올라요", "많이 올라요", "잘 모르겠어요"],
  },
];
const BASE = 15000;

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const eok = (n: number) => `${n.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}억 원`;
const signed = (n: number) => (Math.round(n) === 0 ? "그대로" : `${n > 0 ? "+" : "−"}${won(Math.abs(n))}`);
const rateText = (r: number | null) =>
  r === null ? "판단 보류" : r === 0 ? "그대로" : `${r > 0 ? "+" : "−"}${Math.abs(r * 100).toLocaleString("ko-KR",{maximumFractionDigits:2})}%`;

export default function AnswerDemo({rates}:{rates:number[][]}) {
  const [picked, setPicked] = useState<(number | undefined)[]>([undefined, undefined]);
  const [undo, setUndo] = useState<typeof picked>();
  const at = picked.filter(i => i !== undefined).length;
  const [people, price] = picked.map((i,k) => i === undefined ? null : rates[k][i]??null);
  const applied = Number(people !== null) + Number(price !== null);
  const complete = at === 2;
  const showValue = complete && applied > 0;
  const first = 1 + (people ?? 0);
  const both = (1 + (people ?? 0)) * (1 + (price ?? 0));
  const value = BASE * both;
  const diff = value - BASE;

  return (
    <section id="demo" aria-label="가상 과자 회사로 연습하기">
      <River
        hero
        levels={[0, first - 1, both - 1]}
        at={at}
        scale={0.21}
        left={showValue ? {label:"기준 한 주 가치",value:won(BASE)} : {label:"가상 과자 회사 매출",value:eok(100)}}
        right={showValue ? {label:"예상 한 주 가치", value:won(value), note:signed(diff)}
          : applied ? {label:"예상 매출",value:eok(100*both)}
          : {label:"실적 전망",value:at ? "판단 보류" : "시작 전"}}
        stops={QUESTIONS.map((q,i)=> q.name+(picked[i]===undefined?"":" "+rateText(rates[i][picked[i]]??null)))}
        summary={`두 질문 중 ${at}개 선택, 전망 ${applied}개 반영. 기준 ${showValue?won(BASE):eok(100)}${showValue ? ", 예상 한 주 가치 " + won(value) : ""}`}
      />
      <div className="naru-practice mx-auto max-w-6xl px-5 py-3 short:py-1 sm:px-8 sm:py-5">
        <div className="flex min-h-11 short:min-h-7 flex-wrap items-center justify-between gap-x-2 font-semibold text-blue">
          <span>과자 회사로 연습하기 · {at}/2</span>
          {(!!at || undo) && <button type="button" className="min-h-11 text-base underline underline-offset-4 disabled:text-muted"
            onClick={() => {setUndo(at ? picked : undefined);setPicked(undo ?? [undefined, undefined]);}}>{undo?"되돌리기":"다시 하기"}</button>}
        </div>
        <div className="mt-1 grid gap-4 md:grid-cols-2 md:gap-10">
          {QUESTIONS.slice(0,at ? 2 : 1).map((q,k) => {
            const index=picked[k];
            const rate=k===0?people:price;
            const delta=100*(rate??0)*(1+((k===0?price:people)??0));
            return <div className="@container" key={q.name}>
              <h2 className="text-[1.125rem] md:min-h-14 lg:min-h-0 font-bold leading-snug tracking-[-0.02em] sm:text-[1.375rem]">{q.text}</h2>
              <p className="mb-3 mt-1 text-note text-muted short:mb-1 short:sr-only">{q.hint}</p>
              <AnswerScale compact label={q.text} choices={q.choices} picked={index}
                onPick={i=>{setUndo(undefined);setPicked(prev=>prev.map((v,j)=>j===k?i:v));}}/>
              {index!==undefined && <p role="status" className="mt-1 border-l-2 border-blue pl-3 leading-relaxed">
                {rate===null ? q.name+" 전망은 보류하고 계산에만 기존 수준을 써요."
                  : <><b>{q.choices[index]}</b> · {q.name} {rateText(rate)}<br/>
                    {delta===0 ? "이 답으로 바뀐 매출은 없어요." :
                      <>이 답으로 매출이 <b className="text-blue-deep">{eok(Math.abs(delta))}</b> {delta>0?"늘어요.":"줄어요."}{showValue && <span className="block text-note text-ink-soft">이 답만 ‘비슷해요’로 바꾸면 한 주 {won(BASE*(1+((k===0?price:people)??0)))}이에요.</span>}</>}</>}
              </p>}
            </div>;
          })}
          {!at && <div className="hidden self-center border-l border-line pl-8 leading-relaxed text-ink-soft md:block">
            <h2 className="mb-2 text-xl font-bold text-ink">과자 회사의 매출은 100억 원이에요.</h2>
            <p>판매량과 한 봉지 가격을 예상해 보세요.<br/>두 가지를 고르면 한 주의 가치를 계산해요.</p>
          </div>}
        </div>
        <div aria-live="polite" aria-atomic="true" className={at ? "mt-5 border-t border-line pt-5" : "mt-2 text-ink-soft md:sr-only"}>
          {!applied ? <p className="font-semibold text-balance">{at ? "아직 실적 전망을 정하지 않았어요. 답을 바꾸면 다시 계산해요." : "판매량과 가격을 고르면 예상 한 주 가치가 나와요."}</p> : <>
            <h2 className="text-xl font-bold">{complete ? "내가 예상한 과자 회사의 실적" : "판매량만 바꾸면 이렇게 돼요"}</h2>
            <p className="mt-2 flex flex-wrap gap-x-1 leading-relaxed">기준 매출 100억 원
              {people!==null && <span className="inline-block">× 판매량 {Number(first.toFixed(5))}배</span>}
              {price!==null && <span className="inline-block">× 가격 {Number((1+price).toFixed(5))}배</span>} <b className="inline-block">≈ {eok(100*both)}</b></p>
            {!!people && !!price && <p className="mt-1 text-note text-ink-soft">달라진 판매량 전체에 새 가격을 적용해요. 두 답의 매출 효과에는 겹치는 부분이 있어 따로 더하지 않아요.</p>}
            <dl className="mt-4 flex flex-wrap justify-between gap-4 rounded-2xl bg-wash p-5">
              {[["예상 매출",eok(100*both)],["예상 순이익",eok(10*both)],...(showValue?[["예상 한 주 가치",won(value)]]:[])].map(([label,amount])=>
                <div key={label}><dt className="text-note text-muted">{label}</dt><dd className="text-xl font-bold text-blue-deep sm:text-2xl">{amount}</dd></div>)}
            </dl>
            <p className="mt-3 leading-relaxed">매출의 10%가 순이익으로 남는다고 봤어요.
              {showValue && <> 순이익을 100만 주로 나눈 한 주당 이익 {Number((1000*both).toFixed(2)).toLocaleString("ko-KR")}원에 연습용 배수 15를 곱했어요. 기준 {won(BASE)} 대비 <b>{signed(diff)}</b>예요.</>}</p>
          </>}
        </div>
        {complete && <a href={links.analyze} className="mt-4 inline-flex min-h-12 items-center rounded-[10px] bg-blue px-6 font-semibold text-white hover:bg-blue-deep">아는 회사로 시작하기</a>}
        <p className="mt-4 max-w-3xl text-note leading-relaxed text-muted">
          판매량과 가격의 변화 폭은 한국은행의 국내 식품 판매와 과자류 가격 통계에서 각각 2년간의 변화를 참고해 정했어요.
        </p>
      </div>
    </section>
  );
}
