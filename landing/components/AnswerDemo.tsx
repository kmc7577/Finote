"use client";

import { useState } from "react";

/*
  가상 회사로 보여 주는 계산 예시. 실제 기업 자료가 아니다.
  기준(최근 1년): 매출 100억 원, 순이익률 10% 유지, 보통주 100만 주, PER 15배.
  답은 판매량에 한 번만 적용한다(조금 5%, 많이 10%: 앱의 교육용 눈금).
    매출 = 100억 × (1 + 변화)
    순이익 = 매출 × 10%
    EPS = 순이익 ÷ 100만 주
    한 주의 가치 = EPS × 15배
*/

type Answer = {
  id: string;
  label: string;
  change: number | null; // null = 답하지 않음
};

const ANSWERS: Answer[] = [
  { id: "much-down", label: "많이 줄어요", change: -0.1 },
  { id: "down", label: "조금 줄어요", change: -0.05 },
  { id: "same", label: "비슷해요", change: 0 },
  { id: "up", label: "조금 늘어요", change: 0.05 },
  { id: "much-up", label: "많이 늘어요", change: 0.1 },
  { id: "unknown", label: "잘 모르겠어요", change: null },
];

const BASE = { revenue: 100, margin: 0.1, shares: 1_000_000, per: 15 };

function compute(change: number) {
  const revenue = BASE.revenue * (1 + change); // 억 원
  const profit = revenue * BASE.margin; // 억 원
  const eps = (profit * 100_000_000) / BASE.shares; // 원
  const value = eps * BASE.per; // 원
  return { revenue, profit, eps, value };
}

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const eok = (n: number) =>
  `${n.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}억 원`;
const pct = (n: number) =>
  n === 0 ? "변화 없음" : `${n > 0 ? "+" : "−"}${Math.abs(n * 100)}%`;

export default function AnswerDemo() {
  const [picked, setPicked] = useState<Answer>(ANSWERS[3]);
  const base = compute(0);
  const answered = picked.change !== null;
  const now = compute(picked.change ?? 0);
  const diff = now.value - base.value;
  const tone =
    !answered || diff === 0 ? "flat" : diff > 0 ? "up" : "down";

  return (
    <div className="grid gap-6 rounded-3xl border border-line bg-paper p-5 shadow-[0_1px_2px_rgb(23_35_57/0.04),0_12px_40px_-16px_rgb(36_89_231/0.18)] sm:p-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
      {/* 질문 */}
      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-medium text-muted">
          가상 과자 회사 · 질문 1
        </legend>
        <p className="text-xl font-semibold leading-snug text-ink sm:text-2xl">
          2년 뒤에는 이 회사 과자를 사 먹는 사람이 지금보다 많아질까요?
        </p>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">
          비교 기준은 최근 1년이에요. 편의점에서 본 것, 주변에서 들은 것처럼
          떠오르는 대로 골라 보세요.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2">
          {ANSWERS.map((a) => {
            const on = a.id === picked.id;
            return (
              <label
                key={a.id}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-3 text-center text-[0.95rem] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue ${
                  on
                    ? "border-blue bg-blue text-white"
                    : "border-line bg-paper text-ink-soft hover:border-blue/40 hover:bg-blue-tint/60"
                } ${a.change === null || a.change === 0 ? "col-span-2" : ""}`}
              >
                <input
                  type="radio"
                  name="demo-answer"
                  value={a.id}
                  checked={on}
                  onChange={() => setPicked(a)}
                  className="sr-only"
                />
                {a.label}
              </label>
            );
          })}
        </div>

        <p className="mt-5 rounded-xl border border-dashed border-line px-4 py-3 text-sm leading-relaxed text-muted">
          답을 바꿔도 그대로 두는 것: 최근 1년 매출 100억 원, 순이익률 10%,
          주식 100만 주, 같은 업종 배수 15배
        </p>
      </fieldset>

      {/* 결과 */}
      <div
        className="flex min-w-0 flex-col rounded-2xl bg-wash p-5 sm:p-6"
        aria-live="polite"
      >
        <p className="text-sm font-medium text-muted">
          이 답 하나로 바뀐 것
        </p>

        {answered ? (
          <>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-[2rem] font-bold leading-tight tracking-tight text-ink sm:text-[2.4rem]">
                {won(now.value)}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-sm font-semibold ${
                  tone === "up"
                    ? "bg-up-tint text-up"
                    : tone === "down"
                      ? "bg-down-tint text-down"
                      : "bg-line-soft text-muted"
                }`}
              >
                {diff === 0
                  ? "그대로"
                  : `${diff > 0 ? "+" : "−"}${won(Math.abs(diff))}`}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted">
              예상 한 주의 가치 · 답하기 전 {won(base.value)}
            </p>

            <dl className="mt-5 divide-y divide-line text-[0.95rem]">
              <Row
                term="사는 사람"
                desc={`${pct(picked.change!)} 적용`}
                note={
                  picked.change === 0
                    ? "그대로 두기로 고른 답이에요"
                    : `‘${picked.label}’를 앱 눈금으로 옮긴 값`
                }
              />
              <Row
                term="매출"
                desc={`${eok(base.revenue)} → ${eok(now.revenue)}`}
              />
              <Row
                term="한 주당 이익"
                desc={`${won(base.eps)} → ${won(now.eps)}`}
                note="이익률 10%·주식 수는 그대로 두었어요"
              />
              <Row
                term="한 주의 가치"
                desc={`${won(now.eps)} × 15배`}
                note="같은 업종 평균 배수(가상)"
              />
            </dl>
          </>
        ) : (
          <div className="mt-3 flex flex-1 flex-col justify-center">
            <p className="text-xl font-semibold leading-snug text-ink">
              이 질문은 계산에 넣지 않았어요
            </p>
            <p className="mt-2 leading-relaxed text-muted">
              ‘비슷해요’로 바꿔 저장하지 않아요. 최근 1년 실적은 그대로 두고,
              리포트에 <strong className="font-semibold text-ink-soft">답하지 않은 질문</strong>으로
              따로 표시해요.
            </p>
          </div>
        )}

        <p className="mt-auto pt-5 text-xs leading-relaxed text-muted">
          가상 회사의 예시 숫자예요. 한 주의 가치는 가정에 따른 계산값이며,
          실제 주가가 이렇게 움직인다는 뜻이 아니에요.
        </p>
      </div>
    </div>
  );
}

function Row({
  term,
  desc,
  note,
}: {
  term: string;
  desc: string;
  note?: string;
}) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-x-3 py-2.5">
      <dt className="text-muted">{term}</dt>
      <dd className="min-w-0 font-medium text-ink">
        {desc}
        {note && (
          <span className="mt-0.5 block text-xs font-normal text-muted">
            {note}
          </span>
        )}
      </dd>
    </div>
  );
}
