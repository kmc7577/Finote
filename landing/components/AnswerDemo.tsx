"use client";

import { useState } from "react";
import { AnswerScale } from "./AnswerScale";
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
  r === null ? "답하지 않음" : r === 0 ? "그대로" : `${r > 0 ? "+" : "−"}${Math.abs(r * 100).toLocaleString("ko-KR",{maximumFractionDigits:2})}%`;

export default function AnswerDemo({rates}:{rates:number[][]}) {
  const [picked, setPicked] = useState<(number | undefined)[]>([undefined, undefined]);
  const at = picked.filter(i => i !== undefined).length;
  const [people, price] = picked.map((i,k) => i === undefined ? null : rates[k][i]??null);
  // 어느 질문부터 답해도 첫 번째 구간은 먼저 답한 항목으로 그린다.
  const [firstIndex, setFirstIndex] = useState(0);
  const order = [firstIndex, 1 - firstIndex];
  const first = 1 + ((firstIndex === 0 ? people : price) ?? 0);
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
        left={{ label: "가상 과자 회사 · 기준", value: won(BASE) }}
        right={{ label: "예상 한 주 가치", value: at ? won(value) : "내 답을 골라 보세요", note: at ? signed(diff) : undefined }}
        stops={order.map(i => {
          const choice = picked[i];
          return QUESTIONS[i].name + (choice === undefined ? "" : " " + rateText(rates[i][choice]??null));
        })}
        summary={`두 질문 중 ${at}개에 답했어요. 기준 ${won(BASE)}${at ? ", 예상 한 주 가치 " + won(value) : ""}`}
      />
      <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8 sm:py-9">
        <div className="flex flex-wrap items-center justify-between gap-x-3 font-semibold text-blue">
          <span>과자 회사로 연습하기 · {at}/2</span>
          <button type="button" disabled={!at} className="min-h-11 text-sm underline underline-offset-4 disabled:text-muted"
            onClick={() => { setPicked([undefined, undefined]); setFirstIndex(0); }}>다시 하기</button>
        </div>
        <div className="mt-2 grid gap-5 md:grid-cols-2 md:gap-12">
          {QUESTIONS.map((q, k) => (
            <div key={q.name}>
              <h2 className="font-bold text-[1.0625rem] leading-snug tracking-[-0.02em] text-ink sm:text-xl">{q.text}</h2>
              <p className="mb-4 mt-1.5 text-note text-muted">{q.hint}</p>
              <AnswerScale
                compact
                label={q.text}
                choices={q.choices}
                picked={picked[k]}
                onPick={(i) => {
                  if (!at) setFirstIndex(k);
                  setPicked(picked.map((v, j) => (j === k ? i : v)));
                }}
              />
            </div>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true" className="mt-5 border-y border-line py-5">
          <p className="font-semibold">{at === 0 ? "답을 고르면 배가 출발해요" : at === 1 ? "첫 답으로 여기까지 왔어요" : "내가 계산한 과자 회사의 한 주 가치"}</p>
          {at>0 && <div className="mt-3 rounded-2xl bg-wash p-4 leading-relaxed">
            <p>판매량 <b>{rateText(people)}</b> · 한 봉지 가격 <b>{rateText(price)}</b></p>
            <p className="mt-1 font-semibold text-blue-deep">100억 원 × {Number((1+(people??0)).toFixed(5))} × {Number((1+(price??0)).toFixed(5))} ≈ {eok(100*both)}</p>
            {!!people && !!price && <p className="mt-1 text-note">달라진 판매량 전체에 새 가격을 적용했어요.</p>}
          </div>}
          <dl className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              ["예상 매출", eok(100 * both)],
              ["한 주당 이익", (1000 * both).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "원"],
              ["예상 한 주 가치", won(value)],
            ].map(([label, amount], i) => (
              <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2 sm:block">
                <dt className="text-note text-muted">{label}</dt>
                <dd className={`text-xl font-bold sm:text-2xl ${i === 2 ? "text-blue" : ""}`}>{amount}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 leading-relaxed text-ink-soft">
            {at ? `기준 15,000원과 비교하면 ${signed(diff)}예요. ` : "지금은 기준 실적을 보여 드려요. "}
            매출의 10%가 순이익으로 남는다고 보고, 한 주당 이익에 연습용으로 정한 15배를 곱했어요.
          </p>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
          가상 회사의 매출은 100억 원, 주식은 100만 주예요. 한국은행의 국내 식품 판매와 과자류 가격 통계에서 각각 2년간의 변화 폭을 참고했어요. 잘 모르겠다고 답한 질문은
          계산에 넣지 않아요. 실제 주가가 이렇게 움직인다는 뜻은 아니에요.
        </p>
      </div>
    </section>
  );
}
