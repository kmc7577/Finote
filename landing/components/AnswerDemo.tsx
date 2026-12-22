"use client";

import { useEffect, useState } from "react";
import { AnswerScale } from "./AnswerScale";
import River from "./River";

/*
  가상 회사로 보여 주는 계산 예시. 실제 기업 자료가 아니다.
  기준(최근 1년): 매출 100억 원, 순이익률 10% 유지, 보통주 100만 주, PER 15배.
  두 답은 서로 다른 판단이라 같은 매출에 한 번씩 곱한다(조금 5%, 많이 10%: 앱의 교육용 눈금).
    매출 = 100억 × (1 + 사는 사람) × (1 + 값)
    한 주당 이익 = 매출 × 10% ÷ 100만 주
    한 주의 가치 = 한 주당 이익 × 15배
*/
const RATES: (number | null)[] = [-0.1, -0.05, 0, 0.05, 0.1, null]; // null = 답하지 않음
const QUESTIONS = [
  {
    text: "이 회사 과자를 사 먹는 사람이 늘어날까요?",
    hint: "편의점이나 주변에서 본 모습을 떠올려 보세요.",
    name: "사는 사람",
    choices: ["많이 줄어요", "조금 줄어요", "비슷해요", "조금 늘어요", "많이 늘어요", "잘 모르겠어요"],
  },
  {
    text: "같은 과자의 값이 더 오를까요?",
    hint: "요즘 과자를 살 때 느낀 값의 변화를 떠올려 보세요.",
    name: "과자 값",
    choices: ["많이 내려요", "조금 내려요", "비슷해요", "조금 올라요", "많이 올라요", "잘 모르겠어요"],
  },
];
const BASE = 15000;

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const eok = (n: number) => `${n.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}억 원`;
const signed = (n: number) => (Math.round(n) === 0 ? "그대로" : `${n > 0 ? "+" : "−"}${won(Math.abs(n))}`);
const rateText = (r: number | null) =>
  r === null ? "답하지 않음" : r === 0 ? "그대로" : `${r > 0 ? "+" : "−"}${Math.abs(r * 100)}%`;

export default function AnswerDemo() {
  const [picked, setPicked] = useState([3, 3]);
  // 처음 열었을 때 한 번, 배가 물가를 떠나 두 답을 지나 건너간다.
  const [at, setAt] = useState(0);
  useEffect(() => {
    const a = setTimeout(() => setAt(1), 500);
    const b = setTimeout(() => setAt(2), 1300);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);

  const [people, price] = picked.map((i) => RATES[i]);
  const first = 1 + (people ?? 0);
  const both = first * (1 + (price ?? 0));
  const value = BASE * both;
  const diff = value - BASE;

  return (
    <>
      <River
        hero
        levels={[0, first - 1, both - 1]}
        at={at}
        scale={0.21}
        left={{ label: "지금 실적 그대로면", value: won(BASE) }}
        right={{ label: "내 답대로면, 한 주의 가치", value: won(value), note: signed(diff) }}
        stops={QUESTIONS.map((q, i) => `${q.name} ${rateText(RATES[picked[i]])}`)}
        summary={`가상 회사의 한 주의 가치가 ${won(BASE)}에서 ${won(value)}으로 건너가는 그림`}
      />
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
        <p className="text-ink-soft">
          가상의 과자 회사예요. 답을 바꾸면 배가 닿는 곳이 달라져요.
        </p>
        <div className="mt-6 grid gap-8 md:grid-cols-2 md:gap-12">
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
                  setAt(2);
                  setPicked(picked.map((v, j) => (j === k ? i : v)));
                }}
              />
            </div>
          ))}
        </div>
        <p className="mt-6 max-w-3xl leading-relaxed text-ink" aria-live="polite">
          매출이 100억 원에서 <b>{eok(100 * both)}</b>, 한 주당 이익은 1,000원에서 <b>{(1000 * both).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}원</b>이 돼요.
          여기에 같은 업종 평균 배수 15배를 곱하면 <b>{won(value)}</b>이에요.
        </p>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
          ‘조금’은 5%, ‘많이’는 10%로 계산해요. 이익률 10%와 주식 100만 주는 그대로 뒀어요. 잘 모르겠다고 답한 질문은
          계산에 넣지 않아요. 실제 주가가 이렇게 움직인다는 뜻은 아니에요.
        </p>
      </div>
    </>
  );
}
